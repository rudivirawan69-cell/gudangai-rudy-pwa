import { describe, expect, it } from 'vitest';
import { buildHoldMutationOption, findLowStockCrossEntityCandidates } from './mutationAdvisor';

describe('mutationAdvisor', () => {
  it('detects same-name CV/PT items when one entity has stock below 10 pack and partner has surplus', () => {
    const stock = [
      { kode: 'CV-0001', nama: 'Ayam Fillet Dada', entitas: 'CV', stockAkhir: 4, satuan: 'Pack' },
      { kode: 'PT-0001', nama: 'Ayam Fillet Dada', entitas: 'PT', stockAkhir: 25, satuan: 'Pack' },
      { kode: 'CV-0002', nama: 'Ayam Fillet Paha', entitas: 'CV', stockAkhir: 12, satuan: 'Pack' },
      { kode: 'PT-0002', nama: 'Ayam Fillet Paha', entitas: 'PT', stockAkhir: 18, satuan: 'Pack' },
      { kode: 'CV-0003', nama: 'Item Khusus CV', entitas: 'CV', stockAkhir: 2, satuan: 'Pack' },
    ];

    const candidates = findLowStockCrossEntityCandidates(stock, { threshold: 10 });
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      fromEntity: 'PT',
      toEntity: 'CV',
      fromKode: 'PT-0001',
      toKode: 'CV-0001',
      qtyDisarankan: 6,
    });
    expect(candidates[0].transactions).toHaveLength(2);
    expect(candidates[0].transactions[0]).toMatchObject({ type: 'keluar', entity: 'PT', kode: 'PT-0001', qty: 6 });
    expect(candidates[0].transactions[1]).toMatchObject({ type: 'masuk', entity: 'CV', kode: 'CV-0001', qty: 6 });
  });

  it('does not recommend an unlisted same-name CV/PT SKU pair', () => {
    const stock = [
      { kode: 'CV-0001', nama: 'Ayam Fillet Dada', entitas: 'CV', stockAkhir: 1 },
      { kode: 'PT-0039', nama: 'Ayam Fillet Dada', entitas: 'PT', stockAkhir: 30 },
    ];
    expect(findLowStockCrossEntityCandidates(stock, { threshold: 10 })).toHaveLength(0);
  });

  it('does not recommend catalog pairs marked identity_review=true', () => {
    const stock = [
      { kode: 'CV-0079', nama: 'Saos Nasgor Merah', entitas: 'CV', stockAkhir: 1 },
      { kode: 'PT-0039', nama: 'Saos Nasgor Merah', entitas: 'PT', stockAkhir: 30 },
    ];
    expect(findLowStockCrossEntityCandidates(stock, { threshold: 10 })).toHaveLength(0);
  });

  it('builds a cross-entity mutation option for HOLD / shortage queue rows when partner entity has stock', () => {
    const stock = [
      { kode: 'CV-0001', nama: 'Ayam Fillet Dada', entitas: 'CV', stockAkhir: 2, satuan: 'Pack' },
      { kode: 'PT-0001', nama: 'Ayam Fillet Dada', entitas: 'PT', stockAkhir: 14, satuan: 'Pack' },
    ];
    const row = {
      queueStatus: 'HOLD',
      type: 'keluar',
      entity: 'CV',
      kode: 'CV-0001',
      nama: 'Ayam Fillet Dada',
      qty: 5,
      satuan: 'Pack',
    };

    const option = buildHoldMutationOption(row, stock);
    expect(option).toBeTruthy();
    expect(option).toMatchObject({
      fromEntity: 'PT',
      toEntity: 'CV',
      fromKode: 'PT-0001',
      toKode: 'CV-0001',
      currentStock: 2,
      partnerStock: 14,
      suggestedQty: 3,
      canCoverFull: true,
    });
    expect(option.transactions).toHaveLength(2);
  });

  it('returns null for non-hold rows or when no partner entity holds stock', () => {
    const stock = [
      { kode: 'CV-0001', nama: 'Ayam Fillet Dada', entitas: 'CV', stockAkhir: 2, satuan: 'Pack' },
    ];
    expect(buildHoldMutationOption({ queueStatus: 'PENDING_REVIEW', entity: 'CV', kode: 'CV-0001', nama: 'Ayam Fillet Dada', qty: 5 }, stock)).toBeNull();
    expect(buildHoldMutationOption({ queueStatus: 'HOLD', entity: 'CV', kode: 'CV-0001', nama: 'Ayam Fillet Dada', qty: 5 }, stock)).toBeNull();
  });

  it('never recommends consuming partner stock below its live minimum', () => {
    const stock = [
      { kode: 'CV-0001', nama: 'Ayam Fillet Dada', entitas: 'CV', stockAkhir: 2, stockAman: 5, satuan: 'Pack' },
      { kode: 'PT-0001', nama: 'Ayam Fillet Dada', entitas: 'PT', stockAkhir: 7, stockAman: 7, satuan: 'Pack' },
    ];
    expect(buildHoldMutationOption({ queueStatus: 'HOLD', entity: 'CV', kode: 'CV-0001', nama: 'Ayam Fillet Dada', qty: 5 }, stock)).toBeNull();
  });

  it('limits the suggested quantity to partner surplus above its minimum', () => {
    const stock = [
      { kode: 'CV-0002', nama: 'Ayam Fillet Paha', entitas: 'CV', stockAkhir: 1, stockAman: 5, satuan: 'Pack' },
      { kode: 'PT-0002', nama: 'Ayam Fillet Paha', entitas: 'PT', stockAkhir: 9, stockAman: 6, satuan: 'Pack' },
    ];
    const option = buildHoldMutationOption({ queueStatus: 'HOLD', entity: 'CV', kode: 'CV-0002', nama: 'Ayam Fillet Paha', qty: 6 }, stock);
    expect(option).toMatchObject({ suggestedQty: 3, partnerMinimum: 6, availableSurplus: 3, canCoverFull: false });
  });
});

