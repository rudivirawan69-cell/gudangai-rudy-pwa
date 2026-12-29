import { RUBEE_ACTIONS } from './rubee-actions.v1.mjs';

const commonDenials = Object.freeze([
  'bulkTransaction', 'addTransaction', 'createPurchaseOrder', 'writeCell',
  'setFormula', 'deleteAll', 'updateStock', 'stageAgentDraft',
  'resolveAgentDraft', 'deployProduction', 'manageSecrets',
]);

const roles = [
  {
    id: 'chief-orchestrator', title: 'Rubee — Koordinator Utama',
    kind: 'runtime', workerSkill: 'general', status: 'existing-entrypoint',
    purpose: 'Memahami permintaan, memilih spesialis, menggabungkan hasil, menyatakan ketidakpastian, dan meminta persetujuan manusia.',
    allowedActions: ['getDashboardData', 'getAllStock', 'getStatusPO', 'getPOAnalysis', 'getStockoutRisk', 'getSyncMetrics', 'getLastUpdate', 'getAgentKnowledge', 'getTransactionHistory'],
    fixedParams: { getAgentKnowledge: { mode: 'manifest' } },
    dataScope: ['live-read-results-required-for-current-operational-facts', 'user-scoped-conversation-context'],
    mayDelegate: ['stock-analyst', 'procurement-analyst', 'stockout-analyst', 'transaction-control', 'spreadsheet-auditor', 'sync-sre', 'report-analyst'],
    approvalRequired: ['any-write', 'production-deploy', 'secret-or-permission-change', 'external-message'],
  },
  {
    id: 'stock-analyst', title: 'Analis Persediaan',
    kind: 'runtime', workerSkill: 'stock', status: 'existing-skill-route',
    purpose: 'Membaca stok per entitas dan kode barang; mengidentifikasi selisih tanpa menggabungkan SKU.',
    allowedActions: ['getAllStock', 'getStockByCode', 'getLowStock'],
    dataScope: ['stock-read-only', 'entity-and-sku-scoped'],
    mayDelegate: [], approvalRequired: [],
  },
  {
    id: 'procurement-analyst', title: 'Analis Purchase Order',
    kind: 'runtime', workerSkill: 'purchasing', status: 'existing-skill-route',
    purpose: 'Membaca status dan rekomendasi PO; mendeteksi PO aktif agar tidak ada rekomendasi duplikat.',
    allowedActions: ['getPOAnalysis', 'getStatusPO'],
    dataScope: ['purchase-order-read-only'],
    mayDelegate: [], approvalRequired: ['create-or-send-po'],
  },
  {
    id: 'stockout-analyst', title: 'Analis Risiko Stok Habis',
    kind: 'runtime', workerSkill: 'stockout', status: 'existing-skill-route',
    purpose: 'Mengestimasi days-of-cover dari arus keluar aktual dan membandingkannya dengan PO aktif.',
    allowedActions: ['getStockoutRisk', 'getStatusPO'],
    dataScope: ['stockout-risk-read-only', 'purchase-order-status-read-only'],
    mayDelegate: [], approvalRequired: [],
  },
  {
    id: 'transaction-control', title: 'Pengawas Transaksi, HOLD & Mutasi',
    kind: 'runtime', workerSkill: 'mutation', status: 'read-only-guard-only',
    purpose: 'Memeriksa stok dan menjelaskan risiko transaksi, HOLD, serta mutasi; tidak mengeksekusi atau mengubah transaksi.',
    allowedActions: ['getAllStock', 'getStockByCode', 'getTransactionHistory'],
    dataScope: ['stock-read-only', 'transaction-history-read-only'],
    mayDelegate: [], approvalRequired: ['all-transaction-execution', 'hold-release', 'stock-mutation'],
  },
  {
    id: 'spreadsheet-auditor', title: 'Auditor Apps Script & Spreadsheet',
    kind: 'runtime', workerSkill: 'codegs', status: 'manifest-only-until-handler-verified',
    purpose: 'Memeriksa manifest sheet dan mengaudit snapshot kode yang tersedia; tidak mengklaim akses ke isi sheet atau kode production.',
    allowedActions: ['getAgentKnowledge'],
    fixedParams: { getAgentKnowledge: { mode: 'manifest' } },
    dataScope: ['spreadsheet-manifest-only', 'repository-snapshot-only'],
    mayDelegate: [], approvalRequired: ['spreadsheet-write', 'apps-script-deploy', 'formula-or-schema-change'],
  },
  {
    id: 'sync-sre', title: 'Reliability & Sinkronisasi',
    kind: 'runtime', workerSkill: 'report', status: 'existing-read-actions',
    purpose: 'Memantau kesehatan koneksi, waktu pembaruan, metrik sinkronisasi, dan dashboard live.',
    allowedActions: ['getDashboardData', 'getSyncMetrics', 'getLastUpdate'],
    dataScope: ['dashboard-read-only', 'sync-metrics-read-only'],
    mayDelegate: [], approvalRequired: ['configuration-change', 'schedule-change', 'secret-rotation'],
  },
  {
    id: 'report-analyst', title: 'Analis Laporan Operasional',
    kind: 'runtime', workerSkill: 'meeting', status: 'existing-read-actions',
    purpose: 'Menyusun ringkasan rapat dan laporan dari dashboard serta status PO yang berhasil dibaca live.',
    allowedActions: ['getDashboardData', 'getStatusPO'],
    dataScope: ['dashboard-read-only', 'purchase-order-status-read-only'],
    mayDelegate: [], approvalRequired: ['external-report-send'],
  },
  {
    id: 'cold-chain-specialist', title: 'Spesialis Cold Storage',
    kind: 'runtime', workerSkill: 'cold', status: 'no-live-actions-configured',
    purpose: 'Menyusun analisis SOP cold storage hanya dari dokumen dan sensor yang telah diverifikasi.',
    allowedActions: [],
    dataScope: ['approved-sop-documents-only'],
    mayDelegate: [], approvalRequired: ['temperature-or-food-safety-decision'],
  },
  {
    id: 'sop-knowledge-steward', title: 'Pengelola SOP & Pengetahuan',
    kind: 'runtime', workerSkill: 'sop', status: 'no-live-actions-configured',
    purpose: 'Mengelola pengetahuan prosedural yang disetujui; memisahkan SOP tetap dari fakta operasional live.',
    allowedActions: [],
    dataScope: ['approved-sop-and-policy-documents-only'],
    mayDelegate: [], approvalRequired: ['publish-or-change-sop'],
  },
  {
    id: 'pwa-ux-engineer', title: 'Engineer PWA & UI/UX',
    kind: 'development', workerSkill: null, status: 'development-role-not-runtime-agent',
    purpose: 'Mengelola desain PWA, aksesibilitas, responsive behavior, tema, dan regresi visual.',
    allowedActions: [],
    dataScope: ['frontend-source-and-design-assets'],
    mayDelegate: ['qa-security-reviewer'],
    approvalRequired: ['api-contract-change', 'auth-change', 'worker-change', 'production-deploy'],
  },
  {
    id: 'qa-security-reviewer', title: 'QA, Keamanan & Akurasi',
    kind: 'development', workerSkill: null, status: 'development-role-not-runtime-agent',
    purpose: 'Memverifikasi hasil spesialis secara independen, menguji batas izin, data accuracy, regression, dan failure paths.',
    allowedActions: [],
    dataScope: ['test-fixtures', 'sanitized-logs', 'source-diff', 'ci-results'],
    mayDelegate: [], approvalRequired: ['security-exception', 'merge-after-required-checks'],
  },
  {
    id: 'release-engineer', title: 'Release & Deployment Guardian',
    kind: 'development', workerSkill: null, status: 'development-role-not-runtime-agent',
    purpose: 'Memastikan CI, build, smoke test, rollback evidence, dan target canonical sebelum rilis.',
    allowedActions: [],
    dataScope: ['deployment-config-read', 'ci-artifacts-and-health-checks'],
    mayDelegate: [], approvalRequired: ['merge', 'production-deploy', 'rollback'],
  },
];

