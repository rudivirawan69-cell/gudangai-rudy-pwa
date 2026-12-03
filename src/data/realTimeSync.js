/**
 * ============================================================
 * realTimeSync.js — Klien Sinkronisasi Real-Time PWA <-> Code.gs
 * GudangAI RUDY V6.6.5 (kompatibel kontrak bootstrap/delta/versi)
 * ============================================================
 */

const HEARTBEAT_SEC = 60;
const FAST_POLL_SEC = 5;
const FAST_POLL_WINDOW_MS = 2 * 60 * 1000;
const CIRCUIT_THRESHOLD = 5;
const CIRCUIT_WINDOW_MS = 2 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20000;

import { readStoredSession } from './supabaseAuth';

const LS_SYNC_STATE = 'gudangai_sync_state_v1';
const FRONT_API_ENDPOINT = '/api/front';
let _legacyClientSettingsCleared = false;

export function getEndpoint() {
  if (!_legacyClientSettingsCleared) {
    try {
      localStorage.removeItem('gudangai_api_url');
      localStorage.removeItem('gudangai_api_secret');
    } catch (_) { /* storage may be unavailable */ }
    _legacyClientSettingsCleared = true;
  }
  return FRONT_API_ENDPOINT;
}

function loadState() {
  try { return JSON.parse(localStorage.getItem(LS_SYNC_STATE) || '{}'); } catch { return {}; }
}
function saveState(patch) {
  const next = { ...loadState(), ...patch };
  localStorage.setItem(LS_SYNC_STATE, JSON.stringify(next));
  return next;
}

function emitSheetUpdated(iso) {
  if (!iso) return;
  try {
    window.dispatchEvent(new CustomEvent('gudangai-sheet-updated', {
      detail: { lastUpdate: iso, lastUpdateISO: iso, updatedAt: iso },
    }));
  } catch (_) { /* ignore */ }
}

let _failures = [];
let _circuitOpenUntil = 0;
let _timer = null;
let _fastUntil = 0;
let _inFlight = null;
let _listeners = { onStockUpdate: null, onStatus: null };

function noteFailure() {
  const now = Date.now();
  _failures = _failures.filter((t) => now - t < CIRCUIT_WINDOW_MS);
  _failures.push(now);
  if (_failures.length >= CIRCUIT_THRESHOLD) _circuitOpenUntil = now + CIRCUIT_WINDOW_MS;
  return _failures.length;
}
function noteSuccess() { _failures = []; _circuitOpenUntil = 0; }

