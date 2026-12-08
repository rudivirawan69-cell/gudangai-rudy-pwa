import { extractTextFromImage, extractTextFromPdf, parseLinesFromText, validateItems } from '../data/pdfValidate';

export async function readAndValidateAgentAttachment(file, entity) {
  const fileType = String(file?.type || '');
  if (!file || !(fileType === 'application/pdf' || fileType.startsWith('image/'))) throw new Error('Lampirkan PDF atau gambar yang didukung.');
  if (Number(file.size) > 12 * 1024 * 1024) throw new Error(`${file.name} melebihi batas 12 MB.`);
  const extracted = fileType === 'application/pdf' ? await extractTextFromPdf(file) : await extractTextFromImage(file);
  if (!extracted?.ok) throw new Error(`Lampiran ${file.name} tidak dapat dibaca: ${extracted?.error || 'format tidak didukung'}`);

  const extractedText = String(extracted.text || '').slice(0, 18_000);
  const sourceRows = extracted.orderSummary?.items?.length
    ? extracted.orderSummary.items.map((row, index) => ({
      rawName: row.rawName, qty: row.qty, sourceIndex: index + 1, sourceLine: row.sourceLine,
    }))
    : parseLinesFromText(extractedText);
  const validation = validateItems(sourceRows, entity, { includeRawMaterials: false });
  const totals = new Map();
  validation.matched.forEach((row) => {
    const key = `${row.kode || 'SKU?'} · ${row.name || row.rawName}`;
    const current = totals.get(key) || { code: row.kode || null, name: row.name || row.rawName, qty: 0 };
    current.qty += Number(row.qty || 0);
    totals.set(key, current);
  });
  return {
    fileName: String(file.name || 'lampiran').slice(0, 180),
    entity,
    method: extracted.method || (file.type === 'application/pdf' ? 'pdf-text' : 'image-ocr'),
    extractedText,
    totals: [...totals.values()],
    matchedRows: validation.matched,
    reviewRows: [...validation.ambiguous, ...validation.unmatched],
    sourceRowCount: sourceRows.length,
    orderSummary: extracted.orderSummary?.items || [],
  };
}

export function formatAgentAttachmentContext(result) {
  const totals = result.totals.map((row) => `${row.code || 'SKU tidak tersedia'} · ${row.name}: ${row.qty}`).join('\n');
  const review = result.reviewRows.map((row) => `${row.rawName}: ${row.qty} (${row.note})`).join('\n');
  const orderTotals = result.orderSummary.length
    ? `\nAngka kolom TOTAL yang terbaca dari gambar: ${result.orderSummary.map((row) => `${row.rawName}: ${row.qty}`).join('; ')}`
    : '';
  const sourceText = result.sourceRowCount ? '' : `\nTeks sumber terbatas (bukan hasil validasi):\n${result.extractedText.slice(0, 3000)}`;
  return `Lampiran ${result.fileName} (${result.method}, entitas ${result.entity}).\nHasil validasi master per baris, dikelompokkan deterministik per kode SKU:\n${totals || 'Belum ada baris yang cocok master.'}\nBaris yang perlu verifikasi manual:\n${review || 'Tidak ada.'}${orderTotals}${sourceText}`;
}
