export function normalizeItemName(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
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
  const groups = new Map();

  for (const item of stockItems || []) {
    const entity = getEntityCode(item);
    const key = normalizeItemName(item?.nama);
    if (!entity || !key) continue;
    const entry = groups.get(key) || { CV: null, PT: null };
    if (!entry[entity]) {
      entry[entity] = {
        kode: String(item.kode || item.kodeBarang || '').trim(),
        nama: String(item.nama || '').trim(),
        satuan: String(item.satuan || 'Pack').trim() || 'Pack',
        entity,
        stockAkhir: getAvailableQty(item),
      };
    }
    groups.set(key, entry);
  }

  const results = [];
  for (const [key, pair] of groups.entries()) {
    if (!pair.CV || !pair.PT) continue;
    const cvLow = pair.CV.stockAkhir < threshold;
    const ptLow = pair.PT.stockAkhir < threshold;
    if (cvLow === ptLow) continue;

    const target = cvLow ? pair.CV : pair.PT;
    const partner = cvLow ? pair.PT : pair.CV;
    if (!target.kode || !partner.kode) continue;
    if (partner.stockAkhir <= threshold) continue;

    const shortage = Math.max(1, Math.ceil(threshold - target.stockAkhir));
    const surplus = Math.max(0, Math.floor(partner.stockAkhir - threshold));
    const suggestedQty = Math.min(shortage, surplus);
    if (suggestedQty < 1) continue;

    const satuan = target.satuan || partner.satuan || 'Pack';
    const itemName = target.nama || partner.nama;
    results.push({
      key,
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
        {
          step: 1,
          type: 'keluar',
          entity: partner.entity,
          kode: partner.kode,
          nama: itemName,
          satuan,
          qty: suggestedQty,
          keterangan: `Mutasi keluar ke ${target.entity} (stok ${target.entity} < ${threshold} ${satuan})`,
        },
        {
          step: 2,
          type: 'masuk',
          entity: target.entity,
          kode: target.kode,
          nama: itemName,
          satuan,
          qty: suggestedQty,
          keterangan: `Mutasi masuk dari ${partner.entity} (stok ${target.entity} < ${threshold} ${satuan})`,
        },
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
  const partnerEntity = targetEntity === 'CV' ? 'PT' : 'CV';

  const normalizedRowKode = String(row.kode || '').trim().toUpperCase();
  let matchedTarget = null;
  for (const item of stockItems || []) {
    if (getEntityCode(item) === targetEntity && String(item.kode || '').trim().toUpperCase() === normalizedRowKode) {
      matchedTarget = item;
      break;
    }
  }

  const nameKey = normalizeItemName(row.nama || matchedTarget?.nama);
  if (!nameKey) return null;

  let partnerItem = null;
  for (const item of stockItems || []) {
    if (getEntityCode(item) === partnerEntity && normalizeItemName(item?.nama) === nameKey) {
      partnerItem = item;
      break;
    }
  }
  if (!partnerItem) return null;

  const partnerStock = getAvailableQty(partnerItem);
  const partnerMinimum = Number(partnerItem.stockAman || partnerItem.min || 0);
  const availableSurplus = Math.max(0, partnerStock - (Number.isFinite(partnerMinimum) ? partnerMinimum : 0));
  if (availableSurplus < 1) return null;

  const currentStock = matchedTarget ? getAvailableQty(matchedTarget) : 0;
  const targetMinimum = Number(matchedTarget?.stockAman || matchedTarget?.min || 0);
  const requestedQty = Number(row.qty || 0);
  const shortageQty = requestedQty > currentStock ? Math.ceil(requestedQty - currentStock) : Math.max(1, Math.ceil(requestedQty || 1));
  const suggestedQty = Math.min(shortageQty, Math.floor(availableSurplus));
  if (suggestedQty < 1) return null;

  const satuan = String(row.satuan || matchedTarget?.satuan || partnerItem.satuan || 'Pack').trim() || 'Pack';
  const itemName = String(row.nama || matchedTarget?.nama || partnerItem.nama || row.kode).trim();
  const partnerKode = String(partnerItem.kode || partnerItem.kodeBarang || '').trim();
  const targetKode = String(row.kode || matchedTarget?.kode || '').trim();
  if (!partnerKode || !targetKode) return null;

  return {
    fromEntity: partnerEntity,
    toEntity: targetEntity,
    fromKode: partnerKode,
    toKode: targetKode,
    nama: itemName,
    satuan,
    currentStock,
    partnerStock,
    partnerMinimum,
    targetMinimum,
    availableSurplus,
    suggestedQty,
    canCoverFull: availableSurplus >= shortageQty,
    title: `Mutasi ${partnerEntity} → ${targetEntity}: ${itemName} (${suggestedQty} ${satuan})`,
    reason: `Transaksi ${targetEntity} tertahan karena stok kurang (sisa ${currentStock} ${satuan}, butuh ${requestedQty || suggestedQty} ${satuan}). Entitas ${partnerEntity} memiliki ${partnerStock} ${satuan} untuk barang yang sama.`,
    transactions: [
      {
        step: 1,
        type: 'keluar',
        entity: partnerEntity,
        kode: partnerKode,
        nama: String(partnerItem.nama || itemName).trim(),
        satuan,
        qty: suggestedQty,
        keterangan: `Mutasi keluar ke ${targetEntity} (atasi stok tertahan ${targetEntity})`,
      },
      {
        step: 2,
        type: 'masuk',
        entity: targetEntity,
        kode: targetKode,
        nama: itemName,
        satuan,
        qty: suggestedQty,
        keterangan: `Mutasi masuk dari ${partnerEntity} (atasi stok tertahan ${targetEntity})`,
      },
    ],
  };
}
