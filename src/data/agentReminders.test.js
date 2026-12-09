import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAgentReminder, deleteAgentReminder, listAgentReminders, parseNaturalReminder, updateAgentReminder } from './agentReminders';

const accessToken = 'test-access-token';
const userId = '00000000-0000-4000-8000-000000000001';
const reminderId = '00000000-0000-4000-8000-000000000002';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('Agent Rubee reminders', () => {
  it('parses relative reminder times in WIB deterministically', () => {
    const now = new Date('2026-12-08T02:00:00.000Z');
    expect(parseNaturalReminder('Rubee, ingatkan besok pagi cek stok Paha Geprek PT', now)).toEqual({
      title: 'cek stok Paha Geprek PT', dueAt: '2026-12-09T02:00:00.000Z',
    });
    expect(parseNaturalReminder('ingatkan hari ini pagi cek stok', new Date('2026-12-08T03:00:00.000Z'))).toBeNull();
    expect(parseNaturalReminder('ingatkan minggu depan cek stok', now)).toBeNull();
  });

  it('creates a scoped reminder with the bearer token and validated owner id', async () => {
     vi.useFakeTimers();
     vi.setSystemTime(new Date('2026-12-08T02:00:00.000Z'));
     try {
       const dueAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const saved = { id: reminderId, title: 'Cek stok', due_at: dueAt, status: 'pending' };
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => [saved] });
    vi.stubGlobal('fetch', fetchMock);
    const result = await createAgentReminder({ accessToken, userId, title: ' Cek stok ', dueAt });
    expect(String(fetchMock.mock.calls[0][0])).toContain('/rest/v1/agent_reminders?');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${accessToken}`);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ user_id: userId, title: 'Cek stok', due_at: dueAt });
    expect(result).toEqual(saved);
     } finally { vi.useRealTimers(); }
  });

  it('lists active reminders, completes and deletes only by reminder id', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, status: 204, json: async () => null })
      .mockResolvedValueOnce({ ok: true, status: 204, json: async () => null });
    vi.stubGlobal('fetch', fetchMock);
    await listAgentReminders(accessToken);
    await updateAgentReminder({ accessToken, id: reminderId, status: 'completed' });
    await deleteAgentReminder({ accessToken, id: reminderId });
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get('status')).toBe('eq.pending');
    expect(fetchMock.mock.calls[1][1].method).toBe('PATCH');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).status).toBe('completed');
    expect(fetchMock.mock.calls[2][1].method).toBe('DELETE');
  });

  it('fails closed for invalid or past reminder input', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(createAgentReminder({ accessToken, userId, title: ' ', dueAt: '2026-01-01T00:00:00Z' })).rejects.toThrow('Judul reminder');
    await expect(createAgentReminder({ accessToken, userId, title: 'Valid', dueAt: '2026-01-01T00:00:00Z' })).rejects.toThrow('masa depan');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
