export const WAREHOUSE = Object.freeze({ FRONT: 'FRONT', BACK: 'BACK', COMBINED: 'COMBINED' });

export const WAREHOUSE_LABEL = Object.freeze({
  FRONT: 'Gudang Depan',
  BACK: 'Gudang Belakang',
  COMBINED: 'Gabungan Gudang',
});

const ENTITY_PREFIX = Object.freeze({
  CV: 'CV', PT: 'PT', WK: 'PT', MM: 'PT', BBCV: 'CV', BBPT: 'PT', BB: 'BAHAN_BAKU',
});

export function normalizeItemCode(value) {
  return value == null ? '' : String(value).replace(/\s+/g, '').toUpperCase();
}

export function prefixOf(code) {
  return normalizeItemCode(code).match(/^([A-Z]{2,4})-/)?.[1] || '';
}

export function entityOf(code) {
  const prefix = prefixOf(code);
  return ENTITY_PREFIX[prefix] || prefix;
}

export function toNum(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const text = String(value ?? '').replace(/\s+/g, '');
  if (!text || text === '-') return 0;
  const normalized = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)
    ? text.replace(/\./g, '').replace(',', '.')
    : text.replace(',', '.');
  const number = Number.parseFloat(normalized);
  return Number.isFinite(number) ? number : 0;
}

export function classifyStatus(akhir, aman) {
  const current = toNum(akhir);
  const minimum = toNum(aman);
  if (current <= 0) return 'HABIS';
  if (minimum > 0 && current < minimum) return 'DI_BAWAH_AMAN';
  return 'AMAN';
}

function resolveEntityForCode(entity, itemCode) {
  const inferred = entityOf(itemCode);
  if (inferred === 'CV' || inferred === 'PT') return inferred;
  return String(entity || inferred || '').trim().toUpperCase();
}

export function itemIdentity(warehouseId, entity, itemCode) {
  return [String(warehouseId || '').toUpperCase(), resolveEntityForCode(entity, itemCode), normalizeItemCode(itemCode)].join('|');
}

function normalizeStockItem(raw, warehouseId) {
  if (!raw || typeof raw !== 'object') return null;
  const kode = normalizeItemCode(raw.kode || raw.kodeBarang || raw.code || raw.itemCode);
  if (!kode) return null;
  const entity = resolveEntityForCode(raw.entitas || raw.entity, kode);
  const akhir = toNum(raw.akhir ?? raw.stockAkhir ?? raw.qty ?? raw.stock ?? raw.stok);
  const aman = toNum(raw.aman ?? raw.stockAman ?? raw.min ?? raw.minimum);
  return {
    identity: itemIdentity(warehouseId, entity, kode),
    warehouseId,
    warehouseLabel: WAREHOUSE_LABEL[warehouseId] || warehouseId,
    entity,
    kode,
    nama: String(raw.nama || raw.namaBarang || raw.name || '').trim(),
    satuan: String(raw.satuan || raw.unit || '').trim(),
    divisi: String(raw.divisi || '').trim(),
    awal: toNum(raw.awal ?? raw.stockAwal),
    masuk: toNum(raw.masuk ?? raw.barangMasuk),
    keluar: toNum(raw.keluar ?? raw.barangKeluar),
    rusak: toNum(raw.rusak ?? raw.barangRusak),
    akhir,
    aman,
    po: toNum(raw.po),
    ket: String(raw.ket || raw.keterangan || '').trim(),
    status: String(raw.status || classifyStatus(akhir, aman)).toUpperCase(),
    sourceReadAt: raw.sourceReadAt || raw.updatedAt || null,
    rawSource: warehouseId,
  };
}

export const normalizeFrontStockItem = (raw) => normalizeStockItem(raw, WAREHOUSE.FRONT);
export const normalizeBackStockItem = (raw) => normalizeStockItem(raw, WAREHOUSE.BACK);

export function normalizeHistoryEntry(raw, warehouseId = WAREHOUSE.FRONT) {
  if (!raw || typeof raw !== 'object') return null;
  const kode = normalizeItemCode(raw.kode || raw.kodeBarang || raw.code || raw.itemCode);
  const statusRaw = String(raw.status || raw.state || raw.syncStatus || '').trim();
  const statusText = statusRaw.toLowerCase();
  const typeRaw = String(raw.type || raw.tipe || raw.jenis || raw.action || '').trim();
  const typeText = typeRaw.toLowerCase();
  const type = typeText.includes('masuk') || typeText === 'in' ? 'MASUK'
    : typeText.includes('keluar') || typeText === 'out' ? 'KELUAR'
    : typeText.includes('rusak') || typeText.includes('damage') ? 'RUSAK' : typeRaw;
  return {
    ...raw,
    identity: itemIdentity(warehouseId, raw.entitas || raw.entity, kode),
    warehouseId,
    warehouseLabel: WAREHOUSE_LABEL[warehouseId] || warehouseId,
    kode,
    nama: String(raw.nama || raw.name || raw.namaBarang || raw.itemName || '').trim(),
    satuan: String(raw.satuan || raw.unit || raw.uom || '').trim(),
    entity: resolveEntityForCode(raw.entitas || raw.entity, kode),
    type,
    tanggal: raw.tanggal || raw.tanggalTransaksi || raw.date || null,
    createdAt: raw.createdAt || raw.created_at || raw.timestamp || raw.updatedAt || null,
    status: statusText.includes('digantikan') || statusText.includes('replaced') ? 'DIGANTIKAN'
      : statusText.includes('batal') || statusText.includes('cancel') ? 'DIBATALKAN'
      : statusText.includes('gagal') || statusText.includes('fail') || statusText.includes('error') ? 'GAGAL'
      : statusText.includes('perlu') || statusText.includes('review') ? 'PERLU CEK' : 'OK',
    qty: toNum(raw.qty ?? raw.jumlah ?? raw.quantity),
    sourceReadAt: raw.sourceReadAt || null,
  };
}

export function mergeStockLists(front = [], back = []) {
  const frontItems = front.map(normalizeFrontStockItem).filter(Boolean);
  const backItems = back.map(normalizeBackStockItem).filter(Boolean);
  const items = [...frontItems, ...backItems];
  const byCode = Object.create(null);
  for (const item of items) (byCode[item.kode] ||= []).push(item);
  const codes = Object.keys(byCode);
  const bothCount = codes.filter((code) => byCode[code].some((item) => item.warehouseId === WAREHOUSE.FRONT) && byCode[code].some((item) => item.warehouseId === WAREHOUSE.BACK)).length;
  const onlyFrontCount = codes.filter((code) => byCode[code].length === 1 && byCode[code][0].warehouseId === WAREHOUSE.FRONT).length;
  const onlyBackCount = codes.filter((code) => byCode[code].length === 1 && byCode[code][0].warehouseId === WAREHOUSE.BACK).length;
  return {
    items,
    byCode,
    summary: { totalUniqueCodes: codes.length, bothCount, onlyFrontCount, onlyBackCount, frontCount: frontItems.length, backCount: backItems.length },
  };
}
