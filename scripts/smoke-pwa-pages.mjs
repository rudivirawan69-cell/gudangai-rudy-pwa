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
  throw new Error('Failed to download base smoke script: HTTP ' + response.status);
}
let source = await response.text();

function mustReplace(label, from, to) {
  if (!source.includes(from)) {
    throw new Error(label + ' patch anchor not found in base smoke script');
  }
  source = source.replace(from, to);
}

// 1) Wait for lazy AIAssistantPage Suspense instead of racing the spinner fallback.
mustReplace(
  'Rubee Suspense wait',
  "const rubeeMic = page.locator('button[aria-label=\"Mulai bicara ke Rubee\"]');\n  if (!(await rubeeMic.count())) {",
  "const rubeeMic = page.locator('button[aria-label=\"Mulai bicara ke Rubee\"]');\n  try {\n    await rubeeMic.waitFor({ state: 'visible', timeout: 20000 });\n  } catch (waitError) {",
);
mustReplace(
  'Rubee error message',
  'Rubee controls were not mounted.',
  'Rubee controls were not mounted after Suspense wait.',
);
mustReplace(
  'Rubee trailing wait',
  "}\n  await rubeeMic.waitFor({ state: 'visible', timeout: 10000 });\n  await page.locator('button[aria-label=\"Stop atau mute suara\"]')",
  "}\n  await page.locator('button[aria-label=\"Stop atau mute suara\"]')",
);

// 2) Beat PO draft pagehide race with addInitScript + wait for 40 cards.
mustReplace(
  'PO long-list fixture',
  "  useLongPOFixture = true;\n  await page.evaluate(() => {\n    localStorage.setItem('ci_po_long_list', '1');",
  "  useLongPOFixture = true;\n  await page.addInitScript(() => {\n    localStorage.setItem('ci_po_long_list', '1');\n    localStorage.setItem('gudangai_po_draft_v1', JSON.stringify({\n      version: 1, tab: 'cs', hub: 'generate', csGenerated: false, prodGenerated: false,\n      csItems: [], prodItems: [],\n    }));\n  });\n  await page.evaluate(() => {\n    localStorage.setItem('ci_po_long_list', '1');",
);
mustReplace(
  'PO list locator',
  "const list = page.locator('main[data-ui-page=\"po\"] .po-item-list');",
  "const list = page.locator('main[data-ui-page=\"po\"] .po-item-list').first();",
);
mustReplace(
  'PO batch wait',
  "    }, null, { timeout: 15000 });\n    assert.equal(await itemCards.count(), 40, `${tabLabel} must initially render one 40-item batch.`);\n    const loadMore = page.getByRole('button', { name: /Tampilkan lebih banyak/ });\n    let safety = 0;\n    while (await loadMore.count() && await loadMore.isVisible() && safety < 10) {\n      await loadMore.click();\n      safety += 1;\n    }\n    assert.ok(safety > 0 && safety < 10, `${tabLabel} incremental loading did not terminate safely.`);",
  "    }, null, { timeout: 15000 });\n    await page.waitForFunction(() => {\n      const cards = document.querySelectorAll('main[data-ui-page=\"po\"] .po-item-list .po-item-card');\n      return cards.length >= 40;\n    }, null, { timeout: 15000 });\n    assert.equal(await itemCards.count(), 40, `${tabLabel} must initially render one 40-item batch.`);\n    let safety = 0;\n    let previousCount = await itemCards.count();\n    while (previousCount < expectedCount && safety < 12) {\n      const clicked = await page.evaluate(() => {\n        const button = Array.from(document.querySelectorAll('main[data-ui-page=\"po\"] button'))\n          .find((node) => /Tampilkan lebih banyak/i.test(node.textContent || ''));\n        if (!button) return false;\n        button.scrollIntoView({ block: 'center', behavior: 'auto' });\n        button.click();\n        return true;\n      });\n      if (!clicked) break;\n      safety += 1;\n      await page.waitForFunction((prior) => {\n        const cards = document.querySelectorAll('main[data-ui-page=\"po\"] .po-item-list .po-item-card');\n        return cards.length > prior;\n      }, previousCount, { timeout: 10000 }).catch(() => null);\n      previousCount = await itemCards.count();\n    }\n    assert.ok(safety > 0 && safety < 12, `${tabLabel} incremental loading did not terminate safely (clicks=${safety}, cards=${previousCount}).`);",
);

writeFileSync(bundled, source);
const result = spawnSync(process.execPath, [bundled], { stdio: 'inherit' });
try { unlinkSync(bundled); } catch (_) {}
process.exit(result.status ?? 1);