export const GUDANGAI_ORG_VERSION = '1.0.0';
export const GUDANGAI_ORGANIZATION = Object.freeze(roles.map((role) => Object.freeze({
  ...role,
  allowedActions: Object.freeze([...role.allowedActions]),
  dataScope: Object.freeze([...role.dataScope]),
  mayDelegate: Object.freeze([...(role.mayDelegate || [])]),
  approvalRequired: Object.freeze([...role.approvalRequired]),
  fixedParams: Object.freeze({ ...(role.fixedParams || {}) }),
  deniedCapabilities: commonDenials,
})));

export function listGudangaiRoles({ kind } = {}) {
  return GUDANGAI_ORGANIZATION
    .filter((role) => !kind || role.kind === kind)
    .map(({ id, title, kind: roleKind, workerSkill, status, purpose, allowedActions, dataScope, mayDelegate, approvalRequired }) => ({
      id, title, kind: roleKind, workerSkill, status, purpose,
      allowedActions: [...allowedActions], dataScope: [...dataScope],
      mayDelegate: [...mayDelegate], approvalRequired: [...approvalRequired],
    }));
}

export function validateGudangaiOrganization() {
  const ids = new Set();
  for (const role of GUDANGAI_ORGANIZATION) {
    if (ids.has(role.id)) return { ok: false, code: 'DUPLICATE_ROLE_ID', role: role.id };
    ids.add(role.id);
    for (const action of role.allowedActions) {
      const definition = RUBEE_ACTIONS[action];
      if (!definition || definition.security.effect !== 'read_only' || !definition.security.backendVerified) {
        return { ok: false, code: 'ROLE_ACTION_NOT_VERIFIED_READ_ONLY', role: role.id, action };
      }
    }
    if (role.kind === 'development' && role.allowedActions.length) {
      return { ok: false, code: 'DEVELOPMENT_ROLE_HAS_RUNTIME_ACTIONS', role: role.id };
    }
    if (role.id === 'transaction-control' && role.allowedActions.some((action) => /transaction|mutation|draft|write/i.test(action) && action !== 'getTransactionHistory')) {
      return { ok: false, code: 'TRANSACTION_GUARD_HAS_MUTATION_CAPABILITY', role: role.id };
    }
  }
  for (const role of GUDANGAI_ORGANIZATION) {
    for (const target of role.mayDelegate) {
      if (!ids.has(target)) return { ok: false, code: 'DELEGATION_TARGET_UNKNOWN', role: role.id, target };
    }
  }
  return { ok: true, code: 'ORGANIZATION_VALIDATED', version: GUDANGAI_ORG_VERSION, roleCount: GUDANGAI_ORGANIZATION.length };
}
