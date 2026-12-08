import { describe, expect, it, vi } from 'vitest';

const { fixtureRows } = vi.hoisted(() => ({ fixtureRows: [
  { rawName: 'Mie Asmara Baru', qty: 100, sourceIndex: 1 },
  { rawName: 'Bumbu Mie Asmara', qty: 25, sourceIndex: 2 },
] }));
vi.mock('../data/pdfValidate', () => ({
  extractTextFromImage: vi.fn(async () => ({
    ok: true,
    text: 'Mie Asmara Baru 100\nBumbu Mie Asmara 25',
    method: 'preprocessed-image',
    orderSummary: { items: fixtureRows },
  })),
  extractTextFromPdf: vi.fn(async () => ({ ok: true, text: 'Mie Asmara Baru 100\nBumbu Mie Asmara 25', method: 'text' })),
  parseLinesFromText: vi.fn(() => fixtureRows),
  validateItems: vi.fn((rows, entity) => ({
    matched: rows.map((row, index) => ({ ...row, status: 'matched', kode: index ? 'WK-0019' : 'WK-0013', name: row.rawName })),
    ambiguous: [], unmatched: [], entity,
  })),
}));

import { formatAgentAttachmentContext, readAndValidateAgentAttachment } from './agentAttachmentValidation';
import { validateItems } from '../data/pdfValidate';

describe('Rubee attachment validation', () => {
  it('extracts image TOTAL rows, validates the selected entity, and aggregates by SKU rather than overlapping names', async () => {
    const result = await readAndValidateAgentAttachment({ name: 'rekap.jpg', type: 'image/jpeg', size: 1024 }, 'PT');
    expect(validateItems).toHaveBeenCalledWith(fixtureRows, 'PT', { includeRawMaterials: false });
    expect(result.totals).toEqual([
      { code: 'WK-0013', name: 'Mie Asmara Baru', qty: 100 },
      { code: 'WK-0019', name: 'Bumbu Mie Asmara', qty: 25 },
    ]);
    expect(formatAgentAttachmentContext(result)).toContain('WK-0013 · Mie Asmara Baru: 100');
    expect(formatAgentAttachmentContext(result)).toContain('WK-0019 · Bumbu Mie Asmara: 25');
  });

  it('rejects oversized and unsupported files before extraction', async () => {
    await expect(readAndValidateAgentAttachment({ name: 'large.pdf', type: 'application/pdf', size: 12 * 1024 * 1024 + 1 }, 'PT'))
      .rejects.toThrow('melebihi batas 12 MB');
    await expect(readAndValidateAgentAttachment({ name: 'script.js', type: 'text/javascript', size: 100 }, 'PT'))
      .rejects.toThrow('Lampirkan PDF atau gambar');
  });
});
