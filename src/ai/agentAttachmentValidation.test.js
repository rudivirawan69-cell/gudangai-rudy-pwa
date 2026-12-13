import { describe, expect, it, vi } from 'vitest';

const { fixtureRows } = vi.hoisted(() => ({ fixtureRows: [
  { rawName: 'Mie Asmara Baru', qty: 100, sourceIndex: 1 },
  { rawName: 'Bumbu Mie Asmara', qty: 25, sourceIndex: 2 },
] }));
vi.mock('../data/api', () => ({ callBackendAction: vi.fn(async () => ({ success: true, completeness: { ok: true, countDiff: 0, grandTotalDiff: 0 }, items: fixtureRows.map((row,index) => ({ nama: row.rawName, totalQty: row.qty, qty: row.qty, kode: index ? 'WK-0019' : 'WK-0013', satuan:'Pack', entitas:'PT', status:'MATCHED' })) })) }));
vi.mock('../data/pdfValidate', () => ({
  extractTextFromImage: vi.fn(async () => ({
    ok: true,
    text: 'Mie Asmara Baru 100\nBumbu Mie Asmara 25',
    method: 'preprocessed-image',
    orderSummary: { items: fixtureRows },
  })),
  extractOrderRecapFromPdf: vi.fn(async () => ({ ok: true, text: 'Mie Asmara Baru 100\nBumbu Mie Asmara 25', method: 'pdf-all-pages-rightmost-total', pageCount: 2, pagesRead: 2, documentGrandTotal: 125, items: fixtureRows.map((row) => ({ nama: row.rawName, totalQty: row.qty })) })),
  parseLinesFromText: vi.fn(() => fixtureRows),
  validateItems: vi.fn((rows, entity) => ({
    matched: rows.map((row, index) => ({ ...row, status: 'matched', kode: index ? 'WK-0019' : 'WK-0013', name: row.rawName })),
    ambiguous: [], unmatched: [], entity,
  })),
}));

import { formatAgentAttachmentContext, readAndValidateAgentAttachment } from './agentAttachmentValidation';
import { validateItems, extractOrderRecapFromPdf } from '../data/pdfValidate';
import { callBackendAction } from '../data/api';

describe('Rubee attachment validation', () => {
  it('extracts every PDF page, validates only name/total columns, and sends completeness expectations', async () => {
    const result = await readAndValidateAgentAttachment({ name: 'rekap.pdf', type: 'application/pdf', size: 1024 }, 'PT');
    expect(validateItems).toHaveBeenCalledWith(fixtureRows.map((row,index) => ({ rawName: row.rawName, qty: row.qty, sourceIndex: index + 1 })), 'PT', { includeRawMaterials: false });
    expect(callBackendAction).toHaveBeenCalledWith('validateImportedItems', { entitas: 'ALL', mergeDuplicates: true, expectedItemCount: 2, expectedGrandTotal: 125, items: [{ nama: 'Mie Asmara Baru', totalQty: 100 }, { nama: 'Bumbu Mie Asmara', totalQty: 25 }] }, 'POST');
    expect(result.pagesRead).toBe(2);
    expect(result.completeness.ok).toBe(true);
    expect(result.totals).toEqual([
      { code: 'WK-0013', name: 'Mie Asmara Baru', qty: 100, status: 'MATCHED' },
      { code: 'WK-0019', name: 'Bumbu Mie Asmara', qty: 25, status: 'MATCHED' },
    ]);
    expect(formatAgentAttachmentContext(result)).toContain('WK-0013 · Mie Asmara Baru: 100');
    expect(formatAgentAttachmentContext(result)).toContain('WK-0019 · Bumbu Mie Asmara: 25');
  });

  it('keeps the backend completeness mismatch locked and exposes exact differences', async () => {
    callBackendAction.mockResolvedValueOnce({
      success: true,
      completeness: { ok: false, code: 'RECAP_COUNT_MISMATCH', countDiff: -1, grandTotalDiff: 0 },
      items: [],
    });
    const result = await readAndValidateAgentAttachment({ name: 'rekap.pdf', type: 'application/pdf', size: 1024 }, 'ALL');
    expect(result.completeness).toMatchObject({ ok: false, code: 'RECAP_COUNT_MISMATCH', countDiff: -1, grandTotalDiff: 0 });
    expect(formatAgentAttachmentContext(result)).toContain('selisih baris=-1');
  });

  it('counts duplicate source rows before merge and verifies their combined quantity', async () => {
    extractOrderRecapFromPdf.mockResolvedValueOnce({
      ok: true, pageCount: 2, pagesRead: 2, documentGrandTotal: 15, method: 'pdf-all-pages-rightmost-total',
      items: [
        { nama: 'Ayam Fillet Dada', totalQty: 4, pageNo: 1 },
        { nama: 'Ayam Fillet Dada', totalQty: 6, pageNo: 2 },
        { nama: 'Saus Ayam', totalQty: 5, pageNo: 2 },
      ],
    });
    callBackendAction.mockResolvedValueOnce({
      success: true, completeness: { ok: true, countDiff: 0, grandTotalDiff: 0 },
      items: [
        { nama: 'Ayam Fillet Dada', totalQty: 10, qty: 10, kode: 'PT-0001', entitas: 'PT', status: 'MATCHED' },
        { nama: 'Saus Ayam', totalQty: 5, qty: 5, kode: 'PT-0002', entitas: 'PT', status: 'MATCHED' },
      ],
    });
    const result = await readAndValidateAgentAttachment({ name: 'duplikat.pdf', type: 'application/pdf', size: 2048 }, 'ALL');
    expect(callBackendAction).toHaveBeenLastCalledWith('validateImportedItems', {
      entitas: 'ALL', mergeDuplicates: true, expectedItemCount: 3, expectedGrandTotal: 15,
      items: [
        { nama: 'Ayam Fillet Dada', totalQty: 4 },
        { nama: 'Ayam Fillet Dada', totalQty: 6 },
        { nama: 'Saus Ayam', totalQty: 5 },
      ],
    }, 'POST');
    expect(result.sourceRows).toHaveLength(3);
    expect(result.duplicateGroups).toEqual([expect.objectContaining({
      nama: 'Ayam Fillet Dada', occurrenceCount: 2, combinedQty: 10, sourceIndexes: [1, 2],
    })]);
    expect(result.expectedItemCount).toBe(3);
    expect(result.expectedGrandTotal).toBe(15);
    expect(result.completeness.ok).toBe(true);
    expect(formatAgentAttachmentContext(result)).toContain('Ayam Fillet Dada ×2 = 10');
  });

  it('rejects oversized and unsupported files before extraction', async () => {
    await expect(readAndValidateAgentAttachment({ name: 'large.pdf', type: 'application/pdf', size: 12 * 1024 * 1024 + 1 }, 'ALL'))
      .rejects.toThrow('melebihi batas 12 MB');
    await expect(readAndValidateAgentAttachment({ name: 'script.js', type: 'text/javascript', size: 100 }, 'ALL'))
      .rejects.toThrow('Lampirkan PDF atau gambar');
  });
});
