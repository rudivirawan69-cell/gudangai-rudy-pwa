const NOTION_API_BASE = 'https://api.notion.com/v1';
const DEFAULT_NOTION_VERSION = '2022-06-28';
const MAX_QUERY_LENGTH = 120;
const MAX_PAGE_SIZE = 10;
const MAX_CONTENT_CHARS = 20000;

function normalizePageId(value) {
  const id = String(value || '').trim().replace(/-/g, '');
  return /^[0-9a-f]{32}$/i.test(id) ? id.toLowerCase() : null;
}

export function parseAllowedNotionPageIds(value) {
  return [...new Set(String(value || '').split(',').map(normalizePageId).filter(Boolean))];
}

function richTextToString(items) {
  return Array.isArray(items) ? items.map((item) => String(item?.plain_text || item?.text?.content || '')).join('') : '';
}

function pageTitle(page) {
  const properties = page?.properties && typeof page.properties === 'object' ? Object.values(page.properties) : [];
  for (const property of properties) {
    if (property?.type === 'title' || Array.isArray(property?.title)) {
      const title = richTextToString(property.title);
      if (title) return title;
    }
  }
  return String(page?.title?.[0]?.plain_text || '');
}

function blockText(block) {
  const data = block?.[block?.type];
  if (!data || typeof data !== 'object') return '';
  if (Array.isArray(data.rich_text)) return richTextToString(data.rich_text);
  if (Array.isArray(data.title)) return richTextToString(data.title);
  if (block.type === 'child_page') return String(data.title || '');
  if (['bookmark', 'embed', 'link_preview'].includes(block.type)) return String(data.url || '');
  return '';
}

function safePageSummary(page) {
  return { id: normalizePageId(page?.id), title: pageTitle(page).slice(0, 200),
    url: typeof page?.url === 'string' ? page.url : null,
    lastEditedTime: typeof page?.last_edited_time === 'string' ? page.last_edited_time : null };
}

