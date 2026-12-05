import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, CheckCheck, Circle, Clock3, Inbox, ArrowUpRight, Check, ChevronRight } from 'lucide-react';
import { getNotifications, markNotificationRead, markNotificationsRead, unreadNotificationCount } from '../data/api';

function formatTime(value) {
  const timestamp = Number(value) || Date.parse(value || '');
  if (!Number.isFinite(timestamp)) return 'Waktu tidak diketahui';
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(timestamp));
}

const VALID_TABS = new Set(['dashboard', 'input', 'stok', 'po', 'ai', 'riwayat', 'settings', 'notifications', 'sync']);

function resolveNotificationTab(notification) {
  const action = notification?.action || notification?.navigation || notification?.destination || {};
  const explicit = typeof action === 'string' ? action : (action.tab || action.page || action.route);
  if (explicit && VALID_TABS.has(String(explicit))) return String(explicit);

  // Legacy notifications lack action metadata; use conservative keyword routing.
  const text = [notification?.type, notification?.title, notification?.body, notification?.message]
    .filter(Boolean).join(' ').toLowerCase();
  if (/sinkron|sync|antrian|antrean|queue|perlu dilanjutkan|masuk antrian|masuk antrean/.test(text)) return 'sync';
  if (/riwayat|transaksi|barang masuk|barang keluar|barang rusak|hasil pengiriman/.test(text)) return 'riwayat';
  if (/stok|stock|persediaan|kritis|waspada|aman/.test(text)) return 'stok';
  if (/purchase order|\bpo\b|kedatangan|pembelian/.test(text)) return 'po';
  if (/koneksi|sistem operasional|status sistem|pengaturan/.test(text)) return 'settings';
  return null;
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState(() => getNotifications());
  const [unread, setUnread] = useState(() => unreadNotificationCount());
  const [filter, setFilter] = useState('all');

  const refresh = useCallback(() => {
    const current = getNotifications();
    setNotifications(current);
    setUnread(unreadNotificationCount());
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener('gudangai-notification', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('gudangai-notification', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [refresh]);

  const markAllRead = () => {
    if (unread === 0) return;
    markNotificationsRead();
    refresh();
  };

  const openNotification = (notification) => {
    markNotificationRead(notification.id);
    refresh();
    const tab = resolveNotificationTab(notification);
    if (tab && tab !== 'notifications') {
      window.dispatchEvent(new CustomEvent('gudangai-navigate', {
        detail: { tab, notificationId: notification.id, action: notification.action || notification.navigation || notification.destination || null },
      }));
    }
  };

  const visibleNotifications = useMemo(
    () => filter === 'unread' ? notifications.filter((n) => !n.read) : notifications,
    [notifications, filter],
  );

  return (
    <section className="notifications-page pb-28 space-y-4" aria-label="Notifikasi">
      <header className="flex items-center gap-2">
        <span className="page-title-icon"><Bell className="w-5 h-5" aria-hidden="true" /></span>
        <h1 className="text-xl font-extrabold text-[var(--text-main)]">Notifikasi</h1>
      </header>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 flex items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-cyan-500/15 text-cyan-500 flex items-center justify-center"><Inbox className="w-5 h-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-[var(--text-main)]">Ringkasan</p>
          <p className="text-sm text-[var(--text-muted)]">{notifications.length} notifikasi · {unread} belum dibaca</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter notifikasi">
        <button type="button" onClick={() => setFilter('all')} aria-pressed={filter === 'all'} className="min-h-11 rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold text-[var(--text-main)] bg-[var(--bg-elevated)]" style={filter === 'all' ? { borderColor: 'var(--accent, #06b6d4)', boxShadow: 'inset 0 0 0 1px var(--accent, #06b6d4)' } : undefined}>Semua ({notifications.length})</button>
        <button type="button" onClick={() => setFilter('unread')} aria-pressed={filter === 'unread'} className="min-h-11 rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold text-[var(--text-main)] bg-[var(--bg-elevated)]" style={filter === 'unread' ? { borderColor: 'var(--accent, #06b6d4)', boxShadow: 'inset 0 0 0 1px var(--accent, #06b6d4)' } : undefined}>Belum dibaca ({unread})</button>
      </div>

      {unread > 0 && (
        <button
          type="button"
          onClick={markAllRead}
          aria-label={`Tandai semua sudah dibaca, ${unread} notifikasi`}
          className="w-full min-h-[76px] rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 flex items-center gap-3 text-left transition active:scale-[0.99] hover:border-cyan-500/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-500"
        >
          <span className="w-11 h-11 shrink-0 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
            <CheckCheck className="w-5 h-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold text-[var(--text-main)]">Tandai semua sudah dibaca</span>
            <span className="block mt-0.5 text-sm text-[var(--text-muted)]">{unread} notifikasi belum dibaca</span>
          </span>
          <ChevronRight className="w-5 h-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        </button>
      )}

      {visibleNotifications.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-elevated)] p-8 text-center">
          <Bell className="w-9 h-9 mx-auto text-[var(--text-muted)] opacity-60" aria-hidden="true" />
          <p className="mt-3 font-bold text-[var(--text-main)]">{notifications.length === 0 ? 'Belum ada notifikasi' : 'Semua notifikasi sudah dibaca'}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleNotifications.map((notification) => {
            const tab = resolveNotificationTab(notification);
            const canNavigate = !!tab && tab !== 'notifications';
            return (
              <button key={notification.id} type="button" onClick={() => openNotification(notification)} aria-label={`Buka notifikasi: ${notification.title || 'Notifikasi GudangAI'}`} className={`w-full text-left rounded-2xl border border-[var(--border)] p-3.5 flex gap-3 transition active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-500 ${notification.read ? 'bg-[var(--bg-elevated)]' : 'bg-cyan-500/5'}`}>
                <span className="mt-0.5 w-9 h-9 shrink-0 rounded-xl bg-[var(--bg-muted)] flex items-center justify-center text-cyan-500"><Bell className="w-4 h-4" aria-hidden="true" /></span>
                <span className="min-w-0 flex-1 block">
                  <span className="flex items-start gap-2"><span className="font-bold text-sm text-[var(--text-main)] flex-1">{notification.title || 'Notifikasi GudangAI'}</span>{!notification.read ? <Circle className="w-2.5 h-2.5 mt-1 shrink-0 fill-cyan-500 text-cyan-500" aria-label="Belum dibaca" /> : <Check className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--text-muted)]" aria-label="Sudah dibaca" />}</span>
                  <span className="mt-1 block text-sm text-[var(--text-muted)] whitespace-pre-wrap break-words">{notification.body || notification.message || 'Informasi terbaru.'}</span>
                  <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]"><span className="inline-flex items-center gap-1"><Clock3 className="w-3 h-3" aria-hidden="true" />{formatTime(notification.at || notification.createdAt)}</span>{canNavigate && <span className="inline-flex items-center gap-1 font-semibold text-cyan-600 dark:text-cyan-400"><ArrowUpRight className="w-3 h-3" aria-hidden="true" />Buka {tab === 'sync' ? 'Sinkronisasi' : tab === 'riwayat' ? 'Riwayat' : tab === 'stok' ? 'Stok' : tab === 'po' ? 'PO' : tab === 'settings' ? 'Pengaturan' : 'halaman terkait'}</span>}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
