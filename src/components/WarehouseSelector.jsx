/**
 * Hook pemilihan gudang aktif (FRONT | BACK | COMBINED)
 * Default FRONT agar perilaku lama tidak berubah.
 */
import { useState, useEffect, useCallback } from 'react';
import {
  getSelectedWarehouse,
  setSelectedWarehouse,
  getWarehouseLabel,
  WAREHOUSE,
  WAREHOUSE_LABEL,
  fetchWarehouseStock,
  fetchWarehouseDashboard,
  checkWarehouseHealth,
} from '../data/warehouseService.js';

export function useWarehouse() {
  const [warehouseId, setWarehouseIdState] = useState(() => getSelectedWarehouse());
  const [health, setHealth] = useState(null);

  useEffect(() => {
    const onChange = (e) => {
      if (e?.detail?.warehouseId) setWarehouseIdState(e.detail.warehouseId);
    };
    window.addEventListener('gudangai-warehouse-changed', onChange);
    return () => window.removeEventListener('gudangai-warehouse-changed', onChange);
  }, []);

  const selectWarehouse = useCallback((id) => {
    const v = setSelectedWarehouse(id);
    setWarehouseIdState(v);
    return v;
  }, []);

  const refreshHealth = useCallback(async () => {
    const h = await checkWarehouseHealth();
    setHealth(h);
    return h;
  }, []);

  return {
    warehouseId,
    warehouseLabel: getWarehouseLabel(warehouseId),
    selectWarehouse,
    isFront: warehouseId === WAREHOUSE.FRONT,
    isBack: warehouseId === WAREHOUSE.BACK,
    isCombined: warehouseId === WAREHOUSE.COMBINED,
    WAREHOUSE,
    WAREHOUSE_LABEL,
    health,
    refreshHealth,
    fetchStock: (entity) => fetchWarehouseStock(warehouseId, entity),
    fetchDashboard: () => fetchWarehouseDashboard(warehouseId),
  };
}

export default useWarehouse;
