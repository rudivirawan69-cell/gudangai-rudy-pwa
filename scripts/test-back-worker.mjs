import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const ORIGIN = 'https://gudangai-rudy-pwa-69.workers.dev';
const SUPABASE_URL = 'https://auth.example.test';
const BACK_URL = 'https://script.google.com/macros/s/back-test/exec';
const BASE_ENV = {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
  GUDANGAI_BACK_API_URL: BACK_URL,
  GUDANGAI_BACK_TOKEN: 'server-only-back-token',
  ALLOWED_ORIGINS: ORIGIN,
};

function request(path, { method = 'GET', body, token = 'valid-session' } = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers: {
      Origin: ORIGIN,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

async function withMockFetch(mock, callback) {
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (String(input) === `${SUPABASE_URL}/auth/v1/user`) {
      return new Response(JSON.stringify({ id: 'operator-1' }), { status: 200 });
    }
    return mock(input, init);
  };
  try { return await callback(); } finally { globalThis.fetch = original; }
}

test('BACK health verifies Supabase, proxies with server token, and redacts secrets', async () => {
  await withMockFetch(async (input, init) => {
    const target = new URL(String(input));
    assert.equal(target.origin + target.pathname, BACK_URL);
    assert.equal(target.searchParams.get('action'), 'health');
    assert.equal(target.searchParams.get('token'), 'server-only-back-token');
    assert.equal(init.method, 'GET');
    return new Response(JSON.stringify({ success: true, status: 'up', version: 'BACK-2.1.0', token: 'server-only-back-token', note: 'echo server-only-back-token' }), { status: 200 });
  }, async () => {
    const response = await worker.fetch(request('/api/back?action=health'), BASE_ENV);
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.version, 'BACK-2.1.0');
    assert.equal(payload.actor, 'operator-1');
    assert.equal(JSON.stringify(payload).includes('server-only-back-token'), false);
    assert.equal(payload.note, 'echo [redacted]');
  });
});

test('BACK forwards allowlisted metadata and stock reads with bounded query parameters', async () => {
  const forwarded = [];
  await withMockFetch(async (input) => {
    const target = new URL(String(input));
    forwarded.push(target);
    if (target.searchParams.get('action') === 'getSourceMetadata') {
      return new Response(JSON.stringify({ success: true, spreadsheetTitle: "COLSTOR BELAKANG NOVEMBER '26", periode: '2026-11' }), { status: 200 });
    }
    return new Response(JSON.stringify({ success: true, items: Array.from({ length: 179 }, (_, index) => ({ kode: `CV-${String(index + 1).padStart(4, '0')}` })) }), { status: 200 });
  }, async () => {
    const metadata = await worker.fetch(request('/api/back?action=getSourceMetadata'), BASE_ENV);
    assert.equal((await metadata.json()).periode, '2026-11');
    const stock = await worker.fetch(request('/api/back?action=getAllStock&entitas=CV&untrusted=drop'), BASE_ENV);
    const payload = await stock.json();
    assert.equal(stock.status, 200);
    assert.equal(payload.items.length, 179);
    assert.equal(forwarded[1].searchParams.get('entitas'), 'CV');
    assert.equal(forwarded[1].searchParams.has('untrusted'), false);
  });
});

test('BACK rejects missing session before contacting Apps Script', async () => {
  let upstreamCalls = 0;
  const response = await worker.fetch(request('/api/back?action=health', { token: '' }), BASE_ENV);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, 'AUTH_REQUIRED');
  assert.equal(upstreamCalls, 0);
});

test('BACK GET action allowlist rejects arbitrary actions', async () => {
  await withMockFetch(async () => { throw new Error('Apps Script must not be called'); }, async () => {
    const response = await worker.fetch(request('/api/back?action=deleteAll'), BASE_ENV);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'BACK_ACTION_NOT_ALLOWED');
  });
});

test('BACK transaction validates bounded positive quantities and stable idempotency ID', async () => {
  let upstreamCalls = 0;
  await withMockFetch(async () => {
    upstreamCalls += 1;
    return new Response(JSON.stringify({ success: true, status: 'APPLIED' }), { status: 200 });
  }, async () => {
    const invalid = await worker.fetch(request('/api/back', {
      method: 'POST',
      body: { action: 'submitTransaction', type: 'MASUK', entity: 'CV', clientTxId: 'client-tx-0001', items: [{ kode: 'CV-0001', qty: 0 }] },
    }), BASE_ENV);
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).code, 'INVALID_BACK_TRANSACTION');
    assert.equal(upstreamCalls, 0);

    const valid = await worker.fetch(request('/api/back', {
      method: 'POST',
      body: { action: 'submitTransaction', type: 'MASUK', entity: 'CV', clientTxId: 'client-tx-0001', items: [{ kode: 'CV-0001', qty: 2 }] },
    }), { ...BASE_ENV, GUDANGAI_BACK_WRITES_ENABLED: 'true' });
    assert.equal(valid.status, 200);
    assert.equal((await valid.json()).status, 'APPLIED');
    assert.equal(upstreamCalls, 1);
  });
});

