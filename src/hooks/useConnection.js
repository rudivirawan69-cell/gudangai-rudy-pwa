import { useState, useEffect, useCallback, useRef } from 'react';
import { getApiUrl, healthCheck } from '../data/api';

/**
 * useConnection — status koneksi gateway Spreadsheet via Worker same-origin.
 * Poll + visibility + event sesi Supabase agar status tidak tertahan "Memeriksa".
 */
export function useConnection({ pollMs = 60000 } = {}) {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [apiOk, setApiOk] = useState(null);
  const [message, setMessage] = useState('');
  const [lastCheck, setLastCheck] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const failStreak = useRef(0);

  const emit = useCallback((detail) => {
    try { window.dispatchEvent(new CustomEvent('gudangai-conn', { detail })); } catch (_) {}
  }, []);

  const checkHealth = useCallback(async ({ quiet = false } = {}) => {
    if (!getApiUrl()) {
      setApiOk(null);
      setMessage('URL API belum diatur');
      return { ok: false, error: 'URL API belum diatur' };
    }
    if (!navigator.onLine) {
      setOnline(false);
      setApiOk(false);
      setMessage('Offline');
      emit({ state: 'failed', error: 'Offline' });
      return { ok: false, offline: true, error: 'Offline' };
    }
    setOnline(true);
    if (!quiet) setSyncing(true);
    try {
      const result = await healthCheck();
      setLastCheck(new Date());
      if (result?.ok) {
        failStreak.current = 0;
        setApiOk(true);
        setMessage(result.data?.spreadsheet || result.data?.title || 'Terhubung');
        emit({ state: 'connected', data: result.data });
      } else {
        failStreak.current += 1;
        const msg = result?.error || 'Gagal terhubung';
        if (failStreak.current >= 2 || result?.unauthorized) {
          setApiOk(false);
          setMessage(msg);
          emit({ state: 'failed', error: msg });
        }
      }
      return result;
    } catch (err) {
      failStreak.current += 1;
      const msg = err?.message || 'Koneksi putus';
      if (failStreak.current >= 2) {
        setApiOk(false);
        setMessage(msg);
        emit({ state: 'failed', error: msg });
      }
      return { ok: false, error: msg };
    } finally {
      if (!quiet) setSyncing(false);
    }
  }, [emit]);

  // Placeholder: sync hanya lewat SyncQueuePage (eksplisit). Tidak auto.
  const syncQueue = useCallback(async () => {
    return { synced: 0, failed: 0, skipped: true, reason: 'manual-review-only' };
  }, []);

  useEffect(() => {
    const on = () => {
      setOnline(true);
      checkHealth({ quiet: false });
    };
    const off = () => {
      setOnline(false);
      setApiOk(false);
      setMessage('Offline');
      emit({ state: 'failed', error: 'Offline' });
    };
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [checkHealth, emit]);

  useEffect(() => {
    if (!getApiUrl()) return undefined;
    const onVis = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        checkHealth({ quiet: true });
      }
    };
    // Re-check immediately when Supabase session is applied/refreshed after login.
    const onSession = () => {
      if (navigator.onLine) checkHealth({ quiet: false });
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('gudangai-supabase-session', onSession);
    const id = setInterval(() => {
      if (navigator.onLine) checkHealth({ quiet: true });
    }, Math.min(pollMs, 30000));
    if (navigator.onLine) checkHealth({ quiet: false });
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('gudangai-supabase-session', onSession);
      clearInterval(id);
    };
  }, [pollMs, checkHealth]);

  const status =
    !getApiUrl()
      ? 'demo'
      : !online
        ? 'offline'
        : apiOk === true
          ? 'connected'
          : apiOk === false
            ? 'error'
            : 'checking';

  return {
    online,
    apiOk,
    hasUrl: Boolean(getApiUrl()),
    status,
    message,
    lastCheck,
    syncing,
    checkHealth,
    syncQueue,
  };
}

export default useConnection;
