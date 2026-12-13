import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import BackWarehouseApp from '../BackWarehouseApp';

const api = vi.hoisted(() => ({
  health: vi.fn(),
  getSourceMetadata: vi.fn(),
  getAllStock: vi.fn(),
  getDashboardData: vi.fn(),
  getTransactionHistory: vi.fn(),
  submitTransaction: vi.fn(),
}));

vi.mock('../../data/backApi.js', () => ({
  createBackApi: () => api,
}));

const stock = [
  { kode: 'CV-0001', nama: 'Ayam Fillet', entitas: 'CV', akhir: 10, satuan: 'kg', aman: 3, status: 'AMAN' },
  { kode: 'PT-0002', nama: 'Kentang Beku', entitas: 'PT', akhir: 4, satuan: 'kg', aman: 5, status: 'DI_BAWAH_AMAN' },
];

async function openTransaction() {
  render(<BackWarehouseApp onBack={vi.fn()} />);
  await screen.findByText('GUDANG BELAKANG');
  fireEvent.click(screen.getByRole('button', { name: /Transaksi/i }));
  await screen.findByRole('heading', { name: /Input transaksi/i });
}

async function addChicken(qty = '2') {
  fireEvent.change(screen.getByRole('searchbox', { name: /Cari barang/i }), { target: { value: 'Ayam' } });
  fireEvent.click(await screen.findByRole('button', { name: /Tambah Ayam Fillet/i }));
  fireEvent.change(screen.getByRole('textbox', { name: /Jumlah Ayam Fillet/i }), { target: { value: qty } });
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  api.health.mockResolvedValue({ success: true, data: { serverTime: '2026-12-01T08:00:00+07:00' } });
  api.getSourceMetadata.mockResolvedValue({ success: true, data: {} });
  api.getAllStock.mockResolvedValue({ success: true, items: stock, sourceReadAt: '2026-12-01T08:00:00+07:00' });
  api.getDashboardData.mockResolvedValue({ success: true, data: {} });
  api.getTransactionHistory.mockResolvedValue({ success: true, items: [] });
  api.submitTransaction.mockResolvedValue({ success: true, status: 'APPLIED', transactionId: 'back-tx-1' });
});

afterEach(() => cleanup());

