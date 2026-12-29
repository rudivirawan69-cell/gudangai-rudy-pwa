import test from 'node:test';
import assert from 'node:assert/strict';
import { agentCorrelationId, logAgentAction } from '../cloudflare/agentObservability.js';
import worker, { getSkillLiveActions, normalizeSourceReadAt, resolveAgentKnowledgeRequest, validateLivePayload } from '../worker.js';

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
  assert.deepEqual(getSkillLiveActions('codegs', 'Jelaskan dokumentasi fungsi Code.gs.'), ['getAgentKnowledge']);
  assert.deepEqual(getSkillLiveActions('codegs', 'Tampilkan rekomendasi mutasi stok.'), ['getAgentKnowledge']);
});

test('Code.gs knowledge intent selects manifest, context, page, search, registry and mutation modes', () => {
  assert.deepEqual(resolveAgentKnowledgeRequest('Tampilkan semua tab spreadsheet', 'codegs'), { mode:'manifest' });
  assert.deepEqual(resolveAgentKnowledgeRequest('Jelaskan struktur operasional spreadsheet', 'codegs'), { mode:'context' });
  assert.deepEqual(resolveAgentKnowledgeRequest('Baca isi sheet Stock CV', 'codegs'), { mode:'page', sheetName:'Stock CV', limit:25 });
  assert.deepEqual(resolveAgentKnowledgeRequest('Cari fungsi getAllStock di Code.gs', 'codegs'), { mode:'search', query:'fungsi getAllStock di Code.gs', limit:24 });
  assert.deepEqual(resolveAgentKnowledgeRequest('Tampilkan registry Agent Knowledge', 'codegs'), { mode:'registry' });
  assert.deepEqual(resolveAgentKnowledgeRequest('Siapkan rekomendasi mutasi CV ke PT', 'codegs'), { mode:'mutasi' });
});

test('Code.gs search/page/registry intents are routed to knowledge, not stock name search', () => {
  assert.deepEqual(getSkillLiveActions('codegs', 'Cari fungsi doPost di Code.gs.'), ['getAgentKnowledge']);
  assert.deepEqual(getSkillLiveActions('codegs', 'Baca isi sheet Stock CV.'), ['getAgentKnowledge']);
  assert.deepEqual(getSkillLiveActions('codegs', 'Tampilkan registry Agent Knowledge.'), ['getAgentKnowledge']);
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

test('WIB offset timestamp is accepted and canonicalized to UTC', () => {
  const sourceReadAt = '2026-12-15T20:30:00+07:00';
  assert.deepEqual(validateLivePayload('getAgentKnowledge', validManifest({ sourceReadAt })), { ok:true, code:'OK' });
  assert.equal(normalizeSourceReadAt(sourceReadAt), '2026-12-15T13:30:00.000Z');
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

test('malformed mode schemas and timezone-less sourceReadAt are rejected', () => {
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
    sourceReadAt: '2026-12-15T20:30:00',
  })).code, 'SOURCE_TIMESTAMP_INVALID');
});

test('read-only gateway proxies every implemented Apps Script knowledge mode and rejects unknown modes before upstream', async () => {
  const originalFetch = globalThis.fetch;
  const forwardedModes = [];
  const sourceReadAt = '2026-12-15T13:30:00.000Z';
  const payloadFor = (mode) => {
    if (mode === 'manifest') return validManifest();
    if (mode === 'context') return {
      success:true, mode:'context', architecture:{ masterStockSheets:['Stock CV','Stock PT'] },
      stockSummary:{ aman:10, waspada:2, kritis:1, topKritis:[] },
      movement7Days:[], poStatus:{}, sourceReadAt,
    };
    if (mode === 'page') return { success:true, mode:'page', sheetName:'Stock CV', rows:[], sourceReadAt };
    if (mode === 'search') return { success:true, mode:'search', spreadsheetTitle:'Cold Storage', results:[], sourceReadAt };
    if (mode === 'registry') return { success:true, mode:'registry', knowledgeModes:['manifest','context','page','search','registry','mutasi'], readActions:[], writeActions:[], sourceReadAt };
    if (mode === 'mutasi') return { success:true, mode:'mutasi', readOnly:true, count:0, recommendations:[], sourceReadAt };
    throw new Error('Unexpected mode: ' + mode);
  };
  globalThis.fetch = async (url, options) => {
    if (String(url) === 'https://project.supabase.co/auth/v1/user') {
      return new Response(JSON.stringify({ id: 'test-user' }), { status: 200 });
    }
    const body = JSON.parse(options.body);
    forwardedModes.push(body.mode);
    return new Response(JSON.stringify(payloadFor(body.mode)), { status: 200 });
  };
  try {
    const env = {
      SUPABASE_URL: 'https://project.supabase.co',
      SUPABASE_ANON_KEY: 'test-key',
      GUDANGAI_SHEETS_API_URL: 'https://sheets.example/exec',
      GUDANGAI_SHEETS_API_SECRET: 'server-secret',
    };
    for (const mode of ['manifest','context','page','search','registry','mutasi','mutation']) {
      const response = await worker.fetch(new Request('https://worker.example/api/data', {
        method: 'POST',
        headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'getAgentKnowledge', mode }),
      }), env);
      assert.equal(response.status, 200, mode);
      const body = await response.json();
      assert.equal(body.success, true, mode);
      assert.equal(body.mode, mode === 'mutation' ? 'mutasi' : mode, mode);
      assert.equal(body.permissions, 'read_only');
      assert.ok(body.correlationId);
    }
    const unsupported = await worker.fetch(new Request('https://worker.example/api/data', {
      method: 'POST',
      headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'getAgentKnowledge', mode:'write' }),
    }), env);
    assert.equal(unsupported.status, 501);
    assert.equal((await unsupported.json()).code, 'AGENT_KNOWLEDGE_MODE_NOT_IMPLEMENTED');
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(forwardedModes, ['manifest','context','page','search','registry','mutasi','mutasi']);
});

