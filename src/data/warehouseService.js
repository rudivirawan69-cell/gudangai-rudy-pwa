import * as frontApi from './api.js';
import { createBackApi } from './backApi.js';
import {
  WAREHOUSE,
  WAREHOUSE_LABEL,
  normalizeFrontStockItem,
  normalizeBackStockItem,
  normalizeHistoryEntry,
  normalizeItemCode,
  entityOf,
  mergeStockLists,
} from './warehouseNormalizer.js';

const SELECTED_KEY = 'gudangai_selected_warehouse';
const SESSION_KEY = 'gudangai_supabase_session_v1';

export function getSelectedWarehouse() {
  try {
    const selected = String(localStorage.getItem(SELECTED_KEY) || '').toUpperCase();
    if (Object.values(WAREHOUSE).includes(selected)) return selected;
  } catch { /* unavailable during SSR or restricted storage */ }
  return WAREHOUSE.FRONT;
}

export function setSelectedWarehouse(value) {
  const selected = String(value || '').toUpperCase();
  if (!Object.values(WAREHOUSE).includes(selected)) throw new Error(`warehouseId tidak valid: ${value}`);
  localStorage.setItem(SELECTED_KEY, selected);
  window.dispatchEvent(new CustomEvent('gudangai-warehouse-changed', { detail: { warehouseId: selected } }));
  return selected;
}

export function getWarehouseLabel(id) {
  return WAREHOUSE_LABEL[id] || String(id || '');
}

async function getAuthToken() {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    return String(session?.access_token || '');
  } catch { return ''; }
}

let backApi;
function getBackApi() {
  backApi ||= createBackApi({ getAuthToken });
  return backApi;
}

function unwrapItems(response) {
  const candidates = [response?.data?.items, response?.items, response?.data];
  return candidates.find(Array.isArray) || [];
}

export async function checkWarehouseHealth() {
  const result = {
    front: { ok: false, error: null, at: null },
    back: { ok: false, error: null, at: null },
  };
  const checks = await Promise.allSettled([frontApi.healthCheck(), getBackApi().health()]);
  const [front, back] = checks;
  if (front.status === 'fulfilled') {
    result.front.ok = Boolean(front.value?.success || front.value?.ok || front.value?.status === 'OK' || front.value?.version);
    result.front.at = new Date().toISOString();
    result.front.raw = front.value;
    if (!result.front.ok) result.front.error = front.value?.error || 'Status FRONT belum terverifikasi.';
  } else result.front.error = String(front.reason?.message || front.reason);
  if (back.status === 'fulfilled') {
    result.back.ok = Boolean(back.value?.success || back.value?.ok);
    result.back.at = back.value?.sourceReadAt || back.value?.data?.serverTime || new Date().toISOString();
    result.back.version = back.value?.version || back.value?.data?.version || null;
    result.back.raw = back.value;
    if (!result.back.ok) result.back.error = back.value?.error || 'Status BACK belum terverifikasi.';
  } else result.back.error = String(back.reason?.message || back.reason);
  return result;
}

export async function fetchWarehouseStock(warehouseId = getSelectedWarehouse(), entity = 'ALL') {
  const id = String(warehouseId || getSelectedWarehouse()).toUpperCase();
  if (![WAREHOUSE.FRONT, WAREHOUSE.BACK, WAREHOUSE.COMBINED].includes(id)) throw new Error(`warehouseId tidak valid: ${id}`);
  const requestedEntity = entity && entity !== 'ALL' ? String(entity).toUpperCase() : 'ALL';

  if (id === WAREHOUSE.FRONT) {
    const response = await frontApi.fetchStock(requestedEntity === 'ALL' ? undefined : requestedEntity);
    const items = (Array.isArray(response) ? response : []).map(normalizeFrontStockItem).filter(Boolean);
    return { warehouseId: id, items, sourceErrors: {}, summary: { frontCount: items.length, backCount: 0 } };
  }
  if (id === WAREHOUSE.BACK) {
    const response = await getBackApi().getAllStock(requestedEntity === 'ALL' ? {} : { entitas: requestedEntity });
    const items = unwrapItems(response).map(normalizeBackStockItem).filter(Boolean);
    return { warehouseId: id, items, sourceErrors: {}, summary: { frontCount: 0, backCount: items.length }, sourceReadAt: response?.sourceReadAt || null };
  }

  const [frontResult, backResult] = await Promise.allSettled([
    frontApi.fetchStock(requestedEntity === 'ALL' ? undefined : requestedEntity),
    getBackApi().getAllStock(requestedEntity === 'ALL' ? {} : { entitas: requestedEntity }),
  ]);
  const sourceErrors = {};
  const frontItems = frontResult.status === 'fulfilled'
    ? (Array.isArray(frontResult.value) ? frontResult.value : []).map(normalizeFrontStockItem).filter(Boolean)
    : (sourceErrors.FRONT = String(frontResult.reason?.message || frontResult.reason), []);
  const backItems = backResult.status === 'fulfilled'
    ? unwrapItems(backResult.value).map(normalizeBackStockItem).filter(Boolean)
    : (sourceErrors.BACK = String(backResult.reason?.message || backResult.reason), []);
  if (frontResult.status === 'rejected' && backResult.status === 'rejected') {
    throw Object.assign(new Error('Tidak dapat membaca stok dari Gudang Depan maupun Gudang Belakang.'), { sourceErrors });
  }
  const merged = mergeStockLists(frontItems, backItems);
  return {
    warehouseId: id,
    ...merged,
    sourceErrors,
    summary: { ...merged.summary, frontCount: frontItems.length, backCount: backItems.length },
    sourceReadAt: backResult.status === 'fulfilled' ? backResult.value?.sourceReadAt || null : null,
  };
}

