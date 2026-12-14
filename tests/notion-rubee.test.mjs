import test from 'node:test';
import assert from 'node:assert/strict';
import { extractNotionSearchQuery, gatherNotionDocumentation, isNotionDocumentationIntent, parseAllowedNotionUserIds } from '../server/notion-rubee.js';

const USER = '11111111-2222-4333-8444-555555555555';
const PAGE = '436a70e4-2674-81f6-8fd6-d0f0ae67a7f8';
const OTHER_PAGE = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const env = {
  NOTION_API_KEY: 'server-only-token',
  NOTION_ALLOWED_PAGE_IDS: PAGE,
  NOTION_ALLOWED_USER_IDS: USER,
};

test('Notion intent detection and search query extraction are bounded', () => {
  assert.equal(isNotionDocumentationIntent('Cari dokumentasi proyek di Notion tentang Rubee'), true);
  assert.equal(isNotionDocumentationIntent('Cek stok CV-0001'), false);
  assert.ok(extractNotionSearchQuery('Tolong cari dokumentasi Notion tentang integrasi Rubee').length <= 120);
  assert.deepEqual(parseAllowedNotionUserIds(`${USER},invalid,${USER}`), [USER]);
});

test('Notion reader denies users outside explicit Supabase user allowlist before network access', async () => {
  let calls = 0;
  const result = await gatherNotionDocumentation(env, OTHER_PAGE, 'Cari dokumentasi Notion', async () => {
    calls += 1;
    throw new Error('Network must not be called');
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
  assert.equal(result.code, 'NOTION_ACCESS_FORBIDDEN');
  assert.equal(calls, 0);
});

test('Notion reader fails closed when server token or page allowlist is missing', async () => {
  const noToken = await gatherNotionDocumentation({ ...env, NOTION_API_KEY: '' }, USER, 'Cari dokumentasi Notion');
  const noPages = await gatherNotionDocumentation({ ...env, NOTION_ALLOWED_PAGE_IDS: '' }, USER, 'Cari dokumentasi Notion');
  assert.equal(noToken.code, 'NOTION_NOT_CONFIGURED');
  assert.equal(noPages.code, 'NOTION_NOT_CONFIGURED');
});

test('Notion reader searches and reads only allowlisted pages with bounded content', async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const parsed = new URL(String(url));
    calls.push({ url: parsed.toString(), options });
    assert.equal(options.headers.Authorization, 'Bearer server-only-token');
    assert.equal(parsed.origin, 'https://api.notion.com');
    if (parsed.pathname === '/v1/search') {
      return new Response(JSON.stringify({ results: [
        { object: 'page', id: PAGE, properties: { title: { type: 'title', title: [{ plain_text: 'Rubee Architecture' }] } } },
        { object: 'page', id: OTHER_PAGE, properties: { title: { type: 'title', title: [{ plain_text: 'Not allowlisted' }] } } },
      ] }), { status: 200 });
    }
    if (parsed.pathname === `/v1/pages/${PAGE.replace(/-/g, '')}`) {
      return new Response(JSON.stringify({ object: 'page', id: PAGE, properties: { title: { type: 'title', title: [{ plain_text: 'Rubee Architecture' }] } } }), { status: 200 });
    }
    if (parsed.pathname === `/v1/blocks/${PAGE.replace(/-/g, '')}/children`) {
      return new Response(JSON.stringify({ results: [
        { id: 'block-1', type: 'paragraph', paragraph: { rich_text: [{ plain_text: 'Dokumentasi arsitektur Rubee.' }] } },
      ], has_more: false }), { status: 200 });
    }
    throw new Error(`Unexpected Notion endpoint: ${parsed.pathname}`);
  };
  const result = await gatherNotionDocumentation(env, USER, 'Tolong cari dokumentasi Notion tentang Rubee', fetchImpl);
  assert.equal(result.ok, true);
  assert.equal(result.pages.length, 1);
  assert.equal(result.pages[0].id, PAGE.replace(/-/g, ''));
  assert.equal(result.pages[0].title, 'Rubee Architecture');
  assert.match(result.pages[0].content, /Dokumentasi arsitektur Rubee/);
  assert.equal(calls.length, 3);
  assert.equal(calls.some((call) => call.url.includes(OTHER_PAGE.replace(/-/g, ''))), false);
});

test('non-Notion messages do not access Notion', async () => {
  let calls = 0;
  const result = await gatherNotionDocumentation(env, USER, 'Halo Rubee', async () => {
    calls += 1;
    throw new Error('Notion should not be called');
  });
  assert.equal(result, null);
  assert.equal(calls, 0);
});
