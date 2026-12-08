import { expect, test } from '@playwright/test';

const mobileWidths = [360, 390, 430];
const longReply = Array.from({ length: 70 }, (_, index) => `Bagian ${index + 1}: Rubee menjelaskan temuan, konteks, dan tindak lanjut dengan cukup rinci untuk menguji gulir jawaban panjang.`).join('\n');

test('mobile assistant keeps Rubee compact for chat and allows long transcript scrolling', async ({ page }) => {
  await page.route('**/auth/v1/user', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ id: 'playwright-operator', email: 'operator@example.test', user_metadata: {}, app_metadata: {} }),
  }));
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.route('**/api/agent/health', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, primaryConfigured: true, model: 'smoke-test' }),
  }));
  await page.route('**/api/agent', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, reply: longReply, model: 'smoke-test' }),
  }));
  await page.addInitScript(() => {
    localStorage.setItem('gudangai_supabase_session_v1', JSON.stringify({
      access_token: 'playwright-access-token',
      refresh_token: 'playwright-refresh-token',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'playwright-operator', email: 'operator@example.test' },
    }));
  });

  for (const width of mobileWidths) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('[aria-label="Pilihan area gudang"]') || document.querySelector('.curved-menu__launcher'));
    const enterFront = page.getByRole('button', { name: 'Masuk Gudang Depan' });
    if (await enterFront.isVisible()) {
      await enterFront.click();
      await page.getByRole('button', { name: 'Buka navigasi' }).waitFor();
    }
    await page.getByRole('button', { name: 'Buka navigasi' }).click();
    await page.getByRole('button', { name: 'Agent Rubee AI' }).click();

    const hero = page.getByTestId('rubee-hero');
    const composer = page.getByRole('textbox', { name: 'Instruksi untuk Rubee' });
    await expect(hero).toHaveAttribute('data-mode', 'full');
    await composer.focus();
    await expect(hero).toHaveAttribute('data-mode', 'compact');
    await expect(page.locator('.curved-menu__launcher')).toHaveCount(0);
    await expect(composer).toBeVisible();
    await composer.fill('Analisis kondisi gudang dan susun tindak lanjut');
    await composer.press('Enter');

    await expect(page.getByText(/Bagian 70:/)).toBeVisible();
    await expect(hero).toHaveAttribute('data-mode', 'compact');
    const transcript = page.getByRole('log');
    await expect(transcript).toHaveCSS('overflow-y', 'auto');
    const dimensions = await transcript.evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }));
    expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight);
    const layoutMetrics = await page.getByRole('region', { name: 'Agent Rubee Intelligence' }).evaluate((element) => ({
      height: element.getBoundingClientRect().height,
      children: Array.from(element.children).map((child) => ({ tag: child.tagName, className: child.className, height: child.getBoundingClientRect().height })),
    }));
    expect(dimensions.clientHeight / layoutMetrics.height).toBeGreaterThanOrEqual(0.65);
    const scrollCoverage = await transcript.evaluate((element) => {
      element.style.scrollBehavior = 'auto';
      element.scrollTop = 0;
      const reachesStart = element.scrollTop === 0;
      element.scrollTop = element.scrollHeight;
      const reachesEnd = Math.ceil(element.scrollTop + element.clientHeight) >= element.scrollHeight;
      return { reachesStart, reachesEnd };
    });
    expect(scrollCoverage).toEqual({ reachesStart: true, reachesEnd: true });
  }
});
