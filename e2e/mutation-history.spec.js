import { expect, test } from '@playwright/test';

test('retired HOLD and Mutasi routes are not exposed and do not trigger writes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const mutationHistoryMethods = [];
  const stockWrites = [];

  await page.route('**/auth/v1/user', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ id: 'playwright-operator', email: 'operator@example.test', app_metadata: {}, user_metadata: {} }),
  }));
  await page.route('**/api/agent/health', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, primaryConfigured: true, model: 'E2E fixture' }),
  }));
  await page.route('**/api/mutation-history**', async (route) => {
    mutationHistoryMethods.push(route.request().method());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, items: [], summary: { total: 0, draft: 0 } }),
    });
  });
  await page.route('**/api/front**', async (route) => {
    if (route.request().method() === 'POST') {
      const action = route.request().postDataJSON()?.action;
      if (['bulkTransaction', 'addTransaction', 'stageHoldFromPreflight', 'executePairedMutation', 'stageAgentMutationDraft'].includes(action)) stockWrites.push(action);
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, items: [] }) });
  });
  await page.route('**/rest/v1/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: '[]',
  }));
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
  const navButton = page.getByRole('button', { name: 'Buka navigasi' });
  await navButton.waitFor({ state: 'visible' });
  await navButton.click();

  await expect(page.getByRole('button', { name: 'Mutasi' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'HOLD' })).toHaveCount(0);
  await expect(page.locator('main[data-ui-page="mutasi"]')).toHaveCount(0);
  await expect(page.locator('main[data-ui-page="hold"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Riwayat Mutasi' })).toHaveCount(0);

  expect(mutationHistoryMethods).toEqual([]);
  expect(stockWrites).toEqual([]);
});
