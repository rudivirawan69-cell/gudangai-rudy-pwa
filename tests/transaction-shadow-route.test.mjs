import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const ORIGIN = 'https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev';
const SUPABASE_URL = 'https://shadow-project.supabase.co';
const SHEETS_URL = 'https://sheets.example/exec';
const input = (overrides = {}) => ({
  requestId: 'shadow-request-0001',
  transactionId: 'TX-SHADOW-0001',
  operation: 'BARANG_KELUAR',
  entity: 'CV',
  sku: 'CV-0001',
  qty: 10,
  transactionDate: '2026-12-18',
  ...overrides,
});
const request = (path, { method = 'POST', body = input(), token = 'valid-token' } = {}) =>
  new Request(`${ORIGIN}${path}`, {
    method,
    headers: {
      Origin: ORIGIN,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

class MemoryD1 {
  constructor() { this.rows = new Map(); this.queries = []; }
  prepare(sql) {
    this.queries.push(String(sql));
    return {
      bind: (...values) => ({
        first: async () => {
          const key = `${values[0]}|${values[1]}`;
          const row = this.rows.get(key);
          return row ? { ...row } : null;
        },
        run: async () => {
          const [id, userId, requestId, payloadHash, transactionId, transactionDate, operation, entity, sku, qty,
            availableQty, shortageQty, decision, reasonCode, sourceReadAt, createdAt] = values;
          const key = `${userId}|${requestId}`;
          if (this.rows.has(key)) return { meta: { changes: 0 } };
          this.rows.set(key, { id, user_id:userId, request_id:requestId, payload_hash:payloadHash,
            transaction_id:transactionId, transaction_date:transactionDate, operation, entity, sku, qty, available_qty:availableQty,
            shortage_qty:shortageQty, decision, reason_code:reasonCode, source_read_at:sourceReadAt,
            created_at:createdAt });
          return { meta: { changes: 1 } };
        },
      }),
    };
  }
}

function mockNetwork({ stock = { success:true, kode:'CV-0001', entitas:'CV', stockAkhir:4 }, auth = true } = {}) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    calls.push({ href, options });
    if (href === `${SUPABASE_URL}/auth/v1/user`) {
      return new Response(JSON.stringify(auth ? { id:'shadow-user-1' } : { message:'invalid' }), { status:auth ? 200 : 401 });
    }
    if (href === SHEETS_URL) {
      const body = JSON.parse(options.body);
      assert.equal(body.action, 'getStockByCode');
      assert.equal(body.kode, 'CV-0001');
      assert.equal(body.entitas, 'CV');
      assert.equal(body.client.mode, 'read_only');
      return new Response(JSON.stringify(stock), { status:200 });
    }
    throw new Error(`Unexpected network call: ${href}`);
  };
  return { calls, restore:() => { globalThis.fetch = originalFetch; } };
}

const env = (DB) => ({
  SUPABASE_URL,
  SUPABASE_ANON_KEY:'shadow-anon-key',
  ALLOWED_ORIGINS:ORIGIN,
  GUDANGAI_SHEETS_API_URL:SHEETS_URL,
  GUDANGAI_SHEETS_API_SECRET:'server-sheets-secret',
  FRONT_WRITE_USER_IDS:'shadow-user-1',
  GUDANGAI_TRANSACTION_SHADOW_ENABLED:'true',
  DB,
});


test('Shadow endpoint is disabled by default and performs no auth, stock, or D1 access', async () => {
  const network = mockNetwork();
  try {
    const response = await worker.fetch(request('/api/transaction-shadow/evaluate'), {
      ...env(new MemoryD1()), GUDANGAI_TRANSACTION_SHADOW_ENABLED:'false',
    });
    assert.equal(response.status, 404);
    assert.equal((await response.json()).code, 'SHADOW_DISABLED');
    assert.equal(network.calls.length, 0);
  } finally { network.restore(); }
});

test('Shadow endpoint rejects unauthenticated requests before reading stock or D1', async () => {
  const db = new MemoryD1();
  const network = mockNetwork({ auth:false });
  try {
    const response = await worker.fetch(request('/api/transaction-shadow/evaluate'), { ...env(db) });
    assert.equal(response.status, 401);
    assert.equal(network.calls.length, 1);
    assert.equal(network.calls[0].href, `${SUPABASE_URL}/auth/v1/user`);
    assert.equal(db.queries.length, 0);
    assert.equal(network.calls.some((call) => call.href === SHEETS_URL), false);
  } finally { network.restore(); }
});


test('Shadow endpoint denies authenticated users outside the existing warehouse writer allowlist', async () => {
  const db = new MemoryD1();
  const network = mockNetwork();
  try {
    const response = await worker.fetch(request('/api/transaction-shadow/evaluate'), {
      ...env(db), FRONT_WRITE_USER_IDS:'shadow-user-10',
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'SHADOW_USER_FORBIDDEN');
    assert.equal(network.calls.length, 1);
    assert.equal(network.calls[0].href, `${SUPABASE_URL}/auth/v1/user`);
    assert.equal(db.queries.length, 0);
    assert.equal(network.calls.some((call) => call.href === SHEETS_URL), false);
  } finally { network.restore(); }
});

test('Shadow endpoint rejects invalid payload before calling the read gateway', async () => {
  const network = mockNetwork();
  try {
    const response = await worker.fetch(request('/api/transaction-shadow/evaluate', {
      body: input({ operation:'SUBMIT_PO' }),
    }), env(new MemoryD1()));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'SHADOW_OPERATION_NOT_SUPPORTED');
    assert.equal(network.calls.length, 1);
  } finally { network.restore(); }
});

test('Shadow endpoint fails closed when D1 is not bound and does not read stock', async () => {
  const network = mockNetwork();
  try {
    const response = await worker.fetch(request('/api/transaction-shadow/evaluate'), env(null));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'SHADOW_LEDGER_NOT_CONFIGURED');
    assert.equal(network.calls.length, 1);
  } finally { network.restore(); }
});


