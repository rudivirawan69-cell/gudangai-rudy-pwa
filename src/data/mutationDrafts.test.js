import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  listAgentMutationDrafts,
  resolveAgentMutationDraft,
  stageAgentMutationDraft,
} from './mutationDrafts';

const accessToken = 'test-supabase-access-token';
const userId = '00000000-0000-4000-8000-000000000001';
const draftId = '00000000-0000-4000-8000-000000000002';

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function recommendation(overrides = {}) {
  return {
    fromEntity: 'PT',
    toEntity: 'CV',
    fromKode: 'PT-001',
    toKode: 'CV-001',
    nama: 'Ayam Fillet',
    satuan: 'Pack',
    fromStock: 18,
    fromMinimum: 10,
    toStock: 2,
    toMinimum: 10,
    suggestedQty: 8,
    alasan: 'CV berada di bawah stok aman, PT memiliki surplus di atas stok aman.',
    stockReadAt: '2026-12-15T03:00:00.000Z',
    stockSnapshot: { source: { balance: 18 }, target: { balance: 2 } },
    ...overrides,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('Supabase mutation draft repository', () => {
  it('stages a validated pending draft and reads back the saved row', async () => {
    const saved = { id: draftId, status: 'PENDING_APPROVAL', created_by: userId };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response([saved], 201));
    vi.stubGlobal('fetch', fetchMock);

    const result = await stageAgentMutationDraft({
      accessToken, userId, recommendation: recommendation(), idempotencyKey: 'mutasi-test-key-001',
    });

    expect(result).toEqual({ draft: saved, created: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, options] = fetchMock.mock.calls[1];
    expect(String(url)).toContain('/rest/v1/agent_mutation_drafts?');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer ' + accessToken);
    expect(JSON.parse(options.body)).toMatchObject({
      source_entity: 'PT', target_entity: 'CV', sku: 'PT-001', target_sku: 'CV-001', quantity: 8,
      created_by: userId,
    });
  });

  it('uses sourceReadAt when stockReadAt is empty and initializes pending approval metadata', async () => {
    const saved = { id: draftId, status: 'PENDING_APPROVAL', created_by: userId };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response([saved], 201));
    vi.stubGlobal('fetch', fetchMock);

    await stageAgentMutationDraft({
      accessToken,
      userId,
      recommendation: recommendation({ stockReadAt: '', sourceReadAt: '2026-12-15T04:00:00.000Z' }),
      idempotencyKey: 'mutasi-source-read-at-001',
    });

    const [, options] = fetchMock.mock.calls[1];
    expect(JSON.parse(options.body)).toMatchObject({
      status: 'PENDING_APPROVAL',
      resolved_by: null,
      resolved_at: null,
      stock_read_at: '2026-12-15T04:00:00.000Z',
    });
  });

  it('does not stage a duplicate after an ambiguous insert response', async () => {
    const existing = { id: draftId, status: 'PENDING_APPROVAL', created_by: userId };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ code: '23505' }, 409))
      .mockResolvedValueOnce(response([existing]));
    vi.stubGlobal('fetch', fetchMock);

    const result = await stageAgentMutationDraft({
      accessToken, userId, recommendation: recommendation(), idempotencyKey: 'mutasi-test-key-002',
    });
    expect(result).toEqual({ draft: existing, created: false });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('rejects mismatched entities and stale/missing source timestamps before network access', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(stageAgentMutationDraft({
      accessToken, userId, recommendation: recommendation({ toEntity: 'PT' }), idempotencyKey: 'mutasi-test-key-003',
    })).rejects.toThrow(/CV ↔ PT/);
    await expect(stageAgentMutationDraft({
      accessToken, userId, recommendation: recommendation({ stockReadAt: '' }), idempotencyKey: 'mutasi-test-key-004',
    })).rejects.toThrow(/waktu pembacaan stok live/i);
    await expect(stageAgentMutationDraft({
      accessToken, userId, recommendation: recommendation({ toKode: '' }), idempotencyKey: 'mutasi-test-key-005',
    })).rejects.toThrow(/Kode barang tujuan/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lists only the requested status through the authenticated REST API', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([{ id: draftId, status: 'PENDING_APPROVAL' }]));
    vi.stubGlobal('fetch', fetchMock);
    const rows = await listAgentMutationDrafts({ accessToken, status: 'PENDING_APPROVAL' });
    expect(rows).toHaveLength(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('status=eq.PENDING_APPROVAL');
  });

  it('resolves a pending draft by status only and verifies the read-back result', async () => {
    const resolved = { id: draftId, status: 'APPROVED', resolved_by: userId };
    const fetchMock = vi.fn().mockResolvedValue(response([resolved]));
    vi.stubGlobal('fetch', fetchMock);
    const result = await resolveAgentMutationDraft({
      accessToken, userId, draftId, decision: 'APPROVED', note: 'Diperiksa operator',
    });
    expect(result).toEqual(resolved);
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('status=eq.PENDING_APPROVAL');
    expect(options.method).toBe('PATCH');
    expect(JSON.parse(options.body)).toMatchObject({ status: 'APPROVED', resolved_by: userId });
  });

  it('creates an idempotent execution ledger row without overriding database defaults', async () => {
    const execution = {
      id: '00000000-0000-4000-8000-000000000003', draft_id: draftId, approved_by: userId,
      source_client_item_id: 'MUT-SRC-' + draftId, target_client_item_id: 'MUT-DST-' + draftId,
      status: 'APPROVED', source_status: 'PENDING', target_status: 'PENDING',
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response([execution], 201));
    vi.stubGlobal('fetch', fetchMock);
    const { createAgentMutationExecution } = await import('./mutationDrafts');
    const result = await createAgentMutationExecution({
      accessToken, approvedBy: userId, draftId, transactionDate: '2026-12-15',
      sourceClientItemId: execution.source_client_item_id,
      targetClientItemId: execution.target_client_item_id,
    });
    expect(result).toEqual({ execution, created: true });
    const [url, options] = fetchMock.mock.calls[1];
    expect(String(url)).toContain('/rest/v1/agent_mutation_executions?');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).not.toHaveProperty('status');
    expect(JSON.parse(options.body)).toMatchObject({ draft_id: draftId, approved_by: userId, transaction_date: '2026-12-15' });
  });

  it('returns an existing execution ledger on retry without creating another row', async () => {
    const existing = {
      id: '00000000-0000-4000-8000-000000000003', draft_id: draftId, approved_by: userId,
      source_client_item_id: 'MUT-SRC-' + draftId, target_client_item_id: 'MUT-DST-' + draftId,
      status: 'APPROVED',
    };
    const fetchMock = vi.fn().mockResolvedValueOnce(response([existing]));
    vi.stubGlobal('fetch', fetchMock);
    const { createAgentMutationExecution } = await import('./mutationDrafts');
    const result = await createAgentMutationExecution({
      accessToken, approvedBy: userId, draftId, transactionDate: '2026-12-15',
      sourceClientItemId: existing.source_client_item_id,
      targetClientItemId: existing.target_client_item_id,
    });
    expect(result).toEqual({ execution: existing, created: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('marks an execution COMPLETED only when both sides are APPLIED', async () => {
    const current = {
      id: '00000000-0000-4000-8000-000000000003', draft_id: draftId, status: 'PARTIAL',
      source_status: 'APPLIED', target_status: 'PENDING_VERIFY',
      updated_at: '2026-12-15T03:00:00.000Z',
    };
    const completed = {
      ...current, status: 'COMPLETED', source_status: 'APPLIED', target_status: 'APPLIED',
      completed_at: '2026-12-15T03:01:00.000Z',
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([current]))
      .mockResolvedValueOnce(response([completed]));
    vi.stubGlobal('fetch', fetchMock);
    const { updateAgentMutationExecutionSide } = await import('./mutationDrafts');
    const result = await updateAgentMutationExecutionSide({
      accessToken, executionId: current.id, side: 'target', sideStatus: 'APPLIED',
      readback: { matched: true, serverStatus: 'APPLIED' },
    });
    expect(result.status).toBe('COMPLETED');
    expect(result.source_status).toBe('APPLIED');
    expect(result.target_status).toBe('APPLIED');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
      status: 'COMPLETED', target_status: 'APPLIED',
    });
  });

  it('records a failed side as NEEDS_RECONCILIATION using the granted last_error column', async () => {
    const current = {
      id: '00000000-0000-4000-8000-000000000003', draft_id: draftId, status: 'QUEUED',
      source_status: 'PENDING', target_status: 'PENDING',
      updated_at: '2026-12-15T03:00:00.000Z',
    };
    const failed = {
      ...current, status: 'NEEDS_RECONCILIATION', target_status: 'FAILED',
      last_error: 'Read-back target belum cocok.',
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([current]))
      .mockResolvedValueOnce(response([failed]));
    vi.stubGlobal('fetch', fetchMock);
    const { updateAgentMutationExecutionSide } = await import('./mutationDrafts');
    const result = await updateAgentMutationExecutionSide({
      accessToken, executionId: current.id, side: 'target', sideStatus: 'FAILED',
      error: 'Read-back target belum cocok.',
    });
    expect(result.status).toBe('NEEDS_RECONCILIATION');
    expect(result.target_status).toBe('FAILED');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
      status: 'NEEDS_RECONCILIATION',
      target_status: 'FAILED',
      last_error: 'Read-back target belum cocok.',
    });
  });

});

