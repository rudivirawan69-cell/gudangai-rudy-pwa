import { createNotionReadOnlyAdapter, parseAllowedNotionPageIds } from './notion-read-only-adapter.js';

const MAX_NOTION_PAGES = 3;
const MAX_PAGE_CONTENT_CHARS = 1800;
const USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NOTION_INTENT_PATTERN = /\bnotion\b|dokumentasi\s+(?:proyek|gudangai|rubee)|dokumen\s+(?:proyek|gudangai|rubee)|catatan\s+pengembangan|arsitektur\s+rubee|riwayat\s+pengembangan/i;

export function parseAllowedNotionUserIds(value) {
  return [...new Set(String(value || '').split(',').map((item) => item.trim().toLowerCase())
    .filter((item) => USER_ID_PATTERN.test(item)))];
}

export function isNotionDocumentationIntent(message) {
  return NOTION_INTENT_PATTERN.test(String(message || ''));
}

export function extractNotionSearchQuery(message) {
  const query = String(message || '')
    .replace(/\b(?:tolong|mohon|bisa|coba|cari|carikan|temukan|baca|lihat|tampilkan|ringkas|jelaskan|notion|dokumentasi|dokumen|catatan|pengembangan|tentang|mengenai|di|pada|apa|untuk)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}\s._-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return query || 'GudangAI Rubee';
}

/**
 * Reads only explicitly allowlisted project pages for an authenticated Rubee request.
 * Notion's /search endpoint searches page titles, not arbitrary page body text. Therefore
 * discovery starts from the configured page IDs and reads those pages directly; this avoids
 * silently missing a generic-titled hub when the operator asks about a topic in its body.
 */
export async function gatherNotionDocumentation(env, userId, message, fetchImpl = globalThis.fetch) {
  if (!isNotionDocumentationIntent(message)) return null;

  const allowedUsers = new Set(parseAllowedNotionUserIds(env?.NOTION_ALLOWED_USER_IDS));
  if (!USER_ID_PATTERN.test(String(userId || '')) || !allowedUsers.has(String(userId).toLowerCase())) {
    return { ok: false, status: 403, code: 'NOTION_USER_FORBIDDEN',
      error: 'Pengguna tidak diizinkan mengakses dokumentasi Notion.' };
  }

  const token = String(env?.NOTION_API_KEY || '').trim();
  const allowedPageIds = parseAllowedNotionPageIds(env?.NOTION_ALLOWED_PAGE_IDS);
  if (!token || allowedPageIds.length === 0) {
    return { ok: false, status: 503, code: 'NOTION_NOT_CONFIGURED',
      error: 'Koneksi dokumentasi Notion belum dikonfigurasi pada Worker.' };
  }

  try {
    const adapter = createNotionReadOnlyAdapter({ token, allowedPageIds, fetchImpl });
    const query = extractNotionSearchQuery(message);
    // The allowlist is the discovery index. Never widen scope to workspace-wide search.
    const pageIds = allowedPageIds.slice(0, MAX_NOTION_PAGES);
    const pages = [];
    const failures = [];
    for (const pageId of pageIds) {
      try {
        const result = await adapter.getPage(pageId);
        const content = String(result.content || '').slice(0, MAX_PAGE_CONTENT_CHARS);
        const retrievedAt = new Date().toISOString();
        pages.push({
          id: result.page.id,
          title: result.page.title,
          source: 'notion',
          retrievedAt,
          lastEditedTime: result.page.lastEditedTime,
          content,
          empty: content.trim().length === 0,
          truncated: result.truncated === true || String(result.content || '').length > MAX_PAGE_CONTENT_CHARS,
        });
      } catch (error) {
        failures.push({
          id: pageId,
          code: error?.code || 'NOTION_PROVIDER_ERROR',
          status: Number.isInteger(error?.status) ? error.status : undefined,
          message: error?.message || 'Pembacaan halaman Notion gagal.',
        });
      }
    }
    const retrievedAt = new Date().toISOString();
    if (pages.length === 0) {
      const priority = {
        NOTION_AUTH_INVALID: 1,
        NOTION_CAPABILITY_MISSING: 2,
        NOTION_PAGE_NOT_ACCESSIBLE: 3,
        NOTION_RATE_LIMITED: 4,
        NOTION_TIMEOUT: 5,
        NOTION_PAGE_NOT_ALLOWLISTED: 6,
        NOTION_PROVIDER_ERROR: 7,
      };
      const primary = [...failures].sort((a, b) =>
        (priority[a.code] || 99) - (priority[b.code] || 99))[0] || {};
      return {
        ok: false,
        status: primary.status || 502,
        code: primary.code || 'NOTION_PROVIDER_ERROR',
        error: primary.message || 'Tidak ada halaman Notion yang dapat dibaca.',
        retryAfter: primary.retryAfter ?? null,
        query,
        searchedCount: pageIds.length,
        failures,
        retrievedAt,
      };
    }
    const empty = pages.every((page) => page.empty);
    if (empty) {
      const priority = {
        NOTION_AUTH_INVALID: 1,
        NOTION_CAPABILITY_MISSING: 2,
        NOTION_PAGE_NOT_ACCESSIBLE: 3,
        NOTION_RATE_LIMITED: 4,
        NOTION_TIMEOUT: 5,
        NOTION_PAGE_NOT_ALLOWLISTED: 6,
        NOTION_PROVIDER_ERROR: 7,
      };
      const primary = [...failures].sort((a, b) =>
        (priority[a.code] || 99) - (priority[b.code] || 99))[0];
      return {
        ok: false,
        status: primary?.status || 422,
        code: primary?.code || 'NOTION_EMPTY_CONTENT',
        error: primary?.message || 'Halaman Notion dapat diakses, tetapi tidak memiliki konten teks yang dapat dibaca.',
        retryAfter: primary?.retryAfter ?? null,
        query,
        searchedCount: pageIds.length,
        failures,
        retrievedAt,
      };
    }
    return {
      ok: true,
      query,
      pages,
      retrievedAt,
      searchedCount: pageIds.length,
      failures,
      partial: failures.length > 0,
      ...(empty ? { code: 'NOTION_EMPTY_CONTENT' } : {}),
    };
  } catch (error) {
    return { ok: false, status: error?.status || 502, code: error?.code || 'NOTION_PROVIDER_ERROR',
      error: error?.message || 'Dokumentasi Notion belum dapat dibaca.',
      retryAfter: error?.retryAfter ?? null };
  }
}
