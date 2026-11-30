const DEFAULT_BASE_URL = '/api/back';
const DEFAULT_TIMEOUT_MS = 30000;

export function createBackApi({ getAuthToken, baseUrl = DEFAULT_BASE_URL, fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (typeof getAuthToken !== 'function') throw new TypeError('getAuthToken must be a function');

  async function request(action, { method = 'GET', params = {}, body = null } = {}) {
    const token = await getAuthToken();
    if (!token) throw Object.assign(new Error('Sesi login tidak tersedia. Silakan login kembali.'), { code: 'AUTH_REQUIRED' });

    const url = new URL(baseUrl, globalThis.location?.origin || 'http://localhost');
    url.searchParams.set('action', action);
    if (method === 'GET') {
      for (const [key, value] of Object.entries(params || {})) {
        if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url.toString(), {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
        },
        ...(method === 'POST' ? { body: JSON.stringify({ action, ...body }) } : {}),
        cache: 'no-store',
        signal: controller.signal,
      });
      const text = await response.text();
      let payload;
      try { payload = text ? JSON.parse(text) : {}; } catch {
        throw Object.assign(new Error('Gateway Gudang Belakang mengembalikan respons yang bukan JSON.'), { code: 'BACK_NON_JSON', status: response.status });
      }
      if (!response.ok || payload?.success === false || payload?.ok === false) {
        const details = payload?.error;
        const message = typeof details === 'string' ? details : details?.message || payload?.message || `Permintaan BACK gagal (HTTP ${response.status}).`;
        throw Object.assign(new Error(message), { code: details?.code || payload?.code || 'BACK_REQUEST_FAILED', status: response.status, payload });
      }
      return payload;
    } catch (error) {
      if (error?.name === 'AbortError') throw Object.assign(new Error('Permintaan Gudang Belakang melewati batas waktu.'), { code: 'BACK_TIMEOUT' });
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  return Object.freeze({
    health: () => request('health'),
    getSourceMetadata: () => request('getSourceMetadata'),
    getAllStock: (params = {}) => request('getAllStock', { params }),
    getStockByCode: (params = {}) => request('getStockByCode', { params }),
    getDashboardData: (params = {}) => request('getDashboardData', { params }),
    getTransactionHistory: (params = {}) => request('getTransactionHistory', { params }),
    submitTransaction: (payload = {}) => request('submitTransaction', { method: 'POST', body: payload }),
  });
}
