/**
 * API client HOLD & MUTASI untuk backend Apps Script Gudang Depan 6.8.8.
 * Read actions use GET; only explicit write actions use POST.
 */
export const HOLD_CHUNK_SIZE = 50;
export const BULK_MAX_ITEMS = 50;
export const RECOMMENDED_PEAK_CHUNK = 25;

const READ_ACTIONS = new Set([
  'status',
  'getActiveHoldMutationQueue',
  'getHoldMutationHistory',
  'getMutationRecommendations',
]);
const POST_READ_ACTIONS = new Set(['preflightHoldMutationBatch']);
const WRITE_ACTIONS = new Set([
  'executePairedMutation',
  'completeHoldIndependent',
  'releaseHold',
  'cancelHold',
  'setupHoldMutationHistorySheet',
  'bulkTransaction',
]);

function normalizeError(payload, fallbackMessage) {
  return (payload && (payload.error || payload.message)) || fallbackMessage;
}

function buildQuery(params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) {
    if (value === undefined || value === null || value === '') continue;
    query.set(key, String(value));
  }
  return query.toString();
}

export function splitIntoChunks(items, chunkSize = BULK_MAX_ITEMS) {
  const list = Array.isArray(items) ? items : [];
  const size = Math.min(BULK_MAX_ITEMS, Math.max(1, Math.floor(Number(chunkSize) || BULK_MAX_ITEMS)));
  const chunks = [];
  for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size));
  return chunks;
}

export function splitCartForBulkValidation(cartItems, stockByCode = {}, chunkSize = BULK_MAX_ITEMS) {
  const readyItems = [];
  const reviewItems = [];
  (Array.isArray(cartItems) ? cartItems : []).forEach((item) => {
    const code = String(item.kodeBarang || item.kode || '').trim().toUpperCase();
    const qty = Number(item.qty) || 0;
    const stockRow = stockByCode[code] || null;
    const sisaStok = stockRow ? Number(stockRow.stockAkhir ?? stockRow.sisaStok ?? 0) : null;
    const isOutbound = String(item.sheet || item.jenis || '').toLowerCase().includes('keluar');
    if (!code || qty <= 0) {
      reviewItems.push({ ...item, sisaStok, reason: 'Kode barang atau qty tidak valid.' });
      return;
    }
    if (isOutbound && sisaStok === null) {
      reviewItems.push({ ...item, sisaStok: null, reason: 'Kode belum ditemukan di stok live.' });
      return;
    }
    if (isOutbound && qty > sisaStok) {
      reviewItems.push({
        ...item,
        sisaStok,
        kekuranganQty: qty - Math.max(0, sisaStok),
        reason: `Sisa stok ${sisaStok}, butuh ${qty} (kurang ${qty - Math.max(0, sisaStok)}).`,
      });
      return;
    }
    readyItems.push({ ...item, sisaStok });
  });
  return {
    readyItems,
    reviewItems,
    readyChunks: splitIntoChunks(readyItems, chunkSize),
    summary: {
      total: readyItems.length + reviewItems.length,
      readyCount: readyItems.length,
      reviewCount: reviewItems.length,
      chunkCount: Math.ceil(readyItems.length / Math.min(BULK_MAX_ITEMS, Math.max(1, chunkSize))),
    },
  };
}

