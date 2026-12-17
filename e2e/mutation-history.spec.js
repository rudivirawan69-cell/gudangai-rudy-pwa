import { expect, test } from '@playwright/test';

const operatorId = 'playwright-operator';
const mutationId = 'f3d56f7b-d33f-47d3-9c08-41e8f2bc6a3f';

test('operator can review a personal mutation draft and change its audit status without a stock write', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let item = {
    id: mutationId,
    user_id: operatorId,
    idempotency_key: 'MUTASI-HOLD-playwright-123',
    source: 'HOLD',
    from_entity: 'CV',
    to_entity: 'PT',
    from_code: 'CV-0001',
    to_code: 'PT-0001',
    item_name: 'Ayam Fillet Dada',
    qty: 2,
    unit: 'Pack',
    status: 'DRAFT',
    reason: 'Stok live CV/PT menampilkan kekurangan untuk antrean HOLD.',
    operator_name: 'Operator Uji',
    client_item_id: 'CI-HOLD-001',
    stock_snapshot: {},
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  const methods = [];
  let stockWrites = 0;

  await page.route('**/auth/v1/user', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ id: operatorId, email: 'operator@example.test', app_metadata: {}, user_metadata: {} }),
  }));
  await page.route('**/api/agent/health', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, primaryConfigured: true, model: 'E2E fixture' }),
  }));
  await page.route('**/api/mutation-history**', async (route) => {
    const request = route.request();
    methods.push(request.method());
    if (request.method() === 'PATCH') {
      const update = request.postDataJSON();
      item = { ...item, status: update.status, reason: update.reason || item.reason };
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, items: [item], item, summary: { total: 1, draft: item.status === 'DRAFT' ? 1 : 0 } }),
    });
  });
  await page.route('**/api/front**', async (route) => {
    if (route.request().method() === 'POST') stockWrites += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, items: [] }) });
  });
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.addInitScript(() => {
    localStorage.setItem('gudangai_supabase_session_v1', JSON.stringify({
      access_token: 'playwright-access-token',
      refresh_token: 'playwright-refresh-token',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'playwright-operator', email: 'operator@example.test' },
    }));
    sessionStorage.setItem('gudangai_active_warehouse_v1', 'front');
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Buka navigasi' }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Buka navigasi' }).click();
  await page.getByRole('button', { name: 'Mutasi' }).click();

  await expect(page.getByRole('heading', { name: 'Riwayat Mutasi' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ayam Fillet Dada' })).toBeVisible();
  await expect(page.getByText('Catatan per akun dari Supabase. Perubahan status tidak menulis transaksi stok.')).toBeVisible();
  const stockWritesBeforeStatusChange = stockWrites;
  await page.getByRole('button', { name: 'Setujui draft' }).click();
  await expect(page.getByText('Disetujui', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tandai selesai manual' })).toBeVisible();
  expect(methods).toContain('PATCH');
  expect(stockWrites).toBe(stockWritesBeforeStatusChange);
});
