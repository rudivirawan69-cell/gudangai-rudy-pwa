import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');
const api = readFileSync(new URL('../src/data/api.js', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../worker.js', import.meta.url), 'utf8');

test('Apps Script reports 6.8.5 build while preserving the PWA compatibility version', () => {
  assert.match(code, /const BACKEND_BUILD = "6\.8\.5\+PAIRED-MUTATION\+RETRY-HARDENED"/);
  assert.match(code, /const BACKEND_VERSION = "6\.6\.6\+HOLD-SIMPLE\+AGENT-KNOWLEDGE"/);
  assert.match(code, /const BULK_MAX_ITEMS = 15/);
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
  assert.match(code, /const safeEmptyReservation = priorRead && priorRead\.rowEmpty === true/);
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
});

test('Cloudflare Front gateway allows the authenticated paired-mutation action', () => {
  assert.match(worker, /'executePairedMutation'/);
  assert.match(worker, /const FRONT_WRITE_ACTIONS = new Set\(\[/);
});
