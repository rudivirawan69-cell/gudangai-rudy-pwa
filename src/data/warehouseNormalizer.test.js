/**
 * Unit tests — warehouseNormalizer (Vitest)
 */
import { describe, it, expect } from 'vitest';
import {
  normalizeItemCode,
  entityOf,
  itemIdentity,
  normalizeFrontStockItem,
  normalizeBackStockItem,
  mergeStockLists,
  classifyStatus,
  WAREHOUSE,
} from './warehouseNormalizer.js';

describe('normalizeItemCode', () => {
  it('uppercases and strips spaces', () => {
    expect(normalizeItemCode('cv 0101')).toBe('CV0101'); // no dash in input
    expect(normalizeItemCode('CV-0101')).toBe('CV-0101');
    expect(normalizeItemCode(null)).toBe('');
  });
});

describe('entityOf', () => {
  it('maps prefixes', () => {
    expect(entityOf('CV-0101')).toBe('CV');
    expect(entityOf('PT-0008')).toBe('PT');
    expect(entityOf('BBCV-0020')).toBe('CV');
    expect(entityOf('BBPT-0020')).toBe('PT');
    expect(entityOf('BB-0020')).toBe('BAHAN_BAKU');
    expect(entityOf('WK-0001')).toBe('PT');
    expect(entityOf('MM-0001')).toBe('PT');
  });
});

describe('itemIdentity', () => {
  it('builds stable key and lets recognized SKU prefix override a stale entity label', () => {
    expect(itemIdentity('FRONT', 'CV', 'CV-0101')).toBe('FRONT|CV|CV-0101');
    expect(itemIdentity('BACK', '', 'PT-0001')).toBe('BACK|PT|PT-0001');
    expect(itemIdentity('BACK', 'BAHAN_BAKU', 'BBPT-0001')).toBe('BACK|PT|BBPT-0001');
    expect(itemIdentity('BACK', 'BAHAN_BAKU', 'BBCV-0001')).toBe('BACK|CV|BBCV-0001');
  });
});

describe('classifyStatus', () => {
  it('HABIS when akhir <= 0', () => {
    expect(classifyStatus(0, 5)).toBe('HABIS');
    expect(classifyStatus(-1, 5)).toBe('HABIS');
  });
  it('DI_BAWAH_AMAN when akhir < aman', () => {
    expect(classifyStatus(3, 5)).toBe('DI_BAWAH_AMAN');
  });
  it('AMAN otherwise', () => {
    expect(classifyStatus(10, 5)).toBe('AMAN');
    expect(classifyStatus(5, 0)).toBe('AMAN');
  });
});

describe('normalizeFrontStockItem', () => {
  it('maps FRONT fields and sets warehouseId', () => {
    const n = normalizeFrontStockItem({
      kode: 'cv-0101',
      nama: 'Beras',
      akhir: 12,
      aman: 5,
      satuan: 'Kg',
    });
    expect(n.warehouseId).toBe(WAREHOUSE.FRONT);
    expect(n.kode).toBe('CV-0101');
    expect(n.akhir).toBe(12);
    expect(n.status).toBe('AMAN');
    expect(n.identity).toBe('FRONT|CV|CV-0101');
  });
  it('treats BBPT as PT even when the upstream entity label says BAHAN_BAKU', () => {
    const n = normalizeFrontStockItem({ kode:'BBPT-0001', entitas:'BAHAN_BAKU', nama:'Boneless Dada', akhir:4 });
    expect(n.entity).toBe('PT');
    expect(n.identity).toBe('FRONT|PT|BBPT-0001');
  });
  it('returns null for empty', () => {
    expect(normalizeFrontStockItem(null)).toBeNull();
    expect(normalizeFrontStockItem({})).toBeNull();
  });
});

describe('normalizeBackStockItem', () => {
  it('maps BACK fields', () => {
    const n = normalizeBackStockItem({
      kode: 'PT-0008',
      nama: 'Minyak',
      akhir: 2,
      aman: 10,
    });
    expect(n.warehouseId).toBe(WAREHOUSE.BACK);
    expect(n.status).toBe('DI_BAWAH_AMAN');
    expect(n.identity).toBe('BACK|PT|PT-0008');
  });
});

describe('mergeStockLists', () => {
  it('keeps separate positions and does not sum qty', () => {
    const front = [{ kode: 'CV-0001', nama: 'A', akhir: 10, aman: 2 }];
    const back = [
      { kode: 'CV-0001', nama: 'A', akhir: 7, aman: 2 },
      { kode: 'CV-0002', nama: 'B', akhir: 3, aman: 1 },
    ];
    const m = mergeStockLists(front, back);
    expect(m.items).toHaveLength(3);
    expect(m.summary.bothCount).toBe(1);
    expect(m.summary.onlyBackCount).toBe(1);
    expect(m.summary.onlyFrontCount).toBe(0);
    expect(m.byCode['CV-0001']).toHaveLength(2);
    // qty tidak dijumlahkan
    const totalAkhirShown = m.byCode['CV-0001'].reduce((s, i) => s + i.akhir, 0);
    expect(totalAkhirShown).toBe(17); // 10+7 hanya untuk inspeksi, UI harus tampil terpisah
  });

  it('handles empty sources', () => {
    const m = mergeStockLists([], []);
    expect(m.items).toHaveLength(0);
    expect(m.summary.totalUniqueCodes).toBe(0);
  });
});