describe('buildHoldMutationOption official pair validation', () => {
  const heldRow = {
    queueStatus: 'HOLD',
    entity: 'CV',
    kode: 'CV-0079',
    nama: 'Saos Nasgor Merah',
    qty: 2,
    satuan: 'Pack',
  };
  const stockItem = (entity, kode, nama, stockAkhir, stockAman = 5) => ({
    entity, kode, nama, satuan: 'Pack', stockAkhir, stockAman,
  });

  it('blocks catalog pairs marked identity_review=true', () => {
    const stock = [
      stockItem('CV', 'CV-0079', 'Saos Nasgor Merah', 0),
      stockItem('PT', 'PT-0039', 'Saos Nasgor Merah', 20),
    ];
    expect(buildHoldMutationOption(heldRow, stock)).toBeNull();
  });

  it('blocks same-name stock that does not match the official paired SKU', () => {
    const row = { ...heldRow, kode: 'CV-0001', nama: 'Ayam Fillet Dada' };
    const stock = [
      stockItem('CV', 'CV-0001', 'Ayam Fillet Dada', 0),
      stockItem('PT', 'PT-0039', 'Ayam Fillet Dada', 20),
    ];
    expect(buildHoldMutationOption(row, stock)).toBeNull();
  });

  it('keeps a verified official CV/PT pair eligible', () => {
    const row = { ...heldRow, kode: 'CV-0001', nama: 'Ayam Fillet Dada' };
    const stock = [
      stockItem('CV', 'CV-0001', 'Ayam Fillet Dada', 0),
      stockItem('PT', 'PT-0001', 'Ayam Fillet Dada', 20),
    ];
    expect(buildHoldMutationOption(row, stock)?.fromKode).toBe('PT-0001');
  });
});


describe('buildHoldMutationOption uses the live H:I pair supplied by preflight', () => {
  it('accepts WK/MM partner codes from the official H:I mapping without CSV, name, gramasi, or surplus gates', () => {
    const row = {
      queueStatus: 'HOLD',
      entity: 'CV',
      kode: 'CV-UNLISTED-01',
      nama: 'Nama pada transaksi',
      qty: 50,
      satuan: 'Pack',
      holdLane: 'holdMutasi',
      partnerCode: 'WK-UNLISTED-02',
      partnerEntity: 'PT',
    };
    const stock = [
      { entity: 'CV', kode: 'CV-UNLISTED-01', nama: 'Nama CV', satuan: 'Pack', stockAkhir: 0, stockAman: 100 },
      { entity: 'PT', kode: 'WK-UNLISTED-02', nama: 'Nama PT berbeda', satuan: 'Pack', stockAkhir: 2, stockAman: 50 },
    ];
    expect(buildHoldMutationOption(row, stock)).toMatchObject({
      fromEntity: 'PT',
      toEntity: 'CV',
      fromKode: 'WK-UNLISTED-02',
      toKode: 'CV-UNLISTED-01',
      currentStock: 0,
      partnerStock: 2,
      suggestedQty: 50,
      requiresOperatorQty: true,
    });
  });

  it('accepts MM partner codes from the server pair map even when partner stock is below its minimum', () => {
    const row = {
      queueStatus: 'HOLD',
      entity: 'PT',
      kode: 'MM-UNLISTED-03',
      qty: 12,
      holdLane: 'holdMutasi',
      partnerCode: 'CV-UNLISTED-04',
      partnerEntity: 'CV',
    };
    const stock = [
      { entity: 'PT', kode: 'MM-UNLISTED-03', nama: 'Item PT', stockAkhir: 0 },
      { entity: 'CV', kode: 'CV-UNLISTED-04', nama: 'Item CV', stockAkhir: 1, stockAman: 99 },
    ];
    expect(buildHoldMutationOption(row, stock)).toMatchObject({
      fromEntity: 'CV',
      toEntity: 'PT',
      fromKode: 'CV-UNLISTED-04',
      toKode: 'MM-UNLISTED-03',
      suggestedQty: 12,
      requiresOperatorQty: true,
    });
  });
});
