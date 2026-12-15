import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./offlineStore', () => ({
  hydrateQueueBackup: vi.fn(),
  persistQueueBackup: vi.fn(async () => ({ ok: true })),
}));

const pair = {
  executionId: '00000000-0000-4000-8000-000000000003',
  transactionDate: '2026-12-15',
  sourceEntity: 'PT',
  targetEntity: 'CV',
  quantity: 8,
  sourceClientItemId: 'MUT-SRC-000000000003',
  targetClientItemId: 'MUT-DST-000000000003',
  sourceItem: { kode: 'PT-001', nama: 'Ayam Fillet', satuan: 'Pack' },
  targetItem: { kode: 'CV-001', nama: 'Ayam Fillet', satuan: 'Pack' },
};

describe('paired mutation outbox staging', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it('stores source OUT and target IN in one verified queue snapshot', async () => {
    const { stagePairedMutationQueue, getPendingQueue } = await import('./api');
    const result = await stagePairedMutationQueue(pair);
    const queue = getPendingQueue();
    expect(result).toMatchObject({ success: true, staged: 2, status: 'PENDING_REVIEW' });
    expect(queue).toHaveLength(2);
    expect(queue.map((entry) => [entry.type, entry.entity])).toEqual([
      ['barangKeluar', 'PT'],
      ['barangMasuk', 'CV'],
    ]);
    expect(queue.every((entry) => entry.status === 'PENDING_REVIEW')).toBe(true);
    expect(queue.every((entry) => entry.pairedMutationId === pair.executionId)).toBe(true);
  });

  it('is idempotent when both exact queue legs already exist', async () => {
    const { stagePairedMutationQueue, getPendingQueue } = await import('./api');
    await stagePairedMutationQueue(pair);
    const retry = await stagePairedMutationQueue(pair);
    expect(retry.success).toBe(true);
    expect(getPendingQueue()).toHaveLength(2);
  });

  it('fails closed when only one side of the pair already exists', async () => {
    const { stagePairedMutationQueue, getPendingQueue } = await import('./api');
    const oneSide = [{
      id: 'Q-MUT-' + pair.sourceClientItemId,
      transactionId: 'TX-' + pair.sourceClientItemId,
      status: 'PENDING_REVIEW',
      type: 'barangKeluar',
      entity: 'PT',
      items: [{
        kode: 'PT-001', nama: 'Ayam Fillet', satuan: 'Pack', qty: 8,
        clientItemId: pair.sourceClientItemId,
      }],
      tanggal: pair.transactionDate,
    }];
    localStorage.setItem('gudangai_queue', JSON.stringify(oneSide));
    await expect(stagePairedMutationQueue(pair)).rejects.toThrow(/hanya tersimpan sebagian/i);
    expect(getPendingQueue()).toHaveLength(1);
  });

  it('rejects invalid entities, quantities, dates and item identities before queue writes', async () => {
    const { stagePairedMutationQueue, getPendingQueue } = await import('./api');
    await expect(stagePairedMutationQueue({ ...pair, targetEntity: 'PT' })).rejects.toThrow(/CV ↔ PT/);
    await expect(stagePairedMutationQueue({ ...pair, quantity: 0 })).rejects.toThrow(/lebih dari nol/);
    await expect(stagePairedMutationQueue({ ...pair, transactionDate: '15-12-2026' })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(stagePairedMutationQueue({ ...pair, targetItem: { kode: '', nama: '', satuan: '' } })).rejects.toThrow(/Identitas barang tujuan/);
    expect(getPendingQueue()).toHaveLength(0);
  });
});
