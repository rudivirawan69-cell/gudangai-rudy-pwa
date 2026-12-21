import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const codeGs = readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');

function loadAccountingFunction() {
  const start = codeGs.indexOf('function getLatestHoldMutationStates_(ss) {');
  const end = codeGs.indexOf('\nfunction getHoldMutationHistory_', start);
  assert.notEqual(start, -1, 'Code.gs must contain getLatestHoldMutationStates_ from FRONT 6.8.8');
  assert.notEqual(end, -1, 'HOLD accounting function must end before getHoldMutationHistory_');
  const sandbox = {
    HOLD_MUTASI_SHEET_NAME: 'RIWAYAT HOLD & MUTASI',
    HOLD_MUTASI_HEADERS: Array(11).fill(''),
  };
  vm.runInNewContext(`${codeGs.slice(start, end)}; globalThis.readStates = getLatestHoldMutationStates_;`, sandbox);
  return sandbox.readStates;
}

function fakeSpreadsheet(rows) {
  return {
    getSheetByName(name) {
      assert.equal(name, 'RIWAYAT HOLD & MUTASI');
      return {
        getLastRow: () => rows.length + 1,
        getRange: () => ({ getValues: () => rows }),
      };
    },
  };
}

function event(eventId, eventType, status, qtyTarget, qtyRealized, holdId = 'HOLD-1') {
  return [eventId, '2026-12-21T00:00:00.000Z', eventId.split(':')[0], holdId,
    eventType, status, 'CV-1 -> PT-1', qtyTarget, qtyRealized, Math.max(0, qtyTarget - qtyRealized), 'test'];
}

test('counts ordinary HOLD_REALIZED and paired mutation once, excluding paired HOLD_UPDATE', () => {
  const readStates = loadAccountingFunction();
  const rows = [
    event('HOLD-1:HOLD_OPEN', 'HOLD', 'OPEN', 10, 0),
    event('TX-1:HOLD_REALIZED', 'HOLD', 'COMPLETED', 4, 4),
    event('PAIR-1:COMPLETED', 'MUTASI_CV_PT', 'COMPLETED', 3, 3),
    event('PAIR-1:HOLD_UPDATE', 'HOLD', 'PARTIAL_FULFILLED', 10, 3),
  ];
  const result = readStates(fakeSpreadsheet(rows));
  assert.equal(result.realizedByHoldId['HOLD-1'], 7);
  assert.equal(result.targetByHoldId['HOLD-1'], 10);
});

test('deduplicates repeated event IDs and never counts NEEDS_RECONCILIATION or HOLD_UPDATE as realized', () => {
  const readStates = loadAccountingFunction();
  const rows = [
    event('TX-1:HOLD_REALIZED', 'HOLD', 'COMPLETED', 4, 4),
    event('TX-1:HOLD_REALIZED', 'HOLD', 'COMPLETED', 4, 4),
    event('PAIR-1:RECON', 'MUTASI_CV_PT', 'NEEDS_RECONCILIATION', 3, 0),
    event('PAIR-1:COMPLETED', 'MUTASI_CV_PT', 'COMPLETED', 3, 3),
    event('PAIR-1:HOLD_UPDATE', 'HOLD', 'COMPLETED', 10, 3),
    event('LEGACY:COMPLETED', 'HOLD', 'COMPLETED', 99, 99),
  ];
  const result = readStates(fakeSpreadsheet(rows));
  assert.equal(result.realizedByHoldId['HOLD-1'], 7);
});

test('findHoldMutationEventById_ returns the existing lifecycle event for idempotent release/cancel retry', () => {
  const start = codeGs.indexOf('function findHoldMutationEventById_(ss, eventId) {');
  const end = codeGs.indexOf('\nfunction getLatestHoldMutationStates_', start);
  assert.notEqual(start, -1, 'Code.gs must provide event ID read-back');
  const sandbox = {
    HOLD_MUTASI_SHEET_NAME: 'RIWAYAT HOLD & MUTASI',
    HOLD_MUTASI_HEADERS: Array(11).fill(''),
  };
  vm.runInNewContext(`${codeGs.slice(start, end)}; globalThis.findEvent = findHoldMutationEventById_;`, sandbox);
  const rows = [
    ['HOLD-1:RELEASE', '2026-12-21T00:00:00.000Z', 'HOLD-1', 'HOLD-1', 'RELEASE_HOLD', 'RELEASED', 'CV-1', 5, 0, 0, 'test'],
  ];
  const found = sandbox.findEvent(fakeSpreadsheet(rows), 'HOLD-1:RELEASE');
  assert.equal(found.eventType, 'RELEASE_HOLD');
  assert.equal(found.status, 'RELEASED');
  assert.equal(found.holdId, 'HOLD-1');
  assert.equal(sandbox.findEvent(fakeSpreadsheet(rows), 'HOLD-1:CANCEL'), null);
});

test('release and cancel check the same eventId before rejecting a terminal HOLD', () => {
  const releaseStart = codeGs.indexOf('function releaseHold_(body) {');
  const cancelStart = codeGs.indexOf('function cancelHold_(body) {');
  const release = codeGs.slice(releaseStart, cancelStart);
  const cancelEnd = codeGs.indexOf('\n}', cancelStart);
  const cancel = codeGs.slice(cancelStart, cancelEnd < 0 ? codeGs.length : cancelEnd + 2);
  assert.ok(release.indexOf('findHoldMutationEventById_(ss, eventId)') < release.indexOf('HOLD_ALREADY_TERMINAL'));
  assert.ok(cancel.indexOf('findHoldMutationEventById_(ss, eventId)') < cancel.indexOf('HOLD_ALREADY_TERMINAL'));
});
