import { useState, useEffect, useRef, useCallback, Component, lazy, Suspense } from 'react';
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
  AlertTriangle, Loader2, RefreshCw, X, Bell, ArrowLeftRight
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
        <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
          <div className="max-w-md w-full bg-white rounded-2xl border border-rose-200 p-6 shadow-sm">
            <div className="flex items-center gap-3 mb-3">
              <AlertTriangle className="w-6 h-6 text-rose-500" />
              <h1 className="text-lg font-extrabold text-slate-900">Terjadi kesalahan</h1>
            </div>
            <p className="text-sm text-slate-600 mb-4 break-words">{this.state.message}</p>
            <button type="button" onClick={() => window.location.reload()} className="w-full py-3 rounded-xl bg-cyan-700 text-white text-sm font-bold">Muat ulang aplikasi</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
