import { normalisasiRiwayatServer } from "./riwayatAdapter.js";
import { readStoredSession } from './supabaseAuth';
import { updateAgentMutationExecutionSide } from './mutationDrafts';
import { preflightAndStageHolds } from './holdSyncPreflight.js';
/** GudangAI RUDY — API layer; serial queue processing, chunk size 15, tanggal YYYY-MM-DD. */
/** Paired-mutation 6.8.5 contract; preserve CV/PT write path and deterministic transaction identity. */
const RETRY_COUNT = 2;
const RETRY_BASE_MS = 400;
const REQUEST_TIMEOUT_MS = 15000;
/** Safe fallback is 15; verified backend capability may raise this to 50. */
let BATCH_CHUNK_SIZE = 15;
export function setBackendBatchMaxItems(value) {
  const n = Number(value);
  BATCH_CHUNK_SIZE = Number.isFinite(n) && n >= 1 ? Math.min(50, Math.max(1, Math.floor(n))) : 15;
  return BATCH_CHUNK_SIZE;
}
const BATCH_TIMEOUT_MS = 120000;
const SINGLE_TIMEOUT_MS = 60000;
const SCHEMA_VERSION = '1.0';
const DETERMINISTIC_BATCH_REJECTS = new Set([
  'PRECHECK_REJECTED', 'INVALID_DATE', 'DATE_REQUIRED', 'ENTITY_REQUIRED',
  'ENTITY_MISMATCH', 'CODE_ENTITY_MISMATCH', 'CODE_REQUIRED', 'INVALID_QTY',
  'SHEET_NOT_ALLOWED', 'SHEET_NOT_FOUND', 'PROTECTED_FIELD', 'UNKNOWN_FIELD',
  'DUPLICATE_MASTER_ITEM', 'DUPLICATE_ITEM', 'QUEUE_APPROVAL_REQUIRED',
  'CHUNK_TOO_LARGE', 'BLOCKED_IDENTITY_REVIEW', 'NON_PURE_MUTATION_CODE',
  'NON_PURE_MUTATION_PAIR', 'SAME_ENTITY_MUTATION', 'INVALID_MUTATION_QTY',
  'MUTATION_QTY_MISMATCH', 'UNREGISTERED_MUTATION_PAIR',
]);
const SAFE_WRITE_BACKEND_RE = /STOCK-READONLY|STOCK-SOURCE-LOCKED|6\.6\.5\+?(?:BULK[-_]?STABLE|DEPLOY[-_]?READY)|6\.6\.[5-9]|6\.7\.5\+ORDER-RECAP-VALIDATOR|V?6\.6\.[5-9]|7\.0\.\d+|PERFORMANCE[-_]?CANDIDATE|RECONSTRUCTION|BULK[-_]?STABLE|DEPLOY[-_]?READY/i;

const APPLIED_KEY = 'gudangai_applied';
const QUEUE_KEY = 'gudangai_queue';
const APPLIED_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const NOTIF_KEY = 'gudangai_notif';
// Front credentials are injected by the authenticated same-origin Worker proxy, never shipped to browsers.
const DEFAULT_API_URL = '/api/front';
let _syncLock = false;
const _activeSendIds = new Set();
let _queueRevision = 0;
let _batchSupported = null;
let _dashboardLiveSnapshot = null;
let _dashboardLiveSignature = '';
let _dashboardLivePromise = null;
let _legacyClientSettingsCleared = false;

import { hydrateQueueBackup, persistQueueBackup } from './offlineStore';
import { classifyStockLevel } from './stockStatus';
function emitConn(detail) { try { window.dispatchEvent(new CustomEvent('gudangai-conn', { detail })); } catch (_) {} }
export function getApiUrl() {
  if (!_legacyClientSettingsCleared) {
    try {
      localStorage.removeItem('gudangai_api_url');
      localStorage.removeItem('gudangai_api_secret');
    } catch (_) { /* storage may be unavailable */ }
    _legacyClientSettingsCleared = true;
  }
  return DEFAULT_API_URL;
}
export function setApiUrl() {
  try {
    localStorage.removeItem('gudangai_api_url');
    localStorage.removeItem('gudangai_api_secret');
  } catch (_) { /* storage may be unavailable */ }
  _safeBackendCache = { ok: false, at: 0, health: null };
  _batchSupported = null;
  _dashboardLiveSnapshot = null;
  _dashboardLiveSignature = '';
}
function delay(ms) { return new Promise((r) => setTimeout(r, ms)); }
function deviceId() {
  let id = localStorage.getItem('gudangai_device_id');
  if (!id) { id = 'RUDY-' + (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())); localStorage.setItem('gudangai_device_id', id); }
  return id;
}
function newIds() {
  const uuid = crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  return { requestId: 'REQ-' + uuid, transactionId: 'TX-RUDY-' + uuid };
}
function normalizeTransactionText(value) {
  return String(value == null ? '' : value).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}
function normalizeItemCode(value) {
  return String(value == null ? '' : value).replace(/\s+/g, '').trim();
}
function normalizeTanggal(raw) {
  const now = new Date();
  const wibParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const wib = Object.fromEntries(wibParts.map((part) => [part.type, part.value]));
  const localToday = [wib.year, wib.month, wib.day].join('-');
  if (!raw) return localToday;
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) {
    const dd = m[1].padStart(2, '0');
    const mm = m[2].padStart(2, '0');
    return m[3] + '-' + mm + '-' + dd;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const y = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    return y + '-' + mo + '-' + da;
  }
  return localToday;
}
async function fetchWithRetry(url, options = {}, retries = RETRY_COUNT, timeoutMs = REQUEST_TIMEOUT_MS) {
  let lastError;
  // POST is never retried automatically: a timeout/transport error can happen
  // after Apps Script accepted the write. The caller must reconcile by identity.
  const isPost = String(options?.method || 'GET').toUpperCase() === 'POST';
  const maxAttempts = isPost ? 1 : Math.max(1, Number(retries) || 1);
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = new Headers(options.headers || {});
      const session = readStoredSession();
      if (session?.access_token) headers.set('Authorization', `Bearer ${session.access_token}`);
      const res = await fetch(url, { ...options, headers, cache: 'no-store', signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < maxAttempts) await delay(RETRY_BASE_MS * attempt);
    }
  }
  throw lastError;
}
async function postJson(payload, { retries = RETRY_COUNT, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const url = getApiUrl();
  if (!url) throw new Error('URL API belum diatur');
  const body = JSON.stringify({ schemaVersion: SCHEMA_VERSION, client: { app: 'gudangai-rudy-pwa', deviceId: deviceId() }, ...payload });
  const isBatchWrite = payload?.action === 'bulkTransaction';
  const fetchStartedAt = Date.now();
  let res;
  try {
    res = await fetchWithRetry(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, redirect: 'follow' }, retries, timeoutMs);
  } catch (err) {
    if (isBatchWrite) console.info('[GudangAI timing]', JSON.stringify({ event: 'client', phase: 'fetch', ms: Date.now() - fetchStartedAt, outcome: 'ambiguous-error', batchId: payload?.batchId || null }));
    throw err;
  }
  const fetchMs = Date.now() - fetchStartedAt;
  const responseStartedAt = Date.now();
  const text = await res.text();
  let parsed;
  if (!text || text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
    throw new Error('Gateway Gudang Depan mengembalikan respons non-JSON. Periksa konfigurasi Worker dan Apps Script.');
  }
  try { parsed = JSON.parse(text); } catch { throw new Error('Respons bukan JSON: ' + text.slice(0, 120)); }
  if (isBatchWrite) {
    console.info('[GudangAI timing]', JSON.stringify({ event: 'client', phase: 'fetch', ms: fetchMs, batchId: parsed?.batchId || payload?.batchId || null }));
    console.info('[GudangAI timing]', JSON.stringify({ event: 'client', phase: 'respons', ms: Date.now() - responseStartedAt, batchId: parsed?.batchId || payload?.batchId || null }));
  }
  return parsed;
}
function readQueueLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    _queueRevision = Number(localStorage.getItem(QUEUE_KEY + '_rev') || 0) || 0;
    return { revision: _queueRevision, queue: Array.isArray(raw) ? raw : [] };
  } catch (_) { return { revision: 0, queue: [] }; }
}
let _queueCommitChain = Promise.resolve();
async function writeQueueSnapshot(safeQueue) {
  const next = Math.max(_queueRevision + 1, Date.now());
  // IndexedDB commit + read-back is the durability gate.
  await persistQueueBackup(safeQueue, next);
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(safeQueue));
    localStorage.setItem(QUEUE_KEY + '_rev', String(next));
    const verified = readQueueLocal();
    if (verified.revision !== next || JSON.stringify(verified.queue) !== JSON.stringify(safeQueue)) throw new Error('Verifikasi localStorage antrean gagal.');
  } catch (error) {
    throw new Error('Cadangan IndexedDB tersimpan, tetapi cache antrean perangkat gagal diverifikasi: ' + (error?.message || 'storage error'));
  }
  _queueRevision = next;
  try {
    window.dispatchEvent(new CustomEvent('gudangai-queue-changed', {
      detail: { count: safeQueue.reduce((sum, entry) => sum + (entry.items || []).length, 0), revision: next }
    }));
  } catch (_) {}
}
function mutateQueueLocal(mutator) {
  const run = _queueCommitChain.then(async () => {
    const current = getPendingQueue();
    const next = mutator(current);
    await writeQueueSnapshot(Array.isArray(next) ? next : current);
    return next;
  });
  _queueCommitChain = run.catch(() => {});
  return run;
}
export async function hydrateOfflineQueue() {
  return hydrateQueueBackup(readQueueLocal, (queue, revision) => {
    _queueRevision = revision;
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(queue || []));
      localStorage.setItem(QUEUE_KEY + '_rev', String(revision || 0));
    } catch (_) {}
  });
}
async function getJson(action, extraParams = {}) {
  const url = getApiUrl();
  if (!url) throw new Error('URL API belum diatur');
  const q = new URLSearchParams({ action, ...extraParams });
  const res = await fetchWithRetry(url + '?' + q.toString(), { method: 'GET', redirect: 'follow', cache: 'no-store' });
  const text = await res.text();
  try { return JSON.parse(text); } catch { throw new Error('Respons bukan JSON'); }
}
export async function healthCheck() {
  if (!getApiUrl()) return { ok: false, offline: true, error: 'URL API belum diatur' };
  try {
    let data = null;
    try { data = await getJson('ping'); } catch (_) {}
    if (!data) try { data = await getJson('status'); } catch (_) {}
    if (data && (data.success || data.status === 'OK' || data.ok)) {
      if (data.batchSupported != null) _batchSupported = !!data.batchSupported;
      else if (data.data?.batchSupported != null) _batchSupported = !!data.data.batchSupported;
      return { ok: true, data };
    }
    return { ok: false, offline: true, code: data?.code || '', status: data?.status || '', error: (data && (data.error || data.message)) || 'Tidak terjangkau', data };
  } catch (err) {
    return { ok: false, offline: true, code: err?.code || '', status: err?.status || '', error: err.message || 'Offline' };
  }
}
export function getConnectionStatus() { return { online: navigator.onLine, apiUrl: getApiUrl() }; }
export function getWriteCircuitState() {
  return { failures: 0, openedAt: 0, lastError: '', open: false, retryAfterMs: 0 };
}
let _safeBackendCache = { ok: false, at: 0, health: null };
function assertRequestedPeriod(health, requestedTanggal) {
  const active = health?.data?.activePeriod || health?.data?.activeMonth || health?.data?.data?.activePeriod || health?.data?.data?.activeMonth;
  if (active && (active.bulan || active.month) && (active.tahun || active.year)) {
    const requested = normalizeTanggal(requestedTanggal);
    const requestedKey = requested.slice(0, 7);
    const activeKey = String(active.tahun || active.year).padStart(4, '0') + '-' + String(active.bulan || active.month).padStart(2, '0');
    if (requestedKey !== activeKey) {
      const mismatch = new Error('WRITE DITAHAN: periode backend ' + activeKey + ' tidak cocok dengan tanggal transaksi ' + requestedKey + '. Perbarui koneksi API sebelum mengirim.');
      mismatch.code = 'BACKEND_PERIOD_MISMATCH';
      mismatch.noQueue = true;
      throw mismatch;
    }
  }
}
async function assertSafeWriteBackend(requestedTanggal) {
  const now = Date.now();
  if (_safeBackendCache.ok && (now - _safeBackendCache.at) < 60000) {
    assertRequestedPeriod(_safeBackendCache.health, requestedTanggal);
    return _safeBackendCache.health;
  }
  const health = await healthCheck();
  const version = String(health?.data?.version ?? health?.data?.data?.version ?? health?.data?.title ?? '').trim();
  const build = String(health?.data?.build ?? health?.data?.data?.build ?? '').trim();
  const compatibleBuild = /^6\.7\.5\+ORDER-RECAP-VALIDATOR$/i.test(build);
  if (!health?.ok) {
    const detail = [health?.code, health?.status, health?.error].filter(Boolean).join(' · ');
    throw new Error('WRITE DITAHAN: backend tidak terverifikasi' + (detail ? ' — ' + detail : '') + '. Tidak ada transaksi yang dikirim.');
  }
  if (!SAFE_WRITE_BACKEND_RE.test(version) && !compatibleBuild) throw new Error('WRITE DITAHAN: backend belum LOCK Stock CV/PT. Versi: ' + (version || 'tidak diketahui') + (build ? ' · build ' + build : ''));
  assertRequestedPeriod(health, requestedTanggal);
  if (/6\.6\.5|BULK[-_]?STABLE|DEPLOY[-_]?READY/i.test(version)) _batchSupported = true;
  _safeBackendCache = { ok: true, at: now, health };
  return health;
}
/** Parse angka sheet aman — abaikan #ERROR! / #N/A. PWA HANYA BACA stok, tidak menulis ke sheet Stock CV/PT. */
function toNum(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v).trim();
  if (!s || s.charAt(0) === '#' || /error|n\/a|null|undefined/i.test(s)) return 0;
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}
function mapStockItem(it, entity) {
  const stockAkhir = toNum(it.stockAkhir ?? it.stok ?? it.qty ?? it.sisa ?? 0);
  const stockAman = toNum(it.stockAman ?? it.stokAman ?? it.aman ?? it.min ?? 0);
  return {
    kode: it.kode || it.kodeBarang || '',
    nama: it.nama || '',
    satuan: it.satuan || 'Pack',
    stok: stockAkhir,
    stockAkhir,
    stockAman,
    min: stockAman || 5,
    divisi: it.divisi || '',
    entitas: (it.entitas || entity || '').toUpperCase(),
    entity: (it.entitas || entity || '').toUpperCase(),
    size: it.size || it.ukuran || it.Size || '',
  };
}
export async function fetchStock(entity, options = {}) {
  const url = getApiUrl();
  if (!url) {
    if (options.allowDemo) { const demo = []; demo.demo = true; return demo; }
    throw new Error('URL API belum diatur');
  }
  let data;
  try { data = await getJson('getAllStock', { entitas: entity || 'ALL' }); }
  catch { try { data = await postJson({ action: 'getAllStock', entitas: entity || 'ALL', requestId: newIds().requestId }); } catch { data = null; } }
  if (data && data.code === 'UNAUTHORIZED') throw new Error('Sesi login tidak valid atau akses gateway ditolak. Silakan login ulang.');
  if (data && data.success === false) throw new Error(data.error || 'Gagal mengambil stok');
  if (data && !Array.isArray(data.items) && (data.cv || data.pt || data.CV || data.PT)) {
    const cv = (data.cv || data.CV || []).map((it) => mapStockItem(it, 'CV'));
    const pt = (data.pt || data.PT || []).map((it) => mapStockItem(it, 'PT'));
    return [...cv, ...pt];
  }
  const raw = (data && (data.items || data.stock || data.data)) || [];
  return (Array.isArray(raw) ? raw : []).map((it) => mapStockItem(it, entity));
}
/** Authenticated Apps Script actions through the Worker proxy; secret stays server-side. */
export async function callBackendAction(action, params = {}, method = 'POST') {
  const normalizedMethod = String(method || 'POST').toUpperCase();
  if (!/^[A-Za-z][A-Za-z0-9_]{1,80}$/.test(String(action || ''))) throw new Error('Action backend tidak valid.');
  if (normalizedMethod === 'GET') return getJson(action, params);
  if (normalizedMethod !== 'POST') throw new Error('Method backend tidak didukung.');
  return postJson({ ...(params || {}), action, requestId: params?.requestId || newIds().requestId });
}