test('Front proxy accepts and validates context and mutation knowledge modes as read-only', async () => {
  const originalFetch = globalThis.fetch;
  const forwarded = [];
  const sourceReadAt = '2026-12-15T13:30:00.000Z';
  globalThis.fetch = async (url, options) => {
    if (String(url) === 'https://project.supabase.co/auth/v1/user') {
      return new Response(JSON.stringify({ id:'front-test-user' }), { status:200 });
    }
    const request = JSON.parse(options.body);
    forwarded.push(request.mode);
    const payload = request.mode === 'context'
      ? { success:true, mode:'context', architecture:{ masterStockSheets:['Stock CV'] },
          stockSummary:{ aman:1, waspada:0, kritis:0, topKritis:[] }, movement7Days:[], poStatus:{}, sourceReadAt }
      : { success:true, mode:'mutasi', readOnly:true, count:0, recommendations:[], sourceReadAt };
    return new Response(JSON.stringify(payload), { status:200 });
  };
  try {
    const env = {
      SUPABASE_URL:'https://project.supabase.co',
      SUPABASE_ANON_KEY:'test-key',
      GUDANGAI_SHEETS_API_URL:'https://sheets.example/exec',
      GUDANGAI_SHEETS_API_SECRET:'server-secret',
    };
    for (const mode of ['context','mutation']) {
      const response = await worker.fetch(new Request('https://worker.example/api/front', {
        method:'POST',
        headers:{ authorization:'Bearer test-token', 'content-type':'application/json' },
        body:JSON.stringify({ action:'getAgentKnowledge', mode }),
      }), env);
      assert.equal(response.status, 200, mode);
      const body = await response.json();
      assert.equal(body.success, true);
      assert.equal(body.mode, mode === 'mutation' ? 'mutasi' : mode);
      assert.equal(body.actor, 'front-test-user');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(forwarded, ['context','mutasi']);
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


test('sourceReadAt accepts strict ISO timestamps with offsets and canonicalizes to UTC', () => {
  assert.equal(normalizeSourceReadAt('2026-12-29T19:59:05+07:00'), '2026-12-29T12:59:05.000Z');
  assert.equal(normalizeSourceReadAt('2026-12-29T12:59:05.373Z'), '2026-12-29T12:59:05.373Z');
});

test('sourceReadAt interprets legacy BACK wall-clock timestamps as Jakarta time, not UTC', () => {
  assert.equal(normalizeSourceReadAt('2026-12-29 19:59:05'), '2026-12-29T12:59:05.000Z');
});

test('sourceReadAt rejects missing timezone, ambiguous date strings, and invalid calendar values', () => {
  assert.equal(normalizeSourceReadAt('2026-12-29T19:59:05'), null);
  assert.equal(normalizeSourceReadAt('29/12/2026 19:59:05'), null);
  assert.equal(normalizeSourceReadAt('2026-02-31T19:59:05Z'), null);
  assert.equal(normalizeSourceReadAt(null), null);
});

test('Agent observability records only a bounded raw timestamp diagnostic', () => {
  const originalLog = console.log;
  let record;
  console.log = (value) => { record = JSON.parse(value); };
  try {
    logAgentAction({ action:'getAgentKnowledge', ok:false, code:'SOURCE_TIMESTAMP_INVALID',
      sourceReadAtRaw:'2026-12-29 19:59:05' + 'x'.repeat(100) });
  } finally {
    console.log = originalLog;
  }
  assert.equal(record.sourceReadAtRaw.length, 64);
  assert.equal(record.code, 'SOURCE_TIMESTAMP_INVALID');
});


test('stock reads accept offset timestamps and preserve fail-closed timestamp validation', () => {
  const payload = { success:true, count:0, items:[], sourceReadAt:'2026-12-29T19:59:05+07:00' };
  assert.deepEqual(validateLivePayload('getAllStock', payload), { ok:true });
  assert.equal(validateLivePayload('getAllStock', { ...payload, sourceReadAt:'2026-12-29 19:59:05' }).ok, true);
  const invalid = validateLivePayload('getAllStock', { ...payload, sourceReadAt:'29/12/2026 19:59:05' });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, 'SOURCE_TIMESTAMP_INVALID');
});
