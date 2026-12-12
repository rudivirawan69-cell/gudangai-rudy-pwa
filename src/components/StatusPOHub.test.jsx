import { describe, expect, it } from 'vitest';
import { normalizeStatusPO } from './StatusPOHub';

describe('Status PO quantity reconciliation', () => {
  it('does not label an item complete when the received quantity is below the PO quantity', () => {
    const result = normalizeStatusPO({
      success: true,
      items: [{ itemNo: 1, nama: 'Ayam Fillet', qtyPO: 20, qtyDatang: 8, status: 'SELESAI' }],
    });
    expect(result.items[0].status).toBe('Sebagian');
    expect(result.summary.itemSelesai).toBe(0);
    expect(result.summary.itemSebagian).toBe(1);
  });

  it('does not label an item pending when the received quantity meets the PO quantity', () => {
    const result = normalizeStatusPO({
      success: true,
      items: [{ itemNo: 1, nama: 'Ayam Fillet', qtyPO: 20, qtyDatang: 20, status: 'MENUNGGU' }],
    });
    expect(result.items[0].status).toBe('Selesai');
    expect(result.summary.itemSelesai).toBe(1);
    expect(result.summary.itemMenunggu).toBe(0);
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
