import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import NotificationsPage from '../NotificationsPage';

const api = vi.hoisted(() => ({
  getNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markNotificationsRead: vi.fn(),
  unreadNotificationCount: vi.fn(),
}));
vi.mock('../../data/api', () => api);

beforeEach(() => {
  vi.clearAllMocks();
  api.getNotifications.mockReturnValue([
    { id: 'n-sync', title: 'Sinkronisasi perlu dilanjutkan', body: '2 item di antrean', type: 'warning', read: false, at: 1760000000000 },
    { id: 'n-general', title: 'Info GudangAI', body: 'Informasi umum', type: 'info', read: true, at: 1760000000000 },
  ]);
  api.unreadNotificationCount.mockReturnValue(1);
});
afterEach(() => cleanup());

describe('Notification Center interactions', () => {
  it('marks a notification read and routes sync notification', () => {
    const spy = vi.spyOn(window, 'dispatchEvent');
    render(<NotificationsPage />);
    fireEvent.click(screen.getByRole('button', { name: /Buka notifikasi: Sinkronisasi perlu dilanjutkan/i }));
    expect(api.markNotificationRead).toHaveBeenCalledWith('n-sync');
    expect(spy.mock.calls.some(([event]) => event.type === 'gudangai-navigate' && event.detail.tab === 'sync')).toBe(true);
    spy.mockRestore();
  });
  it('marks generic notification read without dispatching route', () => {
    const spy = vi.spyOn(window, 'dispatchEvent');
    render(<NotificationsPage />);
    fireEvent.click(screen.getByRole('button', { name: /Buka notifikasi: Info GudangAI/i }));
    expect(api.markNotificationRead).toHaveBeenCalledWith('n-general');
    expect(spy.mock.calls.some(([event]) => event.type === 'gudangai-navigate')).toBe(false);
    spy.mockRestore();
  });
  it('marks all unread notifications with the bulk action card', () => {
    render(<NotificationsPage />);
    fireEvent.click(screen.getByRole('button', { name: /Tandai semua sudah dibaca, 1 notifikasi/i }));
    expect(api.markNotificationsRead).toHaveBeenCalledTimes(1);
    expect(api.getNotifications).toHaveBeenCalled();
  });
  it('keeps the bulk action hidden when there are no unread notifications', () => {
    api.unreadNotificationCount.mockReturnValue(0);
    render(<NotificationsPage />);
    expect(screen.queryByRole('button', { name: /Tandai semua sudah dibaca/i })).not.toBeInTheDocument();
  });
  it('filters unread notifications', () => {
    render(<NotificationsPage />);
    fireEvent.click(screen.getByRole('button', { name: /Belum dibaca \(1\)/i }));
    expect(screen.getByText('Sinkronisasi perlu dilanjutkan')).toBeInTheDocument();
    expect(screen.queryByText('Info GudangAI')).not.toBeInTheDocument();
  });
});
