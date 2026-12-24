import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const codeGs = readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../worker.js', import.meta.url), 'utf8');
const inputPage = readFileSync(new URL('../src/pages/InputPage.jsx', import.meta.url), 'utf8');
const api = readFileSync(new URL('../src/data/api.js', import.meta.url), 'utf8');
const holdSyncPreflight = readFileSync(new URL('../src/data/holdSyncPreflight.js', import.meta.url), 'utf8');
const syncPage = readFileSync(new URL('../src/pages/SyncQueuePage.jsx', import.meta.url), 'utf8');
const holdPanel = readFileSync(new URL('../src/components/MutasiHoldRiwayatPanel.jsx', import.meta.url), 'utf8');
const holdApi = readFileSync(new URL('../src/data/holdMutationApi.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const nav = readFileSync(new URL('../src/components/CurvedMenu.jsx', import.meta.url), 'utf8');
const mutationDashboard = readFileSync(new URL('../src/components/MutationHistoryDashboard.jsx', import.meta.url), 'utf8');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `missing function ${name}`);
  const end = source.indexOf('\nfunction ', start + 10);
  return source.slice(start, end < 0 ? source.length : end);
}

function loadResolver() {
  const sandbox = {};
  vm.runInNewContext(
    `${extractFunction(codeGs, 'resolveMutationEntityFromCode_')};
     ${extractFunction(codeGs, 'isPureMutationPairCode_')};
     globalThis.resolveEntity = resolveMutationEntityFromCode_;
     globalThis.isPurePair = isPureMutationPairCode_;`,
    sandbox
  );
  return sandbox;
}

test('entity resolver accepts CV/BBCV and PT/BBPT/WK/MM prefixes', () => {
  const resolver = loadResolver();
  assert.equal(resolver.resolveEntity('CV-1'), 'CV');
  assert.equal(resolver.resolveEntity('BBCV-1'), 'CV');
  assert.equal(resolver.resolveEntity('PT-1'), 'PT');
  assert.equal(resolver.resolveEntity('BBPT-1'), 'PT');
  assert.equal(resolver.resolveEntity('WK-1'), 'PT');
  assert.equal(resolver.resolveEntity('MM-1'), 'PT');
  assert.equal(resolver.resolveEntity('UNKNOWN-1'), '');
  assert.equal(resolver.isPurePair('CV-1', 'WK-1'), true);
  assert.equal(resolver.isPurePair('MM-1', 'PT-2'), false);
});

test('preflight classifies exact stock and official H:I pairs into three lanes', () => {
  const fn = extractFunction(codeGs, 'preflightHoldMutationBatch_');
  const stocks = {
    'CV|CV-CLEAN': 10,
    'PT|WK-PAIR': 2,
    'PT|MM-INDEPENDENT': 1,
    'CV|CV-EXISTING': 100,
  };
  const sandbox = {
    BULK_MAX_ITEMS: 50,
    getSS: () => ({}),
    readPairedCodesFromCombinedSheet_: () => ({
      success: true,
      partnerByCode: { 'WK-PAIR': 'CV-PAIR', 'CV-PAIR': 'WK-PAIR' },
    }),
    getLatestHoldMutationStates_: () => ({ byRefId: { 'HOLD-EXISTING': { holdId: 'HOLD-EXISTING', refId: 'HOLD-EXISTING', status: 'OPEN', sisaQty: 2 } } }),
    resolveMutationEntityFromCode_: loadResolver().resolveEntity,
    getStockByCode: (kode, entitas) => ({
      success: true, stockAkhir: stocks[`${entitas}|${kode}`], nama: kode, satuan: 'Pack',
    }),
  };
  vm.runInNewContext(`${fn}; globalThis.preflight = preflightHoldMutationBatch_;`, sandbox);
  const result = sandbox.preflight({ items: [
    { kode: 'CV-CLEAN', qty: 5, entitas: 'CV' },
    { kode: 'WK-PAIR', qty: 5, entitas: 'PT' },
    { kode: 'MM-INDEPENDENT', qty: 4, entitas: 'PT' },
    { kode: 'CV-EXISTING', qty: 2, entitas: 'CV', refId: 'HOLD-EXISTING' },
  ] });
  assert.equal(result.success, true);
  assert.equal(result.maxChunk, 50);
  assert.deepEqual(Array.from(result.bersih, (x) => x.kode), ['CV-CLEAN']);
  assert.deepEqual(Array.from(result.holdMutasi, (x) => x.partnerCode), ['CV-PAIR']);
  assert.equal(result.holdMutasi[0].partnerEntity, 'CV');
  assert.deepEqual(Array.from(result.holdIndependen, (x) => x.kode), ['MM-INDEPENDENT', 'CV-EXISTING']);
  assert.equal(result.holdIndependen[1].holdId, 'HOLD-EXISTING');
  assert.equal(result.counts.rejected, 0);
});

