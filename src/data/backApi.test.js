import { describe, expect, it, vi } from 'vitest';
import { createBackApi } from './backApi.js';

describe('createBackApi', () => {
  it('sends reads to the same-origin gateway with Supabase bearer auth', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ success: true, items: [] }), { status: 200 }));
    const api = createBackApi({ getAuthToken: async () => 'session-token', baseUrl: 'https://worker.example/api/back', fetchImpl });

    const result = await api.getAllStock({ entitas: 'CV' });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(new URL(url).pathname).toBe('/api/back');
    expect(new URL(url).searchParams.get('action')).toBe('getAllStock');
    expect(new URL(url).searchParams.get('entitas')).toBe('CV');
    expect(options.headers.Authorization).toBe('Bearer session-token');
    expect(result.items).toEqual([]);
  });

  it('sends transaction payload without placing the session token in the URL', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ success: true, status: 'APPLIED' }), { status: 200 }));
    const api = createBackApi({ getAuthToken: async () => 'session-token', baseUrl: 'https://worker.example/api/back', fetchImpl });

    await api.submitTransaction({ type: 'MASUK', entity: 'CV', clientTxId: 'tx-client-0001', items: [{ kode: 'CV-0001', qty: 2 }] });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(new URL(url).searchParams.has('token')).toBe(false);
    expect(new URL(url).searchParams.get('action')).toBe('submitTransaction');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer session-token');
    expect(JSON.parse(options.body)).toMatchObject({ action: 'submitTransaction', type: 'MASUK', entity: 'CV' });
  });

  it('fails before fetch if no Supabase session is available', async () => {
    const fetchImpl = vi.fn();
    const api = createBackApi({ getAuthToken: async () => '', baseUrl: 'https://worker.example/api/back', fetchImpl });
    await expect(api.health()).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('surfaces gateway error codes and messages', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ success: false, code: 'BACK_TIMEOUT', error: 'Timeout' }), { status: 502 }));
    const api = createBackApi({ getAuthToken: async () => 'session-token', baseUrl: 'https://worker.example/api/back', fetchImpl });
    await expect(api.health()).rejects.toMatchObject({ code: 'BACK_TIMEOUT', message: 'Timeout', status: 502 });
  });
});