test('BACK rejects item codes that do not belong to the declared entity', async () => {
  await withMockFetch(async () => { throw new Error('Invalid entity/code pair must not reach Apps Script'); }, async () => {
    const response = await worker.fetch(request('/api/back', {
      method: 'POST',
      body: { action: 'submitTransaction', type: 'MASUK', entity: 'CV', clientTxId: 'client-tx-0002', items: [{ kode: 'PT-0001', qty: 2 }] },
    }), { ...BASE_ENV, GUDANGAI_BACK_WRITES_ENABLED: 'true' });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'INVALID_BACK_TRANSACTION');
  });
});

test('BACK accepts YYYY-MM-DD and rejects non-ISO date strings', async () => {
  let upstreamCalls = 0;
  await withMockFetch(async (input, init) => {
    upstreamCalls += 1;
    const target = new URL(String(input));
    assert.equal(target.searchParams.get('action'), 'submitTransaction');
    const forwarded = JSON.parse(init.body);
    assert.equal(forwarded.tanggal, '2026-12-01');
    return new Response(JSON.stringify({ success: true, status: 'APPLIED' }), { status: 200 });
  }, async () => {
    const valid = await worker.fetch(request('/api/back', {
      method: 'POST',
      body: { action: 'submitTransaction', type: 'MASUK', entity: 'CV', clientTxId: 'client-tx-iso01', tanggal: '2026-12-01', items: [{ kode: 'CV-0001', qty: 2 }] },
    }), { ...BASE_ENV, GUDANGAI_BACK_WRITES_ENABLED: 'true' });
    assert.equal(valid.status, 200);
    assert.equal((await valid.json()).status, 'APPLIED');
    assert.equal(upstreamCalls, 1);

    const malformed = await worker.fetch(request('/api/back', {
      method: 'POST',
      body: { action: 'submitTransaction', type: 'MASUK', entity: 'CV', clientTxId: 'client-tx-iso02', tanggal: '01/12/2026', items: [{ kode: 'CV-0001', qty: 2 }] },
    }), { ...BASE_ENV, GUDANGAI_BACK_WRITES_ENABLED: 'true' });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).code, 'INVALID_BACK_TRANSACTION');
    assert.equal(upstreamCalls, 1);
  });
});

test('BACK rejects invalid calendar dates and oversized JSON bodies', async () => {
  await withMockFetch(async () => { throw new Error('Invalid request must not reach Apps Script'); }, async () => {
    const invalidDate = await worker.fetch(request('/api/back', {
      method: 'POST',
      body: { action: 'submitTransaction', type: 'MASUK', entity: 'CV', clientTxId: 'client-tx-0003', tanggal: '2026-02-31', items: [{ kode: 'CV-0001', qty: 2 }] },
    }), { ...BASE_ENV, GUDANGAI_BACK_WRITES_ENABLED: 'true' });
    assert.equal(invalidDate.status, 400);
    assert.equal((await invalidDate.json()).code, 'INVALID_BACK_TRANSACTION');

    const oversized = await worker.fetch(request('/api/back', {
      method: 'POST',
      body: { action: 'submitTransaction', note: 'x'.repeat(66000) },
    }), { ...BASE_ENV, GUDANGAI_BACK_WRITES_ENABLED: 'true' });
    assert.equal(oversized.status, 413);
    assert.equal((await oversized.json()).code, 'REQUEST_TOO_LARGE');
  });
});

test('BACK writes remain disabled unless explicitly enabled after backend verification', async () => {
  let upstreamCalls = 0;
  await withMockFetch(async () => {
    upstreamCalls += 1;
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  }, async () => {
    const response = await worker.fetch(request('/api/back', {
      method: 'POST',
      body: { action: 'submitTransaction', type: 'MASUK', entity: 'CV', clientTxId: 'client-tx-0001', items: [{ kode: 'CV-0001', qty: 2 }] },
    }), BASE_ENV);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'BACK_WRITES_DISABLED');
    assert.equal(upstreamCalls, 0);
  });
});

test('BACK requires HTTPS endpoint and server token configuration', async () => {
  await withMockFetch(async () => { throw new Error('Apps Script must not be called'); }, async () => {
    const response = await worker.fetch(request('/api/back?action=health'), { ...BASE_ENV, GUDANGAI_BACK_API_URL: 'http://untrusted.example/exec' });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'BACK_NOT_CONFIGURED');
  });
});


