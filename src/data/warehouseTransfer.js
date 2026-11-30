import { submitWarehouseTransaction } from './warehouseService.js';
import { entityOf, normalizeItemCode, WAREHOUSE } from './warehouseNormalizer.js';

const STORE_KEY = 'gudangai_transfers_v1';
const MAX_RECORDS = 200;
const STATUS = Object.freeze({ WAITING: 'MENUNGGU', PROCESSING: 'DIPROSES', SUCCESS: 'BERHASIL', PARTIAL: 'GAGAL_SEBAGIAN', CANCELLED: 'DIBATALKAN' });

function createId(prefix) {
  const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  return `${prefix}-${id}`;
}

function readStore() {
  try {
    const data = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}

function writeStore(records) {
  localStorage.setItem(STORE_KEY, JSON.stringify(records.slice(-MAX_RECORDS)));
}

function updateRecord(transferId, updater) {
  const records = readStore();
  const index = records.findIndex((record) => record.transferId === transferId);
  if (index < 0) throw new Error(`Transfer ${transferId} tidak ditemukan.`);
  records[index] = updater(records[index]);
  records[index].updatedAt = new Date().toISOString();
  writeStore(records);
  return records[index];
}

function isSuccessful(result) {
  return result?.success === true || result?.ok === true || result?.status === 'OK' || result?.status === 'APPLIED' || result?.idempotent === true;
}

export function planTransfer({ from, to, items, tanggal, operator = 'PWA' }) {
  const source = String(from || '').toUpperCase();
  const destination = String(to || '').toUpperCase();
  if (![WAREHOUSE.FRONT, WAREHOUSE.BACK].includes(source) || ![WAREHOUSE.FRONT, WAREHOUSE.BACK].includes(destination) || source === destination) {
    throw new Error('Gudang asal dan tujuan harus berbeda, dan hanya FRONT/BACK yang didukung.');
  }
  if (!Array.isArray(items) || items.length === 0) throw new Error('items wajib berisi minimal satu barang.');
  const legs = items.map((item, index) => {
    const kode = normalizeItemCode(item?.kode || item?.kodeBarang);
    const qty = Number(item?.qty ?? item?.jumlah);
    if (!kode || !Number.isFinite(qty) || qty <= 0) throw new Error(`Item #${index + 1}: kode dan qty positif wajib.`);
    const entity = String(item?.entity || entityOf(kode)).toUpperCase();
    if (!entity || (entityOf(kode) && entity !== entityOf(kode))) throw new Error(`Entitas item #${index + 1} tidak cocok dengan kode ${kode}.`);
    return {
      kode, qty, entity,
      keterangan: String(item?.keterangan || '').trim(),
      outClientTxId: createId('TX-OUT'),
      inClientTxId: createId('TX-IN'),
      outStatus: 'PENDING',
      inStatus: 'PENDING',
      outResult: null,
      inResult: null,
    };
  });
  const timestamp = new Date().toISOString();
  const record = {
    transferId: createId('TRF'),
    from: source,
    to: destination,
    tanggal: tanggal || timestamp.slice(0, 10),
    operator: String(operator || 'PWA'),
    status: STATUS.WAITING,
    legs,
    createdAt: timestamp,
    updatedAt: timestamp,
    notes: [],
  };
  const records = readStore();
  records.push(record);
  writeStore(records);
  return record;
}

export async function executeTransfer(transferId, { confirm = false } = {}) {
  if (confirm !== true) throw new Error('Transfer belum dikonfirmasi. Panggil dengan confirm:true setelah operator memeriksa rencana.');
  let record = readStore().find((entry) => entry.transferId === transferId);
  if (!record) throw new Error(`Transfer ${transferId} tidak ditemukan.`);
  if (record.status !== STATUS.WAITING) throw new Error(`Transfer berstatus ${record.status}; eksekusi ulang otomatis ditolak untuk mencegah transaksi ganda.`);

  record = updateRecord(transferId, (entry) => ({ ...entry, status: STATUS.PROCESSING }));
  for (let index = 0; index < record.legs.length; index += 1) {
    const leg = record.legs[index];
    try {
      const result = await submitWarehouseTransaction({
        warehouseId: record.from,
        type: 'KELUAR',
        entity: leg.entity,
        tanggal: record.tanggal,
        clientTxId: leg.outClientTxId,
        items: [{ kode: leg.kode, qty: leg.qty, keterangan: leg.keterangan || `Transfer ${record.transferId} ke ${record.to}`, clientItemId: leg.outClientTxId }],
      });
      const ok = isSuccessful(result);
      record = updateRecord(transferId, (entry) => {
        const legs = entry.legs.map((current, currentIndex) => currentIndex === index ? { ...current, outStatus: ok ? 'SUCCESS' : 'FAILED', outResult: result } : current);
        return { ...entry, legs };
      });
      if (!ok) break;
    } catch (error) {
      record = updateRecord(transferId, (entry) => {
        const legs = entry.legs.map((current, currentIndex) => currentIndex === index ? { ...current, outStatus: 'UNKNOWN', outResult: { code: error?.code || 'OUTCOME_UNKNOWN', message: String(error?.message || error) } } : current);
        return { ...entry, legs, notes: [...entry.notes, `Hasil KELUAR item ${leg.kode} tidak pasti. Jangan ulang otomatis; periksa spreadsheet.`] };
      });
      break;
    }
  }

  const fresh = readStore().find((entry) => entry.transferId === transferId);
  const allOutSucceeded = fresh.legs.every((leg) => leg.outStatus === 'SUCCESS');
  if (!allOutSucceeded) {
    return updateRecord(transferId, (entry) => ({ ...entry, status: STATUS.PARTIAL, notes: [...entry.notes, 'Tahap KELUAR tidak seluruhnya terkonfirmasi; tahap MASUK tidak dijalankan. Perlu rekonsiliasi manual.'] }));
  }

  for (let index = 0; index < fresh.legs.length; index += 1) {
    const leg = fresh.legs[index];
    try {
      const result = await submitWarehouseTransaction({
        warehouseId: fresh.to,
        type: 'MASUK',
        entity: leg.entity,
        tanggal: fresh.tanggal,
        clientTxId: leg.inClientTxId,
        items: [{ kode: leg.kode, qty: leg.qty, keterangan: leg.keterangan || `Transfer ${fresh.transferId} dari ${fresh.from}`, clientItemId: leg.inClientTxId }],
      });
      const ok = isSuccessful(result);
      record = updateRecord(transferId, (entry) => {
        const legs = entry.legs.map((current, currentIndex) => currentIndex === index ? { ...current, inStatus: ok ? 'SUCCESS' : 'FAILED', inResult: result } : current);
        return { ...entry, legs };
      });
      if (!ok) break;
    } catch (error) {
      record = updateRecord(transferId, (entry) => {
        const legs = entry.legs.map((current, currentIndex) => currentIndex === index ? { ...current, inStatus: 'UNKNOWN', inResult: { code: error?.code || 'IN_OUTCOME_UNKNOWN', message: String(error?.message || error) } } : current);
        return { ...entry, legs, notes: [...entry.notes, `Hasil MASUK item ${leg.kode} tidak pasti. Jangan ulang otomatis; periksa spreadsheet.`] };
      });
      break;
    }
  }
  const finalRecord = readStore().find((entry) => entry.transferId === transferId);
  const complete = finalRecord.legs.every((leg) => leg.outStatus === 'SUCCESS' && leg.inStatus === 'SUCCESS');
  return updateRecord(transferId, (entry) => ({
    ...entry,
    status: complete ? STATUS.SUCCESS : STATUS.PARTIAL,
    notes: complete ? entry.notes : [...entry.notes, 'Sebagian tahap MASUK belum terkonfirmasi. Rekonsiliasi manual diperlukan; tidak ada retry otomatis.'],
  }));
}

export function getTransfer(transferId) {
  return readStore().find((record) => record.transferId === transferId) || null;
}

export function listTransfers() {
  return readStore().slice().reverse();
}

export function cancelTransfer(transferId) {
  return updateRecord(transferId, (record) => {
    if (record.status !== STATUS.WAITING) throw new Error('Hanya transfer yang belum dieksekusi dapat dibatalkan.');
    return { ...record, status: STATUS.CANCELLED };
  });
}

export { STATUS as TRANSFER_STATUS };
