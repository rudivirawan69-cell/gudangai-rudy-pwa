import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const pdfPath = new URL('../src/data/pdfValidate.js', import.meta.url);
const gsPath = new URL('../Code.gs', import.meta.url);
const inputPath = new URL('../src/pages/InputPage.jsx', import.meta.url);
const validationPath = new URL('../src/pages/ValidasiPage.jsx', import.meta.url);
const pdf = readFileSync(pdfPath, 'utf8');
const gs = readFileSync(gsPath, 'utf8');
const inputPage = readFileSync(inputPath, 'utf8');
const validationPage = readFileSync(validationPath, 'utf8');

const fallbackMatch = pdf.match(/export function applyStockAwareFallback\(rows\)\s*\{([\s\S]*?)\n\}/);
assert.ok(fallbackMatch, 'Missing conservative applyStockAwareFallback(rows)');
const fallback = new Function('rows', fallbackMatch[1]);
const examples = [
  { status: 'matched', kode: 'CV-0001', rawName: 'Ayam Fillet Dada' },
  { status: 'ambiguous', rawName: 'Ayam Negeri', qty: 5 },
  { status: 'unmatched', rawName: 'Nama Tidak Ada Di Master', qty: 3 },
];
assert.deepEqual(fallback(examples), examples);
assert.deepEqual(fallback(null), []);

const ocrGateMatch = pdf.match(/export function shouldOcrPdfPage\(metrics\)\s*\{([\s\S]*?)\n\}/);
assert.ok(ocrGateMatch, 'Missing page-aware PDF OCR gate');
const shouldOcrPdfPage = new Function('metrics', ocrGateMatch[1]);
assert.equal(shouldOcrPdfPage({ lineCount: 22, hasNumericText: true, candidateCount: 16, numericLineCount: 19 }), false);
assert.equal(shouldOcrPdfPage({ lineCount: 25, hasNumericText: true, candidateCount: 4, numericLineCount: 18 }), true);
assert.equal(shouldOcrPdfPage({ lineCount: 1, hasNumericText: false, candidateCount: 0, numericLineCount: 0 }), true);
assert.match(pdf, /lineCount:\s*lines\.length/);
assert.match(pdf, /filter\(\(page\)\s*=>\s*shouldOcrPdfPage\(page\)\)/);
assert.match(pdf, /if\s*\(ocrCount\s*>\s*originalCount\)/);
assert.match(inputPage, /reviewRows\s*=\s*cleanRows\.filter\(\(m\)\s*=>\s*m\.status\s*!==\s*'matched'\)/);

