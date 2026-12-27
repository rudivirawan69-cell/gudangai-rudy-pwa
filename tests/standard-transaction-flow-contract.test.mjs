import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const api = read('src/data/api.js');
const app = read('src/App.jsx');
const nav = read('src/components/CurvedMenu.jsx');
const input = read('src/pages/InputPage.jsx');
const syncPage = read('src/pages/SyncQueuePage.jsx');
const backWarehouse = read('src/warehouse/BackWarehouseApp.jsx');
const assistant = read('src/pages/AIAssistantPage.jsx');
const themeHook = read('src/hooks/useTheme.jsx');
const themeTokens = read('src/theme-tokens.css');
const uiuxSkill = read('.agents/skills/ui-ux-pro-max/SKILL.md');

function section(source, startToken, endToken) {
  const start = source.indexOf(startToken);
  assert.ok(start >= 0, `missing section start: ${startToken}`);
  const end = source.indexOf(endToken, start + startToken.length);
  assert.ok(end > start, `missing section end: ${endToken}`);
  return source.slice(start, end);
}

test('normal queue bypasses HOLD preflight and keeps paired ledger execution explicitly opt-in', () => {
  const sync = section(api, 'export async function syncPendingQueue', 'const HISTORY_KEY');
  assert.doesNotMatch(sync, /preflightAndStageHolds|stageHoldFromPreflight/);
  assert.match(sync, /includePairedMutations = false/);
  assert.match(sync, /if \(paired\) return includePairedMutations && !classifyOnly/);
  assert.match(sync, /if \(!classifyOnly && includePairedMutations\)/);
  assert.match(sync, /submitItems\(group\.type, group\.entity, routingItems/);
});

test('normal transaction path preserves per-item partial results and queues only failed or unreturned IDs', () => {
  const submit = section(api, 'async function submitItems(', 'export async function submitBarangMasuk');
  assert.match(submit, /submitBatchChunk\(action, entity, chunk, tanggal\)/);
  assert.match(submit, /failedIds/);
  assert.match(submit, /queueItems/);
  assert.match(submit, /partial: totalSuccess > 0 && totalSuccess < originalList\.length/);
  assert.match(submit, /verifyPendingItem\(/);
});

test('unknown write outcomes are read back and never resent without exact NOT_WRITTEN proof', () => {
  const retry = section(api, 'export async function retryUnwrittenPendingItem', 'export async function submitPO');
  const readBack = retry.indexOf('const check = await verifyPendingItem(currentItem)');
  const gate = retry.indexOf('check?.confirmedNotWritten === true');
  const write = retry.indexOf('submitItems(currentItem.type');
  assert.ok(readBack >= 0 && gate > readBack && write > gate);
  assert.match(retry, /check\?\.readBack\?\.matched === false/);
  assert.match(retry, /String\(check\?\.transactionId \|\| ''\) === identity\.transactionId/);
  assert.match(retry, /String\(check\?\.nonce \|\| ''\) === identity\.nonce/);
  assert.doesNotMatch(retry, /preflightAndStageHolds|stageHoldFromPreflight/);
});

test('HOLD and Mutasi are not registered as operator routes or main navigation entries', () => {
  assert.doesNotMatch(app, /MutationHistoryDashboard|case ['"]hold['"]|case ['"]mutasi['"]/);
  assert.doesNotMatch(nav, /id: ['"]hold['"]|id: ['"]mutasi['"]|label: ['"]HOLD['"]|label: ['"]Mutasi['"]/);
});

test('Input, Sync, Gudang Belakang, and Rubee do not expose retired HOLD/Mutasi UI', () => {
  assert.match(input, /const HOLD_MUTATION_UI_ENABLED = false/);
  assert.match(syncPage, /const HOLD_MUTATION_UI_ENABLED = false/);
  assert.match(input, /HOLD_MUTATION_UI_ENABLED &&/);
  assert.match(syncPage, /HOLD_MUTATION_UI_ENABLED &&/);
  const visibleQueue = section(syncPage, 'function flattenQueue', 'function summarizeRows');
  assert.match(visibleQueue, /entry\.pairedMutationId \|\| it\.pairedMutationId/);
  assert.match(visibleQueue, /\['HOLD', 'HOLD_STAGING'\]/);
  assert.doesNotMatch(backWarehouse, /buildMutationRecommendations|Notifikasi Mutasi CV|recommendationOpen/);
  assert.doesNotMatch(assistant, /id: 'mutation'/);
});

test('retains all three theme modes and the repository UI/UX Pro Max skill', () => {
  assert.match(themeHook, /THEME_IDS = \['soft_light', 'deep_ocean', 'graphite_titanium'\]/);
  assert.match(themeHook, /label: 'Soft Light'/);
  assert.match(themeHook, /label: 'Deep Ocean'/);
  assert.match(themeHook, /label: 'Graphite Titanium'/);
  assert.match(themeTokens, /data-theme="soft_light"/);
  assert.match(themeTokens, /data-theme="deep_ocean"/);
  assert.match(themeTokens, /data-theme="graphite_titanium"/);
  assert.match(uiuxSkill, /name: ui-ux-pro-max/);
  assert.match(uiuxSkill, /Accessibility/);
  assert.match(uiuxSkill, /Layout & Responsive/);
});