export function createHoldMutationApi({
  endpointUrl = '/api/front',
  getAuthHeaders,
  defaultOperator = '',
} = {}) {
  if (!endpointUrl) throw new Error('endpointUrl wajib diisi untuk createHoldMutationApi');

  async function requestAction(action, method, params = {}) {
    const allowed = method === 'GET' ? READ_ACTIONS : (method === 'POST' && POST_READ_ACTIONS.has(action) ? POST_READ_ACTIONS : WRITE_ACTIONS);
    if (!allowed.has(action)) {
      throw Object.assign(new Error(`Aksi ${action} tidak diizinkan melalui ${method}.`), { code: 'HOLD_ACTION_NOT_ALLOWED' });
    }
    const body = method === 'POST' ? JSON.stringify({ action, ...params }) : undefined;
    const query = method === 'GET' ? buildQuery({ action, ...params }) : '';
    const url = method === 'GET' ? `${endpointUrl}${endpointUrl.includes('?') ? '&' : '?'}${query}` : endpointUrl;

    const makeHeaders = async (forceRefresh = false) => ({
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      ...(typeof getAuthHeaders === 'function' ? await getAuthHeaders({ forceRefresh }) : {}),
    });
    let headers = await makeHeaders(false);
    let res = await fetch(url, { method, headers, ...(body ? { body } : {}), cache: 'no-store' });

    // Refresh exactly once only for an authentication failure. Never retry 403 writer denial.
    if (res.status === 401 && typeof getAuthHeaders === 'function') {
      headers = await makeHeaders(true);
      res = await fetch(url, { method, headers, ...(body ? { body } : {}), cache: 'no-store' });
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false || data.ok === false) {
      const err = new Error(normalizeError(data, `Permintaan ${action} gagal (HTTP ${res.status})`));
      err.code = data.code || `HTTP_${res.status}`;
      err.status = data.status || 'ERROR';
      err.retryable = err.code === 'LOCK_TIMEOUT' || res.status >= 500;
      err.ambiguous = data.status === 'NEEDS_RECONCILIATION' ||
        err.code === 'LOCK_TIMEOUT' ||
        ['FRONT_UPSTREAM_TIMEOUT', 'FRONT_UPSTREAM_FAILED'].includes(err.code) ||
        res.status >= 500;
      err.payload = data;
      throw err;
    }
    return data;
  }

  const getAction = (action, params) => requestAction(action, 'GET', params);
  const postAction = (action, params) => requestAction(action, 'POST', params);

  return {
    getStatus() {
      return getAction('status', {});
    },
    preflightBatch(items) {
      return postAction('preflightHoldMutationBatch', { items: Array.isArray(items) ? items : [] });
    },
    stageHoldFromPreflight({ kode, entitas, qty, tanggal, clientItemId, keterangan = '' }) {
      if (!kode || !clientItemId) throw new Error('Kode dan clientItemId wajib diisi untuk membuat HOLD.');
      return postAction('stageHoldFromPreflight', { kode, entitas, qty, tanggal, clientItemId, keterangan });
    },
    setupSheet() {
      return postAction('setupHoldMutationHistorySheet', {});
    },
    getActiveQueue({ chunk = 1, chunkSize = HOLD_CHUNK_SIZE, lane = '' } = {}) {
      const safeSize = Math.min(HOLD_CHUNK_SIZE, Math.max(1, Math.floor(Number(chunkSize) || HOLD_CHUNK_SIZE)));
      const safeIndex = Math.max(1, Math.floor(Number(chunk) || 1));
      return getAction('getActiveHoldMutationQueue', { chunk: safeIndex, chunkSize: safeSize, lane });
    },
    getHistory({ eventType = '', status = '', refId = '', holdId = '', page = 1, pageSize = HOLD_CHUNK_SIZE } = {}) {
      return getAction('getHoldMutationHistory', {
        eventType, status, refId, holdId,
        page: Math.max(1, Math.floor(Number(page) || 1)),
        pageSize: Math.min(200, Math.max(1, Math.floor(Number(pageSize) || HOLD_CHUNK_SIZE))),
      });
    },
    getRecommendations({ holdDays = 14 } = {}) {
      return getAction('getMutationRecommendations', { holdDays });
    },
    async submitBulkChunked({ transactions, chunkSize = BULK_MAX_ITEMS, tanggal, batchPrefix = 'BATCH' }) {
      const list = Array.isArray(transactions) ? transactions : [];
      const chunks = splitIntoChunks(list, chunkSize);
      const responses = [];
      for (let i = 0; i < chunks.length; i += 1) {
        const batchId = `${batchPrefix}-${Date.now()}-${i + 1}`;
        const res = await postAction('bulkTransaction', { batchId, tanggal, transactions: chunks[i] });
        responses.push({ chunkIndex: i + 1, totalChunks: chunks.length, sent: chunks[i].length, execMs: res.execMs ?? null, data: res });
      }
      return { totalChunks: chunks.length, totalSent: list.length, responses };
    },
    executePairedMutation({
      pairId, holdId = '', sourceCode, targetCode, qty, tanggal,
      sourceNote = '', targetNote = '', operator = defaultOperator,
    }) {
      const numericQty = Number(qty);
      if (!pairId || !String(pairId).trim()) throw new Error('pairId wajib dibuat saat dialog mutasi dibuka agar retry tetap idempoten.');
      if (!sourceCode || !targetCode) throw new Error('Kode pengirim dan penerima wajib diisi.');
      if (!Number.isFinite(numericQty) || numericQty <= 0) {
        throw new Error('Qty mutasi harus lebih besar dari 0 (tanpa surplus, qty keluar = qty masuk).');
      }
      return postAction('executePairedMutation', {
        pairId: String(pairId).trim(),
        holdId: holdId || undefined,
        operator: operator || undefined,
        source: { sheet: 'Barang keluar', kodeBarang: sourceCode, qty: numericQty, tanggal, keterangan: sourceNote },
        target: { sheet: 'Barang masuk', kodeBarang: targetCode, qty: numericQty, tanggal, keterangan: targetNote },
      });
    },
    completeHoldIndependent({ holdId, kode, qty, entitas, tanggal, idempotencyKey, keterangan = '', operator = defaultOperator }) {
      if (!holdId || !kode || !idempotencyKey) throw new Error('holdId, kode, dan idempotencyKey wajib diisi.');
      return postAction('completeHoldIndependent', { holdId, kode, qty, entitas, tanggal, idempotencyKey, keterangan, operator });
    },
    releaseHold({ holdId, reason = 'Release HOLD oleh operator', qtyTarget, operator = defaultOperator, eventId }) {
      if (!holdId) throw new Error('holdId wajib diisi.');
      return postAction('releaseHold', {
        holdId, reason, qtyTarget, operator,
        eventId: eventId || `${holdId}:RELEASE`,
      });
    },
    cancelHold({ holdId, reason = 'Pembatalan HOLD oleh operator', qtyTarget, operator = defaultOperator, eventId }) {
      if (!holdId) throw new Error('holdId wajib diisi.');
      return postAction('cancelHold', {
        holdId, reason, qtyTarget, operator,
        eventId: eventId || `${holdId}:CANCEL`,
      });
    },
  };
}
