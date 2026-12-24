import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const input = read('src/pages/InputPage.jsx');
const api = read('src/data/api.js');
const syncPage = read('src/pages/SyncQueuePage.jsx');
const codeGs = read('Code.gs');
const holdDashboard = read('src/components/MutationHistoryDashboard.jsx');

function extract(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, `missing marker: ${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(end > start, `missing end marker: ${endMarker}`);
  return source.slice(start, end);
}

test('Input stages a manual HOLD with the original full quantity and removes it only after verified event read-back', () => {
  const handler = extract(input, 'const handleMoveToHold = async', 'const handleSubmit = async');
  assert.match(handler, /stageHoldFromPreflight/);
  assert.match(handler, /qty,\s*tanggal,\s*clientItemId:\s*id/);
  assert.match(handler, /readBack\?\.matched\s*===\s*true/);
  assert.match(handler, /mainSheetWrite\s*===\s*false/);
  assert.match(handler, /const latestCart = Array\.isArray\(draftSnapshotRef\.current\?\.cart\)/);
  assert.match(handler, /const remaining = latestCart\.filter/);
  assert.match(handler, /setCart\(remaining\)/);
  assert.match(input, /Sisa stok/);
  assert.match(input, /Pindahkan ke HOLD/);
});

test('Input sends only clean positive-quantity rows and hands off with one-shot autoSend', () => {
  const handler = extract(input, 'const handleSubmit = async', '  return (');
  assert.match(handler, /stockCatalogEntity\s*===?\s*entity|stockCatalogEntity\s*!==\s*entity/);
  assert.match(handler, /autoSend:\s*true/);
  assert.match(handler, /onNavigate\?\.\('sync'\)/);
  assert.doesNotMatch(handler, /preflightHoldMutationBatch|stageHoldFromPreflight/);
  assert.match(handler, /Number\(item\.qty\)\s*>\s*0/);
  assert.match(handler, /HOLD/);
});

test('Stock-race rows cannot be blindly retried and require explicit live-stock resolution', () => {
  const retry = extract(syncPage, 'const handleRetryItem = useCallback(async (row) => {', 'const handleMarkSuccess');
  assert.match(retry, /queueStatus.*NEEDS_ATTENTION/);
  assert.ok(retry.indexOf('NEEDS_ATTENTION') >= 0 && retry.indexOf('NEEDS_ATTENTION') < retry.indexOf('syncPendingQueue'));
  const resolve = extract(syncPage, 'const handleStageManualHold = useCallback', 'const handleManualResolve = useCallback');
  assert.match(resolve, /fetchStock\('ALL', \{ allowDemo: false \}\)/);
  assert.match(resolve, /stageHoldFromPreflight/);
  assert.match(resolve, /readBack\?\.matched\s*===\s*true/);
  assert.match(resolve, /mainSheetWrite\s*!==\s*false/);
  assert.match(resolve, /removePendingByClientIds\(\[id\]\)/);
  assert.match(resolve, /syncPendingQueue\(\{ clientItemIds: \[id\] \}\)/);
  assert.match(syncPage, /Periksa Stok · HOLD jika kurang/);
});

test('Sync consumes auto-send and has no second classification or HOLD routing stage', () => {
  assert.match(syncPage, /claimPendingAutoSend/);
  assert.match(syncPage, /addEventListener\('gudangai-queue-changed'/);
  assert.match(syncPage, /addEventListener\('online'/);
  assert.match(syncPage, /syncPendingQueue\(\{\s*clientItemIds:\s*ids\s*\}\)/);
  assert.doesNotMatch(syncPage, /classifyOnly|commitReadyOnly|Klasifikasikan antrean terlebih dahulu/);
  const sync = extract(api, 'export async function syncPendingQueue', 'const HISTORY_KEY');
  assert.doesNotMatch(sync, /preflightAndStageHolds|stageHoldFromPreflight|classifyOnly|commitReadyOnly/);
  assert.match(sync, /submitItems\(group\.type, group\.entity, routingItems/);
  assert.match(sync, /verifyPendingItem\(source\)/);
});

test('Outbox auto-send marker is consumed once and bulk chunks remain bounded and sequential', () => {
  assert.match(api, /export async function claimPendingAutoSend\(/);
  assert.match(api, /completePendingAutoSend/);
  assert.match(api, /autoSendRequested:\s*false/);
  assert.match(api, /AUTO_SEND_CLAIM_TTL_MS/);
  assert.match(api, /releasePendingAutoSend/);
  assert.match(api, /let BATCH_CHUNK_SIZE = 25/);
  assert.match(api, /Math\.min\(50/);
  const submit = extract(api, 'async function submitItems(', '\nexport async function');
  assert.match(api, /Number\.isFinite\(qty\) \|\| qty <= 0/);
  assert.match(api, /STOCK_SHORTAGE_REQUIRES_HOLD_STAGE/);
  assert.match(submit, /for \(let i = 0; i < listSafe.length; i \+= BATCH_CHUNK_SIZE\)/);
  assert.match(submit, /const dirtyItems = originalList\.filter/);
  assert.match(submit, /qty <= 0 \|\| hasHoldMarker/);
  const retry = extract(api, 'export async function retryUnwrittenPendingItem', 'export async function submitPO');
  assert.doesNotMatch(retry, /preflightAndStageHolds|stageHoldFromPreflight/);
  assert.match(api, /STOCK_SHORTAGE_REQUIRES_HOLD_STAGE/);
  assert.match(retry, /MANUAL_HOLD_REVIEW_REQUIRED/);
  assert.match(retry, /UNEXPECTED_HOLD_FROM_CLEAN_BULK/);
  assert.doesNotMatch(retry, /qty:\s*isHold\s*\?\s*0/);
  assert.match(sync, /Server mengembalikan status HOLD/);
  assert.match(sync, /const stockShortageIds = new Set\(\)/);
  assert.match(sync, /resultCode === 'STOCK_SHORTAGE_REQUIRES_HOLD_STAGE'/);
  assert.match(sync, /preflightBlocked: preflightPendingIds\.has\(id\) \? stockShortageIds\.has\(id\)/);
});


test('Dedicated HOLD page lists both paired and independent HOLD lanes', () => {
  const start = holdDashboard.indexOf("if (view === 'hold')");
  const end = holdDashboard.indexOf("<MutasiHoldRiwayatPanel", start);
  assert.ok(start >= 0 && end > start);
  const view = holdDashboard.slice(start, end);
  assert.match(view, /Antrean HOLD/);
  assert.doesNotMatch(view, /laneFilter="holdIndependen"/);
  assert.match(view, /Semua item HOLD ditampilkan/);
});

test('Backend rejects zero quantity and keeps shortage writes out of the main transaction sheet', () => {
  const validation = extract(codeGs, 'function validateTransactionRequest_(', '\n\n\n');
  assert.match(validation, /qty\s*<=\s*0/);
  assert.match(validation, /HOLD_MARKER_NOT_ALLOWED/);
  const bulkStart = codeGs.lastIndexOf('bulkTransaction = function bulkTransactionAppendOnly');
  assert.ok(bulkStart >= 0, 'append-only bulk writer must remain active');
  const bulk = codeGs.slice(bulkStart);
  assert.match(bulk, /STOCK_SHORTAGE_REQUIRES_HOLD_STAGE/);
  assert.match(bulk, /writeOccurred:\s*false/);
  const holdStart = codeGs.lastIndexOf('stageHoldFromPreflight_ = function stageHoldFromPreflightAppendOnly');
  assert.ok(holdStart >= 0, 'append-only HOLD stage must remain active');
  const hold = codeGs.slice(holdStart, holdStart + 12000);
  assert.match(hold, /mainSheetWrite:false/);
  assert.match(hold, /qtyTarget:qty/);
});

test('Sync exposes an explicit full-quantity manual HOLD recovery for stock-race rows', () => {
  const handler = extract(syncPage, 'const handleStageManualHold = useCallback', 'const handleManualResolve = useCallback');
  assert.match(handler, /status !== 'NEEDS_ATTENTION'/);
  assert.match(handler, /row\?\.preflightBlocked !== true/);
  assert.match(handler, /fetchStock\('ALL', \{ allowDemo: false \}\)/);
  assert.match(handler, /callBackendAction\('stageHoldFromPreflight'/);
  assert.match(handler, /qty,\s*tanggal:\s*row\.tanggal,\s*clientItemId:\s*id/);
  assert.match(handler, /readBack\?\.matched !== true/);
  assert.match(handler, /mainSheetWrite !== false/);
  assert.match(handler, /removePendingByClientIds\(\[id\]\)/);
  assert.match(syncPage, /onStageManualHold=\{handleStageManualHold\}/);
  assert.match(syncPage, /Pindahkan seluruh qty ke HOLD/);
  assert.doesNotMatch(handler, /stageAgentMutationDraft|recordMutationHistory/,
    'Manual HOLD recovery must not be confused with a Supabase Mutasi draft.');
});
