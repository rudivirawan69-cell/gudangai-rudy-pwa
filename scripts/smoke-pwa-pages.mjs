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
  env: { ...process.env, CI: '1', CLOUDFLARE_WORKERS: 'true' },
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

  // Direct shared URLs that do not belong to the SPA must render the branded 404 and return home.
  const notFoundPage = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await notFoundPage.goto(`${HOST}/__gudangai_404_probe__`, { waitUntil: 'domcontentloaded' });
  await notFoundPage.getByRole('heading', { name: 'Halaman tidak ditemukan' }).waitFor({ state: 'visible', timeout: 10000 });
  await notFoundPage.getByRole('link', { name: 'Kembali ke Beranda' }).click();
  await notFoundPage.locator('.login-page').waitFor({ state: 'visible', timeout: 10000 });
  await notFoundPage.close();

  // iOS Safari has no beforeinstallprompt event; the install control must show its Share guide.
  const iosInstallPage = await browser.newPage({
    viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    serviceWorkers: 'block',
  });
  await iosInstallPage.goto(HOST, { waitUntil: 'domcontentloaded' });
  await iosInstallPage.locator('.login-page').waitFor({ state: 'visible', timeout: 10000 });
  await iosInstallPage.getByRole('button', { name: 'Cara memasang GudangAI' }).click();
  await iosInstallPage.getByRole('dialog', { name: 'Tambahkan GudangAI ke Home Screen' }).waitFor({ state: 'visible', timeout: 5000 });
  await iosInstallPage.getByText('Add to Home Screen', { exact: true }).waitFor({ state: 'visible' });
  await iosInstallPage.close();

  // Chromium's deferred install prompt must be captured, prevented and consumed by the visible button.
  const installPromptPage = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await installPromptPage.goto(HOST, { waitUntil: 'domcontentloaded' });
  await installPromptPage.locator('.login-page').waitFor({ state: 'visible', timeout: 10000 });
  const promptPrevented = await installPromptPage.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = () => Promise.resolve();
    event.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  assert.equal(promptPrevented, true, 'InstallButton must prevent the browser default before showing its own action.');
  await installPromptPage.getByRole('button', { name: 'Pasang aplikasi GudangAI' }).click();
  await installPromptPage.getByRole('button', { name: 'Pasang aplikasi GudangAI' }).waitFor({ state: 'detached', timeout: 5000 });
  await installPromptPage.close();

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
    if (!localStorage.getItem('gudangai_queue_smoke_seeded')) {
      localStorage.setItem('gudangai_queue_smoke_seeded', '1');
      localStorage.setItem('gudangai_queue', JSON.stringify([{
      id: 'CI-QUEUE-SYNC-001',
      transactionId: 'CI-QUEUE-SYNC-001',
      status: 'PENDING_VERIFY',
      type: 'barangMasuk',
      entity: 'CV',
      tanggal: '01/11/2026',
      items: [{
        clientItemId: 'CI-QUEUE-SYNC-VERIFY-001',
        kode: 'CV-0001',
        nama: 'Ayam Fillet Dada',
        qty: 2,
        satuan: 'Pack',
        queueStatus: 'PENDING_VERIFY',
      }],
    }]));
      localStorage.setItem('gudangai_queue_rev', '1');
    }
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

  await page.route('**/api/mutation-history**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, items: [], summary: { total: 0 } }),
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
    } else if (action === 'getTransactionStatus') {
      const payload = request.method() === 'POST' ? JSON.parse(request.postData() || '{}') : Object.fromEntries(url.searchParams.entries());
      const transactionId = String(payload.transactionId || '');
      data = transactionId === 'TX-CI-QUEUE-SYNC-VERIFY-001'
        ? { success: true, status: 'APPLIED', transactionId, nonce: 'NC-CI-QUEUE-SYNC-VERIFY-001', readBack: { matched: true, transactionId, sheet: 'Barang masuk' } }
        : { success: false, status: 'UNKNOWN', transactionId, nonce: payload.nonce || '', readBack: { matched: false } };
    } else if (action === 'getTransactionHistory') {
      data = { success: true, items: [] };
    } else {
      data = { success: true, items: [] };
    }
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'cache-control': 'no-store' }, body: JSON.stringify(data) });
  });

  await page.goto(HOST, { waitUntil: 'domcontentloaded' });
  const waitForMenuMode = async () => {
    const menu = page.locator('.curved-menu');
    await menu.waitFor({ state: 'attached', timeout: 15000 });
    const desktop = await page.evaluate(() => window.innerWidth >= 1100);
    await page.locator(`.curved-menu[data-desktop="${desktop}"]`).waitFor({ state: 'attached', timeout: 10000 });
    return desktop;
  };
  const waitForNavigationReady = async () => {
    // The wrapper has only fixed-position children, so its own box can be 0x0.
    // Wait for attachment, then assert the actual interactive desktop/mobile control.
    const desktop = await waitForMenuMode();
    if (desktop) {
      await page.locator('.curved-menu[data-desktop="true"] .curved-menu__panel').waitFor({ state: 'visible', timeout: 10000 });
    } else {
      await page.locator('.curved-menu__launcher').waitFor({ state: 'visible', timeout: 10000 });
    }
  };
  const openCurvedPage = async (label, marker = null) => {
    const panel = page.locator('.curved-menu__panel');
    if (!(await panel.isVisible().catch(() => false))) {
      const homeShortcut = page.getByRole('button', { name: 'Ke beranda' });
      if (await homeShortcut.isVisible().catch(() => false)) {
        await homeShortcut.click();
        await page.locator('main[data-ui-page="dashboard"]').waitFor({ state: 'visible', timeout: 10000 });
      }
    }
    const desktop = await waitForMenuMode();
    if (!(await panel.isVisible().catch(() => false))) {
      if (desktop) {
        await panel.waitFor({ state: 'visible', timeout: 10000 });
      } else {
        const launcher = page.locator('.curved-menu__launcher');
        await launcher.waitFor({ state: 'visible', timeout: 10000 });
        await launcher.click();
      }
    }
    const menuButton = panel.locator('.curved-menu__item').filter({ hasText: label }).filter({ has: page.locator('.curved-menu__label').filter({ hasText: label }) }).first();
    await menuButton.waitFor({ state: 'visible', timeout: 10000 });
    const visibleMenuLabel = (await menuButton.locator('.curved-menu__label').innerText()).trim();
    assert.equal(visibleMenuLabel, label, `Navigation item must match the requested exact label: ${label}`);
    await menuButton.click();
    if (marker) {
      // Agent has repeated labels in hidden navigation/history surfaces; scope the
      // assertion to the active Agent page and report route/layout state on failure.
      const isAgent = label === 'Agent' || label === 'Agent Rubee AI';
      const markerLocator = isAgent
        ? page.locator('main[data-ui-page="ai"] [data-testid="rubee-hero"]')
        : page.getByText(marker, { exact: false }).first();
      try {
        if (isAgent) await page.locator('main[data-ui-page="ai"]').waitFor({ state: 'visible', timeout: 10000 });
        await markerLocator.waitFor({ state: 'visible', timeout: 10000 });
      } catch (error) {
        const diagnostic = await page.evaluate(() => {
          const main = document.querySelector('main[data-ui-page]');
          const section = document.querySelector('section[aria-label="Agent Rubee Intelligence"]');
          const chain = [];
          for (let node = section; node && chain.length < 5; node = node.parentElement) {
            const style = getComputedStyle(node);
            const rect = node.getBoundingClientRect();
            chain.push({ tag: node.tagName, className: String(node.className || '').slice(0, 120), display: style.display, visibility: style.visibility, height: Math.round(rect.height), width: Math.round(rect.width) });
          }
          return { activePage: main?.dataset.uiPage || null, agentSectionFound: !!section, chain, menuOpen: document.querySelector('.curved-menu')?.getAttribute('data-open') || null };
        }).catch(() => null);
        throw new Error(`Page marker not visible: ${label}; state=${JSON.stringify(diagnostic)}; cause=${error.message}`);
      }
    }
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
  await waitForNavigationReady();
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
    assert.ok(stockLayout.donutWidth >= 84 && Math.abs(stockLayout.donutWidth - stockLayout.donutHeight) <= 0.1,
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
  // Agent shares the same bottom navigation launcher as every operational page.
  await page.getByRole('button', { name: 'Buka navigasi' }).click();
  await page.getByRole('navigation', { name: 'Navigasi utama' }).waitFor({ state: 'visible', timeout: 5000 });
  await page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('button', { name: 'Beranda' }).click();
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
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.curved-menu__launcher').waitFor({ state: 'visible', timeout: 10000 });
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
    ['Mutasi', 'Riwayat Mutasi'],
    ['HOLD', 'Antrean HOLD Independen'],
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
    // CurvedMenu mirrors matchMedia into React state in an effect. On desktop,
    // wait for both the desktop state and the actual CSS-hidden launcher before measuring.
    await page.waitForFunction((desktop) => {
      const menu = document.querySelector('.curved-menu');
      if (!menu) return true;
      if (menu.getAttribute('data-desktop') !== String(desktop)) return false;
      if (!desktop) return true;
      const launcher = menu.querySelector('.curved-menu__launcher');
      return !launcher || getComputedStyle(launcher).display === 'none';
    }, viewport.width >= 1100, { timeout: 8000 });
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
    if (viewport.width >= 1100) {
      assert.ok(!dimensions.launcher || dimensions.launcher.width === 0, `Desktop layout must hide the mobile launcher: ${JSON.stringify(dimensions)}`);
      assert.ok(dimensions.menuPanel && dimensions.menuPanel.width <= 252, 'Desktop layout must expose the right-side navigation rail on every page.');
    } else {
      assert.ok(
        dimensions.launcher && dimensions.launcher.left >= 0 && dimensions.launcher.right <= dimensions.viewport + 1,
        `Curved menu launcher exceeds viewport on ${label} at ${viewport.width}px: ${JSON.stringify(dimensions)}`
      );
    }
    if (dimensions.menuPanel) {
      assert.ok(dimensions.menuPanel.left >= 0 && dimensions.menuPanel.right <= dimensions.viewport + 1,
        `Curved menu panel exceeds viewport on ${label} at ${viewport.width}px: ${JSON.stringify(dimensions)}`);
    }
  };

  // Every primary page is opened at every target viewport.
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    const desktop = await waitForMenuMode();
    if (desktop) {
      await page.locator('.curved-menu[data-desktop="true"] .curved-menu__panel').waitFor({ state: 'visible', timeout: 10000 });
      assert.equal(await page.locator('.curved-menu__launcher').isVisible(), false, 'Desktop navigation must use the fixed right sidebar instead of the mobile launcher.');
    } else {
      await page.locator('.curved-menu__launcher').click();
    }
    const navAudit = await page.locator('.curved-menu__panel').evaluate((panel) => ({
      width: panel.getBoundingClientRect().width,
      labels: [...panel.querySelectorAll('.curved-menu__item')].map((node) => ({
        text: node.querySelector('.curved-menu__label')?.textContent.trim(),
        visible: node.getBoundingClientRect().height > 0 && getComputedStyle(node).visibility !== 'hidden',
        width: node.getBoundingClientRect().width,
        height: node.getBoundingClientRect().height,
      })),
    }));
    assert.deepEqual(navAudit.labels.map((node) => node.text), ['Beranda', 'Stok', 'Input', 'PO', 'Agent Rubee AI', 'Riwayat', 'Mutasi', 'HOLD', 'Sinkronisasi', 'Notifikasi', 'Pengaturan']);
    assert.ok(navAudit.width <= viewport.width && navAudit.labels.every((node) => node.visible && node.width >= 44 && node.height >= 44),
      `Curved navigation items are clipped or too small: ${JSON.stringify(navAudit)}`);
    await openCurvedPage('Beranda', 'Status per Divisi');

    for (const [label, marker] of tabs) {
      await openCurvedPage(label === 'Agent' ? 'Agent Rubee AI' : label, marker);
      const visibleMarker = label === 'Agent'
        ? page.locator('main[data-ui-page="ai"] [data-testid="rubee-hero"]')
        : page.getByText(marker, { exact: false }).last();
      try {
        await visibleMarker.waitFor({ state: 'visible', timeout: 10000 });
      } catch (error) {
        const bodyText = (await page.locator('body').innerText().catch(() => '')).slice(0, 1600);
        throw new Error(`Page marker not visible: ${label} at ${viewport.width}px; expected "${marker}". Body: ${bodyText}. Cause: ${error.message}`);
      }
      const boundaryErrors = await page.getByText('Halaman gagal dimuat', { exact: false }).count();
      assert.equal(boundaryErrors, 0, `Error boundary shown on ${label}`);
      if (label === 'HOLD') {
        const holdTitle = page.locator('main[data-ui-page] #hold-queue-title');
        assert.equal(await holdTitle.count(), 1, `HOLD page title missing at ${viewport.width}px`);
        assert.ok(await holdTitle.isVisible(), `HOLD page title is not visible at ${viewport.width}px`);
      } else if (label !== 'Beranda') {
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
              return { width: Math.round(rect.width * 100) / 100, height: Math.round(rect.height * 100) / 100 };
            }),
          };
        });
        assert.equal(inputAudit.controlHeights.length, 3, 'Input must only show date and entity controls; notification entry is centralized in the header.');
        assert.ok(inputAudit.controlHeights.every((height) => height >= 44), `Input control touch target below 44px: ${JSON.stringify(inputAudit)}`);
        assert.equal(inputAudit.controlContainerBorder, '0px', `Input controls still share an outer card: ${JSON.stringify(inputAudit)}`);
        assert.ok(inputAudit.controlBounds.slice(1).every((box, index) => box.left - inputAudit.controlBounds[index].right >= 6), `Input date, CV, PT and notification controls are not separated: ${JSON.stringify(inputAudit)}`);
        assert.equal(inputAudit.cardBounds.length, 3, 'Input must show Masuk, Keluar, and Rusak cards.');
        assert.ok(inputAudit.cardBounds.every((box) => box.height >= 95.5), `Input transaction cards are too short: ${JSON.stringify(inputAudit)}`);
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
    assert.ok(Math.abs(historyCard.width - historyCard.parentWidth) <= 1, `Date summary cards should align with the history page: ${JSON.stringify(historyCard)}`);
    await historySummary.click();
    await page.locator('.rw-day-details').first().waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await page.getByText('Keterangan: CI note must not appear on the collapsed day card', { exact: true }).count(), 1, 'Transaction notes should appear once in the expanded detail, not on the collapsed card.');
    await openMorePage('Pengaturan', 'Mode Tampilan');
    // This section explicitly resets the browser to 412px; do not reuse the
    // outer-loop viewport (which may still be 1280/1440px from the prior pass).
    await assertNoHorizontalOverflow('Pengaturan', { width: 412, height: 915 });
    const settingsCards = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('.settings-page .settings-menu-list .settings-menu-row')];
      const boxes = rows.map((node) => node.getBoundingClientRect());
      return {
        count: rows.length,
        borders: rows.map((node) => getComputedStyle(node).borderTopWidth),
        radii: rows.map((node) => getComputedStyle(node).borderTopLeftRadius),
        gaps: boxes.slice(1).map((box, index) => box.top - boxes[index].bottom),
      };
    });
    assert.ok(settingsCards.count >= 4, `Settings menu should show at least four independent option cards: ${JSON.stringify(settingsCards)}`);
    assert.ok(settingsCards.borders.every((value) => value !== '0px'), `Settings options are still grouped in one card: ${JSON.stringify(settingsCards)}`);
    assert.ok(settingsCards.gaps.every((value) => value >= 7), `Settings card spacing is inconsistent: ${JSON.stringify(settingsCards)}`);
    await openMorePage('Sinkronisasi', 'Sinkronisasi');
    await assertNoHorizontalOverflow('Sinkronisasi', { width: 412, height: 915 });
  }


  // Verify the restored Data Stock page keeps CV/PT selection and division expansion.
  await page.setViewportSize({ width: 390, height: 844 });
  await openCurvedPage('Stok', 'Stok barang');
  await page.getByText('Stok barang', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  await page.getByRole('tab', { name: 'CV', exact: true }).waitFor({ state: 'visible' });
  await page.getByRole('tab', { name: 'PT', exact: true }).click();
  await page.getByRole('button').filter({ hasText: 'PRODUKSI' }).first().click();
  await page.getByText('Bebek', { exact: true }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByRole('tab', { name: 'CV', exact: true }).click();
  await page.getByRole('button').filter({ hasText: 'CS' }).first().click();
  await page.getByText('Ayam Fillet Dada', { exact: true }).waitFor({ state: 'visible', timeout: 10000 });

  // Verify all three supported themes on mobile; catches clipped Agent empty states.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
    await page.evaluate((value) => {
      localStorage.setItem('gudangai_theme', value);
    }, theme);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.curved-menu__launcher').waitFor({ state: 'visible', timeout: 15000 });
    for (const [label, marker] of [
      ['Beranda', 'Status per Divisi'],
      ['Stok', 'Stok barang'],
      ['Input', 'Draft transaksi dipulihkan'],
      ['PO', 'Purchase order'],
      ['Riwayat', 'Riwayat Transaksi'],
      ['Agent', 'Agent Rubee Intelligence'],
      ['Notifikasi', 'Notifikasi'],
      ['Pengaturan', 'Mode Tampilan'],
      ['Sinkronisasi', 'Sinkronisasi'],
    ]) {
      if (label === 'Agent') {
        await openCurvedPage('Agent Rubee AI', marker);
        const openHistory = page.getByRole('button', { name: 'Buka riwayat chat' });
        if (await openHistory.isVisible().catch(() => false)) await openHistory.click();
      } else await openCurvedPage(label, marker);
      const themeMarker = label === 'Agent'
        ? page.locator('main[data-ui-page="ai"] [data-testid="rubee-hero"]')
        : page.getByText(marker, { exact: false }).first();
      await themeMarker.waitFor({ state: 'visible', timeout: 10000 });
      const themeState = await page.evaluate(() => ({
        id: document.documentElement.getAttribute('data-theme'),
        surface: getComputedStyle(document.documentElement).getPropertyValue('--bg-elevated').trim(),
        text: getComputedStyle(document.documentElement).getPropertyValue('--text-main').trim(),
        accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toLowerCase(),
      }));
      assert.equal(themeState.id, theme, `Theme mismatch on ${label}: ${JSON.stringify(themeState)}`);
      assert.ok(themeState.surface && themeState.text, `Theme tokens missing on ${label} in ${theme}`);
      if (theme === 'graphite_titanium') {
        assert.equal(themeState.accent, '#d6a64c', `Black & Gold theme accent must match the approved metallic-gold token on ${label}.`);
        if (label === 'Beranda') {
          const fabBackground = await page.locator('.curved-menu__launcher').evaluate((el) => getComputedStyle(el).backgroundImage);
          const agentBorder = await page.locator('[data-ui-page="dashboard"] .home-agent-card').evaluate((el) => getComputedStyle(el).borderTopColor);
          assert.ok(!fabBackground.includes('16, 185, 129'), 'Graphite Input FAB must not retain the green legacy gradient.');
          assert.notEqual(agentBorder, 'rgb(214, 154, 72)', 'Graphite Agent shortcut border must not remain amber.');
        }
      }
      if (label === 'Agent' && theme !== 'soft_light') {
        const agentSurface = await page.locator('[data-ui-page="ai"] .max-w-4xl > div.relative').evaluate((el) => getComputedStyle(el).backgroundColor);
        assert.notEqual(agentSurface, 'rgba(248, 250, 252, 0.9)', `Agent chat surface must follow ${theme}, not remain light.`);
        assert.notEqual(agentSurface, 'rgb(255, 255, 255)', `Agent chat surface must not be white in ${theme}.`);
        const emptyState = await page.locator('[data-ui-page="ai"] [role="log"] > .m-auto').evaluate((el) => ({
          width: el.clientWidth,
          scrollWidth: el.scrollWidth,
        }));
        const viewportWidth = await page.evaluate(() => window.innerWidth);
        assert.ok(emptyState.width <= viewportWidth, `Agent empty state exceeds mobile width in ${theme}: ${JSON.stringify({ emptyState, viewportWidth })}`);
        assert.ok(emptyState.scrollWidth <= emptyState.width + 1, `Agent empty state overflows horizontally in ${theme}: ${JSON.stringify(emptyState)}`);
        const headingBox = await page.getByText('Apa yang perlu dibantu?', { exact: true }).boundingBox();
        assert.ok(headingBox && headingBox.x >= 0 && headingBox.x + headingBox.width <= viewportWidth,
          `Agent empty-state heading is clipped on mobile in ${theme}: ${JSON.stringify({ headingBox, viewportWidth, emptyState })}`);
      }
      if (label === 'Input') {
        assert.equal(await page.locator('[data-testid="input-search-results"]').count(), 0,
          'Input search results must remain hidden when the search field is empty.');
      }
    }
  }

  // Phase 3 visual evidence: capture 3 themes x 4 primary pages x 2 viewport classes.
  const screenshotRoot = 'artifacts/visual-phase3';
  await mkdir(screenshotRoot, { recursive: true });
  const visualPages = [
    ['Beranda', 'Status per Divisi', 'beranda'],
    ['Stok', 'Stok barang', 'stok'],
    ['Input', 'Draft transaksi dipulihkan', 'input'],
    ['PO', 'Purchase order', 'po'],
    ['Riwayat', 'Riwayat Transaksi', 'riwayat'],
    ['Agent', 'Agent Rubee Intelligence', 'agent'],
    ['Notifikasi', 'Notifikasi', 'notifications'],
    ['Pengaturan', 'Mode Tampilan', 'settings'],
    ['Sinkronisasi', 'Sinkronisasi', 'sync'],
  ];
  const visualViewports = [
    { width: 360, height: 800, label: '360' },
    { width: 390, height: 844, label: '390' },
    { width: 430, height: 932, label: '430' },
  ];
  await openMorePage('Pengaturan', 'Mode Tampilan');
  const themeButtons = page.locator('.theme-picker-btn');
  assert.equal(await themeButtons.count(), 3, 'Settings must expose exactly three theme controls.');
  const navigationCountBeforeToggle = mainFrameNavigations;
  for (let i = 0; i < 10; i += 1) {
    const index = i % 3;
    await page.locator('.theme-picker-btn').nth(index).click();
    const expected = ['soft_light', 'deep_ocean', 'graphite_titanium'][index];
    await page.waitForFunction((value) => document.documentElement.dataset.theme === value, expected);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), expected,
      `Theme toggle ${i + 1} did not apply ${expected}.`);
  }
  assert.equal(mainFrameNavigations, navigationCountBeforeToggle,
    'Theme switching caused a document navigation/reload.');

  for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
    await openMorePage('Pengaturan', 'Mode Tampilan');
    const themeIndex = ['soft_light', 'deep_ocean', 'graphite_titanium'].indexOf(theme);
    await page.locator('.theme-picker-btn').nth(themeIndex).click();
    await page.waitForFunction((value) => document.documentElement.dataset.theme === value, theme);
    for (const viewport of visualViewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      for (const [label, markerText, slug] of visualPages) {
        await openCurvedPage(label === 'Agent' ? 'Agent Rubee AI' : label, markerText);
        if (label === 'Agent') {
          const openHistory = page.getByRole('button', { name: 'Buka riwayat chat' });
          if (await openHistory.isVisible().catch(() => false)) await openHistory.click();
        }
        const visualMarker = label === 'Agent'
          ? page.locator('main[data-ui-page="ai"] [data-testid="rubee-hero"]')
          : page.getByText(markerText, { exact: false }).first();
        await visualMarker.waitFor({ state: 'visible', timeout: 10000 });
        if (label === 'Input') {
          const cart = page.locator('main[data-ui-page="input"] .input-cart-row').first();
          await cart.waitFor({ state: 'visible', timeout: 10000 });
          const cartVisual = await cart.evaluate((root) => {
            const resolve = (value, property = 'color') => {
              const probe = document.createElement('span');
              probe.style[property] = value;
              document.body.appendChild(probe);
              const result = getComputedStyle(probe)[property];
              probe.remove();
              return result;
            };
            const title = root.querySelector('.cart-item-name');
            const qty = root.querySelector('.cart-item-qty');
            const note = root.querySelector('.cart-item-note');
            const tokens = getComputedStyle(document.documentElement);
            return {
              surface: getComputedStyle(root).backgroundColor,
              expectedSurface: resolve(tokens.getPropertyValue('--bg-elevated').trim(), 'backgroundColor'),
              titleColor: getComputedStyle(title).color,
              expectedText: resolve(tokens.getPropertyValue('--text-main').trim()),
              qtyColor: getComputedStyle(qty).color,
              qtyBackground: getComputedStyle(qty).backgroundColor,
              expectedField: resolve(tokens.getPropertyValue('--field-bg').trim(), 'backgroundColor'),
              noteColor: getComputedStyle(note).color,
              noteBackground: getComputedStyle(note).backgroundColor,
            };
          });
          assert.equal(cartVisual.surface, cartVisual.expectedSurface, `Input cart surface must follow ${theme}: ${JSON.stringify(cartVisual)}`);
          assert.equal(cartVisual.titleColor, cartVisual.expectedText, `Input cart title must use readable theme text in ${theme}: ${JSON.stringify(cartVisual)}`);
          assert.equal(cartVisual.qtyColor, cartVisual.expectedText, `Input cart quantity must use readable theme text in ${theme}: ${JSON.stringify(cartVisual)}`);
          assert.equal(cartVisual.qtyBackground, cartVisual.expectedField, `Input cart quantity field must follow ${theme}: ${JSON.stringify(cartVisual)}`);
          assert.equal(cartVisual.noteColor, cartVisual.expectedText, `Input cart note text must follow ${theme}: ${JSON.stringify(cartVisual)}`);
          assert.equal(cartVisual.noteBackground, cartVisual.expectedField, `Input cart note field must follow ${theme}: ${JSON.stringify(cartVisual)}`);
          const cartRatio = contrastRatio(computedRgbToHex(cartVisual.qtyColor), computedRgbToHex(cartVisual.qtyBackground));
          assert.ok(cartRatio >= 4.5, `Input cart quantity contrast below WCAG AA in ${theme}: ${cartRatio.toFixed(2)}:1`);
        }
        if (label === 'Sinkronisasi') {
          const syncRoot = page.locator('main[data-ui-page="sync"]');
          const queueItem = syncRoot.locator('.sq-queue-item').first();
          await queueItem.waitFor({ state: 'visible', timeout: 10000 });
          await syncRoot.locator('.sq-verify-panel').waitFor({ state: 'visible', timeout: 10000 });
          const syncVisual = await syncRoot.evaluate((root) => {
            const resolve = (value, property = 'color') => {
              const probe = document.createElement('span');
              probe.style[property] = value;
              document.body.appendChild(probe);
              const result = getComputedStyle(probe)[property];
              probe.remove();
              return result;
            };
            const tokens = getComputedStyle(document.documentElement);
            const item = root.querySelector('.sq-queue-item');
            const verify = root.querySelector('.sq-verify-panel');
            const itemName = root.querySelector('.sq-item-name');
            const qty = root.querySelector('.sq-item-qty-value');
            const verifyCopy = root.querySelector('.sq-verify-copy');
            const verifyButton = root.querySelector('.sq-action--verify');
            return {
              itemSurface: getComputedStyle(item).backgroundColor,
              verifySurface: getComputedStyle(verify).backgroundColor,
              expectedSurface: resolve(tokens.getPropertyValue('--surface-glass-strong').trim(), 'backgroundColor'),
              itemText: getComputedStyle(itemName).color,
              qtyText: getComputedStyle(qty).color,
              expectedText: resolve(tokens.getPropertyValue('--text-main').trim()),
              verifyCopy: getComputedStyle(verifyCopy).color,
              expectedMuted: resolve(tokens.getPropertyValue('--text-muted').trim()),
              verifyButtonText: getComputedStyle(verifyButton).color,
              expectedVerifyText: resolve(tokens.getPropertyValue('--status-safe-text').trim()),
            };
          });
          assert.equal(syncVisual.itemSurface, syncVisual.expectedSurface, `Sync queue card surface must follow ${theme}: ${JSON.stringify(syncVisual)}`);
          assert.equal(syncVisual.verifySurface, syncVisual.expectedSurface, `Server verification card surface must follow ${theme}: ${JSON.stringify(syncVisual)}`);
          assert.equal(syncVisual.itemText, syncVisual.expectedText, `Sync item title must follow ${theme}: ${JSON.stringify(syncVisual)}`);
          assert.equal(syncVisual.qtyText, syncVisual.expectedText, `Sync item quantity must follow ${theme}: ${JSON.stringify(syncVisual)}`);
          assert.equal(syncVisual.verifyCopy, syncVisual.expectedMuted, `Server verification helper text must follow ${theme}: ${JSON.stringify(syncVisual)}`);
          assert.equal(syncVisual.verifyButtonText, syncVisual.expectedVerifyText, `Server verification action must follow semantic status tokens in ${theme}: ${JSON.stringify(syncVisual)}`);
          const syncRatio = contrastRatio(computedRgbToHex(syncVisual.itemText), computedRgbToHex(syncVisual.itemSurface));
          assert.ok(syncRatio >= 4.5, `Sync item text contrast below WCAG AA in ${theme}: ${syncRatio.toFixed(2)}:1`);
          await syncRoot.getByRole('button', { name: /Tinjau Keranjang/ }).click();
          const dialog = syncRoot.locator('.sq-review-dialog');
          await dialog.waitFor({ state: 'visible', timeout: 10000 });
          const reviewRow = dialog.locator('.sq-review-row').first();
          await reviewRow.waitFor({ state: 'visible', timeout: 10000 });
          const reviewVisual = await reviewRow.evaluate((row) => {
            const title = row.querySelector('.sq-review-item-name');
            const qty = row.querySelector('.sq-review-item-qty');
            return {
              background: getComputedStyle(row).backgroundColor,
              titleColor: getComputedStyle(title).color,
              qtyColor: getComputedStyle(qty).color,
              qtyText: qty.textContent.trim(),
            };
          });
          assert.equal(reviewVisual.titleColor, syncVisual.expectedText, `Cart review item name must follow ${theme}: ${JSON.stringify(reviewVisual)}`);
          assert.equal(reviewVisual.qtyColor, syncVisual.expectedText, `Cart review quantity must follow ${theme}: ${JSON.stringify(reviewVisual)}`);
          const reviewRatio = contrastRatio(computedRgbToHex(reviewVisual.qtyColor), computedRgbToHex(reviewVisual.background));
          assert.ok(reviewRatio >= 4.5, `Cart review quantity contrast below WCAG AA in ${theme}: ${reviewRatio.toFixed(2)}:1`);
          await page.screenshot({
            path: `${screenshotRoot}/${theme}-sync-cart-review-${viewport.label}.png`,
            fullPage: true,
            animations: 'disabled',
          });
          await dialog.locator('.sq-review-header button').click();
          await dialog.waitFor({ state: 'hidden', timeout: 5000 });
        }
        if (label === 'Stok') {
          await page.locator('main[data-ui-page="stok"] .sk-item-card').first().waitFor({ state: 'visible', timeout: 10000 });
          const stockFilters = await page.evaluate(() => {
            const cards = [...document.querySelectorAll('.sk-filter-block:not(.sk-entity-block)')];
            const entity = document.querySelector('.sk-entity-block');
            return {
              filterCards: cards.map((el) => ({
                border: getComputedStyle(el).borderTopWidth,
                background: getComputedStyle(el).backgroundColor,
              })),
              entityBorder: getComputedStyle(entity).borderTopWidth,
              entityBackground: getComputedStyle(entity).backgroundColor,
              entityButtons: [...document.querySelectorAll('.sk-entity-block .sk-seg button')].map((el) => getComputedStyle(el).borderTopWidth),
            };
          });
          assert.equal(stockFilters.filterCards.length, 2, `Stok must expose two standalone filter cards: ${JSON.stringify(stockFilters)}`);
          assert.ok(stockFilters.filterCards.every((card) => card.border !== '0px' && card.background !== 'rgba(0, 0, 0, 0)'), `Stok filters are not independent cards: ${JSON.stringify(stockFilters)}`);
          assert.equal(stockFilters.entityBorder, '0px', `Entity tabs must not have an outer wrapper: ${JSON.stringify(stockFilters)}`);
          assert.equal(stockFilters.entityBackground, 'rgba(0, 0, 0, 0)', `Entity tabs must not sit on a wrapper background: ${JSON.stringify(stockFilters)}`);
          assert.ok(stockFilters.entityButtons.every((value) => value !== '0px'), `Entity tabs must each be standalone: ${JSON.stringify(stockFilters)}`);
        }
        if (label === 'Riwayat') {
          const history = page.locator('main[data-ui-page="riwayat"]');
          const groups = history.locator('.rw-filter-group');
          await groups.nth(2).waitFor({ state: 'visible', timeout: 10000 });
          await groups.nth(2).locator('.rw-filter-head').click();
          await groups.nth(2).locator('.rw-chips').waitFor({ state: 'visible', timeout: 5000 });
          const historyFilters = await history.evaluate((root) => {
            const groups = [...root.querySelectorAll('.rw-filter-group')];
            const chips = root.querySelector('.rw-filter-group.is-open .rw-chips');
            const text = root.innerText;
            const rects = groups.map((el) => {
              const r = el.getBoundingClientRect();
              return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
            });
            const overlaps = rects.some((a, i) => rects.some((b, j) =>
              i < j && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
            ));
            return {
              count: groups.length,
              cards: groups.map((el) => ({
                border: getComputedStyle(el).borderTopWidth,
                background: getComputedStyle(el).backgroundColor,
              })),
              chipsFound: chips instanceof Element,
              chipsBackground: chips ? getComputedStyle(chips).backgroundColor : null,
              openFilterCount: root.querySelectorAll('.rw-filter-group.is-open').length,
              overlaps,
              hasLegacyWrapper: Boolean(root.querySelector('.rw-filters')),
              hasZeroCount: /\\b0 transaksi\\b/i.test(text),
              hasLegacyEmptyCopy: text.includes('Transaksi berhasil akan muncul di sini.'),
              csvClass: root.querySelector('.rw-btn-export')?.className || '',
            };
          });
          assert.equal(historyFilters.count, 3, `Riwayat must show exactly three filter cards: ${JSON.stringify(historyFilters)}`);
          assert.ok(historyFilters.cards.every((card) => card.border !== '0px' && card.background !== 'rgba(0, 0, 0, 0)'), `Riwayat filters are not independent cards: ${JSON.stringify(historyFilters)}`);
          assert.equal(historyFilters.chipsFound, true, `Expanded Riwayat filter must render its chips: ${JSON.stringify(historyFilters)}`);
          assert.equal(historyFilters.openFilterCount, 1, `Only one Riwayat filter may be expanded: ${JSON.stringify(historyFilters)}`);
          assert.equal(historyFilters.chipsBackground, 'rgba(0, 0, 0, 0)', `Riwayat tabs must not have a background wrapper: ${JSON.stringify(historyFilters)}`);
          assert.equal(historyFilters.overlaps, false, `Riwayat filter cards must not overlap: ${JSON.stringify(historyFilters)}`);
          assert.equal(historyFilters.hasLegacyWrapper, false);
          assert.equal(historyFilters.hasZeroCount, false);
          assert.equal(historyFilters.hasLegacyEmptyCopy, false);
          assert.ok(historyFilters.csvClass.includes('rw-btn-ghost'), `CSV must share the ghost button shape: ${JSON.stringify(historyFilters)}`);
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        if (label === 'PO') {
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
              path: `${screenshotRoot}/${theme}-po-${slugSuffix}-${viewport.label}.png`,
              fullPage: true,
              animations: 'disabled',
            });
          }
        }
        const safeTheme = await page.evaluate(() => ({
          id: document.documentElement.dataset.theme,
          bg: getComputedStyle(document.documentElement).getPropertyValue('--bg-elevated').trim(),
          fg: getComputedStyle(document.documentElement).getPropertyValue('--text-main').trim(),
        }));
        assert.equal(safeTheme.id, theme, `Wrong theme on ${label}: ${JSON.stringify(safeTheme)}`);
        assert.ok(safeTheme.bg && safeTheme.fg, `Missing color tokens on ${label} in ${theme}`);
        const ratio = contrastRatio(safeTheme.fg, safeTheme.bg);
        assert.ok(ratio >= 4.5, `Text contrast below WCAG AA on ${label} in ${theme}: ${ratio.toFixed(2)}:1`);
        await page.screenshot({
          path: `${screenshotRoot}/${theme}-${slug}-${viewport.label}.png`,
          fullPage: true,
          animations: 'disabled',
        });
      }
    }
  }

  // Stock cards: all three entities at 360/412px across all three themes.
  const stockEvidenceRoot = 'artifacts/visual-phase3/stock-cards';
  await mkdir(stockEvidenceRoot, { recursive: true });
  for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
    await page.evaluate((value) => localStorage.setItem('gudangai_theme', value), theme);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.curved-menu__launcher').waitFor({ state: 'visible', timeout: 15000 });
    await openCurvedPage('Stok', 'Stok barang');
    await page.getByText('Stok barang', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    for (const viewport of [{ width: 360, height: 800 }, { width: 412, height: 915 }]) {
      await page.setViewportSize(viewport);
      for (const entity of ['CV', 'PT', 'Bahan Baku']) {
        await page.getByRole('tab', { name: entity, exact: true }).click();
        const selectorAudit = await page.evaluate(() => {
          const wrapper = document.querySelector('.sk-entity-block');
          const buttons = [...document.querySelectorAll('.sk-entity-block .sk-seg button')];
          const boxes = buttons.map((node) => node.getBoundingClientRect());
          return {
            wrapperBorder: getComputedStyle(wrapper).borderTopWidth,
            wrapperBackground: getComputedStyle(wrapper).backgroundColor,
            buttonCount: buttons.length,
            buttonBorders: buttons.map((node) => getComputedStyle(node).borderTopWidth),
            gaps: boxes.slice(1).map((box, index) => box.left - boxes[index].right),
          };
        });
        assert.equal(selectorAudit.wrapperBorder, '0px', `Stock entity selector still has a shared outer border: ${JSON.stringify(selectorAudit)}`);
        assert.equal(selectorAudit.buttonCount, 3, 'Stock must expose three separate entity cards.');
        assert.ok(selectorAudit.buttonBorders.every((value) => value !== '0px'), `Stock entity buttons are not standalone cards: ${JSON.stringify(selectorAudit)}`);
        assert.ok(selectorAudit.gaps.every((value) => value >= 7), `Stock entity cards do not have stable spacing: ${JSON.stringify(selectorAudit)}`);
        const itemCount = await page.locator('.sk-item-card').count();
        assert.ok(itemCount > 0, `No stock item cards rendered for ${entity} in ${theme} at ${viewport.width}px.`);
        const bounds = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          document: document.documentElement.scrollWidth,
          body: document.body.scrollWidth,
        }));
        assert.ok(bounds.document <= bounds.viewport + 2 && bounds.body <= bounds.viewport + 2,
          `Stock horizontal overflow for ${entity} in ${theme} at ${viewport.width}px: ${JSON.stringify(bounds)}`);
        assert.equal(await page.locator('.sk-item-card').filter({ hasText: 'Divisi' }).count(), 0,
          'Item cards must not display a Divisi column or label.');
        assert.equal(await page.locator('.sk-item-card').filter({ hasText: 'Entitas' }).count(), 0,
          'Item cards must not display an Entitas column or label.');
        await page.screenshot({
          path: `${stockEvidenceRoot}/stok-${theme}-${entity.toLowerCase().replaceAll(' ', '-')}-${viewport.width}.png`,
          fullPage: true,
          animations: 'disabled',
        });
      }
    }
  }

  await page.evaluate(() => {
    localStorage.setItem('gudangai_queue', '[]');
    localStorage.setItem('gudangai_queue_rev', String(Number(localStorage.getItem('gudangai_queue_rev') || '1') + 1));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const warehouseBtn = page.getByRole('button', { name: /Masuk Gudang Depan/i });
  if (await warehouseBtn.isVisible().catch(() => false)) {
    await warehouseBtn.click();
  }
  // Drafts must survive page unmount/remount caused by bottom navigation.
  await openCurvedPage('Input', 'Draft transaksi dipulihkan');
  await page.getByText('Draft transaksi dipulihkan', { exact: false }).waitFor({ state: 'visible' });
  await openCurvedPage('Stok', 'Stok barang');
  await openCurvedPage('Input', 'Draft transaksi dipulihkan');
  await page.getByText('Draft transaksi dipulihkan', { exact: false }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /Kirim 1 item/i }).click();
  await page.getByText('Sinkronisasi', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  const writeDeadline = Date.now() + 15000;
  while (transactionWriteCalls !== 1 && Date.now() < writeDeadline) await page.waitForTimeout(100);
  assert.equal(transactionWriteCalls, 1, 'A verified Input handoff must dispatch the existing safe sync pipeline automatically.');
  const reviewButton = page.getByRole('button', { name: /Tinjau Keranjang & Sinkronisasi/ });
  if (await reviewButton.isVisible().catch(() => false)) {
    // The automatic dispatcher may finish and clear the queue before the operator opens review.
    await reviewButton.click();
    const syncReview = page.locator('.sq-review-dialog');
    await syncReview.waitFor({ state: 'visible', timeout: 10000 });
    await syncReview.getByRole('button', { name: /Proses antrean — preflight & verifikasi otomatis/ }).click();
  }
  await page.getByText('Tidak ada item tertunda', { exact: true }).first().waitFor({ state: 'visible', timeout: 15000 });
  assert.equal(transactionWriteCalls, 1, 'Automatic dispatch or recovery must not create a duplicate stock write.');
  assert.equal(await page.locator('.sq-item').count(), 0, 'A successfully confirmed queue item must leave the pending queue.');
  await openCurvedPage('Riwayat', 'Riwayat Transaksi');
  await page.locator('.rw-day-summary').first().waitFor({ state: 'visible', timeout: 10000 });
  const historyEntries = await page.evaluate(() => JSON.parse(localStorage.getItem('gudangai_history') || '[]'));
  assert.equal(historyEntries.filter((entry) => entry.clientItemId === 'CI-E2E-INPUT-001').length, 1,
    'A confirmed queue item must appear exactly once in final history.');

  // Unauthenticated login-page visual regression: robot stage, pull-cord state, and mobile overflow.
  const loginPage = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const loginPageErrors = [];
  loginPage.on('pageerror', (error) => loginPageErrors.push(error.message));
  await loginPage.route('**/auth/v1/user', async (route) => {
    await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ message: 'No active CI session' }) });
  });
  await loginPage.goto(HOST, { waitUntil: 'domcontentloaded' });
  await loginPage.locator('.login-page').waitFor({ state: 'visible', timeout: 15000 });
  assert.equal(await loginPage.locator('.rubee-mini-fab').count(), 0, 'LoginPage must not display the operational Rubee FAB.');
  await loginPage.locator('.login-robot-stage').waitFor({ state: 'visible', timeout: 10000 });
  const firstPaintMascot = await loginPage.evaluate(() => {
    const frame = document.querySelector('.login-visual');
    const stage = document.querySelector('.login-robot-stage');
    const brand = document.querySelector('.login-page__brand');
    const card = document.querySelector('.login-card');
    const box = (node) => node?.getBoundingClientRect();
    const stageStyle = getComputedStyle(stage);
    const frameStyle = getComputedStyle(frame);
    return {
      frame: box(frame), stage: box(stage), brand: box(brand), card: box(card),
      visualContentOpacity: getComputedStyle(frame.firstElementChild).opacity,
      stageVisibility: stageStyle.visibility,
      stageOpacity: stageStyle.opacity,
      mascot: Boolean(stage?.querySelector('.login-robot-fallback,canvas')),
      stageBackground: stageStyle.backgroundColor,
      stageBorder: stageStyle.borderTopWidth,
      stageShadow: stageStyle.boxShadow,
      frameBackground: frameStyle.backgroundColor,
      frameBorder: frameStyle.borderTopWidth,
      frameShadow: frameStyle.boxShadow,
    };
  });
  assert.ok(firstPaintMascot.mascot, 'Login mascot must have an immediate visual fallback or rendered 3D canvas.');
  assert.ok(Number(firstPaintMascot.visualContentOpacity) > 0.5,
    `Login mascot reveal gate must not remain transparent: ${JSON.stringify(firstPaintMascot)}`);
  assert.equal(firstPaintMascot.stageVisibility, 'visible',
    `Login mascot stage must not be hidden by CSS: ${JSON.stringify(firstPaintMascot)}`);
  assert.equal(firstPaintMascot.stageBackground, 'rgba(0, 0, 0, 0)', 'Login mascot stage must have no background panel.');
  assert.equal(firstPaintMascot.stageBorder, '0px', 'Login mascot stage must have no border or box.');
  assert.equal(firstPaintMascot.stageShadow, 'none', 'Login mascot stage must have no card shadow.');
  assert.equal(firstPaintMascot.frameBackground, 'rgba(0, 0, 0, 0)', 'Login mascot frame must remain transparent.');
  assert.equal(firstPaintMascot.frameBorder, '0px', 'Login mascot frame must not render a border.');
  assert.equal(firstPaintMascot.frameShadow, 'none', 'Login mascot frame must not render a card shadow.');
  assert.ok(firstPaintMascot.stage.height <= firstPaintMascot.frame.height + 1,
    `Login mascot stage must stay inside its reserved frame on first render: ${JSON.stringify(firstPaintMascot)}`);
  assert.ok(firstPaintMascot.brand.top >= firstPaintMascot.frame.bottom - 1
    && firstPaintMascot.card.top >= firstPaintMascot.brand.bottom - 1,
    `Login mascot must not overlap the brand or login form: ${JSON.stringify(firstPaintMascot)}`);

  const lampControl = loginPage.locator('.login-lamp__cord-control');
  await lampControl.waitFor({ state: 'visible', timeout: 10000 });
  assert.equal(await lampControl.getAttribute('aria-pressed'), 'true', 'Login lamp must start ON on a fresh page mount.');
  await lampControl.click();
  assert.equal(await lampControl.getAttribute('aria-pressed'), 'false', 'Lamp tap must switch the light OFF.');
  await loginPage.reload({ waitUntil: 'domcontentloaded' });
  await loginPage.locator('.login-lamp__cord-control').waitFor({ state: 'visible', timeout: 10000 });
  await loginPage.locator('.login-robot-stage').waitFor({ state: 'visible', timeout: 10000 });
  assert.equal(await loginPage.locator('.login-lamp__cord-control').getAttribute('aria-pressed'), 'true',
    'Reloading the login page must reset the lamp to ON rather than persisting OFF.');
  assert.ok(await loginPage.locator('input[type="email"]').count(), 'Login email field must remain available.');
  assert.ok(await loginPage.locator('input[type="password"]').count(), 'Login password field must remain available.');
  const loginInputFontSize = await loginPage.locator('input[type="email"]').evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
  assert.ok(loginInputFontSize >= 16, `Login input must use at least 16px text on mobile; received ${loginInputFontSize}px.`);
  for (const viewport of [
    { width: 320, height: 720 }, { width: 360, height: 800 }, { width: 375, height: 812 },
    { width: 390, height: 844 }, { width: 414, height: 896 }, { width: 768, height: 1024 },
    { width: 1024, height: 768 }, { width: 1440, height: 900 },
  ]) {
    await loginPage.setViewportSize(viewport);
    const bounds = await loginPage.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    }));
    assert.ok(bounds.document <= bounds.viewport + 2 && bounds.body <= bounds.viewport + 2,
      `Login horizontal overflow at ${viewport.width}px: ${JSON.stringify(bounds)}`);
    const layout = await loginPage.evaluate(() => {
      const frame = document.querySelector('.login-visual')?.getBoundingClientRect();
      const stage = document.querySelector('.login-robot-stage')?.getBoundingClientRect();
      const brand = document.querySelector('.login-page__brand')?.getBoundingClientRect();
      const card = document.querySelector('.login-card')?.getBoundingClientRect();
      return { frameHeight: frame?.height || 0, stageHeight: stage?.height || 0,
        stageBottom: stage?.bottom || 0, brandTop: brand?.top || 0,
        brandBottom: brand?.bottom || 0, cardTop: card?.top || 0 };
    });
    assert.ok(layout.stageHeight > 0
      && layout.stageHeight <= layout.frameHeight + 1
      && layout.brandTop >= layout.stageBottom - 1
      && layout.cardTop >= layout.brandBottom - 1,
      `Login mascot/brand/form must not overlap at ${viewport.width}x${viewport.height}: ${JSON.stringify(layout)}`);

  }
  await loginPage.getByRole('button', { name: 'Lupa password?' }).click();
  await loginPage.getByRole('dialog', { name: 'Atur ulang password' }).waitFor({ state: 'visible', timeout: 5000 });
  // WarehouseSelector standby layout: authenticated session, deliberately no active warehouse session key.
  const selectorPage = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await selectorPage.addInitScript(() => {
    localStorage.setItem('gudangai_user', JSON.stringify({ name: 'Operator Uji', role: 'owner', loginAt: new Date().toISOString() }));
    localStorage.setItem('gudangai_supabase_session_v1', JSON.stringify({
      access_token: 'ci-mock-access-token', refresh_token: 'ci-mock-refresh-token',
      token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'ci-auth-user-001', email: 'operator@example.test', app_metadata: { role: 'owner' }, user_metadata: { full_name: 'Operator Uji' } },
    }));
    sessionStorage.removeItem('gudangai_active_warehouse_v1');
  });
  await selectorPage.route('**/auth/v1/user', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: 'ci-auth-user-001', email: 'operator@example.test',
      app_metadata: { role: 'owner' }, user_metadata: { full_name: 'Operator Uji' },
    }) });
  });
  await selectorPage.goto(HOST, { waitUntil: 'domcontentloaded' });
  await selectorPage.locator('.warehouse-selector').waitFor({ state: 'visible', timeout: 15000 });
  assert.equal(await selectorPage.locator('.rubee-mini-fab').count(), 0, 'WarehouseSelector must not display the operational Rubee FAB.');
  for (const viewport of [
    { width: 320, height: 720 }, { width: 360, height: 800 }, { width: 390, height: 844 },
    { width: 430, height: 932 }, { width: 768, height: 1024 }, { width: 1024, height: 768 },
    { width: 1280, height: 800 }, { width: 1440, height: 900 },
  ]) {
    await selectorPage.setViewportSize(viewport);
    const bounds = await selectorPage.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      selector: document.querySelector('.warehouse-selector')?.getBoundingClientRect().width || 0,
    }));
    assert.ok(bounds.document <= bounds.viewport + 2 && bounds.body <= bounds.viewport + 2,
      `WarehouseSelector horizontal overflow at ${viewport.width}px: ${JSON.stringify(bounds)}`);
    assert.ok(bounds.selector <= bounds.viewport + 2,
      `WarehouseSelector exceeds viewport at ${viewport.width}px: ${JSON.stringify(bounds)}`);
    const selectorLayout = await selectorPage.evaluate(() => {
      const wrappers = [...document.querySelectorAll('.warehouse-choice-wrap')];
      const cardData = wrappers.map((wrapper) => {
        const card = wrapper.querySelector(':scope > .warehouse-choice');
        const art = card?.querySelector(':scope > .warehouse-choice__art');
        const action = wrapper.querySelector(':scope > .warehouse-choice__action');
        const wrapperBox = wrapper.getBoundingClientRect();
        const artBox = art?.getBoundingClientRect();
        const actionBox = action?.getBoundingClientRect();
        return { childCount: wrapper.children.length, cardChildCount: card?.children.length || 0,
          hasCopy: Boolean(card?.querySelector('.warehouse-choice__content')),
          artHeight: artBox?.height || 0, cardTop: wrapperBox.top, actionRight: actionBox?.right || 0,
          wrapperRight: wrapperBox.right, actionLabel: action?.innerText?.trim() || '' };
      });
      return { cards: cardData, visibleCopy: document.querySelector('.warehouse-selector__privacy,.warehouse-choice__description,.warehouse-choice__title') !== null };
    });
    assert.equal(selectorLayout.cards.length, 2, 'Warehouse selector must render exactly two choices.');
    assert.equal(selectorLayout.visibleCopy, false, 'Warehouse selector must not show unnecessary descriptive copy.');
    assert.ok(selectorLayout.cards.every((card) => card.childCount === 2 && card.cardChildCount === 1
      && !card.hasCopy && card.artHeight >= 200 && card.actionLabel.length > 0
      && card.actionRight <= card.wrapperRight + 1),
      `Each warehouse wrapper must contain one large scene and one visible entry button at ${viewport.width}px: ${JSON.stringify(selectorLayout)}`);
    assert.ok(selectorLayout.cards[0].cardTop < selectorLayout.cards[1].cardTop,
      'Gudang Depan must remain above Gudang Belakang.');

  }
  await selectorPage.close();

  // Real long-list smoke: 500 validation candidates, 40-item progressive batches, both CS and Produksi.
  useLongPOFixture = true;
  await page.addInitScript(() => {
    localStorage.setItem('ci_po_long_list', '1');
    localStorage.setItem('gudangai_po_draft_v1', JSON.stringify({
      version: 1, tab: 'cs', hub: 'generate', csGenerated: false, prodGenerated: false,
      csItems: [], prodItems: [],
    }));
  });
  await page.evaluate(() => {
    localStorage.setItem('ci_po_long_list', '1');
    localStorage.setItem('gudangai_po_draft_v1', JSON.stringify({
      version: 1, tab: 'cs', hub: 'generate', csGenerated: false, prodGenerated: false,
      csItems: [], prodItems: [],
    }));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.curved-menu__launcher').waitFor({ state: 'visible', timeout: 15000 });
  await openCurvedPage('PO', 'Purchase order');
  const assertPOListFullyScrollable = async (tabLabel, expectedCount, lastItemText) => {
    await page.locator('main[data-ui-page="po"] .po-generator-tab').filter({ hasText: tabLabel }).click();
    const list = page.locator('main[data-ui-page="po"] .po-item-list').first();
    await list.waitFor({ state: 'visible', timeout: 15000 });
    const itemCards = list.locator('.po-item-card');
    await page.waitForFunction(() => {
      const value = document.querySelector('main[data-ui-page="po"] .po-recommendation-metrics strong[aria-label="Jumlah item kritis"]');
      return value && Number(value.textContent) === 250;
    }, null, { timeout: 15000 });
    // Wait for the requested tab to become active AND its limit-reset effect
    // to settle. Without the active-tab guard, a previous tab's 250 cards can
    // satisfy a weakened >=40 wait before React commits the tab transition.
    await page.waitForFunction((expectedTabLabel) => {
      const activeTab = document.querySelector('main[data-ui-page="po"] .po-generator-tab.is-active');
      const activeLabel = activeTab?.innerText || '';
      const cards = document.querySelectorAll('main[data-ui-page="po"] .po-item-list .po-item-card');
      return activeLabel.includes(expectedTabLabel) && cards.length === 40;
    }, tabLabel, { timeout: 15000 });
    assert.equal(await itemCards.count(), 40, `${tabLabel} must initially render one 40-item batch.`);
    let safety = 0;
    let previousCount = await itemCards.count();
    while (previousCount < expectedCount && safety < 12) {
      const clicked = await page.evaluate(() => {
        const button = Array.from(document.querySelectorAll('main[data-ui-page="po"] button'))
          .find((node) => /Tampilkan lebih banyak/i.test(node.textContent || ''));
        if (!button) return false;
        button.scrollIntoView({ block: 'center', behavior: 'auto' });
        button.click();
        return true;
      });
      if (!clicked) break;
      safety += 1;
      await page.waitForFunction((prior) => {
        const cards = document.querySelectorAll('main[data-ui-page="po"] .po-item-list .po-item-card');
        return cards.length > prior;
      }, previousCount, { timeout: 10000 }).catch(() => null);
      previousCount = await itemCards.count();
    }
    assert.ok(safety > 0 && safety < 12, `${tabLabel} incremental loading did not terminate safely (clicks=${safety}, cards=${previousCount}).`);
    assert.equal(await itemCards.count(), expectedCount, `${tabLabel} must render all validation items.`);
    const cardLayout = await list.evaluate((node) => {
      const cards = [...node.querySelectorAll(".po-item-card")];
      const rects = cards.map((card) => card.getBoundingClientRect());
      return {
        listOverflowY: getComputedStyle(node).overflowY,
        cardCount: cards.length,
        hiddenCards: cards.filter((card) => getComputedStyle(card).display === "none" || getComputedStyle(card).visibility === "hidden").length,
        zeroHeightCards: rects.filter((rect) => rect.height < 48).length,
        widthMismatch: rects.filter((rect) => Math.abs(rect.width - rects[0]?.width) > 1).length,
        outOfOrder: rects.slice(1).filter((rect, index) => rect.top < rects[index].bottom - 1).length,
        transformedCards: cards.filter((card) => getComputedStyle(card).transform !== "none").length,
        contentVisibilityHidden: cards.filter((card) => getComputedStyle(card).contentVisibility === "hidden").length,
      };
    });
    assert.equal(cardLayout.cardCount, expectedCount, `${tabLabel} must keep every PO card mounted.`);
    assert.equal(cardLayout.listOverflowY, "visible", `${tabLabel} must use document scrolling: ${JSON.stringify(cardLayout)}`);
    assert.equal(cardLayout.hiddenCards, 0, `${tabLabel} contains hidden recommendation cards: ${JSON.stringify(cardLayout)}`);
    assert.equal(cardLayout.zeroHeightCards, 0, `${tabLabel} contains collapsed recommendation cards: ${JSON.stringify(cardLayout)}`);
    assert.equal(cardLayout.widthMismatch, 0, `${tabLabel} recommendation cards must align: ${JSON.stringify(cardLayout)}`);
    assert.equal(cardLayout.outOfOrder, 0, `${tabLabel} recommendation cards overlap: ${JSON.stringify(cardLayout)}`);
    assert.equal(cardLayout.transformedCards, 0, `${tabLabel} recommendation cards must not use unstable transforms: ${JSON.stringify(cardLayout)}`);
    assert.equal(cardLayout.contentVisibilityHidden, 0, `${tabLabel} recommendation cards must remain paint-visible: ${JSON.stringify(cardLayout)}`);
    await expectLastItem(page, lastItemText);
    const scrollContract = await page.evaluate(async () => {
      const listNode = document.querySelector('main[data-ui-page="po"] .po-item-list');
      const root = document.scrollingElement || document.documentElement;
      const last = listNode?.lastElementChild;
      // Disable CSS smooth scrolling for this deterministic layout assertion.
      const html = document.documentElement;
      const body = document.body;
      const previousHtmlBehavior = html.style.scrollBehavior;
      const previousBodyBehavior = body.style.scrollBehavior;
      html.style.scrollBehavior = 'auto';
      body.style.scrollBehavior = 'auto';
      last?.scrollIntoView({ block: 'end', behavior: 'instant' });
      root.scrollTop = root.scrollHeight;
      window.scrollTo({ top: root.scrollHeight, behavior: 'instant' });
      // Let layout and scroll position settle before reading the contract.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const result = {
        scrollY: window.scrollY,
        rootScrollTop: root.scrollTop,
        rootScrollHeight: root.scrollHeight,
        rootClientHeight: root.clientHeight,
        listOverflowY: listNode ? getComputedStyle(listNode).overflowY : null,
        listClientHeight: listNode?.clientHeight || 0,
        listScrollHeight: listNode?.scrollHeight || 0,
      };
      html.style.scrollBehavior = previousHtmlBehavior;
      body.style.scrollBehavior = previousBodyBehavior;
      return result;
    });
    assert.ok(scrollContract.scrollY > 0, `${tabLabel} last item must be reachable through document scrolling: ${JSON.stringify(scrollContract)}`);
    assert.equal(scrollContract.listOverflowY, 'visible', `${tabLabel} must not create a nested scroll container: ${JSON.stringify(scrollContract)}`);
    assert.ok(scrollContract.listScrollHeight >= scrollContract.listClientHeight);
  };
  const expectLastItem = async (targetPage, text) => {
    await targetPage.getByText(text, { exact: true }).waitFor({ state: 'visible', timeout: 10000 });
  };
  await assertPOListFullyScrollable('PO CS', 250, 'E2E PO CS Item 250');
  await assertPOListFullyScrollable('PO Produksi', 250, 'E2E PO Produksi Item 250');

  // Cross-theme visual acceptance: every operational page is rendered in every material mode.
  const themeAuditRoot = '/tmp/v0-workspace/browser/screenshots/three-theme-page-audit';
  await mkdir(themeAuditRoot, { recursive: true });
  const themeAuditOriginal = await page.evaluate(() => localStorage.getItem('gudangai_theme'));
  const expectedMaterials = {
    soft_light: 'soft-clay',
    deep_ocean: 'layered-depth',
    graphite_titanium: 'graphite-titanium',
  };
  const surfaceSelectors = {
    Beranda: '.gp-shell',
    Stok: '.sk-item-card',
    Input: '.input-tx-btn',
    Agent: '.ai-rubee-hero',
    Riwayat: '.rw-day-summary',
    Mutasi: 'section[aria-label="Ringkasan riwayat mutasi"]',
    HOLD: '.hm-panel',
    Sinkronisasi: '.sq-verify-panel',
    Notifikasi: '.notification-mark-all',
    Pengaturan: '.settings-menu-row',
  };
  const themeFingerprints = Object.fromEntries(Object.keys(surfaceSelectors).map((label) => [label, new Set()]));
  for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
    await page.evaluate((value) => localStorage.setItem('gudangai_theme', value), theme);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.setViewportSize({ width: 390, height: 844 });
    await waitForNavigationReady();
    for (const [label, marker] of tabs) {
      if (label === 'PO') continue; // PO has its own three-theme × three-mobile-width visual contract above.
      const navLabel = label === 'Agent' ? 'Agent Rubee AI' : label;
      await openCurvedPage(navLabel, marker);
      const audit = await page.evaluate(({ selector }) => {
        const root = document.querySelector('main[data-ui-page] .ui-page-root');
        const surface = root?.querySelector(selector) || root;
        if (!root || !surface) return null;
        const htmlStyle = getComputedStyle(document.documentElement);
        const surfaceStyle = getComputedStyle(surface);
        const rootBox = root.getBoundingClientRect();
        return {
          theme: document.documentElement.getAttribute('data-theme'),
          material: htmlStyle.getPropertyValue('--material-name').trim(),
          app: htmlStyle.getPropertyValue('--bg-app').trim(),
          elevated: htmlStyle.getPropertyValue('--bg-elevated').trim(),
          accent: htmlStyle.getPropertyValue('--accent').trim(),
          shadow: htmlStyle.getPropertyValue('--surface-shadow').trim(),
          surfaceBackground: surfaceStyle.backgroundColor,
          surfaceImage: surfaceStyle.backgroundImage,
          surfaceBorder: surfaceStyle.borderTopWidth,
          surfaceShadow: surfaceStyle.boxShadow,
          rootWidth: rootBox.width,
          rootRight: rootBox.right,
          documentWidth: document.documentElement.scrollWidth,
          viewportWidth: window.innerWidth,
        };
      }, { selector: surfaceSelectors[label] });
      assert.ok(audit, `${label} must expose its page root and a material surface in ${theme}.`);
      assert.equal(audit.theme, theme, `${label} did not apply selected theme ${theme}: ${JSON.stringify(audit)}`);
      assert.equal(audit.material, expectedMaterials[theme], `${label} material identity mismatch in ${theme}: ${JSON.stringify(audit)}`);
      assert.ok(audit.app && audit.elevated && audit.accent && audit.shadow, `${label} is missing semantic theme tokens in ${theme}: ${JSON.stringify(audit)}`);
      assert.ok(audit.documentWidth <= audit.viewportWidth + 2 && audit.rootRight <= audit.viewportWidth + 1,
        `${label} overflows the 390px viewport in ${theme}: ${JSON.stringify(audit)}`);
      themeFingerprints[label].add([audit.app,audit.elevated,audit.accent,audit.shadow,audit.surfaceBackground,audit.surfaceImage,audit.surfaceBorder,audit.surfaceShadow].join('|'));
      const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      await page.screenshot({
        path: `${themeAuditRoot}/${theme}-${slug}-390.png`,
        fullPage: true,
        animations: 'disabled',
      });
      console.log(`[THEME PAGE PASS] ${theme} / ${label} / 390px / ${audit.material}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await openCurvedPage('Beranda', 'Status per Divisi');
    await page.screenshot({
      path: `${themeAuditRoot}/${theme}-beranda-1440.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  for (const [label, fingerprints] of Object.entries(themeFingerprints)) {
    assert.equal(fingerprints.size, 3, `${label} must have three visibly distinct material fingerprints, got ${fingerprints.size}.`);
  }
  await page.evaluate((value) => {
    if (value) localStorage.setItem('gudangai_theme', value);
    else localStorage.removeItem('gudangai_theme');
  }, themeAuditOriginal);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.curved-menu__launcher').waitFor({ state: 'visible', timeout: 15000 });

  // Capture the unauthenticated Login stage in all three material identities.
  const loginThemeOriginal = await loginPage.evaluate(() => localStorage.getItem('gudangai_theme'));
  for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
    await loginPage.evaluate((value) => localStorage.setItem('gudangai_theme', value), theme);
    await loginPage.reload({ waitUntil: 'domcontentloaded' });
    await loginPage.locator('.login-page .login-card').waitFor({ state: 'visible', timeout: 10000 });
    const loginAudit = await loginPage.evaluate(() => ({
      theme: document.documentElement.getAttribute('data-theme'),
      material: getComputedStyle(document.documentElement).getPropertyValue('--material-name').trim(),
      cardBackground: getComputedStyle(document.querySelector('.login-page .login-card')).backgroundImage,
      stageBackground: getComputedStyle(document.querySelector('.login-page .login-visual')).backgroundImage,
    }));
    assert.equal(loginAudit.theme, theme, `Login theme mismatch: ${JSON.stringify(loginAudit)}`);
    assert.equal(loginAudit.material, expectedMaterials[theme], `Login material mismatch: ${JSON.stringify(loginAudit)}`);
    assert.ok(loginAudit.cardBackground !== 'none' && loginAudit.stageBackground !== 'none',
      `Login stage and card must have material treatments in ${theme}: ${JSON.stringify(loginAudit)}`);
    await loginPage.screenshot({
      path: `${themeAuditRoot}/${theme}-login.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  await loginPage.evaluate((value) => {
    if (value) localStorage.setItem('gudangai_theme', value);
    else localStorage.removeItem('gudangai_theme');
  }, loginThemeOriginal);
  await loginPage.reload({ waitUntil: 'domcontentloaded' });

  assert.deepEqual(loginPageErrors, [], 'Uncaught browser errors were detected on the unauthenticated login page.');
  await loginPage.close();

  assert.deepEqual(pageErrors, [], 'Uncaught browser errors were detected during page smoke tests.');
  console.log('PASS: independent Stok/Riwayat cards, three-theme responsive pages, Input → SyncQueue → Riwayat single-writer flow, and draft recovery.');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
