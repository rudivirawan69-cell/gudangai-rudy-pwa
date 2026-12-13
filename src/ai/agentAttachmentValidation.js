import { extractTextFromImage, extractOrderRecapFromPdf, validateItems } from '../data/pdfValidate';
import { callBackendAction } from '../data/api';

export async function readAndValidateAgentAttachment(file, entity = 'ALL', onProgress) {
  const fileType = String(file?.type || '');
  if (!file || !(fileType === 'application/pdf' || fileType.startsWith('image/'))) throw new Error('Lampirkan PDF atau gambar yang didukung.');
  if (Number(file.size) > 12 * 1024 * 1024) throw new Error(`${file.name} melebihi batas 12 MB.`);
  const extracted = fileType === 'application/pdf' ? await extractOrderRecapFromPdf(file, onProgress) : await extractTextFromImage(file, onProgress);
  if (!extracted?.ok) throw new Error(`Lampiran ${file.name} tidak dapat dibaca lengkap: ${extracted?.error || 'format tidak didukung'}`);
  const recapRows = Array.isArray(extracted.items) && extracted.items.length
    ? extracted.items.map((row, index) => ({ nama: String(row.nama || row.rawName || '').trim(), totalQty: Number(row.totalQty ?? row.qty), sourceIndex: index + 1, pageNo: row.pageNo }))
    : (extracted.orderSummary?.items || []).map((row, index) => ({ nama: String(row.rawName || row.nama || '').trim(), totalQty: Number(row.qty ?? row.totalQty), sourceIndex: index + 1 }));
  if (!recapRows.length || recapRows.some((row) => !row.nama || !Number.isFinite(row.totalQty) || row.totalQty < 0)) throw new Error('Ekstraksi rekap tidak lengkap: setiap baris harus memiliki Nama Barang dan Total Qty kolom paling kanan.');
  const duplicateMap = new Map();
  for (const row of recapRows) {
    const key = row.nama.normalize('NFKC').toLocaleLowerCase('id-ID').replace(/[^\\p{L}\\p{N}]+/gu, ' ').trim();
    if (!duplicateMap.has(key)) duplicateMap.set(key, []);
    duplicateMap.get(key).push(row);
  }
  const duplicateGroups = [...duplicateMap.entries()].filter(([, rows]) => rows.length > 1).map(([normalizedName, rows]) => ({
    normalizedName, nama: rows[0].nama, sourceIndexes: rows.map((row) => row.sourceIndex),
    occurrenceCount: rows.length, combinedQty: rows.reduce((sum, row) => sum + row.totalQty, 0),
  }));
  // Count and total are measured BEFORE backend mergeDuplicates so duplicate
  // source lines cannot disappear from the completeness check.
  const expectedItemCount = recapRows.length;
  const expectedGrandTotal = recapRows.reduce((sum, row) => sum + row.totalQty, 0);
  const items = recapRows.map(({ nama, totalQty }) => ({ nama, totalQty }));
  const validation = await callBackendAction('validateImportedItems', { entitas: 'ALL', mergeDuplicates: true, expectedItemCount, expectedGrandTotal, items }, 'POST');
  if (!validation || validation.success !== true) throw new Error(validation?.error || validation?.message || 'Backend tidak berhasil memvalidasi rekap order.');
  let completeness = validation.completeness || { ok: false, code: 'COMPLETENESS_MISSING', countDiff: null, grandTotalDiff: null };
  const documentGrandTotal = extracted.documentGrandTotal ?? extracted.orderSummary?.grandTotal ?? null;
  if (fileType === 'application/pdf' && (documentGrandTotal == null || !Number.isFinite(Number(documentGrandTotal)))) completeness = { ...completeness, ok: false, code: 'SOURCE_GRAND_TOTAL_MISSING', grandTotalDiff: null };
  else if (documentGrandTotal != null && Math.abs(Number(documentGrandTotal) - expectedGrandTotal) > 0.000001) completeness = { ...completeness, ok: false, code: 'SOURCE_GRAND_TOTAL_MISMATCH', grandTotalDiff: expectedGrandTotal - Number(documentGrandTotal) };
  const reviewRows = (validation.items || []).filter((row) => String(row.status || '').toUpperCase() === 'REVIEW' || ['AMBIGUOUS_ENTITY_REVIEW', 'FUZZY_REVIEW'].includes(String(row.code || row.reviewCode || '').toUpperCase()));
  const localValidation = validateItems(recapRows.map((row) => ({ rawName: row.nama, qty: row.totalQty, sourceIndex: row.sourceIndex })), 'PT', { includeRawMaterials: false });
  return { fileName: String(file.name || 'lampiran').slice(0, 180), entity, method: extracted.method || (fileType === 'application/pdf' ? 'pdf-all-pages' : 'image-ocr'),
    extractedText: String(extracted.text || '').slice(0, 100000), expectedItemCount, expectedGrandTotal, documentGrandTotal,
    pageCount: extracted.pageCount || 1, pagesRead: extracted.pagesRead || 1, sourceRows: recapRows, duplicateGroups, items: validation.items || [], completeness, reviewRows,
    totals: (validation.items || []).map((row) => ({ code: row.kode || row.kodeBarang || null, name: row.nama || row.name || row.rawName, qty: Number(row.totalQty ?? row.qty) || 0, status: row.status || '' })),
    matchedRows: localValidation.matched, reviewLocalRows: [...localValidation.ambiguous, ...localValidation.unmatched], sourceRowCount: expectedItemCount, orderSummary: recapRows };
}

export function formatAgentAttachmentContext(result) {
  const totals = result.totals.map((row) => `${row.code || 'SKU tidak tersedia'} · ${row.name}: ${row.qty}`).join('\n');
  const review = result.reviewRows.map((row) => `${row.rawName}: ${row.qty} (${row.note})`).join('\n');
  const orderTotals = result.orderSummary.length ? `\nRekap ${result.pagesRead}/${result.pageCount} halaman: ${result.orderSummary.map((row) => `${row.nama}: ${row.totalQty}`).join('; ')}` : '';
  const duplicates = (result.duplicateGroups || []).length ? `\\nDuplikasi sumber terdeteksi (akan digabung backend, semua baris sumber tetap dihitung): ${result.duplicateGroups.map((group) => `${group.nama} ×${group.occurrenceCount} = ${group.combinedQty} (baris ${group.sourceIndexes.join(', ')})`).join('; ')}` : '';\n  const completeness = result.completeness?.ok === false ? `\nVALIDASI DITOLAK: ${result.completeness.code || 'MISMATCH'}; selisih baris=${result.completeness.countDiff ?? '—'}; selisih grand total=${result.completeness.grandTotalDiff ?? '—'}.` : '';
  const sourceText = result.sourceRowCount ? '' : `\nTeks sumber terbatas (bukan hasil validasi):\n${result.extractedText.slice(0, 3000)}`;
  return `Lampiran ${result.fileName} (${result.method}, entitas ${result.entity}).\nHasil validasi master per baris, dikelompokkan deterministik per kode SKU:\n${totals || 'Belum ada baris yang cocok master.'}\nBaris yang perlu verifikasi manual:\n${review || 'Tidak ada.'}${orderTotals}${duplicates}${completeness}${sourceText}`;
}