export async function fetchWarehouseDashboard(warehouseId = getSelectedWarehouse()) {
  const id = String(warehouseId || getSelectedWarehouse()).toUpperCase();
  if (id === WAREHOUSE.FRONT) return { warehouseId: id, data: await frontApi.getDashboardData(), sourceErrors: {} };
  if (id === WAREHOUSE.BACK) return { warehouseId: id, data: await getBackApi().getDashboardData(), sourceErrors: {} };
  const [front, back] = await Promise.allSettled([frontApi.getDashboardData(), getBackApi().getDashboardData()]);
  const sourceErrors = {};
  if (front.status === 'rejected') sourceErrors.FRONT = String(front.reason?.message || front.reason);
  if (back.status === 'rejected') sourceErrors.BACK = String(back.reason?.message || back.reason);
  if (front.status === 'rejected' && back.status === 'rejected') throw Object.assign(new Error('Dashboard kedua gudang tidak tersedia.'), { sourceErrors });
  return { warehouseId: id, front: front.status === 'fulfilled' ? front.value : null, back: back.status === 'fulfilled' ? back.value : null, sourceErrors };
}

export async function submitWarehouseTransaction({ warehouseId = getSelectedWarehouse(), type, entity, tanggal, items, clientTxId }) {
  const id = String(warehouseId || '').toUpperCase();
  const normalizedType = String(type || '').toUpperCase();
  const normalizedEntity = String(entity || '').toUpperCase();
  const allowedTypes = new Set(['MASUK', 'KELUAR', 'RUSAK']);
  if (![WAREHOUSE.FRONT, WAREHOUSE.BACK].includes(id)) throw new Error('Transaksi memerlukan gudang FRONT atau BACK, bukan COMBINED.');
  if (!allowedTypes.has(normalizedType)) throw new Error('Jenis transaksi harus MASUK, KELUAR, atau RUSAK.');
  if (!['CV', 'PT', 'BAHAN_BAKU'].includes(normalizedEntity)) throw new Error('Entitas transaksi tidak valid.');
  if (!Array.isArray(items) || items.length === 0) throw new Error('Transaksi harus memiliki minimal satu item.');
  const normalizedItems = items.map((item) => {
    const kode = normalizeItemCode(item.kode || item.kodeBarang);
    const qty = Number(item.qty ?? item.jumlah);
    if (!kode || !Number.isFinite(qty) || qty <= 0) throw new Error('Setiap item wajib memiliki kode dan qty lebih dari nol.');
    if (entityOf(kode) && entityOf(kode) !== normalizedEntity) throw new Error(`Kode ${kode} tidak cocok dengan entitas ${normalizedEntity}.`);
    return { ...item, kode, qty };
  });
  if (id === WAREHOUSE.BACK) {
    return getBackApi().submitTransaction({ type: normalizedType, entity: normalizedEntity, tanggal, items: normalizedItems, clientTxId });
  }
  const frontMethods = {
    MASUK: frontApi.submitBarangMasuk,
    KELUAR: frontApi.submitBarangKeluar,
    RUSAK: frontApi.submitBarangRusak,
  };
  return frontMethods[normalizedType]({ entity: normalizedEntity, tanggal, items: normalizedItems });
}

export async function fetchWarehouseHistory(warehouseId = getSelectedWarehouse(), params = {}) {
  const id = String(warehouseId || getSelectedWarehouse()).toUpperCase();
  if (id === WAREHOUSE.BACK) {
    const response = await getBackApi().getTransactionHistory(params);
    const items = unwrapItems(response).map((entry) => normalizeHistoryEntry(entry, WAREHOUSE.BACK)).filter(Boolean);
    return { warehouseId: id, items, sourceReadAt: response?.sourceReadAt || null };
  }
  if (id === WAREHOUSE.FRONT) {
    const items = await frontApi.fetchRemoteTransactionHistory(params.days || 7);
    return { warehouseId: id, items: (Array.isArray(items) ? items : []).map((entry) => normalizeHistoryEntry(entry, WAREHOUSE.FRONT)).filter(Boolean) };
  }
  const [front, back] = await Promise.allSettled([fetchWarehouseHistory(WAREHOUSE.FRONT, params), fetchWarehouseHistory(WAREHOUSE.BACK, params)]);
  const sourceErrors = {};
  if (front.status === 'rejected') sourceErrors.FRONT = String(front.reason?.message || front.reason);
  if (back.status === 'rejected') sourceErrors.BACK = String(back.reason?.message || back.reason);
  return { warehouseId: id, items: [...(front.status === 'fulfilled' ? front.value.items : []), ...(back.status === 'fulfilled' ? back.value.items : [])], sourceErrors };
}
