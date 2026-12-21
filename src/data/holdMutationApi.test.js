import { afterEach, describe, expect, it, vi } from 'vitest';
afterEach(() => vi.unstubAllGlobals());
import {
  HOLD_CHUNK_SIZE,
  BULK_MAX_ITEMS,
  splitIntoChunks,
  splitCartForBulkValidation,
  createHoldMutationApi,
} from './holdMutationApi';

describe('holdMutationApi chunk helpers', () => {
  it('splitIntoChunks memecah 120 item menjadi [50, 50, 20]', () => {
    const items = Array.from({ length: 120 }, (_, i) => ({ id: i + 1 }));
    const chunks = splitIntoChunks(items, HOLD_CHUNK_SIZE);
    expect(chunks.map((c) => c.length)).toEqual([50, 50, 20]);
    expect(HOLD_CHUNK_SIZE).toBe(50);
    expect(BULK_MAX_ITEMS).toBe(50);
  });

  it('splitCartForBulkValidation memisahkan stok cukup vs kurang', () => {
    const cart = [
      { kodeBarang: 'CV-0001', qty: 5, sheet: 'Barang keluar' },
      { kodeBarang: 'CV-0002', qty: 20, sheet: 'Barang keluar' },
      { kodeBarang: 'CV-0003', qty: 3, sheet: 'Barang masuk' },
      { kode: '', qty: 1, sheet: 'Barang keluar' },
    ];
    const stockByCode = {
      'CV-0001': { stockAkhir: 10 },
      'CV-0002': { stockAkhir: 5 },
    };
    const result = splitCartForBulkValidation(cart, stockByCode, 50);
    expect(result.summary.readyCount).toBe(2);
    expect(result.summary.reviewCount).toBe(2);
    const short = result.reviewItems.find((x) => x.kodeBarang === 'CV-0002');
    expect(short.kekuranganQty).toBe(15);
    expect(short.sisaStok).toBe(5);
  });
});


