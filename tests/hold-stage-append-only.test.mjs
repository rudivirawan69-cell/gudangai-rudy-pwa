import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const codeGs = readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');

function lastTopLevelFunction(source, name) {
  const marker = 'function ' + name + '(';
  const starts = [];
  let from = 0;
  while (true) {
    const at = source.indexOf(marker, from);
    if (at < 0) break;
    starts.push(at);
    from = at + marker.length;
  }
  assert.ok(starts.length >= 2, name + ' must have its original function and append-only override');
  const start = starts[starts.length - 1];
  const next = source.indexOf('\nfunction ', start + marker.length);
  return source.slice(start, next < 0 ? source.length : next).trim();
}

test('final HOLD staging override writes full original qty only to HOLD history', () => {
  const stage = lastTopLevelFunction(codeGs, 'stageHoldFromPreflight_');
  assert.match(stage, /LockService\.getScriptLock\(\)/);
  assert.match(stage, /appendHoldMutationEvent_\(/);
  assert.match(stage, /qtyTarget:\s*qty/);
  assert.match(stage, /sisaQty:\s*qty/);
  assert.match(stage, /getLatestHoldMutationStates_\(/);
  assert.match(stage, /HOLD_STAGE_EVENT_READBACK_FAILED/);
  assert.match(stage, /sendErrorEmailWithCooldown\(/);
  assert.match(stage, /mainSheetWrite:false/);
  assert.doesNotMatch(stage, /addTransaction\(/);
  assert.doesNotMatch(stage, /"Barang keluar"/);
});

test('final bulk writer rejects stock races before ledger reservation or main-sheet writes', () => {
  const bulk = lastTopLevelFunction(codeGs, 'bulkTransaction');
  const shortageAt = bulk.indexOf('STOCK_SHORTAGE_REQUIRES_HOLD_STAGE');
  const ledgerAt = bulk.indexOf('appendIdempotencyRecord_');
  const rowsAt = bulk.indexOf('rowsToWrite.push(');
  assert.ok(shortageAt > 0, 'shortage race rejection must exist');
  assert.ok(ledgerAt > shortageAt, 'shortage must be rejected before a ledger claim');
  assert.ok(rowsAt > shortageAt, 'shortage must be rejected before transaction row staging');
  assert.match(bulk.slice(shortageAt - 300, shortageAt + 900), /writeOccurred:\s*false/);
  assert.match(bulk.slice(shortageAt - 300, shortageAt + 1200), /continue;/);
  assert.doesNotMatch(bulk, /finalQty\s*=\s*0/);
  assert.ok(bulk.includes('sendErrorEmailWithCooldown('), 'stock-race fallback must notify through the existing cooldown path');
});

test('existing Apps Script dispatchers still route to the same public function names', () => {
  const doPost = codeGs.slice(codeGs.indexOf('function doPost('), codeGs.indexOf('\nfunction doGet('));
  const doGet = codeGs.slice(codeGs.indexOf('function doGet('), codeGs.indexOf('\nfunction ', codeGs.indexOf('function doGet(') + 20));
  assert.match(doPost, /case "stageHoldFromPreflight":\s*return jsonResponse\(stageHoldFromPreflight_\(body\)\)/);
  assert.match(doPost, /case "bulkTransaction":\s*return jsonResponse\(bulkTransaction\(body\)\)/);
  assert.match(doGet, /case "getDashboardData":\s*return jsonResponse\(withSourceReadAt_\(getDashboardData\(\)\)\)/);
  assert.match(doPost, /case "getMutationRecommendations":\s*return jsonResponse\(withSourceReadAt_\(getMutationRecommendations_\(body\)\)\)/);
});
