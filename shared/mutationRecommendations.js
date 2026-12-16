const ENTITY_BY_PREFIX = Object.freeze({ CV: 'CV', PT: 'PT', WK: 'PT', MM: 'PT' });

function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('id-ID')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  const text = String(value ?? '').replace(/\s+/g, '');
  if (!text || text === '-') return NaN;
  const normalized = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)
    ? text.replace(/\./g, '').replace(',', '.')
    : text.replace(',', '.');
  const number = Number.parseFloat(normalized);
  return Number.isFinite(number) ? number : NaN;
}

function entityOf(item) {
  const explicit = String(item?.entitas || item?.entity || '').trim().toUpperCase();
  if (explicit === 'CV' || explicit === 'PT') return explicit;
  const prefix = String(item?.kode || item?.kodeBarang || '').trim().toUpperCase().split('-')[0];
  return ENTITY_BY_PREFIX[prefix] || '';
}

function normalizeItem(item) {
  if (!item || typeof item !== 'object') return null;
  const kode = String(item.kode || item.kodeBarang || item.code || '').replace(/\s+/g, '').toUpperCase();
  const entity = entityOf(item);
  const nama = String(item.nama || item.namaBarang || item.name || '').trim();
  const satuan = String(item.satuan || item.unit || item.uom || '').trim();
  const size = String(item.size || item.ukuran || item.Size || '').trim();
  const stock = toNumber(item.stockAkhir ?? item.akhir ?? item.stok ?? item.stock ?? item.qty);
  const minimum = toNumber(item.stockAman ?? item.aman ?? item.min ?? item.minimum);
  if (!kode || !['CV', 'PT'].includes(entity) || !nama || !satuan ||
      !Number.isFinite(stock) || stock < 0 || !Number.isFinite(minimum) || minimum <= 0) return null;
  const matchKey = [normalizeText(nama), normalizeText(satuan), normalizeText(size)].join('|');
  if (!matchKey || matchKey.startsWith('|')) return null;
  return { kode, entity, nama, satuan, size, stock, minimum, matchKey };
}

function quantityForUnit(value, unit) {
  const wholeUnits = /^(pack|pak|pcs|pc|piece|unit|box|dus|karton|buah|butir|botol|sachet)$/i.test(normalizeText(unit));
  return wholeUnits ? Math.floor(value) : Math.floor(value * 100) / 100;
}

/**
 * Deterministic CV↔PT stock balancing recommendations.
 * Requires one unambiguous exact name + unit + size match per entity and a
 * canonical sourceReadAt timestamp. It never writes stock or creates a draft.
 */
export function buildMutationRecommendations(items, { warehouseId = 'FRONT', sourceReadAt, limit = 50 } = {}) {
  const warehouse = String(warehouseId || '').trim().toUpperCase();
  if (!['FRONT', 'BACK'].includes(warehouse)) {
    return { ok: false, code: 'WAREHOUSE_INVALID', recommendations: [] };
  }
  if (typeof sourceReadAt !== 'string' || !Number.isFinite(Date.parse(sourceReadAt)) ||
      new Date(Date.parse(sourceReadAt)).toISOString() !== sourceReadAt) {
    return { ok: false, code: 'SOURCE_TIMESTAMP_INVALID', recommendations: [] };
  }
  if (!Array.isArray(items)) return { ok: false, code: 'STOCK_ITEMS_INVALID', recommendations: [] };

  const groups = new Map();
  for (const raw of items) {
    const item = normalizeItem(raw);
    if (!item) continue;
    const group = groups.get(item.matchKey) || { CV: [], PT: [] };
    group[item.entity].push(item);
    groups.set(item.matchKey, group);
  }

  const recommendations = [];
  for (const [matchKey, group] of groups) {
    if (group.CV.length !== 1 || group.PT.length !== 1) continue;
    const [cv] = group.CV;
    const [pt] = group.PT;
    const cvShort = cv.stock < cv.minimum;
    const ptShort = pt.stock < pt.minimum;
    const cvSurplus = cv.stock > cv.minimum;
    const ptSurplus = pt.stock > pt.minimum;
    let source;
    let target;
    if (cvShort && ptSurplus) { source = pt; target = cv; }
    else if (ptShort && cvSurplus) { source = cv; target = pt; }
    else continue;

    const surplus = source.stock - source.minimum;
    const deficit = target.minimum - target.stock;
    const suggestedQty = quantityForUnit(Math.min(surplus, deficit), source.satuan);
    if (!Number.isFinite(suggestedQty) || suggestedQty <= 0) continue;

    recommendations.push({
      warehouseId: warehouse,
      fromEntity: source.entity,
      toEntity: target.entity,
      fromKode: source.kode,
      toKode: target.kode,
      nama: target.nama,
      satuan: target.satuan,
      suggestedQty,
      fromStock: source.stock,
      fromMinimum: source.minimum,
      toStock: target.stock,
      toMinimum: target.minimum,
      stockReadAt: sourceReadAt,
      matchKey,
      reason: `${target.entity} ${target.stock} < minimum ${target.minimum}; ${source.entity} ${source.stock} > minimum ${source.minimum}. Qty dibatasi oleh defisit dan surplus yang tersedia.`,
      stockSnapshot: {
        warehouseId: warehouse,
        sourceReadAt,
        matchKey,
        from: { entity: source.entity, kode: source.kode, stock: source.stock, minimum: source.minimum },
        to: { entity: target.entity, kode: target.kode, stock: target.stock, minimum: target.minimum },
      },
    });
  }

  recommendations.sort((a, b) => {
    const aRatio = a.toMinimum > 0 ? a.toStock / a.toMinimum : 1;
    const bRatio = b.toMinimum > 0 ? b.toStock / b.toMinimum : 1;
    return aRatio - bRatio || a.nama.localeCompare(b.nama, 'id');
  });
  return { ok: true, code: 'OK', warehouseId: warehouse, sourceReadAt, recommendations: recommendations.slice(0, Math.max(1, Math.min(100, Number(limit) || 50))) };
}
