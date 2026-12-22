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

function holdPayload(item, entity, tanggal) {
  return {
    kode: item.kode || item.kodeBarang,
    entitas: entity,
    qty: Number(item.qty),
    tanggal,
    clientItemId: item.clientItemId,
    keterangan: item.keterangan || 'HOLD otomatis hasil preflight stok kurang',
  };
}

function isVerifiedHold(result) {
  return result?.success === true && result.status === 'OPEN' && result.readBack?.matched === true;
}

/**
 * Classifies outgoing source transactions before the existing bulk writer.
 * Only clean rows are returned for bulkTransaction. HOLD rows leave the local
 * outbox only after the durable Apps Script HOLD event is read-back verified.
 */
export async function preflightAndStageHolds({
  items = [], entity, tanggal, requestAction, chunkSize = 15, onHoldStagePending,
} = {}) {
  if (typeof requestAction !== 'function') throw new Error('requestAction wajib tersedia untuk preflight HOLD.');
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return { cleanItems: [], holdItems: [], blockedItems: [] };
  const entitas = normalizedEntity(entity);
  const cleanItems = [];
  const holdItems = [];
  const blockedItems = [];
  const candidates = [];

  // Recover a prior ambiguous HOLD stage using the exact same clientItemId.
  // The Apps Script endpoint is idempotent; never allocate a replacement ID.
  for (const original of list) {
    if (!original.holdStagePending) {
      candidates.push(original);
      continue;
    }
    const staged = await requestAction('stageHoldFromPreflight', holdPayload(original, entitas, tanggal));
    if (isVerifiedHold(staged)) {
      holdItems.push({
        ...original,
        holdId: staged.holdId || staged.transactionId || '',
        holdLane: original.holdLane || 'holdIndependen',
        partnerCode: original.partnerCode || '',
        partnerEntity: original.partnerEntity || '',
        holdReadBack: staged.readBack,
      });
    } else if (staged?.code === 'STOCK_BECAME_AVAILABLE') {
      await onHoldStagePending?.(original, null);
      candidates.push({ ...original, holdStagePending: false });
    } else {
      blockedItems.push({
        ...original,
        code: staged?.code || 'HOLD_STAGE_UNVERIFIED',
        lastError: staged?.error || 'Pemulihan pencatatan HOLD belum terverifikasi. Item tetap di Sinkronisasi.',
      });
    }
  }

  let offset = 0;
  let size = Math.min(MAX_PREFLIGHT_CHUNK, Math.max(1, Math.floor(Number(chunkSize) || 15)));
  while (offset < candidates.length) {
    const chunk = candidates.slice(offset, offset + size);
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
        const prior = byIndex.get(index) || [];
        prior.push({ lane, row });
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

      const marker = {
        ...original,
        holdStagePending: true,
        holdLane: classified.lane,
        partnerCode: classified.row.partnerCode || '',
        partnerEntity: classified.row.partnerEntity || '',
      };
      // Persist the recovery marker before crossing the remote write boundary.
      await onHoldStagePending?.(original, marker);
      const staged = await requestAction('stageHoldFromPreflight', holdPayload(original, entitas, tanggal));
      if (isVerifiedHold(staged)) {
        holdItems.push({
          ...marker,
          holdId: staged.holdId || staged.transactionId || '',
          holdReadBack: staged.readBack,
        });
      } else {
        blockedItems.push({
          ...marker,
          code: staged?.code || 'HOLD_STAGE_UNVERIFIED',
          lastError: staged?.error || 'Pencatatan HOLD belum terverifikasi. Item tetap berada di Sinkronisasi.',
        });
      }
    }
    offset += chunk.length;
  }

  return { cleanItems, holdItems, blockedItems };
}