describe('BackWarehouseApp transaction flow', () => {
  it('shows the lightweight Rubee FAB in the back warehouse operational shell', async () => {
    render(<BackWarehouseApp onBack={vi.fn()} />);
    await screen.findByText('GUDANG BELAKANG');
    expect(screen.getByRole('button', { name: 'Buka Rubee Voice AI' })).toBeInTheDocument();
  });

  it('shows separate Masuk, Keluar, and Rusak transaction modes', async () => {
    await openTransaction();
    expect(screen.getByRole('button', { name: /^Masuk/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Keluar/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Rusak/ })).toBeInTheDocument();
  });

  it('shows item code, name, remaining stock, and requires the operator to set quantity', async () => {
    await openTransaction();
    fireEvent.change(screen.getByRole('searchbox', { name: /Cari barang/i }), { target: { value: 'Ayam' } });
    const result = await screen.findByRole('button', { name: /Tambah Ayam Fillet/i });
    expect(result).toHaveTextContent('CV-0001');
    expect(result).toHaveTextContent('Stok 10 kg');
    fireEvent.click(result);

    expect(screen.getByRole('textbox', { name: /Jumlah Ayam Fillet/i })).toHaveValue('');
    expect(screen.getByText(/Sisa stok entitas CV: 10 kg/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tinjau transaksi/i })).toBeDisabled();

    fireEvent.change(screen.getByRole('textbox', { name: /Jumlah Ayam Fillet/i }), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: /Tinjau transaksi/i }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Sisa stok: 10 kg');
    expect(screen.getByRole('dialog')).toHaveTextContent('CV-0001');
    expect(screen.getByRole('dialog')).toHaveTextContent('Ayam Fillet');
  });

  it('submits a confirmed BACK transaction with a stable idempotency ID and BACK-only items', async () => {
    await openTransaction();
    fireEvent.click(screen.getByRole('button', { name: /^Masuk/ }));
    await addChicken('2');
    fireEvent.click(screen.getByRole('button', { name: /Tinjau transaksi/i }));
    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi & kirim/i }));

    await waitFor(() => expect(api.submitTransaction).toHaveBeenCalledTimes(1));
    const payload = api.submitTransaction.mock.calls[0][0];
    expect(payload).toMatchObject({
      type: 'MASUK',
      entity: 'CV',
      items: [expect.objectContaining({ kode: 'CV-0001', qty: 2 })],
    });
    expect(payload.clientTxId).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
    expect(screen.getByText(/Transaksi berhasil dikirim/i)).toBeInTheDocument();
  });


  it('accepts comma decimals and sends a numeric quantity to BACK', async () => {
    await openTransaction();
    fireEvent.click(screen.getByRole('button', { name: /^Masuk/ }));
    await addChicken('1,5');
    fireEvent.click(screen.getByRole('button', { name: /Tinjau transaksi/i }));
    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi & kirim/i }));

    await waitFor(() => expect(api.submitTransaction).toHaveBeenCalledTimes(1));
    expect(api.submitTransaction.mock.calls[0][0].items[0].qty).toBe(1.5);
  });

  it('blocks Keluar quantities above the latest BACK stock balance', async () => {
    await openTransaction();
    fireEvent.click(screen.getByRole('button', { name: /^Keluar/ }));
    await addChicken('11');
    expect(screen.getByText(/melebihi stok tersedia/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tinjau transaksi/i })).toBeDisabled();
    expect(api.submitTransaction).not.toHaveBeenCalled();
  });

  it('keeps the draft when the BACK write gate is disabled', async () => {
    api.submitTransaction.mockRejectedValueOnce(Object.assign(new Error('Transaksi tulis BACK dinonaktifkan.'), { code: 'BACK_WRITES_DISABLED' }));
    await openTransaction();
    fireEvent.click(screen.getByRole('button', { name: /^Masuk/ }));
    await addChicken('1');
    fireEvent.click(screen.getByRole('button', { name: /Tinjau transaksi/i }));
    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi & kirim/i }));

    await waitFor(() => expect(screen.getByText(/dinonaktifkan/i)).toBeInTheDocument());
    expect(screen.getByText(/Keranjang \(1\)/i)).toBeInTheDocument();
    expect(api.submitTransaction).toHaveBeenCalledTimes(1);
  });

  it('blocks the 36th item in a single BACK transaction', async () => {
    const manyItems = Array.from({ length: 36 }, (_, index) => ({
      kode: 'CV-' + String(index + 1).padStart(4, '0'),
      nama: 'Barang ' + (index + 1),
      entitas: 'CV',
      akhir: 100,
      satuan: 'kg',
      status: 'AMAN',
    }));
    api.getAllStock.mockResolvedValue({ success: true, items: manyItems });
    await openTransaction();
    fireEvent.click(screen.getByRole('button', { name: /^Masuk/ }));
    const search = screen.getByRole('searchbox', { name: /Cari barang/i });

    for (let index = 1; index <= 36; index += 1) {
      const code = 'CV-' + String(index).padStart(4, '0');
      fireEvent.change(search, { target: { value: code } });
      fireEvent.click(await screen.findByRole('button', { name: 'Tambah Barang ' + index }));
    }

    expect(screen.getByText('Keranjang (35)')).toBeInTheDocument();
    expect(screen.getByText(/Satu transaksi dapat memuat maksimal 35 item/i)).toBeInTheDocument();
  }, 15000);

  it('reuses the same clientTxId when retrying an unchanged failed payload', async () => {
    api.submitTransaction.mockRejectedValueOnce(Object.assign(new Error('Gateway timeout'), { code: 'BACK_TIMEOUT' }));
    await openTransaction();
    fireEvent.click(screen.getByRole('button', { name: /^Masuk/ }));
    await addChicken('1');
    fireEvent.click(screen.getByRole('button', { name: /Tinjau transaksi/i }));
    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi & kirim/i }));
    await waitFor(() => expect(screen.getByText('Gateway timeout')).toBeInTheDocument());
    const firstId = api.submitTransaction.mock.calls[0][0].clientTxId;

    fireEvent.click(screen.getByRole('button', { name: /^Masuk/ }));
    fireEvent.click(screen.getByRole('button', { name: /Tinjau transaksi/i }));
    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi & kirim/i }));
    await waitFor(() => expect(api.submitTransaction).toHaveBeenCalledTimes(2));
    expect(api.submitTransaction.mock.calls[1][0].clientTxId).toBe(firstId);
  });

  it('rotates clientTxId when an operator edits a failed transaction payload', async () => {
    api.submitTransaction.mockRejectedValueOnce(Object.assign(new Error('Gateway timeout'), { code: 'BACK_TIMEOUT' }));
    await openTransaction();
    fireEvent.click(screen.getByRole('button', { name: /^Masuk/ }));
    await addChicken('1');
    fireEvent.click(screen.getByRole('button', { name: /Tinjau transaksi/i }));
    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi & kirim/i }));
    await waitFor(() => expect(screen.getByText('Gateway timeout')).toBeInTheDocument());
    const firstId = api.submitTransaction.mock.calls[0][0].clientTxId;

    fireEvent.change(screen.getByRole('textbox', { name: /Jumlah Ayam Fillet/i }), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Tinjau transaksi/i }));
    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi & kirim/i }));
    await waitFor(() => expect(api.submitTransaction).toHaveBeenCalledTimes(2));
    expect(api.submitTransaction.mock.calls[1][0].clientTxId).not.toBe(firstId);
  });
});