test('FRONT executePairedMutation forwards the complete pair for an allowlisted Supabase user', async () => {
  const forwarded = [];
  const env = {
    ...BASE_ENV,
    GUDANGAI_SHEETS_API_URL: BACK_URL,
    GUDANGAI_SHEETS_API_SECRET: 'server-only-sheets-secret',
    FRONT_WRITE_USER_IDS: 'operator-1',
  };
  const pairPayload = {
    action: 'executePairedMutation',
    pairId: 'PAIR-TEST-685-001',
    source: { kodeBarang: 'PT-0001', qty: 4, tanggal: '2026-12-19', keterangan: 'Mutasi asal' },
    target: { kodeBarang: 'CV-0001', qty: 4, tanggal: '2026-12-19', keterangan: 'Mutasi tujuan' },
  };
  await withMockFetch(async (input, init) => {
    assert.equal(String(input), BACK_URL);
    const body = JSON.parse(init.body);
    forwarded.push(body);
    return new Response(JSON.stringify({ success: true, status: 'COMPLETED', pairId: body.pairId }), { status: 200 });
  }, async () => {
    const response = await worker.fetch(request('/api/front', { method: 'POST', body: pairPayload }), env);
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.status, 'COMPLETED');
  });
  assert.equal(forwarded.length, 1);
  assert.equal(forwarded[0].action, 'executePairedMutation');
  assert.equal(forwarded[0].pairId, pairPayload.pairId);
  assert.deepEqual(forwarded[0].source, pairPayload.source);
  assert.deepEqual(forwarded[0].target, pairPayload.target);
  for (const key of ['_allowNegativeStock', '_skipScriptLock', '_deferPostWriteSync']) {
    assert.equal(Object.hasOwn(forwarded[0], key), false);
    assert.equal(Object.hasOwn(forwarded[0].source, key), false);
    assert.equal(Object.hasOwn(forwarded[0].target, key), false);
  }
  assert.equal(forwarded[0].secret, 'server-only-sheets-secret');
});

test('FRONT executePairedMutation remains denied for a Supabase user outside FRONT_WRITE_USER_IDS', async () => {
  let upstreamCalls = 0;
  const env = {
    ...BASE_ENV,
    GUDANGAI_SHEETS_API_URL: BACK_URL,
    GUDANGAI_SHEETS_API_SECRET: 'server-only-sheets-secret',
    FRONT_WRITE_USER_IDS: 'another-user',
  };
  await withMockFetch(async () => {
    upstreamCalls += 1;
    throw new Error('Unauthorized writer must not reach Apps Script');
  }, async () => {
    const response = await worker.fetch(request('/api/front', {
      method: 'POST',
      body: { action: 'executePairedMutation', pairId: 'PAIR-DENIED', source: { kodeBarang: 'PT-0001', qty: 1 }, target: { kodeBarang: 'CV-0001', qty: 1 } },
    }), env);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'FRONT_WRITE_FORBIDDEN');
  });
  assert.equal(upstreamCalls, 0);
});

test('BACK classifies PT, WK, MM and BBPT as PT; BBCV as CV; only BB as BAHAN_BAKU', async () => {
  const forwarded = [];
  await withMockFetch(async (input, init) => {
    const body = JSON.parse(init.body);
    forwarded.push(body);
    return new Response(JSON.stringify({ success:true, status:'APPLIED' }), { status:200 });
  }, async () => {
    const env = { ...BASE_ENV, GUDANGAI_BACK_WRITES_ENABLED:'true' };
    const cases = [
      ['PT', 'PT-0001'],
      ['PT', 'WK-0001'],
      ['PT', 'MM-0001'],
      ['PT', 'BBPT-0001'],
      ['CV', 'BBCV-0001'],
      ['BAHAN_BAKU', 'BB-0001'],
    ];
    for (let i = 0; i < cases.length; i++) {
      const [entity, kode] = cases[i];
      const response = await worker.fetch(request('/api/back', {
        method:'POST',
        body:{ action:'submitTransaction', type:'MASUK', entity, clientTxId:'entity-prefix-'+String(i).padStart(4,'0'), items:[{ kode, qty:1 }] },
      }), env);
      assert.equal(response.status, 200, entity+' '+kode);
    }
    const wrong = await worker.fetch(request('/api/back', {
      method:'POST',
      body:{ action:'submitTransaction', type:'MASUK', entity:'BAHAN_BAKU', clientTxId:'entity-prefix-wrong', items:[{ kode:'BBPT-0002', qty:1 }] },
    }), env);
    assert.equal(wrong.status, 400);
    assert.equal((await wrong.json()).code, 'INVALID_BACK_TRANSACTION');
  });
  assert.deepEqual(forwarded.map((body) => [body.entity, body.items[0].kode]), [
    ['PT','PT-0001'], ['PT','WK-0001'], ['PT','MM-0001'],
    ['PT','BBPT-0001'], ['CV','BBCV-0001'], ['BAHAN_BAKU','BB-0001'],
  ]);
});
