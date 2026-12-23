import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./offlineStore', () => ({
  hydrateQueueBackup: vi.fn(),
  persistQueueBackup: vi.fn(async () => ({ ok: true })),
}));

vi.mock('./supabaseAuth', () => ({
  readStoredSession: vi.fn(() => ({ access_token: 'mock-supabase-token' })),
}));
vi.mock('./mutationDrafts', () => ({
  updateAgentMutationExecutionSide: vi.fn(async () => ({ success: true })),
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
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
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
    expect(queue.map((entry) => entry.items[0].mutationSide)).toEqual(['source', 'target']);
    expect(queue.every((entry) => entry.items[0].pairedMutationId === pair.executionId)).toBe(true);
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

  it('recovers a one-sided paired write by replaying the same pair ID and only the missing leg', async () => {
    const calls = [];
    let sourceApplied = false;
    let targetApplied = false;
    let executionCount = 0;
    vi.stubGlobal('fetch', vi.fn(async (input, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const url = new URL(String(input), 'https://gudangai.test');
      const body = method === 'POST' ? JSON.parse(init.body || '{}') : {};
      const action = method === 'GET' ? url.searchParams.get('action') : body.action;
      calls.push({ method, action, body });
      if (action === 'ping') return new Response(JSON.stringify({ success: true, status: 'OK', batchSupported: true }), { status: 200 });
      if (action === 'getTransactionStatus') {
        const transactionId = method === 'GET' ? url.searchParams.get('transactionId') : body.transactionId;
        const nonce = method === 'GET' ? url.searchParams.get('nonce') : body.nonce;
        const sheet = method === 'GET' ? url.searchParams.get('sheet') : body.sheet;
        const matched = transactionId === 'TX-' + pair.sourceClientItemId ? sourceApplied : targetApplied;
        return new Response(JSON.stringify(matched
          ? { success: true, status: 'APPLIED', transactionId, nonce, readBack: { matched: true, transactionId, sheet } }
          : { success: false, status: 'NOT_WRITTEN', confirmedNotWritten: true, transactionId, nonce, readBack: { matched: false, rowEmpty: true } }), { status: 200 });
      }
      if (action === 'executePairedMutation') {
        executionCount += 1;
        sourceApplied = true;
        if (executionCount > 1) targetApplied = true;
        return new Response(JSON.stringify({
          success: executionCount > 1,
          status: executionCount > 1 ? 'COMPLETED' : 'NEEDS_RECONCILIATION',
          pairId: body.pairId, writeOccurred: true,
        }), { status: 200 });
      }
      if (action === 'bulkTransaction') throw new Error('Paired legs must never use bulkTransaction');
      throw new Error('Unexpected API action: ' + action);
    }));

    const { stagePairedMutationQueue, syncPendingQueue, getPendingQueue } = await import('./api');
    const { updateAgentMutationExecutionSide } = await import('./mutationDrafts');
    await stagePairedMutationQueue(pair);
    const first = await syncPendingQueue({ includePairedMutations: true });
    expect(first).toMatchObject({ synced: 0, failed: 2 });
    expect(getPendingQueue().flatMap((entry) => entry.items)).toHaveLength(2);
    expect(updateAgentMutationExecutionSide).toHaveBeenCalledWith(expect.objectContaining({
      executionId: pair.executionId, side: 'source', sideStatus: 'APPLIED',
    }));

    const second = await syncPendingQueue({ includePairedMutations: true });
    expect(second).toMatchObject({ synced: 2, failed: 0 });
    expect(getPendingQueue()).toHaveLength(0);
    const executions = calls.filter((call) => call.action === 'executePairedMutation');
    expect(executions).toHaveLength(2);
    expect(executions.map((call) => call.body.pairId)).toEqual([pair.executionId, pair.executionId]);
    expect(calls.some((call) => call.action === 'bulkTransaction')).toBe(false);
    expect(updateAgentMutationExecutionSide).toHaveBeenCalledWith(expect.objectContaining({
      executionId: pair.executionId, side: 'target', sideStatus: 'APPLIED',
    }));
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
      if (action === 'ping') return new Response(JSON.stringify({
        success: true, status: 'OK', version: 'STOCK-SOURCE-LOCKED', batchSupported: true,
      }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (action === 'getTransactionStatus') {
        if (failReadback) throw new Error('network unavailable');
        return new Response(JSON.stringify(readback), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (action === 'preflightHoldMutationBatch') return new Response(JSON.stringify({
        success: true, maxChunk: 50, bersih: [{ index: 0 }],
        holdMutasi: [], holdIndependen: [], rejected: [],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (action === 'bulkTransaction') return new Response(JSON.stringify({
        success: true,
        results: (body.transactions || []).map((row) => ({
          success: true, clientItemId: row.requestId, transactionId: row.transactionId, nonce: row.nonce,
          readBack: { matched: true, transactionId: row.transactionId, sheet: body.sheet },
        })),
      }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (action === 'addTransaction') throw new Error('Legacy addTransaction path must not be used');
      throw new Error('Unexpected API action: ' + action);
    }));
    return calls;
  }

  it('does not write again when read-back confirms MATCHED/APPLIED', async () => {
    const matched = {
      success: true, status: 'MATCHED', transactionId: 'TX-' + pending.clientItemId,
      nonce: 'NC-' + pending.clientItemId, readBack: { matched: true },
    };
    const calls = mockFetchForReadback(matched);
    const { retryUnwrittenPendingItem } = await import('./api');
    const result = await retryUnwrittenPendingItem(pending);
    expect(result.success).toBe(true);
    expect(result.removed).toBe(true);
    expect(calls.filter((call) => call.action === 'bulkTransaction')).toHaveLength(0);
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
    const writes = calls.filter((call) => call.action === 'bulkTransaction');
    expect(writes).toHaveLength(1);
    expect(writes[0].body.transactions[0].transactionId).toBe('TX-' + pending.clientItemId);
    expect(writes[0].body.transactions[0].nonce).toBe('NC-' + pending.clientItemId);
  });

  it('holds UNKNOWN without issuing a write', async () => {
    const calls = mockFetchForReadback({ success: false, status: 'UNKNOWN', code: 'TRANSACTION_UNKNOWN' });
    const { retryUnwrittenPendingItem } = await import('./api');
    const result = await retryUnwrittenPendingItem(pending);
    expect(result.needsReconciliation).toBe(true);
    expect(result.writeSkipped).toBe(true);
    expect(calls.filter((call) => call.action === 'bulkTransaction')).toHaveLength(0);
  });

  it('holds READBACK_FAILED without issuing a write', async () => {
    const calls = mockFetchForReadback(null, { failReadback: true });
    const { retryUnwrittenPendingItem } = await import('./api');
    const result = await retryUnwrittenPendingItem(pending);
    expect(result.code).toBe('READBACK_FAILED');
    expect(result.writeSkipped).toBe(true);
    expect(calls.filter((call) => call.action === 'bulkTransaction')).toHaveLength(0);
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

describe('bulk sync recovery of PENDING_VERIFY transactions', () => {
  const queuedItem = {
    clientItemId: 'QUEUE-BULK-RECOVER-001', type: 'barangKeluar', entity: 'PT',
    kode: 'PT-0001', nama: 'Ayam Fillet', qty: 2, satuan: 'Pack',
    tanggal: '2026-12-19', keterangan: 'Retry setelah koneksi putus',
  };

  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn(async (input, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const url = new URL(String(input), 'https://gudangai.test');
      const body = method === 'POST' ? JSON.parse(init.body || '{}') : {};
      const action = method === 'GET' ? url.searchParams.get('action') : body.action;
      if (action === 'ping') return new Response(JSON.stringify({
        success: true, status: 'OK', version: 'STOCK-SOURCE-LOCKED', batchSupported: true,
      }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (action === 'getTransactionStatus') {
        return new Response(JSON.stringify({
          success: false, status: 'NOT_WRITTEN', confirmedNotWritten: true,
          transactionId: 'TX-' + queuedItem.clientItemId,
          nonce: 'NC-' + queuedItem.clientItemId,
          readBack: { matched: false, rowEmpty: true },
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (action === 'preflightHoldMutationBatch') return new Response(JSON.stringify({
        success: true, maxChunk: 50, bersih: [{ index: 0 }],
        holdMutasi: [], holdIndependen: [], rejected: [],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (action === 'bulkTransaction') return new Response(JSON.stringify({
        success: true, status: 'APPLIED',
        results: (body.transactions || []).map((row) => ({
          success: true, clientItemId: row.requestId, transactionId: row.transactionId,
          nonce: row.nonce, qty: 2,
          readBack: { matched: true, transactionId: row.transactionId, sheet: body.sheet },
        })),
      }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (action === 'addTransaction') throw new Error('Legacy addTransaction path must not be used');
      throw new Error('Unexpected action: ' + action);
    }));
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  it('retries confirmed NOT_WRITTEN items when the user selects send all', async () => {
    localStorage.setItem('gudangai_queue', JSON.stringify([{
      id: 'Q-' + queuedItem.clientItemId,
      transactionId: 'TX-' + queuedItem.clientItemId,
      status: 'PENDING_VERIFY', type: queuedItem.type, entity: queuedItem.entity,
      tanggal: queuedItem.tanggal, items: [queuedItem],
    }]));
    const { syncPendingQueue, getPendingQueue } = await import('./api');
    const result = await syncPendingQueue();
    expect(result.synced).toBe(1);
    expect(result.failed).toBe(0);
    expect(getPendingQueue()).toHaveLength(0);
    expect(fetch.mock.calls.some(([input, init]) => {
      const method = String(init?.method || 'GET').toUpperCase();
      return method === 'POST' && JSON.parse(init.body || '{}').action === 'bulkTransaction';
    })).toBe(true);
  });

  it('keeps both paired legs queued when the Supabase execution ledger update fails', async () => {
    const calls = [];
    let applied = false;
    vi.stubGlobal('fetch', vi.fn(async (input, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const url = new URL(String(input), 'https://gudangai.test');
      const body = method === 'POST' ? JSON.parse(init.body || '{}') : {};
      const action = method === 'GET' ? url.searchParams.get('action') : body.action;
      calls.push({ method, action, body });
      if (action === 'ping') return new Response(JSON.stringify({ success: true, status: 'OK', batchSupported: true }), { status: 200 });
      if (action === 'getTransactionStatus') {
        const transactionId = method === 'GET' ? url.searchParams.get('transactionId') : body.transactionId;
        const nonce = method === 'GET' ? url.searchParams.get('nonce') : body.nonce;
        const sheet = method === 'GET' ? url.searchParams.get('sheet') : body.sheet;
        return new Response(JSON.stringify(applied
          ? { success: true, status: 'APPLIED', transactionId, nonce, readBack: { matched: true, transactionId, sheet } }
          : { success: false, status: 'NOT_WRITTEN', confirmedNotWritten: true, transactionId, nonce, readBack: { matched: false, rowEmpty: true } }), { status: 200 });
      }
      if (action === 'executePairedMutation') {
        applied = true;
        return new Response(JSON.stringify({ success: true, status: 'COMPLETED', pairId: body.pairId }), { status: 200 });
      }
      if (action === 'bulkTransaction') throw new Error('Paired legs must never use bulkTransaction');
      throw new Error('Unexpected API action: ' + action);
    }));
    const { stagePairedMutationQueue, syncPendingQueue, getPendingQueue } = await import('./api');
    const { updateAgentMutationExecutionSide } = await import('./mutationDrafts');
    updateAgentMutationExecutionSide.mockRejectedValueOnce(new Error('Supabase ledger unavailable'));
    await stagePairedMutationQueue(pair);
    const result = await syncPendingQueue({ includePairedMutations: true });
    expect(result.failed).toBe(2);
    expect(getPendingQueue().flatMap((entry) => entry.items)).toHaveLength(2);
    expect(calls.some((call) => call.action === 'executePairedMutation')).toBe(true);
    expect(calls.some((call) => call.action === 'bulkTransaction')).toBe(false);
  });
});


describe('Sync queue HOLD preflight routing', () => {
  const cleanId = 'SYNC-CLEAN-0001';
  const holdId = 'SYNC-HOLD-0001';

  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  function installSyncFetch({ rejected = false } = {}) {
    const calls = [];
    vi.stubGlobal('fetch', vi.fn(async (input, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const url = new URL(String(input), 'https://gudangai.test');
      const body = method === 'POST' ? JSON.parse(init.body || '{}') : {};
      const action = method === 'GET' ? url.searchParams.get('action') : body.action;
      calls.push({ method, action, body });

      if (action === 'ping') return new Response(JSON.stringify({
        success: true, status: 'OK', version: 'STOCK-SOURCE-LOCKED', batchSupported: true,
      }), { status: 200 });
      if (action === 'preflightHoldMutationBatch') return new Response(JSON.stringify({
        success: true, maxChunk: 50,
        bersih: rejected ? [] : [{ index: 0, kode: 'CV-CLEAN' }],
        holdMutasi: [], holdIndependen: rejected ? [] : [{ index: 1, kode: 'CV-HOLD' }],
        rejected: rejected ? [{ index: 0, code: 'LIVE_STOCK_INVALID', reason: 'Stock Akhir tidak valid' }] : [],
      }), { status: 200 });
      if (action === 'stageHoldFromPreflight') return new Response(JSON.stringify({
        success: true, status: 'OPEN', holdId: 'HOLD-' + body.clientItemId,
        readBack: { matched: true, transactionId: 'HOLD-' + body.clientItemId },
      }), { status: 200 });
      if (action === 'bulkTransaction') {
        const transactions = Array.isArray(body.transactions) ? body.transactions : [];
        return new Response(JSON.stringify({
          success: true, successCount: transactions.length, results: transactions.map((tx) => {
            const id = String(tx.clientItemId || tx.requestId || cleanId);
            const transactionId = String(tx.transactionId || 'TX-' + id);
            return {
              success: true, clientItemId: id, transactionId,
              readBack: { matched: true, transactionId, sheet: 'Barang keluar' },
            };
          }),
        }), { status: 200 });
      }
      throw new Error('Unexpected API action: ' + action);
    }));
    return calls;
  }

  it('sends only clean outbound items to bulkTransaction and moves verified HOLD items out of Sync', async () => {
    const calls = installSyncFetch();
    localStorage.setItem('gudangai_queue', JSON.stringify([{
      id: 'Q-SYNC-HOLD-ROUTING', transactionId: 'TX-BATCH-SYNC-HOLD-ROUTING',
      status: 'PENDING_REVIEW', type: 'barangKeluar', entity: 'CV', tanggal: '2026-12-22',
      items: [
        { clientItemId: cleanId, kode: 'CV-CLEAN', nama: 'Barang Bersih', satuan: 'Pack', qty: 2 },
        { clientItemId: holdId, kode: 'CV-HOLD', nama: 'Barang HOLD', satuan: 'Pack', qty: 5 },
      ],
    }]));
    const { syncPendingQueue, getPendingQueue, getTransactionHistory } = await import('./api');
    const result = await syncPendingQueue();

    const bulk = calls.find((call) => call.action === 'bulkTransaction');
    expect(result).toMatchObject({ synced: 2, failed: 0, holdCount: 1 });
    expect(calls.some((call) => call.action === 'preflightHoldMutationBatch')).toBe(true);
    expect(calls.some((call) => call.action === 'stageHoldFromPreflight' && call.body.clientItemId === holdId)).toBe(true);
    expect(bulk.body.transactions).toHaveLength(1);
    expect(bulk.body.transactions[0].requestId).toBe(cleanId);
    expect(bulk.body.transactions.some((row) => row.requestId === holdId)).toBe(false);
    expect(getPendingQueue()).toHaveLength(0);
    expect(getTransactionHistory().find((row) => row.clientItemId === holdId)).toMatchObject({ status: 'hold' });
  });

  it('commitReadyOnly excludes unclassified and NEEDS_ATTENTION rows from the main Spreadsheet writer', async () => {
    const calls = installSyncFetch();
    localStorage.setItem('gudangai_queue', JSON.stringify([
      { id: 'Q-UNCLASSIFIED', transactionId: 'TX-UNCLASSIFIED', status: 'PENDING_REVIEW', type: 'barangMasuk', entity: 'CV', tanggal: '2026-12-22', items: [{ clientItemId: 'CI-UNCLASSIFIED', kode: 'CV-UNCLASSIFIED', nama: 'Belum Diklasifikasi', qty: 1, satuan: 'Pack' }] },
      { id: 'Q-READY', transactionId: 'TX-READY', status: 'READY_TO_SEND', type: 'barangMasuk', entity: 'CV', tanggal: '2026-12-22', items: [{ clientItemId: 'CI-READY', kode: 'CV-READY', nama: 'Sudah Diklasifikasi', qty: 2, satuan: 'Pack', queueStatus: 'READY_TO_SEND' }] },
      { id: 'Q-ATTENTION', transactionId: 'TX-ATTENTION', status: 'NEEDS_ATTENTION', type: 'barangMasuk', entity: 'CV', tanggal: '2026-12-22', items: [{ clientItemId: 'CI-ATTENTION', kode: 'CV-ATTENTION', nama: 'Perlu Perhatian', qty: 3, satuan: 'Pack', queueStatus: 'NEEDS_ATTENTION' }] },
      { id: 'Q-VERIFY', transactionId: 'TX-VERIFY', status: 'PENDING_VERIFY', type: 'barangMasuk', entity: 'CV', tanggal: '2026-12-22', items: [{ clientItemId: 'CI-VERIFY', kode: 'CV-VERIFY', nama: 'Belum Pasti', qty: 4, satuan: 'Pack', queueStatus: 'PENDING_VERIFY' }] },
    ]));
    const { syncPendingQueue } = await import('./api');
    const result = await syncPendingQueue({ commitReadyOnly: true });
    const bulk = calls.find((call) => call.action === 'bulkTransaction');
    expect(result.synced).toBe(1);
    expect(bulk.body.transactions.map((row) => row.requestId)).toEqual(['CI-READY']);
  });

  it('keeps NEEDS_ATTENTION rows out of classification until an operator explicitly resolves them', async () => {
    const calls = installSyncFetch();
    localStorage.setItem('gudangai_queue', JSON.stringify([
      {
        id: 'Q-ATTENTION-ITEM',
        transactionId: 'TX-ATTENTION-ITEM',
        status: 'PENDING_REVIEW',
        type: 'barangMasuk',
        entity: 'CV',
        tanggal: '2026-12-22',
        items: [{
          clientItemId: 'CI-ATTENTION-ITEM',
          kode: 'CV-ATTENTION-ITEM',
          nama: 'Perlu Perhatian pada item',
          qty: 1,
          satuan: 'Pack',
          queueStatus: 'NEEDS_ATTENTION',
        }],
      },
      {
        id: 'Q-ATTENTION-ENTRY',
        transactionId: 'TX-ATTENTION-ENTRY',
        status: 'NEEDS_ATTENTION',
        type: 'barangMasuk',
        entity: 'CV',
        tanggal: '2026-12-22',
        items: [{
          clientItemId: 'CI-ATTENTION-ENTRY',
          kode: 'CV-ATTENTION-ENTRY',
          nama: 'Perlu Perhatian pada entry',
          qty: 1,
          satuan: 'Pack',
          queueStatus: 'PENDING_REVIEW',
        }],
      },
    ]));
    const { syncPendingQueue, getPendingQueue } = await import('./api');

    const result = await syncPendingQueue({ classifyOnly: true });

    expect(result.readyToSend).toBe(0);
    expect(calls.some((call) => call.action === 'bulkTransaction')).toBe(false);
    const queue = getPendingQueue();
    expect(queue.find((entry) => entry.id === 'Q-ATTENTION-ITEM').items[0].queueStatus).toBe('NEEDS_ATTENTION');
    expect(queue.find((entry) => entry.id === 'Q-ATTENTION-ENTRY').status).toBe('NEEDS_ATTENTION');
  });

  it('classifies first without writing clean rows, then writes only READY_TO_SEND rows on operator confirmation', async () => {
    const calls = installSyncFetch();
    localStorage.setItem('gudangai_queue', JSON.stringify([{
      id: 'Q-SYNC-TWO-PHASE', transactionId: 'TX-BATCH-SYNC-TWO-PHASE',
      status: 'PENDING_REVIEW', type: 'barangKeluar', entity: 'CV', tanggal: '2026-12-22',
      items: [
        { clientItemId: cleanId, kode: 'CV-CLEAN', nama: 'Barang Bersih', satuan: 'Pack', qty: 2 },
        { clientItemId: holdId, kode: 'CV-HOLD', nama: 'Barang HOLD', satuan: 'Pack', qty: 5 },
      ],
    }]));
    const { syncPendingQueue, getPendingQueue } = await import('./api');
    const classified = await syncPendingQueue({ classifyOnly: true });
    expect(classified).toMatchObject({ classifiedOnly: true, readyToSend: 1, holdCount: 1, holdIndependenCount: 1 });
    expect(calls.some((call) => call.action === 'preflightHoldMutationBatch')).toBe(true);
    expect(calls.some((call) => call.action === 'stageHoldFromPreflight')).toBe(true);
    expect(calls.some((call) => call.action === 'bulkTransaction')).toBe(false);
    expect(getPendingQueue().flatMap((entry) => entry.items).map((item) => item.clientItemId)).toEqual([cleanId]);
    expect(getPendingQueue()[0].items[0].queueStatus).toBe('READY_TO_SEND');

    const sent = await syncPendingQueue();
    const bulk = calls.find((call) => call.action === 'bulkTransaction');
    expect(sent.synced).toBe(1);
    expect(bulk.body.transactions.map((row) => row.requestId)).toEqual([cleanId]);
    expect(getPendingQueue()).toHaveLength(0);
  });

  it('keeps rejected preflight rows in Sync and blocks direct retry writes', async () => {
    const calls = installSyncFetch({ rejected: true });
    localStorage.setItem('gudangai_queue', JSON.stringify([{
      id: 'Q-SYNC-REJECTED', transactionId: 'TX-BATCH-SYNC-REJECTED',
      status: 'PENDING_REVIEW', type: 'barangKeluar', entity: 'CV', tanggal: '2026-12-22',
      items: [{ clientItemId: cleanId, kode: 'CV-CLEAN', nama: 'Barang', satuan: 'Pack', qty: 2 }],
    }]));
    const { syncPendingQueue, getPendingQueue, retryUnwrittenPendingItem } = await import('./api');
    const result = await syncPendingQueue();
    const row = getPendingQueue()[0].items[0];
    expect(result.failed).toBe(1);
    expect(getPendingQueue()[0].status).toBe('NEEDS_ATTENTION');
    expect(row).toMatchObject({ queueStatus: 'NEEDS_ATTENTION', preflightBlocked: true });
    const retry = await retryUnwrittenPendingItem(row);
    expect(retry).toMatchObject({ success: false, writeSkipped: true, code: 'PREFLIGHT_REQUIRES_SYNC' });
    expect(calls.some((call) => call.action === 'bulkTransaction')).toBe(false);
    expect(calls.some((call) => call.action === 'addTransaction')).toBe(false);
  });
});


describe('paired mutation sync uses the atomic backend pair action', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.resetModules();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  it('sends both legs through executePairedMutation, verifies both TX/nonce identities, and never bulk-writes either leg', async () => {
    const calls = [];
    let applied = false;
    vi.stubGlobal('fetch', vi.fn(async (input, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const url = new URL(String(input), 'https://gudangai.test');
      const body = method === 'POST' ? JSON.parse(init.body || '{}') : {};
      const action = method === 'GET' ? url.searchParams.get('action') : body.action;
      calls.push({ method, action, body, params: Object.fromEntries(url.searchParams.entries()) });
      if (action === 'ping') return new Response(JSON.stringify({
        success: true, status: 'OK', version: 'STOCK-SOURCE-LOCKED', batchSupported: true,
      }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (action === 'getTransactionStatus') {
        const transactionId = method === 'GET' ? url.searchParams.get('transactionId') : body.transactionId;
        const nonce = method === 'GET' ? url.searchParams.get('nonce') : body.nonce;
        const sheet = method === 'GET' ? url.searchParams.get('sheet') : body.sheet;
        return new Response(JSON.stringify(applied ? {
          success: true, status: 'APPLIED', transactionId, nonce,
          readBack: { matched: true, transactionId, sheet },
        } : {
          success: false, status: 'NOT_WRITTEN', confirmedNotWritten: true, transactionId, nonce,
          readBack: { matched: false, rowEmpty: true },
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (action === 'executePairedMutation') {
        applied = true;
        return new Response(JSON.stringify({
          success: true, status: 'COMPLETED', pairId: body.pairId, writeOccurred: true,
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (action === 'bulkTransaction') throw new Error('Paired legs must never use bulkTransaction');
      throw new Error('Unexpected API action: ' + action);
    }));

    const { stagePairedMutationQueue, syncPendingQueue, getPendingQueue } = await import('./api');
    const { updateAgentMutationExecutionSide } = await import('./mutationDrafts');
    await stagePairedMutationQueue(pair);
    const result = await syncPendingQueue({ includePairedMutations: true });

    const executeCall = calls.find((call) => call.action === 'executePairedMutation');
    expect(executeCall).toBeDefined();
    expect(executeCall.body).toMatchObject({
      pairId: pair.executionId,
      source: {
        kodeBarang: 'PT-001',
        transactionId: 'TX-' + pair.sourceClientItemId,
        nonce: 'NC-' + pair.sourceClientItemId,
      },
      target: {
        kodeBarang: 'CV-001',
        transactionId: 'TX-' + pair.targetClientItemId,
        nonce: 'NC-' + pair.targetClientItemId,
      },
    });
    expect(calls.some((call) => call.action === 'bulkTransaction')).toBe(false);
    expect(result).toMatchObject({ synced: 2, failed: 0 });
    expect(getPendingQueue()).toHaveLength(0);
    expect(updateAgentMutationExecutionSide).toHaveBeenCalled();
    expect(updateAgentMutationExecutionSide).toHaveBeenCalledWith(expect.objectContaining({
      executionId: pair.executionId, side: 'source', sideStatus: 'APPLIED',
      readback: expect.objectContaining({ matched: true }),
    }));
    expect(updateAgentMutationExecutionSide).toHaveBeenCalledWith(expect.objectContaining({
      executionId: pair.executionId, side: 'target', sideStatus: 'APPLIED',
      readback: expect.objectContaining({ matched: true }),
    }));
  });
});
