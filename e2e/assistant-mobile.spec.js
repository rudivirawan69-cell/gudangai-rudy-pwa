import { expect, test } from '@playwright/test';

const mobileWidths = [360, 390, 430];
const longReply = Array.from({ length: 70 }, (_, index) => `Bagian ${index + 1}: Rubee menjelaskan temuan, konteks, dan tindak lanjut dengan cukup rinci untuk menguji gulir jawaban panjang.`).join('\\n');

async function expectVisibleRubeeMascot(page, mode) {
  const hero = page.getByTestId('rubee-hero');
  await expect(hero).toHaveAttribute('data-mode', mode);
  const metrics = () => hero.evaluate((element) => {
    const avatar = element.querySelector('.rubee-avatar');
    const avatarBox = avatar?.getBoundingClientRect();
    const artwork = [...element.querySelectorAll('.login-robot-canvas, .login-robot-fallback')].map((node) => {
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return { tag: node.tagName, width: Math.round(box.width), height: Math.round(box.height),
        display: style.display, visibility: style.visibility, opacity: style.opacity };
    });
    return { avatarWidth: Math.round(avatarBox?.width || 0), avatarHeight: Math.round(avatarBox?.height || 0),
      avatarVisible: Boolean(avatarBox && avatarBox.width > 0 && avatarBox.height > 0), artwork, artworkVisible: artwork.some((item) => item.width > 0 && item.height > 0
        && item.display !== 'none' && item.visibility !== 'hidden' && Number(item.opacity) > 0) };
  });
  await expect.poll(metrics, { message: `Rubee mascot must have visible non-zero artwork in ${mode} mode` })
    .toMatchObject({ avatarVisible: true, artworkVisible: true });
}


test('mobile assistant keeps the empty state, hero controls, and quick actions fully visible and scrollable', async ({ page }) => {
  // This test repeats the full assistant flow at three mobile widths, including 3D mascot rendering.
  test.setTimeout(60_000);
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

    const agentHeader = page.getByRole('heading', { name: 'Agent Rubee Intelligence' });
    const hero = page.getByTestId('rubee-hero');
    const composer = page.getByRole('textbox', { name: 'Instruksi untuk Rubee' });
    await expect(agentHeader).toBeVisible();
    await expect(hero).toHaveAttribute('data-mode', 'full');
    await expectVisibleRubeeMascot(page, 'full');
    await expect(page.getByText(/Rubee 69 · Selamat/)).toHaveCount(0);

    const headerBounds = await agentHeader.boundingBox();
    const heroBounds = await hero.boundingBox();
    expect(headerBounds).not.toBeNull();
    expect(heroBounds).not.toBeNull();
    expect(headerBounds.y).toBeGreaterThanOrEqual(0);
    expect(headerBounds.y + headerBounds.height).toBeLessThan(heroBounds.y);

    const heroControls = page.getByRole('group', { name: 'Kontrol maskot Rubee' });
    await expect(heroControls.getByRole('button')).toHaveCount(4);
    await page.getByRole('button', { name: 'Buka riwayat chat' }).click();
    const quickActions = page.getByTestId('agent-quick-actions');
    await expect(quickActions.getByRole('button')).toHaveCount(4);
    await expect(quickActions).toHaveCSS('display', 'grid');
    const quickActionCards = await quickActions.getByRole('button').evaluateAll((cards) => cards.map((card) => {
      const rect = card.getBoundingClientRect();
      return { top: Math.round(rect.top), bottom: Math.round(rect.bottom), left: Math.round(rect.left), right: Math.round(rect.right), scrollHeight: card.scrollHeight, clientHeight: card.clientHeight };
    }));
    expect(quickActionCards.every((card) => card.bottom > card.top && card.scrollHeight <= card.clientHeight + 1)).toBe(true);
    expect(quickActionCards[0].top).toBe(quickActionCards[1].top);
    expect(quickActionCards[2].top).toBe(quickActionCards[3].top);
    expect(quickActionCards[0].left).toBeLessThan(quickActionCards[1].left);
    await page.getByRole('button', { name: 'Tutup riwayat chat' }).click();

    await composer.focus();
    await expect(hero).toHaveAttribute('data-mode', 'full');
    await expectVisibleRubeeMascot(page, 'full');
    await page.getByRole('button', { name: 'Perkecil kartu Rubee' }).click();
    await expect(hero).toHaveAttribute('data-mode', 'compact');
    await expectVisibleRubeeMascot(page, 'compact');
    const navigationLauncher = page.locator('.curved-menu__launcher');
    await expect(navigationLauncher).toHaveCount(1);
    const composerBounds = await page.getByTestId('rubee-composer').boundingBox();
    const navigationBounds = await navigationLauncher.boundingBox();
    expect(composerBounds).not.toBeNull();
    expect(navigationBounds).not.toBeNull();
    expect(navigationBounds.y - (composerBounds.y + composerBounds.height)).toBeGreaterThanOrEqual(8);
    await navigationLauncher.click();
    const navigationPanel = page.getByRole('navigation', { name: 'Navigasi utama' });
    await expect(navigationPanel).toBeVisible();
    await expect(navigationPanel.getByRole('button', { name: 'Agent Rubee AI' })).toBeVisible();
    await navigationLauncher.click();
    await page.getByRole('button', { name: 'Perbesar kartu Rubee' }).click();
    await expect(hero).toHaveAttribute('data-mode', 'full');
    await expectVisibleRubeeMascot(page, 'full');
    await page.getByRole('button', { name: 'Perkecil kartu Rubee' }).click();
    await expect(hero).toHaveAttribute('data-mode', 'compact');
    await expectVisibleRubeeMascot(page, 'compact');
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
    expect(dimensions.clientHeight / layoutMetrics.height).toBeGreaterThanOrEqual(0.52);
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
