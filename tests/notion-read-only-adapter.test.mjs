import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotionReadOnlyAdapter, parseAllowedNotionPageIds, NOTION_READ_ONLY_CONTRACT } from '../server/notion-read-only-adapter.js';

const ALLOWED = '436a70e4-2674-81f6-8fd6-d0f0ae67a7f8';
const OTHER = '11111111-2222-3333-4444-555555555555';
const page = (id, title) => ({ object: 'page', id, url: `https://www.notion.so/${id.replace(/-/g, '')}`,
  last_edited_time: '2026-12-14T00:00:00.000Z', properties: { title: { type: 'title', title: [{ plain_text: title }] } } });
const jsonResponse = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

test('allowlist parser normalizes UUIDs and removes invalid/duplicate entries', () => {
  assert.deepEqual(parseAllowedNotionPageIds(` ${ALLOWED},${ALLOWED.replace(/-/g, '')},bad `), [ALLOWED.replace(/-/g, '')]);
});
test('adapter is read-only and requires a server token plus explicit allowlist', () => {
  assert.deepEqual(NOTION_READ_ONLY_CONTRACT.operations, ['search', 'getPage']);
  assert.equal(NOTION_READ_ONLY_CONTRACT.writable, false);
  assert.throws(() => createNotionReadOnlyAdapter({ token: '', allowedPageIds: [ALLOWED] }), /NOTION_API_KEY/);
  assert.throws(() => createNotionReadOnlyAdapter({ token: 'secret', allowedPageIds: [] }), /NOTION_ALLOWED_PAGE_IDS/);
});
test('search sends a read query and returns only explicitly allowlisted pages', async () => {
  const calls = [];
  const adapter = createNotionReadOnlyAdapter({ token: 'server-secret', allowedPageIds: [ALLOWED],
    fetchImpl: async (url, options) => { calls.push({ url: String(url), options }); return jsonResponse({ results: [page(ALLOWED, 'GudangAI Docs'), page(OTHER, 'Private page')] }); } });
  const result = await adapter.search('GudangAI');
  assert.equal(result.results.length, 1); assert.equal(result.results[0].title, 'GudangAI Docs');
  assert.equal(calls[0].options.method, 'POST'); assert.equal(new URL(calls[0].url).pathname, '/v1/search');
  assert.equal(JSON.parse(calls[0].options.body).query, 'GudangAI');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer server-secret');
  assert.equal(calls[0].options.headers['Notion-Version'], '2022-06-28');
});
test('search bounds query length and result count', async () => {
  let body; const adapter = createNotionReadOnlyAdapter({ token: 'secret', allowedPageIds: [ALLOWED],
    fetchImpl: async (_url, options) => { body = JSON.parse(options.body); return jsonResponse({ results: [] }); } });
  await adapter.search('x'.repeat(200), { limit: 100 }); assert.equal(body.query.length, 120); assert.equal(body.page_size, 10);
});
test('getPage rejects non-allowlisted IDs before network access', async () => {
  let calls = 0; const adapter = createNotionReadOnlyAdapter({ token: 'secret', allowedPageIds: [ALLOWED],
    fetchImpl: async () => { calls += 1; return jsonResponse({}); } });
  await assert.rejects(adapter.getPage(OTHER), { status: 403, code: 'NOTION_PAGE_NOT_ALLOWLISTED' }); assert.equal(calls, 0);
});
test('getPage reads metadata and block children using GET only', async () => {
  const calls = []; const adapter = createNotionReadOnlyAdapter({ token: 'secret', allowedPageIds: [ALLOWED],
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), method: options.method || 'GET' });
      if (new URL(String(url)).pathname === `/v1/pages/${ALLOWED.replace(/-/g, '')}`) return jsonResponse(page(ALLOWED, 'GudangAI Hub'));
      return jsonResponse({ results: [
        { id: 'block-1', type: 'heading_1', heading_1: { rich_text: [{ plain_text: 'Arsitektur' }] }, has_children: false },
        { id: 'block-2', type: 'paragraph', paragraph: { rich_text: [{ plain_text: 'Adapter hanya membaca dokumentasi.' }] }, has_children: false },
      ], has_more: false });
    } });
  const result = await adapter.getPage(ALLOWED);
  assert.equal(result.page.title, 'GudangAI Hub'); assert.match(result.content, /Arsitektur/);
  assert.match(result.content, /Adapter hanya membaca dokumentasi/);
  assert.ok(calls.every((call) => call.method === 'GET')); assert.ok(calls.some((call) => new URL(call.url).pathname.endsWith('/children')));
});
test('provider errors are sanitized and never echo response body or token', async () => {
  const adapter = createNotionReadOnlyAdapter({ token: 'top-secret-token', allowedPageIds: [ALLOWED],
    fetchImpl: async () => jsonResponse({ message: 'sensitive provider detail' }, 401) });
  await assert.rejects(adapter.search('docs'), (error) => {
    assert.equal(error.code, 'NOTION_AUTH_INVALID');
    assert.equal(error.status, 502);
    assert.equal(error.message.includes('top-secret-token'), false);
    assert.equal(error.message.includes('sensitive provider detail'), false); return true;
  });
});

