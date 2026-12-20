import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MutationRecommendationCard from './MutationRecommendationCard';

const item = {
  fromEntity: 'PT', toEntity: 'CV', fromKode: 'PT-001', toKode: 'CV-001',
  nama: 'Ayam Fillet', satuan: 'Pack', fromStock: 18, fromMinimum: 10,
  toStock: 2, toMinimum: 10, suggestedQty: 8,
  reason: 'CV berada di bawah minimum; PT memiliki surplus.',
  stockReadAt: '2026-12-17T02:00:00.000Z',
};

afterEach(cleanup);

describe('MutationRecommendationCard', () => {
  it('saves an adjusted quantity and operator note through the draft callback only', async () => {
    const onSaveDraft = vi.fn().mockResolvedValue(true);
    render(<MutationRecommendationCard item={item} onSaveDraft={onSaveDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Siapkan Mutasi/i }));
    expect(screen.getByRole('dialog', { name: /Keranjang Validasi Mutasi/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Jumlah mutasi/i), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText(/Catatan \/ alasan/i), { target: { value: 'Pemenuhan stok kritis' } });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Draft Supabase/i }));
    await waitFor(() => expect(onSaveDraft).toHaveBeenCalledWith(expect.objectContaining({
      suggestedQty: 6, reason: 'Pemenuhan stok kritis', alasan: 'Pemenuhan stok kritis',
    })));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('uses sourceReadAt as the fallback and forwards it as stockReadAt', async () => {
    const onSaveDraft = vi.fn().mockResolvedValue({ ok: true });
    render(<MutationRecommendationCard item={{ ...item, stockReadAt: '', sourceReadAt: '2026-12-17T03:00:00.000Z' }} onSaveDraft={onSaveDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Siapkan Mutasi/i }));
    fireEvent.click(screen.getByRole('button', { name: /Simpan Draft Supabase/i }));
    await waitFor(() => expect(onSaveDraft).toHaveBeenCalledWith(expect.objectContaining({
      stockReadAt: '2026-12-17T03:00:00.000Z',
    })));
  });

  it('shows a structured save error inside the modal and keeps it open', async () => {
    const onSaveDraft = vi.fn().mockResolvedValue({ ok: false, error: 'Supabase menolak draft.' });
    render(<MutationRecommendationCard item={item} onSaveDraft={onSaveDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Siapkan Mutasi/i }));
    fireEvent.click(screen.getByRole('button', { name: /Simpan Draft Supabase/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Supabase menolak draft.');
    expect(screen.getByRole('dialog', { name: /Keranjang Validasi Mutasi/i })).toBeInTheDocument();
  });

  it('blocks quantities above the source surplus and destination deficit', async () => {
    const onSaveDraft = vi.fn().mockResolvedValue(true);
    render(<MutationRecommendationCard item={item} onSaveDraft={onSaveDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Siapkan Mutasi/i }));
    fireEvent.change(screen.getByLabelText(/Jumlah mutasi/i), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Draft Supabase/i }));
    expect(await screen.findByText(/melebihi surplus aman/i)).toBeInTheDocument();
    expect(onSaveDraft).not.toHaveBeenCalled();
  });

  it('requires a valid stock-read timestamp before staging', async () => {
    const onSaveDraft = vi.fn();
    render(<MutationRecommendationCard item={{ ...item, stockReadAt: 'invalid' }} onSaveDraft={onSaveDraft} />);
    fireEvent.click(screen.getByRole('button', { name: /Simpan Draft/i }));
    expect(await screen.findByText(/pembacaan stok live tidak valid/i)).toBeInTheDocument();
    expect(onSaveDraft).not.toHaveBeenCalled();
  });
});
