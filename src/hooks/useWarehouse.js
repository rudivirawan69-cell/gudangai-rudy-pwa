/**
 * Hook pemilihan gudang aktif (FRONT | BACK | COMBINED).
 * Default FRONT menjaga perilaku lama.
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
    const onChange = (event) => {
      if (event?.detail?.warehouseId) setWarehouseIdState(event.detail.warehouseId);
    };
    window.addEventListener('gudangai-warehouse-changed', onChange);
    return () => window.removeEventListener('gudangai-warehouse-changed', onChange);
  }, []);

  const selectWarehouse = useCallback((id) => {
    const selected = setSelectedWarehouse(id);
    setWarehouseIdState(selected);
    return selected;
  }, []);

  const refreshHealth = useCallback(async () => {
    const result = await checkWarehouseHealth();
    setHealth(result);
    return result;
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
