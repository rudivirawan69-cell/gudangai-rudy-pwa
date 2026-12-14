import { createNotionReadOnlyAdapter, parseAllowedNotionPageIds } from './notion-read-only-adapter.js';

const MAX_NOTION_PAGES = 3;
const MAX_PAGE_CONTENT_CHARS = 1800;
const USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NOTION_INTENT_PATTERN = /\\bnotion\\b|dokumentasi\\s+(?:proyek|gudangai|rubee)|dokumen\\s+(?:proyek|gudangai|rubee)|catatan\\s+pengembangan|arsitektur\\s+rubee|riwayat\\s+pengembangan/i;

export function parseAllowedNotionUserIds(value) {
  return [...new Set(String(value || '').split(',').map((item) => item.trim().toLowerCase())
    .filter((item) => USER_ID_PATTERN.test(item)))];
}

export function isNotionDocumentationIntent(message) {
  return NOTION_INTENT_PATTERN.test(String(message || ''));
}

export function extractNotionSearchQuery(message) {
  const query = String(message || '')
    .replace(/\\b(?:tolong|mohon|bisa|coba|cari|carikan|temukan|baca|lihat|tampilkan|ringkas|jelaskan|notion|dokumentasi|dokumen|catatan|pengembangan|tentang|mengenai|di|pada|apa|untuk)\\b/gi, ' ')
    .replace(/[^\\p{L}\\p{N}\\s._-]/gu, ' ')
    .replace(/\\s+/g, ' ')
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
    return { ok: false, status: 403, code: 'NOTION_ACCESS_FORBIDDEN',
      error: 'Akun ini belum diizinkan membaca dokumentasi Notion melalui Rubee.' };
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
    const pages = await Promise.all(pageIds.map(async (pageId) => {
      try {
        const result = await adapter.getPage(pageId);
        return {
          id: result.page.id,
          title: result.page.title,
          lastEditedTime: result.page.lastEditedTime,
          content: String(result.content || '').slice(0, MAX_PAGE_CONTENT_CHARS),
          truncated: result.truncated === true || String(result.content || '').length > MAX_PAGE_CONTENT_CHARS,
        };
      } catch {
        return null;
      }
    }));
    const readablePages = pages.filter(Boolean);
    return {
      ok: true,
      query,
      pages: readablePages,
      retrievedAt: new Date().toISOString(),
      searchedCount: pageIds.length,
    };
  } catch (error) {
    const messageText = String(error?.message || '');
    const timeout = /timed out/i.test(messageText);
    return { ok: false, status: 502, code: timeout ? 'NOTION_TIMEOUT' : 'NOTION_READ_FAILED',
      error: timeout ? 'Pembacaan dokumentasi Notion melewati batas waktu.' : 'Dokumentasi Notion belum dapat dibaca.' };
  }
}