test('preflight rejects null or missing live stock instead of creating a HOLD from an unverifiable snapshot', () => {
  const fn = extractFunction(codeGs, 'preflightHoldMutationBatch_');
  const sandbox = {
    BULK_MAX_ITEMS: 50,
    getSS: () => ({}),
    readPairedCodesFromCombinedSheet_: () => ({ success: true, partnerByCode: {} }),
    getLatestHoldMutationStates_: () => ({ byRefId: {} }),
    resolveMutationEntityFromCode_: loadResolver().resolveEntity,
    getStockByCode: () => ({ success: true, stockAkhir: null }),
  };
  vm.runInNewContext(`${fn}; globalThis.preflight = preflightHoldMutationBatch_;`, sandbox);
  const result = sandbox.preflight({ items: [{ kode: 'CV-NULL', qty: 1, entitas: 'CV' }] });
  assert.equal(result.success, true);
  assert.equal(result.rejected[0].code, 'LIVE_STOCK_INVALID');
  assert.equal(result.holdIndependen.length, 0);
  assert.equal(result.bersih.length, 0);
});

test('active HOLD queue separates paired WK codes from independent MM codes', () => {
  const fn = extractFunction(codeGs, 'getActiveHoldMutationQueue_');
  const sandbox = {
    HOLD_CHUNK_SIZE: 50,
    HOLD_MUTASI_SHEET_NAME: 'Riwayat Mutasi HOLD',
    getSS: () => ({}),
    getLatestHoldMutationStates_: () => ({
      byRefId: {
        'HOLD-PAIR': { refId: 'HOLD-PAIR', holdId: 'HOLD-PAIR', status: 'OPEN', direction: 'PT WK-PAIR', timestamp: '2026-12-21', sisaQty: 2 },
        'HOLD-INDEPENDENT': { refId: 'HOLD-INDEPENDENT', holdId: 'HOLD-INDEPENDENT', status: 'OPEN', direction: 'PT MM-INDEPENDENT', timestamp: '2026-12-21', sisaQty: 3 },
      },
    }),
    readPairedCodesFromCombinedSheet_: () => ({ success: true, partnerByCode: { 'WK-PAIR': 'CV-PAIR' } }),
    resolveMutationEntityFromCode_: loadResolver().resolveEntity,
    splitIntoChunks_: (items) => [items],
  };
  vm.runInNewContext(`${fn}; globalThis.getQueue = getActiveHoldMutationQueue_;`, sandbox);
  const result = sandbox.getQueue({});
  assert.equal(result.success, true);
  const paired = result.items.find((item) => item.holdId === 'HOLD-PAIR');
  const independent = result.items.find((item) => item.holdId === 'HOLD-INDEPENDENT');
  assert.equal(paired.holdLane, 'holdMutasi');
  assert.equal(paired.partnerCode, 'CV-PAIR');
  assert.equal(paired.kode, 'WK-PAIR');
  assert.equal(independent.holdLane, 'holdIndependen');
  assert.equal(independent.kode, 'MM-INDEPENDENT');
  const pairedOnly = sandbox.getQueue({ lane: 'holdMutasi' });
  const independentOnly = sandbox.getQueue({ lane: 'holdIndependen' });
  assert.deepEqual(Array.from(pairedOnly.items, (item) => item.holdId), ['HOLD-PAIR']);
  assert.deepEqual(Array.from(independentOnly.items, (item) => item.holdId), ['HOLD-INDEPENDENT']);
});

test('preflight is a read-only contract and does not apply gramasi or prefix blocklists', () => {
  const fn = extractFunction(codeGs, 'preflightHoldMutationBatch_');
  assert.match(fn, /readPairedCodesFromCombinedSheet_/);
  assert.match(fn, /getStockByCode\(kode, entitas\)/);
  assert.doesNotMatch(fn, /setValues|appendRow|insertSheet|deleteRow|setValue/);
  assert.doesNotMatch(fn, /getPairedBlockReason_|gramasi|surplus|stockAman/);
  assert.match(extractFunction(codeGs, 'getPairedBlockReason_'), /return ""/);
  assert.doesNotMatch(codeGs, /BLOCKED_NON_PURE_PREFIX/);
});

