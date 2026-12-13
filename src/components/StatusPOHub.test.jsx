import { describe, expect, it } from 'vitest';
import { normalizeStatusPO } from './StatusPOHub';

describe('Status PO quantity reconciliation', () => {
  it('preserves the backend item status even when quantities appear inconsistent', () => {
    const result = normalizeStatusPO({
      success: true,
      items: [{ itemNo: 1, nama: 'Ayam Fillet', qtyPO: 20, qtyDatang: 8, status: 'SELESAI' }],
    });
    expect(result.items[0].status).toBe('Selesai');
    expect(result.summary.itemSelesai).toBe(1);
    expect(result.summary.itemSebagian).toBe(0);
  });

  it('preserves the backend pending status when received quantity meets PO quantity', () => {
    const result = normalizeStatusPO({
      success: true,
      items: [{ itemNo: 1, nama: 'Ayam Fillet', qtyPO: 20, qtyDatang: 20, status: 'MENUNGGU' }],
    });
    expect(result.items[0].status).toBe('Menunggu');
    expect(result.summary.itemSelesai).toBe(0);
    expect(result.summary.itemMenunggu).toBe(1);
  });

  it('keeps the textual status fallback when quantity data is unavailable', () => {
    const result = normalizeStatusPO({
      success: true,
      items: [{ itemNo: 1, nama: 'Ayam Fillet', status: 'SEBAGIAN' }],
    });
    expect(result.items[0].status).toBe('Sebagian');
  });
  it('preserves separate CV/PT arrival quantities and unassigned matching arrivals', () => {
    const result = normalizeStatusPO({
      success: true,
      items: [{
        itemNo: 1, nama: 'Ayam Fillet', qtyPO: 14, qtyDatang: 9,
        poCV: 8, poPT: 6, qtyDatangCV: 5, qtyDatangPT: 3,
        qtyDatangTidakTerpetakan: 1, qtyBelumDatangCV: 3, qtyBelumDatangPT: 3,
        status: 'SEBAGIAN',
      }],
    });
    expect(result.items[0]).toMatchObject({
      poCV: 8, poPT: 6, qtyDatangCV: 5, qtyDatangPT: 3,
      qtyDatangTidakTerpetakan: 1, qtyBelumDatangCV: 3, qtyBelumDatangPT: 3,
    });
  });

});
