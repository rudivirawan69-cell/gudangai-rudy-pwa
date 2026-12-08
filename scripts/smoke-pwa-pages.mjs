import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const HOST = 'http://127.0.0.1:4173';

function hexRgb(value) {
  const match = String(value).trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  assert.ok(match, `Expected a 3- or 6-digit hex color token, received: ${value}`);
  const hex = match[1].length === 3
    ? match[1].split('').map((channel) => channel + channel).join('')
    : match[1];
  return [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
}

function relativeLuminance(rgb) {
  const linear = rgb.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(foreground, background) {
  const values = [relativeLuminance(hexRgb(foreground)), relativeLuminance(hexRgb(background))].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

function computedRgbToHex(value) {
  const channels = String(value).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  assert.ok(channels, `Expected computed RGB color, received: ${value}`);
  return `#${channels.slice(1, 4).map((channel) => Number(channel).toString(16).padStart(2, '0')).join('')}`;
}

const items = [
  { kode: 'CV-0001', nama: 'Ayam Fillet Dada', entitas: 'CV', entity: 'CV', stok: 25, stockAkhir: 25, stockAman: 20, satuan: 'Pack', divisi: 'CS' },
  { kode: 'PT-0001', nama: 'Bebek', entitas: 'PT', entity: 'PT', stok: 8, stockAkhir: 8, stockAman: 15, satuan: 'Pack', divisi: 'PRODUKSI' },
  { kode: 'BB-0001', nama: 'Tepung Bumbu', entitas: 'Bahan Baku', entity: 'Bahan Baku', stok: 18, stockAkhir: 18, stockAman: 24, satuan: 'Pail', divisi: 'BAHAN BAKU' },
];

const longPOItems = Array.from({ length: 500 }, (_, index) => {
  const isCS = index < 250;
  const entity = isCS ? 'CV' : 'PT';
  const ordinal = String((index % 250) + 1).padStart(3, '0');
  return {
    kode: `${entity}-E2E-${ordinal}`,
    nama: `E2E PO ${isCS ? 'CS' : 'Produksi'} Item ${ordinal}`,
    entitas: entity, entity, stok: 1, stockAkhir: 1, stockAman: 100, aman: 100,
    satuan: 'Pack', divisi: isCS ? 'CS' : 'PRODUKSI',
  };
});

const server = spawn('npm', ['run', 'preview', '--', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
  stdio: 'ignore',
  env: { ...process.env, CI: '1' },
});

async function waitForServer() {
  const started = Date.now();
  while (Date.now() - started < 30000) {
    try {
      const response = await fetch(HOST);
      if (response.ok) return;
    } catch (_) {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Vite preview did not become ready within 30 seconds.');
}


const browser = await chromium.launch({ headless: true });

// Render the production warehouse-selector stylesheet in a browser fixture at
// the exact mobile widths plus desktop; verify visual order and document scroll.
const warehouseLayoutPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
const warehouseSelectorCss = await readFile(new URL('../src/warehouse/warehouse-selector.css', import.meta.url), 'utf8');
for (const viewport of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
]) {
  await warehouseLayoutPage.setViewportSize(viewport);
  await warehouseLayoutPage.setContent(
    '<main class="warehouse-selector">' +
      '<section class="warehouse-selector__intro"><div class="warehouse-selector__brand-mark">69</div><p class="warehouse-selector__eyebrow">GUDANG69_PRODIS</p></section>' +
      '<section class="warehouse-selector__grid" aria-label="Pilihan area gudang">' +
        '<article class="warehouse-choice warehouse-choice--front"><div class="warehouse-choice__art"></div><div class="warehouse-choice__content"><p class="warehouse-choice__eyebrow">AREA OPERASIONAL</p><h2 class="warehouse-choice__title">Gudang Depan</h2><p class="warehouse-choice__description">Operasional utama dan penerimaan barang.</p></div><button class="warehouse-choice__action" style="background-color:#0f766e;color:#fff;border-color:#0f766e">Masuk Gudang Depan</button></article>' +
        '<article class="warehouse-choice warehouse-choice--back"><div class="warehouse-choice__art"></div><div class="warehouse-choice__content"><p class="warehouse-choice__eyebrow">AREA OPERASIONAL</p><h2 class="warehouse-choice__title">Gudang Belakang</h2><p class="warehouse-choice__description">Penyimpanan dan cold storage.</p></div><button class="warehouse-choice__action" style="background-color:#075985;color:#fff;border-color:#075985">Masuk Gudang Belakang</button></article>' +
      '</section><p class="warehouse-selector__privacy">Akses dan data setiap gudang tetap terpisah.</p></main>',
  );
  await warehouseLayoutPage.addStyleTag({ content: warehouseSelectorCss });
  await warehouseLayoutPage.addStyleTag({ content: 'html,body{margin:0;min-width:0}' });
  const layout = await warehouseLayoutPage.evaluate(() => {
    const grid = document.querySelector('.warehouse-selector__grid');
    const cards = [...document.querySelectorAll('.warehouse-choice')];
    const boxes = cards.map((card) => card.getBoundingClientRect());
    return {
      columns: getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length,
      firstTop: boxes[0]?.top,
      firstBottom: boxes[0]?.bottom,
      secondTop: boxes[1]?.top,
      secondBottom: boxes[1]?.bottom,
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      selectorOverflowY: getComputedStyle(document.querySelector('.warehouse-selector')).overflowY,
      documentOverflowY: getComputedStyle(document.documentElement).overflowY,
      bodyOverflowY: getComputedStyle(document.body).overflowY,
      actionForeground: getComputedStyle(document.querySelector('.warehouse-choice__action')).color,
      actionBackground: getComputedStyle(document.querySelector('.warehouse-choice__action')).backgroundColor,
    };
  });
  assert.equal(layout.columns, 1, `Warehouse selector must remain single-column at ${viewport.width}px: ${JSON.stringify(layout)}`);
  assert.ok(layout.firstTop < layout.secondTop && layout.secondTop >= layout.firstBottom - 1,
    `Gudang Depan must be above Gudang Belakang at ${viewport.width}px: ${JSON.stringify(layout)}`);
  assert.ok(layout.documentWidth <= layout.viewportWidth,
    `Warehouse selector must not cause horizontal document overflow at ${viewport.width}px: ${JSON.stringify(layout)}`);
  assert.equal(layout.selectorOverflowY, 'visible',
    `Warehouse selector must use normal document scrolling at ${viewport.width}px: ${JSON.stringify(layout)}`);
  assert.ok(!['hidden', 'clip'].includes(layout.documentOverflowY) && !['hidden', 'clip'].includes(layout.bodyOverflowY),
    `Document scrolling must remain enabled at ${viewport.width}px: ${JSON.stringify(layout)}`);
  const actionContrast = contrastRatio(computedRgbToHex(layout.actionForeground), computedRgbToHex(layout.actionBackground));
  assert.ok(actionContrast >= 4.5,
    `Warehouse entry action contrast must meet WCAG AA at ${viewport.width}px: ratio=${actionContrast.toFixed(2)}, ${JSON.stringify(layout)}`);
}
await warehouseLayoutPage.close();

let transactionWriteCalls = 0;
let useLongPOFixture = false;
try {
  await waitForServer();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const pageErrors = [];
  const consoleErrors = [];
  const failedRequests = [];
  const badResponses = [];
  let mainFrameNavigations = 0;
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) mainFrameNavigations += 1; });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(`${message.text()} ${message.location()?.url || ''}`); });
  page.on('requestfailed', (request) => failedRequests.push(`${request.url()} :: ${request.failure()?.errorText || 'failed'}`));
  page.on('response', (response) => { if (response.status() >= 400) badResponses.push(`${response.status()} ${response.url()}`); });

  await page.addInitScript(({ inputDraft, poDraft }) => {
    localStorage.setItem('gudangai_user', JSON.stringify({ name: 'Operator Uji', role: 'owner', loginAt: new Date().toISOString() }));
    // Select Gudang Depan explicitly: WarehouseGate now requires this session-scoped choice before mounting AppShell.
    sessionStorage.setItem('gudangai_active_warehouse_v1', 'front');
    localStorage.setItem('gudangai_user', JSON.stringify({ name: 'Operator Uji', role: 'owner', loginAt: new Date().toISOString() }));
    localStorage.setItem('gudangai_supabase_session_v1', JSON.stringify({
      access_token: 'ci-mock-access-token',
      refresh_token: 'ci-mock-refresh-token',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: {
        id: 'ci-auth-user-001',
        email: 'operator@example.test',
        app_metadata: { role: 'owner' },
        user_metadata: { full_name: 'Operator Uji' },
      },
    }));
    localStorage.setItem('gudangai_input_draft_v1', JSON.stringify(inputDraft));
    localStorage.setItem('gudangai_po_draft_v1', JSON.stringify(poDraft));
    localStorage.setItem('gudangai_history', JSON.stringify([{
      id: 'CI-HISTORY-001', transactionId: 'CI-HISTORY-001', type: 'masuk', entity: 'CV',
      savedAt: '2026-11-26T02:00:00.000Z', status: 'success', syncStatus: 'success',
      items: [{ kode: 'CV-0001', nama: 'Ayam Fillet Dada', qty: 2, satuan: 'Pack' }],
      keterangan: 'CI note must not appear on the collapsed day card',
    }]));
  }, {
    inputDraft: {
      version: 1, entity: 'CV', txType: 'masuk', tanggal: '01/11/2026',
      cart: [{ kode: 'CV-0001', nama: 'Ayam Fillet Dada', satuan: 'Pack', qty: 2, clientItemId: 'CI-E2E-INPUT-001' }],
      pdfReview: [], reviewSourceLabel: 'PDF',
    },
    poDraft: {
      version: 1, tab: 'cs', csGenerated: true, prodGenerated: false, hub: 'generate',
      csItems: [{ kode: 'CV-0001', nama: 'Ayam Fillet Dada', entity: 'CV', satuan: 'Pack', size: '1 kg', sisa: 5, aman: 10, qty: 5, tglKedatangan: '2026-11-03', divisi: 'CS' }],
      prodItems: [],
    },
  });

  // CI-only Supabase Auth fixture: exercise the authenticated app shell without real credentials.
  await page.route('**/auth/v1/user', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'ci-auth-user-001',
        email: 'operator@example.test',
        app_metadata: { role: 'owner' },
        user_metadata: { full_name: 'Operator Uji' },
      }),
    });
  });

  await page.route('https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev/api/agent/health', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, primaryConfigured: true, model: 'CI Mock Workers AI' }),
    });
  });

  await page.route('**/api/front**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    let action = url.searchParams.get('action') || '';
    if (request.method() === 'POST') {
      try { action = JSON.parse(request.postData() || '{}').action || action; } catch (_) {}
      if (action === 'bulkTransaction' || action === 'addTransaction') transactionWriteCalls += 1;
    }
    let data;
    if (action === 'bulkTransaction' || action === 'addTransaction') {
      let payload = {};
      try { payload = JSON.parse(request.postData() || '{}'); } catch (_) {}
      const transactions = Array.isArray(payload.transactions) ? payload.transactions : (Array.isArray(payload.items) ? payload.items : []);
      data = {
        success: true,
        status: 'OK',
        successCount: transactions.length,
        results: transactions.map((tx, index) => {
          const transactionId = String(tx.transactionId || tx.clientTxId || tx.requestId || `CI-TX-${index + 1}`);
          return {
            success: true,
            requestId: String(tx.requestId || tx.clientTxId || transactionId),
            transactionId,
            readBack: { matched: true, transactionId },
          };
        }),
      };
    } else if (action === 'ping' || action === 'status') {
      data = { success: true, status: 'OK', version: '6.6.5+BULK-STABLE', batchSupported: true };
    } else if (action === 'bootstrap') {
      data = { success: true, items, masterVersion: 'E2E-MASTER-1', stockVersion: 'E2E-STOCK-1', snapshotId: 'E2E-1' };
    } else if (action === 'getAllStock') {
      const entity = url.searchParams.get('entitas') || 'ALL';
      const source = useLongPOFixture ? longPOItems : items;
      data = { success: true, items: entity === 'ALL' ? source : source.filter((it) => it.entitas === entity) };
    } else if (action === 'getDashboard') {
      data = { success: true, statusPerDivisi: [{ divisi: 'CS', total: 1, aman: 1, waspada: 0, kritis: 0 }, { divisi: 'PRODUKSI', total: 1, aman: 0, waspada: 0, kritis: 1 }] };
    } else if (action === 'getStatusPO') {
      data = { success: true, summary: { totalPO: 0, itemMenunggu: 0, complete: 0, partial: 0, pending: 0 }, mingguIni: [], mingguLalu: [], items: [] };
    } else if (action === 'getTransactionHistory') {
      data = { success: true, items: [] };
    } else {
      data = { success: true, items: [] };
    }
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'cache-control': 'no-store' }, body: JSON.stringify(data) });
  });

  await page.goto(HOST, { waitUntil: 'domcontentloaded' });
  const openCurvedPage = async (label, marker = null) => {
    const panel = page.locator('.curved-menu__panel');
    if (!(await panel.isVisible().catch(() => false))) await page.locator('.curved-menu__launcher').click();
    const menuButton = panel.locator('.curved-menu__item').filter({ hasText: label }).first();
    await menuButton.waitFor({ state: 'visible', timeout: 10000 });
    await menuButton.click();
    if (marker) await page.getByText(marker, { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  };
  const clickVisible = async (locator) => {
    await locator.evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' }));
    const isPOShortcut = await locator.evaluate((element) => element.matches('.po-shortcut')).catch(() => false);
    if (isPOShortcut) {
      const pointerEvents = await locator.evaluate((element) => getComputedStyle(element).pointerEvents);
      assert.equal(pointerEvents, 'auto', 'PO shortcut cards must remain pointer-interactive.');
    }
    await locator.click();
  };
  await page.locator('.curved-menu__launcher').waitFor({ state: 'visible', timeout: 15000 });
  await page.getByRole('button', { name: 'Buka Rubee Voice AI' }).waitFor({ state: 'visible', timeout: 10000 });
  assert.equal((await page.locator('.app-header-card h1').innerText()).trim(), 'GUDANG69_PRODIS', 'Sticky header brand must match the approved product name.');
  const stockComparison = page.locator('main[data-ui-page="dashboard"] [data-testid="stock-comparison"]');
  await stockComparison.waitFor({ state: 'visible', timeout: 10000 });
  const originalViewport = page.viewportSize();
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: originalViewport.height });
    await page.waitForTimeout(80);
    const stockLayout = await stockComparison.evaluate((root) => {
      const cv = root.querySelector('[data-testid="stock-entity-cv"]');
      const pt = root.querySelector('[data-testid="stock-entity-pt"]');
      const donut = root.querySelector('.dashboard-stock-donut');
      const cvBox = cv.getBoundingClientRect();
      const ptBox = pt.getBoundingClientRect();
      const donutBox = donut.getBoundingClientRect();
      const entityStyle = getComputedStyle(cv);
      return {
        cvLeft: cvBox.left, cvRight: cvBox.right,
        ptLeft: ptBox.left, ptRight: ptBox.right,
        donutWidth: donutBox.width, donutHeight: donutBox.height,
        entityBorder: entityStyle.borderTopWidth,
        entityBackground: entityStyle.backgroundColor,
        entityBackgroundImage: entityStyle.backgroundImage,
        entityShadow: entityStyle.boxShadow,
        comparisonBackground: getComputedStyle(root).backgroundColor,
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
      };
    });
    assert.ok(stockLayout.cvLeft < stockLayout.ptLeft && stockLayout.cvRight <= stockLayout.ptLeft + 2,
      `CV donut must be on the left and PT donut on the right at ${width}px: ${JSON.stringify(stockLayout)}`);
    assert.ok(stockLayout.donutWidth >= 84 && stockLayout.donutWidth === stockLayout.donutHeight,
      `Stock donuts must be circular and appropriately sized at ${width}px: ${JSON.stringify(stockLayout)}`);
    assert.ok(stockLayout.entityBorder === '0px' && stockLayout.entityBackground === 'rgba(0, 0, 0, 0)' && stockLayout.entityBackgroundImage === 'none' && stockLayout.entityShadow === 'none' && stockLayout.comparisonBackground === 'rgba(0, 0, 0, 0)',
      `CV/PT comparison and both entities must have no card background, border, or shadow at ${width}px: ${JSON.stringify(stockLayout)}`);
    assert.ok(stockLayout.documentWidth <= stockLayout.viewportWidth,
      `Stock comparison must not create horizontal overflow at ${width}px: ${JSON.stringify(stockLayout)}`);
    await page.evaluate(() => window.scrollTo({ top: 700, behavior: 'instant' }));
    await page.waitForFunction(() => window.scrollY >= 100);
    const headerState = await page.locator('.app-top-header').evaluate((element) => ({
      top: element.getBoundingClientRect().top,
      position: getComputedStyle(element).position,
      height: element.getBoundingClientRect().height,
      contentTop: document.querySelector('main[data-ui-page="dashboard"]')?.getBoundingClientRect().top ?? 0,
    }));
    assert.ok(Math.abs(headerState.top) <= 1 && headerState.position === 'fixed',
      `App header must stay fixed at the viewport top at ${width}px after document scroll: ${JSON.stringify(headerState)}`);

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  }
  await page.setViewportSize(originalViewport);
  await page.getByRole('button', { name: 'Buka Rubee Voice AI' }).click();
  await page.locator('main[data-ui-page="ai"]').waitFor({ state: 'visible', timeout: 10000 });
  const rubeeMic = page.locator('button[aria-label="Mulai bicara ke Rubee"]');
  try {
    await rubeeMic.waitFor({ state: 'visible', timeout: 20000 });
  } catch (waitError) {
    const visibleButtons = await page.locator('button').evaluateAll((nodes) => nodes.map((node) => ({ text: node.innerText, label: node.getAttribute('aria-label'), hidden: node.getAttribute('aria-hidden') })));
    const bodyText = (await page.locator('body').innerText()).slice(0, 2500);
    const aiMarkup = await page.locator('main[data-ui-page="ai"]').innerHTML().catch(() => 'no-ai-main');
    throw new Error(`Rubee controls were not mounted after Suspense wait. Browser errors: ${pageErrors.join(' | ')}. Console errors: ${consoleErrors.join(' | ')}. Failed requests: ${failedRequests.join(' | ')}. Bad responses: ${badResponses.join(' | ')}. AI markup: ${aiMarkup.slice(0, 1200)}. Body: ${bodyText}. Buttons: ${JSON.stringify(visibleButtons.slice(0, 30))}`);
  }
  await page.locator('button[aria-label="Stop atau mute suara"]').waitFor({ state: 'visible', timeout: 10000 });
  const autoReadControl = page.getByRole('button', { name: /Auto-baca ON/ });
  await autoReadControl.click();
  await page.getByRole('button', { name: /Auto-baca OFF/ }).waitFor({ state: 'visible', timeout: 5000 });
  await page.getByRole('button', { name: 'Stop atau mute suara' }).click();
  await page.getByRole('button', { name: /Auto-baca OFF/ }).waitFor({ state: 'visible', timeout: 5000 });
  // AI intentionally has no floating MENU launcher; use the page's safe Home shortcut.
  await page.getByRole('button', { name: 'Ke beranda' }).click();
  await page.locator('main[data-ui-page="dashboard"]').waitFor({ state: 'visible', timeout: 10000 });
  await openCurvedPage('Notifikasi', 'Notifikasi');
  await openCurvedPage('Beranda', 'Status per Divisi');
  await page.getByText('Status per Divisi', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });

  // Verify the dashboard shortcuts and the PO cards navigate to their intended existing pages.
  const quickActions = page.locator('main[data-ui-page="dashboard"] .dashboard-quick-card');
  assert.deepEqual(await quickActions.allTextContents().then((items) => items.map((item) => item.trim().replace(/\s+/g, ' '))), ['Cek Stok', 'Input', 'Sinkronisasi']);
  await clickVisible(quickActions.filter({ hasText: 'Cek Stok' }));
  await page.locator('main[data-ui-page="stok"] .page-title-icon').waitFor({ state: 'visible', timeout: 10000 });
  await openCurvedPage('Beranda', 'Status per Divisi');
  await clickVisible(page.locator('main[data-ui-page="dashboard"] .dashboard-quick-card').filter({ hasText: 'Input' }));
  await page.locator('main[data-ui-page="input"] .page-title-icon').waitFor({ state: 'visible', timeout: 10000 });
  await openCurvedPage('Beranda', 'Status per Divisi');
  await clickVisible(page.locator('main[data-ui-page="dashboard"] .dashboard-quick-card').filter({ hasText: 'Sinkronisasi' }));
  await page.locator('main[data-ui-page="sync"] .page-title-icon').waitFor({ state: 'visible', timeout: 10000 });
  await openCurvedPage('Beranda', 'Status per Divisi');
  const dashboardPOSection = page.locator('main[data-ui-page="dashboard"] details').filter({ hasText: 'Status PO' }).first();
  if (!(await dashboardPOSection.evaluate((element) => element.open))) await dashboardPOSection.locator('summary').click();
  await dashboardPOSection.locator('.po-shortcuts-grid').waitFor({ state: 'visible', timeout: 10000 });
  const poShortcuts = page.locator('main[data-ui-page="dashboard"] .po-shortcuts-grid button');
  assert.equal(await poShortcuts.count(), 2, 'Beranda must show exactly two PO shortcut cards.');
  const activePOShortcut = poShortcuts.filter({ hasText: 'PO Aktif' });
  assert.match(await activePOShortcut.innerText(), /\d+\s*PO Aktif/, 'PO Aktif card must expose the live active-PO count.');
  await clickVisible(activePOShortcut);
  await page.locator('main[data-ui-page="po"] .page-title-icon').waitFor({ state: 'visible', timeout: 10000 });
  await openCurvedPage('Beranda', 'Status per Divisi');
  const secondDashboardPO = page.locator('main[data-ui-page="dashboard"] details').filter({ hasText: 'Status PO' }).first();
  if (!(await secondDashboardPO.evaluate((element) => element.open))) await secondDashboardPO.locator('summary').click();
  await secondDashboardPO.locator('.po-shortcuts-grid').waitFor({ state: 'visible', timeout: 10000 });
  await clickVisible(page.locator('main[data-ui-page="dashboard"] .po-shortcuts-grid button').filter({ hasText: 'Minggu ini' }));
  await page.locator('main[data-ui-page="po"] .page-title-icon').waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('Status PO Minggu Ini', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });

  // Android/browser Back: non-root page -> Beranda, open menu -> close menu,
  // and root -> explicit exit confirmation that can be safely canceled.
  await openCurvedPage('Stok', 'Stok barang');
  await page.evaluate(() => history.back());
  await page.locator('main[data-ui-page="dashboard"]').waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('.curved-menu__launcher').click();
  await page.locator('.curved-menu__panel').waitFor({ state: 'visible', timeout: 5000 });
  await page.evaluate(() => history.back());
  await page.locator('.curved-menu__panel').waitFor({ state: 'hidden', timeout: 10000 });
  await page.evaluate(() => history.back());
  const exitDialog = page.getByRole('alertdialog');
  await exitDialog.waitFor({ state: 'visible', timeout: 5000 });
  await exitDialog.getByRole('button', { name: 'Tetap di aplikasi' }).click();
  assert.equal(await page.locator('main[data-ui-page="dashboard"]').count(), 1, 'Canceling exit must keep the operator on Beranda.');

  const tabs = [
    ['Beranda', 'Status per Divisi'],
    ['Stok', 'Stok barang'],
    ['Input', 'Draft transaksi dipulihkan'],
    ['PO', 'Purchase order'],
    ['Agent', 'Agent Rubee Intelligence'],
    ['Riwayat', 'Riwayat Transaksi'],
    ['Sinkronisasi', 'Sinkronisasi'],
    ['Notifikasi', 'Notifikasi'],
    ['Pengaturan', 'Pengaturan'],
  ];
  // PO recommendation visual contract: run before unrelated Input-page assertions.
  const poScreenshotRoot = '/tmp/v0-workspace/browser/screenshots/visual-phase3';
  await mkdir(poScreenshotRoot, { recursive: true });
  const originalTheme = await page.evaluate(() => localStorage.getItem('gudangai_theme'));
  for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
    await page.evaluate((value) => localStorage.setItem('gudangai_theme', value), theme);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.curved-menu__launcher').waitFor({ state: 'visible', timeout: 15000 });
    await openCurvedPage('PO', 'Purchase order');
    await page.getByText('Purchase order', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
      await page.setViewportSize(viewport);
      for (const [tabLabel, panelClass, slugSuffix] of [
        ['PO CS', 'po-recommendation-cs', 'cs'],
        ['PO Produksi', 'po-recommendation-produksi', 'produksi'],
      ]) {
        await page.locator('main[data-ui-page="po"] .po-generator-tab').filter({ hasText: tabLabel }).click();
        const panel = page.locator(`main[data-ui-page="po"] .${panelClass}`);
        await panel.waitFor({ state: 'visible', timeout: 5000 });
        const visual = await panel.evaluate((el) => {
          const icon = el.querySelector('.po-recommendation-icon');
          const style = getComputedStyle(el);
          const iconStyle = getComputedStyle(icon);
          return {
            background: style.backgroundColor,
            foreground: style.color,
            iconBackground: iconStyle.backgroundColor,
            iconShadow: iconStyle.boxShadow,
            iconFilter: iconStyle.filter,
            nestedSurfaces: el.querySelectorAll('.card,.surface,.section-card,.stock-card').length,
          };
        });
        const ratio = contrastRatio(computedRgbToHex(visual.foreground), computedRgbToHex(visual.background));
        assert.ok(ratio >= 4.5, `PO ${tabLabel} contrast below WCAG AA in ${theme}: ${ratio.toFixed(2)}:1; ${JSON.stringify(visual)}`);
        assert.equal(visual.iconBackground, 'rgba(0, 0, 0, 0)', `PO ${tabLabel} icon tile background must be transparent in ${theme}.`);
        assert.equal(visual.iconShadow, 'none', `PO ${tabLabel} icon must not have a shadow in ${theme}.`);
        assert.equal(visual.iconFilter, 'none', `PO ${tabLabel} icon must not have a filter in ${theme}.`);
        assert.equal(visual.nestedSurfaces, 0, `PO ${tabLabel} recommendation must not contain nested card surfaces in ${theme}.`);
        await page.screenshot({
          path: `${poScreenshotRoot}/${theme}-po-${slugSuffix}-${viewport.width}.png`,
          fullPage: true,
          animations: 'disabled',
        });
        console.log(`[PO VISUAL PASS] ${theme} / ${tabLabel} / ${viewport.width}px / contrast ${ratio.toFixed(2)}:1`);
      }
    }
  }
  await page.evaluate((value) => {
    if (value) localStorage.setItem('gudangai_theme', value);
    else localStorage.removeItem('gudangai_theme');
  }, originalTheme);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.curved-menu__launcher').waitFor({ state: 'visible', timeout: 15000 });

  const openMorePage = openCurvedPage;

  const viewports = [
    { width: 320, height: 720 },
    { width: 360, height: 800 },
    { width: 390, height: 844 },
    { width: 412, height: 915 },
    { width: 430, height: 932 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
  ];
  const assertNoHorizontalOverflow = async (label, viewport) => {
    const dimensions = await page.evaluate(() => {
      const rect = (selector) => {
        const element = document.querySelector(selector);
        if (!element) return null;
        const box = element.getBoundingClientRect();
        return { left: box.left, right: box.right, width: box.width };
      };
      return {
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        header: rect('.app-header-card'),
        launcher: rect('.curved-menu__launcher'),
        menuPanel: rect('.curved-menu__panel'),
      };
    });
    assert.ok(
      dimensions.document <= dimensions.viewport + 2 && dimensions.body <= dimensions.viewport + 2,
      `Horizontal overflow on ${label} at ${viewport.width}px: ${JSON.stringify(dimensions)}`
    );
    assert.ok(
      dimensions.header && dimensions.header.left >= -1 && dimensions.header.right <= dimensions.viewport + 1,
      `Header exceeds viewport on ${label} at ${viewport.width}px: ${JSON.stringify(dimensions)}`
    );
    assert.ok(
      dimensions.launcher && dimensions.launcher.left >= 0 && dimensions.launcher.right <= dimensions.viewport + 1,
      `Curved menu launcher exceeds viewport on ${label} at ${viewport.width}px: ${JSON.stringify(dimensions)}`
    );
    if (dimensions.menuPanel) {
      assert.ok(dimensions.menuPanel.left >= 0 && dimensions.menuPanel.right <= dimensions.viewport + 1,
        `Curved menu panel exceeds viewport on ${label} at ${viewport.width}px: ${JSON.stringify(dimensions)}`);
    }
  };

  // Every primary page is opened at every target viewport.
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.locator('.curved-menu__launcher').click();
    const navAudit = await page.locator('.curved-menu__panel').evaluate((panel) => ({
      width: panel.getBoundingClientRect().width,
      labels: [...panel.querySelectorAll('.curved-menu__item')].map((node) => ({
        text: node.querySelector('.curved-menu__label')?.textContent.trim(),
        visible: node.getBoundingClientRect().height > 0 && getComputedStyle(node).visibility !== 'hidden',
        width: node.getBoundingClientRect().width,
        height: node.getBoundingClientRect().height,
      })),
    }));
    assert.deepEqual(navAudit.labels.map((node) => node.text), ['Beranda', 'Stok', 'Input', 'PO', 'Agent Rubee AI', 'Riwayat', 'Sinkronisasi', 'Notifikasi', 'Pengaturan']);
    assert.ok(navAudit.width <= viewport.width && navAudit.labels.every((node) => node.visible && node.width >= 44 && node.height >= 44),
      `Curved navigation items are clipped or too small: ${JSON.stringify(navAudit)}`);
    await openCurvedPage('Beranda', 'Status per Divisi');

    for (const [label, marker] of tabs) {
      await openCurvedPage(label === 'Agent' ? 'Agent Rubee AI' : label, marker);
      const visibleMarker = page.getByText(marker, { exact: false }).last();
      try {
        await visibleMarker.waitFor({ state: 'visible', timeout: 10000 });
      } catch (error) {
        const bodyText = (await page.locator('body').innerText().catch(() => '')).slice(0, 1600);
        throw new Error(`Page marker not visible: ${label} at ${viewport.width}px; expected "${marker}". Body: ${bodyText}. Cause: ${error.message}`);
      }
      const boundaryErrors = await page.getByText('Halaman gagal dimuat', { exact: false }).count();
      assert.equal(boundaryErrors, 0, `Error boundary shown on ${label}`);
      if (label !== 'Beranda') {
        assert.ok(await page.locator('main[data-ui-page] .page-title-icon').count() > 0, `Page title icon missing on ${label} at ${viewport.width}px`);
      }
      if (label === 'Stok') {
        await page.locator('.sk-item-card').first().waitFor({ state: 'visible', timeout: 10000 });
        const stockCards = await page.evaluate(() => {
          const list = document.querySelector('.sk-item-list');
          const card = document.querySelector('.sk-item-card');
          if (!list || !card) return null;
          const outer = getComputedStyle(list);
          const tile = getComputedStyle(card);
          return {
            outerBackground: outer.backgroundColor, outerBorder: outer.borderTopWidth,
            outerShadow: outer.boxShadow, outerPadding: outer.padding,
            gap: parseFloat(outer.rowGap || outer.gap),
            cardBorder: tile.borderTopWidth, cardRadius: tile.borderTopLeftRadius,
            cardWidth: card.getBoundingClientRect().width, listWidth: list.getBoundingClientRect().width,
          };
        });
        assert.ok(stockCards, 'Stock cards must render independently.');
        assert.equal(stockCards.outerBackground, 'rgba(0, 0, 0, 0)', `Stock list must not be a long enclosing surface: ${JSON.stringify(stockCards)}`);
        assert.equal(stockCards.outerBorder, '0px', `Stock list wrapper must have no border: ${JSON.stringify(stockCards)}`);
        assert.equal(stockCards.outerShadow, 'none', `Stock list wrapper must have no shadow: ${JSON.stringify(stockCards)}`);
        assert.equal(stockCards.outerPadding, '0px', `Stock list wrapper must not inset item cards: ${JSON.stringify(stockCards)}`);
        assert.ok(stockCards.gap >= 8, `Stock cards need visible separation: ${JSON.stringify(stockCards)}`);
        assert.ok(parseFloat(stockCards.cardBorder) > 0 && parseFloat(stockCards.cardRadius) >= 12, `Each SKU must be a rounded independent card: ${JSON.stringify(stockCards)}`);
        assert.ok(Math.abs(stockCards.cardWidth - stockCards.listWidth) <= 1, `Stock cards should align with the list width: ${JSON.stringify(stockCards)}`);
      }
      if (label === 'Input') {
        const inputAudit = await page.evaluate(() => {
          const controls = [...document.querySelectorAll('.input-date-field,.input-entity-btn,.input-notification-btn')];
          const cards = [...document.querySelectorAll('.input-tx-btn')];
          return {
            controlHeights: controls.map((node) => node.getBoundingClientRect().height),
            controlContainerBorder: getComputedStyle(document.querySelector('.input-control-card')).borderTopWidth,
            controlBounds: controls.map((node) => {
              const rect = node.getBoundingClientRect();
              return { left: rect.left, right: rect.right, width: rect.width };
            }),
            cardBounds: cards.map((node) => {
              const rect = node.getBoundingClientRect();
              return { width: rect.width, height: rect.height };
            }),
          };
        });
        assert.equal(inputAudit.controlHeights.length, 3, 'Input must only show date and entity controls; notification entry is centralized in the header.');
        assert.ok(inputAudit.controlHeights.every((height) => height >= 44), `Input control touch target below 44px: ${JSON.stringify(inputAudit)}`);
        assert.equal(inputAudit.controlContainerBorder, '0px', `Input controls still share an outer card: ${JSON.stringify(inputAudit)}`);
        assert.ok(inputAudit.controlBounds.slice(1).every((box, index) => box.left - inputAudit.controlBounds[index].right >= 6), `Input date, CV, PT and notification controls are not separated: ${JSON.stringify(inputAudit)}`);
        assert.equal(inputAudit.cardBounds.length, 3, 'Input must show Masuk, Keluar, and Rusak cards.');
        assert.ok(inputAudit.cardBounds.every((box) => box.height >= 96), `Input transaction cards are too short: ${JSON.stringify(inputAudit)}`);
        assert.ok(inputAudit.cardBounds.every((box) => Math.abs(box.width - inputAudit.cardBounds[0].width) < 1 && Math.abs(box.height - inputAudit.cardBounds[0].height) < 1), `Input transaction cards are not equal-sized: ${JSON.stringify(inputAudit)}`);
      }
      await assertNoHorizontalOverflow(label, viewport);
    }

    // All destinations are reached through the curved nine-item menu.
    await page.setViewportSize({ width: 412, height: 915 });
    await openMorePage('Riwayat', 'Transaksi');
    await assertNoHorizontalOverflow('Riwayat', { width: 412, height: 915 });
    const historySummary = page.locator('.rw-day-summary').first();
    await historySummary.scrollIntoViewIfNeeded();
    await historySummary.waitFor({ state: 'visible', timeout: 10000 });
    const collapsedNoteCount = await page.getByText('Keterangan: CI note must not appear on the collapsed day card', { exact: true }).count();
    assert.equal(collapsedNoteCount, 0, 'Transaction details must stay collapsed until the operator opens a date.');
    const historyCard = await historySummary.evaluate((node) => ({
      border: getComputedStyle(node).borderTopWidth,
      radius: getComputedStyle(node).borderTopLeftRadius,
      background: getComputedStyle(node).backgroundColor,
      width: node.getBoundingClientRect().width,
      parentWidth: node.parentElement.getBoundingClientRect().width,
    }));
    assert.ok(parseFloat(historyCard.border) > 0 && parseFloat(historyCard.radius) >= 12, `Each date summary must be its own card: ${JSON.stringify(historyCard)}`);