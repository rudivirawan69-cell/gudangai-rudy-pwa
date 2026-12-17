import { readStoredSession, restoreSupabaseSession } from './supabaseAuth';

const DEFAULT_WORKER_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_WORKER_API_URL) ||
  'https://gudangai-rudy-pwa-69.workers.dev';

async function resolveSession(accessToken) {
  if (accessToken) return { access_token: accessToken, user: readStoredSession()?.user || null };
  let session = readStoredSession();
  if (!session?.access_token) session = await restoreSupabaseSession();
  if (!session?.access_token) throw new Error('Login Supabase diperlukan untuk mengakses Riwayat Mutasi.');
  return session;
}

function endpoint(workerBase) {
  return new URL('/api/mutation-history', workerBase).toString();
}

async function request(path, { accessToken, workerBase = DEFAULT_WORKER_BASE, method = 'GET', body } = {}) {
  const session = await resolveSession(accessToken);
  const url = new URL(endpoint(workerBase));
  if (path) url.search = path;
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.success === false) {
    throw new Error(payload?.error || `Permintaan riwayat mutasi gagal (HTTP ${response.status}).`);
  }
  return payload;
}

export async function fetchMutationHistory({
  accessToken, workerBase, status = '', direction = '', source = '', fromDate = '', toDate = '', search = '', limit = 100,
} = {}) {
  const params = new URLSearchParams();
  if (status && status !== 'ALL') params.set('status', status);
  if (source && source !== 'ALL') params.set('source', source);
  if (direction === 'CV_TO_PT') {
    params.set('from_entity', 'CV');
    params.set('to_entity', 'PT');
  } else if (direction === 'PT_TO_CV') {
    params.set('from_entity', 'PT');
    params.set('to_entity', 'CV');
  }
  if (fromDate) params.set('from', fromDate);
  if (toDate) params.set('to', toDate);
  if (search.trim()) params.set('q', search.trim().slice(0, 60));
  params.set('limit', String(Math.min(500, Math.max(1, Number(limit) || 100))));
  const result = await request(params.toString(), { accessToken, workerBase });
  return { items: Array.isArray(result.items) ? result.items : [], summary: result.summary || {} };
}

export async function recordMutationHistory({
  accessToken, workerBase, idempotencyKey, source = 'HOLD', fromEntity, toEntity, fromCode = '', toCode = '',
  itemName, qty, unit = 'Pack', status = 'DRAFT', reason = '', operatorName = '', clientItemId = '', stockSnapshot = {},
} = {}) {
  return request('', {
    accessToken, workerBase, method: 'POST',
    body: {
      idempotency_key: idempotencyKey,
      source,
      from_entity: fromEntity,
      to_entity: toEntity,
      from_code: fromCode,
      to_code: toCode,
      item_name: itemName,
      qty: Number(qty),
      unit,
      status,
      reason,
      operator_name: operatorName,
      client_item_id: clientItemId,
      stock_snapshot: stockSnapshot,
    },
  });
}

export async function updateMutationStatus({ accessToken, workerBase, id, status, reason = '' } = {}) {
  return request('', { accessToken, workerBase, method: 'PATCH', body: { id, status, reason } });
}

export function computeMutationMetrics(items = []) {
  const metrics = { total: 0, draft: 0, approved: 0, executed: 0, rejected: 0, expired: 0, fromHold: 0, cvToPtQty: 0, ptToCvQty: 0, trend7Days: [] };
  const dayMap = new Map();
  const today = new Date();
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(today);
    d.setDate(d.getDate() - offset);
    const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    dayMap.set(key, { key, label: d.toLocaleDateString('id-ID', { weekday: 'short', timeZone: 'Asia/Jakarta' }), cvToPt: 0, ptToCv: 0, count: 0 });
  }
  for (const row of items) {
    metrics.total += 1;
    const state = String(row.status || 'DRAFT').toLowerCase();
    if (state in metrics && ['draft', 'approved', 'executed', 'rejected', 'expired'].includes(state)) metrics[state] += 1;
    if (String(row.source).toUpperCase() === 'HOLD') metrics.fromHold += 1;
    const from = String(row.from_entity).toUpperCase();
    const to = String(row.to_entity).toUpperCase();
    const qty = Math.max(0, Number(row.qty) || 0);
    if (from === 'CV' && to === 'PT') metrics.cvToPtQty += qty;
    if (from === 'PT' && to === 'CV') metrics.ptToCvQty += qty;
    const day = dayMap.get(String(row.created_at || '').slice(0, 10));
    if (day) {
      day.count += 1;
      if (from === 'CV' && to === 'PT') day.cvToPt += qty;
      if (from === 'PT' && to === 'CV') day.ptToCv += qty;
    }
  }
  metrics.trend7Days = [...dayMap.values()];
  return metrics;
}

export function exportMutationHistoryCsv(items = []) {
  const headers = ['Tanggal', 'Status', 'Sumber', 'Dari Entitas', 'Ke Entitas', 'Kode Asal', 'Kode Tujuan', 'Nama Barang', 'Qty', 'Satuan', 'Operator', 'Alasan / Catatan', 'Idempotency Key'];
  const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const rows = items.map((row) => [row.created_at, row.status, row.source, row.from_entity, row.to_entity, row.from_code, row.to_code, row.item_name, row.qty, row.unit, row.operator_name, row.reason, row.idempotency_key]);
  const blob = new Blob([`\uFEFF${[headers, ...rows].map((row) => row.map(escape).join(',')).join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `riwayat-mutasi-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