test('Notion 403 capability failures and 404 inaccessible pages have distinct safe codes', async () => {
  const cases = [
    [403, 'NOTION_CAPABILITY_MISSING', 502, /capability read content/],
    [404, 'NOTION_PAGE_NOT_ACCESSIBLE', 404, /tidak ditemukan atau belum dibagikan/],
  ];
  for (const [status, expectedCode, expectedStatus, messagePattern] of cases) {
    const adapter = createNotionReadOnlyAdapter({ token: 'secret', allowedPageIds: [ALLOWED],
      fetchImpl: async () => jsonResponse({}, status) });
    await assert.rejects(adapter.getPage(ALLOWED), (error) => {
      assert.equal(error.code, expectedCode);
      assert.equal(error.status, expectedStatus);
      assert.match(error.message, messagePattern);
      return true;
    });
  }
});

test('rate-limit retry guidance is preserved as structured metadata', async () => {
  const adapter = createNotionReadOnlyAdapter({ token: 'secret', allowedPageIds: [ALLOWED],
    fetchImpl: async () => new Response('{}', { status:429, headers:{ 'Retry-After':'3' } }) });
  await assert.rejects(adapter.search('docs'), (error) => {
    assert.equal(error.code, 'NOTION_RATE_LIMITED');
    assert.equal(error.retryAfter, 3);
    return true;
  });
});

test('page identity mismatches retain an allowlist-specific error code', async () => {
  const adapter = createNotionReadOnlyAdapter({ token: 'secret', allowedPageIds: [ALLOWED],
    fetchImpl: async () => jsonResponse(page(OTHER, 'Different page')) });
  await assert.rejects(adapter.getPage(ALLOWED), {
    code:'NOTION_PAGE_NOT_ALLOWLISTED', status:403,
  });
});

test('rate limits and provider failures use stable safe error codes', async () => {
  const cases = [[429, 'NOTION_RATE_LIMITED', 503], [500, 'NOTION_PROVIDER_ERROR', 502]];
  for (const [httpStatus, code, status] of cases) {
    const adapter = createNotionReadOnlyAdapter({ token: 'secret', allowedPageIds: [ALLOWED],
      fetchImpl: async () => jsonResponse({ private: 'not exposed' }, httpStatus) });
    await assert.rejects(adapter.search('docs'), (error) => {
      assert.equal(error.code, code);
      assert.equal(error.status, status);
      assert.equal(error.message.includes('not exposed'), false);
      return true;
    });
  }
});

test('timeouts and malformed provider JSON are classified safely', async () => {
  const timed = createNotionReadOnlyAdapter({ token: 'secret', allowedPageIds: [ALLOWED], timeoutMs: 5,
    fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
    }) });
  await assert.rejects(timed.search('docs'), { code: 'NOTION_TIMEOUT', status: 504 });

  const malformed = createNotionReadOnlyAdapter({ token: 'secret', allowedPageIds: [ALLOWED],
    fetchImpl: async () => new Response('{', { status: 200 }) });
  await assert.rejects(malformed.search('docs'), { code: 'NOTION_PROVIDER_ERROR', status: 502 });
});
