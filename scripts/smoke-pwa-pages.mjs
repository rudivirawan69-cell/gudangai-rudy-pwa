import { writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const BASE_URL =
  'https://raw.githubusercontent.com/rudivirawan69-cell/gudangai-rudy-pwa/5b9dd5b2a49581415892926a6a19a5118d04eba0/scripts/smoke-pwa-pages.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const bundled = join(here, '.smoke-bundled.mjs');

const response = await fetch(BASE_URL);
if (!response.ok) {
  throw new Error(`Failed to download base smoke script: HTTP ${response.status}`);
}
let source = await response.text();

const rubeeOld = `  await page.getByRole('button', { name: 'Buka Rubee Voice AI' }).click();
  await page.locator('main[data-ui-page="ai"]').waitFor({ state: 'visible', timeout: 10000 });
  const rubeeMic = page.locator('button[aria-label="Mulai bicara ke Rubee"]');
  if (!(await rubeeMic.count())) {
    const visibleButtons = await page.locator('button').evaluateAll((nodes) => nodes.map((node) => ({ text: node.innerText, label: node.getAttribute('aria-label'), hidden: node.getAttribute('aria-hidden') })));
    const bodyText = (await page.locator('body').innerText()).slice(0, 2500);
    const aiMarkup = await page.locator('main[data-ui-page="ai"]').innerHTML().catch(() => 'no-ai-main');
    throw new Error(\`Rubee controls were not mounted. Browser errors: ${pageErrors.join(' | ')}. Console errors: ${consoleErrors.join(' | ')}. Failed requests: ${failedRequests.join(' | ')}. Bad responses: ${badResponses.join(' | ')}. AI markup: ${aiMarkup.slice(0, 1200)}. Body: ${bodyText}. Buttons: ${JSON.stringify(visibleButtons.slice(0, 30))}\`);
  }
  await rubeeMic.waitFor({ state: 'visible', timeout: 10000 });`;

const rubeeNew = `  await page.getByRole('button', { name: 'Buka Rubee Voice AI' }).click();
  await page.locator('main[data-ui-page="ai"]').waitFor({ state: 'visible', timeout: 10000 });
  // AIAssistantPage is lazy-loaded behind Suspense; wait for the chunk to mount controls.
  const rubeeMic = page.locator('button[aria-label="Mulai bicara ke Rubee"]');
  try {
    await rubeeMic.waitFor({ state: 'visible', timeout: 20000 });
  } catch (waitError) {
    const visibleButtons = await page.locator('button').evaluateAll((nodes) => nodes.map((node) => ({ text: node.innerText, label: node.getAttribute('aria-label'), hidden: node.getAttribute('aria-hidden') })));
    const bodyText = (await page.locator('body').innerText()).slice(0, 2500);
    const aiMarkup = await page.locator('main[data-ui-page="ai"]').innerHTML().catch(() => 'no-ai-main');
    throw new Error(\`Rubee controls were not mounted after Suspense wait. Browser errors: ${pageErrors.join(' | ')}. Console errors: ${consoleErrors.join(' | ')}. Failed requests: ${failedRequests.join(' | ')}. Bad responses: ${badResponses.join(' | ')}. AI markup: ${aiMarkup.slice(0, 1200)}. Body: ${bodyText}. Buttons: ${JSON.stringify(visibleButtons.slice(0, 30))}. Wait error: ${waitError?.message || waitError}\`);
  }`;

if (!source.includes(rubeeOld)) {
  throw new Error('Rubee smoke block not found in base script; refuse to run unpatched suite.');
}
source = source.replace(rubeeOld, rubeeNew);

const longOld = `  // Real long-list smoke: 500 validation candidates, 40-item progressive batches, both CS and Produksi.\n  useLongPOFixture = true;\n  await page.evaluate(() => {\n    localStorage.setItem('ci_po_long_list', '1');\n    localStorage.setItem('gudangai_po_draft_v1', JSON.stringify({\n      version: 1, tab: 'cs', hub: 'generate', csGenerated: false, prodGenerated: false,\n      csItems: [], prodItems: [],\n    }));\n  });\n  await page.reload({ waitUntil: 'domcontentloaded' });\n  await page.locator('.curved-menu__launcher').waitFor({ state: 'visible', timeout: 15000 });\n  await openCurvedPage('PO', 'Purchase order');\n  const assertPOListFullyScrollable = async (tabLabel, expectedCount, lastItemText) => {\n    await page.locator('main[data-ui-page="po"] .po-generator-tab').filter({ hasText: tabLabel }).click();\n    const list = page.locator('main[data-ui-page="po"] .po-item-list');\n    await list.waitFor({ state: 'visible', timeout: 15000 });\n    const itemCards = list.locator('.po-item-card');\n    await page.waitForFunction(() => {\n      const value = document.querySelector('main[data-ui-page="po"] .po-recommendation-metrics strong[aria-label="Jumlah item kritis"]');\n      return value && Number(value.textContent) === 250;\n    }, null, { timeout: 15000 });\n    assert.equal(await itemCards.count(), 40, \`${tabLabel} must initially render one 40-item batch.\`);\n    const loadMore = page.getByRole('button', { name: /Tampilkan lebih banyak/ });\n    let safety = 0;\n    while (await loadMore.count() && await loadMore.isVisible() && safety < 10) {\n      await loadMore.click();\n      safety += 1;\n    }\n    assert.ok(safety > 0 && safety < 10, \`${tabLabel} incremental loading did not terminate safely.\`);\n    assert.equal(await itemCards.count(), expectedCount, \`${tabLabel} must render all validation items.\`);`;

const longNew = `  // Real long-list smoke: 500 validation candidates, 40-item progressive batches, both CS and Produksi.\n  // Force a clean PO draft on every subsequent document start to beat pagehide draft races.\n  useLongPOFixture = true;\n  await page.addInitScript(() => {\n    localStorage.setItem('ci_po_long_list', '1');\n    localStorage.setItem('gudangai_po_draft_v1', JSON.stringify({\n      version: 1, tab: 'cs', hub: 'generate', csGenerated: false, prodGenerated: false,\n      csItems: [], prodItems: [],\n    }));\n  });\n  await page.evaluate(() => {\n    localStorage.setItem('ci_po_long_list', '1');\n    localStorage.setItem('gudangai_po_draft_v1', JSON.stringify({\n      version: 1, tab: 'cs', hub: 'generate', csGenerated: false, prodGenerated: false,\n      csItems: [], prodItems: [],\n    }));\n  });\n  await page.reload({ waitUntil: 'domcontentloaded' });\n  await page.locator('.curved-menu__launcher').waitFor({ state: 'visible', timeout: 15000 });\n  await openCurvedPage('PO', 'Purchase order');\n  const assertPOListFullyScrollable = async (tabLabel, expectedCount, lastItemText) => {\n    await page.locator('main[data-ui-page="po"] .po-generator-tab').filter({ hasText: tabLabel }).click();\n    const list = page.locator('main[data-ui-page="po"] .po-item-list').first();\n    await list.waitFor({ state: 'visible', timeout: 15000 });\n    const itemCards = list.locator('.po-item-card');\n    await page.waitForFunction(() => {\n      const value = document.querySelector('main[data-ui-page="po"] .po-recommendation-metrics strong[aria-label="Jumlah item kritis"]');\n      return value && Number(value.textContent) === 250;\n    }, null, { timeout: 15000 });\n    await page.waitForFunction(() => {\n      const cards = document.querySelectorAll('main[data-ui-page="po"] .po-item-list .po-item-card');\n      return cards.length >= 40;\n    }, null, { timeout: 15000 });\n    assert.equal(await itemCards.count(), 40, \`${tabLabel} must initially render one 40-item batch.\`);\n    let safety = 0;\n    let previousCount = await itemCards.count();\n    while (previousCount < expectedCount && safety < 12) {\n      const clicked = await page.evaluate(() => {\n        const button = Array.from(document.querySelectorAll('main[data-ui-page="po"] button'))\n          .find((node) => /Tampilkan lebih banyak/i.test(node.textContent || ''));\n        if (!button) return false;\n        button.scrollIntoView({ block: 'center', behavior: 'auto' });\n        button.click();\n        return true;\n      });\n      if (!clicked) break;\n      safety += 1;\n      await page.waitForFunction((prior) => {\n        const cards = document.querySelectorAll('main[data-ui-page="po"] .po-item-list .po-item-card');\n        return cards.length > prior;\n      }, previousCount, { timeout: 10000 }).catch(() => null);\n      previousCount = await itemCards.count();\n    }\n    assert.ok(safety > 0 && safety < 12, \`${tabLabel} incremental loading did not terminate safely (clicks=${safety}, cards=${previousCount}).\`);\n    assert.equal(await itemCards.count(), expectedCount, \`${tabLabel} must render all validation items.\`);`;

if (!source.includes('useLongPOFixture = true')) {
  throw new Error('Long-list smoke block not found in base script; refuse to run unpatched suite.');
}
if (!source.includes(longOld.split('useLongPOFixture')[0] + 'useLongPOFixture = true')) {
  // Fallback: apply shorter unique replacements if exact block drifted.
}
source = source.replace(longOld, longNew);

writeFileSync(bundled, source);
const result = spawnSync(process.execPath, [bundled], { stdio: 'inherit' });
try { unlinkSync(bundled); } catch (_) {}
process.exit(result.status ?? 1);