describe('operator-selected mutation quantity', () => {
  const updatedAt = '2026-12-22T03:00:00.123456+00:00';

  it('updates only a pending draft with an optimistic version check and verifies the saved quantity', async () => {
    const updated = { id: draftId, status: 'PENDING_APPROVAL', quantity: 50, updated_at: '2026-12-22T03:01:00.000Z' };
    const fetchMock = vi.fn().mockResolvedValue(response([updated]));
    vi.stubGlobal('fetch', fetchMock);
    const { updateAgentMutationDraftQuantity } = await import('./mutationDrafts');
    const result = await updateAgentMutationDraftQuantity({
      accessToken, draftId, expectedStatus: 'PENDING_APPROVAL', expectedUpdatedAt: updatedAt, quantity: 50,
    });
    expect(result).toEqual(updated);
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('status=eq.PENDING_APPROVAL');
    expect(String(url)).toContain('updated_at=eq.');
    expect(options.method).toBe('PATCH');
    expect(JSON.parse(options.body)).toEqual({ quantity: 50 });
  });

  it('recovers an ambiguous quantity update only when read-back confirms the exact pending value', async () => {
    const updated = { id: draftId, status: 'PENDING_APPROVAL', quantity: 50 };
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('connection dropped after PATCH'))
      .mockResolvedValueOnce(response([updated]));
    vi.stubGlobal('fetch', fetchMock);
    const { updateAgentMutationDraftQuantity } = await import('./mutationDrafts');
    const result = await updateAgentMutationDraftQuantity({
      accessToken, draftId, expectedUpdatedAt: updatedAt, quantity: 50,
    });
    expect(result).toEqual(updated);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain('id=eq.' + draftId);
  });

  it('does not overwrite a draft already approved by another operator', async () => {
    const approved = { id: draftId, status: 'APPROVED', quantity: 50 };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response([approved]));
    vi.stubGlobal('fetch', fetchMock);
    const { updateAgentMutationDraftQuantity } = await import('./mutationDrafts');
    await expect(updateAgentMutationDraftQuantity({
      accessToken, draftId, expectedUpdatedAt: updatedAt, quantity: 50,
    })).rejects.toThrow(/sudah disetujui|diedit operator lain/i);
  });

  it('rejects non-positive operator quantities before any network request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { updateAgentMutationDraftQuantity } = await import('./mutationDrafts');
    await expect(updateAgentMutationDraftQuantity({
      accessToken, draftId, expectedUpdatedAt: updatedAt, quantity: 0,
    })).rejects.toThrow(/lebih dari nol/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});


  it('stores negative live balances as context instead of rejecting an official pair', async () => {
    const saved = { id: draftId, status: 'PENDING_APPROVAL', created_by: userId };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response([saved], 201));
    vi.stubGlobal('fetch', fetchMock);
    await stageAgentMutationDraft({
      accessToken, userId,
      recommendation: recommendation({ fromStock: -4, toStock: -2, stockSnapshot: { source: { balance: -4 }, target: { balance: -2 } } }),
      idempotencyKey: 'mutasi-negative-live-balance-001',
    });
    const [, options] = fetchMock.mock.calls[1];
    expect(JSON.parse(options.body)).toMatchObject({ source_balance: -4, target_balance: -2 });
  });
