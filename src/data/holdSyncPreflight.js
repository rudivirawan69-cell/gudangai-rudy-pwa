const MAX_PREFLIGHT_CHUNK = 50;

function normalizedEntity(value) {
  const entity = String(value || '').trim().toUpperCase();
  if (!['CV', 'PT'].includes(entity)) throw new Error('Entitas preflight harus CV atau PT.');
  return entity;
}

function classificationIndex(row, chunkLength) {
  const index = Number(row?.index);
  return Number.isInteger(index) && index >= 0 && index < chunkLength ? index : -1;
}

/**
 * Classifies outgoing source transactions before the existing bulk writer.
 * Only clean rows are returned for bulkTransaction. HOLD rows leave the local
 * outbox only after the durable Apps Script HOLD event is read-back verified.
 */
export async function preflightAndStageHolds({
  items = [], entity, tanggal, requestAction, chunkSize = 15,
} = {}) {
  if (typeof requestAction !== 'function') throw new Error('requestAction wajib tersedia untuk preflight HOLD.');
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return { cleanItems: [], holdItems: [], blockedItems: [] };
  const entitas = normalizedEntity(entity);
  const cleanItems = [];
  const holdItems = [];
  const blockedItems = [];
  let offset = 0;
  let size = Math.min(MAX_PREFLIGHT_CHUNK, Math.max(1, Math.floor(Number(chunkSize) || 15)));

  while (offset < list.length) {
    const chunk = list.slice(offset, offset + size);
    const response = await requestAction('preflightHoldMutationBatch', {
      items: chunk.map((item) => ({
        kode: item.kode || item.kodeBarang,
        nama: item.nama || '',
        qty: Number(item.qty),
        satuan: item.satuan || '',
        entitas,
        sumber: 'SYNC_QUEUE',
        refId: item.refId || '',
      })),
    });
    if (!response || response.success !== true) {
      throw new Error(response?.error || response?.code || 'Preflight stok live gagal. Batch tetap berada di Sinkronisasi.');
    }

    const reportedMax = Number(response.maxChunk);
    if (Number.isFinite(reportedMax) && reportedMax > 0) {
      size = Math.min(MAX_PREFLIGHT_CHUNK, Math.max(1, Math.floor(reportedMax)));
    }

    const byIndex = new Map();
    const addLane = (lane, rows) => {
      for (const row of Array.isArray(rows) ? rows : []) {
        const index = classificationIndex(row, chunk.length);
        if (index < 0) continue;
        const absoluteIndex = offset + index;
        const prior = byIndex.get(index) || [];
        prior.push({ lane, row, absoluteIndex });
        byIndex.set(index, prior);
      }
    };
    addLane('clean', response.bersih);
    addLane('holdMutasi', response.holdMutasi);
    addLane('holdIndependen', response.holdIndependen);
    addLane('rejected', response.rejected);

    for (let index = 0; index < chunk.length; index += 1) {
      const original = chunk[index];
      const lanes = byIndex.get(index) || [];
      if (lanes.length !== 1) {
        blockedItems.push({
          ...original,
          code: lanes.length ? 'PREFLIGHT_CLASSIFICATION_CONFLICT' : 'PREFLIGHT_CLASSIFICATION_INCOMPLETE',
          lastError: lanes.length
            ? 'Item mendapat lebih dari satu hasil klasifikasi. Item ditahan untuk pemeriksaan.'
            : 'Preflight tidak mengembalikan hasil untuk item ini. Item ditahan; tidak ada penulisan.',
        });
        continue;
      }
      const classified = lanes[0];
      if (classified.lane === 'clean') {
        cleanItems.push(original);
        continue;
      }
      if (classified.lane === 'rejected') {
        blockedItems.push({
          ...original,
          code: classified.row.code || 'PREFLIGHT_REJECTED',
          lastError: classified.row.reason || classified.row.error || 'Item belum lolos validasi stok live.',
        });
        continue;
      }

      const staged = await requestAction('stageHoldFromPreflight', {
        kode: original.kode || original.kodeBarang,
        entitas,
        qty: Number(original.qty),
        tanggal,
        clientItemId: original.clientItemId,
        keterangan: original.keterangan || 'HOLD otomatis hasil preflight stok kurang',
      });
      if (staged?.success === true && staged.status === 'OPEN' && staged.readBack?.matched === true) {
        holdItems.push({
          ...original,
          holdId: staged.holdId || staged.transactionId || '',
          holdLane: classified.lane,
          partnerCode: classified.row.partnerCode || '',
          partnerEntity: classified.row.partnerEntity || '',
          holdReadBack: staged.readBack,
        });
      } else {
        blockedItems.push({
          ...original,
          code: staged?.code || 'HOLD_STAGE_UNVERIFIED',
          lastError: staged?.error || 'Pencatatan HOLD belum terverifikasi. Item tetap berada di Sinkronisasi.',
        });
      }
    }
    offset += chunk.length;
  }

  return { cleanItems, holdItems, blockedItems };
}
