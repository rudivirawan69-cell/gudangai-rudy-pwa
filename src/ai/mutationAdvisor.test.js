import { describe, expect, it } from 'vitest';
import { buildHoldMutationOption } from './mutationAdvisor.js';

const heldRow = {
  queueStatus: 'HOLD',
  entity: 'CV',
  kode: 'CV-0079',
  nama: 'Saos Nasgor Merah',
  qty: 2,
  satuan: 'Pack',
};

function stockItem(entity, kode, nama, stockAkhir, stockAman = 5) {
  return { entity, kode, nama, satuan: 'Pack', stockAkhir, stockAman };
}

describe('buildHoldMutationOption official pair validation', () => {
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
