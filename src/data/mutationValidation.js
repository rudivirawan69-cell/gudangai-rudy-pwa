export function validateMutationPair(rows) {
  if (!Array.isArray(rows) || rows.length !== 2) return { valid: false, reason: 'Mutasi harus terdiri dari tepat dua transaksi.' };
  const normalized = rows.map((row) => {
    const entity = String(row?.entity || row?.entitas || '').trim().toUpperCase();
    const code = String(row?.kode || row?.kodeBarang || '').trim().toUpperCase();
    const name = String(row?.nama || row?.name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
    const qty = Number(row?.qty ?? row?.jumlah);
    const raw = String(row?.txType || row?.type || row?.jenis || row?.sheet || row?.action || '').trim().toLowerCase();
    const direction = /masuk|inbound/.test(raw) ? 'masuk' : /keluar|outbound/.test(raw) ? 'keluar' : '';
    return { entity, code, name, qty, direction };
  });
  if (normalized.some((row) => !['CV', 'PT'].includes(row.entity))) return { valid: false, reason: 'Entitas mutasi hanya boleh CV atau PT.' };
  if (normalized[0].entity === normalized[1].entity) return { valid: false, reason: 'Mutasi harus menghubungkan dua entitas berbeda: CV dan PT.' };
  if (normalized.some((row) => !row.code)) return { valid: false, reason: 'Kode barang wajib terisi pada kedua entitas.' };
  const sameProduct = normalized.every((row) => row.name) ? normalized[0].name === normalized[1].name : normalized[0].code === normalized[1].code;
  if (!sameProduct) return { valid: false, reason: 'Nama barang pada transaksi keluar dan masuk harus merujuk produk yang sama.' };
  if (normalized.some((row) => !Number.isFinite(row.qty) || row.qty <= 0)) return { valid: false, reason: 'Qty mutasi harus berupa angka positif.' };
  if (normalized[0].qty !== normalized[1].qty) return { valid: false, reason: 'Qty barang keluar dan masuk harus sama.' };
  if (normalized.some((row) => !row.direction)) return { valid: false, reason: 'Arah transaksi harus jelas: barang keluar dan barang masuk.' };
  if (new Set(normalized.map((row) => row.direction)).size !== 2) return { valid: false, reason: 'Pasangan mutasi harus memiliki satu barang keluar dan satu barang masuk.' };
  return { valid: true, reason: '' };
}
