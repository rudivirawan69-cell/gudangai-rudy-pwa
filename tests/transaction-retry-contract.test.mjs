import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');
const api = readFileSync(new URL('../src/data/api.js', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../worker.js', import.meta.url), 'utf8');

test('Apps Script reports 6.8.8 build while preserving the PWA compatibility version', () => {
  assert.match(code, /const BACKEND_BUILD = "6\.8\.8\+LOCKED-CHUNK50"/);
  assert.match(code, /const BACKEND_VERSION = "6\.6\.6\+HOLD-SIMPLE\+AGENT-KNOWLEDGE"/);
  assert.match(code, /const BULK_MAX_ITEMS = 50/);
  assert.match(code, /const HOLD_CHUNK_SIZE = 50/);
});

test('read-back exposes NOT_WRITTEN only for a locked, ledger-owned empty row', () => {
  const start = code.indexOf('function getTransactionStatus(body)');
  const end = code.indexOf('function buildStableStockSnapshot_', start);
  assert.ok(start >= 0 && end > start, 'getTransactionStatus function must exist');
  const fn = code.slice(start, end);
  assert.match(fn, /LockService\.getScriptLock\(\)/);
  assert.match(fn, /readBackByRecord_\(rec\)/);
  assert.match(fn, /readBack\.rowEmpty === true/);
  assert.match(fn, /rec\.status !== "APPLIED"/);
  assert.match(fn, /String\(rec\.writeOccurred \|\| ""\)\.toLowerCase\(\) !== "true"/);
  assert.match(fn, /status: "NOT_WRITTEN", code: "READBACK_CONFIRMED_NOT_WRITTEN"/);
  assert.match(fn, /confirmedNotWritten: true/);
});

test('single and bulk retries refuse partial, conflicting, and APPLIED-but-missing rows', () => {
  assert.match(code, /Only a ledger-owned destination row that is verifiably empty can be resumed/);
  assert.match(code, /const safeUnreservedClaim = !ledgerRecord\.dataRow/);
  assert.match(code, /const safeEmptyReservation = \(priorRead && priorRead\.rowEmpty === true \|\| safeUnreservedClaim\)/);
  assert.match(code, /Reconcile every prior identity, including APPLIED/);
  assert.match(code, /priorReadBack && priorReadBack\.rowEmpty === true/);
  assert.match(code, /code: "READBACK_AMBIGUOUS"/);
});

test('PWA retries only after exact identity read-back confirms NOT_WRITTEN', () => {
  assert.match(api, /readBackStatus === 'NOT_WRITTEN'/);
  assert.match(api, /check\?\.confirmedNotWritten === true/);
  assert.match(api, /String\(check\?\.transactionId \|\| ''\) === identity\.transactionId/);
  assert.match(api, /String\(check\?\.nonce \|\| ''\) === identity\.nonce/);
  assert.match(api, /writeSkipped: true/);
  assert.match(api, /const batch = await submitItems\(currentItem\.type \|\| 'barangKeluar'/);
  assert.doesNotMatch(api.slice(api.indexOf('export async function retryUnwrittenPendingItem'), api.indexOf('export async function submitPO')), /submitOneItem\(/);
});

test('Cloudflare Front gateway allows the authenticated paired-mutation action', () => {
  assert.match(worker, /'executePairedMutation'/);
  assert.match(worker, /const FRONT_WRITE_ACTIONS = new Set\(\[/);
});

test('bulk stock snapshot is read only after the shared ScriptLock is acquired', () => {
  const start = code.indexOf('function bulkTransaction(body)');
  const end = code.indexOf('function normalizeEntityGroup_', start);
  assert.ok(start >= 0 && end > start, 'bulkTransaction function must exist');
  const fn = code.slice(start, end);
  const lockAt = fn.indexOf('if (!lock.tryLock(30000))');
  const stockAt = fn.indexOf('var allStock = getAllStock(entitas)');
  assert.ok(lockAt >= 0 && stockAt > lockAt, 'stock must be read inside the locked section');
});

test('bulk retry rejects reused transaction identities with a different payload', () => {
  const start = code.indexOf('function bulkTransaction(body)');
  const end = code.indexOf('function normalizeEntityGroup_', start);
  const fn = code.slice(start, end);
  assert.match(fn, /priorIdentityMatches = identityPayloadMatches_\(prior/);
  assert.match(fn, /code: "IDENTITY_REUSE_CONFLICT"/);
  assert.ok(fn.indexOf('IDENTITY_REUSE_CONFLICT') < fn.indexOf('readBackByRecord_'));
});

test('read-back rejects mixed transactionId and nonce identities', () => {
  const start = code.indexOf('function getTransactionStatus(body)');
  const end = code.indexOf('function buildStableStockSnapshot_', start);
  const fn = code.slice(start, end);
  assert.match(fn, /rec\.transactionId !== transactionId/);
  assert.match(fn, /rec\.nonce !== nonce/);
  assert.match(fn, /code: "IDENTITY_PAIR_MISMATCH"/);
});

test('single transaction reserves its exact sheet row in the ledger before the first write', () => {
  const start = code.indexOf('function addTransaction(');
  const end = code.indexOf('function bulkTransaction(body)', start);
  assert.ok(start >= 0 && end > start, 'addTransaction function must exist');
  const fn = code.slice(start, end);
  const emptyCheck = fn.indexOf('verifyRowStillEmptyPath2(sheet, targetRow)');
  const reserve = fn.indexOf('dataRow: targetRow');
  const firstWrite = fn.indexOf('sheet.getRange(targetRow, 2, 1, 2).setValues');
  assert.ok(emptyCheck >= 0 && reserve > emptyCheck && firstWrite > reserve,
    'ledger row reservation must be persisted after row-empty validation and before the first sheet write');
});

test('single and bulk write attempts are marked ambiguous before setValues can throw', () => {
  const singleStart = code.indexOf('function addTransaction(');
  const singleEnd = code.indexOf('function bulkTransaction(body)', singleStart);
  const single = code.slice(singleStart, singleEnd);
  const singleWrite = single.indexOf('sheet.getRange(targetRow, 2, 1, 2).setValues');
  const singleTouched = single.lastIndexOf('writeTouched = true', singleWrite);
  assert.ok(singleWrite >= 0 && singleTouched >= 0 && singleTouched < singleWrite,
    'single write must be marked potentially written before calling setValues');

  const bulkStart = code.indexOf('function bulkTransaction(body)');
  const bulkEnd = code.indexOf('function normalizeEntityGroup_', bulkStart);
  const bulk = code.slice(bulkStart, bulkEnd);
  const bulkWrite = bulk.indexOf('sheet.getRange(startRow, 2, rowsToWrite.length, 2).setValues');
  const bulkTouched = bulk.lastIndexOf('writeTouched = true', bulkWrite);
  assert.ok(bulkWrite >= 0 && bulkTouched >= 0 && bulkTouched < bulkWrite,
    'bulk write must be marked potentially written before calling setValues');
});

test('send-all retries PENDING_VERIFY through the same fail-closed item retry path', () => {
  const syncStart = api.indexOf('export async function syncPendingQueue');
  const syncEnd = api.indexOf('const HISTORY_KEY', syncStart);
  const sync = api.slice(syncStart, syncEnd);
  assert.match(sync, /batch\.map\(\(item\) => retryUnwrittenPendingItem\(item\)\)/);
  assert.doesNotMatch(sync, /batch\.map\(\(item\) => resolvePendingItem\(item\)\)/);
});

test('paired retry updates Supabase execution state before removing the queue item', () => {
  const retryStart = api.indexOf('export async function retryUnwrittenPendingItem');
  const retryEnd = api.indexOf('export async function submitPO', retryStart);
  const retry = api.slice(retryStart, retryEnd);
  const ledgerUpdate = retry.indexOf('markPairedMutationSideApplied(currentItem, res.readBack)');
  const remove = retry.lastIndexOf('removePendingByClientIds([currentItem.clientItemId])');
  assert.ok(ledgerUpdate >= 0 && remove > ledgerUpdate);
  const page = readFileSync(new URL('../src/pages/SyncQueuePage.jsx', import.meta.url), 'utf8');
  assert.match(page, /pairedMutationId: it\.pairedMutationId \|\| entry\.pairedMutationId/);
});

test('unreserved bulk ledger claims are safely classified as not written', () => {
  const start = code.indexOf('function readBackByRecord_(rec)');
  const end = code.indexOf('function reconcileBatch_', start);
  assert.ok(start >= 0 && end > start, 'readBackByRecord_ helper must exist');
  const fn = code.slice(start, end);
  assert.match(fn, /rec\.operation === "bulkTransaction"/);
  assert.match(fn, /Batch claim/);
  assert.match(fn, /rowEmpty: true/);
  assert.match(fn, /unreserved: true/);
});