test('Shadow endpoint rejects oversized payload before reading stock', async () => {
  const network = mockNetwork();
  try {
    const response = await worker.fetch(request('/api/transaction-shadow/evaluate', {
      body: input({ extra: 'x'.repeat(17000) }),
    }), env(new MemoryD1()));
    assert.equal(response.status, 413);
    assert.equal((await response.json()).code, 'REQUEST_TOO_LARGE');
    assert.equal(network.calls.length, 1);
  } finally { network.restore(); }
});

test('Shadow endpoint bounds chunked request bodies without relying on Content-Length', async () => {
  const network = mockNetwork();
  const chunks = [
    new Uint8Array(8 * 1024).fill(120),
    new Uint8Array(8 * 1024).fill(120),
    new Uint8Array(2 * 1024).fill(120),
  ];
  let nextChunk = 0;
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      if (nextChunk < chunks.length) controller.enqueue(chunks[nextChunk++]);
      else controller.close();
    },
    cancel() { cancelled = true; },
  });
  const streamedRequest = new Request(`${ORIGIN}/api/transaction-shadow/evaluate`, {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Authorization: 'Bearer valid-token',
      'content-type': 'application/json',
    },
    body,
    duplex: 'half',
  });
  try {
    const response = await worker.fetch(streamedRequest, env(new MemoryD1()));
    assert.equal(response.status, 413);
    assert.equal((await response.json()).code, 'REQUEST_TOO_LARGE');
    assert.equal(network.calls.length, 1);
    assert.equal(network.calls.some((call) => call.href === SHEETS_URL), false);
    assert.equal(cancelled, true);
  } finally { network.restore(); }
});

test('Shadow endpoint reads only getStockByCode and records shortage without invoking a writer', async () => {
  const db = new MemoryD1();
  const network = mockNetwork();
  try {
    const response = await worker.fetch(request('/api/transaction-shadow/evaluate'), env(db));
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.success, true);
    assert.equal(payload.decision, 'SHORTAGE');
    assert.equal(payload.availableQty, 4);
    assert.equal(payload.shortageQty, 6);
    assert.equal(db.rows.size, 1);
    assert.equal(network.calls.filter((call) => call.href === `${SUPABASE_URL}/auth/v1/user`).length, 1);
    assert.equal(network.calls.filter((call) => call.href === SHEETS_URL).length, 1);
    assert.equal(network.calls.some((call) => call.href.includes('/api/front') || call.href.includes('/api/back')), false);
    assert.equal(db.queries.some((sql) => /^INSERT INTO transaction_shadow_events/i.test(sql)), true);
    assert.equal(db.queries.every((sql) => /transaction_shadow_events/i.test(sql) && /^(SELECT|INSERT)\b/i.test(sql)), true);
    assert.equal(db.queries.some((sql) => /\b(UPDATE|DELETE|REPLACE)\b/i.test(sql)), false);
  } finally { network.restore(); }
});

test('Shadow endpoint returns the original event on replay and rejects request identity reuse', async () => {
  const db = new MemoryD1();
  const network = mockNetwork();
  try {
    const first = await worker.fetch(request('/api/transaction-shadow/evaluate'), env(db));
    assert.equal(first.status, 200);
    const replay = await worker.fetch(request('/api/transaction-shadow/evaluate'), env(db));
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).replayed, true);
    const conflict = await worker.fetch(request('/api/transaction-shadow/evaluate', {
      body: input({ qty: 11 }),
    }), env(db));
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).code, 'SHADOW_IDENTITY_CONFLICT');
    assert.equal(network.calls.filter((call) => call.href === SHEETS_URL).length, 1);
    assert.equal(db.rows.size, 1);
  } finally { network.restore(); }
});

test('Shadow endpoint records UNVERIFIABLE when the stock source fails', async () => {
  const db = new MemoryD1();
  const network = mockNetwork({ stock:{ success:false, code:'SHEETS_READ_FAILED' } });
  try {
    const response = await worker.fetch(request('/api/transaction-shadow/evaluate'), env(db));
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.decision, 'UNVERIFIABLE');
    assert.equal(db.rows.size, 1);
  } finally { network.restore(); }
});

test('Shadow endpoint accepts POST only', async () => {
  const network = mockNetwork();
  try {
    const response = await worker.fetch(request('/api/transaction-shadow/evaluate', { method:'GET', body:null }), env(new MemoryD1()));
    assert.equal(response.status, 405);
    assert.equal(network.calls.length, 0);
  } finally { network.restore(); }
});