assert.doesNotThrow(() => new vm.Script(gs), 'Root Code.gs must remain syntactically valid');
function functionBody(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, 'Missing function ' + name);
  const end = source.indexOf('\nfunction ', start + 10);
  return source.slice(start, end > start ? end : source.length);
}
const onEdit = functionBody(gs, 'onEdit');
assert.match(onEdit, /Stock CV/);
assert.match(onEdit, /Stock PT/);
assert.match(onEdit, /Stock awal/);
assert.match(onEdit, /purchase order/);
assert.match(onEdit, /clearMasterCache\(\)/);
assert.match(onEdit, /markDataDirty_\(sheetName\)/);
assert.match(onEdit, /updateLastUpdateTimestamp\(\)/);
assert.match(onEdit, /syncDivisionStockLightweight_\(\)/);
assert.match(onEdit, /refreshDashboardPOSection_\(/);
const sync = functionBody(gs, 'syncDivisionStockLightweight_');
assert.match(sync, /applyBahanBakuStockSource_\(stockMap\)/);
assert.match(sync, /dest\.getRange\(u\.row, 6\)\.setValue\(u\.value\)/,
  'Lightweight sync must update only the existing Sisa Stok cells.');
assert.match(sync, /updateLastUpdateTimestamp\(\)/,
  'Lightweight sync must refresh the canonical Data Stok Per Divisi timestamp after updating stock.');
assert.doesNotMatch(sync, /\| Update:/,
  'Lightweight sync must not write the legacy timestamp label.');
assert.match(onEdit, /Stock Bahan Baku/,
  'Manual Bahan Baku edits must be included in the edit trigger.');
const rebuild = functionBody(gs, 'syncDivisionStock');
assert.match(rebuild, /\.setValues\(/);
assert.match(rebuild, /kode\.startsWith\("BBCV-"\).*?div = "BAHAN BAKU"/);
assert.match(rebuild, /applyBahanBakuStockSource_\(stockMap\)/);
assert.ok(rebuild.indexOf('dest.getRange(1, 1, oldRows, 7).clearContent()') >= 0);
assert.match(gs, /ScriptApp\.newTrigger\("onEdit"\)/,
  'setupEnvironment must install the spreadsheet edit trigger.');

const resolverPath = new URL('../src/data/pdfDeterministicRules.js', import.meta.url);
const resolverSource = readFileSync(resolverPath, 'utf8');
const normalizeMatch = resolverSource.match(/export function normalizeOcr\(s\)\s*\{([\s\S]*?)\n\}/);
assert.ok(normalizeMatch, 'Missing normalizeOcr');
const normalizeOcr = new Function('s', normalizeMatch[1]);
const resolverMatch = resolverSource.match(/export function resolvePdfNameDeterministic\(entity, rawName, masterList\)\s*\{([\s\S]*?)\n\}/);
assert.ok(resolverMatch, 'Missing deterministic resolver');
const resolvePdfNameDeterministic = new Function('entity', 'rawName', 'masterList', 'normalizeOcr', resolverMatch[1]);
const cvMaster = [
  { kode: 'CV-0001', nama: 'Ayam Fillet Dada', satuan: 'Kg', divisi: 'CS' },
  { kode: 'CV-0002', nama: 'Ayam Fillet Paha', satuan: 'Kg', divisi: 'CS' },
];
const ptMaster = [{ kode: 'WK-0040', nama: 'Bebek', satuan: 'Ekor', divisi: 'PT' }];
for (const [input, expected] of [
  ['Ayam Fillet Dada', 'CV-0001'],
  ['AYAM FILLET PAHA', 'CV-0002'],
  ['Ayam F1llet D4da', 'CV-0001'],
  ['Ayam FiIlet P4ha', 'CV-0002'],
]) {
  const hit = resolvePdfNameDeterministic('CV', input, cvMaster, normalizeOcr);
  assert.equal(hit?.item?.kode, expected, 'Must resolve product correctly: ' + input);
}
const bebekPt = resolvePdfNameDeterministic('PT', 'Bebek (WK-0040)', ptMaster, normalizeOcr);
assert.equal(bebekPt?.item?.kode, 'WK-0040', 'Bebek must resolve to PT SKU WK-0040');
assert.equal(resolvePdfNameDeterministic('CV', 'Bebek (WK-0040)', cvMaster, normalizeOcr), null,
  'CV master must not resolve a PT WK SKU');

assert.match(pdf, /upload PDF tidak boleh menghasilkan kode bahan baku/);
assert.match(pdf, /if \(\/\^\(\?:BBCV\|BBPT\)-\\d\{3,4\}\$\/\.test\(candidateCode\)\)/);
assert.match(pdf, /return source\.filter\(\(item\) => \{/);
assert.match(pdf, /return \/\^CV-\//);
assert.match(pdf, /return \/\^\(\?:PT\|WK\|MM\|BBPT\)-\//);
assert.match(pdf, /nama bahan baku hanya valid melalui kode BBCV\/BBPT eksplisit/);


const apiPath = new URL('../src/data/api.js', import.meta.url);
const appPath = new URL('../src/App.jsx', import.meta.url);
const stokPath = new URL('../src/pages/StokPage.jsx', import.meta.url);
const dashboardPath = new URL('../src/pages/DashboardPage.jsx', import.meta.url);
const poPath = new URL('../src/pages/POPage.jsx', import.meta.url);
const queuePath = new URL('../src/pages/SyncQueuePage.jsx', import.meta.url);
const stockStatusPath = new URL('../src/data/stockStatus.js', import.meta.url);
const apiSource = readFileSync(apiPath, 'utf8');
const appSource = readFileSync(appPath, 'utf8');
const stokSource = readFileSync(stokPath, 'utf8');
const dashboardSource = readFileSync(dashboardPath, 'utf8');
const poSource = readFileSync(poPath, 'utf8');
const queueSource = readFileSync(queuePath, 'utf8');
const stockStatusSource = readFileSync(stockStatusPath, 'utf8');

assert.match(apiSource, /postJson\(payload,\s*\{\s*retries:\s*1,\s*timeoutMs:\s*BATCH_TIMEOUT_MS\s*\}\)/,
  'Ambiguous batch writes must not be retried automatically while the first Apps Script request may still be running.');
assert.match(apiSource, /Number\(r\?\.batchIndex\) - 1/,
  'Batch results must map by batchIndex when the backend omits clientItemId.');
assert.match(apiSource, /backendRejected: true/,
  'Deterministic batch rejects must be returned explicitly, not treated as uncertain writes.');
assert.match(apiSource, /if \(batchRes\.backendRejected\)/,
  'Deterministic batch rejects must not be enqueued for retry.');
assert.match(apiSource, /BACKEND_PERIOD_MISMATCH/,
  'Writes must be blocked when the requested date is outside the backend active period.');
assert.match(apiSource, /err\?\.noQueue[\s\S]*queuedCount:\s*0/,
  'Period mismatch must remain a visible rejection and must not enter the outbox.');
assert.match(apiSource, /import \{ classifyStockLevel \} from '\.\/stockStatus'/);
assert.match(stockStatusSource, /stock < 10/);
assert.match(stockStatusSource, /stock < 20/);
const stokAdapterSource = readFileSync(new URL('../src/data/stokAdapter.js', import.meta.url), 'utf8');
assert.match(stokSource, /normalizeAll/);
assert.match(stokAdapterSource, /function hitungStatus\(stok\)/);
assert.match(stokAdapterSource, /stok < AMBANG\.KRITIS_DI_BAWAH/);
assert.match(stokAdapterSource, /stok < AMBANG\.WASPADA_DI_BAWAH/);
assert.match(dashboardSource, /classifyStockLevel/);
assert.doesNotMatch(apiSource, /buildDashboardFallbackFromStock/);
assert.match(apiSource, /DASHBOARD_LIVE_READ_FAILED/,
  'Dashboard API must fail closed instead of rebuilding status counts from CV/PT stock.');
assert.match(inputPage, /gudangai_input_draft_v1/);
assert.match(inputPage, /Draft transaksi dipulihkan/);
assert.match(inputPage, /stagePendingTransaction/);
assert.match(inputPage, /status:\s*'PENDING_REVIEW'/);
assert.doesNotMatch(inputPage, /submitBarang(?:Masuk|Keluar|Rusak)\s*\(/,
  'Input must only validate and stage transactions; SyncQueue owns server writes.');
assert.match(validationPage, /stagePendingTransaction/);
assert.doesNotMatch(validationPage, /submitBarangKeluar\s*\(|saveToHistory\s*\(/,
  'PDF validation must hand off to SyncQueue instead of writing or finalizing directly.');
assert.match(queueSource, /syncPendingQueue\(\)/);
assert.doesNotMatch(queueSource, /syncPendingQueue\(\{ commitReadyOnly: true \}\)/);
assert.doesNotMatch(queueSource, /syncPendingQueue\(\{ classifyOnly: true \}\)/);
const manualResolveStart = queueSource.indexOf('const handleManualResolve = useCallback');
const manualResolveEnd = queueSource.indexOf('const handleMarkSuccess', manualResolveStart);
assert.ok(manualResolveStart >= 0 && manualResolveEnd > manualResolveStart,
  'Manual spreadsheet reconciliation must have a dedicated handler.');
const manualResolveSource = queueSource.slice(manualResolveStart, manualResolveEnd);
assert.match(manualResolveSource, /saveToHistory\s*\(/,
  'Explicitly confirmed manual reconciliation must be recorded in local Riwayat.');
assert.match(manualResolveSource, /source:\s*'manual-spreadsheet-reconciled'/);
assert.match(manualResolveSource, /reconciliationMethod:\s*'user-confirmed-main-spreadsheet'/);
assert.match(manualResolveSource, /removePendingByClientIds\(\[row\.clientItemId\]\)/,
  'The local queue item may be removed only after its reconciliation record is saved.');
assert.doesNotMatch(queueSource, /pushNotification\s*\(/,
  'SyncQueue must not duplicate notifications owned by the API history service.');
assert.match(poSource, /gudangai_po_draft_v1/);
assert.match(poSource, /const poDate = localISODate\(\)/);
assert.match(appSource, /function AppHeader\(\{ user, onOpenSettings, onOpenNotifications, unreadNotifications, online, hasUrl, status, onRefresh, onSwitchWarehouse \}\)/);
assert.match(appSource, /case 'notifications': page = <NotificationsPage \/>/);
assert.match(appSource, /onOpenNotifications=\{\(\) => goTab\('notifications'\)\}/);
assert.match(appSource, /unreadNotifications > 0/);
const curvedMenuSource = readFileSync(new URL('../src/components/CurvedMenu.jsx', import.meta.url), 'utf8');
assert.match(appSource, /<CurvedMenu/);
assert.doesNotMatch(appSource, /function MoreSheet|nav-bar/,
  'The legacy bottom navigation and MoreSheet must be removed from the application shell.');
assert.match(curvedMenuSource, /DESTINATIONS = \[/);
for (const label of ['Beranda', 'Stok', 'Input', 'PO', 'Agent Rubee AI', 'Riwayat', 'Sinkronisasi', 'Notifikasi', 'Pengaturan']) {
  assert.ok(curvedMenuSource.includes(`label: '${label}'`), `Curved navigation is missing ${label}.`);
}
assert.match(curvedMenuSource, /pendingCount/);
assert.match(curvedMenuSource, /unreadNotifications/);
assert.doesNotMatch(inputPage, /input-notification-btn|openNotif|showNotif/, 'Input page must not own notification UI.');
assert.match(appSource, /function formatHeaderClock\(/);
assert.match(appSource, /<p className="mt-0.5 text-\[10px\] font-semibold text-\[var\(--text-muted,#475569\)\] truncate leading-tight">\{clock\}<\/p>/);
const sheetTimestampSource = readFileSync(new URL('../src/utils/sheetTimestamp.js', import.meta.url), 'utf8');
assert.match(sheetTimestampSource, /Asia\/Jakarta/);
assert.match(apiSource, /cache:\s*['"]no-store['"]/);
assert.doesNotMatch(queueSource, /Math\.random\(\)/, 'Queue item fallback keys must be deterministic.');


const useStockPath = new URL('../src/hooks/useStock.js', import.meta.url);
const useStockSource = readFileSync(useStockPath, 'utf8');
assert.match(useStockSource, /gudangai-stock-refresh/);
assert.match(inputPage, /gudangai-stock-refresh/);
assert.doesNotMatch(queueSource, /gudangai-stock-refresh/, 'Queue must not dispatch a duplicate refresh after API realtime sync.');
assert.match(apiSource, /window\.__gudangai_syncNow/, 'Confirmed writes trigger the single realtime refresh from the API layer.');
assert.match(apiSource, /historyWrittenIds/, 'Batch sync persists confirmed history and emits one history-change event per batch.');
assert.match(apiSource, /serverExecMs: measuredServerChunks \? totalServerExecMs : null/);
assert.match(apiSource, /clientElapsedMs: Date\.now\(\) - clientStartedAt/);
assert.match(apiSource, /const groups = new Map\(\)/, 'Queue reconciliation must combine compatible outbox entries into batches.');
assert.match(apiSource, /const conflictingIds = new Set\(\)/, 'Reused clientItemId with conflicting payloads must remain pending.');
assert.match(apiSource, /const alreadyApplied = originalList\.filter/, 'Locally confirmed APPLIED items must not be submitted again.');
assert.ok(apiSource.includes(String.raw`7\.0\.\d+|PERFORMANCE[-_]?CANDIDATE|RECONSTRUCTION`),
  'Trusted 7.0 performance/reconstruction backend versions must remain write-compatible.');
const bulkSource = gs.slice(gs.indexOf('function bulkTransaction(body) {'), gs.indexOf('\nfunction ', gs.indexOf('function bulkTransaction(body) {') + 10));
assert.match(gs, /function buildLedgerIndex_\(/);
assert.match(gs, /Math\.min\(5000,/);
assert.match(gs, /let _ledgerSheet = null/);
assert.match(bulkSource, /var ledgerIdx = buildLedgerIndex_\(\)/);
assert.match(bulkSource, /var recs = Object\.create\(null\)/);
assert.match(bulkSource, /ledgerIdx\.byTx/);
assert.match(bulkSource, /ledgerIdx\.byNonce/);
assert.doesNotMatch(bulkSource, /findIdempotencyRecord_\(/,
  'Bulk path must use its preloaded ledger index rather than repeated sheet scans.');
assert.match(bulkSource, /readBackByRecord_\(prior\)/,
  'Bulk idempotency must reconcile against the exact ledger-reserved row.');
assert.match(bulkSource, /priorIdentityMatches = identityPayloadMatches_\(prior/,
  'Bulk retry must reject a reused transaction identity with a different payload.');
assert.match(bulkSource, /var duplicateKey = String\(tx\.transactionId/);
assert.match(bulkSource, /BULK_MAX_ITEMS/);
assert.match(bulkSource, /CHUNK_TOO_LARGE/);
assert.match(bulkSource, /if \(response\.success\) \{ try \{ batchCache\.put/);
const reservationIndex = bulkSource.indexOf('updateIdempotencyRecord_(reserveRecord, { dataRow: startRow + reserveIndex');
const transactionWriteIndex = bulkSource.indexOf('sheet.getRange(startRow, 2');
assert.ok(reservationIndex >= 0 && transactionWriteIndex > reservationIndex,
  'Ledger row reservation must be persisted before transaction-sheet writes.');
assert.match(gs, /function reconcileBatch_\(/);
assert.match(gs, /function readBackByRecord_\(/);
assert.match(gs, /retryable: !!rb\.rowEmpty/);
assert.match(gs, /case "reconcileBatch": return jsonResponse\(reconcileBatch_\(body\)\)/);
const stockStatusMatch = stockStatusSource.match(/export function classifyStockLevel\(value\)\s*\{([\s\S]*?)\n\}/);
assert.ok(stockStatusMatch, 'Missing shared stock status function');
const classifyStockLevel = new Function('value', stockStatusMatch[1]);
assert.equal(classifyStockLevel(0), 'kritis');
assert.equal(classifyStockLevel(9), 'kritis');
assert.equal(classifyStockLevel(10), 'waspada');
assert.equal(classifyStockLevel(19), 'waspada');
assert.equal(classifyStockLevel(20), 'aman');

assert.match(apiSource, /PENDING_VERIFY is never sent blindly/);
assert.match(apiSource, /const verificationCandidates = getPendingQueue\(\)\.flatMap/);
const syncQueueStart = apiSource.indexOf('export async function syncPendingQueue');
const syncQueueEnd = apiSource.indexOf('const HISTORY_KEY', syncQueueStart);
const syncQueueSource = apiSource.slice(syncQueueStart, syncQueueEnd);
assert.match(syncQueueSource, /retryUnwrittenPendingItem\(item\)/,
  'Send-all must retry only after the item-level exact read-back gate confirms NOT_WRITTEN.');
const pairedSyncStart = apiSource.indexOf('export async function syncPendingQueue');
const pairedSyncEnd = apiSource.indexOf('const HISTORY_KEY', pairedSyncStart);
const pairedSyncSource = apiSource.slice(pairedSyncStart, pairedSyncEnd);
assert.match(pairedSyncSource, /markPairedMutationSideApplied\(\s*\{[\s\S]*?pairedMutationId: pairedEntry\.pairedMutationId \|\| item\?\.pairedMutationId[\s\S]*?\},\s*result\.readBack \|\| \{\}\s*\)/,
  'A paired sync result must update the Supabase execution side using its read-back before confirmation.');
const pairedLedgerUpdateIndex = pairedSyncSource.indexOf('markPairedMutationSideApplied({');
const pairedConfirmationIndex = pairedSyncSource.indexOf('confirmedIds.add(result.clientItemId)', pairedLedgerUpdateIndex);
assert.ok(pairedLedgerUpdateIndex >= 0 && pairedConfirmationIndex > pairedLedgerUpdateIndex,
  'A paired queue item must not be confirmed before its Supabase execution side is updated.');
assert.match(apiSource, /const batch = await submitItems\(currentItem\.type \|\| 'barangKeluar'/);
assert.match(apiSource, /readBackVerified/);
assert.match(apiSource, /verificationPending/);

console.log('PASS: conservative PDF matching + manual stock sync contracts');
