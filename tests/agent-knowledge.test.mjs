import test from 'node:test';
import assert from 'node:assert/strict';
import { agentCorrelationId, logAgentAction } from '../cloudflare/agentObservability.js';
import { validateLivePayload } from '../worker.js';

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
  assert.deepEqual(validateLivePayload('getAgentKnowledge', validManifest()), { ok: true });
});

test('missing/unsupported manifest mode is rejected', () => {
  const payload = validManifest();
  delete payload.mode;
  assert.equal(validateLivePayload('getAgentKnowledge', payload).code, 'AGENT_KNOWLEDGE_MODE_NOT_IMPLEMENTED');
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
