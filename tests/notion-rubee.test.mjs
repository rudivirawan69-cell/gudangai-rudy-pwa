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
  assert.equal(result.code, 'NOTION_USER_FORBIDDEN');
  assert.equal(calls, 0);
});

test('Notion reader fails closed when server token or page allowlist is missing', async () => {
  const noToken = await gatherNotionDocumentation({ ...env, NOTION_API_KEY: '' }, USER, 'Cari dokumentasi Notion');
  const noPages = await gatherNotionDocumentation({ ...env, NOTION_ALLOWED_PAGE_IDS: '' }, USER, 'Cari dokumentasi Notion');
  assert.equal(noToken.code, 'NOTION_NOT_CONFIGURED');
  assert.equal(noPages.code, 'NOTION_NOT_CONFIGURED');
});

test('Rubee reads an allowlisted hub even when the requested topic is not in its page title', async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const parsed = new URL(String(url));
    calls.push({ url: parsed.toString(), options });
    assert.equal(options.headers.Authorization, 'Bearer server-only-token');
    assert.equal(parsed.origin, 'https://api.notion.com');
    assert.notEqual(parsed.pathname, '/v1/search', 'Rubee must not depend on Notion title-only search');
    if (parsed.pathname === `/v1/pages/${PAGE.replace(/-/g, '')}`) {
      return new Response(JSON.stringify({ object: 'page', id: PAGE,
        properties: { title: { type: 'title', title: [{ plain_text: 'GudangAI PWA — Hub Dokumentasi Proyek' }] } } }), { status: 200 });
    }
    if (parsed.pathname === `/v1/blocks/${PAGE.replace(/-/g, '')}/children`) {
      return new Response(JSON.stringify({ results: [
        { id: 'block-1', type: 'paragraph', paragraph: { rich_text: [{ plain_text: 'Arsitektur Rubee menggunakan Workers AI dan adapter Notion read-only.' }] } },
      ], has_more: false }), { status: 200 });
    }
    throw new Error(`Unexpected Notion endpoint: ${parsed.pathname}`);
  };
  const result = await gatherNotionDocumentation(env, USER,
    'Cari dokumentasi Notion tentang arsitektur Rubee dan integrasi Notion', fetchImpl);
  assert.equal(result.ok, true);
  assert.equal(result.pages.length, 1);
  assert.equal(result.pages[0].id, PAGE.replace(/-/g, ''));
  assert.equal(result.pages[0].title, 'GudangAI PWA — Hub Dokumentasi Proyek');
  assert.equal(result.pages[0].source, 'notion');
  assert.ok(Number.isFinite(Date.parse(result.pages[0].retrievedAt)));
  assert.match(result.pages[0].content, /Arsitektur Rubee menggunakan Workers AI/);
  assert.equal(calls.length, 2);
});

test('Notion reader never reads a page outside the explicit allowlist', async () => {
  const calls = [];
  const singlePageEnv = { ...env, NOTION_ALLOWED_PAGE_IDS: PAGE };
  const fetchImpl = async (url, options = {}) => {
    const parsed = new URL(String(url));
    calls.push(parsed.pathname);
    assert.equal(options.headers.Authorization, 'Bearer server-only-token');
    if (parsed.pathname === `/v1/pages/${PAGE.replace(/-/g, '')}`) {
      return new Response(JSON.stringify({ object: 'page', id: PAGE,
        properties: { title: { type: 'title', title: [{ plain_text: 'Allowed page' }] } } }), { status: 200 });
    }
    if (parsed.pathname === `/v1/blocks/${PAGE.replace(/-/g, '')}/children`) {
      return new Response(JSON.stringify({ results: [], has_more: false }), { status: 200 });
    }
    throw new Error(`Unexpected or non-allowlisted Notion endpoint: ${parsed.pathname}`);
  };
  const result = await gatherNotionDocumentation(singlePageEnv, USER, 'Cari dokumentasi Notion', fetchImpl);
  assert.equal(result.ok, false);
  assert.equal(result.status, 422);
  assert.equal(result.code, 'NOTION_EMPTY_CONTENT');
  assert.equal(Object.hasOwn(result, 'pages'), false);
  assert.equal(calls.some((path) => path.includes(OTHER_PAGE.replace(/-/g, ''))), false);
});

