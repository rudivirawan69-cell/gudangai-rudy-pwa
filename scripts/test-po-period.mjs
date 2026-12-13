import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');
const workerSource = readFileSync(new URL('../worker.js', import.meta.url), 'utf8');

function block(name) {
  const start = source.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, 'Missing ' + name);
  const next = source.indexOf('\nfunction ', start + 10);
  return source.slice(start, next > start ? next : source.length);
}

test('PO period is Monday through Sunday; 23 Nov starts a new week', () => {
  const helper = block('getPOPeriodBounds_');
  const fn = new Function('TIMEZONE', 'Utilities', 'getWeekKey_', helper + '\nreturn getPOPeriodBounds_;');
  const utilities = { formatDate(date) { return date.toISOString().slice(0, 10); } };
  const getWeekKey = () => '2026-W47';
  const getPeriod = fn('Asia/Jakarta', utilities, getWeekKey);
  const result = getPeriod(new Date('2026-11-16T00:00:00.000Z'));
  assert.equal(result.periodStart, '2026-11-16');
  assert.equal(result.periodEnd, '2026-11-22');
  assert.equal(result.periodEndExclusive, '2026-11-23');
});

test('PO status counts only arrivals from PO date until the exclusive next-Monday boundary', () => {
  const status = block('getStatusPO');
  assert.match(status, /masukKey < poKey \|\| masukKey >= info\.periodEndExclusive/);
  assert.match(status, /periodStatus: periodStatus/);
  assert.match(status, /isActivePeriod: periodStatus === "AKTIF"/);
  assert.match(status, /"TERTUNDA"/);
});

test('weekly rollover archives and reads back old PO before allowing replacement', () => {
  const rollover = block('rolloverPOWeekIfNeeded_');
  const guard = block('getPOOverwriteGuard_');
  const archiveIndex = rollover.indexOf('props.setProperty("GUDANGAI_PO_LAST_WEEK_STATUS"');
  const verifyIndex = rollover.indexOf('props.getProperty("GUDANGAI_PO_LAST_WEEK_STATUS") !== serialized');
  const weekKeyWriteIndex = rollover.lastIndexOf('props.setProperty("GUDANGAI_PO_WEEK_KEY", currentKey)');
  assert.ok(archiveIndex >= 0 && verifyIndex > archiveIndex && weekKeyWriteIndex > verifyIndex,
    'The previous PO snapshot must be read back successfully before the active week key advances.');
  assert.match(rollover, /PO_ROLLOVER_ARCHIVE_UNCONFIRMED/);
  assert.match(guard, /archived\.weekKey === status\.weekKey/);
  assert.match(guard, /safe: true/);
});

test('PO arrival writer rejects a date outside its PO period', () => {
  const arrival = block('recordPOArrival');
  assert.match(arrival, /PO_PERIOD_MISMATCH/);
  assert.match(arrival, /arrivalKey >= poInfo\.periodEndExclusive/);
});

test('dashboard PO totals use the single active-period status source', () => {
  const dashboard = block('getPOStatus_');
  assert.match(dashboard, /getStatusPO\(\)/);
  assert.match(dashboard, /status\.periodStatus !== "AKTIF"/);
});




test('PO arrivals with the three internal-transfer descriptions are excluded only', () => {
  const helper = block('isExcludedPOArrivalDescription_');
  const isExcluded = new Function(helper + '\nreturn isExcludedPOArrivalDescription_;')();
  assert.equal(isExcluded('Dari stock gudang belakang'), true);
  assert.equal(isExcluded('Barang masuk - Dari CV'), true);
  assert.equal(isExcluded('penerimaan dari PT untuk transfer'), true);
  assert.equal(isExcluded('Dari supplier utama'), false);
  assert.equal(isExcluded(''), false);
  assert.equal(isExcluded('Retur barang'), true);
});

