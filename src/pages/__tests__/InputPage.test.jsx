import React from 'react';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import InputPage from '../InputPage';

const api = vi.hoisted(() => ({
  submitBarangMasuk: vi.fn(),
  submitBarangKeluar: vi.fn(),
  submitBarangRusak: vi.fn(),
  fetchStock: vi.fn(async () => []),
  saveToHistory: vi.fn(),
  stagePendingTransaction: vi.fn(async ({ items }) => items.map((item) => item.clientItemId)),
  getPendingQueue: vi.fn(() => []),
  updatePendingItemStates: vi.fn(async () => ({ success: true })),
  removePendingByClientIds: vi.fn(async () => ({ success: true })),
  finishPendingTransaction: vi.fn(),
  pushNotification: vi.fn(),
  getNotifications: vi.fn(() => []),
  markNotificationsRead: vi.fn(),
  unreadNotificationCount: vi.fn(() => 0),
  callBackendAction: vi.fn(async (action) => action === 'getPendingAgentDrafts' ? { success:true, count:0, drafts:[] } : { success:true, status:'APPLIED' }),
}));
const pdf = vi.hoisted(() => ({
  extractTextFromPdf: vi.fn(),
  extractTextFromImage: vi.fn(),
  parseLinesFromText: vi.fn(() => []),
  validateItems: vi.fn(() => ({ matched: [], ambiguous: [], unmatched: [] })),
  applyStockAwareFallback: vi.fn(() => []),
  detectEntityFromText: vi.fn(() => null),
  scanBarcodeFromVideo: vi.fn(),
}));

vi.mock('../../data/api', () => api);
vi.mock('../../data/pdfValidate', () => pdf);
vi.mock('../../data/master', () => ({ searchMaster: vi.fn(() => []) }));
vi.mock('../../data/liveSearch', () => ({ searchLiveStock: vi.fn(() => []) }));
vi.mock('../../hooks/useBootstrapRevision', () => ({ useBootstrapRevision: vi.fn(() => 0) }));

function seedCart(items) {
  localStorage.setItem('gudangai_input_draft_v1', JSON.stringify({
    version: 1, entity: 'CV', txType: 'keluar', tanggal: '05/11/2026', cart: items, pdfReview: [],
  }));
}

