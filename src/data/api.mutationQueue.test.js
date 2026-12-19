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


describe('retryUnwrittenPendingItem fail-closed reconciliation', () => {
  const pending = {
    clientItemId: 'QUEUE-RETRY-685-001', type: 'barangKeluar', entity: 'PT',
    kode: 'PT-0001', nama: 'Ayam Fillet', qty: 2, satuan: 'Pack', tanggal: '2026-12-19',
  };

  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  function mockFetchForReadback(readback, { failReadback = false } = {}) {
    const calls = [];
    vi.stubGlobal('fetch', vi.fn(async (input, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const url = new URL(String(input), 'https://gudangai.test');
      const body = method === 'POST' ? JSON.parse(init.body || '{}') : {};
      const action = method === 'GET' ? url.searchParams.get('action') : body.action;
      calls.push({ method, action, body });
      if (action === 'getTransactionStatus') {
        if (failReadback) throw new Error('network unavailable');
        return new Response(JSON.stringify(readback), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (action === 'addTransaction') {
        return new Response(JSON.stringify({ success: false, status: 'REJECTED', code: 'TEST_WRITE_REJECTED' }), { status: 200 });
      }
      throw new Error('Unexpected API action: ' + action);
    }));
    return calls;
  }

  it('does not write again when read-back confirms MATCHED/APPLIED', async () => {
    const matched = {
      success: true, status: 'APPLIED', transactionId: 'TX-' + pending.clientItemId,
      nonce: 'NC-' + pending.clientItemId, readBack: { matched: true },
    };
    const calls = mockFetchForReadback(matched);
    const { retryUnwrittenPendingItem } = await import('./api');
    const result = await retryUnwrittenPendingItem(pending);
    expect(result.success).toBe(true);
    expect(result.removed).toBe(true);
    expect(calls.filter((call) => call.action === 'addTransaction')).toHaveLength(0);
  });

  it('writes only after an explicit NOT_WRITTEN confirmation for the exact TX/nonce identity', async () => {
    const notWritten = {
      success: false, status: 'NOT_WRITTEN', confirmedNotWritten: true,
      transactionId: 'TX-' + pending.clientItemId, nonce: 'NC-' + pending.clientItemId,
      readBack: { matched: false },
    };
    const calls = mockFetchForReadback(notWritten);
    const { retryUnwrittenPendingItem } = await import('./api');
    await retryUnwrittenPendingItem(pending);
    const writes = calls.filter((call) => call.action === 'addTransaction');
    expect(writes).toHaveLength(1);
    expect(writes[0].body.transactionId).toBe('TX-' + pending.clientItemId);
    expect(writes[0].body.nonce).toBe('NC-' + pending.clientItemId);
  });

  it('holds UNKNOWN without issuing a write', async () => {
    const calls = mockFetchForReadback({ success: false, status: 'UNKNOWN', code: 'TRANSACTION_UNKNOWN' });
    const { retryUnwrittenPendingItem } = await import('./api');
    const result = await retryUnwrittenPendingItem(pending);
    expect(result.needsReconciliation).toBe(true);
    expect(result.writeSkipped).toBe(true);
    expect(calls.filter((call) => call.action === 'addTransaction')).toHaveLength(0);
  });

  it('holds READBACK_FAILED without issuing a write', async () => {
    const calls = mockFetchForReadback(null, { failReadback: true });
    const { retryUnwrittenPendingItem } = await import('./api');
    const result = await retryUnwrittenPendingItem(pending);
    expect(result.code).toBe('READBACK_FAILED');
    expect(result.writeSkipped).toBe(true);
    expect(calls.filter((call) => call.action === 'addTransaction')).toHaveLength(0);
  });

  it('holds OFFLINE without issuing a write', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const calls = mockFetchForReadback(null);
    const { retryUnwrittenPendingItem } = await import('./api');
    const result = await retryUnwrittenPendingItem(pending);
    expect(result.status).toBe('OFFLINE');
    expect(result.writeSkipped).toBe(true);
    expect(calls).toHaveLength(0);
  });
});