test('HOLD stage and independent completion use lock, idempotency, stock revalidation and read-back', () => {
  const stage = extractFunction(codeGs, 'stageHoldFromPreflight_');
  const complete = extractFunction(codeGs, 'completeHoldIndependent_');
  assert.match(stage, /LockService\.getScriptLock\(\)/);
  assert.match(stage, /forceHoldOnly: true/);
  assert.match(stage, /HOLD_OPEN/);
  assert.match(stage, /readBack\.matched/);
  assert.match(complete, /LockService\.getScriptLock\(\)/);
  assert.match(complete, /findIdempotencyRecord_/);
  assert.match(complete, /getStockByCode\(kode, entitas\)/);
  assert.match(complete, /addTransaction\(/);
  assert.match(complete, /HOLD_REALIZED/);
  assert.match(complete, /findHoldMutationEventById_/);
  assert.match(complete, /getLatestHoldMutationStates_/);
  assert.match(complete, /pairedNow\.partnerByCode\[kode\]/);
  assert.doesNotMatch(complete, /releaseHold_\(/);
});

test('front Worker allows POST read-only preflight and guards both HOLD writes by writer allowlist', () => {
  assert.match(worker, /FRONT_HOLD_POST_READ_ACTIONS = new Set\(\['preflightHoldMutationBatch'\]\)/);
  assert.match(worker, /completeHoldIndependent/);
  assert.match(worker, /stageHoldFromPreflight/);
  assert.match(worker, /FRONT_WRITE_ACTIONS\.has\(action\)/);
  assert.match(worker, /allowedWriterIds/);
  const backStart = worker.indexOf('async function handleBackApi');
  const backEnd = worker.indexOf('\n}', backStart);
  const backHandler = backStart >= 0 ? worker.slice(backStart, backEnd < 0 ? worker.length : backEnd) : '';
  assert.doesNotMatch(backHandler, /preflightHoldMutationBatch|stageHoldFromPreflight|completeHoldIndependent/);
});

test('Input persists the complete transaction and always hands off to Sync without doing HOLD work', () => {
  const handleSubmitStart = inputPage.indexOf('const handleSubmit = async () => {');
  const handleSubmitEnd = inputPage.indexOf('  return (', handleSubmitStart);
  const handleSubmit = inputPage.slice(handleSubmitStart, handleSubmitEnd);
  assert.ok(handleSubmitStart >= 0 && handleSubmitEnd > handleSubmitStart);
  assert.doesNotMatch(handleSubmit, /preflightHoldMutationBatch|stageHoldFromPreflight/);
  assert.match(handleSubmit, /stagePendingTransaction\(\{[^}]*items, status: 'PENDING_REVIEW', autoSend: true/s);
  assert.doesNotMatch(handleSubmit, /cleanItems|holdMutasiCount|holdIndependenCount|setTimeout/);
  assert.match(handleSubmit, /onNavigate\?\.\('sync'\)/);
  assert.ok(handleSubmit.indexOf('await stagePendingTransaction') < handleSubmit.indexOf("onNavigate?.('sync')"));
});

test('Sync owns live preflight, stages HOLD lanes, and submits only clean rows', () => {
  const syncStart = api.indexOf('export async function syncPendingQueue');
  const syncEnd = api.indexOf('const HISTORY_KEY', syncStart);
  const sync = api.slice(syncStart, syncEnd);
  const preflightAt = sync.indexOf('preflightAndStageHolds');
  const holdStageAt = sync.indexOf("action === 'stageHoldFromPreflight'");
  const cleanRouteAt = sync.indexOf('routingItems = classified.cleanItems');
  const submitAt = sync.indexOf('submitItems(group.type, group.entity, routingItems');
  assert.ok(syncStart >= 0 && syncEnd > syncStart);
  assert.ok(preflightAt >= 0 && holdStageAt > preflightAt);
  assert.ok(cleanRouteAt > holdStageAt && submitAt > cleanRouteAt);
  assert.match(sync, /const pairedGroups = new Map\(\)/);
  assert.match(sync, /await executePairedMutation\(/);
  assert.match(sync, /verifyPendingItem\(source\)/);
  assert.match(sync, /verifyPendingItem\(target\)/);
  assert.match(sync, /markPairedMutationSideApplied\(/);
  assert.match(sync, /regularItems = \(entry\.items \|\| \[\]\)\.filter\(\(item\) => !\(entry\.pairedMutationId \|\| item\.pairedMutationId\)\)/);
  assert.match(sync, /selectedPairIds/);
  assert.match(holdSyncPreflight, /PREFLIGHT_CLASSIFICATION_INCOMPLETE/);
  assert.match(sync, /Status transaksi belum pasti/);
  assert.doesNotMatch(sync, /unmarkAppliedMany\(\[id\]\)/);
  assert.match(sync, /confirmedHoldIds\.add\(id\)/);
  assert.match(sync, /preflightPendingIds\.add\(id\)/);
  assert.match(sync, /queueStatus: preflightPendingIds\.has\(id\) \? 'NEEDS_ATTENTION' : 'PENDING_VERIFY'/);
  assert.match(holdSyncPreflight, /result\.readBack\?\.matched === true/);
  assert.match(holdSyncPreflight, /onHoldStagePending/);
  assert.match(sync, /if \(!routingItems\.length\) continue/);
  assert.doesNotMatch(sync, /submitItems\(group\.type, group\.entity, items,/);
});

test('operator-selected mutation quantity is persisted without stock-minimum or gramasi gates', () => {
  const submitStart = inputPage.indexOf('const submitMutationDraft = async () => {');
  const submitEnd = inputPage.indexOf('  return (', submitStart);
  const submit = inputPage.slice(submitStart, submitEnd);
  assert.ok(submitStart >= 0 && submitEnd > submitStart);
  assert.match(submit, /const quantity = Number\(sourceRow\?\.qty\)/);
  assert.match(submit, /updateAgentMutationDraftQuantity\(/);
  assert.match(submit, /expectedUpdatedAt: draft\.updated_at/);
  assert.doesNotMatch(submit, /liveSourceMinimum|liveTargetMinimum|sourceSize|targetSize|sourceName|targetName/);
  assert.match(submit, /Number\.isFinite\(liveSourceBalance\)/);
  assert.match(inputPage, /field === 'qty' \? \{ \.\.\.row, qty: value \}/);
});

test('Sync result exposes direct destinations for both HOLD lanes', () => {
  assert.match(api, /holdMutasiCount: confirmedHoldMutasiIds\.size \+ readBackHoldMutasiCount/);
  assert.match(api, /holdIndependenCount: confirmedHoldIndependentIds\.size \+ readBackHoldIndependenCount/);
  assert.match(syncPage, /result\.holdMutasiCount > 0/);
  assert.match(syncPage, /onNavigate\?\.\('mutasi'\)/);
  assert.match(syncPage, /result\.holdIndependenCount > 0/);
  assert.match(syncPage, /onNavigate\?\.\('hold'\)/);
});

test('manual retry requires exact NOT_WRITTEN read-back and returns to classification before any write', () => {
  const start = syncPage.indexOf('const handleRetryItem = useCallback(async (row) => {');
  const end = syncPage.indexOf('const handleMarkSuccess', start);
  const handler = syncPage.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(handler, /verifyPendingItem\(row\)/);
  assert.match(handler, /confirmedNotWritten === true/);
  assert.match(handler, /updatePendingItemStates\(\[id\], 'PENDING_REVIEW'/);
  assert.match(handler, /syncPendingQueue\(\{ clientItemIds: \[id\], classifyOnly: true \}\)/);
  assert.doesNotMatch(handler, /retryUnwrittenPendingItem|syncPendingQueue\(\{ clientItemIds: \[String\(row\.clientItemId\)\] \}\)/);
});

test('dedicated HOLD and Mutasi routes filter their own active queues', () => {
  assert.match(app, /case 'mutasi': page = <MutationHistoryDashboard .*view="mutasi"/);
  assert.match(app, /case 'hold': page = <MutationHistoryDashboard .*view="hold"/);
  assert.match(nav, /\{ id: 'hold', label: 'HOLD'/);
  assert.match(mutationDashboard, /view === 'hold'/);
  assert.match(mutationDashboard, /laneFilter="holdIndependen"/);
  assert.match(mutationDashboard, /laneFilter="holdMutasi"/);
});

test('independent HOLD action has stable idempotency and preserves ambiguous read-back before retry', () => {
  assert.match(holdPanel, /stableHoldIdempotencyKey\(holdId\)/);
  assert.match(holdPanel, /api\.getHistory\(\{ holdId, page: 1, pageSize: 200 \}\)/);
  assert.match(holdPanel, /api\.completeHoldIndependent\(/);
  assert.match(holdPanel, /window\.confirm\(/);
  assert.match(holdApi, /preflightHoldMutationBatch/);
  assert.match(holdApi, /completeHoldIndependent/);
  assert.match(holdApi, /data\.ok === false/);
});

test('HOLD mutation recommendations trust exact H:I pairs without prefix or surplus gates', () => {
  const fn = extractFunction(codeGs, 'getMutationRecommendations_');
  const holdStart = fn.indexOf('// A. Prioritas 1: item HOLD');
  const rebalanceStart = fn.indexOf('// B. Prioritas 2', holdStart);
  assert.ok(holdStart >= 0 && rebalanceStart > holdStart);
  const holdLane = fn.slice(holdStart, rebalanceStart);
  assert.match(holdLane, /paired\.partnerByCode\[targetCode\]/);
  assert.match(holdLane, /qtyDisarankan = rawDonorCode \? qtyNeed : 0/);
  assert.match(holdLane, /requiresOperatorQty: true/);
  assert.doesNotMatch(holdLane, /isPureMutationPairCode_|getPairedBlockReason_|donorMin|donorSurplus|hasDonorMin/);
});


test('Sync classification is a no-main-sheet-write phase and paired mutations are isolated to Mutasi', () => {
  const syncStart = api.indexOf('export async function syncPendingQueue');
  const syncEnd = api.indexOf('const HISTORY_KEY', syncStart);
  const sync = api.slice(syncStart, syncEnd);
  assert.match(sync, /classifyOnly = false/);
  assert.match(sync, /if \(classifyOnly\) \{/);
  assert.match(sync, /readyToSend \+= routingItems/);
  assert.match(sync, /queueStatus: 'READY_TO_SEND'/);
  assert.match(sync, /includePairedMutations = false/);
  assert.match(sync, /commitReadyOnly = false/);
  assert.match(sync, /if \(commitReadyOnly && status !== 'READY_TO_SEND'\) return false/);
  assert.match(sync, /!classifyOnly && !commitReadyOnly && offset < verificationCandidates\.length/);
  assert.match(sync, /if \(paired\) return includePairedMutations && !classifyOnly/);
  assert.match(sync, /if \(!classifyOnly && includePairedMutations\)/);
  assert.match(syncPage, /syncPendingQueue\(\{ classifyOnly: true \}\)/);
  assert.match(syncPage, /syncPendingQueue\(\{ commitReadyOnly: true \}\)/);
  assert.match(syncPage, /confirmedNotWritten === true/);
  assert.match(syncPage, /Klasifikasikan antrean terlebih dahulu/);
  assert.match(syncPage, /Kirim \$\{classification\.readyToSend\} item siap ke Spreadsheet/);
  assert.match(mutationDashboard, /includePairedMutations: true/);
  assert.match(mutationDashboard, /Proses Mutasi CV ↔ PT/);
  assert.match(inputPage, /autoSend: false/);
  assert.match(app, /claimPendingAutoSend/);
  assert.match(app, /syncPendingQueue\(\{ clientItemIds: claimedIds \}\)/);
  assert.match(app, /gudangai-auto-sync-request/);
  assert.match(api, /gudangai-auto-sync-request/);
  assert.match(syncPage, /rows\.filter\(\(r\) => r\.clientItemId && !r\.pairedMutationId\)/);
  assert.match(syncPage, /syncPendingQueue\(\)/);
  assert.doesNotMatch(syncPage, /syncPendingQueue\(\{ classifyOnly: true \}\)/);
  assert.doesNotMatch(syncPage, /syncPendingQueue\(\{ commitReadyOnly: true \}\)/);
  assert.match(syncPage, /disabled=\{syncing \|\| isPairedMutation\}/);
  assert.match(syncPage, /row\.pairedMutationId \|\| bulkRunningRef\.current/);
});

test('retired Mie Asmara Baru SKU is rejected before all transaction writes', () => {
  const marker = 'var __gudangaiValidateTransactionRequestBase_20261223 = validateTransactionRequest_;';
  const start = codeGs.indexOf(marker);
  assert.ok(start >= 0, 'retired SKU guard must be appended to Code.gs');
  const guard = codeGs.slice(start);
  assert.match(guard, /kode === "WK-0013"/);
  assert.match(guard, /SKU_RETIRED_ALIAS/);
  assert.match(guard, /Gunakan kode WK-0019/);
  assert.match(guard, /return __gudangaiValidateTransactionRequestBase_20261223\(tx, options\)/);
  const holdStart = codeGs.lastIndexOf('stageHoldFromPreflight_ = function stageHoldFromPreflightAppendOnly(');
  assert.ok(holdStart >= 0);
  assert.match(codeGs.slice(holdStart, codeGs.indexOf('\\n};', holdStart)), /kode === "WK-0013"/);
});
