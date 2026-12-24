import { useState, useEffect, useRef, useCallback, Component, lazy, Suspense } from 'react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { AuthProvider, useAuth, DEFAULT_PROFILE_PHOTO } from './hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';
import LoginPage from './pages/LoginPage';
import NotFoundPage from './pages/NotFoundPage';
import InstallButton from './components/InstallButton';
import { useConnection } from './hooks/useConnection';
import { useSheetUpdate } from './hooks/useSheetUpdate';
import { formatSpreadsheetTimestamp } from './utils/sheetTimestamp';
import { useBootstrap } from './hooks/useBootstrap';
import { startRealtimeSync, syncNow } from './data/realTimeSync';
import { getPendingQueue, getDashboardData, unreadNotificationCount, claimPendingAutoSend, releasePendingAutoSend, syncPendingQueue } from './data/api';
import {
  AlertTriangle, Loader2, RefreshCw, Bell, ArrowLeftRight
} from 'lucide-react';
import WarehouseSelector from './warehouse/WarehouseSelector';
import BackWarehouseApp from './warehouse/BackWarehouseApp';
import { BACK_EXIT_PROMPT_EVENT, installBackExitGuard } from './utils/backExitGuard';
import CurvedMenu from './components/CurvedMenu';
import RubeeMiniFab from './components/RubeeMiniFab';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const StokPage = lazy(() => import('./pages/StokPage'));
const InputPage = lazy(() => import('./pages/InputPage'));
const POPage = lazy(() => import('./pages/POPage'));
const RiwayatPage = lazy(() => import('./pages/RiwayatPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const SyncQueuePage = lazy(() => import('./pages/SyncQueuePage'));
const MutationHistoryDashboard = lazy(() => import('./components/MutationHistoryDashboard'));
const loadAIAssistantPage = () => import('./pages/AIAssistantPage');
const AIAssistantPage = lazy(loadAIAssistantPage);
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
// Warm the Agent chunk early so Mini FAB / first navigation does not race Suspense.
if (typeof window !== 'undefined') {
  void loadAIAssistantPage();
}

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(err) {
    const message = typeof err === 'string' ? err : (typeof err?.message === 'string' ? err.message : (err && typeof err === 'object' ? JSON.stringify(err) : 'Terjadi kesalahan'));
    return { hasError: true, message };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-2xl border border-[var(--border,#e2e8f0)] bg-[var(--bg-elevated,#fff)] p-5 space-y-3 shadow-sm">
            <p className="font-bold text-[var(--text-main,#0f172a)]">Halaman gagal dimuat</p>
            <p className="text-xs text-[var(--text-muted,#475569)] break-words">{this.state.message}</p>
            <button type="button" onClick={() => window.location.reload()} className="w-full py-2.5 rounded-xl bg-[#0e7490] text-white text-sm font-semibold">Muat ulang</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const ACTIVE_WAREHOUSE_KEY = 'gudangai_active_warehouse_v1';


function ConnBanner({ hasUrl, status, message }) {
  if (!hasUrl || status !== 'error') return null;
  return (
    <div className="px-3 py-1.5 bg-rose-700 text-white text-[11px] font-semibold flex items-center gap-2">
      <AlertTriangle className="w-3.5 h-3.5" /> {message || 'Backend tidak merespons'}
    </div>
  );
}

function formatHeaderClock(date = new Date()) {
  const hari = date.toLocaleDateString('id-ID', { weekday: 'short', timeZone: 'Asia/Jakarta' });
  const tgl = date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
  const jam = date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' });
  return `${hari}, ${tgl} · ${jam} WIB`;
}

function AppHeader({ user, onOpenSettings, onOpenNotifications, unreadNotifications, online, hasUrl, status, onRefresh, onSwitchWarehouse }) {
  const [refreshing, setRefreshing] = useState(false);
  const [clock, setClock] = useState(() => formatHeaderClock());
  const photo = (user?.photo && String(user.photo).length > 40) ? user.photo : DEFAULT_PROFILE_PHOTO;
  const connected = hasUrl && online && status !== 'offline' && status !== 'error';

  useEffect(() => {
    const id = window.setInterval(() => setClock(formatHeaderClock()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try { await onRefresh?.(); } finally { setRefreshing(false); }
  };

  return (
    <header className="app-top-header sticky top-0 z-50 px-0 pt-0 pb-2 bg-transparent">
      <div className="app-header-card w-full max-w-none mx-0 rounded-none border px-3 py-2 backdrop-blur-md shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <button type="button" onClick={onOpenSettings} className="app-header-profile shrink-0 relative rounded-full overflow-hidden ring-2 ring-cyan-500/30 active:scale-95 transition" aria-label="Profil" title="Pengaturan">
            <img src={photo} alt={user?.name || 'Profil'} className="w-full h-full object-cover object-center block" onError={(e) => { e.currentTarget.src = DEFAULT_PROFILE_PHOTO; }} />
          </button>
          <div className="app-header-identity min-w-0 flex-1">
            <div className="app-header-brandline">
              <h1 className="text-[13px] font-black tracking-[0.04em] text-[var(--text-main,#0f172a)] truncate leading-tight">GUDANG69_PRODIS</h1>
              <span className={`app-header-connection-dot ${connected ? 'is-online' : 'is-offline'}`} role="status" aria-label={connected ? 'Koneksi aktif' : 'Koneksi tidak aktif'} title={connected ? 'Koneksi aktif' : 'Koneksi tidak aktif'} />
            </div>
            <p className="mt-0.5 text-[10px] font-semibold text-[var(--text-muted,#475569)] truncate leading-tight">{clock}</p>
          </div>
          <button type="button" onClick={onSwitchWarehouse} className="shrink-0 w-10 h-10 rounded-xl bg-[var(--bg-muted,#f8fafc)] border border-[var(--border,#e2e8f0)] flex items-center justify-center active:scale-95" aria-label="Ganti area gudang" title="Ganti area gudang"><ArrowLeftRight className="w-4 h-4 text-[var(--text-muted,#475569)]" /></button>
          <button type="button" onClick={onOpenNotifications} className="shrink-0 relative w-10 h-10 rounded-xl bg-[var(--bg-muted,#f8fafc)] border border-[var(--border,#e2e8f0)] flex items-center justify-center active:scale-95" aria-label="Notifikasi" title="Notifikasi">
            <Bell className="w-4 h-4 text-[var(--text-muted,#475569)]" />
            {unreadNotifications > 0 && <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black leading-[17px] text-center">{unreadNotifications > 99 ? '99+' : unreadNotifications}</span>}
          </button>
          <button type="button" onClick={handleRefresh} disabled={refreshing} className="shrink-0 w-10 h-10 rounded-xl bg-[var(--bg-muted,#f8fafc)] border border-[var(--border,#e2e8f0)] flex items-center justify-center active:scale-95 disabled:opacity-60" aria-label="Muat ulang" title="Muat ulang">
            <RefreshCw className={`w-3.5 h-3.5 text-[var(--text-muted,#475569)] ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>
    </header>
  );
}

function DeltaToast() {
  const [toast, setToast] = useState(null);
  useEffect(() => {
    let timer;
    const onRefresh = (e) => {
      const { items, mode } = e.detail || {};
      if (mode !== 'DELTA' || !items?.length) return;
      const time = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      setToast(`${items.length} stok diperbarui · ${time}`);
      clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 4000);
    };
    window.addEventListener('gudangai-stock-refresh', onRefresh);
    return () => { window.removeEventListener('gudangai-stock-refresh', onRefresh); clearTimeout(timer); };
  }, []);
  if (!toast) return null;
  return (
    <div role="status" className="delta-toast">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
      {toast}
    </div>
  );
}

function AppShell({ onSwitchWarehouse }) {
  const [pendingCount, setPendingCount] = useState(() => getPendingQueue().length);
  const [unreadNotifications, setUnreadNotifications] = useState(() => unreadNotificationCount());
  const autoSyncQueueRef = useRef({ running: false, pendingIds: new Set(), retryCounts: new Map() });

  useEffect(() => {
    const refreshUnreadNotifications = () => setUnreadNotifications(unreadNotificationCount());
    refreshUnreadNotifications();
    window.addEventListener('gudangai-notification', refreshUnreadNotifications);
    window.addEventListener('storage', refreshUnreadNotifications);
    return () => {
      window.removeEventListener('gudangai-notification', refreshUnreadNotifications);
      window.removeEventListener('storage', refreshUnreadNotifications);
    };
  }, []);

  const { user, loading, authStatus } = useAuth();
  const [tab, setTab] = useState('dashboard');
  const [pageKey, setPageKey] = useState(0);
  const [poInitialHub, setPoInitialHub] = useState(undefined);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuOpenRef = useRef(false);
  const handleMenuOpenChange = useCallback((open) => { menuOpenRef.current = open; setMenuOpen(open); }, []);
  const [realtimeStatus, setRealtimeStatus] = useState({ state: 'checking' });
  const tabRef = useRef('dashboard');
  const { online, apiOk, hasUrl, status, message, lastCheck, syncing, checkHealth } = useConnection({ pollMs: 90000 });
  useBootstrap();

  useEffect(() => {
    const onQueue = () => setPendingCount(getPendingQueue().length);
    window.addEventListener('gudangai-queue-changed', onQueue);
    return () => window.removeEventListener('gudangai-queue-changed', onQueue);
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    const state = autoSyncQueueRef.current;
    const drainAutoSendQueue = async () => {
      if (state.running || !navigator.onLine) return;
      state.running = true;
      let retryAfterLock = [];
      try {
        while (state.pendingIds.size && navigator.onLine) {
          const requestedIds = Array.from(state.pendingIds);
          state.pendingIds.clear();
          const claimedIds = await claimPendingAutoSend(requestedIds);
          if (!claimedIds.length) continue;
          window.dispatchEvent(new CustomEvent('gudangai-auto-sync-status', {
            detail: { state: 'started', count: claimedIds.length },
          }));
          const result = await syncPendingQueue({ clientItemIds: claimedIds });
          if (result?.skipped) {
            // Another queue action may own the writer lock. Restore the one-shot
            // intent and retry later; never bypass the single syncPendingQueue lock.
            await releasePendingAutoSend(claimedIds);
            claimedIds.forEach((id) => state.pendingIds.add(String(id)));
            retryAfterLock = claimedIds;
            window.dispatchEvent(new CustomEvent('gudangai-auto-sync-status', {
              detail: { state: 'deferred', count: claimedIds.length, reason: result.reason || 'sync-busy' },
            }));
            break;
          }
          claimedIds.forEach((id) => state.retryCounts.delete(String(id)));
          window.dispatchEvent(new CustomEvent('gudangai-auto-sync-status', {
            detail: { state: 'completed', ...result },
          }));
        }
      } catch (error) {
        window.dispatchEvent(new CustomEvent('gudangai-auto-sync-status', {
          detail: { state: 'failed', error: error?.message || 'Sinkronisasi otomatis gagal.' },
        }));
      } finally {
        state.running = false;
        if (retryAfterLock.length && navigator.onLine) {
          const shouldRetry = retryAfterLock.some((id) => {
            const key = String(id);
            const count = (state.retryCounts.get(key) || 0) + 1;
            state.retryCounts.set(key, count);
            return count <= 4;
          });
          if (shouldRetry) window.setTimeout(() => { void drainAutoSendQueue(); }, 1200);
        }
      }
    };
    const onAutoSyncRequest = (event) => {
      const ids = Array.isArray(event?.detail?.clientItemIds) ? event.detail.clientItemIds : [];
      ids.map(String).filter(Boolean).forEach((id) => state.pendingIds.add(id));
      void drainAutoSendQueue();
    };
    const onOnline = () => {
      for (const entry of getPendingQueue()) {
        if (!entry.autoSendRequested) continue;
        for (const item of entry.items || []) {
          if (item.clientItemId) state.pendingIds.add(String(item.clientItemId));
        }
      }
      void drainAutoSendQueue();
    };
    window.addEventListener('gudangai-auto-sync-request', onAutoSyncRequest);
    window.addEventListener('online', onOnline);
    onOnline();
    return () => {
      window.removeEventListener('gudangai-auto-sync-request', onAutoSyncRequest);
      window.removeEventListener('online', onOnline);
    };
  }, [user]);

  useEffect(() => {
    const stop = startRealtimeSync({
      onStockUpdate: (items, meta) => {
        window.dispatchEvent(new CustomEvent('gudangai-stock-refresh', {
          detail: { items, mode: meta?.mode || 'DELTA', meta },
        }));
      },
      onStatus: (s) => {
        setRealtimeStatus(s || { state: 'checking' });
        if (s?.state === 'error' || s?.state === 'circuit_open') console.warn('[realTimeSync]', s);
      },
    });
    window.__gudangai_syncNow = syncNow;
    return () => { stop(); delete window.__gudangai_syncNow; };
  }, []);

  const goTab = (id, options = {}) => {
    setPoInitialHub(id === 'po' ? options?.hub : undefined);
    if (tabRef.current === id) {
      if (id === 'po' && options?.hub !== undefined) setPageKey((k) => k + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    tabRef.current = id;
    setTab(id);
    setPageKey((k) => k + 1);
  };

  useEffect(() => {
    const onNav = (e) => { const id = e?.detail?.tab; if (id) goTab(id); };
    window.addEventListener('gudangai-navigate', onNav);
    return () => window.removeEventListener('gudangai-navigate', onNav);
  }, []);

  useEffect(() => installBackExitGuard({
    onNavigateBack: () => {
      if (menuOpenRef.current) {
        menuOpenRef.current = false;
        setMenuOpen(false);
        return true;
      }
      if (tabRef.current !== 'dashboard') {
        goTab('dashboard');
        return true;
      }
      return false;
    },
    onExitPrompt: (detail) => window.dispatchEvent(new CustomEvent(BACK_EXIT_PROMPT_EVENT, { detail })),
  }), []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-muted,#eef3f8)]">
        <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
      </div>
    );
  }
  if (!user) return <LoginPage />;

  let page;
  switch (tab) {
    case 'dashboard': page = (
      <DashboardPage
        onNavigate={goTab}
        operationalStatus={{
          authStatus,
          connection: { online, apiOk, hasUrl, status, message, lastCheck },
          realtimeStatus,
          onCheckSpreadsheet: checkHealth,
        }}
      />
    ); break;
    case 'stok': page = <StokPage />; break;
    case 'input': page = <InputPage onNavigate={goTab} />; break;
    case 'po': page = <POPage onNavigate={goTab} initialHub={poInitialHub} />; break;
    case 'ai': page = <AIAssistantPage onNavigate={goTab} warehouseId="FRONT" />; break;
    case 'riwayat': page = <RiwayatPage onNavigate={goTab} />; break;
    case 'settings': page = <SettingsPage onNavigate={goTab} />; break;
    case 'notifications': page = <NotificationsPage />; break;
    case 'sync': page = <SyncQueuePage onBack={() => goTab('settings')} onNavigate={goTab} />; break;
    case 'mutasi': page = <MutationHistoryDashboard onBack={() => goTab('dashboard')} view="mutasi" />; break;
    case 'hold': page = <MutationHistoryDashboard onBack={() => goTab('dashboard')} view="hold" />; break;
    default: page = (
      <DashboardPage
        onNavigate={goTab}
        operationalStatus={{
          authStatus,
          connection: { online, apiOk, hasUrl, status, message, lastCheck },
          realtimeStatus,
          onCheckSpreadsheet: checkHealth,
        }}
      />
    );
  }

  return (
    <div className="app-shell min-h-screen text-[var(--text-main,#10232b)]">
      <div className="app-bg" aria-hidden="true" />
      <AppHeader user={user} onOpenSettings={() => goTab('settings')} onOpenNotifications={() => goTab('notifications')} onSwitchWarehouse={onSwitchWarehouse} unreadNotifications={unreadNotifications} online={online} hasUrl={hasUrl} status={status} onRefresh={() => Promise.allSettled([checkHealth({ quiet: false }), getDashboardData()])} />
      <ConnBanner hasUrl={hasUrl} status={status} message={message} />
      <main data-ui-page={tab} className="page-content app-content w-full max-w-none mx-0 min-h-0 px-3 pb-24 pt-1">
        <div key={pageKey} className="animate-page-in">
          <ErrorBoundary>
            <Suspense fallback={<div className="flex justify-center py-20"><Loader2 className="w-7 h-7 text-cyan-500 animate-spin" /></div>}>
              {page}
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>

      {tab !== 'ai' && <RubeeMiniFab onClick={() => goTab('ai')} />}
      <CurvedMenu
        open={menuOpen}
        activeId={tab}
        pendingCount={pendingCount}
        unreadNotifications={unreadNotifications}
        onNavigate={goTab}
        onOpenChange={handleMenuOpenChange}
      />
      <DeltaToast />
      <SpeedInsights />
    </div>
  );
}

function WarehouseGate() {
  const { user, loading } = useAuth();
  const [activeWarehouse, setActiveWarehouse] = useState(() => {
    try {
      const saved = sessionStorage.getItem(ACTIVE_WAREHOUSE_KEY);
      return saved === 'front' || saved === 'back' ? saved : null;
    } catch (_) { return null; }
  });
  const selectWarehouse = (warehouse) => {
    if (warehouse !== 'front' && warehouse !== 'back') return;
    try { sessionStorage.setItem(ACTIVE_WAREHOUSE_KEY, warehouse); } catch (_) {}
    setActiveWarehouse(warehouse);
  };

  useEffect(() => {
    if (activeWarehouse !== 'back') return undefined;
    return installBackExitGuard({
      onNavigateBack: () => {
        selectWarehouse('front');
        return true;
      },
      onExitPrompt: (detail) => window.dispatchEvent(new CustomEvent(BACK_EXIT_PROMPT_EVENT, { detail })),
    });
  }, [activeWarehouse]);
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-muted,#eef3f8)]">
        <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
      </div>
    );
  }
  if (!user) return <LoginPage />;
  if (activeWarehouse === 'back') {
    return <BackWarehouseApp onBack={() => selectWarehouse('front')} />;
  }
  if (activeWarehouse === 'front') {
    return <AppShell onSwitchWarehouse={() => selectWarehouse('back')} />;
  }
  return <WarehouseSelector onSelect={selectWarehouse} />;
}

function BackExitNotice() {
  const [confirmExit, setConfirmExit] = useState(null);

  useEffect(() => {
    const showDialog = (event) => {
      const callback = event?.detail?.confirmExit;
      if (typeof callback === 'function') setConfirmExit(() => callback);
    };
    window.addEventListener(BACK_EXIT_PROMPT_EVENT, showDialog);
    return () => window.removeEventListener(BACK_EXIT_PROMPT_EVENT, showDialog);
  }, []);

  if (!confirmExit) return null;
  const stay = () => setConfirmExit(null);
  const leave = () => {
    const confirm = confirmExit;
    setConfirmExit(null);
    confirm();
  };

  return (
    <div className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/55 px-5 py-8 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) stay(); }}>
      <section role="alertdialog" aria-modal="true" aria-labelledby="back-exit-title" aria-describedby="back-exit-description" className="w-full max-w-sm rounded-3xl border border-[var(--border,#dbe4ec)] bg-[var(--bg-elevated,#fff)] p-5 shadow-2xl">
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--accent-soft,rgba(14,116,144,.12))] text-[var(--accent,#0e7490)]">
          <ArrowLeftRight className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 id="back-exit-title" className="text-center text-lg font-extrabold text-[var(--text-main,#10232b)]">Keluar dari GudangAI?</h2>
        <p id="back-exit-description" className="mt-2 text-center text-sm leading-relaxed text-[var(--text-muted,#64748b)]">Pastikan semua input sudah tersimpan dan antrean sinkronisasi tidak tertinggal.</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" onClick={stay} className="min-h-11 rounded-xl border border-[var(--border,#cbd5e1)] bg-[var(--bg-muted,#f1f5f9)] px-3 text-sm font-bold text-[var(--text-main,#334155)]">Tetap di aplikasi</button>
          <button type="button" onClick={leave} className="min-h-11 rounded-xl bg-[var(--accent,#0e7490)] px-3 text-sm font-bold text-white shadow-lg">Ya, Keluar</button>
        </div>
      </section>
    </div>
  );
}

export default function App() {
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const isAppEntry = pathname === '/' || pathname === '/index.html';

  return (
    <ThemeProvider>
      <>
        {isAppEntry && <InstallButton />}
        {isAppEntry ? (
          <AuthProvider>
            <>
              <WarehouseGate />
              <BackExitNotice />
            </>
          </AuthProvider>
        ) : (
          <NotFoundPage />
        )}
      </>
    </ThemeProvider>
  );
}
