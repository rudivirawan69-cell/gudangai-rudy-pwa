// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import MutasiHoldRiwayatPanel from './MutasiHoldRiwayatPanel';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const hold = {
  refId: 'HOLD-1',
  holdId: 'HOLD-1',
  eventType: 'HOLD',
  status: 'OPEN',
  direction: 'CV-0001 -> PT-0001',
  qtyTarget: 5,
  qtyRealized: 0,
  sisaQty: 5,
};

function renderPanel(overrides = {}) {
  const api = {
    getActiveQueue: vi.fn().mockResolvedValue({ items: [hold], count: 1 }),
    getHistory: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    executePairedMutation: vi.fn(),
    releaseHold: vi.fn().mockResolvedValue({ success: true, holdId: 'HOLD-1' }),
    cancelHold: vi.fn().mockResolvedValue({ success: true, holdId: 'HOLD-1' }),
    ...overrides,
  };
  render(<MutasiHoldRiwayatPanel api={api} operator="operator-test" activeDate="2026-12-21" />);
  return api;
}

describe('MutasiHoldRiwayatPanel retry safety', () => {
  it('reuses the pairId created when dialog opens and reads back before retry after LOCK_TIMEOUT', async () => {
    const calls = [];
    const api = renderPanel({
      getActiveQueue: vi.fn(async () => {
        calls.push('queue');
        return { items: [hold], count: 1 };
      }),
      getHistory: vi.fn(async (query) => {
        calls.push({ history: query });
        return { items: [], total: 0 };
      }),
      executePairedMutation: vi.fn()
        .mockImplementationOnce(async () => {
          calls.push('execute-1');
          throw Object.assign(new Error('Lock timeout'), { code: 'LOCK_TIMEOUT', ambiguous: true });
        })
        .mockImplementationOnce(async (payload) => {
          calls.push('execute-2');
          return { success: true, pairId: payload.pairId };
        }),
    });
    await screen.findByText('HOLD-1');
    fireEvent.click(screen.getByRole('button', { name: 'Mutasi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kirim Mutasi' }));
    await screen.findByText(/LOCK_TIMEOUT|Server sedang memproses|read-back/i).catch(() => null);
    await waitFor(() => expect(api.executePairedMutation).toHaveBeenCalledTimes(1));
    const firstPairId = api.executePairedMutation.mock.calls[0][0].pairId;
    expect(firstPairId).toMatch(/^PAIR-/);

    fireEvent.click(screen.getByRole('button', { name: 'Kirim Mutasi' }));
    await waitFor(() => expect(api.executePairedMutation).toHaveBeenCalledTimes(2));
    const secondPairId = api.executePairedMutation.mock.calls[1][0].pairId;
    expect(secondPairId).toBe(firstPairId);
    expect(api.getHistory).toHaveBeenCalledWith(expect.objectContaining({ refId: firstPairId }));
    expect(calls.indexOf('execute-1')).toBeLessThan(calls.findIndex((entry) => typeof entry === 'object' && entry.history?.refId === firstPairId));
    expect(calls.findIndex((entry) => typeof entry === 'object' && entry.history?.refId === firstPairId)).toBeLessThan(calls.indexOf('execute-2'));
  });

  it('requires confirmation before Release and Cancel HOLD actions', async () => {
    const api = renderPanel();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await screen.findByText('HOLD-1');

    fireEvent.click(screen.getByRole('button', { name: 'Release' }));
    expect(confirm).toHaveBeenCalled();
    expect(api.releaseHold).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Release' }));
    await waitFor(() => expect(api.releaseHold).toHaveBeenCalledTimes(1));

    confirm.mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(api.cancelHold).not.toHaveBeenCalled();
  });
  it('does not resubmit when read-back already shows the same pairId completed', async () => {
    const api = renderPanel({
      getHistory: vi.fn(async ({ refId }) => ({
        items: [{ eventId: `${refId}:COMPLETED`, refId, eventType: 'MUTASI_CV_PT', status: 'COMPLETED' }],
        total: 1,
      })),
      executePairedMutation: vi.fn().mockRejectedValueOnce(
        Object.assign(new Error('Upstream timeout'), { code: 'FRONT_UPSTREAM_TIMEOUT', ambiguous: true })
      ),
    });
    await screen.findByText('HOLD-1');
    fireEvent.click(screen.getByRole('button', { name: 'Mutasi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kirim Mutasi' }));
    await waitFor(() => expect(api.executePairedMutation).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Kirim Mutasi' }));
    await screen.findByText(/sudah tercatat selesai/i);
    expect(api.getHistory).toHaveBeenCalledWith(expect.objectContaining({
      refId: api.executePairedMutation.mock.calls[0][0].pairId,
    }));
    expect(api.executePairedMutation).toHaveBeenCalledTimes(1);
  });

  it('reads back a timed-out Release before retry and reuses its eventId', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = [];
    const api = renderPanel({
      getHistory: vi.fn(async (query) => {
        calls.push({ type: 'read', query });
        return { items: [], total: 0 };
      }),
      releaseHold: vi.fn()
        .mockImplementationOnce(async (payload) => {
          calls.push({ type: 'release', payload });
          throw Object.assign(new Error('Gateway timeout'), { code: 'FRONT_UPSTREAM_TIMEOUT', ambiguous: true });
        })
        .mockImplementationOnce(async (payload) => {
          calls.push({ type: 'release', payload });
          return { success: true, holdId: payload.holdId };
        }),
    });
    await screen.findByText('HOLD-1');
    fireEvent.click(screen.getByRole('button', { name: 'Release' }));
    await waitFor(() => expect(api.releaseHold).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Release' }));
    await waitFor(() => expect(api.releaseHold).toHaveBeenCalledTimes(2));
    expect(api.getHistory).toHaveBeenCalledWith(expect.objectContaining({ holdId: 'HOLD-1' }));
    expect(api.releaseHold.mock.calls[0][0].eventId).toBe('HOLD-1:RELEASE');
    expect(api.releaseHold.mock.calls[1][0].eventId).toBe('HOLD-1:RELEASE');
    expect(calls.findIndex((entry) => entry.type === 'read')).toBeGreaterThan(calls.findIndex((entry) => entry.type === 'release'));
    confirm.mockRestore();
  });

  it('reads back a timed-out Cancel before retry and reuses its eventId', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const api = renderPanel({
      getHistory: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      cancelHold: vi.fn()
        .mockRejectedValueOnce(Object.assign(new Error('Lock timeout'), { code: 'LOCK_TIMEOUT', ambiguous: true }))
        .mockResolvedValueOnce({ success: true, holdId: 'HOLD-1' }),
    });
    await screen.findByText('HOLD-1');
    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    await waitFor(() => expect(api.cancelHold).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    await waitFor(() => expect(api.cancelHold).toHaveBeenCalledTimes(2));
    expect(api.getHistory).toHaveBeenCalledWith(expect.objectContaining({ holdId: 'HOLD-1' }));
    expect(api.cancelHold.mock.calls[0][0].eventId).toBe('HOLD-1:CANCEL');
    expect(api.cancelHold.mock.calls[1][0].eventId).toBe('HOLD-1:CANCEL');
    confirm.mockRestore();
  });

});
