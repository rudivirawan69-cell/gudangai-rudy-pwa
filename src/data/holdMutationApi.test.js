import { describe, expect, it } from 'vitest';
import {
  HOLD_CHUNK_SIZE,
  BULK_MAX_ITEMS,
  splitIntoChunks,
  splitCartForBulkValidation,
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