describe('holdMutationApi HTTP and idempotency contract', () => {
  it('uses GET only for status, queue, history and recommendations; writes use POST', async () => {
    const calls = [];
    vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
      calls.push({ url: String(url), ...options, body: options.body ? JSON.parse(options.body) : null });
      return new Response(JSON.stringify({ success: true, items: [], count: 0 }), { status: 200 });
    }));
    const api = createHoldMutationApi({ getAuthHeaders: async () => ({ Authorization: 'Bearer token' }) });
    await api.getStatus();
    await api.getActiveQueue({ chunk: 2, chunkSize: 50 });
    await api.getHistory({ refId: 'PAIR-1' });
    await api.getRecommendations();
    await api.setupSheet();
    await api.submitBulkChunked({ transactions: [{ kode: 'CV-1', qty: 1 }] });
    await api.executePairedMutation({ pairId: 'PAIR-STABLE', sourceCode: 'CV-1', targetCode: 'PT-1', qty: 1 });
    await api.releaseHold({ holdId: 'HOLD-1' });
    await api.releaseHold({ holdId: 'HOLD-1' });
    await api.cancelHold({ holdId: 'HOLD-2' });
    await api.cancelHold({ holdId: 'HOLD-2' });

    expect(calls.slice(0, 4).every((call) => call.method === 'GET')).toBe(true);
    expect(calls.slice(0, 4).map((call) => new URL(call.url, 'https://local.test').searchParams.get('action'))).toEqual([
      'status', 'getActiveHoldMutationQueue', 'getHoldMutationHistory', 'getMutationRecommendations',
    ]);
    expect(calls.slice(4).every((call) => call.method === 'POST')).toBe(true);
    expect(calls.slice(4).map((call) => call.body.action)).toEqual([
      'setupHoldMutationHistorySheet', 'bulkTransaction', 'executePairedMutation', 'releaseHold', 'releaseHold', 'cancelHold', 'cancelHold',
    ]);
    expect(calls[6].body.pairId).toBe('PAIR-STABLE');
    expect(calls[7].body.eventId).toBe('HOLD-1:RELEASE');
    expect(calls[8].body.eventId).toBe('HOLD-1:RELEASE');
    expect(calls[9].body.eventId).toBe('HOLD-2:CANCEL');
    expect(calls[10].body.eventId).toBe('HOLD-2:CANCEL');
    vi.unstubAllGlobals();
  });

  it('treats data.ok === false as an error and preserves HOLD terminal code', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      ok: false, success: true, code: 'HOLD_ALREADY_TERMINAL', error: 'HOLD sudah final.',
    }), { status: 200 })));
    const api = createHoldMutationApi();
    await expect(api.releaseHold({ holdId: 'HOLD-1' })).rejects.toMatchObject({
      code: 'HOLD_ALREADY_TERMINAL',
      status: 'ERROR',
    });
    vi.unstubAllGlobals();
  });

  it('preserves NEEDS_RECONCILIATION and LOCK_TIMEOUT as ambiguous retry signals', async () => {
    const responses = [
      { success: false, status: 'NEEDS_RECONCILIATION', code: 'TARGET_FAILED_AFTER_SOURCE_APPLIED', pairId: 'PAIR-1' },
      { success: false, status: 'UNKNOWN', code: 'LOCK_TIMEOUT', pairId: 'PAIR-1' },
    ];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(responses.shift()), { status: 200 })));
    const api = createHoldMutationApi();
    const input = { pairId: 'PAIR-1', sourceCode: 'CV-1', targetCode: 'PT-1', qty: 2 };
    await expect(api.executePairedMutation(input)).rejects.toMatchObject({
      code: 'TARGET_FAILED_AFTER_SOURCE_APPLIED',
      status: 'NEEDS_RECONCILIATION',
      ambiguous: true,
    });
    await expect(api.executePairedMutation(input)).rejects.toMatchObject({
      code: 'LOCK_TIMEOUT',
      retryable: true,
      ambiguous: true,
    });
    vi.unstubAllGlobals();
  });

  it('retries an expired Supabase session once with the same idempotent payload', async () => {
    const calls = [];
    let headerCalls = 0;
    vi.stubGlobal('fetch', vi.fn(async (_url, options = {}) => {
      calls.push({ method: options.method, body: options.body ? JSON.parse(options.body) : null, authorization: options.headers?.Authorization });
      return calls.length === 1
        ? new Response(JSON.stringify({ success: false, code: 'AUTH_INVALID' }), { status: 401 })
        : new Response(JSON.stringify({ success: true, pairId: 'PAIR-REFRESH' }), { status: 200 });
    }));
    const api = createHoldMutationApi({
      getAuthHeaders: async ({ forceRefresh } = {}) => {
        headerCalls += 1;
        return { Authorization: forceRefresh ? 'Bearer refreshed' : 'Bearer expired' };
      },
    });
    const payload = { pairId: 'PAIR-REFRESH', sourceCode: 'CV-1', targetCode: 'PT-1', qty: 1 };
    await expect(api.executePairedMutation(payload)).resolves.toMatchObject({ success: true });
    expect(headerCalls).toBe(2);
    expect(calls[0].authorization).toBe('Bearer expired');
    expect(calls[1].authorization).toBe('Bearer refreshed');
    expect(calls[0].body).toEqual(calls[1].body);
    vi.unstubAllGlobals();
  });


  it('surfaces HTTP upstream errors as ambiguous without silently retrying', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      calls += 1;
      return new Response(JSON.stringify({ success: false, code: 'FRONT_UPSTREAM_TIMEOUT', error: 'Apps Script timeout.' }), { status: 502 });
    }));
    const api = createHoldMutationApi();
    await expect(api.executePairedMutation({
      pairId: 'PAIR-HTTP-502', sourceCode: 'CV-1', targetCode: 'PT-1', qty: 1,
    })).rejects.toMatchObject({ code: 'FRONT_UPSTREAM_TIMEOUT', ambiguous: true, retryable: true });
    expect(calls).toBe(1);
  });

  it('does not retry a writer authorization denial', async () => {
    let headerCalls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      success: false, code: 'FRONT_WRITE_FORBIDDEN', error: 'Tidak diizinkan.',
    }), { status: 403 })));
    const api = createHoldMutationApi({ getAuthHeaders: async () => { headerCalls += 1; return {}; } });
    await expect(api.releaseHold({ holdId: 'HOLD-1' })).rejects.toMatchObject({ code: 'FRONT_WRITE_FORBIDDEN' });
    expect(headerCalls).toBe(1);
    vi.unstubAllGlobals();
  });
});