test('all page read failures return an explicit failure instead of successful empty results', async () => {
  const result = await gatherNotionDocumentation(env, USER, 'Cari dokumentasi Notion', async () =>
    new Response('{}', { status: 404 }));
  assert.equal(result.ok, false);
  assert.equal(result.status, 404);
  assert.equal(result.code, 'NOTION_PAGE_NOT_ACCESSIBLE');
  assert.equal(Object.hasOwn(result, 'pages'), false);
  assert.equal(result.failures.length, 1);
});

test('empty readable pages do not hide a failure from another allowlisted page', async () => {
  const twoPages = { ...env, NOTION_ALLOWED_PAGE_IDS: `${PAGE},${OTHER_PAGE}` };
  const fetchImpl = async (url) => {
    const path = new URL(String(url)).pathname;
    if (path === `/v1/pages/${PAGE.replace(/-/g, '')}`) {
      return new Response(JSON.stringify({ object: 'page', id: PAGE,
        properties: { title: { type: 'title', title: [{ plain_text: 'Empty hub' }] } } }), { status: 200 });
    }
    if (path === `/v1/blocks/${PAGE.replace(/-/g, '')}/children`) {
      return new Response(JSON.stringify({ results: [], has_more: false }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  const result = await gatherNotionDocumentation(twoPages, USER, 'Cari dokumentasi Notion', fetchImpl);
  assert.equal(result.ok, false);
  assert.equal(result.code, 'NOTION_PAGE_NOT_ACCESSIBLE');
  assert.equal(result.status, 404);
  assert.equal(result.failures.length, 1);
  assert.equal(Object.hasOwn(result, 'pages'), false);
});

test('partial Notion failures preserve readable pages and report failures by stable code', async () => {
  const twoPages = { ...env, NOTION_ALLOWED_PAGE_IDS: `${PAGE},${OTHER_PAGE}` };
  const fetchImpl = async (url) => {
    const path = new URL(String(url)).pathname;
    if (path === `/v1/pages/${PAGE.replace(/-/g, '')}`) {
      return new Response(JSON.stringify({ object: 'page', id: PAGE,
        properties: { title: { type: 'title', title: [{ plain_text: 'Allowed hub' }] } } }), { status: 200 });
    }
    if (path === `/v1/blocks/${PAGE.replace(/-/g, '')}/children`) {
      return new Response(JSON.stringify({ results: [
        { id: 'block-1', type: 'paragraph', paragraph: { rich_text: [{ plain_text: 'Readable content' }] } },
      ], has_more: false }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  const result = await gatherNotionDocumentation(twoPages, USER, 'Cari dokumentasi Notion', fetchImpl);
  assert.equal(result.ok, true);
  assert.equal(result.partial, true);
  assert.equal(result.pages.length, 1);
  assert.equal(result.pages[0].source, 'notion');
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].code, 'NOTION_PAGE_NOT_ACCESSIBLE');
});

test('missing Notion read-content capability is reported distinctly from a page allowlist failure', async () => {
  const result = await gatherNotionDocumentation(env, USER, 'Cari dokumentasi Notion', async () =>
    new Response('{}', { status: 403 }));
  assert.equal(result.ok, false);
  assert.equal(result.code, 'NOTION_CAPABILITY_MISSING');
  assert.equal(result.status, 502);
  assert.match(result.error, /capability read content/);
});

test('invalid Notion token is classified separately from a missing or unshared page', async () => {
  const result = await gatherNotionDocumentation(env, USER, 'Cari dokumentasi Notion', async () =>
    new Response('{}', { status: 401 }));
  assert.equal(result.ok, false);
  assert.equal(result.code, 'NOTION_AUTH_INVALID');
  assert.equal(result.status, 502);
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
