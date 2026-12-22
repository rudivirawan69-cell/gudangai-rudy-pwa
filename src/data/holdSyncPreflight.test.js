import { describe, expect, it, vi } from 'vitest';
import { preflightAndStageHolds } from './holdSyncPreflight.js';

const item = (id, qty = 2) => ({
  clientItemId: id, kode: 'CV-' + id, nama: 'Barang ' + id,
  satuan: 'Pack', qty, keterangan: 'Pengeluaran harian',
});

describe('preflightAndStageHolds', () => {
  it('routes clean items to bulk write and stages shortages as durable HOLD records', async () => {
    const requestAction = vi.fn(async (action, payload) => {
      if (action === 'preflightHoldMutationBatch') return {
        success: true, maxChunk: 50,
        bersih: [{ index: 0, kode: 'CV-clean' }],
        holdMutasi: [{ index: 1, kode: 'CV-paired', partnerCode: 'PT-paired' }],
        holdIndependen: [{ index: 2, kode: 'CV-alone' }],
        rejected: [],
      };
      if (action === 'stageHoldFromPreflight') return {
        success: true, status: 'OPEN', holdId: 'HOLD-' + payload.clientItemId,
        readBack: { matched: true },
      };
      throw new Error('Unexpected action: ' + action);
    });
    const result = await preflightAndStageHolds({
      items: [item('clean'), item('paired'), item('alone')],
      entity: 'CV', tanggal: '2026-12-22', requestAction,
    });
    expect(result.cleanItems.map((row) => row.clientItemId)).toEqual(['clean']);
    expect(result.holdItems.map((row) => row.clientItemId)).toEqual(['paired', 'alone']);
    expect(result.blockedItems).toEqual([]);
    expect(requestAction).toHaveBeenCalledWith('stageHoldFromPreflight', expect.objectContaining({
      clientItemId: 'paired', kode: 'CV-paired', entitas: 'CV', qty: 2,
    }));
    expect(requestAction).toHaveBeenCalledWith('stageHoldFromPreflight', expect.objectContaining({
      clientItemId: 'alone', kode: 'CV-alone', entitas: 'CV', qty: 2,
    }));
  });

  it('keeps HOLD items in the queue when the durable HOLD write is not read-back verified', async () => {
    const requestAction = vi.fn(async (action) => action === 'preflightHoldMutationBatch'
      ? { success: true, maxChunk: 50, bersih: [], holdMutasi: [], holdIndependen: [{ index: 0 }], rejected: [] }
      : { success: true, status: 'OPEN', readBack: { matched: false } });
    const result = await preflightAndStageHolds({
      items: [item('hold-not-verified')], entity: 'CV', tanggal: '2026-12-22', requestAction,
    });
    expect(result.cleanItems).toEqual([]);
    expect(result.holdItems).toEqual([]);
    expect(result.blockedItems).toHaveLength(1);
    expect(result.blockedItems[0].clientItemId).toBe('hold-not-verified');
  });

  it('does not write rejected or unclassified rows', async () => {
    const requestAction = vi.fn(async () => ({
      success: true, maxChunk: 50,
      bersih: [{ index: 0 }],
      holdMutasi: [],
      holdIndependen: [],
      rejected: [{ index: 1, code: 'LIVE_STOCK_INVALID', reason: 'Stock Akhir invalid' }],
    }));
    const result = await preflightAndStageHolds({
      items: [item('clean'), item('invalid')], entity: 'CV', tanggal: '2026-12-22', requestAction,
    });
    expect(result.cleanItems.map((row) => row.clientItemId)).toEqual(['clean']);
    expect(result.blockedItems.map((row) => row.clientItemId)).toEqual(['invalid']);
    expect(requestAction).toHaveBeenCalledTimes(1);
  });

  it('fails closed when preflight omits an item from every classification lane', async () => {
    const requestAction = vi.fn(async () => ({
      success: true, maxChunk: 50, bersih: [{ index: 0 }],
      holdMutasi: [], holdIndependen: [], rejected: [],
    }));
    const result = await preflightAndStageHolds({
      items: [item('clean'), item('missing')], entity: 'CV', tanggal: '2026-12-22', requestAction,
    });
    expect(result.cleanItems.map((row) => row.clientItemId)).toEqual(['clean']);
    expect(result.blockedItems.map((row) => row.clientItemId)).toEqual(['missing']);
    expect(result.blockedItems[0].code).toBe('PREFLIGHT_CLASSIFICATION_INCOMPLETE');
  });

  it('chunks preflight at the backend maximum and preserves original item identities', async () => {
    const requestAction = vi.fn(async (_action, payload) => ({
      success: true, maxChunk: 2,
      bersih: payload.items.map((_, index) => ({ index })),
      holdMutasi: [], holdIndependen: [], rejected: [],
    }));
    const items = [item('a'), item('b'), item('c')];
    const result = await preflightAndStageHolds({
      items, entity: 'PT', tanggal: '2026-12-22', requestAction, chunkSize: 2,
    });
    expect(requestAction).toHaveBeenCalledTimes(2);
    expect(result.cleanItems.map((row) => row.clientItemId)).toEqual(['a', 'b', 'c']);
  });
  it('recovers a previously staged HOLD by stable clientItemId without reclassifying it', async () => {
    const requestAction = vi.fn(async (action, payload) => {
      if (action === 'stageHoldFromPreflight') return {
        success: true, status: 'OPEN', holdId: 'HOLD-' + payload.clientItemId,
        readBack: { matched: true },
      };
      throw new Error('Preflight must not rerun while recovering an existing HOLD stage');
    });
    const result = await preflightAndStageHolds({
      items: [{ ...item('hold-recovery'), holdStagePending: true, holdLane: 'holdMutasi' }],
      entity: 'CV', tanggal: '2026-12-22', requestAction,
    });
    expect(result.holdItems).toHaveLength(1);
    expect(result.holdItems[0]).toMatchObject({ clientItemId: 'hold-recovery', holdLane: 'holdMutasi' });
    expect(requestAction).toHaveBeenCalledTimes(1);
  });

  it('re-runs live preflight when a pending HOLD stage reports stock became available', async () => {
    const onHoldStagePending = vi.fn();
    const requestAction = vi.fn(async (action) => action === 'stageHoldFromPreflight'
      ? { success: false, code: 'STOCK_BECAME_AVAILABLE' }
      : { success: true, maxChunk: 50, bersih: [{ index: 0 }], holdMutasi: [], holdIndependen: [], rejected: [] });
    const result = await preflightAndStageHolds({
      items: [{ ...item('hold-recheck'), holdStagePending: true, holdLane: 'holdIndependen' }],
      entity: 'PT', tanggal: '2026-12-22', requestAction, onHoldStagePending,
    });
    expect(result.cleanItems.map((row) => row.clientItemId)).toEqual(['hold-recheck']);
    expect(result.holdItems).toEqual([]);
    expect(result.blockedItems).toEqual([]);
    expect(onHoldStagePending).toHaveBeenCalledWith(expect.objectContaining({ clientItemId: 'hold-recheck' }), null);
  });

});
