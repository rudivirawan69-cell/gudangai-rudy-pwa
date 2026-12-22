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
  assert.match(inputPage, /value=\{row\.qty\}/, 'Input quantity must remain a raw controlled input value.');
  assert.match(poPage, /value=\{qty\}/, 'PO quantity must remain a raw controlled input value.');
  assert.match(statusPO, /String\(it\.itemNo \|\| idx \+ 1\)\.padStart\(2, '0'\)/, 'PO item numbers must remain identifiers.');
  assert.match(statusPO, /formatNumber\(it\.qtyPO\)/, 'PO quantity display must use Indonesian formatting.');
  assert.match(statusPO, /formatNumber\(it\.qtyDatang\)/, 'Received quantity display must use Indonesian formatting.');
  assert.match(statusPO, /formatNumber\(sisa\)/, 'Remaining quantity display must use Indonesian formatting.');
  assert.match(statusPO, /formatNumber\\(selectedItem\\.qtyPO\\)/, 'Confirmation quantity must use Indonesian formatting.');
  assert.match(statusPO, /formatNumber\\(selectedItem\\.qtyDatang\\)/, 'Confirmation received quantity must use Indonesian formatting.');
  assert.match(statusPO, /formatNumber\\(selectedItem\\.sisa\\)/, 'Confirmation remaining quantity must use Indonesian formatting.');
});
