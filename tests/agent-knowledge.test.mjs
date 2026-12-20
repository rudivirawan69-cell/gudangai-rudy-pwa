import test from 'node:test';
import assert from 'node:assert/strict';
import { agentCorrelationId, logAgentAction } from '../cloudflare/agentObservability.js';
import worker, { getSkillLiveActions, validateLivePayload } from '../worker.js';

function validManifest(overrides = {}) {
  return {
    success: true,
    mode: 'manifest',
    spreadsheetTitle: "COLD STORAGE DESEMBER '26",
    sheetCount: 2,
    sheets: [{ name: 'Stock CV' }, { name: 'Stock PT' }],
    sourceReadAt: '2026-12-15T13:30:00.000Z',
    ...overrides,
  };
}

test('manifest schema and canonical UTC sourceReadAt are accepted', () => {
  assert.deepEqual(validateLivePayload('getAgentKnowledge', validManifest()), { ok: true, code: 'OK' });
});

test('missing/unsupported manifest mode is rejected', () => {
  const payload = validManifest();
  delete payload.mode;
  assert.equal(validateLivePayload('getAgentKnowledge', payload).code, 'AGENT_KNOWLEDGE_MODE_NOT_IMPLEMENTED');
});

test('context/overview/summary knowledge payloads are accepted with sourceReadAt', () => {
  const sourceReadAt = '2026-12-15T13:30:00.000Z';
  const context = {
    success: true,
    mode: 'context',
    architecture: { masterStockSheets: ['Stock CV', 'Stock PT'] },
    stockSummary: { aman: 10, waspada: 2, kritis: 1, topKritis: [] },
    movement7Days: [],
    poStatus: {},
    sourceReadAt,
  };
  assert.deepEqual(validateLivePayload('getAgentKnowledge', context), { ok: true, code: 'OK' });
  assert.deepEqual(validateLivePayload('getAgentKnowledge', { ...context, mode: 'overview' }), { ok: true, code: 'OK' });
  assert.deepEqual(validateLivePayload('getAgentKnowledge', { ...context, mode: 'summary' }), { ok: true, code: 'OK' });
});

test('mutation knowledge payload is accepted using the requested read-only mode and sourceReadAt', () => {
  const payload = {
    success: true,
    readOnly: true,
    count: 0,
    recommendations: [],
    sourceReadAt: '2026-12-15T13:30:00.000Z',
  };
  assert.deepEqual(validateLivePayload('getAgentKnowledge', payload, { mode: 'mutasi' }), { ok: true, code: 'OK' });
  assert.deepEqual(validateLivePayload('getAgentKnowledge', { ...payload, mode: 'mutation' }), { ok: true, code: 'OK' });
});

test('codegs skill routes through getAgentKnowledge read-only modes', () => {
  assert.deepEqual(getSkillLiveActions('codegs', 'Jelaskan ringkasan sistem dan kondisi gudang.'), ['getAgentKnowledge']);
  assert.deepEqual(getSkillLiveActions('codegs', 'Tampilkan rekomendasi mutasi stok.'), ['getAgentKnowledge']);
});

test('incorrect sheetCount is rejected', () => {
  assert.equal(validateLivePayload('getAgentKnowledge', validManifest({ sheetCount: 9 })).code, 'MANIFEST_SCHEMA_INVALID');
});

test('empty or duplicate sheet names are rejected', () => {
  assert.equal(validateLivePayload('getAgentKnowledge', validManifest({
    sheets: [{ name: 'Stock CV' }, { name: 'Stock CV' }],
  })).code, 'MANIFEST_NAMES_INVALID');
  assert.equal(validateLivePayload('getAgentKnowledge', validManifest({
    sheets: [{ name: 'Stock CV' }, { name: '  ' }],
  })).code, 'MANIFEST_NAMES_INVALID');
});

test('non-canonical WIB offset timestamp is rejected', () => {
  assert.equal(validateLivePayload('getAgentKnowledge', validManifest({
    sourceReadAt: '2026-12-15T20:30:00+07:00',
  })).code, 'SOURCE_TIMESTAMP_INVALID');
});

test('missing sourceReadAt is rejected', () => {
  const payload = validManifest();
  delete payload.sourceReadAt;
  assert.equal(validateLivePayload('getAgentKnowledge', payload).code, 'SOURCE_TIMESTAMP_MISSING');
});

test('backend success=false is rejected using its error code', () => {
  assert.equal(validateLivePayload('getAgentKnowledge', {
    success: false, code: 'APPS_SCRIPT_ERR',
  }).code, 'APPS_SCRIPT_ERR');
  assert.equal(validateLivePayload('getAgentKnowledge', {
    success: false,
  }).code, 'BACKEND_ERROR');
});

