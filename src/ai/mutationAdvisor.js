import officialMutationPairsCsv from '../../shared/official-mutation-pairs.csv?raw';

export function normalizeItemName(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function parseCsvLine(line) {
  const cells = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') { value += '"'; i += 1; }
      else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      cells.push(value.trim());
      value = '';
    } else value += char;
  }
  cells.push(value.trim());
  return cells;
}

const OFFICIAL_MUTATION_PAIRS = officialMutationPairsCsv
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => {
    const [kodeCv, kodePt, namaBarang, identityReview, nameVariationApproved] = parseCsvLine(line);
    return {
      kodeCv: String(kodeCv || '').toUpperCase(),
      kodePt: String(kodePt || '').toUpperCase(),
      namaBarang: normalizeItemName(namaBarang),
      identityReview: String(identityReview || '').toLowerCase() === 'true',
      nameVariationApproved: String(nameVariationApproved || '').toLowerCase() === 'true',
    };
  })
  .filter((pair) => pair.kodeCv && pair.kodePt && pair.namaBarang);

function getItemCode(item) {
  return String(item?.kode || item?.kodeBarang || '').trim().toUpperCase();
}

function findOfficialPairFor(entity, code) {
  return OFFICIAL_MUTATION_PAIRS.find((pair) => (
    !pair.identityReview && (entity === 'CV' ? pair.kodeCv === code : pair.kodePt === code)
  )) || null;
}

function namesMatchOfficialPair(rowName, targetName, partnerName, pair) {
  const names = [rowName, targetName, partnerName].map(normalizeItemName).filter(Boolean);
  if (names.length !== 3 || !names.every((name) => name === names[0])) return false;
  return names[0] === pair.namaBarang || pair.nameVariationApproved;
}

