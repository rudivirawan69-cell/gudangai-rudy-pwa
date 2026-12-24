import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const input = read('../src/pages/InputPage.jsx');
const api = read('../src/data/api.js');
const syncPage = read('../src/pages/SyncQueuePage.jsx');
const mutationPage = read('../src/components/MutationHistoryDashboard.jsx');
const codeGs = read('../Code.gs');
const packageJson = JSON.parse(read('../package.json'));

function section(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, 'section markers must exist: ' + startMarker);
  return source.slice(start, end);
}

test('Input exposes live stock and an explicit full-line HOLD action', () => {
  assert.match(input, /handleMoveToHold/);
  assert.match(input, /stageHoldFromPreflight/);
  assert.match(input, /Pindah ke HOLD/);
  assert.match(input, /onMoveToHold/);
  assert.match(input, /availableQty|stockAkhir|sisaStok/);
  assert.match(input, /qty:\s*Number\(item\.qty\)/);
  assert.match(input, /removeCart\(|setCart\(/);
});

test('shortage is all-or-nothing; Input never splits a line into clean and HOLD quantities', () => {
  const holdHandler = section(input, 'const handleMoveToHold', 'const handleSubmit');
  assert.match(holdHandler, /qty:\s*Number\(item\.qty\)/);
  assert.doesNotMatch(holdHandler, /Math\.min|availableQty\s*\+|shortageQty\s*\?/);
  assert.match(input, /qty\s*>\s*availableQty|availableQty\s*<\s*Number\(/);
});

test('KIRIM stages only clean items, requests one-shot auto-send, and navigates to Sync', () => {
  const submit = section(input, 'const handleSubmit', 'return (');
  assert.match(submit, /autoSend:\s*true/);
  assert.match(submit, /onNavigate\?\.\('sync'\)/);
  assert.doesNotMatch(submit, /preflightHoldMutationBatch|stageHoldFromPreflight|preflightAndStageHolds/);
  assert.match(submit, /qty\s*>\s*0/);
});

test('Sync auto-processes a claimed handoff without a second confirmation', () => {
  assert.match(syncPage, /autoSendRequested/);
  assert.match(syncPage, /syncPendingQueue\(/);
  assert.match(syncPage, /bulkRunningRef/);
});

test('normal Sync writer never classifies or stages HOLD; it writes only clean positive rows', () => {
  const sync = section(api, 'export async function syncPendingQueue', 'const HISTORY_KEY');
  assert.doesNotMatch(sync, /preflightAndStageHolds|stageHoldFromPreflight/);
  assert.match(sync, /submitItems\(/);
  assert.match(sync, /clientItemId/);
  assert.match(api, /action:\s*'bulkTransaction'/);
  assert.match(api, /filter\(\(it\)\s*=>\s*it\.kode\s*&&\s*Number\(it\.qty\)\s*>\s*0\)/);
});

test('Mutasi page searches official H:I pairs and executes a direction selected by the operator', () => {
  assert.match(mutationPage, /pairedItems/);
  assert.match(mutationPage, /search/i);
  assert.match(mutationPage, /CV\s*→\s*PT|CV_TO_PT|CV_TO_PT/);
  assert.match(mutationPage, /PT\s*→\s*CV|PT_TO_CV|PT_TO_CV/);
  assert.match(mutationPage, /executePairedMutation/);
  assert.match(codeGs, /readPairedCodesFromCombinedSheet_\(/);
  assert.match(codeGs, /pairedItems/);
  assert.match(codeGs, /stockCV|stokCV|stockPT|stokPT/);
});

test('HOLD page shows both paired and independent lanes', () => {
  assert.match(mutationPage, /view === 'hold'/);
  assert.doesNotMatch(mutationPage, /laneFilter="holdIndependen"/);
});

test('bulkTransaction remains chunked and bounded by verified backend capability', () => {
  assert.match(api, /let BATCH_CHUNK_SIZE\s*=\s*15/);
  assert.match(api, /Math\.min\(50/);
  assert.match(api, /i\s*\+=\s*BATCH_CHUNK_SIZE/);
  assert.match(codeGs, /STOCK_SHORTAGE_REQUIRES_HOLD_STAGE/);
  assert.doesNotMatch(codeGs, /finalQty\s*=\s*0/);
});

test('the test suite includes the manual HOLD and clean bulk contract', () => {
  assert.match(packageJson.scripts.test, /manual-hold-clean-routing-contract\.test\.mjs/);
});