test('PO arrival matching accepts empty descriptions and no PO identity when item name matches', () => {
  const status = block('getStatusPO');
  assert.match(status, /if \(isExcludedPOArrivalDescription_\(ket\)\) return;/);
  assert.match(status, /const candidates = itemsByName\[key\] \|\| \[\];/);
  assert.doesNotMatch(status, /if \(!ket\)/);
  assert.doesNotMatch(status, /hasPOIdentity_\(/);
  assert.doesNotMatch(status, /canUsePONameFallback_\(/);
});

test('PO arrival entity is resolved from CV/PT item code or a single unambiguous PO entity', () => {
  const helper = block('resolvePOArrivalEntity_');
  const resolve = new Function(helper + '\nreturn resolvePOArrivalEntity_;')();
  assert.equal(resolve('CV-0007', [{ poCV: 5, poPT: 4 }]), 'CV');
  assert.equal(resolve('PT-0007', [{ poCV: 5, poPT: 4 }]), 'PT');
  assert.equal(resolve('', [{ poCV: 5, poPT: 0, arrivalCV: 0, arrivalPT: 0 }]), 'CV');
  assert.equal(resolve('', [{ poCV: 5, poPT: 4, arrivalCV: 0, arrivalPT: 0 }]), '');
});

test('same-name arrival still counts when CV/PT entity cannot be inferred', () => {
  const helper = block('allocatePOArrivalUnassignedQty_');
  const allocate = new Function(helper + '\nreturn allocatePOArrivalUnassignedQty_;')();
  const item = { totalPO: 9, arrivalCV: 0, arrivalPT: 0, arrivalUnassigned: 0 };
  assert.equal(allocate(item, 3), 0);
  assert.equal(allocate(item, 8), 2);
  assert.equal(item.arrivalUnassigned, 9);
});

test('CV and PT arrival quantities are allocated separately and capped at their PO quantities', () => {
  const helper = block('allocatePOArrivalQty_');
  const allocate = new Function(helper + '\nreturn allocatePOArrivalQty_;')();
  const item = { poCV: 8, poPT: 6, arrivalCV: 0, arrivalPT: 0 };
  assert.equal(allocate(item, 'CV', 5), 0);
  assert.equal(allocate(item, 'PT', 4), 0);
  assert.equal(allocate(item, 'CV', 7), 4);
  assert.deepEqual([item.arrivalCV, item.arrivalPT], [8, 4]);
});


test('PO arrival identity parser accepts both the legacy and current writer formats', () => {
  const helper = block('buildPOItemArrivalPattern_');
  const buildPattern = new Function(helper + '\nreturn buildPOItemArrivalPattern_;')();
  const pattern = buildPattern('PO-2026-12-07');
  assert.ok(pattern instanceof RegExp);
  assert.equal(pattern.exec('No : PO-2026-12-07 [ ITEM : 03 ]')?.[1], '03');
  assert.equal(pattern.exec('DATANG PO PO-2026-12-07 [ITEM : 03]')?.[1], '03');
  assert.equal(buildPattern(''), null);
});

test('fallback PO identity matching rejects prefix collisions such as PO-1 versus PO-10', () => {
  const helper = block('hasPOIdentity_');
  const hasIdentity = new Function(helper + '\nreturn hasPOIdentity_;')();
  assert.equal(hasIdentity('DATANG PO PO-10 [ITEM : 01]', 'PO-1'), false);
  assert.equal(hasIdentity('DATANG PO PO-1 [ITEM : 01]', 'PO-1'), true);
  assert.equal(hasIdentity('No : PO-1 [ ITEM : 01 ]', 'PO-1'), true);
  assert.equal(hasIdentity('DATANG PO PO-1 [ITEM : 01]', ''), false);
});

test('Worker preserves backend weekly PO period, summary and complete items without local recomputation', () => {
  const start = workerSource.indexOf('function buildPOPeriodResponse(');
  const end = workerSource.indexOf('\\nfunction resolvePORequestPeriod', start);
  const helper = workerSource.slice(start, end);
  assert.match(helper, /source\.periodStart && source\.periodEnd && source\.periodStatus && source\.summary/);
  assert.match(helper, /summary: source\.summary/);
  assert.match(helper, /items,/);
  assert.match(helper, /periodStart: source\.periodStart/);
  assert.match(helper, /periodEnd: source\.periodEnd/);
  assert.match(helper, /periodStatus: source\.periodStatus/);
});