export function createNotionReadOnlyAdapter({ token, allowedPageIds = [], fetchImpl = globalThis.fetch,
  notionVersion = DEFAULT_NOTION_VERSION, timeoutMs = 8000, maxBlocks = 100, maxDepth = 2 } = {}) {
  const secret = String(token || '').trim();
  const allowed = new Set(allowedPageIds.map(normalizePageId).filter(Boolean));
  if (!secret) throw new Error('NOTION_API_KEY is required for the server-side Notion adapter.');
  if (typeof fetchImpl !== 'function') throw new Error('A fetch implementation is required.');
  if (allowed.size === 0) throw new Error('At least one NOTION_ALLOWED_PAGE_IDS entry is required.');

  function notionError(code, status, message, extra = {}) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    Object.assign(error, extra);
    return error;
  }

  async function request(path, { method = 'GET', body } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(`${NOTION_API_BASE}${path}`, { method, headers: {
        Authorization: `Bearer ${secret}`, 'Notion-Version': notionVersion, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: controller.signal });
      if (!response.ok) {
        const status = response.status;
        if (status === 401) {
          throw notionError('NOTION_AUTH_INVALID', 502, 'Token Notion tidak valid atau sudah dicabut.');
        }
        if (status === 403) {
          throw notionError('NOTION_CAPABILITY_MISSING', 502,
            'Integration Notion tidak memiliki capability read content yang diperlukan.');
        }
        if (status === 404) {
          throw notionError('NOTION_PAGE_NOT_ACCESSIBLE', 404,
            'Halaman Notion tidak ditemukan atau belum dibagikan kepada integration.');
        }
        if (status === 429) {
          const retryAfterHeader = response.headers?.get?.('Retry-After');
          const retryAfter = retryAfterHeader !== null && retryAfterHeader !== undefined && retryAfterHeader !== ''
            ? (Number.isFinite(Number(retryAfterHeader)) ? Number(retryAfterHeader) : retryAfterHeader)
            : null;
          throw notionError('NOTION_RATE_LIMITED', 503,
            `Notion membatasi laju permintaan${retryAfter ? `; coba lagi setelah ${retryAfter} detik` : ''}.`,
            { retryAfter });
        }
        if (status >= 500) {
          throw notionError('NOTION_PROVIDER_ERROR', 502, 'Notion sedang mengalami gangguan.');
        }
        throw notionError('NOTION_PROVIDER_ERROR', 502, 'Permintaan baca Notion gagal.');
      }
      try {
        return await response.json();
      } catch {
        throw notionError('NOTION_PROVIDER_ERROR', 502, 'Notion mengembalikan respons yang tidak valid.');
      }
    } catch (error) {
      if (typeof error?.code === 'string') throw error;
      if (error?.name === 'AbortError') {
        throw notionError('NOTION_TIMEOUT', 504, 'Pembacaan Notion melewati batas waktu.');
      }
      throw notionError('NOTION_PROVIDER_ERROR', 502, 'Notion tidak dapat dihubungi.');
    } finally { clearTimeout(timer); }
  }

  function requireAllowedPage(pageId) {
    const id = normalizePageId(pageId);
    if (!id || !allowed.has(id)) {
      throw notionError('NOTION_PAGE_NOT_ALLOWLISTED', 403, 'Halaman Notion berada di luar allowlist.');
    }
    return id;
  }

  async function readBlockChildren(blockId, depth, budget) {
    if (depth > maxDepth || budget.remaining <= 0) return [];
    const lines = []; let cursor;
    do {
      const query = new URLSearchParams({ page_size: String(Math.min(100, budget.remaining)) });
      if (cursor) query.set('start_cursor', cursor);
      const payload = await request(`/blocks/${blockId}/children?${query.toString()}`);
      const blocks = Array.isArray(payload?.results) ? payload.results : [];
      for (const block of blocks) {
        if (budget.remaining <= 0) break;
        budget.remaining -= 1;
        const value = blockText(block); if (value) lines.push(value);
        if (block?.has_children && depth < maxDepth && budget.remaining > 0) {
          const nested = await readBlockChildren(block.id, depth + 1, budget); if (nested.length) lines.push(...nested);
        }
      }
      cursor = payload?.has_more && typeof payload?.next_cursor === 'string' ? payload.next_cursor : null;
    } while (cursor && budget.remaining > 0);
    return lines;
  }

  return Object.freeze({
    async search(query, { limit = MAX_PAGE_SIZE } = {}) {
      const normalizedQuery = String(query || '').trim().slice(0, MAX_QUERY_LENGTH);
      if (!normalizedQuery) return { results: [] };
      const pageSize = Math.max(1, Math.min(MAX_PAGE_SIZE, Number(limit) || MAX_PAGE_SIZE));
      const payload = await request('/search', { method: 'POST', body: { query: normalizedQuery, page_size: pageSize,
        sort: { direction: 'descending', timestamp: 'last_edited_time' } } });
      const results = (Array.isArray(payload?.results) ? payload.results : [])
        .filter((page) => page?.object === 'page' && allowed.has(normalizePageId(page?.id)))
        .map(safePageSummary).filter((page) => page.id);
      return { results };
    },
    async getPage(pageId) {
      const id = requireAllowedPage(pageId);
      const page = await request(`/pages/${id}`);
      if (normalizePageId(page?.id) !== id) {
        throw notionError('NOTION_PAGE_NOT_ALLOWLISTED', 403, 'Notion mengembalikan halaman di luar entri allowlist yang diminta.');
      }
      const budget = { remaining: Math.max(1, Math.min(500, Number(maxBlocks) || 100)) };
      const lines = await readBlockChildren(id, 0, budget);
      return { page: safePageSummary(page), content: lines.join('\n').slice(0, MAX_CONTENT_CHARS), truncated: budget.remaining <= 0 };
    },
  });
}

export const NOTION_READ_ONLY_CONTRACT = Object.freeze({ operations: ['search', 'getPage'],
  methods: ['GET', 'POST'], writable: false, allowedPageIdsRequired: true, tokenLocation: 'server-only' });