test('page, search, and registry payloads are accepted with canonical sourceReadAt', () => {
  const sourceReadAt = '2026-12-15T14:00:00.000Z';
  assert.deepEqual(validateLivePayload('getAgentKnowledge', {
    success: true, mode: 'page', sheetName: 'Stock CV', rows: [], sourceReadAt,
  }), { ok: true, code: 'OK' });
  assert.deepEqual(validateLivePayload('getAgentKnowledge', {
    success: true, mode: 'search', spreadsheetTitle: 'Cold Storage', results: [], sourceReadAt,
  }), { ok: true, code: 'OK' });
  assert.deepEqual(validateLivePayload('getAgentKnowledge', {
    success: true, mode: 'registry', knowledgeModes: ['manifest'], readActions: [], writeActions: [], sourceReadAt,
  }), { ok: true, code: 'OK' });
});

test('malformed mode schemas and non-canonical sourceReadAt are rejected', () => {
  const sourceReadAt = '2026-12-15T14:00:00.000Z';
  assert.equal(validateLivePayload('getAgentKnowledge', {
    success: true, mode: 'page', sheetName: ' ', rows: [], sourceReadAt,
  }).code, 'PAGE_SCHEMA_INVALID');
  assert.equal(validateLivePayload('getAgentKnowledge', {
    success: true, mode: 'search', spreadsheetTitle: 'Cold Storage', results: {}, sourceReadAt,
  }).code, 'SEARCH_SCHEMA_INVALID');
  assert.equal(validateLivePayload('getAgentKnowledge', {
    success: true, mode: 'registry', knowledgeModes: [], readActions: [], sourceReadAt,
  }).code, 'REGISTRY_SCHEMA_INVALID');
  assert.equal(validateLivePayload('getAgentKnowledge', validManifest({
    sourceReadAt: '2026-12-15T20:30:00+07:00',
  })).code, 'SOURCE_TIMESTAMP_INVALID');
});

test('read-only gateway validates manifest and rejects unsupported knowledge modes before upstream', async () => {
  const originalFetch = globalThis.fetch;
  const forwardedModes = [];
  globalThis.fetch = async (url, options) => {
    if (String(url) === 'https://project.supabase.co/auth/v1/user') {
      return new Response(JSON.stringify({ id: 'test-user' }), { status: 200 });
    }
    forwardedModes.push(JSON.parse(options.body).mode);
    return new Response(JSON.stringify(validManifest()), { status: 200 });
  };
  try {
    const manifestResponse = await worker.fetch(new Request('https://worker.example/api/data', {
      method: 'POST',
      headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'getAgentKnowledge' }),
    }), {
      SUPABASE_URL: 'https://project.supabase.co',
      SUPABASE_ANON_KEY: 'test-key',
      GUDANGAI_SHEETS_API_URL: 'https://sheets.example/exec',
      GUDANGAI_SHEETS_API_SECRET: 'server-secret',
    });
    assert.equal(manifestResponse.status, 200);
    const manifestBody = await manifestResponse.json();
    assert.equal(manifestBody.mode, 'manifest');
    assert.ok(manifestBody.correlationId);

    for (const mode of ['page', 'search', 'registry']) {
      const response = await worker.fetch(new Request('https://worker.example/api/data', {
        method: 'POST',
        headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'getAgentKnowledge', mode }),
      }), {
        SUPABASE_URL: 'https://project.supabase.co',
        SUPABASE_ANON_KEY: 'test-key',
        GUDANGAI_SHEETS_API_URL: 'https://sheets.example/exec',
        GUDANGAI_SHEETS_API_SECRET: 'server-secret',
      });
      assert.equal(response.status, 501);
      assert.equal((await response.json()).code, 'AGENT_KNOWLEDGE_MODE_NOT_IMPLEMENTED');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(forwardedModes, ['manifest']);
});

test('action logs use an allowlist and never serialize payload fields', () => {
  const captured = [];
  const original = console.log;
  console.log = (message) => captured.push(message);
  try {
    const cid = agentCorrelationId(new Request('https://example.test', {
      headers: { 'cf-ray': 'ray-abc-123' },
    }));
    assert.equal(cid, 'ray-abc-123');
    logAgentAction({
      action: 'getAgentKnowledge', skill: 'codegs', ok: false,
      code: 'MANIFEST_NAMES_INVALID', correlationId: cid, latencyMs: 84.7,
      raw: { stockAkhir: 999 }, data: [{ kode: 'SECRET_SKU' }],
      items: [{ nama: 'Ayam Fillet' }], rows: [['Rahasia']],
      params: { token: 'secret-token' },
    });
  } finally {
    console.log = original;
  }
  assert.equal(captured.length, 1);
  const parsed = JSON.parse(captured[0]);
  assert.equal(parsed.event, 'rubee.action');
  assert.equal(parsed.outcome, 'rejected');
  assert.equal(parsed.latencyMs, 85);
  for (const forbidden of ['raw', 'data', 'items', 'rows', 'params']) assert.equal(parsed[forbidden], undefined);
  assert.equal(captured[0].includes('SECRET_SKU'), false);
  assert.equal(captured[0].includes('secret-token'), false);
});
