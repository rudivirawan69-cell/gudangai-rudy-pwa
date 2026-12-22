import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatCount, formatNumber } from '../src/utils/formatNumber.js';

test('Indonesian display formatting uses period grouping and comma decimals', () => {
  assert.equal(formatNumber(1234567.89), '1.234.567,89');
  assert.equal(formatNumber('1250.5'), '1.250,5');
  assert.equal(formatNumber(Number.NaN), '0');
  assert.equal(formatCount(1234567), '1.234.567');
});

test('display formatting does not mutate raw input values or identifiers', () => {
  const inputPage = readFileSync(new URL('../src/pages/InputPage.jsx', import.meta.url), 'utf8');
  const poPage = readFileSync(new URL('../src/pages/POPage.jsx', import.meta.url), 'utf8');
  const statusPO = readFileSync(new URL('../src/components/StatusPOHub.jsx', import.meta.url), 'utf8');
  const syncQueue = readFileSync(new URL('../src/pages/SyncQueuePage.jsx', import.meta.url), 'utf8');
  const validation = readFileSync(new URL('../src/pages/ValidasiPage.jsx', import.meta.url), 'utf8');
  const holdHistory = readFileSync(new URL('../src/components/MutasiHoldRiwayatPanel.jsx', import.meta.url), 'utf8');
  assert.match(inputPage, /value=\{row\.qty\}/, 'Input quantity must remain a raw controlled input value.');
  assert.match(poPage, /value=\{qty\}/, 'PO quantity must remain a raw controlled input value.');
  assert.match(statusPO, /String\(it\.itemNo \|\| idx \+ 1\)\.padStart\(2, '0'\)/, 'PO item numbers must remain identifiers.');
  assert.match(statusPO, /formatNumber\(it\.qtyPO\)/, 'PO quantity display must use Indonesian formatting.');
  assert.match(statusPO, /formatNumber\(it\.qtyDatang\)/, 'Received quantity display must use Indonesian formatting.');
  assert.match(statusPO, /formatNumber\(sisa\)/, 'Remaining quantity display must use Indonesian formatting.');
  assert.ok(statusPO.includes('formatNumber(selectedItem.qtyPO)'), 'Confirmation quantity must use Indonesian formatting.');
  assert.ok(statusPO.includes('formatNumber(selectedItem.qtyDatang)'), 'Confirmation received quantity must use Indonesian formatting.');
  assert.ok(statusPO.includes('formatNumber(selectedItem.sisa)'), 'Confirmation remaining quantity must use Indonesian formatting.');
  assert.match(statusPO, /value=\{formQty\}/, 'PO confirmation input must retain its raw controlled value.');
  assert.match(syncQueue, /formatNumber\(row\.qty\)/, 'Sync queue quantity display must use Indonesian formatting.');
  assert.match(validation, /formatNumber\(r\.qty\)/, 'Validation quantity display must use Indonesian formatting.');
  assert.match(holdHistory, /formatNumber\(item\.qtyTarget\)/, 'HOLD target quantity must use Indonesian formatting.');
  assert.match(holdHistory, /formatNumber\(item\.qtyRealized\)/, 'HOLD realized quantity must use Indonesian formatting.');
  assert.match(holdHistory, /formatNumber\(item\.sisaQty\)/, 'HOLD remaining quantity must use Indonesian formatting.');
  const stokPage = readFileSync(new URL('../src/pages/StokPage.jsx', import.meta.url), 'utf8');
  const riwayatPage = readFileSync(new URL('../src/pages/RiwayatPage.jsx', import.meta.url), 'utf8');
  assert.match(poPage, /formatCount\(activeList\.length\)/, 'PO generator item counts must use Indonesian formatting.');
  assert.match(stokPage, /fmtCount\(restokItems\.length\)/, 'Stock restock counts must use Indonesian formatting.');
  assert.match(riwayatPage, /fmtCount\(hari\.length - limit\)/, 'History pagination counts must use Indonesian formatting.');
  const dashboard = readFileSync(new URL('../src/pages/DashboardPage.jsx', import.meta.url), 'utf8');
  assert.match(dashboard, /formatNumber\(it\.qtyDatang\).*formatNumber\(it\.qtyPO\)/, 'Dashboard PO quantities must use Indonesian formatting.');
  assert.match(dashboard, /formatNumber\(arrivalItem\.qtyDatang\)/, 'Dashboard arrival summary must use Indonesian formatting.');
  assert.match(dashboard, /formatCount\(r\.total\)/, 'Dashboard division counts must use Indonesian formatting.');
  assert.match(syncQueue, /formatCount\(progress\.totalProses/, 'Sync progress counts must use Indonesian formatting.');
  assert.match(inputPage, /value=\{value\}/, 'Input cart quantity must remain a raw controlled input value.');
  assert.match(inputPage, /const formatInputNumber = formatNumber/, 'Input display must use the shared number formatter.');
  assert.match(poPage, /formatNumber\(i\.qty\)/, 'Copied PO quantities must use Indonesian formatting.');
  assert.match(poPage, /const formatPOQuantity = formatNumber/, 'PO cards must use the shared number formatter.');
  assert.match(stokPage, /const fmt = formatNumber/, 'Stock quantities must use the shared number formatter.');
  assert.match(riwayatPage, /const fmt = formatNumber/, 'History quantities must use the shared number formatter.');
  assert.match(syncQueue, /formatNumber\(mutationOption\.currentStock\)/, 'HOLD stock must use Indonesian formatting.');
  assert.match(syncQueue, /formatNumber\(mutationOption\.partnerStock\)/, 'Mutation partner stock must use Indonesian formatting.');
  assert.match(dashboard, /formatCount\(poActiveCount\)/, 'Dashboard active PO counts must use Indonesian formatting.');
  const mutationHistory = readFileSync(new URL('../src/components/MutationHistoryDashboard.jsx', import.meta.url), 'utf8');
  assert.match(mutationHistory, /formatNumber\(metrics\.cvToPtQty\)/, 'Mutation trend quantities must use Indonesian formatting.');
  assert.match(mutationHistory, /formatNumber\(row\.qty\)/, 'Mutation row quantities must use Indonesian formatting.');


});
