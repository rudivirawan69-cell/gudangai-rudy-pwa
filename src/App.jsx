import { useState, useEffect, useRef, Component, lazy, Suspense } from 'react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { AuthProvider, useAuth, DEFAULT_PROFILE_PHOTO } from './hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';
import LoginPage from './pages/LoginPage';
import { useConnection } from './hooks/useConnection';
import { useSheetUpdate } from './hooks/useSheetUpdate';
import { formatSpreadsheetTimestamp } from './utils/sheetTimestamp';
import { useBootstrap } from './hooks/useBootstrap';
import { startRealtimeSync, syncNow } from './data/realTimeSync';
import { getPendingQueue, getDashboardData, claimPendingAutoSend, syncPendingQueue, unreadNotificationCount } from './data/api';
import {
  LayoutDashboard, Package, PackagePlus, Clock, Settings, ClipboardList,
  AlertTriangle, Loader2, RefreshCw, BrainCircuit, MoreHorizontal, X, Bell, ArrowLeftRight,
} from 'lucide-react';
import WarehouseSelector from './warehouse/WarehouseSelector';
import BackWarehouseApp from './warehouse/BackWarehouseApp';
import { BACK_EXIT_PROMPT_EVENT, installBackExitGuard } from './utils/backExitGuard';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const StokPage = lazy(() => import('./pages/StokPage'));
const InputPage = lazy(() => import('./pages/InputPage'));
const POPage = lazy(() => import('./pages/POPage'));
const RiwayatPage = lazy(() => import('./pages/RiwayatPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const SyncQueuePage = lazy(() => import('./pages/SyncQueuePage'));
const AIAssistantPage = lazy(() => import('./pages/AIAssistantPage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));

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

const MAIN_TABS = [
  { id: 'dashboard', label: 'Beranda', icon: LayoutDashboard, chip: 'bg-cyan-500/25' },
  { id: 'stok', label: 'Stok', icon: Package, chip: 'bg-blue-500/25' },
  { id: 'input', label: 'Input', icon: PackagePlus, chip: 'bg-emerald-500/25', fab: true },
  { id: 'po', label: 'PO', icon: ClipboardList, chip: 'bg-violet-500/25' },
  { id: 'more', label: 'Lainnya', icon: MoreHorizontal, chip: 'bg-slate-500/25' },
];

const MORE_TABS = [
  { id: 'ai', label: 'Agent Rubee AI', icon: BrainCircuit, chip: 'bg-orange-500/25' },
  { id: 'riwayat', label: 'Riwayat', icon: Clock, chip: 'bg-amber-500/25' },
  { id: 'sync', label: 'Sinkronisasi', icon: RefreshCw, chip: 'bg-teal-500/25' },
  { id: 'notifications', label: 'Notifikasi', icon: Bell, chip: 'bg-cyan-500/25' },
  { id: 'settings', label: 'Pengaturan', icon: Settings, chip: 'bg-slate-500/25' },
];

const MORE_IDS = new Set(MORE_TABS.map((t) => t.id));
const ACTIVE_WAREHOUSE_KEY = 'gudangai_active_warehouse_v1';

function publishAutoSyncStatus(detail) {
  const snapshot = { ...detail, at: Date.now() };
  try { localStorage.setItem('gudangai_auto_sync_status_v1', JSON.stringify(snapshot)); } catch (_) {}
  window.dispatchEvent(new CustomEvent('gudangai-auto-sync-status', { detail: snapshot }));
}

function ConnBanner({ hasUrl, status, message }) {
  if (!hasUrl || status !== 'error') return null;
  return (
    <div className="px-3 py-1.5 bg-rose-700 text-white text-[11px] font-semibold flex items-center gap-2">
      <AlertTriangle className="w-3.5 h-3.5" /> {message || 'Backend tidak merespons'}
    </div>
  );
}

function MoreSheet({ open, onClose, onNavigate, activeId, pendingCount, unreadNotifications }) {
  if (!open) return null;
  return (
    <div className="more-sheet-backdrop" onClick={onClose}>
      <div className="more-sheet" role="dialog" aria-label="Menu lainnya" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" aria-hidden="true" />
        {MORE_TABS.map((t) => {
          const Icon = t.icon;
          const isActive = activeId === t.id;
          return (
            <button key={t.id} type="button" onClick={() => { onNavigate(t.id); onClose(); }} className={`more-row${isActive ? ' is-active' : ''}`}>
              <span className={`more-row-icon ${t.chip}`}><Icon className="w-5 h-5" strokeWidth={2.25} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-[var(--text-main,#0f172a)]">{t.label}</span>
              </span>
              {t.id === 'sync' && pendingCount > 0 && <span className="more-row-badge">{pendingCount}</span>}
              {t.id === 'notifications' && unreadNotifications > 0 && <span className="more-row-badge">{unreadNotifications > 99 ? '99+' : unreadNotifications}</span>}
            </button>
          );
        })}
      </div>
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

function InstallBanner({ installPrompt, onInstall, onDismiss }) {
  if (!installPrompt) return null;
  return (
    <div className="mx-3 mt-2 rounded-xl border border-cyan-600/30 bg-cyan-600/10 px-3 py-2 flex items-center gap-2">
      <p className="flex-1 min-w-0 text-[11px] font-semibold text-[var(--text-main,#0f172a)] truncate">Pasang GudangAI di perangkat ini untuk akses lebih cepat</p>
      <button type="button" onClick={onInstall} className="shrink-0 rounded-lg bg-[#0f9f9a] px-3 py-1.5 text-[11px] font-extrabold text-white active:scale-95">Pasang</button>
      <button type="button" onClick={onDismiss} aria-label="Tutup" className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted,#475569)] active:scale-95"><X className="w-4 h-4" /></button>
    </div>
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
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installDismissed, setInstallDismissed] = useState(() => localStorage.getItem('gudangai_install_dismissed') === '1');
  const [pendingCount, setPendingCount] = useState(() => getPendingQueue().length);
  const [unreadNotifications, setUnreadNotifications] = useState(() => unreadNotificationCount());
  const autoSyncRunningRef = useRef(false);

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

  useEffect(() => {
    if (installDismissed) return;
    const onBeforeInstall = (event) => { event.preventDefault(); setInstallPrompt(event); };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [installDismissed]);

  const installApp = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => null);
    setInstallPrompt(null);
  };

  const dismissInstall = () => {
    localStorage.setItem('gudangai_install_dismissed', '1');
    setInstallDismissed(true);
    setInstallPrompt(null);
  };

  const { user, loading, authStatus } = useAuth();
  const [tab, setTab] = useState('dashboard');
  const [pageKey, setPageKey] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState({ state: 'checking' });
  const tabRef = useRef('dashboard');
  const { online, apiOk, hasUrl, status, message, lastCheck, syncing, checkHealth } = useConnection({ pollMs: 90000 });
  useBootstrap();

  useEffect(() => {
    const runAutoSync = async () => {
      if (!user || autoSyncRunningRef.current || !navigator.onLine) return;
      const pending = getPendingQueue();
      const ids = pending.filter((entry) => entry.autoSendRequested)
        .flatMap((entry) => (entry.items || []).map((item) => String(item.clientItemId || '')).filter(Boolean));
      if (!ids.length) return;
      autoSyncRunningRef.current = true;
      publishAutoSyncStatus({ state: 'started', count: ids.length });
      try {
        const claimed = await claimPendingAutoSend(ids);
        if (!claimed.length) {
          publishAutoSyncStatus({ state: 'completed', result: { synced: 0, failed: 0, skipped: true, reason: 'handoff-already-claimed' } });
          return;
        }
        const result = await syncPendingQueue({ clientItemIds: claimed });
        publishAutoSyncStatus({ state: 'completed', result });
      } catch (error) {
        publishAutoSyncStatus({ state: 'failed', error: error?.message || 'Sinkronisasi otomatis gagal.' });
      } finally {
        autoSyncRunningRef.current = false;
        setPendingCount(getPendingQueue().length);
      }
    };
    const onQueue = () => { setPendingCount(getPendingQueue().length); void runAutoSync(); };
    const onOnline = () => { void runAutoSync(); };
    window.addEventListener('gudangai-queue-changed', onQueue);
    window.addEventListener('online', onOnline);
    void runAutoSync();
    return () => {
      window.removeEventListener('gudangai-queue-changed', onQueue);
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

  const goTab = (id) => {
    if (tabRef.current === id) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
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
      if (moreOpen) {
        setMoreOpen(false);
        return true;
      }
      if (tabRef.current !== 'dashboard') {
        goTab('dashboard');
        return true;
      }
      return false;
    },
    onExitPrompt: () => window.dispatchEvent(new CustomEvent(BACK_EXIT_PROMPT_EVENT)),
  }), [moreOpen]);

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
    case 'po': page = <POPage onNavigate={goTab} />; break;
    case 'ai': page = <AIAssistantPage onNavigate={goTab} />; break;
    case 'riwayat': page = <RiwayatPage onNavigate={goTab} />; break;
    case 'settings': page = <SettingsPage onNavigate={goTab} />; break;
    case 'notifications': page = <NotificationsPage />; break;
    case 'sync': page = <SyncQueuePage onBack={() => goTab('settings')} onNavigate={goTab} />; break;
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

  const navTab = MORE_IDS.has(tab) ? 'more' : tab;

  return (
    <div className="app-shell min-h-screen text-[var(--text-main,#10232b)]">
      <div className="app-bg" aria-hidden="true" />
      <AppHeader user={user} onOpenSettings={() => goTab('settings')} onOpenNotifications={() => goTab('notifications')} onSwitchWarehouse={onSwitchWarehouse} unreadNotifications={unreadNotifications} online={online} hasUrl={hasUrl} status={status} onRefresh={() => Promise.allSettled([checkHealth({ quiet: false }), getDashboardData()])} />
      <ConnBanner hasUrl={hasUrl} status={status} message={message} />
      <InstallBanner installPrompt={installPrompt} onInstall={installApp} onDismiss={dismissInstall} />
      <main data-ui-page={tab} className="page-content app-content w-full max-w-none mx-0 min-h-0 px-3 pb-6 pt-1">
        <div key={pageKey} className="animate-page-in">
          <ErrorBoundary>
            <Suspense fallback={<div className="flex justify-center py-20"><Loader2 className="w-7 h-7 text-cyan-500 animate-spin" /></div>}>
              {page}
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>

      <nav className="nav-bar fixed bottom-0 left-0 right-0 z-40">
        <div className="nav-bar-inner flex items-end justify-between max-w-none mx-auto px-1">
          {MAIN_TABS.map((t) => {
            const Icon = t.icon;
            const isActive = navTab === t.id;
            if (t.fab) {
              return (
                <button key={t.id} type="button" onClick={() => goTab(t.id)} aria-current={isActive ? 'page' : undefined} aria-label="Input barang" className="nav-fab flex-1 flex flex-col items-center relative min-w-0">
                  <span className={`nav-fab-btn ${isActive ? 'is-active' : ''}`} aria-hidden="true"><Icon className="w-6 h-6" strokeWidth={2.4} /></span>
                  <span className={`nav-label ${isActive ? 'is-active' : 'is-inactive'}`}>{t.label}</span>
                </button>
              );
            }
            const onClick = t.id === 'more' ? () => setMoreOpen(true) : () => goTab(t.id);
            return (
              <button key={t.id} type="button" onClick={onClick} aria-current={isActive ? 'page' : undefined} className={`nav-btn flex-1 flex flex-col items-center pt-2 pb-2 relative min-w-0 ${isActive ? 'is-active' : 'is-inactive'}`}>
                <div className={`nav-icon-wrap p-1 rounded-xl ${isActive ? t.chip : ''}`}><Icon className="w-[22px] h-[22px]" strokeWidth={isActive ? 2.5 : 2.15} /></div>
                <span className={`nav-label ${isActive ? 'is-active' : 'is-inactive'}`}>{t.label}</span>
                {t.id === 'more' && pendingCount > 0 && <span className="nav-badge">{pendingCount > 99 ? '99+' : pendingCount}</span>}
                {isActive && t.id !== 'more' && <span className="nav-underline absolute bottom-1 left-1/2 -translate-x-1/2 w-6 h-[3px] rounded-full" />}
              </button>
            );
          })}
        </div>
      </nav>
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} onNavigate={goTab} activeId={tab} pendingCount={pendingCount} unreadNotifications={unreadNotifications} />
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
      onExitPrompt: () => window.dispatchEvent(new CustomEvent(BACK_EXIT_PROMPT_EVENT)),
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
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let timer;
    const showNotice = () => {
      setVisible(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setVisible(false), 1800);
    };
    window.addEventListener(BACK_EXIT_PROMPT_EVENT, showNotice);
    return () => {
      window.removeEventListener(BACK_EXIT_PROMPT_EVENT, showNotice);
      window.clearTimeout(timer);
    };
  }, []);

  if (!visible) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 z-[100] -translate-x-1/2 rounded-full border border-slate-700 bg-slate-950 px-4 py-3 text-center text-xs font-bold text-white shadow-2xl"
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 5.5rem)' }}
    >
      Tekan kembali sekali lagi untuk keluar
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <>
          <WarehouseGate />
          <BackExitNotice />
        </>
      </AuthProvider>
    </ThemeProvider>
  );
}