export async function getStatusPO() {
  try {
    let data = null;
    try { data = await getJson('getStatusPO'); } catch (_) {}
    if (!data || data.code === 'UNAUTHORIZED') {
      try { data = await postJson({ action: 'getStatusPO', requestId: newIds().requestId }); } catch (e2) {
        return data || { success: false, error: e2?.message || 'Gagal status PO' };
      }
    }
    return data || { success: false, error: 'Respons kosong' };
  } catch (err) {
    return { success: false, error: err?.message || 'Gagal status PO' };
  }
}
export function getDashboardDataSignature(data) {
  if (!data || typeof data !== 'object') return '';
  const { generatedAt: _generatedAt, dashboardReadAt: _dashboardReadAt, ...spreadsheetData } = data;
  return JSON.stringify(spreadsheetData);
}

export function getCachedDashboardData() {
  return _dashboardLiveSnapshot;
}

export async function getDashboardData() {
  if (_dashboardLivePromise) return _dashboardLivePromise;
  _dashboardLivePromise = (async () => {
    try {
      const data = await getJson('getDashboard');
      if (!data || data.success !== true) return {
        success: false, code: data?.code || 'DASHBOARD_LIVE_UNAVAILABLE',
        error: data?.error || 'Dashboard Live tidak mengembalikan ringkasan valid.',
      };
      const signature = getDashboardDataSignature(data);
      if (signature !== _dashboardLiveSignature) {
        _dashboardLiveSignature = signature;
        _dashboardLiveSnapshot = data;
        try {
          window.dispatchEvent(new CustomEvent('gudangai-dashboard-live-updated', { detail: data }));
        } catch {}
      }
      return data;
    } catch (err) {
      return { success: false, code: 'DASHBOARD_LIVE_READ_FAILED', error: err?.message || 'Gagal membaca ringkasan Dashboard Live.' };
    }
  })();
  try {
    return await _dashboardLivePromise;
  } finally {
    _dashboardLivePromise = null;
  }
}
export async function confirmPOStatus(payload) {
  try {
    return await postJson({
      action: 'recordPOArrival',
      ...(payload || {}),
      requestId: payload?.requestId || newIds().requestId,
    }, { retries: 1, timeoutMs: 90000 });
  } catch (err) {
    return { success: false, error: err?.message || 'Gagal konfirmasi kedatangan PO' };
  }
}
function getAppliedMap() {
  try {
    const map = JSON.parse(localStorage.getItem(APPLIED_KEY) || '{}');
    const now = Date.now();
    let pruned = false;
    for (const [k, v] of Object.entries(map)) {
      if (typeof v === 'number' && now - v > APPLIED_TTL_MS) { delete map[k]; pruned = true; }
    }
    if (pruned) { try { localStorage.setItem(APPLIED_KEY, JSON.stringify(map)); } catch (_) {} }
    return map;
  } catch { return {}; }
}
function isApplied(clientItemId) { return !!(clientItemId && getAppliedMap()[clientItemId]); }
function markAppliedMany(clientItemIds) {
  const ids = Array.from(new Set((clientItemIds || []).map((id) => String(id || '').trim()).filter(Boolean)));
  if (!ids.length) return;
  const map = getAppliedMap();
  const now = Date.now();
  ids.forEach((id) => { map[id] = now; });
  try { localStorage.setItem(APPLIED_KEY, JSON.stringify(map)); } catch (_) {}
}
function unmarkAppliedMany(clientItemIds) {
  const ids = Array.from(new Set((clientItemIds || []).map((id) => String(id || '').trim()).filter(Boolean)));
  if (!ids.length) return;
  const map = getAppliedMap();
  ids.forEach((id) => { delete map[id]; });
  try { localStorage.setItem(APPLIED_KEY, JSON.stringify(map)); } catch (_) {}
}
function markApplied(clientItemId) { markAppliedMany([clientItemId]); }
export function markItemApplied(clientItemId) { markApplied(clientItemId); }
function ensureClientItemId(it) {
  if (it.clientItemId) return it;
  return { ...it, clientItemId: 'CI-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2, 9)) };
}
async function enqueue(type, entity, items, meta = {}) {
  if (!items?.length) return [];
  const normalized = items.map((item) => ({
    ...ensureClientItemId(item),
    kode: normalizeItemCode(item.kode || item.kodeBarang),
    nama: normalizeTransactionText(item.nama),
    keterangan: normalizeTransactionText(item.keterangan),
  }));
  await mutateQueueLocal((queue) => {
    const existingIds = new Set(queue.flatMap((entry) => (entry.items || []).map((item) => String(item.clientItemId || ''))));
    const freshItems = normalized.filter((item) => !existingIds.has(String(item.clientItemId)));
    if (!freshItems.length) return queue;
    const transactionId = String(meta.transactionId || '').trim() || 'TX-RUDY-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now());
    queue.push({
      id: 'Q-' + transactionId, transactionId, status: meta.status || 'PENDING_VERIFY', type, entity,
      items: freshItems, tanggal: normalizeTanggal(meta.tanggal), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });
    return queue;
  });
  const storedIds = new Set(getPendingQueue().flatMap((entry) => (entry.items || []).map((item) => String(item.clientItemId || ''))));
  return normalized.map((item) => String(item.clientItemId)).filter((id) => storedIds.has(id));
}
async function submitOneItem(sheetOrAction, entity, it, tanggal) {
  const cid = it.clientItemId || ensureClientItemId(it).clientItemId;
  if (isApplied(cid)) return { success: true, skipped: true, clientItemId: cid };
  const SHEET_MAP = { barangMasuk: 'Barang masuk', barangKeluar: 'Barang keluar', barangRusak: 'Barang Rusak' };
  const sheetName = SHEET_MAP[sheetOrAction] || sheetOrAction;
  const payload = { action: 'addTransaction', sheet: sheetName, entitas: String(entity || '').toUpperCase(), tanggal: normalizeTanggal(tanggal), kodeBarang: normalizeItemCode(it.kode || it.kodeBarang), qty: Number(it.qty) || 0, keterangan: normalizeTransactionText(it.keterangan).slice(0, 200), requestId: cid, transactionId: 'TX-' + cid, nonce: 'NC-' + cid, queueApproved: true };
  const data = await postJson(payload, { retries: 1, timeoutMs: SINGLE_TIMEOUT_MS });
  if (data && data.code === 'UNAUTHORIZED') return { success: false, unauthorized: true, clientItemId: cid, error: 'Unauthorized' };
  if (data && (data.status === 'DUPLICATE' || data.idempotent === true || data.success === true || data.status === 'APPLIED' || data.status === 'OK')) {
    const actionText = String(sheetOrAction).toLowerCase();
    const verifyType = actionText.includes('keluar') ? 'keluar' : actionText.includes('rusak') ? 'rusak' : 'masuk';
    const verification = data?.readBack?.matched === true ? { success: true, readBack: data.readBack, transactionId: data.transactionId || 'TX-' + cid } : await verifyPendingItem({ clientItemId: cid, type: verifyType, entity, tanggal, kode: it.kode || it.kodeBarang, qty: it.qty, keterangan: it.keterangan });
    if (!verification.success || verification.readBack?.matched !== true) return { success: false, clientItemId: cid, error: verification.error || 'Write diterima, tetapi ID transaksi belum ditemukan pada read-back. Item tidak dianggap sukses.' };
    markApplied(cid);
    return { success: true, clientItemId: cid, qty: data.qty, shortage: data.shortage === true, syncState: data.syncState || null, mutationRecommendation: data.mutationRecommendation || null, stockAkhir: data.stockAkhir, readBack: verification.readBack, readBackConfirmed: true, transactionId: verification.transactionId || data.transactionId || 'TX-' + cid };
  }
  return { success: false, error: (data && (data.error || data.message)) || 'Gagal tulis', clientItemId: cid };
}
async function submitBatchChunk(action, entity, chunkItems, tanggal) {
  const SHEET_MAP = { barangMasuk: 'Barang masuk', barangKeluar: 'Barang keluar', barangRusak: 'Barang Rusak' };
  const sheetName = SHEET_MAP[action] || action;
  const normalized = (chunkItems || []).map((it) => ({
    kode: normalizeItemCode(it.kode || it.kodeBarang),
    nama: normalizeTransactionText(it.nama),
    qty: Number(it.qty) || 0,
    satuan: normalizeTransactionText(it.satuan),
    keterangan: normalizeTransactionText(it.keterangan),
    clientItemId: it.clientItemId || ensureClientItemId(it).clientItemId,
  })).filter((it) => it.kode && Number(it.qty) > 0);
  if (!normalized.length) return { success: false, successCount: 0, failCount: 0, results: [] };

  const ent = String(entity || '').toUpperCase();
  const wire = normalized.map((it) => ({
    kodeBarang: normalizeItemCode(it.kode),
    qty: Number(it.qty) || 0,
    keterangan: normalizeTransactionText(it.keterangan).slice(0, 200),
    tanggal: normalizeTanggal(tanggal),
    requestId: String(it.clientItemId),
    transactionId: 'TX-' + String(it.clientItemId),
    nonce: 'NC-' + String(it.clientItemId),
  }));
  const batchId = newIds().requestId;
  const payload = {
    action: 'bulkTransaction',
    sheet: sheetName,
    entitas: ent,
    entity: ent,
    tanggal: normalizeTanggal(tanggal),
    transactions: wire,
    items: wire,
    queueApproved: true,
    batchId,
    requestId: batchId,
  };

  // Satu request per batch: timeout bersifat ambigu. Jangan kirim ulang saat Apps Script
  // mungkin masih memproses batch pertama; antrikan identity yang sama untuk rekonsiliasi.
  const data = await postJson(payload, { retries: 1, timeoutMs: BATCH_TIMEOUT_MS });
  const rawResults = data?.results || data?.data?.results || [];
  const backendCode = String(data?.code || data?.data?.code || '').trim().toUpperCase();
  // Map identity → clientItemId from normalized (wire intentionally omits clientItemId).
  // Keys: transactionId (TX-CI-...), requestId (CI-...), and bare clientItemId.
  const cidByIdentity = new Map();
  for (const it of normalized) {
    const cid = String(it.clientItemId);
    cidByIdentity.set(cid, cid);
    cidByIdentity.set('TX-' + cid, cid);
    cidByIdentity.set('NC-' + cid, cid);
  }
  const results = Array.isArray(rawResults) ? rawResults.map((r) => {
    const resultIndex = Number(r?.batchIndex) - 1;
    const indexedItem = Number.isInteger(resultIndex) && resultIndex >= 0 && resultIndex < normalized.length
      ? normalized[resultIndex] : null;
    const clientItemId = r?.clientItemId
      || cidByIdentity.get(String(r?.transactionId || ''))
      || cidByIdentity.get(String(r?.requestId || ''))
      || cidByIdentity.get(String(r?.nonce || ''))
      || indexedItem?.clientItemId;
    const ok = r?.success === true || r?.skipped === true || r?.idempotent === true ||
      r?.status === 'APPLIED' || r?.status === 'OK' || r?.status === 'SUCCESS' || r?.status === 'DUPLICATE';
    const isHold = r?.shortage === true
      || String(r?.syncState || '').toUpperCase() === 'HOLD_MOVED_TO_MUTATION'
      || String(r?.stockPolicy || '').toUpperCase().includes('HOLD');
    return {
      ...r,
      clientItemId,
      success: ok,
      isHold,
      mutationRecommendation: r?.mutationRecommendation || null,
    };
  }) : [];

  // Validation/rejection is final for this payload. Do not turn it into an
  // uncertain write and do not place it in the outbox.
  if (!data?.success && DETERMINISTIC_BATCH_REJECTS.has(backendCode)) {
    const validationByIndex = new Map((data?.validationErrors || data?.data?.validationErrors || [])
      .map((item) => [Number(item?.index) - 1, item?.error || data?.error || backendCode]));
    return {
      success: false,
      backendRejected: true,
      deterministic: true,
      code: backendCode,
      successCount: 0,
      failCount: normalized.length,
      results: normalized.map((item, index) => ({
        success: false,
        clientItemId: item.clientItemId,
        error: validationByIndex.get(index) || data?.error || backendCode,
        code: backendCode,
        queued: false,
        queueStored: false,
      })),
    };
  }

  // Backend dapat mengembalikan hanya counter tanpa array results. Bentuk ulang
  // hasil parsial agar item yang sudah benar-benar ditulis tidak masuk antrean.
  if (!results.length) {
    const reportedSuccess = Math.max(0, Math.min(normalized.length, Number(
      data?.successCount ?? data?.writtenCount ?? data?.data?.successCount ?? data?.data?.writtenCount ??
      ((data?.success === true || data?.written === true) ? normalized.length : 0)
    ) || 0));
    if (reportedSuccess > 0) {
      for (let index = 0; index < normalized.length; index += 1) {
        results.push({ clientItemId: normalized[index].clientItemId, success: index < reportedSuccess });
      }
    }
  }
  if (!results.length) {
    const detail = [data?.code, data?.status, data?.error, data?.message].filter(Boolean).join(' · ');
    throw new Error(detail || 'Backend tidak mengonfirmasi seluruh batch');
  }

  // A write acknowledgment is not success until the exact transaction identity is read back.
  const verifyType = String(action).toLowerCase().includes('keluar') ? 'keluar' : String(action).toLowerCase().includes('rusak') ? 'rusak' : 'masuk';
  const verificationTargets = results.filter((result) => result.success && result.clientItemId);
  for (let offset = 0; offset < verificationTargets.length; offset += 4) {
    const chunk = verificationTargets.slice(offset, offset + 4);
    await Promise.all(chunk.map(async (result) => {
      const item = normalized.find((candidate) => String(candidate.clientItemId) === String(result.clientItemId));
      if (!item) { result.success = false; result.error = 'Identitas item tidak cocok dengan batch asal.'; return; }
      const verification = result.readBack?.matched === true
        ? { success: true, readBack: result.readBack, transactionId: result.transactionId || 'TX-' + result.clientItemId }
        : await verifyPendingItem({ clientItemId: result.clientItemId, type: verifyType, entity: ent, tanggal, kode: item.kode, qty: item.qty, keterangan: item.keterangan });
      result.readBack = verification.readBack || null;
      result.readBackConfirmed = verification.success === true && verification.readBack?.matched === true;
      if (!result.readBackConfirmed) {
        result.success = false;
        result.error = verification.error || 'Write diterima, tetapi ID transaksi belum ditemukan pada read-back. Item dipertahankan di antrean.';
      } else result.transactionId = verification.transactionId || result.transactionId || 'TX-' + result.clientItemId;
    }));
  }

  // Persist only IDs whose exact sheet row/ledger identity was confirmed by read-back.
  markAppliedMany(results.filter((r) => r.success && r.readBackConfirmed && r.clientItemId).map((r) => r.clientItemId));
  const successCount = results.filter((r) => r.success).length;
  const holdCount = results.filter((r) => r.success && r.isHold).length;
  const doneCount = successCount - holdCount;
  const failCount = results.length - successCount;
  return { success: successCount === normalized.length, successCount, doneCount, holdCount, failCount, results, serverExecMs: Number(data?.execMs) || null };
}
function emitProgress(sent, total, chunkResult) {
  const success = Number(chunkResult?.successCount || 0);
  const hold = Number(chunkResult?.holdCount || 0);
  const done = chunkResult?.doneCount != null ? Number(chunkResult.doneCount) : Math.max(0, success - hold);
  const failed = Number(chunkResult?.failCount || 0);
  const sisa = Math.max(0, Number(total || 0) - done - hold);
  try {
    window.dispatchEvent(new CustomEvent('gudangai-submit-progress', {
      detail: {
        sent,
        total,
        totalProses: total,
        success,
        done,
        hold,
        sisa,
        queued: Number(chunkResult?.queuedCount || 0),
        failed,
        activeEntity: chunkResult?.activeEntity || '',
      },
    }));
  } catch (_) {}
}
async function submitItems(action, entity, items, tanggal, options = {}) {
  const clientStartedAt = Date.now();
  const originalList = (items || []).map(ensureClientItemId);
  if (!originalList.length) return { success: false, error: 'Tidak ada item' };

  // Revalidate older local APPLIED markers. Only exact server read-back can be treated as confirmed.
  const appliedAtStart = getAppliedMap();
  const alreadyApplied = originalList.filter((it) => !!appliedAtStart[it.clientItemId]);
  const list = originalList.filter((it) => !appliedAtStart[it.clientItemId]);
  const verifyType = String(action).toLowerCase().includes('keluar') ? 'keluar' : String(action).toLowerCase().includes('rusak') ? 'rusak' : 'masuk';
  const confirmedResults = [];
  const unverifiedApplied = [];
  for (const it of alreadyApplied) {
    const check = await verifyPendingItem({ clientItemId: it.clientItemId, type: verifyType, entity, tanggal, kode: it.kode, qty: it.qty, keterangan: it.keterangan });
    if (check.success === true && check.readBack?.matched === true) {
      confirmedResults.push({ success: true, skipped: true, status: 'APPLIED', clientItemId: it.clientItemId, readBackConfirmed: true, readBack: check.readBack, transactionId: check.transactionId || 'TX-' + it.clientItemId });
    } else unverifiedApplied.push({ item: it, error: check.error || 'Marker APPLIED lama belum dapat diverifikasi melalui read-back.' });
  }
  if (unverifiedApplied.length) {
    unmarkAppliedMany(unverifiedApplied.map(({ item }) => item.clientItemId));
  }
  const listSafe = list.filter((it) => !unverifiedApplied.some(({ item }) => item.clientItemId === it.clientItemId));
  const queuedUnverified = options.fromQueue ? [] : await enqueue(action, entity, unverifiedApplied.map(({ item }) => item), { tanggal, status: 'PENDING_VERIFY' });
  const queuedUnverifiedSet = new Set(queuedUnverified);
  const unresolvedResults = unverifiedApplied.map(({ item, error }) => ({ success: false, uncertain: true, queued: options.fromQueue || queuedUnverifiedSet.has(item.clientItemId), queueStored: options.fromQueue || queuedUnverifiedSet.has(item.clientItemId), clientItemId: item.clientItemId, error }));
  if (!listSafe.length) {
    return {
      success: unverifiedApplied.length === 0, count: confirmedResults.length, failed: unverifiedApplied.length, queuedCount: queuedUnverified.length, total: originalList.length,
      results: [...confirmedResults, ...unresolvedResults], clientElapsedMs: Date.now() - clientStartedAt,
    };
  }

  if (!navigator.onLine || !getApiUrl()) {
    const queuedIds = options.fromQueue ? [] : await enqueue(action, entity, listSafe, { tanggal });
    const queuedSet = new Set(queuedIds);
    return {
      success: false, queued: queuedIds.length > 0, count: confirmedResults.length, queuedCount: queuedIds.length,
      failed: listSafe.length - queuedIds.length, total: originalList.length, clientElapsedMs: Date.now() - clientStartedAt,
      results: [...confirmedResults, ...unresolvedResults, ...listSafe.map(it => ({ success: false, queued: queuedSet.has(it.clientItemId), queueStored: queuedSet.has(it.clientItemId), clientItemId: it.clientItemId }))],
    };
  }

  // Backend health is cached for 60 seconds; do not pay this round-trip for local APPLIED items.
  try {
    await assertSafeWriteBackend(tanggal);
  } catch (err) {
    if (err?.noQueue) {
      const msg = err.message || 'Write ditahan karena konfigurasi backend tidak cocok.';
      return {
        success: false, count: confirmedResults.length, failed: listSafe.length + unverifiedApplied.length, queuedCount: 0,
        total: originalList.length, clientElapsedMs: Date.now() - clientStartedAt,
        results: [...confirmedResults, ...unresolvedResults, ...listSafe.map((it) => ({ success: false, queued: false, queueStored: false, clientItemId: it.clientItemId, code: err.code, error: msg }))],
      };
    }
    const queuedIds = options.fromQueue ? [] : await enqueue(action, entity, listSafe, { tanggal });
    const queuedSet = new Set(queuedIds);
    const msg = err?.message || 'Backend write belum terverifikasi';
    return {
      success: false, count: confirmedResults.length, failed: listSafe.length - queuedIds.length, queuedCount: queuedIds.length,
      total: originalList.length, clientElapsedMs: Date.now() - clientStartedAt,
      results: [...confirmedResults, ...unresolvedResults, ...listSafe.map(it => ({ success: false, queued: queuedSet.has(it.clientItemId), queueStored: queuedSet.has(it.clientItemId), clientItemId: it.clientItemId, error: msg }))],
    };
  }

  const allResults = [...confirmedResults, ...unresolvedResults];
  let totalSuccess = confirmedResults.length, totalHold = 0, totalFail = unverifiedApplied.length, totalQueued = queuedUnverified.length;
  let totalServerExecMs = 0, measuredServerChunks = 0;
  for (let i = 0; i < listSafe.length; i += BATCH_CHUNK_SIZE) {
    const chunk = listSafe.slice(i, i + BATCH_CHUNK_SIZE);
    try {
      const batchRes = await submitBatchChunk(action, entity, chunk, tanggal);
      if (Number.isFinite(Number(batchRes.serverExecMs)) && Number(batchRes.serverExecMs) > 0) {
        totalServerExecMs += Number(batchRes.serverExecMs);
        measuredServerChunks++;
      }
      const sc = batchRes.successCount || 0;
      const hc = batchRes.holdCount || 0;
      const fc = batchRes.failCount || 0;
      totalSuccess += sc; totalHold += hc; totalFail += fc;
      if (batchRes.results) allResults.push(...batchRes.results);
      emitProgress(Math.min(i + chunk.length, originalList.length), originalList.length, {
        successCount: totalSuccess,
        doneCount: Math.max(0, totalSuccess - totalHold),
        holdCount: totalHold,
        failCount: totalFail,
        queuedCount: totalQueued,
        activeEntity: String(entity || '').toUpperCase(),
      });
      const failedIds = new Set((batchRes.results || []).filter(r => !r.success && !r.skipped && r.clientItemId).map(r => r.clientItemId));
      const knownIds = new Set((batchRes.results || []).map(r => r.clientItemId).filter(Boolean));
      if (batchRes.backendRejected) {
        emitProgress(Math.min(i + chunk.length, originalList.length), originalList.length, { successCount: totalSuccess, failCount: totalFail, queuedCount: totalQueued });
        continue;
      }
      const queueItems = chunk.filter(it => failedIds.has(it.clientItemId) || !knownIds.has(it.clientItemId));
      if (queueItems.length) {
        const queuedIds = options.fromQueue ? [] : await enqueue(action, entity, queueItems, { tanggal });
        const queuedSet = new Set(queuedIds);
        for (const id of queuedIds) {
          const result = allResults.find((r) => r.clientItemId === id);
          if (result) { result.queued = true; result.queueStored = true; }
          else allResults.push({ success: false, queued: true, queueStored: true, clientItemId: id });
        }
        totalQueued += queuedIds.length;
      }
      continue;
    } catch (err) {
      const msg = String(err?.message || 'Gagal menulis batch');
      const remainingItems = listSafe.slice(i);
      // A timeout is ambiguous: never issue a second write automatically.
      // Keep the same item IDs in the outbox for explicit backend/read-back reconciliation.
      // Timeout/transport failure is ambiguous: reconcile each original identity
      // against the ledger + exact spreadsheet row before creating an outbox entry.
      const confirmed = [];
      const unresolved = [];
      for (const it of remainingItems) {
        const itemType = action === 'barangKeluar' ? 'keluar' : action === 'barangRusak' ? 'rusak' : 'masuk';
        const check = await verifyPendingItem({ clientItemId: it.clientItemId, type: itemType });
        if (check?.success === true && check?.readBack?.matched === true) confirmed.push({ item: it, check });
        else unresolved.push(it);
      }
      markAppliedMany(confirmed.map(({ item }) => item.clientItemId));
      totalSuccess += confirmed.length;
      totalFail += unresolved.length;
      allResults.push(...confirmed.map(({ item, check }) => ({
        success: true, status: 'APPLIED', readBackConfirmed: true,
        clientItemId: item.clientItemId, transactionId: check.transactionId || 'TX-' + item.clientItemId,
        readBack: check.readBack,
      })));
      const queuedIds = options.fromQueue ? [] : await enqueue(action, entity, unresolved, { tanggal });
      totalQueued += queuedIds.length;
      allResults.push(...unresolved.map(it => ({
        success: false, queued: queuedIds.includes(it.clientItemId), queueStored: queuedIds.includes(it.clientItemId),
        uncertain: true, clientItemId: it.clientItemId, error: msg,
      })));
      emitProgress(originalList.length, originalList.length, { successCount: totalSuccess, failCount: totalFail, queuedCount: totalQueued });
      break;
    }
  }
  // Trigger the realtime delta sync once; InputPage owns the single stock-refresh event
  // and the single user-facing result notification.
  if (totalSuccess > 0) {
    try {
      if (typeof window !== 'undefined' && typeof window.__gudangai_syncNow === 'function') {
        window.__gudangai_syncNow();
      }
    } catch (_) { /* non-critical */ }
  }
  return {
    success: totalSuccess === originalList.length,
    partial: totalSuccess > 0 && totalSuccess < originalList.length,
    count: totalSuccess, doneCount: Math.max(0, totalSuccess - totalHold), holdCount: totalHold, failed: totalFail, queuedCount: totalQueued, total: originalList.length,
    results: allResults,
    serverExecMs: measuredServerChunks ? totalServerExecMs : null,
    clientElapsedMs: Date.now() - clientStartedAt,
  };
}
export async function submitBarangMasuk({ entity, tanggal, items }) { return submitItems('barangMasuk', entity, items, tanggal); }
export async function submitBarangKeluar({ entity, tanggal, items }) { return submitItems('barangKeluar', entity, items, tanggal); }
export async function submitBarangRusak({ entity, tanggal, items }) { return submitItems('barangRusak', entity, items, tanggal); }
export function getPendingQueue() { return readQueueLocal().queue; }

/** Persist a complete send intent before the first backend request. */
export async function stagePendingTransaction({ type, entity, tanggal, items, status = 'PENDING_REVIEW', autoSend = false }) {
  const validItems = (items || []).map((item) => ({
    ...ensureClientItemId(item), kode: normalizeItemCode(item.kode || item.kodeBarang),
    nama: normalizeTransactionText(item.nama), keterangan: normalizeTransactionText(item.keterangan),
  }));
  if (!validItems.length || validItems.some((item) => !item.clientItemId || !item.kode || !(Number(item.qty) > 0))) throw new Error('Transaksi tidak valid; antrean tidak dibuat.');
  const now = new Date().toISOString();
  const queueStatus = status === 'PROCESSING' ? 'PROCESSING' : 'PENDING_REVIEW';
  const entry = {
    id: 'Q-SEND-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now()),
    transactionId: 'TX-BATCH-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now()),
    status: queueStatus, type, entity: String(entity || '').toUpperCase(), items: validItems, ...(autoSend ? { autoSendRequested: true } : {}),
    tanggal: normalizeTanggal(tanggal), createdAt: now, updatedAt: now,
    ...(queueStatus === 'PROCESSING' ? { processingStartedAt: now } : {}),
  };
  await mutateQueueLocal((queue) => {
    const existing = new Set(queue.flatMap((queued) => (queued.items || []).map((item) => String(item.clientItemId || ''))));
    if (validItems.some((item) => existing.has(String(item.clientItemId)))) throw new Error('Ada ID item yang sudah berada di antrean. Periksa Sinkronisasi sebelum mengirim ulang.');
    queue.push(entry);
    return queue;
  });
  if (queueStatus === 'PROCESSING') validItems.forEach((item) => _activeSendIds.add(String(item.clientItemId)));
  const stagedIds = new Set(getPendingQueue().flatMap((entry) => (entry.items || []).map((item) => String(item.clientItemId || ''))));
  if (validItems.some((item) => !stagedIds.has(String(item.clientItemId)))) throw new Error('Verifikasi antrean gagal. Permintaan ke server dibatalkan.');
  const clientItemIds = validItems.map((item) => String(item.clientItemId));
  if (autoSend && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gudangai-auto-sync-request', { detail: { clientItemIds } }));
  }
  return clientItemIds;
}

/**
 * Persist both legs of a CV ↔ PT mutation in one durable local outbox snapshot.
 * This stages for operator review only; it never sends either stock transaction.
 */
export async function stagePairedMutationQueue({
  executionId, transactionDate, sourceEntity, targetEntity, quantity,
  sourceClientItemId, targetClientItemId, sourceItem, targetItem,
} = {}) {
  const source = String(sourceEntity || '').toUpperCase();
  const target = String(targetEntity || '').toUpperCase();
  const qty = Number(quantity);
  if (!['CV', 'PT'].includes(source) || !['CV', 'PT'].includes(target) || source === target) {
    throw new Error('Mutasi berpasangan hanya menerima entitas CV ↔ PT.');
  }
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('Qty mutasi harus lebih dari nol.');
  const date = String(transactionDate || '');
  const parsedDate = new Date(date + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    throw new Error('Tanggal mutasi harus valid dengan format YYYY-MM-DD.');
  }
  const sourceId = String(sourceClientItemId || '').trim();
  const targetId = String(targetClientItemId || '').trim();
  if (!sourceId || !targetId || sourceId === targetId || sourceId.length > 160 || targetId.length > 160) {
    throw new Error('ID pasangan transaksi mutasi tidak valid.');
  }
  const normalizeLeg = (item, label) => {
    const kode = normalizeItemCode(item?.kode || item?.sku);
    const nama = normalizeTransactionText(item?.nama || item?.name);
    const satuan = normalizeTransactionText(item?.satuan || item?.unit || 'Pack');
    if (!kode || !nama || !satuan) throw new Error('Identitas barang ' + label + ' belum lengkap.');
    const autoKet = label === 'asal' ? ('Mutasi ke ' + target) : ('Mutasi dari ' + source);
    return { kode, nama, satuan, qty, keterangan: autoKet, clientItemId: label === 'asal' ? sourceId : targetId };
  };
  const sourceLeg = normalizeLeg(sourceItem, 'asal');
  const targetLeg = normalizeLeg(targetItem, 'tujuan');
  const pairId = String(executionId || '').trim();
  if (!pairId || pairId.length > 160) throw new Error('ID execution ledger diperlukan untuk antrean mutasi.');
  const expected = [
    { id: sourceId, type: 'barangKeluar', entity: source, item: { ...sourceLeg, pairedMutationId: pairId, mutationSide: 'source' } },
    { id: targetId, type: 'barangMasuk', entity: target, item: { ...targetLeg, pairedMutationId: pairId, mutationSide: 'target' } },
  ];
  const now = new Date().toISOString();
  await mutateQueueLocal((queue) => {
    const found = expected.map((leg) => {
      const matches = [];
      for (const entry of queue) {
        for (const item of entry.items || []) {
          if (String(item.clientItemId || '') === leg.id) matches.push({ entry, item });
        }
      }
      return matches;
    });
    const count = found.filter((matches) => matches.length > 0).length;
    if (count === 1 || found.some((matches) => matches.length > 1)) {
      throw new Error('Antrean mutasi hanya tersimpan sebagian atau memiliki ID ganda. Perlu rekonsiliasi; tidak menambahkan sisi lain.');
    }
    if (count === 2) {
      const valid = expected.every((leg, index) => {
        const existing = found[index][0];
        return existing.entry.type === leg.type
          && String(existing.entry.entity || '').toUpperCase() === leg.entity
          && String(existing.entry.tanggal || '') === date
          && String(existing.entry.pairedMutationId || '') === pairId
          && normalizeItemCode(existing.item.kode) === leg.item.kode
          && normalizeTransactionText(existing.item.nama) === leg.item.nama
          && normalizeTransactionText(existing.item.satuan) === leg.item.satuan
          && Number(existing.item.qty) === qty;
      });
      if (!valid) throw new Error('ID transaksi mutasi sudah digunakan dengan data berbeda. Perlu rekonsiliasi.');
      return queue;
    }
    for (const leg of expected) {
      const transactionId = 'TX-' + leg.id;
      queue.push({
        id: 'Q-MUT-' + leg.id,
        transactionId,
        status: 'PENDING_REVIEW',
        type: leg.type,
        entity: leg.entity,
        items: [leg.item],
        tanggal: date,
        pairedMutationId: pairId,
        createdAt: now,
        updatedAt: now,
      });
    }
    return queue;
  });
  const persisted = getPendingQueue();
  const confirmed = expected.map((leg) => persisted.flatMap((entry) => (entry.items || []).map((item) => ({
    entry, item,
  }))).filter(({ item }) => String(item.clientItemId || '') === leg.id));
  if (confirmed.some((matches) => matches.length !== 1) || confirmed.some((matches, index) => (
    matches[0].entry.type !== expected[index].type
    || String(matches[0].entry.entity || '').toUpperCase() !== expected[index].entity
    || String(matches[0].entry.tanggal || '') !== date
    || String(matches[0].entry.pairedMutationId || '') !== pairId
    || normalizeItemCode(matches[0].item.kode) !== expected[index].item.kode
    || normalizeTransactionText(matches[0].item.nama) !== expected[index].item.nama
    || normalizeTransactionText(matches[0].item.satuan) !== expected[index].item.satuan
    || Number(matches[0].item.qty) !== qty
  ))) {
    throw new Error('Verifikasi antrean berpasangan gagal. Jangan kirim transaksi.');
  }
  return { success: true, staged: 2, status: 'PENDING_REVIEW', clientItemIds: [sourceId, targetId] };
}

/** Atomically consumes the one-shot auto-send request before processing it. */
export async function releasePendingAutoSend(clientItemIds = []) {
  const wanted = new Set((clientItemIds || []).map(String).filter(Boolean));
  if (!wanted.size) return { success: true, released: 0 };
  let released = 0;
  await mutateQueueLocal((queue) => queue.map((entry) => {
    const matches = (entry.items || []).some((item) => wanted.has(String(item.clientItemId || '')));
    if (!matches) return entry;
    released += (entry.items || []).filter((item) => wanted.has(String(item.clientItemId || ''))).length;
    return { ...entry, autoSendRequested: true, status: 'PENDING_REVIEW' };
  }));
  return { success: true, released };
}

export async function claimPendingAutoSend(clientItemIds = []) {
  const wanted = new Set((clientItemIds || []).map(String).filter(Boolean));
  const claimed = [];
  await mutateQueueLocal((queue) => {
    const next = queue.map((entry) => {
      const ids = (entry.items || []).map((item) => String(item.clientItemId || '')).filter((id) => wanted.has(id));
      if (!entry.autoSendRequested || !ids.length) return entry;
      claimed.push(...ids);
      return { ...entry, autoSendRequested: false, autoSendClaimedAt: new Date().toISOString(), status: 'PENDING_REVIEW' };
    });
    return claimed.length ? next : queue;
  });
  return claimed;
}

export function getPendingHomeSuccessReceipt() {
  try {
    const receipt = JSON.parse(localStorage.getItem(HOME_SUCCESS_RECEIPT_KEY) || 'null');
    if (!receipt || receipt.expiresAt < Date.now()) {
      localStorage.removeItem(HOME_SUCCESS_RECEIPT_KEY);
      return null;
    }
    return receipt;
  } catch (_) { return null; }
}
export function acknowledgeHomeSuccessReceipt(receiptId) {
  const current = getPendingHomeSuccessReceipt();
  if (!current || (receiptId && current.id !== receiptId)) return false;
  try { localStorage.removeItem(HOME_SUCCESS_RECEIPT_KEY); return true; } catch (_) { return false; }
}
function publishHomeSuccessReceipt(rows) {
  if (!Array.isArray(rows) || !rows.length) return;
  const previous = getPendingHomeSuccessReceipt();
  const receipt = {
    id: 'HOME-SUCCESS-' + Date.now(),
    confirmedAt: new Date().toISOString(),
    count: Number(previous?.count || 0) + rows.length,
    items: [...(previous?.items || []), ...rows].slice(-100).map((row) => ({ kode: row.kode, nama: row.nama, qty: Number(row.qty) || 0, entity: row.entity, type: row.type })),
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
  };
  try {
    localStorage.setItem(HOME_SUCCESS_RECEIPT_KEY, JSON.stringify(receipt));
    window.dispatchEvent(new CustomEvent('gudangai-home-success', { detail: receipt }));
  } catch (_) {}
}

export function finishPendingTransaction(ids) {
  (ids || []).forEach((id) => _activeSendIds.delete(String(id)));
}

export async function updatePendingItemStates(ids, status, details = {}) {
  const wanted = new Set((ids || []).map(String));
  if (!wanted.size) return { success: true, updated: 0 };
  const now = new Date().toISOString();
  await mutateQueueLocal((queue) => queue.map((entry) => {
    const hasTarget = (entry.items || []).some((item) => wanted.has(String(item.clientItemId)));
    return {
      ...entry,
      ...(hasTarget ? { status, updatedAt: now } : {}),
      items: (entry.items || []).map((item) => wanted.has(String(item.clientItemId))
        ? { ...item, queueStatus: status, queueUpdatedAt: now, ...details }
        : item),
    };
  }));
  return { success: true, updated: wanted.size };
}
function queueItemIdentity(item) {
  const clientItemId = String(item?.clientItemId || '').trim();
  if (!clientItemId) return { transactionId: '', nonce: '' };
  return { transactionId: 'TX-' + clientItemId, nonce: 'NC-' + clientItemId };
}
function queueItemSheet(item) {
  return ({
    masuk: 'Barang masuk', barangMasuk: 'Barang masuk',
    keluar: 'Barang keluar', barangKeluar: 'Barang keluar',
    rusak: 'Barang Rusak', barangRusak: 'Barang Rusak',
  })[item?.type] || '';
}
/** Read-only reconciliation; local removal is allowed only after APPLIED/read-back confirmation. */
export async function verifyPendingItem(item) {
  const identity = queueItemIdentity(item);
  const sheet = queueItemSheet(item);
  if (!identity.transactionId || !sheet) {
    return { success: false, status: 'REJECTED', code: 'QUEUE_IDENTITY_REQUIRED', error: 'Identitas antrean atau sheet tidak valid.' };
  }
  if (!navigator.onLine || !getApiUrl()) {
    return { success: false, status: 'OFFLINE', code: 'READBACK_OFFLINE', error: 'Perangkat sedang offline; item tetap di antrean.' };
  }
  try {
    const params = {
      transactionId: identity.transactionId,
      nonce: identity.nonce,
      sheet,
    };
    let data;
    try {
      data = await getJson('getTransactionStatus', params);
      if (data?.code === 'UNKNOWN_ACTION' || data?.code === 'GET_ACTION_UNAVAILABLE') throw new Error('GET read-back action tidak tersedia');
    } catch (_) {
      // POST is read-only for this allowlisted status action.
      data = await postJson({ action: 'getTransactionStatus', ...params, requestId: 'VERIFY-' + item.clientItemId }, { retries: 1, timeoutMs: SINGLE_TIMEOUT_MS });
    }
    const readBackMatched = data?.readBack?.matched === true;
    const readBackStatus = String(data?.status || '').trim().toUpperCase();
    const applied = data?.success === true && ['APPLIED', 'MATCHED'].includes(readBackStatus) && readBackMatched;
    return applied
      ? { ...data, success: true, status: 'APPLIED', clientItemId: item.clientItemId, sheet }
      : {
          ...data, success: false, clientItemId: item.clientItemId, sheet,
          error: data?.error || (data?.status === 'APPLIED' && !readBackMatched
            ? 'Ledger menyatakan APPLIED, tetapi baris spreadsheet belum cocok saat read-back. Item tidak dihapus.'
            : 'Server belum mengonfirmasi transaksi melalui read-back. Item tetap di antrean.'),
        };
  } catch (err) {
    return { success: false, status: 'UNKNOWN', code: 'READBACK_FAILED', clientItemId: item.clientItemId, sheet, error: err?.message || 'Gagal membaca status transaksi.' };
  }
}

async function markPairedMutationSideApplied(item, readBack) {
  if (!item?.pairedMutationId) return null;
  if (readBack?.matched !== true) throw new Error('Read-back pasangan mutasi belum cocok dengan baris server.');
  const session = readStoredSession();
  if (!session?.access_token) throw new Error('Sesi Supabase tidak tersedia untuk memperbarui execution ledger.');
  const side = item.mutationSide || (item.type === 'barangKeluar' ? 'source' : item.type === 'barangMasuk' ? 'target' : '');
  if (!side) throw new Error('Jenis transaksi tidak cocok dengan sisi execution ledger.');
  return updateAgentMutationExecutionSide({
    accessToken: session.access_token,
    executionId: item.pairedMutationId,
    side,
    sideStatus: 'APPLIED',
    readback: { matched: true, transactionId: readBack.transactionId || null, sheet: readBack.sheet || null, verifiedAt: new Date().toISOString() },
  });
}

export async function resolvePendingItem(item) {
  const verification = await verifyPendingItem(item);
  if (!verification.success) return verification;

  const clientItemId = String(item?.clientItemId || '');
  try {
    await markPairedMutationSideApplied(item, verification.readBack || {});
  } catch (error) {
    return { ...verification, success: false, code: 'MUTATION_LEDGER_UPDATE_FAILED', error: error?.message || 'Execution ledger belum diperbarui; item tetap di antrean.' };
  }
  let historySaved = false;
  try {
    saveToHistory({
      type: item.type, entity: item.entity, kode: item.kode, nama: item.nama,
      qty: item.qty, keterangan: item.keterangan || '', tanggal: item.tanggal,
      source: 'queue-readback-confirmed', clientItemId,
      status: 'success', transactionId: verification.transactionId || `TX-${clientItemId}`,
      readBack: verification.readBack || null,
      items: [{ kode: item.kode, nama: item.nama, qty: item.qty, satuan: item.satuan || '' }],
    });
    historySaved = true;
    await removePendingByClientIds([clientItemId]);
  } catch (error) {
    return {
      ...verification, success: false, historySaved, code: 'QUEUE_FINALIZE_FAILED',
      error: error?.message || (historySaved
        ? 'Riwayat tersimpan, tetapi antrean belum dapat diperbarui. Jangan kirim ulang.'
        : 'Riwayat belum tersimpan; item tetap dipertahankan di antrean.'),
    };
  }

  pushNotification({
    type: 'ok', title: 'Read-back terverifikasi',
    body: `${item.nama || item.kode} dikonfirmasi oleh server dan dicatat di Riwayat.`,
  });
  return { ...verification, removed: true };
}

export async function removePendingByClientIds(ids) {
  const set = new Set((ids || []).map(String));
  let remaining = 0;
  await mutateQueueLocal((queue) => {
    const next = queue.map((entry) => ({ ...entry, items: (entry.items || []).filter((item) => !set.has(String(item.clientItemId))) })).filter((entry) => entry.items.length);
    remaining = next.reduce((n, entry) => n + entry.items.length, 0);
    return next;
  });
  return { success: true, remaining };
}
export async function clearPendingQueue() { await mutateQueueLocal(() => []); return { success: true }; }
export async function clearSyncedQueue() { await mutateQueueLocal(() => []); return { success: true }; }
export async function syncPendingQueue({ clientItemIds = null, classifyOnly = false, includePairedMutations = false, commitReadyOnly = false } = {}) {
  const url = getApiUrl();
  if (!url || !navigator.onLine) return { synced: 0, failed: 0, skipped: true };
  if (_syncLock) return { synced: 0, failed: 0, skipped: true, reason: 'sync-in-progress' };
  _syncLock = true;
  try {
    // PENDING_VERIFY is never sent blindly. Reconcile first; retry only when
    // exact server read-back confirms NOT_WRITTEN for the same transaction identity.
    const requestedIds = clientItemIds ? new Set(clientItemIds.map(String)) : null;
    const verificationCandidates = getPendingQueue().flatMap((entry) => (entry.items || [])
      .filter((item) => !(entry.pairedMutationId || item.pairedMutationId))
      .filter((item) => String(entry.status || '').toUpperCase() === 'PENDING_VERIFY'
        || String(item.queueStatus || '').toUpperCase() === 'PENDING_VERIFY')
      .filter((item) => {
        const id = String(item.clientItemId || '');
        return id && (!requestedIds || requestedIds.has(id));
      })
      .map((item) => ({ ...item, type: entry.type, entity: entry.entity, tanggal: entry.tanggal, pairedMutationId: entry.pairedMutationId || item.pairedMutationId || null })));
    let readBackVerified = 0;
    let readBackHoldCount = 0;
    let readBackHoldMutasiCount = 0;
    let readBackHoldIndependenCount = 0;
    let verificationPending = 0;
    for (let offset = 0; !classifyOnly && !commitReadyOnly && offset < verificationCandidates.length; offset += 4) {
      const batch = verificationCandidates.slice(offset, offset + 4);
      // Retry each uncertain item through the same strict read-back gate used by
      // the per-item Retry action. APPLIED is resolved; NOT_WRITTEN is resent
      // with the same TX/nonce; UNKNOWN remains held without a write.
      const outcomes = classifyOnly ? [] : await Promise.all(batch.map((item) => retryUnwrittenPendingItem(item)));
      outcomes.forEach((outcome) => {
        if (outcome?.success === true && outcome?.removed === true) {
          if (outcome.isHold === true) {
            readBackHoldCount += 1;
            if (outcome.holdLane === 'holdMutasi') readBackHoldMutasiCount += 1;
            else if (outcome.holdLane === 'holdIndependen') readBackHoldIndependenCount += 1;
          } else readBackVerified += 1;
        } else verificationPending += 1;
      });
    }
    const rawQueue = getPendingQueue();
    const nowMs = Date.now();
    const queue = await mutateQueueLocal((currentQueue) => currentQueue.map((entry) => {
      if ((entry.items || []).some((item) => _activeSendIds.has(String(item.clientItemId)))) return entry;
      if (entry.status !== 'PROCESSING') return entry;
      const started = Date.parse(entry.processingStartedAt || entry.updatedAt || entry.createdAt || '');
      return Number.isFinite(started) && nowMs - started < 120000
        ? entry
        : { ...entry, status: 'PENDING_VERIFY', recoveredAt: new Date(nowMs).toISOString() };
    }));
    const processQueue = queue.filter((entry) => entry.status !== 'PROCESSING');
    const targetIds = clientItemIds ? new Set(clientItemIds.map(String)) : null;
    if (targetIds) {
      const selectedPairIds = new Set();
      for (const entry of queue) {
        const pairId = String(entry.pairedMutationId || '');
        if (!pairId) continue;
        if ((entry.items || []).some((item) => targetIds.has(String(item.clientItemId || '')))) selectedPairIds.add(pairId);
      }
      if (selectedPairIds.size) {
        for (const entry of queue) {
          if (!selectedPairIds.has(String(entry.pairedMutationId || ''))) continue;
          for (const item of entry.items || []) {
            const id = String(item.clientItemId || '');
            if (id) targetIds.add(id);
          }
        }
      }
    }
    // Ambiguous writes require read-back first. Never include PENDING_VERIFY in a bulk resend.
    const eligibleItems = processQueue.flatMap((entry) => (entry.items || [])
      .filter((item) => {
        const paired = !!(entry.pairedMutationId || item.pairedMutationId);
        if (paired) return includePairedMutations && !classifyOnly;
        const itemStatus = String(item.queueStatus || '').toUpperCase();
        const entryStatus = String(entry.status || '').toUpperCase();
        // A blocked state on either level must not be masked by the other.
        // NEEDS_ATTENTION is released only by an explicit operator recovery action.
        if (itemStatus === 'PENDING_VERIFY' || entryStatus === 'PENDING_VERIFY') return false;
        if (itemStatus === 'NEEDS_ATTENTION' || entryStatus === 'NEEDS_ATTENTION') return false;
        const status = itemStatus || entryStatus;
        if (commitReadyOnly && status !== 'READY_TO_SEND') return false;
        return true;
      })
      .map((item) => String(item.clientItemId || ''))
      .filter((id) => id && (!targetIds || targetIds.has(id))));
    const eligibleIds = new Set(eligibleItems);
    const groups = new Map();
    const conflictingIds = new Set();
    const identitySignatures = new Map();

    // Combine outbox entries that target the same transaction sheet/entity/date.
    // A clientItemId reused with a different operation, entity, date, or payload is held.
    for (const entry of processQueue) {
      const regularItems = (entry.items || []).filter((item) => !(entry.pairedMutationId || item.pairedMutationId));
      if (!regularItems.length) continue;
      const type = entry.type || 'masuk';
      const entity = String(entry.entity || '').toUpperCase();
      const tanggal = normalizeTanggal(entry.tanggal);
      const key = [type, entity, tanggal].join('|');
      if (!groups.has(key)) groups.set(key, { type, entity, tanggal, itemsById: new Map() });
      const group = groups.get(key);
      for (const item of regularItems) {
        const id = String(item.clientItemId || '');
        if (!id || !eligibleIds.has(id)) continue;
        const signature = JSON.stringify([type, entity, tanggal, item.kode, item.qty, item.keterangan]);
        const globalPrior = identitySignatures.get(id);
        if (globalPrior && globalPrior !== signature) conflictingIds.add(id);
        else identitySignatures.set(id, signature);
        const prior = group.itemsById.get(id);
        if (!prior) group.itemsById.set(id, item);
        else if (JSON.stringify([prior.kode, prior.qty, prior.keterangan]) !== JSON.stringify([item.kode, item.qty, item.keterangan])) {
          conflictingIds.add(id);
        }
      }
    }

    const confirmedIds = new Set();
    const confirmedHoldIds = new Set();
    const confirmedHoldMutasiIds = new Set();
    const confirmedHoldIndependentIds = new Set();
    const confirmedHistory = new Map();
    const failureDetails = new Map();
    const ledgerPendingIds = new Set();
    const preflightPendingIds = new Set();
    let requests = 0;
    let readyToSend = 0;
    for (const group of groups.values()) {
      const items = Array.from(group.itemsById.values()).filter((item) => !conflictingIds.has(String(item.clientItemId)));
      if (!items.length) continue;

      // Reconcile local APPLIED markers before stock preflight: a transaction
      // already written must never be reclassified as HOLD from its reduced stock.
      const itemsForRouting = [];
      const appliedBeforeGroup = getAppliedMap();
      for (const item of items) {
        const id = String(item.clientItemId || '');
        if (!appliedBeforeGroup[id]) {
          itemsForRouting.push(item);
          continue;
        }
        const check = await verifyPendingItem({
          clientItemId: id, type: group.type, entity: group.entity, tanggal: group.tanggal,
          kode: item.kode, qty: item.qty, keterangan: item.keterangan,
        });
        if (check.success === true && check.readBack?.matched === true) {
          const pairedEntry = queue.find((entry) => (entry.items || []).some((queued) => String(queued.clientItemId) === id && (entry.pairedMutationId || queued.pairedMutationId)));
          if (pairedEntry) {
            try {
              await markPairedMutationSideApplied({ ...item, type: pairedEntry.type, pairedMutationId: pairedEntry.pairedMutationId || item.pairedMutationId }, check.readBack || {});
            } catch (error) {
              ledgerPendingIds.add(id);
              failureDetails.set(id, error?.message || 'Execution ledger belum diperbarui; item ditahan untuk rekonsiliasi.');
              continue;
            }
          }
          confirmedIds.add(id);
          confirmedHistory.set(id, {
            item, type: group.type, entity: group.entity, tanggal: group.tanggal,
            readBack: check.readBack || null, isHold: false,
          });
        } else {
          // An APPLIED marker with an inconclusive read-back is ambiguous.
          // Keep it in PENDING_VERIFY; never reclassify it or risk a duplicate HOLD/write.
          preflightPendingIds.add(id);
          failureDetails.set(id, check.error || 'Status transaksi belum pasti. Verifikasi ulang diperlukan sebelum preflight atau penulisan.');
        }
      }
      if (!itemsForRouting.length) continue;

      let routingItems = itemsForRouting;
      if (String(group.type || '').toLowerCase().includes('keluar')) {
        const ordinaryOutgoingItems = itemsForRouting;
        let classified = { cleanItems: [], holdItems: [], blockedItems: [] };
        if (ordinaryOutgoingItems.length) {
          try {
            classified = await preflightAndStageHolds({
              items: ordinaryOutgoingItems,
              entity: group.entity,
              tanggal: group.tanggal,
              requestAction: (action, payload) => postJson({
                action,
                ...payload,
                requestId: action === 'stageHoldFromPreflight'
                  ? 'HOLD-STAGE-' + String(payload.clientItemId || '')
                  : newIds().requestId,
              }, { retries: 1, timeoutMs: SINGLE_TIMEOUT_MS }),
              onHoldStagePending: async (original, marker) => {
                await updatePendingItemStates([original.clientItemId], marker ? 'HOLD_STAGING' : 'PENDING_REVIEW', marker
                  ? { ...marker, holdStagePending: true }
                  : { holdStagePending: false, holdLane: null, partnerCode: null, partnerEntity: null });
              },
            });
          } catch (error) {
            for (const item of ordinaryOutgoingItems) {
              const id = String(item.clientItemId || '');
              preflightPendingIds.add(id);
              failureDetails.set(id, (error?.message || 'Preflight stok live gagal.') + ' Item tetap berada di antrean.');
            }
          }
        }

        for (const held of classified.holdItems) {
          const id = String(held.clientItemId || '');
          if (!id) continue;
          confirmedIds.add(id);
          confirmedHoldIds.add(id);
          if (held.holdLane === 'holdMutasi') confirmedHoldMutasiIds.add(id);
          else if (held.holdLane === 'holdIndependen') confirmedHoldIndependentIds.add(id);
          confirmedHistory.set(id, {
            item: held,
            type: group.type,
            entity: group.entity,
            tanggal: group.tanggal,
            readBack: held.holdReadBack || null,
            isHold: true,
            syncState: held.holdLane === 'holdMutasi' ? 'HOLD_MUTASI' : 'HOLD_INDEPENDEN',
            mutationRecommendation: null,
          });
        }
        for (const blocked of classified.blockedItems) {
          const id = String(blocked.clientItemId || '');
          if (!id) continue;
          preflightPendingIds.add(id);
          failureDetails.set(id, blocked.lastError || blocked.code || 'Preflight belum dapat menyelesaikan item.');
        }
        routingItems = classified.cleanItems;
      }

      if (!routingItems.length) continue;
      if (classifyOnly) {
        readyToSend += routingItems.filter((item) => !getAppliedMap()[String(item.clientItemId || '')]).length;
        continue;
      }
      const appliedForWrite = getAppliedMap();
      const needsWrite = routingItems.filter((item) => !appliedForWrite[item.clientItemId]);
      const res = await submitItems(group.type, group.entity, routingItems, group.tanggal, { fromQueue: true });
      requests += Math.ceil(needsWrite.length / BATCH_CHUNK_SIZE);
      for (const result of res.results || []) {
        if (result.clientItemId && (result.success === true || result.skipped === true)) {
          const item = items.find((candidate) => String(candidate.clientItemId) === String(result.clientItemId));
          const pairedEntry = queue.find((entry) => (entry.items || []).some((queued) => String(queued.clientItemId) === String(result.clientItemId) && (entry.pairedMutationId || queued.pairedMutationId)));
          if (pairedEntry) {
            try {
              await markPairedMutationSideApplied({
                ...(item || {}),
                type: pairedEntry.type,
                pairedMutationId: pairedEntry.pairedMutationId || item?.pairedMutationId,
              }, result.readBack || {});
            } catch (error) {
              ledgerPendingIds.add(String(result.clientItemId));
              failureDetails.set(String(result.clientItemId), error?.message || 'Execution ledger belum diperbarui; item ditahan untuk rekonsiliasi.');
              continue;
            }
          }
          confirmedIds.add(result.clientItemId);
          if (result.isHold) {
            confirmedHoldIds.add(String(result.clientItemId));
            const holdState = String(result.syncState || '').toUpperCase();
            if (holdState.includes('MUTASI') || holdState.includes('MUTATION')) confirmedHoldMutasiIds.add(String(result.clientItemId));
            else confirmedHoldIndependentIds.add(String(result.clientItemId));
          }
          if (item) confirmedHistory.set(String(result.clientItemId), {
            item,
            type: group.type,
            entity: group.entity,
            tanggal: group.tanggal,
            readBack: result.readBack || null,
            isHold: !!result.isHold,
            syncState: result.syncState || null,
            mutationRecommendation: result.mutationRecommendation || null,
          });
        } else if (result.clientItemId) {
          const resultCode = String(result.code || '').toUpperCase();
          if (result.backendRejected === true || DETERMINISTIC_BATCH_REJECTS.has(resultCode)) preflightPendingIds.add(String(result.clientItemId));
          failureDetails.set(String(result.clientItemId), result.error || result.code || 'Belum terkonfirmasi oleh server.');
        }
      }
    }
    const pairedGroups = new Map();
    if (!classifyOnly && includePairedMutations) {
    for (const entry of processQueue) {
      for (const item of entry.items || []) {
        const pairId = String(entry.pairedMutationId || item.pairedMutationId || '').trim();
        const id = String(item.clientItemId || '');
        if (!pairId || !id || !eligibleIds.has(id)) continue;
        if (!pairedGroups.has(pairId)) pairedGroups.set(pairId, new Map());
        pairedGroups.get(pairId).set(id, {
          ...item, type: entry.type, entity: entry.entity, tanggal: entry.tanggal,
          pairedMutationId: pairId,
        });
      }
    }

    for (const [pairId, byId] of pairedGroups.entries()) {
      const pairItems = Array.from(byId.values());
      const source = pairItems.find((item) => ['keluar', 'barangkeluar'].includes(String(item.type || '').toLowerCase()));
      const target = pairItems.find((item) => ['masuk', 'barangmasuk'].includes(String(item.type || '').toLowerCase()));
      const sourceId = String(source?.clientItemId || '');
      const targetId = String(target?.clientItemId || '');
      const validPair = pairItems.length === 2 && source && target
        && sourceId && targetId && sourceId !== targetId
        && ['CV', 'PT'].includes(String(source.entity || '').toUpperCase())
        && ['CV', 'PT'].includes(String(target.entity || '').toUpperCase())
        && String(source.entity || '').toUpperCase() !== String(target.entity || '').toUpperCase()
        && Number.isFinite(Number(source.qty)) && Number(source.qty) > 0
        && Number(source.qty) === Number(target.qty)
        && !!normalizeTanggal(source.tanggal)
        && normalizeTanggal(source.tanggal) === normalizeTanggal(target.tanggal)
        && String(source.satuan || '').trim().toLowerCase() === String(target.satuan || '').trim().toLowerCase()
        && String(source.kode || '').trim() && String(target.kode || '').trim();
      if (!validPair) {
        for (const id of pairItems.map((item) => String(item.clientItemId || '')).filter(Boolean)) {
          preflightPendingIds.add(id);
          failureDetails.set(id, 'Pasangan mutasi tidak lengkap atau identitas dua sisi tidak cocok. Tidak ada write yang dikirim.');
        }
        continue;
      }

      const sourceIdentity = queueItemIdentity(source);
      const targetIdentity = queueItemIdentity(target);
      const [sourceBefore, targetBefore] = await Promise.all([
        verifyPendingItem(source),
        verifyPendingItem(target),
      ]);
      const isApplied = (check) => check?.success === true && check?.readBack?.matched === true;
      const isConfirmedNotWritten = (check, identity) => (
        String(check?.status || '').toUpperCase() === 'NOT_WRITTEN'
        && check?.confirmedNotWritten === true
        && check?.readBack?.matched === false
        && String(check?.transactionId || '') === identity.transactionId
        && String(check?.nonce || '') === identity.nonce
      );
      const sourceBeforeApplied = isApplied(sourceBefore);
      const targetBeforeApplied = isApplied(targetBefore);
      const sourceBeforeNotWritten = isConfirmedNotWritten(sourceBefore, sourceIdentity);
      const targetBeforeNotWritten = isConfirmedNotWritten(targetBefore, targetIdentity);

      if (!(sourceBeforeApplied || sourceBeforeNotWritten) || !(targetBeforeApplied || targetBeforeNotWritten)) {
        const message = sourceBefore.error || targetBefore.error || 'Read-back pasangan belum memastikan status kedua sisi.';
        failureDetails.set(sourceId, message);
        failureDetails.set(targetId, message);
        continue;
      }

      let execution = null;
      if (!(sourceBeforeApplied && targetBeforeApplied)) {
        execution = await executePairedMutation({
          pairId,
          source: {
            kode: source.kode, qty: Number(source.qty), tanggal: source.tanggal,
            keterangan: source.keterangan || '',
            transactionId: sourceIdentity.transactionId, nonce: sourceIdentity.nonce,
            requestId: sourceIdentity.transactionId,
          },
          target: {
            kode: target.kode, qty: Number(target.qty), tanggal: target.tanggal,
            keterangan: target.keterangan || '',
            transactionId: targetIdentity.transactionId, nonce: targetIdentity.nonce,
            requestId: targetIdentity.transactionId,
          },
        });
        requests += 1;
      }

      const [sourceAfter, targetAfter] = sourceBeforeApplied && targetBeforeApplied
        ? [sourceBefore, targetBefore]
        : await Promise.all([verifyPendingItem(source), verifyPendingItem(target)]);
      const sourceApplied = isApplied(sourceAfter);
      const targetApplied = isApplied(targetAfter);
      let ledgerError = null;
      for (const [leg, check] of [[source, sourceAfter], [target, targetAfter]]) {
        if (!isApplied(check)) continue;
        try {
          await markPairedMutationSideApplied(leg, check.readBack || {});
        } catch (error) {
          ledgerError = error?.message || 'Execution ledger pasangan belum dapat diperbarui.';
          break;
        }
      }
      if (ledgerError) {
        ledgerPendingIds.add(sourceId);
        ledgerPendingIds.add(targetId);
        failureDetails.set(sourceId, ledgerError);
        failureDetails.set(targetId, ledgerError);
        continue;
      }

      if (sourceApplied && targetApplied) {
        for (const [leg, check] of [[source, sourceAfter], [target, targetAfter]]) {
          const id = String(leg.clientItemId);
          confirmedIds.add(id);
          confirmedHistory.set(id, {
            item: leg, type: leg.type, entity: leg.entity, tanggal: leg.tanggal,
            readBack: check.readBack || null, isHold: false,
            syncState: 'MUTATION_COMPLETED',
          });
        }
      } else {
        const message = execution?.error
          || (execution?.status === 'REJECTED' ? 'Backend menolak pasangan mutasi; periksa identitas, qty, dan pemetaan H:I.' : 'Dua sisi mutasi belum sama-sama terkonfirmasi melalui read-back.');
        failureDetails.set(sourceId, message);
        failureDetails.set(targetId, message);
        if (execution?.status === 'REJECTED' && execution?.writeOccurred === false) {
          preflightPendingIds.add(sourceId);
          preflightPendingIds.add(targetId);
        }
      }
    }

    }
    for (const id of conflictingIds) {
      preflightPendingIds.add(String(id));
      failureDetails.set(String(id), 'ID transaksi digunakan untuk payload yang berbeda. Perlu pemeriksaan manual.');
    }

    let synced = 0, failed = 0;
    const appliedAfterSync = getAppliedMap();
    // Persist confirmed history first. Suppress per-item events so the UI refreshes once per batch.
    const historyWrittenIds = [];
    for (const entry of queue) {
      for (const item of entry.items || []) {
        const id = String(item.clientItemId || '');
        if (!id || !eligibleIds.has(id) || ledgerPendingIds.has(id) || (!confirmedIds.has(id) && !appliedAfterSync[id])) continue;
        const metadata = confirmedHistory.get(id) || { item, type: entry.type, entity: entry.entity, tanggal: entry.tanggal };
        saveToHistory({
          type: metadata.type, entity: metadata.entity, tanggal: metadata.tanggal,
          kode: metadata.item.kode, nama: metadata.item.nama, qty: metadata.isHold ? 0 : metadata.item.qty,
          originalQty: metadata.item.qty,
          keterangan: metadata.item.keterangan || '', source: 'queue-sync-confirmed',
          clientItemId: id, transactionId: metadata.isHold ? (metadata.item.holdId || 'HOLD-' + id) : 'TX-' + id, status: metadata.isHold ? 'hold' : 'success',
          syncState: metadata.syncState || null,
          mutationRecommendation: metadata.mutationRecommendation || null,
          readBack: metadata.readBack || null,
          items: [{ kode: metadata.item.kode, nama: metadata.item.nama, qty: metadata.isHold ? 0 : metadata.item.qty, satuan: metadata.item.satuan || '' }],
        }, { silent: true });
        historyWrittenIds.push(id);
      }
    }
    if (historyWrittenIds.length) {
      try { window.dispatchEvent(new CustomEvent('gudangai-history-changed', { detail: { transactionIds: historyWrittenIds } })); } catch (_) {}
    }
    // Finalize against the latest queue snapshot under the serialized mutation lock.
    await mutateQueueLocal((currentQueue) => {
      const next = [];
      for (const entry of currentQueue) {
        const remainingItems = [];
        for (const item of entry.items || []) {
          const id = String(item.clientItemId || '');
          const owned = eligibleIds.has(id);
          if (owned && classifyOnly && !preflightPendingIds.has(id) && !confirmedIds.has(id) && !appliedAfterSync[id]) {
            remainingItems.push({ ...item, queueStatus: 'READY_TO_SEND', lastError: '' });
            continue;
          }
          if (owned && ledgerPendingIds.has(id)) {
            failed += 1;
            const error = failureDetails.get(id) || 'Execution ledger belum diperbarui; item tetap ditahan.';
            remainingItems.push({ ...item, queueStatus: 'PENDING_VERIFY', lastError: String(error) });
            continue;
          }
          if (owned && (confirmedIds.has(id) || !!appliedAfterSync[id])) { synced += 1; continue; }
          if (owned) {
            failed += 1;
            const error = failureDetails.get(id) || 'Write belum terkonfirmasi. Item dipertahankan untuk verifikasi.';
            remainingItems.push({
              ...item,
              queueStatus: preflightPendingIds.has(id) ? 'NEEDS_ATTENTION' : 'PENDING_VERIFY',
              preflightBlocked: preflightPendingIds.has(id) ? true : !!item.preflightBlocked,
              lastError: String(error),
            });
          } else remainingItems.push(item);
        }
        if (remainingItems.length) {
          const hasOwnedFailure = remainingItems.some((item) => eligibleIds.has(String(item.clientItemId)));
          const hasPreflightFailure = remainingItems.some((item) => eligibleIds.has(String(item.clientItemId)) && preflightPendingIds.has(String(item.clientItemId)));
          const failureStatus = hasPreflightFailure ? 'NEEDS_ATTENTION' : 'PENDING_VERIFY';
          const hasReadyToSend = remainingItems.some((item) => eligibleIds.has(String(item.clientItemId)) && String(item.queueStatus || '').toUpperCase() === 'READY_TO_SEND');
          const nextStatus = classifyOnly
            ? (hasReadyToSend ? 'READY_TO_SEND' : hasPreflightFailure ? 'NEEDS_ATTENTION' : entry.status)
            : hasOwnedFailure && entry.status !== 'PROCESSING'
              ? failureStatus
              : entry.status === 'HOLD_STAGING' ? 'PENDING_REVIEW' : entry.status;
          next.push({
            ...entry,
            status: nextStatus,
            updatedAt: nextStatus !== entry.status ? new Date().toISOString() : entry.updatedAt,
            items: remainingItems,
          });
        }
      }
      return next;
    });
    const confirmedHomeRows = queue.flatMap((entry) => (entry.items || [])
      .filter((item) => eligibleIds.has(String(item.clientItemId)) && !confirmedHoldIds.has(String(item.clientItemId)) && (confirmedIds.has(String(item.clientItemId)) || !!appliedAfterSync[String(item.clientItemId)]))
      .map((item) => ({ ...item, entity: entry.entity, type: entry.type })));
    publishHomeSuccessReceipt(confirmedHomeRows);
    if (synced > 0 || failed > 0) {
      pushNotification({
        type: failed > 0 ? 'warning' : 'success',
        title: 'Hasil sinkronisasi',
        body: `${synced} item terkonfirmasi dan dicatat di Riwayat · ${failed} item masih perlu verifikasi.`,
      });
    }
    const holdTotal = confirmedHoldIds.size + readBackHoldCount;
    const doneTotal = Math.max(0, synced - confirmedHoldIds.size) + readBackVerified;
    return {
      synced: synced + readBackVerified + readBackHoldCount,
      doneCount: doneTotal,
      holdCount: holdTotal,
      holdMutasiCount: confirmedHoldMutasiIds.size + readBackHoldMutasiCount,
      holdIndependenCount: confirmedHoldIndependentIds.size + readBackHoldIndependenCount,
      failed: failed + verificationPending,
      readBackVerified,
      verificationPending,
      groups: groups.size + pairedGroups.size,
      requests,
      readyToSend,
      classifiedOnly: !!classifyOnly,
      conflicts: conflictingIds.size,
    };
  } finally {
    _syncLock = false;
  }
}
const HISTORY_KEY = 'gudangai_history';
const HOME_SUCCESS_RECEIPT_KEY = 'gudangai_home_success_receipt_v1';
export function getTransactionHistory() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { return []; } }
export function getLocalHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (_) { return []; }
}
export function saveToHistory(entry, { silent = false } = {}) {
  const list = getTransactionHistory();
  const source = entry || {};
  const clientItemId = String(source.clientItemId || '').trim();
  const transactionId = String(source.transactionId || (clientItemId ? 'TX-' + clientItemId : '')).trim();
  const savedAt = source.savedAt || source.at || new Date().toISOString();
  const rawItems = Array.isArray(source.items) && source.items.length
    ? source.items
    : (source.kode || source.kodeBarang || source.nama
      ? [{ kode: source.kode || source.kodeBarang || '', nama: source.nama || '', qty: Number(source.qty) || 0, satuan: source.satuan || '' }]
      : []);
  const normalizedItems = rawItems.map((item) => ({
    ...item,
    kode: String(item?.kode || item?.kodeBarang || '').trim(),
    nama: String(item?.nama || item?.name || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(),
    qty: Number(item?.qty ?? item?.quantity) || 0,
    satuan: String(item?.satuan || item?.unit || '').trim(),
  }));
  const historyEntry = {
    ...source,
    id: clientItemId || transactionId ? 'H-' + (clientItemId || transactionId) : 'H-' + Date.now(),
    transactionId,
    clientItemId,
    savedAt,
    at: savedAt,
    timestamp: savedAt,
    items: normalizedItems,
    status: /^(sukses|success|applied|terkirim|ok)$/i.test(String(source.status || 'success')) ? 'success' : (/^hold$/i.test(String(source.status || '')) ? 'hold' : (source.status || 'success')),
    syncStatus: /^hold$/i.test(String(source.status || '')) ? 'hold' : 'success',
  };
  const dedupeKey = clientItemId || transactionId;
  const next = dedupeKey
    ? [historyEntry, ...list.filter((item) => String(item.clientItemId || item.transactionId || '') !== dedupeKey)]
    : [historyEntry, ...list];
  try {
    const serialized = JSON.stringify(next.slice(0, 200));
    localStorage.setItem(HISTORY_KEY, serialized);
    const verified = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    const persisted = verified.find((item) => String(item.id || '') === String(historyEntry.id));
    if (!persisted || JSON.stringify(persisted) !== JSON.stringify(historyEntry)) throw new Error('Verifikasi penyimpanan Riwayat gagal.');
  } catch (error) {
    throw new Error('Riwayat belum tersimpan; item tetap harus dipertahankan di antrean. ' + (error?.message || 'Storage error'));
  }
  if (!silent) { try { window.dispatchEvent(new CustomEvent('gudangai-history-changed', { detail: { transactionId, clientItemId } })); } catch (_) {} }
  return historyEntry;
}
export async function fetchRemoteTransactionHistory(days = 7) {
  const safeDays = Math.max(1, Math.min(31, Number(days) || 7));
  const collected = [];
  const byIdentity = new Map();
  let beforeRow = null;
  let pageCount = 0;
  let hasMore = true;
  while (hasMore) {
    pageCount += 1;
    if (pageCount > 200) throw new Error('Riwayat transaksi melewati batas 200 halaman; pembacaan dihentikan agar tidak macet.');
    const params = { days: String(safeDays), limit: '500', ...(beforeRow != null ? { beforeRow: String(beforeRow) } : {}) };
    let data;
    try { data = await getJson('getTransactionHistory', params); }
    catch (_) { data = await postJson({ action: 'getTransactionHistory', ...params, days: safeDays, limit: 500, ...(beforeRow != null ? { beforeRow } : {}), requestId: newIds().requestId }); }
    if (!data || data.success !== true) throw new Error(data?.error || 'Gagal mengambil riwayat transaksi dari backend.');
    const rows = Array.isArray(data.data) ? data.data : Array.isArray(data.items) ? data.items : Array.isArray(data.transactions) ? data.transactions : Array.isArray(data.rows) ? data.rows : [];
    if (!Array.isArray(rows)) throw new Error('Format riwayat transaksi gabungan tidak valid.');
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index] || {};
      const typeValues = [row.type, row.jenis, row.jenisTransaksi, row.transactionType, row.tipe, row.sheet, row.sheetName, row.action].map((value) => String(value || '').toLowerCase());
      const rawType = typeValues.find((value) => /masuk|keluar|rusak|inbound|outbound|damage/.test(value)) || '';
      const sheet = /masuk|inbound/.test(rawType) ? 'Barang masuk' : /rusak|damage/.test(rawType) ? 'Barang Rusak' : /keluar|outbound/.test(rawType) ? 'Barang keluar' : '';
      if (!sheet) continue;
      const normalized = normalisasiRiwayatServer([row], sheet)[0];
      if (!normalized) continue;
      const identity = String(row.transactionId || row.transaction_id || row.requestId || row.request_id || normalized.id || '').trim();
      const priorIndex = identity ? byIdentity.get(identity) : undefined;
      if (priorIndex !== undefined) {
        const prior = collected[priorIndex];
        const mergedItems = [...(prior.items || [])];
        const itemKeys = new Set(mergedItems.map((item) => [item.kode, item.nama, item.qty, item.satuan].join('|')));
        for (const item of normalized.items || []) {
          if (!item.kode && !item.nama) continue;
          const key = [item.kode, item.nama, item.qty, item.satuan].join('|');
          if (!itemKeys.has(key)) { itemKeys.add(key); mergedItems.push(item); }
        }
        collected[priorIndex] = { ...prior, ...normalized, items: mergedItems, jumlahItem: mergedItems.length, totalQty: mergedItems.reduce((sum, item) => sum + (Number(item.qty) || 0), 0), transactionId: prior.transactionId || normalized.transactionId };
        continue;
      }
      if (!(normalized.items || []).some((item) => item.kode || item.nama)) continue;
      if (identity) byIdentity.set(identity, collected.length);
      collected.push(normalized);
    }
    hasMore = data.hasMore === true;
    if (hasMore) {
      const nextBeforeRow = Number(data.nextBeforeRow);
      const previous = beforeRow == null ? Number.POSITIVE_INFINITY : Number(beforeRow);
      if (!Number.isFinite(nextBeforeRow) || nextBeforeRow <= 0 || nextBeforeRow >= previous) throw new Error('Cursor beforeRow riwayat tidak valid; data parsial tidak ditampilkan sebagai lengkap.');
      beforeRow = nextBeforeRow;
    } else if (rows.length >= 500 && data.hasMore !== false) {
      throw new Error('Server mengembalikan 500 baris tanpa cursor paginasi; riwayat berpotensi terpotong.');
    }
  }
  return collected;
}
function emitNotificationChange(detail = {}) {
  try {
    window.dispatchEvent(new CustomEvent('gudangai-notification', {
      detail: { ...detail, unreadCount: unreadNotificationCount(), notifications: getNotifications() },
    }));
  } catch (_) {}
}
export function pushNotification(n) {
  const list = getNotifications();
  const item = {
    ...n,
    id: 'N-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
    read: false,
    at: Date.now(),
  };
  list.unshift(item);
  const saved = list.slice(0, 50);
  try { localStorage.setItem(NOTIF_KEY, JSON.stringify(saved)); } catch (_) {}
  emitNotificationChange({ action: 'created', notificationId: item.id });
  return item;
}
export function getNotifications() {
  try {
    const value = JSON.parse(localStorage.getItem(NOTIF_KEY) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}
export function markNotificationRead(notificationId) {
  if (!notificationId) return false;
  const list = getNotifications();
  let changed = false;
  const next = list.map((n) => {
    if (n.id === notificationId && !n.read) { changed = true; return { ...n, read: true, readAt: Date.now() }; }
    return n;
  });
  if (changed) {
    try { localStorage.setItem(NOTIF_KEY, JSON.stringify(next)); } catch (_) {}
    emitNotificationChange({ action: 'read', notificationId });
  }
  return changed;
}
export function markNotificationsRead() {
  const list = getNotifications();
  const changedCount = list.filter((n) => !n.read).length;
  if (!changedCount) return 0;
  const next = list.map((n) => n.read ? n : { ...n, read: true, readAt: Date.now() });
  try { localStorage.setItem(NOTIF_KEY, JSON.stringify(next)); } catch (_) {}
  emitNotificationChange({ action: 'read-all', changedCount });
  return changedCount;
}
export function unreadNotificationCount() { return getNotifications().filter((n) => !n.read).length; }
/**
 * Eksekusi mutasi berpasangan CV <-> PT secara atomik melalui Code.gs 6.8.5.
 * - Tidak pernah mengirim field internal (_allowNegativeStock, _skipScriptLock, _deferPostWriteSync).
 * - Menyimpan pairId sama saat retry NEEDS_RECONCILIATION agar server menjalankan forward recovery.
 */
export async function executePairedMutation({ pairId, source, target } = {}) {
  const cleanPairId = String(pairId || '').trim() || ('PAIR-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now()));
  const srcQty = Number(source?.qty);
  const tgtQty = Number(target?.qty);
  if (!Number.isFinite(srcQty) || srcQty <= 0 || !Number.isFinite(tgtQty) || tgtQty <= 0) {
    return { success: false, status: 'REJECTED', code: 'INVALID_MUTATION_QTY', pairId: cleanPairId, error: 'Qty mutasi wajib lebih dari 0.' };
  }
  if (srcQty !== tgtQty) {
    return { success: false, status: 'REJECTED', code: 'MUTATION_QTY_MISMATCH', pairId: cleanPairId, error: 'Qty keluar dan masuk wajib sama.' };
  }
  const srcKode = normalizeItemCode(source?.kodeBarang || source?.kode).toUpperCase();
  const tgtKode = normalizeItemCode(target?.kodeBarang || target?.kode).toUpperCase();
  if (!srcKode || !tgtKode) {
    return { success: false, status: 'REJECTED', code: 'CODE_REQUIRED', pairId: cleanPairId, error: 'Kode barang asal dan tujuan wajib diisi.' };
  }
  const payload = {
    action: 'executePairedMutation',
    pairId: cleanPairId,
    source: {
      kodeBarang: srcKode,
      qty: srcQty,
      tanggal: normalizeTanggal(source?.tanggal),
      keterangan: normalizeTransactionText(source?.keterangan).slice(0, 160),
      ...(source?.transactionId ? { transactionId: String(source.transactionId) } : {}),
      ...(source?.nonce ? { nonce: String(source.nonce) } : {}),
      ...(source?.requestId ? { requestId: String(source.requestId) } : {}),
    },
    target: {
      kodeBarang: tgtKode,
      qty: tgtQty,
      tanggal: normalizeTanggal(target?.tanggal || source?.tanggal),
      keterangan: normalizeTransactionText(target?.keterangan).slice(0, 160),
      ...(target?.transactionId ? { transactionId: String(target.transactionId) } : {}),
      ...(target?.nonce ? { nonce: String(target.nonce) } : {}),
      ...(target?.requestId ? { requestId: String(target.requestId) } : {}),
    },
  };
  try {
    const res = await postJson(payload, { retries: 1, timeoutMs: SINGLE_TIMEOUT_MS });
    return { ...res, pairId: res?.pairId || cleanPairId };
  } catch (err) {
    return {
      success: false,
      status: 'UNKNOWN',
      code: 'PAIRED_MUTATION_TRANSPORT_ERROR',
      pairId: cleanPairId,
      needsReconciliation: true,
      error: err?.message || 'Koneksi terputus saat mutasi. Gunakan tombol Retry dengan pairId yang sama.',
    };
  }
}

/**
 * Retry aman untuk item PENDING_VERIFY/UNKNOWN setelah read-back memastikan baris BELUM tertulis.
 * Mempertahankan transactionId/nonce yang sama agar Code.gs 6.8.5 melakukan auto-recovery.
 */
export async function retryUnwrittenPendingItem(item) {
  if (!item?.clientItemId) {
    return { success: false, status: 'REJECTED', code: 'QUEUE_IDENTITY_REQUIRED', error: 'clientItemId tidak ditemukan.' };
  }
  let currentItem = { ...item };
  if (currentItem.pairedMutationId) {
    const pairId = String(currentItem.pairedMutationId);
    const pairById = new Map();
    for (const entry of getPendingQueue()) {
      for (const queued of entry.items || []) {
        if (String(entry.pairedMutationId || queued.pairedMutationId || '') !== pairId) continue;
        const id = String(queued.clientItemId || '');
        if (!id) continue;
        pairById.set(id, {
          ...queued, type: entry.type, entity: entry.entity, tanggal: entry.tanggal,
          pairedMutationId: pairId,
        });
      }
    }
    const pairItems = Array.from(pairById.values());
    if (pairItems.length !== 2) {
      return {
        success: false, status: 'NEEDS_RECONCILIATION', code: 'PAIRED_MUTATION_PAIR_INCOMPLETE',
        writeSkipped: true,
        error: 'Kedua sisi mutasi tidak ditemukan dalam antrean. Tidak ada transaksi yang dikirim; perlu rekonsiliasi pasangan.',
      };
    }
    const result = await syncPendingQueue({ clientItemIds: pairItems.map((queued) => queued.clientItemId) });
    const remaining = getPendingQueue().some((entry) => (entry.items || []).some((queued) => pairById.has(String(queued.clientItemId || ''))));
    return !remaining && result.failed === 0
      ? { success: true, status: 'APPLIED', removed: true, pairedMutationId: pairId, synced: result.synced }
      : {
          success: false, status: 'PENDING_VERIFY', code: 'PAIRED_MUTATION_PENDING_VERIFY',
          writeSkipped: true, pairedMutationId: pairId,
          error: 'Pasangan belum terverifikasi lengkap. Kedua sisi tetap ditahan untuk rekonsiliasi.',
        };
  }

  // Recover a HOLD stage that crossed the remote write boundary but whose local
  // queue removal was interrupted. The stable clientItemId makes this replay safe.
  if (currentItem.holdStagePending) {
    const staged = await postJson({
      action: 'stageHoldFromPreflight',
      kode: currentItem.kode || currentItem.kodeBarang,
      entitas: currentItem.entity || currentItem.entitas,
      qty: Number(currentItem.qty),
      tanggal: currentItem.tanggal,
      clientItemId: currentItem.clientItemId,
      keterangan: currentItem.keterangan || 'HOLD otomatis hasil preflight stok kurang',
      requestId: 'HOLD-STAGE-' + String(currentItem.clientItemId),
    }, { retries: 1, timeoutMs: SINGLE_TIMEOUT_MS });
    if (staged?.success === true && staged.status === 'OPEN' && staged.readBack?.matched === true) {
      saveToHistory({
        type: currentItem.type || 'barangKeluar',
        entity: currentItem.entity || currentItem.entitas,
        tanggal: currentItem.tanggal,
        kode: currentItem.kode,
        nama: currentItem.nama,
        qty: 0,
        originalQty: currentItem.qty,
        keterangan: currentItem.keterangan || '',
        source: 'queue-hold-recovered',
        clientItemId: currentItem.clientItemId,
        transactionId: staged.holdId || staged.transactionId || ('HOLD-' + currentItem.clientItemId),
        status: 'hold',
        readBack: staged.readBack,
        items: [{ kode: currentItem.kode, nama: currentItem.nama, qty: 0, satuan: currentItem.satuan || '' }],
      });
      await removePendingByClientIds([currentItem.clientItemId]);
      return { success: true, status: 'HOLD', isHold: true, removed: true, holdId: staged.holdId || staged.transactionId, holdLane: currentItem.holdLane || 'holdIndependen' };
    }
    if (staged?.code !== 'STOCK_BECAME_AVAILABLE') {
      return {
        success: false, status: 'NEEDS_ATTENTION', code: staged?.code || 'HOLD_STAGE_UNVERIFIED',
        writeSkipped: true,
        error: staged?.error || 'Pemulihan HOLD belum terverifikasi. Item tetap di antrean.',
      };
    }
    await updatePendingItemStates([currentItem.clientItemId], 'PENDING_VERIFY', {
      holdStagePending: false, holdLane: null, partnerCode: null, partnerEntity: null,
      preflightBlocked: false, lastError: '',
    });
    currentItem = { ...currentItem, holdStagePending: false, preflightBlocked: false, queueStatus: 'PENDING_VERIFY' };
  }

  if (currentItem.preflightBlocked || String(currentItem.queueStatus || '').toUpperCase() === 'NEEDS_ATTENTION') {
    return {
      success: false, status: 'NEEDS_ATTENTION', code: 'PREFLIGHT_REQUIRES_SYNC',
      writeSkipped: true,
      error: 'Item ini harus diperiksa ulang melalui Sinkronisasi agar preflight stok dijalankan kembali. Tidak ada write langsung.',
    };
  }

  const check = await verifyPendingItem(currentItem);
  if (check.success === true && check.readBack?.matched === true) {
    return resolvePendingItem(currentItem);
  }

  // A retry is allowed only after exact server confirmation that the same
  // transaction identity is absent. Outgoing stock is rechecked before writing.
  const identity = queueItemIdentity(currentItem);
  const readBackStatus = String(check?.status || '').trim().toUpperCase();
  const definitelyNotWritten = readBackStatus === 'NOT_WRITTEN'
    && check?.confirmedNotWritten === true
    && check?.readBack?.matched === false
    && String(check?.transactionId || '') === identity.transactionId
    && String(check?.nonce || '') === identity.nonce;
  if (!definitelyNotWritten) {
    return {
      ...check,
      success: false,
      status: readBackStatus || 'UNKNOWN',
      needsReconciliation: true,
      writeSkipped: true,
      error: check?.error || 'Status server belum memastikan transaksi belum tertulis. Item ditahan untuk rekonsiliasi; tidak ada write ulang.',
    };
  }

  const isOutbound = ['keluar', 'barangkeluar'].includes(String(currentItem.type || 'barangKeluar').toLowerCase());
  if (isOutbound && !currentItem.pairedMutationId) {
    const classified = await preflightAndStageHolds({
      items: [currentItem],
      entity: currentItem.entity || currentItem.entitas,
      tanggal: currentItem.tanggal,
      requestAction: (action, payload) => postJson({
        action,
        ...payload,
        requestId: action === 'stageHoldFromPreflight'
          ? 'HOLD-STAGE-' + String(payload.clientItemId || '')
          : newIds().requestId,
      }, { retries: 1, timeoutMs: SINGLE_TIMEOUT_MS }),
      onHoldStagePending: async (original, marker) => {
        await updatePendingItemStates([original.clientItemId], marker ? 'HOLD_STAGING' : 'PENDING_VERIFY', marker
          ? { ...marker, holdStagePending: true }
          : { holdStagePending: false, holdLane: null, partnerCode: null, partnerEntity: null });
      },
    });
    if (classified.holdItems.length) {
      const held = classified.holdItems[0];
      saveToHistory({
        type: currentItem.type || 'barangKeluar',
        entity: currentItem.entity || currentItem.entitas,
        tanggal: currentItem.tanggal,
        kode: currentItem.kode,
        nama: currentItem.nama,
        qty: 0,
        originalQty: currentItem.qty,
        keterangan: currentItem.keterangan || '',
        source: 'queue-auto-recovered-hold',
        clientItemId: currentItem.clientItemId,
        transactionId: held.holdId || ('HOLD-' + currentItem.clientItemId),
        status: 'hold',
        syncState: 'HOLD_STAGED',
        readBack: held.holdReadBack || null,
        items: [{ kode: currentItem.kode, nama: currentItem.nama, qty: 0, satuan: currentItem.satuan || '' }],
      });
      await removePendingByClientIds([currentItem.clientItemId]);
      return { success: true, status: 'HOLD', isHold: true, removed: true, holdId: held.holdId, holdLane: held.holdLane };
    }
    if (classified.blockedItems.length) {
      const blocked = classified.blockedItems[0];
      await updatePendingItemStates([currentItem.clientItemId], 'NEEDS_ATTENTION', {
        preflightBlocked: true, lastError: blocked.lastError || blocked.code || 'Preflight belum dapat memverifikasi stok.',
      });
      return {
        success: false, status: 'NEEDS_ATTENTION', code: blocked.code || 'PREFLIGHT_REJECTED',
        writeSkipped: true, error: blocked.lastError || 'Preflight belum dapat memverifikasi stok.',
      };
    }
  }

  // Keep the same deterministic TX/nonce, but route the retry through the
  // existing bulkTransaction writer instead of a separate addTransaction path.
  unmarkAppliedMany([currentItem.clientItemId]);
  const batch = await submitItems(currentItem.type || 'barangKeluar', currentItem.entity || currentItem.entitas, [currentItem], currentItem.tanggal, { fromQueue: true });
  const res = (batch.results || []).find((row) => String(row.clientItemId) === String(currentItem.clientItemId));
  if (!res?.success) return res || { success: false, error: batch.error || 'Bulk retry belum dikonfirmasi.' };
  if (res.readBack?.matched !== true) {
    return {
      ...res, success: false, status: 'UNKNOWN', code: 'RETRY_READBACK_REQUIRED',
      needsReconciliation: true,
      error: 'Bulk write retry belum memiliki read-back cocok. Item tetap di antrean.',
    };
  }
  try {
    await markPairedMutationSideApplied(currentItem, res.readBack);
  } catch (error) {
    return {
      ...res, success: false, code: 'MUTATION_LEDGER_UPDATE_FAILED',
      error: error?.message || 'Execution ledger belum diperbarui; item tetap di antrean.',
    };
  }
  const isHold = res.isHold === true || res.shortage === true || String(res.syncState || '').toUpperCase() === 'HOLD_MOVED_TO_MUTATION';
  const holdLane = isHold ? (/(MUTASI|MUTATION)/.test(String(res.syncState || '').toUpperCase()) ? 'holdMutasi' : 'holdIndependen') : '';
  saveToHistory({
    type: currentItem.type,
    entity: currentItem.entity || currentItem.entitas,
    kode: currentItem.kode,
    nama: currentItem.nama,
    qty: isHold ? 0 : (res.qty != null ? res.qty : currentItem.qty),
    originalQty: currentItem.qty,
    keterangan: currentItem.keterangan || '',
    tanggal: currentItem.tanggal,
    source: 'queue-auto-recovered',
    clientItemId: currentItem.clientItemId,
    status: isHold ? 'hold' : 'success',
    syncState: res.syncState || null,
    mutationRecommendation: res.mutationRecommendation || null,
    transactionId: res.transactionId || (isHold ? 'HOLD-' : 'TX-') + currentItem.clientItemId,
    readBack: res.readBack || null,
    items: [{ kode: currentItem.kode, nama: currentItem.nama, qty: isHold ? 0 : (res.qty != null ? res.qty : currentItem.qty), satuan: currentItem.satuan || '' }],
  });
  await removePendingByClientIds([currentItem.clientItemId]);
  return { ...res, removed: true, isHold, holdLane };
}

export async function submitPO(payload) {
  try { return await postJson({ action: 'submitPO', ...(payload || {}), requestId: newIds().requestId }); }
  catch (err) { return { success: false, error: err.message }; }
}