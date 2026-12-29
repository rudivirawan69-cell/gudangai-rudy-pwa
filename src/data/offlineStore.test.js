import { afterEach, describe, expect, it, vi } from 'vitest';
import { hydrateQueueBackup, persistQueueBackup, getStockSnapshot, normalizeWarehouseScope, saveStockSnapshot } from './offlineStore';

describe('offline queue durability gate', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not acknowledge a queue snapshot when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(persistQueueBackup([{ id: 'Q-1', items: [{ clientItemId: 'CI-1' }] }], 7))
      .rejects.toThrow(/IndexedDB tidak tersedia/);
  });

  it('fails closed and preserves the local pending snapshot when recovery storage fails', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const localQueue = [{ id: 'Q-KEEP', items: [{ clientItemId: 'CI-KEEP' }] }];
    const writeLocalState = vi.fn();

    const result = await hydrateQueueBackup(
      () => ({ revision: 4, queue: localQueue }),
      writeLocalState,
    );

    expect(result.ok).toBe(false);
    expect(result.queue).toEqual(localQueue);
    expect(result.error).toMatch(/IndexedDB tidak tersedia/);
    expect(writeLocalState).not.toHaveBeenCalled();
  });
});
function createInMemoryIndexedDB() {
  const store = new Map();
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => {},
    transaction: () => {
      const tx = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        error: null,
        objectStore: () => ({
          put: (value, key) => {
            store.set(key, value);
            queueMicrotask(() => tx.oncomplete?.());
          },
          get: (key) => {
            const req = { result: undefined, onsuccess: null, onerror: null, error: null };
            queueMicrotask(() => {
              req.result = store.get(key);
              req.onsuccess?.();
            });
            return req;
          },
        }),
      };
      return tx;
    },
  };
  return {
    store,
    indexedDB: {
      open: () => {
        const req = { result: db, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    },
  };
}

describe('warehouse-isolated read-only stock snapshots', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('normalizes valid warehouse scopes and rejects invalid scopes', () => {
    expect(normalizeWarehouseScope('front')).toBe('front');
    expect(normalizeWarehouseScope('BACK')).toBe('back');
    expect(() => normalizeWarehouseScope('ALL')).toThrow('Scope gudang tidak valid untuk cache offline.');
    expect(() => normalizeWarehouseScope('')).toThrow('Scope gudang tidak valid untuk cache offline.');
    expect(() => normalizeWarehouseScope(undefined)).toThrow('Scope gudang tidak valid untuk cache offline.');
  });

  it('rejects saveStockSnapshot when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(saveStockSnapshot('front', [{ sku: 'A' }]))
      .rejects.toThrow(/IndexedDB tidak tersedia/);
  });

  it('rejects saveStockSnapshot when called with invalid scope ALL', async () => {
    await expect(saveStockSnapshot('ALL', [{ sku: 'A' }]))
      .rejects.toThrow('Scope gudang tidak valid untuk cache offline.');
  });

  it('rejects getStockSnapshot when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(getStockSnapshot('front'))
      .rejects.toThrow(/IndexedDB tidak tersedia/);
  });

  it('isolates front and back snapshots and marks them as non-official', async () => {
    const fake = createInMemoryIndexedDB();
    vi.stubGlobal('indexedDB', fake.indexedDB);
    vi.resetModules();
    const freshStore = await import('./offlineStore');

    const frontRes = await freshStore.saveStockSnapshot('front', [{ sku: 'F-1', qty: 2 }], { syncedAt: '2026-12-29T00:00:00.000Z' });
    expect(frontRes).toEqual({ ok: true, warehouse: 'front', syncedAt: '2026-12-29T00:00:00.000Z' });

    const backRes = await freshStore.saveStockSnapshot('BACK', [{ sku: 'B-1', qty: 5 }], { syncedAt: '2026-12-29T00:01:00.000Z' });
    expect(backRes).toEqual({ ok: true, warehouse: 'back', syncedAt: '2026-12-29T00:01:00.000Z' });

    const frontSnap = await freshStore.getStockSnapshot('front');
    const backSnap = await freshStore.getStockSnapshot('back');
    expect(frontSnap).toEqual({
      warehouse: 'front',
      syncedAt: '2026-12-29T00:00:00.000Z',
      isOfficialSource: false,
      snapshot: [{ sku: 'F-1', qty: 2 }],
    });
    expect(backSnap).toEqual({
      warehouse: 'back',
      syncedAt: '2026-12-29T00:01:00.000Z',
      isOfficialSource: false,
      snapshot: [{ sku: 'B-1', qty: 5 }],
    });

    // Fail closed if stored payload warehouse mismatches requested scope
    fake.store.set('stockSnapshot:v1:front', { ...frontSnap, warehouse: 'back' });
    expect(await freshStore.getStockSnapshot('front')).toBeNull();
  });
});