function item(id, qty = 1) {
  return { kode: `K-${id}`, nama: `Barang ${id}`, satuan: 'Pack', qty, keterangan: '', clientItemId: id };
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  api.fetchStock.mockResolvedValue([]);
  api.getPendingQueue.mockReturnValue([]);
  api.callBackendAction.mockReset();
  api.callBackendAction.mockImplementation(async (action) => action === 'getPendingAgentDrafts' ? { success:true, count:0, drafts:[] } : { success:true, status:'APPLIED' });
  pdf.extractTextFromImage.mockReset();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('InputPage PR 1', () => {

  it('loads paired mutation drafts into Input and resolves only after explicit APPLIED approval', async () => {
    seedCart([]);
    const draft = { draftId: 'MUTASI-123', status: 'PENDING_APPROVAL', title: 'Mutasi CV → PT: Barang A (5 Pack)', reason: 'PT kritis, CV surplus', transactions: [
      { step: 1, entity: 'CV', type: 'Barang keluar', kodeBarang: 'CV-0001', nama: 'Barang A', qty: 5, satuan: 'Pack', keterangan: 'MUTASI KE PT' },
      { step: 2, entity: 'PT', type: 'Barang masuk', kodeBarang: 'WK-0001', nama: 'Barang A', qty: 5, satuan: 'Pack', keterangan: 'DARI CV' },
    ] };
    api.callBackendAction.mockImplementation(async (action) => {
      if (action === 'getPendingAgentDrafts') return { success: true, count: 1, drafts: [draft] };
      if (action === 'bulkTransaction') return { success: true, status: 'APPLIED', results: [{ success: true, status: 'APPLIED' }, { success: true, status: 'APPLIED' }] };
      if (action === 'resolveAgentDraft') return { success: true, status: 'APPLIED' };
      return { success: true };
    });
    const onNavigate = vi.fn();
    render(<InputPage onNavigate={onNavigate} />);
    const bell = screen.getByRole('button', { name: 'Notifikasi draft Agent' });
    await waitFor(() => expect(bell).toHaveTextContent('1'));
    fireEvent.click(bell);
    expect(await screen.findByText(/Mutasi CV\s*(?:→|->)\s*PT/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Muat ke Halaman Input' }));
    expect(await screen.findByRole('region', { name: 'Pemeriksaan draft mutasi' })).toBeInTheDocument();
    expect(screen.getByText('CV-0001 · Barang A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'KIRIM / APPROVE MUTASI' }));
    await waitFor(() => expect(api.callBackendAction).toHaveBeenCalledWith('resolveAgentDraft', { draftId: 'MUTASI-123', decision: 'APPROVED' }, 'POST'));
    expect(api.stagePendingTransaction).toHaveBeenCalledTimes(2);
    expect(api.stagePendingTransaction).toHaveBeenNthCalledWith(1, expect.objectContaining({
      type: 'barangKeluar',
      entity: 'CV',
      autoSend: false,
      items: [expect.objectContaining({
        kode: 'CV-0001',
        qty: 5,
        keterangan: expect.stringMatching(/mutasi/i),
      })],
    }));
    expect(api.stagePendingTransaction).toHaveBeenNthCalledWith(2, expect.objectContaining({
      type: 'barangMasuk',
      entity: 'PT',
      autoSend: true,
      items: [expect.objectContaining({
        kode: 'WK-0001',
        qty: 5,
        keterangan: expect.stringMatching(/mutasi/i),
      })],
    }));
    expect(api.callBackendAction.mock.calls.some(([action]) => action === 'bulkTransaction')).toBe(false);
    expect(onNavigate).toHaveBeenCalledWith('sync');
  });

  it('retries a partial mutation handoff without duplicating an already queued row', async () => {
    seedCart([]);
    const draft = { draftId: 'MUTASI-PARTIAL', status: 'PENDING_APPROVAL', title: 'Mutasi CV → PT: Barang A (5 Pack)', transactions: [
      { step: 1, entity: 'CV', type: 'Barang keluar', kodeBarang: 'CV-0001', nama: 'Barang A', qty: 5, satuan: 'Pack', keterangan: 'MUTASI KE PT' },
      { step: 2, entity: 'PT', type: 'Barang masuk', kodeBarang: 'WK-0001', nama: 'Barang A', qty: 5, satuan: 'Pack', keterangan: 'DARI CV' },
    ] };
    const queuedItems = [];
    let failSecondOnce = true;
    api.getPendingQueue.mockImplementation(() => queuedItems.length ? [{ items: [...queuedItems] }] : []);
    api.callBackendAction.mockImplementation(async (action) => action === 'getPendingAgentDrafts'
      ? { success: true, count: 1, drafts: [draft] }
      : { success: true, status: 'APPLIED' });
    api.stagePendingTransaction.mockImplementation(async ({ items }) => {
      const staged = items[0];
      if (staged.kode === 'WK-0001' && failSecondOnce) {
        failSecondOnce = false;
        throw new Error('Simulasi antrean kedua gagal');
      }
      queuedItems.push(staged);
      return [staged.clientItemId];
    });
    render(<InputPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Notifikasi draft Agent' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Muat ke Halaman Input' }));
    const approve = await screen.findByRole('button', { name: 'KIRIM / APPROVE MUTASI' });
    fireEvent.click(approve);
    await waitFor(() => expect(screen.getByText(/Simulasi antrean kedua gagal/)).toBeInTheDocument());
    expect(queuedItems).toHaveLength(1);
    fireEvent.click(approve);
    await waitFor(() => expect(api.callBackendAction).toHaveBeenCalledWith('resolveAgentDraft', { draftId: 'MUTASI-PARTIAL', decision: 'APPROVED' }, 'POST'));
    expect(api.stagePendingTransaction).toHaveBeenCalledTimes(3);
    expect(api.stagePendingTransaction.mock.calls.map(([payload]) => payload.items[0].kode)).toEqual(['CV-0001', 'WK-0001', 'WK-0001']);
    expect(queuedItems.map((item) => item.clientItemId)).toEqual([
      'AGENT-MUTASI-MUTASI-PARTIAL-1',
      'AGENT-MUTASI-MUTASI-PARTIAL-2',
    ]);
  });

  it('resolves a pending agent draft as REJECTED only after operator presses Tolak', async () => {
    seedCart([]);
    const draft = { draftId: 'MUTASI-REJECT', status: 'PENDING_APPROVAL', title: 'Mutasi uji', transactions: [] };
    api.callBackendAction.mockImplementation(async (action) => action === 'getPendingAgentDrafts'
      ? { success: true, count: 1, drafts: [draft] }
      : { success: true, status: 'APPLIED' });
    render(<InputPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Notifikasi draft Agent' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tolak' }));
    await waitFor(() => expect(api.callBackendAction).toHaveBeenCalledWith('resolveAgentDraft', { draftId: 'MUTASI-REJECT', decision: 'REJECTED' }, 'POST'));
  });

  it('melepas busy saat OCR foto gagal dan mengaktifkan semua tombol input', async () => {
    seedCart([]);
    pdf.extractTextFromImage.mockResolvedValue({ ok: false, error: 'OCR gagal' });
    const { container } = render(<InputPage />);
    fireEvent.change(container.querySelector('input[accept=\"image/*\"]'), { target: { files: [new File(['x'], 'foto.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(screen.getByText('OCR gagal')).toBeInTheDocument());
    for (const label of ['PDF', 'Foto', 'QR', 'Suara', 'Tempel']) expect(screen.getByRole('button', { name: label })).not.toBeDisabled();
  });
  it('memakai koma desimal dan menyimpan 1,5 sebagai 1.5', async () => {
    seedCart([item('one', 1)]);
    render(<InputPage />);
    const qty = screen.getByDisplayValue('1');
    fireEvent.change(qty, { target: { value: '1,5' } });
    fireEvent.blur(qty);
    await waitFor(() => expect(screen.getByDisplayValue('1.5')).toBeInTheDocument());
  });

  it('menyiapkan transaksi untuk antrean tanpa menulis ke backend atau membuat hasil akhir', async () => {
    seedCart([item('one'), item('two'), item('zero', 0)]);
    const onNavigate = vi.fn();
    render(<InputPage onNavigate={onNavigate} />);

    fireEvent.click(screen.getByRole('button', { name: /Kirim 2 item/i }));

    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('sync'));
    expect(api.stagePendingTransaction).toHaveBeenCalledWith(expect.objectContaining({
      type: 'barangKeluar', entity: 'CV', status: 'PENDING_REVIEW', autoSend: true,
      items: expect.arrayContaining([expect.objectContaining({ clientItemId: 'one' }), expect.objectContaining({ clientItemId: 'two' })]),
    }));
    expect(api.submitBarangMasuk).not.toHaveBeenCalled();
    expect(api.submitBarangKeluar).not.toHaveBeenCalled();
    expect(api.submitBarangRusak).not.toHaveBeenCalled();
    expect(api.saveToHistory).not.toHaveBeenCalled();
    expect(api.pushNotification).not.toHaveBeenCalled();
    expect(screen.getByText('Barang zero')).toBeInTheDocument();
    expect(screen.queryByText('Barang one')).not.toBeInTheDocument();
  });

  it('mengalihkan tanggung jawab ke Sinkronisasi setelah lima detik bila staging lokal tertahan', async () => {
    seedCart([item('slow-handoff')]);
    let resolveStage;
    api.stagePendingTransaction.mockReturnValueOnce(new Promise((resolve) => { resolveStage = resolve; }));
    const onNavigate = vi.fn();
    vi.useFakeTimers();
    render(<InputPage onNavigate={onNavigate} />);

    fireEvent.click(screen.getByRole('button', { name: /Kirim 1 item/i }));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(onNavigate).toHaveBeenCalledWith('sync');
    expect(screen.getByText(/Input melepas proses setelah 5 detik/)).toBeInTheDocument();

    await act(async () => { resolveStage(['slow-handoff']); });
    expect(api.stagePendingTransaction).toHaveBeenCalledWith(expect.objectContaining({ autoSend: true }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('mempertahankan keranjang dan tidak berpindah jika antrean gagal disimpan', async () => {
    seedCart([item('retry')]);
    api.stagePendingTransaction.mockRejectedValueOnce(new Error('Penyimpanan antrean gagal'));
    const onNavigate = vi.fn();
    render(<InputPage onNavigate={onNavigate} />);

    fireEvent.click(screen.getByRole('button', { name: /Kirim 1 item/i }));

    await waitFor(() => expect(screen.getByText(/Penyimpanan antrean gagal/)).toBeInTheDocument());
    expect(screen.getByText('Keranjang (1)')).toBeInTheDocument();
    expect(onNavigate).not.toHaveBeenCalled();
    expect(api.submitBarangKeluar).not.toHaveBeenCalled();
  });

  it('tidak mengantrekan keranjang yang seluruh jumlahnya nol', async () => {
    seedCart([item('zero-only', 0)]);
    render(<InputPage />);
    expect(screen.getByRole('button', { name: /Kirim 0 item/i })).toBeDisabled();
    expect(api.stagePendingTransaction).not.toHaveBeenCalled();
  });
});

