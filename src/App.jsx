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

function AppHeader({ user, tab, onOpenSettings, onOpenNotifications, unreadNotifications, online, hasUrl, status, syncing, sheetLabel, onRefresh }) {
  const [refreshing, setRefreshing] = useState(false);
  const [clock, setClock] = useState(() => formatHeaderClock());
  const photo = (user?.photo && String(user.photo).length > 40) ? user.photo : DEFAULT_PROFILE_PHOTO;
  const connected = hasUrl && online && status !== 'offline' && status !== 'error';
  const onSwitchWarehouse = arguments[0]?.onSwitchWarehouse;

  useEffect(() => {
    const tick = () => setClock(formatHeaderClock());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try { await onRefresh?.(); } finally { setRefreshing(false); }
  };

  return (
    <header className="app-top-header">
      <div className="app-header-card w-full max-w-none mx-0 rounded-none border px-3 py-2 backdrop-blur-md shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <button type="button" onClick={onOpenSettings} className="shrink-0 relative rounded-xl overflow-hidden ring-2 ring-cyan-500/30 active:scale-95 transition" aria-label="Profil — ganti foto di Atur" title="Ganti foto di Pengaturan">
            <img src={photo} alt={user?.name || 'Profil'} className="w-10 h-10 object-cover block" onError={(e) => { e.currentTarget.src = DEFAULT_PROFILE_PHOTO; }} />
            <span className={`absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[var(--bg-elevated,#fff)] ${connected ? 'bg-emerald-500' : 'bg-amber-400'}`} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-[13px] font-black tracking-[0.04em] text-[var(--text-main,#0f172a)] truncate leading-tight">
              GUDANG69_PRODIS
            </h1>
            <p className="mt-0.5 text-[10px] font-semibold text-[var(--text-muted,#475569)] truncate leading-tight app-header-clock" aria-live="off">
              {clock}
            </p>
          </div>
          <button type="button" onClick={onSwitchWarehouse} className="shrink-0 w-10 h-10 rounded-xl bg-[var(--bg-muted,#f8fafc)] border border-[var(--border,#e2e8f0)] flex items-center justify-center active:scale-95" aria-label="Ganti area gudang" title="Ganti area gudang"><ArrowLeftRight className="w-4 h-4 text-[var(--text-muted,#475569)]" /></button>
          <button type="button" onClick={onOpenNotifications} className="shrink-0 relative w-10 h-10 rounded-xl bg-[var(--bg-muted,#f8fafc)] border border-[var(--border,#e2e8f0)] flex items-center justify-center active:scale-95" aria-label={unreadNotifications > 0 ? `Notifikasi, ${unreadNotifications} belum dibaca` : 'Pusat notifikasi'} title="Pusat notifikasi">
            <Bell className="w-4 h-4 text-[var(--text-muted,#475569)]" />
            {unreadNotifications > 0 && <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black leading-[17px] text-center">{unreadNotifications > 99 ? '99+' : unreadNotifications}</span>}
          </button>
          <button type="button" onClick={handleRefresh} disabled={refreshing} className="shrink-0 w-10 h-10 rounded-xl bg-[var(--bg-muted,#f8fafc)] border border-[var(--border,#e2e8f0)] flex items-center justify-center active:scale-95 disabled:opacity-60" aria-label="Muat ulang data" title="Muat ulang">
            <RefreshCw className={`w-3.5 h-3.5 text-[var(--text-muted,#475569)] ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>
    </header>
  );
}