function getAvailableQty(item) {
  const raw = item?.stockAkhir ?? item?.stok ?? item?.qty ?? item?.sisa ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

function getEntityCode(item) {
  const ent = String(item?.entitas || item?.entity || '').trim().toUpperCase();
  return ent === 'CV' || ent === 'PT' ? ent : '';
}

export function findLowStockCrossEntityCandidates(stockItems = [], options = {}) {
  const threshold = Number.isFinite(Number(options.threshold)) ? Number(options.threshold) : 10;
  const items = Array.isArray(stockItems) ? stockItems : [];
  const results = [];

  // Recommendations are derived only from explicit, reviewed rows in the official catalog.
  for (const officialPair of OFFICIAL_MUTATION_PAIRS) {
    if (officialPair.identityReview) continue;
    const cv = items.find((item) => getEntityCode(item) === 'CV' && getItemCode(item) === officialPair.kodeCv);
    const pt = items.find((item) => getEntityCode(item) === 'PT' && getItemCode(item) === officialPair.kodePt);
    if (!cv || !pt || !namesMatchOfficialPair(cv.nama, cv.nama, pt.nama, officialPair)) continue;

    const cvItem = {
      kode: officialPair.kodeCv,
      nama: String(cv.nama || '').trim(),
      satuan: String(cv.satuan || pt.satuan || 'Pack').trim() || 'Pack',
      entity: 'CV',
      stockAkhir: getAvailableQty(cv),
    };
    const ptItem = {
      kode: officialPair.kodePt,
      nama: String(pt.nama || '').trim(),
      satuan: String(pt.satuan || cv.satuan || 'Pack').trim() || 'Pack',
      entity: 'PT',
      stockAkhir: getAvailableQty(pt),
    };
    const cvLow = cvItem.stockAkhir < threshold;
    const ptLow = ptItem.stockAkhir < threshold;
    if (cvLow === ptLow) continue;

    const target = cvLow ? cvItem : ptItem;
    const partner = cvLow ? ptItem : cvItem;
    if (partner.stockAkhir <= threshold) continue;

    const shortage = Math.max(1, Math.ceil(threshold - target.stockAkhir));
    const surplus = Math.max(0, Math.floor(partner.stockAkhir - threshold));
    const suggestedQty = Math.min(shortage, surplus);
    if (suggestedQty < 1) continue;

    const satuan = target.satuan || partner.satuan || 'Pack';
    const itemName = target.nama || partner.nama;
    results.push({
      key: officialPair.kodeCv + '|' + officialPair.kodePt,
      nama: itemName,
      satuan,
      fromEntity: partner.entity,
      toEntity: target.entity,
      fromKode: partner.kode,
      toKode: target.kode,
      fromStock: partner.stockAkhir,
      toStock: target.stockAkhir,
      qtyDisarankan: suggestedQty,
      title: `Mutasi ${partner.entity} → ${target.entity}: ${itemName} (${suggestedQty} ${satuan})`,
      alasan: `Sisa stok ${target.entity} (${target.stockAkhir} ${satuan}) di bawah ${threshold} ${satuan}, sedangkan ${partner.entity} masih memiliki ${partner.stockAkhir} ${satuan}.`,
      transactions: [
        { step: 1, type: 'keluar', entity: partner.entity, kode: partner.kode, nama: itemName, satuan, qty: suggestedQty, keterangan: `Mutasi keluar ke ${target.entity} (stok ${target.entity} < ${threshold} ${satuan})` },
        { step: 2, type: 'masuk', entity: target.entity, kode: target.kode, nama: itemName, satuan, qty: suggestedQty, keterangan: `Mutasi masuk dari ${partner.entity} (stok ${target.entity} < ${threshold} ${satuan})` },
      ],
    });
  }

  return results;
}

export function buildHoldMutationOption(row, stockItems = []) {
  if (!row) return null;
  const status = String(row.queueStatus || '').toUpperCase();
  const errText = String(row.error || row.lastError || '');
  const isHoldOrShortage = status === 'HOLD'
    || status === 'FAILED'
    || status === 'ERROR'
    || status === 'NEEDS_ATTENTION'
    || /stok|kurang|hold|insufficient/i.test(errText);
  if (!isHoldOrShortage) return null;

  const targetEntity = String(row.entity || '').trim().toUpperCase();
  if (targetEntity !== 'CV' && targetEntity !== 'PT') return null;
  const targetCode = getItemCode(row);
  const partnerCode = String(row.partnerCode || row.mutationRecommendation?.kodePengirim || '').trim().toUpperCase();
  const partnerEntity = String(row.partnerEntity || row.mutationRecommendation?.dariEntitas || '').trim().toUpperCase();
  if (!targetCode || !partnerCode || !['CV', 'PT'].includes(partnerEntity) || partnerEntity === targetEntity) return null;

  // The live preflight's H:I mapping is authoritative. Do not re-derive pairs
  // from a bundled CSV, names, gramasi, stock minimums, or surplus thresholds.
  const items = Array.isArray(stockItems) ? stockItems : [];
  const matchedTarget = items.find((item) => (
    getEntityCode(item) === targetEntity && getItemCode(item) === targetCode
  ));
  const partnerItem = items.find((item) => (
    getEntityCode(item) === partnerEntity && getItemCode(item) === partnerCode
  ));
  if (!matchedTarget || !partnerItem) return null;

  const currentStock = getAvailableQty(matchedTarget);
  const partnerStock = getAvailableQty(partnerItem);
  const requestedQty = Number(row.qty || 0);
  const suggestedQty = Number.isFinite(requestedQty) && requestedQty > 0 ? requestedQty : 1;
  const satuan = String(row.satuan || matchedTarget.satuan || partnerItem.satuan || 'Pack').trim() || 'Pack';
  const itemName = String(row.nama || matchedTarget.nama || partnerItem.nama || targetCode).trim();

  return {
    fromEntity: partnerEntity,
    toEntity: targetEntity,
    fromKode: partnerCode,
    toKode: targetCode,
    nama: itemName,
    satuan,
    currentStock,
    partnerStock,
    suggestedQty,
    requiresOperatorQty: true,
    title: `Mutasi ${partnerEntity} → ${targetEntity}: ${itemName} (${suggestedQty} ${satuan})`,
    reason: `Pasangan resmi H:I ditemukan untuk transaksi HOLD ${targetEntity}. Qty mutasi ditentukan operator setelah pemeriksaan stok live.`,
    transactions: [
      {
        step: 1,
        type: 'keluar',
        entity: partnerEntity,
        kode: partnerCode,
        nama: String(partnerItem.nama || itemName).trim(),
        satuan,
        qty: suggestedQty,
        keterangan: `Mutasi keluar ke ${targetEntity} (pasangan resmi H:I)`,
      },
      {
        step: 2,
        type: 'masuk',
        entity: targetEntity,
        kode: targetCode,
        nama: itemName,
        satuan,
        qty: suggestedQty,
        keterangan: `Mutasi masuk dari ${partnerEntity} (pasangan resmi H:I)`,
      },
    ],
  };
}
