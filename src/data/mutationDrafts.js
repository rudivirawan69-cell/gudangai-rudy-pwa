import { supabaseRestRequest } from './supabaseAuth';

const DRAFT_STATUSES = new Set(['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'EXPIRED']);
const ENTITY_CODES = new Set(['CV', 'PT']);
const SELECT_FIELDS = [
  'id', 'idempotency_key', 'created_by', 'source_entity', 'target_entity',
  'sku', 'target_sku', 'item_name', 'quantity', 'unit', 'source_balance', 'source_minimum',
  'target_balance', 'target_minimum', 'recommendation_reason', 'stock_read_at',
  'stock_snapshot', 'status', 'resolved_by', 'resolved_at', 'resolution_note',
  'expires_at', 'created_at', 'updated_at',
].join(',');

function cleanText(value, max, label) {
  const text = String(value ?? '').trim();
  if (!text || text.length > max) throw new Error(label + ' tidak valid.');
  return text;
}

function finiteNumber(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(label + ' tidak valid.');
  return number;
}

function finiteNonNegative(value, label) {
  const number = finiteNumber(value, label);
  if (number < 0) throw new Error(label + ' tidak valid.');
  return number;
}

function normalizeDraftInput({ recommendation, accessToken, userId, idempotencyKey }) {
  if (!accessToken || !userId) throw new Error('Login Supabase diperlukan untuk menyimpan draft mutasi.');
  if (!recommendation || typeof recommendation !== 'object') throw new Error('Rekomendasi mutasi tidak valid.');
  const sourceEntity = String(recommendation.fromEntity || recommendation.sourceEntity || '').toUpperCase();
  const targetEntity = String(recommendation.toEntity || recommendation.targetEntity || '').toUpperCase();
  if (!ENTITY_CODES.has(sourceEntity) || !ENTITY_CODES.has(targetEntity) || sourceEntity === targetEntity) {
    throw new Error('Pasangan entitas mutasi harus CV ↔ PT.');
  }
  const quantity = Number(recommendation.suggestedQty ?? recommendation.qtyDisarankan);
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Kuantitas rekomendasi harus lebih dari nol.');
  const stockReadAt = String(recommendation.stockReadAt || recommendation.sourceReadAt || '');
  if (!Number.isFinite(Date.parse(stockReadAt))) throw new Error('Waktu pembacaan stok live tidak valid.');
  const key = cleanText(idempotencyKey, 160, 'Kunci idempotensi');
  if (key.length < 8) throw new Error('Kunci idempotensi terlalu pendek.');
  const stockSnapshot = recommendation.stockSnapshot || {
    from: { kode: recommendation.fromKode, balance: recommendation.fromStock ?? recommendation.partnerStock },
    to: { kode: recommendation.toKode, balance: recommendation.toStock ?? recommendation.currentStock },
  };
  if (!stockSnapshot || typeof stockSnapshot !== 'object' || Array.isArray(stockSnapshot)) {
    throw new Error('Snapshot stok tidak valid.');
  }
  return {
    status: 'PENDING_APPROVAL',
    resolved_by: null,
    resolved_at: null,
    idempotency_key: key,
    created_by: userId,
    source_entity: sourceEntity,
    target_entity: targetEntity,
    sku: cleanText(recommendation.fromKode || recommendation.sku, 80, 'Kode barang'),
    target_sku: cleanText(recommendation.toKode || recommendation.targetSku, 80, 'Kode barang tujuan'),
    item_name: cleanText(recommendation.nama || recommendation.itemName, 180, 'Nama barang'),
    quantity,
    unit: cleanText(recommendation.satuan || recommendation.unit, 32, 'Satuan'),
    source_balance: finiteNumber(recommendation.fromStock ?? recommendation.partnerStock, 'Stok gudang asal'),
    source_minimum: finiteNonNegative(recommendation.sourceMinimum ?? recommendation.fromMinimum ?? 0, 'Batas minimum gudang asal'),
    target_balance: finiteNumber(recommendation.toStock ?? recommendation.currentStock, 'Stok gudang tujuan'),
    target_minimum: finiteNonNegative(recommendation.targetMinimum ?? recommendation.toMinimum ?? 0, 'Batas minimum gudang tujuan'),
    recommendation_reason: cleanText(recommendation.alasan || recommendation.reason, 1000, 'Alasan rekomendasi'),
    stock_read_at: stockReadAt,
    stock_snapshot: stockSnapshot,
    expires_at: recommendation.expiresAt || null,
  };
}

async function findByIdempotencyKey(accessToken, key) {
  const query = new URLSearchParams({
    select: SELECT_FIELDS,
    idempotency_key: 'eq.' + key,
    limit: '1',
  });
  const rows = await supabaseRestRequest('agent_mutation_drafts?' + query, { accessToken });
  return Array.isArray(rows) ? rows[0] || null : null;
}

export async function listAgentMutationDrafts({ accessToken, status = 'PENDING_APPROVAL', limit = 50 } = {}) {
  if (!accessToken) throw new Error('Login Supabase diperlukan untuk memuat draft mutasi.');
  const safeStatus = String(status || 'PENDING_APPROVAL').toUpperCase();
  if (safeStatus !== 'ALL' && !DRAFT_STATUSES.has(safeStatus)) throw new Error('Filter status draft tidak valid.');
  const query = new URLSearchParams({
    select: SELECT_FIELDS,
    order: 'created_at.desc',
    limit: String(Math.max(1, Math.min(100, Number(limit) || 50))),
  });
  if (safeStatus !== 'ALL') query.set('status', 'eq.' + safeStatus);
  const rows = await supabaseRestRequest('agent_mutation_drafts?' + query, { accessToken });
  return Array.isArray(rows) ? rows : [];
}

export async function stageAgentMutationDraft({ accessToken, userId, recommendation, idempotencyKey }) {
  const row = normalizeDraftInput({ accessToken, userId, recommendation, idempotencyKey });
  const existing = await findByIdempotencyKey(accessToken, row.idempotency_key);
  if (existing) return { draft: existing, created: false };
  try {
    const query = new URLSearchParams({ select: SELECT_FIELDS });
    const result = await supabaseRestRequest('agent_mutation_drafts?' + query, {
      accessToken,
      method: 'POST',
      body: row,
      prefer: 'return=representation',
    });
    const draft = Array.isArray(result) ? result[0] : result;
    if (!draft?.id || draft.status !== 'PENDING_APPROVAL') throw new Error('Draft tersimpan tetapi read-back belum terverifikasi.');
    return { draft, created: true };
  } catch (error) {
    // A retry after an ambiguous network response must resolve to the same row.
    const recovered = await findByIdempotencyKey(accessToken, row.idempotency_key).catch(() => null);
    if (recovered) return { draft: recovered, created: false };
    throw error;
  }
}

export async function resolveAgentMutationDraft({ accessToken, userId, draftId, decision, note = '' }) {
  if (!accessToken || !userId) throw new Error('Login Supabase diperlukan untuk memutuskan draft.');
  if (!/^[0-9a-f-]{36}$/i.test(String(draftId || ''))) throw new Error('ID draft tidak valid.');
  const status = String(decision || '').toUpperCase();
  if (!['APPROVED', 'REJECTED'].includes(status)) throw new Error('Keputusan hanya boleh APPROVED atau REJECTED.');
  const cleanNote = String(note || '').trim();
  if (cleanNote.length > 1000) throw new Error('Catatan keputusan terlalu panjang.');
  const query = new URLSearchParams({
    id: 'eq.' + draftId,
    status: 'eq.PENDING_APPROVAL',
    select: SELECT_FIELDS,
  });
  const result = await supabaseRestRequest('agent_mutation_drafts?' + query, {
    accessToken,
    method: 'PATCH',
    body: {
      status,
      resolved_by: userId,
      resolved_at: new Date().toISOString(),
      resolution_note: cleanNote || null,
    },
    prefer: 'return=representation',
  });
  const draft = Array.isArray(result) ? result[0] : result;
  if (!draft?.id || draft.status !== status || draft.resolved_by !== userId) {
    throw new Error('Draft tidak berubah. Mungkin sudah diputuskan operator lain atau akun tidak berwenang.');
  }
  return draft;
}


async function findDraftById(accessToken, draftId) {
  const query = new URLSearchParams({ select: SELECT_FIELDS, id: 'eq.' + draftId, limit: '1' });
  const rows = await supabaseRestRequest('agent_mutation_drafts?' + query, { accessToken });
  return Array.isArray(rows) ? rows[0] || null : null;
}

/**
 * Persist the operator-selected quantity using an optimistic status/version
 * check. Only pending, unapproved drafts can be edited; ambiguous PATCH results
 * are resolved by an authenticated read-back before the caller may continue.
 */
export async function updateAgentMutationDraftQuantity({
  accessToken, draftId, expectedStatus = 'PENDING_APPROVAL', expectedUpdatedAt, quantity,
} = {}) {
  if (!accessToken) throw new Error('Login Supabase diperlukan untuk mengubah Qty draft.');
  if (!/^[0-9a-f-]{36}$/i.test(String(draftId || ''))) throw new Error('ID draft tidak valid.');
  if (String(expectedStatus || '').toUpperCase() !== 'PENDING_APPROVAL') {
    throw new Error('Qty hanya dapat diubah sebelum draft disetujui.');
  }
  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('Qty operator harus berupa angka lebih dari nol.');
  const version = String(expectedUpdatedAt || '').trim();
  const parsedVersion = new Date(version);
  if (!version || !Number.isFinite(parsedVersion.getTime()) || parsedVersion.toISOString() !== version) {
    throw new Error('Versi draft tidak valid. Muat ulang draft sebelum mengubah Qty.');
  }

  const query = new URLSearchParams({
    id: 'eq.' + draftId,
    status: 'eq.PENDING_APPROVAL',
    updated_at: 'eq.' + version,
    select: SELECT_FIELDS,
  });
  try {
    const result = await supabaseRestRequest('agent_mutation_drafts?' + query, {
      accessToken,
      method: 'PATCH',
      body: { quantity: qty },
      prefer: 'return=representation',
    });
    const updated = Array.isArray(result) ? result[0] : result;
    if (updated?.id && updated.status === 'PENDING_APPROVAL' && Number(updated.quantity) === qty) return updated;
  } catch (error) {
    const recovered = await findDraftById(accessToken, draftId).catch(() => null);
    if (recovered?.status === 'PENDING_APPROVAL' && Number(recovered.quantity) === qty) return recovered;
    throw error;
  }

  const recovered = await findDraftById(accessToken, draftId);
  if (recovered?.status === 'PENDING_APPROVAL' && Number(recovered.quantity) === qty) return recovered;
  throw new Error('Qty draft tidak berubah. Draft mungkin telah disetujui atau diedit operator lain; muat ulang sebelum mencoba lagi.');
}


const EXECUTION_STATUSES = new Set(['APPROVED', 'QUEUED', 'PARTIAL', 'COMPLETED', 'NEEDS_RECONCILIATION']);
const EXECUTION_SIDE_STATUSES = new Set(['PENDING', 'APPLIED', 'PENDING_VERIFY', 'FAILED']);
const EXECUTION_FIELDS = [
  'id', 'draft_id', 'approved_by', 'approved_at', 'transaction_date',
  'source_client_item_id', 'target_client_item_id', 'status',
  'source_status', 'target_status', 'source_readback', 'target_readback',
  'last_error', 'completed_at', 'created_at', 'updated_at',
].join(',');

async function findExecutionByDraftId(accessToken, draftId) {
  const query = new URLSearchParams({ select: EXECUTION_FIELDS, draft_id: 'eq.' + draftId, limit: '1' });
  const rows = await supabaseRestRequest('agent_mutation_executions?' + query, { accessToken });
  return Array.isArray(rows) ? rows[0] || null : null;
}

export async function listAgentMutationExecutions({ accessToken, status = 'ALL', limit = 50 } = {}) {
  if (!accessToken) throw new Error('Login Supabase diperlukan untuk memuat status eksekusi mutasi.');
  const safeStatus = String(status || 'ALL').toUpperCase();
  if (safeStatus !== 'ALL' && !EXECUTION_STATUSES.has(safeStatus)) throw new Error('Filter status eksekusi tidak valid.');
  const query = new URLSearchParams({
    select: EXECUTION_FIELDS,
    order: 'updated_at.desc',
    limit: String(Math.max(1, Math.min(100, Number(limit) || 50))),
  });
  if (safeStatus !== 'ALL') query.set('status', 'eq.' + safeStatus);
  const rows = await supabaseRestRequest('agent_mutation_executions?' + query, { accessToken });
  return Array.isArray(rows) ? rows : [];
}

/**
 * Durable idempotent ledger creation. This records approval intent only; it does
 * not enqueue or write stock transactions. Queue execution remains a separate,
 * explicitly verified operation.
 */
export async function createAgentMutationExecution({
  accessToken, approvedBy, draftId, transactionDate, sourceClientItemId, targetClientItemId,
} = {}) {
  if (!accessToken || !approvedBy) throw new Error('Login Supabase diperlukan untuk mencatat persetujuan mutasi.');
  if (!/^[0-9a-f-]{36}$/i.test(String(draftId || ''))) throw new Error('ID draft mutasi tidak valid.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(transactionDate || ''))) throw new Error('Tanggal transaksi harus YYYY-MM-DD.');
  const sourceId = cleanText(sourceClientItemId, 160, 'ID transaksi asal');
  const targetId = cleanText(targetClientItemId, 160, 'ID transaksi tujuan');
  if (sourceId === targetId) throw new Error('ID transaksi asal dan tujuan harus berbeda.');
  const existing = await findExecutionByDraftId(accessToken, draftId);
  if (existing) {
    if (existing.approved_by !== approvedBy || existing.source_client_item_id !== sourceId || existing.target_client_item_id !== targetId) {
      throw new Error('Draft sudah memiliki execution ledger dengan identitas berbeda. Perlu rekonsiliasi operator.');
    }
    return { execution: existing, created: false };
  }
  const row = {
    draft_id: draftId,
    approved_by: approvedBy,
    transaction_date: transactionDate,
    source_client_item_id: sourceId,
    target_client_item_id: targetId,
  };
  try {
    const query = new URLSearchParams({ select: EXECUTION_FIELDS, on_conflict: 'draft_id' });
    const result = await supabaseRestRequest('agent_mutation_executions?' + query, {
      accessToken, method: 'POST', body: row,
      prefer: 'resolution=ignore-duplicates,return=representation',
    });
    const execution = Array.isArray(result) ? result[0] : result;
    if (execution?.id) return { execution, created: true };
    const recovered = await findExecutionByDraftId(accessToken, draftId);
    if (recovered) {
      if (recovered.approved_by !== approvedBy || recovered.source_client_item_id !== sourceId || recovered.target_client_item_id !== targetId) {
        throw new Error('Execution ledger dengan identitas berbeda sudah tercatat.');
      }
      return { execution: recovered, created: false };
    }
    throw new Error('Execution ledger belum dapat dibaca kembali setelah penyimpanan.');
  } catch (error) {
    const recovered = await findExecutionByDraftId(accessToken, draftId).catch(() => null);
    if (recovered && recovered.approved_by === approvedBy && recovered.source_client_item_id === sourceId && recovered.target_client_item_id === targetId) {
      return { execution: recovered, created: false };
    }
    throw error;
  }
}

/**
 * Optimistic compare-and-swap update for one side of the paired ledger.
 * It never sends a stock write; callers may mark APPLIED only after server read-back.
 */
export async function updateAgentMutationExecutionSide({
  accessToken, executionId, side, sideStatus, readback = null, error = '',
} = {}) {
  if (!accessToken) throw new Error('Login Supabase diperlukan untuk memperbarui status eksekusi.');
  if (!/^[0-9a-f-]{36}$/i.test(String(executionId || ''))) throw new Error('ID execution ledger tidak valid.');
  const normalizedSide = String(side || '').toLowerCase();
  if (!['source', 'target'].includes(normalizedSide)) throw new Error('Sisi eksekusi harus source atau target.');
  const normalizedStatus = String(sideStatus || '').toUpperCase();
  if (!EXECUTION_SIDE_STATUSES.has(normalizedStatus)) throw new Error('Status sisi eksekusi tidak valid.');
  if (normalizedStatus === 'APPLIED' && readback?.matched !== true) throw new Error('Status APPLIED memerlukan read-back server yang cocok.');
  const safeError = String(error || '').trim().slice(0, 1000);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const query = new URLSearchParams({ select: EXECUTION_FIELDS, id: 'eq.' + executionId, limit: '1' });
    const rows = await supabaseRestRequest('agent_mutation_executions?' + query, { accessToken });
    const current = Array.isArray(rows) ? rows[0] : null;
    if (!current) throw new Error('Execution ledger tidak ditemukan.');
    if (current.status === 'COMPLETED') return current;
    const sourceStatus = normalizedSide === 'source' ? normalizedStatus : current.source_status;
    const targetStatus = normalizedSide === 'target' ? normalizedStatus : current.target_status;
    const bothApplied = sourceStatus === 'APPLIED' && targetStatus === 'APPLIED';
    const hasFailure = sourceStatus === 'FAILED' || targetStatus === 'FAILED';
    const hasApplied = sourceStatus === 'APPLIED' || targetStatus === 'APPLIED';
    const status = bothApplied ? 'COMPLETED' : hasFailure ? 'NEEDS_RECONCILIATION' : hasApplied ? 'PARTIAL' : 'QUEUED';
    const patch = {
      [normalizedSide + '_status']: normalizedStatus,
      [normalizedSide + '_readback']: readback && typeof readback === 'object' ? readback : null,
      status,
      last_error: safeError || null,
      ...(bothApplied ? { completed_at: new Date().toISOString() } : {}),
    };
    const updateQuery = new URLSearchParams({
      id: 'eq.' + executionId,
      updated_at: 'eq.' + current.updated_at,
      status: 'neq.COMPLETED',
      select: EXECUTION_FIELDS,
    });
    const result = await supabaseRestRequest('agent_mutation_executions?' + updateQuery, {
      accessToken, method: 'PATCH', body: patch, prefer: 'return=representation',
    });
    const updated = Array.isArray(result) ? result[0] : result;
    if (updated?.id) return updated;
  }
  throw new Error('Execution ledger berubah bersamaan. Muat ulang status sebelum mencoba lagi.');
}