async function apiPost(action, params = {}) {
  const endpoint = getEndpoint();

  async function resolveSession() {
    let session = readStoredSession();
    if (session?.refresh_token && session?.expires_at && Number(session.expires_at) * 1000 < Date.now() + 30_000) {
      try {
        const { refreshSupabaseSession } = await import('./supabaseAuth.js');
        session = await refreshSupabaseSession(session.refresh_token);
      } catch (_) { /* keep existing token */ }
    }
    if (!session?.access_token) {
      const err = new Error('Sesi login diperlukan untuk sinkronisasi.');
      err.code = 'AUTH_REQUIRED';
      throw err;
    }
    return session;
  }

  const buildBody = () => JSON.stringify({
    action,
    requestId: 'PWA-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
    schemaVersion: '1.0',
    client: { app: 'gudangai-rudy-pwa', mode: 'realtime_sync' },
    ...params,
  });

  let session = await resolveSession();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    let res = await fetch(endpoint, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'content-type': 'text/plain;charset=utf-8',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: buildBody(),
      signal: controller.signal,
    });

    // One automatic refresh+retry when gateway rejects expired session.
    if (res.status === 401) {
      try {
        const current = readStoredSession();
        if (current?.refresh_token) {
          const { refreshSupabaseSession } = await import('./supabaseAuth.js');
          session = await refreshSupabaseSession(current.refresh_token);
          res = await fetch(endpoint, {
            method: 'POST',
            cache: 'no-store',
            headers: {
              'content-type': 'text/plain;charset=utf-8',
              Authorization: `Bearer ${session.access_token}`,
            },
            body: buildBody(),
            signal: controller.signal,
          });
        }
      } catch (_) { /* fall through */ }
    }

    let payload;
    try {
      payload = JSON.parse(await res.text());
    } catch {
      noteFailure();
      const err = new Error('Respons realtime bukan JSON');
      err.code = 'NON_JSON';
      throw err;
    }
    if (payload && payload.success === false) {
      const err = new Error(payload.error || 'Backend menolak permintaan.');
      err.code = payload.code || (res.status === 401 ? 'UNAUTHORIZED' : 'BACKEND_ERROR');
      err.payload = payload;
      if (err.code === 'UNAUTHORIZED' || err.code === 'AUTH_REQUIRED' || err.code === 'INVALID_SESSION') {
        noteFailure();
      }
      throw err;
    }
    if (!res.ok) {
      noteFailure();
      const err = new Error(payload?.error || `HTTP ${res.status}`);
      err.code = payload?.code || 'HTTP_ERROR';
      throw err;
    }
    noteSuccess();
    return payload;
  } catch (e) {
    if (e.code) throw e;
    noteFailure();
    const err = new Error(e.name === 'AbortError' ? 'Timeout koneksi ke Apps Script.' : String(e.message || e));
    err.code = 'NETWORK_ERROR';
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function fullBootstrap() {
  const data = await apiPost('bootstrap', { entitas: 'ALL' });
  const previousState = loadState();
  const lastUpdateISO = data.lastUpdateISO || data.lastUpdate || previousState.lastUpdateISO || null;
  const st = saveState({
    masterVersion: data.masterVersion || null,
    stockVersion: data.stockVersion || null,
    lastUpdateISO,
    lastSyncISO: new Date().toISOString(),
    bootstrappedAt: new Date().toISOString(),
  });
  emitSheetUpdated(lastUpdateISO);
  return { data, state: st };
}

async function pullDelta() {
  const st = loadState();
  const since = st.lastSyncISO || st.lastUpdateISO;
  if (!since) return fullBootstrap();
  const delta = await apiPost('getStockDelta', { sinceTimestamp: since, entitas: 'ALL' });
  const lastSyncISO = new Date().toISOString();
  const lastUpdateISO = delta.lastUpdateISO || delta.lastUpdate || st.lastUpdateISO || null;
  saveState({
    lastSyncISO,
    lastUpdateISO,
    masterVersion: delta.masterVersion || st.masterVersion,
    stockVersion: delta.stockVersion || st.stockVersion,
  });
  emitSheetUpdated(lastUpdateISO);
  return delta;
}

async function tick() {
  if (_inFlight) return _inFlight;
  _inFlight = (async () => {
    const now = Date.now();
    if (now < _circuitOpenUntil) {
      _listeners.onStatus?.({ state: 'circuit_open', retryAfterSec: Math.ceil((_circuitOpenUntil - now) / 1000) });
      return;
    }
    const st = loadState();
    try {
      const ping = await apiPost('ping');
      const changed = ping.stockVersion !== st.stockVersion || ping.masterVersion !== st.masterVersion;
      const stale = !st.bootstrappedAt;
      if (stale) {
        const { data } = await fullBootstrap();
        _listeners.onStockUpdate?.(data.items || data.stock || [], { mode: 'BOOTSTRAP', meta: data });
        _listeners.onStatus?.({ state: 'online', mode: 'bootstrap', failures: _failures.length });
      } else if (changed) {
        const delta = await pullDelta();
        if (delta.mode === 'DELTA' && (delta.items || []).length) {
          _listeners.onStockUpdate?.(delta.items, { mode: 'DELTA', meta: delta });
        }
        _listeners.onStatus?.({ state: 'online', mode: 'delta', count: delta.count ?? 0, failures: _failures.length });
      } else {
        const lastSyncISO = new Date().toISOString();
        saveState({ lastSyncISO });
        emitSheetUpdated(ping.lastUpdateISO || ping.lastUpdate || st.lastUpdateISO);
        _listeners.onStatus?.({ state: 'online', mode: 'idle', failures: 0 });
      }
    } catch (e) {
      _listeners.onStatus?.({ state: 'error', code: e.code, error: e.message, failures: _failures.length });
    }
  })();
  try { await _inFlight; } finally { _inFlight = null; }
}

function scheduleNext() {
  clearTimeout(_timer);
  const fast = Date.now() < _fastUntil;
  _timer = setTimeout(async () => { await tick(); scheduleNext(); }, (fast ? FAST_POLL_SEC : HEARTBEAT_SEC) * 1000);
}

export function startRealtimeSync({ onStockUpdate, onStatus } = {}) {
  _listeners = { onStockUpdate, onStatus };
  const onVis = () => { if (!document.hidden) { syncNow(); } };
  const onOnline = () => { _listeners.onStatus?.({ state: 'online', mode: 'reconnect' }); syncNow(); };
  const onOffline = () => _listeners.onStatus?.({ state: 'offline' });
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  syncNow();
  scheduleNext();
  return () => {
    clearTimeout(_timer);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
  };
}

export async function syncNow() {
  _fastUntil = Date.now() + FAST_POLL_WINDOW_MS;
  await tick();
  scheduleNext();
}

export function applyDeltaToCache(cache, items) {
  const next = { ...(cache || {}) };
  (items || []).forEach((it) => {
    const key = (String(it.entitas || 'ALL').toUpperCase()) + '|' + String(it.kode || '').trim();
    next[key] = it;
  });
  return next;
}

export function getSyncState() { return loadState(); }
