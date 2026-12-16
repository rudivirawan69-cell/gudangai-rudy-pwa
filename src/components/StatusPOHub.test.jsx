import { describe, expect, it } from 'vitest';
import { normalizeStatusPO } from './StatusPOHub';

describe('Status PO quantity reconciliation', () => {
  it('derives item status and donut counts from received quantities, not stale text labels', () => {
    const result = normalizeStatusPO({
      success: true,
      summary: { itemMenunggu: 0, itemSebagian: 0, itemSelesai: 2 },
      items: [
        { itemNo: 1, nama: 'Ayam Fillet', qtyPO: 20, qtyDatang: 8, status: 'SELESAI' },
        { itemNo: 2, nama: 'Sosis', qtyPO: 20, qtyDatang: 20, status: 'MENUNGGU' },
      ],
    });
    expect(result.items.map((item) => item.status)).toEqual(['Sebagian', 'Selesai']);
    expect(result.summary).toMatchObject({
      totalItem: 2, itemMenunggu: 0, itemSebagian: 1, itemSelesai: 1,
      totalQty: 40, datang: 28, belumDatang: 12,
    });
  });

  it('moves an expired PO into the previous period without leaving stale current totals', () => {
    const result = normalizeStatusPO({
      success: true,
      periodStatus: 'TERTUNDA',
      summary: { totalPOQty: 40, totalKonfirmasiQty: 15, totalSisaQty: 25, itemSebagian: 1 },
      items: [{ itemNo: 1, nama: 'Ayam Fillet', qtyPO: 40, qtyDatang: 15, status: 'SEBAGIAN' }],
    });
    expect(result.items).toHaveLength(0);
    expect(result.summary).toMatchObject({
      totalItem: 0, totalQty: 0, datang: 0, belumDatang: 0,
      itemMenunggu: 0, itemSebagian: 0, itemSelesai: 0,
    });
    expect(result.previousWeek.summary).toMatchObject({
      totalItem: 1, totalQty: 40, datang: 15, belumDatang: 25, itemSebagian: 1,
    });
  });

  it('uses textual status only when PO quantity is unavailable', () => {
    const result = normalizeStatusPO({
      success: true,
      items: [{ itemNo: 1, nama: 'Ayam Fillet', status: 'SEBAGIAN' }],
    });
    expect(result.items[0].status).toBe('Sebagian');
    expect(result.summary.itemSebagian).toBe(1);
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

  it('preserves actual receipt dates separately from planned dates and per-entity remaining quantities', () => {
    const result = normalizeStatusPO({
      success: true,
      items: [{ itemNo: 7, nama: 'Ayam Fillet', qtyPO: 14, qtyDatang: 9, poCV: 8, poPT: 6,
        qtyDatangCV: 5, qtyDatangPT: 4, qtyBelumDatangCV: 3, qtyBelumDatangPT: 2,
        tglKedatangan: '2026-12-18', tglDatangAktual: '2026-12-16',
        tglDatangAktualCV: '2026-12-16', tglDatangAktualPT: '2026-12-17', status: 'SEBAGIAN' }],
    });
    expect(result.items[0]).toMatchObject({ tglRencana: '2026-12-18', tglDatangAktual: '2026-12-16',
      tglDatangAktualCV: '2026-12-16', tglDatangAktualPT: '2026-12-17', qtyBelumDatangCV: 3, qtyBelumDatangPT: 2 });
  });

  it('does not invent CV/PT remaining quantities when backend has not returned an entity breakdown', () => {
    const result = normalizeStatusPO({ success: true, items: [{ itemNo: 9, nama: 'Daging', qtyPO: 14, qtyDatang: 6, poCV: 8, poPT: 6, status: 'SEBAGIAN' }] });
    expect(result.items[0].qtyBelumDatangCV).toBeNull();
    expect(result.items[0].qtyBelumDatangPT).toBeNull();
    expect(result.items[0].qtyDatangCV).toBeNull();
    expect(result.items[0].qtyDatangPT).toBeNull();
  });

});
