/**
 * Pemilih gudang — komponen UI minimal, non-destruktif.
 * Default: Gudang Depan (perilaku lama).
 */
import { useWarehouse } from '../hooks/useWarehouse';

const OPTIONS = [
  { id: 'FRONT', label: 'Gudang Depan' },
  { id: 'BACK', label: 'Gudang Belakang' },
  { id: 'COMBINED', label: 'Gabungan' },
];

export default function WarehouseSelector({ className = '', compact = false }) {
  const { warehouseId, selectWarehouse } = useWarehouse();

  return (
    <div
      className={className}
      role="group"
      aria-label="Pilih gudang"
      style={{
        display: 'flex',
        gap: compact ? 4 : 8,
        flexWrap: 'wrap',
        alignItems: 'center',
      }}
    >
      {!compact && (
        <span style={{ fontSize: 12, opacity: 0.75, marginRight: 4 }}>Gudang:</span>
      )}
      {OPTIONS.map((opt) => {
        const active = warehouseId === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => selectWarehouse(opt.id)}
            aria-pressed={active}
            style={{
              padding: compact ? '4px 8px' : '6px 12px',
              borderRadius: 8,
              border: active ? '1px solid #22d3ee' : '1px solid rgba(255,255,255,0.15)',
              background: active ? 'rgba(34,211,238,0.18)' : 'rgba(255,255,255,0.06)',
              color: active ? '#a5f3fc' : 'inherit',
              fontSize: compact ? 12 : 13,
              fontWeight: active ? 600 : 400,
              cursor: 'pointer',
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
