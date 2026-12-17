const MAX_USER_ID = 200;
const MAX_IDENTITY = 160;
const DECISIONS = new Set(['SUFFICIENT', 'SHORTAGE', 'UNVERIFIABLE', 'REJECTED']);

function cleanText(value, maxLength) {
  const text = String(value ?? '').trim();
  return text && text.length <= maxLength && !/[\u0000-\u001F\u007F]/.test(text) ? text : '';
}

function isIsoDate(value) {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function resolveDb(dbOrEnv) {
  if (dbOrEnv && typeof dbOrEnv.prepare === 'function') return dbOrEnv;
  return dbOrEnv?.DB && typeof dbOrEnv.DB.prepare === 'function' ? dbOrEnv.DB : null;
}

function mapRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    user_id: row.user_id,
    request_id: row.request_id,
    payload_hash: row.payload_hash,
    transaction_id: row.transaction_id,
    transaction_date: row.transaction_date,
    transaction_date: row.transaction_date,
    operation: row.operation,
    entity: row.entity,
    sku: row.sku,
    qty: row.qty,
    available_qty: row.available_qty,
    shortage_qty: row.shortage_qty,
    decision: row.decision,
    reason_code: row.reason_code,
    source_read_at: row.source_read_at,
    created_at: row.created_at,
  };
}

function validateEvent(event) {
  const userId = cleanText(event?.userId, MAX_USER_ID);
  const requestId = cleanText(event?.requestId, MAX_IDENTITY);
  const transactionId = cleanText(event?.transactionId, MAX_IDENTITY);
  const transactionDate = String(event?.transactionDate || '').trim();
  const payloadHash = String(event?.payloadHash || '').trim().toLowerCase();
  const operation = String(event?.operation || '').trim().toUpperCase();
  const entity = String(event?.entity || '').trim().toUpperCase();
  const sku = cleanText(event?.sku, 80);
  const qty = Number(event?.qty);
  const decision = String(event?.decision || '').trim().toUpperCase();
  const reasonCode = cleanText(event?.reasonCode, 80);
  const availableQty = event?.availableQty == null ? null : Number(event.availableQty);
  const shortageQty = event?.shortageQty == null ? null : Number(event.shortageQty);

  if (!userId || !requestId || requestId.length < 8 || !transactionId || transactionId.length < 8 ||
      !/^[a-f0-9]{64}$/.test(payloadHash) || !/^\\d{4}-\\d{2}-\\d{2}$/.test(transactionDate) || operation !== 'BARANG_KELUAR' ||
      !['CV', 'PT'].includes(entity) || !sku || !Number.isFinite(qty) || qty <= 0 || qty > 1_000_000 ||
      !DECISIONS.has(decision) || !reasonCode ||
      (availableQty !== null && (!Number.isFinite(availableQty) || availableQty < 0)) ||
      (shortageQty !== null && (!Number.isFinite(shortageQty) || shortageQty < 0))) {
    return { ok: false, code: 'INVALID_SHADOW_EVENT' };
  }
  return { ok: true, value: { userId, requestId, transactionId, transactionDate, payloadHash, operation, entity, sku,
    availableQty, shortageQty, decision, reasonCode,
    sourceReadAt: cleanText(event?.sourceReadAt, 80) || null } };
}

export async function getShadowEvent(dbOrEnv, userIdValue, requestIdValue) {
  const db = resolveDb(dbOrEnv);
  const userId = cleanText(userIdValue, MAX_USER_ID);
  const requestId = cleanText(requestIdValue, MAX_IDENTITY);
  if (!db) return { ok: false, code: 'D1_BINDING_MISSING', event: null };
  if (!userId || !requestId) return { ok: false, code: 'INVALID_SHADOW_IDENTITY', event: null };
  try {
    const row = await db.prepare(
      'SELECT * FROM transaction_shadow_events WHERE user_id = ? AND request_id = ? LIMIT 1'
    ).bind(userId, requestId).first();
    return { ok: true, event: mapRow(row) };
  } catch {
    return { ok: false, code: 'D1_READ_FAILED', event: null };
  }
}

/**
 * Insert-only audit repository. It deliberately exposes no update/delete method.
 * A retry with identical identity and payload hash returns the original event.
 */
export async function writeShadowEvent(dbOrEnv, rawEvent) {
  const db = resolveDb(dbOrEnv);
  if (!db) return { ok: false, code: 'D1_BINDING_MISSING' };
  const checked = validateEvent(rawEvent);
  if (!checked.ok) return checked;
  const event = checked.value;

  try {
    const existing = await getShadowEvent(db, event.userId, event.requestId);
    if (!existing.ok) return existing;
    if (existing.event) {
      if (existing.event.payload_hash !== event.payloadHash) {
        return { ok: false, code: 'SHADOW_IDENTITY_CONFLICT', event: existing.event };
      }
      return { ok: true, created: false, event: existing.event };
    }

    const id = globalThis.crypto?.randomUUID?.();
    if (!id) return { ok: false, code: 'CRYPTO_UNAVAILABLE' };
    const createdAt = new Date().toISOString();
    await db.prepare(`
      INSERT INTO transaction_shadow_events (
        id, user_id, request_id, payload_hash, transaction_id, transaction_date, operation, entity,
        sku, qty, available_qty, shortage_qty, decision, reason_code, source_read_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, request_id) DO NOTHING
    `).bind(
      id, event.userId, event.requestId, event.payloadHash, event.transactionId, event.transactionDate, event.operation,
      event.entity, event.sku, event.qty, event.availableQty, event.shortageQty, event.decision,
      event.reasonCode, event.sourceReadAt, createdAt,
    ).run();

    const recovered = await getShadowEvent(db, event.userId, event.requestId);
    if (!recovered.ok || !recovered.event) return { ok: false, code: 'D1_WRITE_UNCONFIRMED' };
    if (recovered.event.payload_hash !== event.payloadHash) {
      return { ok: false, code: 'SHADOW_IDENTITY_CONFLICT', event: recovered.event };
    }
    return { ok: true, created: recovered.event.id === id, event: recovered.event };
  } catch {
    return { ok: false, code: 'D1_WRITE_FAILED' };
  }
}
