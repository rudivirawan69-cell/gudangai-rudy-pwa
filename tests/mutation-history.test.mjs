import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const USER_ID = '67345910-7ec4-4a63-8a91-f026db40dff9';
const ACCESS_TOKEN = 'verified-user-session-token';
const ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'public-test-key',
  SUPABASE_SERVICE_ROLE_KEY: 'must-not-be-used-for-user-data',
};

async function invoke(method, path, body, fetchMock) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchMock;
  try {
    return await worker.fetch(new Request(`https://gudangai-rudy-pwa-69.workers.dev${path}`, {
      method,
      headers: { Authorization: `Bearer ${ACCESS_TOKEN}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }), ENV, {});
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function authResponse() {
  return new Response(JSON.stringify({ id: USER_ID, is_anonymous: false }), { status: 200 });
}

test('mutation-history requires a verified non-anonymous Supabase session', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ id: USER_ID, is_anonymous: true }), { status: 200 });
  try {
    const response = await worker.fetch(new Request('https://gudangai-rudy-pwa-69.workers.dev/api/mutation-history'), ENV, {});
    assert.equal(response.status, 401);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('mutation-history accepts a new DRAFT using the verified identity and user JWT', async () => {
  const calls = [];
  const record = {
    idempotency_key: 'MUTASI-HOLD-client-123', source: 'HOLD', from_entity: 'CV', to_entity: 'PT',
    from_code: 'CV-ITEM-01', to_code: 'PT-ITEM-01', item_name: 'Produk', qty: 3,
    unit: 'Pack', status: 'DRAFT', reason: 'Stock HOLD', stock_snapshot: {},
  };
  const response = await invoke('POST', '/api/mutation-history', record, async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/auth/v1/user')) return authResponse();
    if (options.method === 'POST') return new Response(JSON.stringify([{ ...record, id: 'f3d56f7b-d33f-47d3-9c08-41e8f2bc6a3f', user_id: USER_ID }]), { status: 201 });
    return new Response('[]', { status: 200 });
  });
  assert.equal(response.status, 201);
  const payload = await response.json();
  assert.equal(payload.success, true);
  assert.equal(payload.item.user_id, USER_ID);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(({ options }) => options.headers?.Authorization === `Bearer ${ACCESS_TOKEN}`));
  assert.ok(calls.filter(({ url }) => url.includes('/rest/v1/')).every(({ options }) => options.headers.apikey === 'public-test-key'));
  const inserted = JSON.parse(calls.at(-1).options.body);
  assert.equal(inserted.user_id, USER_ID);
  assert.equal(inserted.status, 'DRAFT');
});

test('mutation-history refuses to create a non-DRAFT record', async () => {
  const response = await invoke('POST', '/api/mutation-history', {
    idempotency_key: 'MUTASI-HOLD-client-124', source: 'HOLD', from_entity: 'CV', to_entity: 'PT',
    item_name: 'Produk', qty: 3, status: 'EXECUTED',
  }, async (url) => String(url).endsWith('/auth/v1/user') ? authResponse() : assert.fail('Database call must not happen for invalid status'));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'INVALID_INITIAL_STATUS');
});

test('ingat: stores a private memory for the verified account using the user JWT', async () => {
  const calls = [];
  const response = await invoke('POST', '/api/agent', { message: 'ingat: utamakan cek PO aktif dulu' }, async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/auth/v1/user')) return authResponse();
    assert.equal(String(url).includes('/rest/v1/agent_memories'), true);
    return new Response(JSON.stringify([{ id: 'f3d56f7b-d33f-47d3-9c08-41e8f2bc6a3f' }]), { status: 201 });
  });
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.success, true);
  assert.match(payload.reply, /berhasil disimpan/i);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(({ options }) => options.headers?.Authorization === `Bearer ${ACCESS_TOKEN}`));
  const memory = JSON.parse(calls[1].options.body);
  assert.equal(memory.user_id, USER_ID);
  assert.equal(memory.content, 'utamakan cek PO aktif dulu');
  assert.equal(memory.scope, 'global');
  assert.equal(memory.source, 'rubee-operator');
});
