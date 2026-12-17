const ENTITIES = new Set(['CV', 'PT']);
const OPERATIONS = new Set(['BARANG_KELUAR']);
const MAX_QTY = 1_000_000;

function cleanIdentity(value, maxLength = 160) {
  const text = String(value ?? '').trim();
  if (!text || text.length > maxLength || /[\u0000-\u001F\u007F]/.test(text)) return '';
  return text;
}

function validIsoDate(value) {
  const text = String(value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

/**
 * Validates the deliberately narrow Shadow Mode contract.
 * This function is pure: it performs no network, D1, or spreadsheet operations.
 */
export function validateShadowRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, code: 'INVALID_SHADOW_PAYLOAD', error: 'Payload evaluasi tidak valid.' };
  }

  const requestId = cleanIdentity(input.requestId);
  const transactionId = cleanIdentity(input.transactionId);
  const operation = String(input.operation || '').trim().toUpperCase();
  const entity = String(input.entity || '').trim().toUpperCase();
  const sku = cleanIdentity(input.sku || input.kodeBarang, 80).toUpperCase();
  const qty = Number(input.qty);
  const transactionDate = String(input.transactionDate || input.tanggal || '').trim();

  if (!requestId || requestId.length < 8 || !transactionId || transactionId.length < 8) {
    return { ok: false, code: 'INVALID_SHADOW_IDENTITY', error: 'requestId dan transactionId wajib valid.' };
  }
  if (!OPERATIONS.has(operation)) {
    return { ok: false, code: 'SHADOW_OPERATION_NOT_SUPPORTED', error: 'Shadow fase pertama hanya mengevaluasi Barang keluar.' };
  }
  if (!ENTITIES.has(entity)) {
    return { ok: false, code: 'INVALID_SHADOW_ENTITY', error: 'Entitas harus CV atau PT.' };
  }
  if (!sku || !Number.isFinite(qty) || qty <= 0 || qty > MAX_QTY) {
    return { ok: false, code: 'INVALID_SHADOW_ITEM', error: 'Kode barang atau kuantitas tidak valid.' };
  }
  if (!validIsoDate(transactionDate)) {
    return { ok: false, code: 'INVALID_SHADOW_DATE', error: 'Tanggal transaksi harus tanggal kalender valid berformat YYYY-MM-DD.' };
  }

  return {
    ok: true,
    request: { requestId, transactionId, operation, entity, sku, qty, transactionDate },
  };
}

/**
 * Compares a validated outgoing request with a trusted live stock read.
 * It returns a decision only; it never mutates the request, stock, or source.
 */
export function evaluateShadowOutgoing({ request, stock } = {}) {
  if (!request || typeof request !== 'object' || !OPERATIONS.has(request.operation)) {
    return { decision: 'REJECTED', reasonCode: 'INVALID_SHADOW_REQUEST' };
  }

  if (!stock || stock.success !== true) {
    return { decision: 'UNVERIFIABLE', reasonCode: stock?.code || 'STOCK_SOURCE_UNAVAILABLE' };
  }

  const stockSku = String(stock.kode || stock.kodeBarang || '').trim().toUpperCase();
  const stockEntity = String(stock.entitas || '').trim().toUpperCase();
  const rawAvailableQty = stock.stockAkhir;
  const hasAvailableQty = rawAvailableQty !== null && rawAvailableQty !== undefined &&
    !(typeof rawAvailableQty === 'string' && rawAvailableQty.trim() === '');
  const availableQty = hasAvailableQty ? Number(rawAvailableQty) : NaN;

  if (stockSku !== request.sku || stockEntity !== request.entity ||
      !Number.isFinite(availableQty) || availableQty < 0) {
    return { decision: 'UNVERIFIABLE', reasonCode: 'STOCK_SNAPSHOT_INVALID' };
  }

  const shortageQty = Math.max(0, request.qty - availableQty);
  return {
    decision: shortageQty > 0 ? 'SHORTAGE' : 'SUFFICIENT',
    reasonCode: shortageQty > 0 ? 'STOCK_SHORTAGE' : 'STOCK_SUFFICIENT',
    availableQty,
    shortageQty,
    sourceReadAt: String(stock.sourceReadAt || stock.source_read_at || stock.gatewayReceivedAt || '').trim() || null,
    stockName: String(stock.nama || '').trim() || null,
    stockUnit: String(stock.satuan || '').trim() || null,
  };
}
