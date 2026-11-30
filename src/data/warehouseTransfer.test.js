import { beforeEach, describe, expect, it } from 'vitest';
import { cancelTransfer, executeTransfer, getTransfer, planTransfer, TRANSFER_STATUS } from './warehouseTransfer.js';

beforeEach(() => localStorage.clear());

describe('warehouse transfer planning', () => {
  it('creates a non-executing plan with stable per-leg transaction IDs', () => {
    const record = planTransfer({ from: 'FRONT', to: 'BACK', items: [{ kode: 'cv-0001', qty: 2 }] });
    expect(record.status).toBe(TRANSFER_STATUS.WAITING);
    expect(record.legs).toHaveLength(1);
    expect(record.legs[0]).toMatchObject({ kode: 'CV-0001', qty: 2, entity: 'CV', outStatus: 'PENDING', inStatus: 'PENDING' });
    expect(record.legs[0].outClientTxId).not.toBe(record.legs[0].inClientTxId);
    expect(getTransfer(record.transferId)).toEqual(record);
  });

  it('rejects identical warehouse endpoints and non-positive quantity', () => {
    expect(() => planTransfer({ from: 'BACK', to: 'BACK', items: [{ kode: 'CV-0001', qty: 1 }] })).toThrow();
    expect(() => planTransfer({ from: 'FRONT', to: 'BACK', items: [{ kode: 'CV-0001', qty: 0 }] })).toThrow();
  });

  it('requires explicit confirmation before any write and allows cancelling only waiting plans', async () => {
    const record = planTransfer({ from: 'BACK', to: 'FRONT', items: [{ kode: 'PT-0001', qty: 3 }] });
    await expect(executeTransfer(record.transferId)).rejects.toThrow(/confirm:true/);
    expect(cancelTransfer(record.transferId).status).toBe(TRANSFER_STATUS.CANCELLED);
    expect(() => cancelTransfer(record.transferId)).toThrow(/belum dieksekusi/);
  });
});
