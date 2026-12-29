import { RUBEE_ACTIONS, validateRubeeActionRequest } from './rubee-actions.v1.mjs';

const definitions = [
  {
    id: 'stock-overview', version: '1.0.0', title: 'Ringkasan Stok',
    description: 'Membaca ringkasan dan stok berdasarkan entitas dari sumber live.',
    category: 'inventory', requiresLiveData: true,
    actions: ['getDashboardData', 'getAllStock'],
    requiredParams: { getAllStock: ['entitas'] },
    constraints: ['Bedakan CV dan PT.', 'Jangan menggabungkan SKU berbeda.', 'Sertakan waktu baca sumber jika tersedia.'],
  },
  {
    id: 'po-analysis', version: '1.0.0', title: 'Analisis Purchase Order',
    description: 'Menganalisis status PO dan rekomendasi read-only.',
    category: 'procurement', requiresLiveData: true,
    actions: ['getStatusPO', 'getPOAnalysis'],
    constraints: ['Status hanya MENUNGGU, SEBAGIAN, atau SELESAI.', 'Jangan membuat atau mengirim PO.', 'Jangan menggandakan PO yang masih berjalan.'],
  },
  {
    id: 'stockout-risk', version: '1.0.0', title: 'Risiko Stok Habis',
    description: 'Menghitung estimasi risiko dari arus keluar aktual.',
    category: 'inventory-risk', requiresLiveData: true,
    actions: ['getStockoutRisk', 'getStatusPO'],
    requiredParams: { getStockoutRisk: ['windowDays', 'thresholdDays'] },
    constraints: ['Hasil adalah estimasi, bukan kepastian.', 'Gunakan data live dan jendela analisis yang dinyatakan.', 'Bandingkan dengan PO aktif.'],
  },
  {
    id: 'sync-health', version: '1.0.0', title: 'Kesehatan Sinkronisasi',
    description: 'Membaca metrik dan status koneksi sistem.',
    category: 'operations', requiresLiveData: true,
    actions: ['ping', 'getSyncMetrics', 'getLastUpdate'],
    constraints: ['Jangan mengubah jadwal atau konfigurasi.', 'Pisahkan waktu baca sumber dan waktu gateway.'],
  },
  {
    id: 'spreadsheet-manifest', version: '1.0.0', title: 'Manifest Spreadsheet',
    description: 'Membaca daftar tab dari manifest Apps Script yang tervalidasi.',
    category: 'knowledge', requiresLiveData: true,
    actions: ['getAgentKnowledge'],
    fixedParams: { getAgentKnowledge: { mode: 'manifest' } },
    constraints: ['Hanya daftar sheet dari manifest live.', 'Jangan mengklaim membaca isi sheet.'],
  },
];

export const RUBEE_SKILLS = Object.freeze(Object.fromEntries(definitions.map((item) => [
  item.id,
  Object.freeze({
    ...item,
    actions: Object.freeze([...item.actions]),
    constraints: Object.freeze([...item.constraints]),
    fixedParams: Object.freeze({ ...(item.fixedParams || {}) }),
    requiredParams: Object.freeze(Object.fromEntries(Object.entries(item.requiredParams || {}).map(([action, fields]) => [action, Object.freeze([...fields])]))),
  }),
])));

export function listRubeeSkills() {
  return Object.values(RUBEE_SKILLS).map(({ id, version, title, description, category, requiresLiveData, actions }) => ({
    id, version, title, description, category, requiresLiveData, actions: [...actions],
  }));
}

export function validateRubeeSkillPlan(skillId, paramsByAction = {}) {
  const skill = RUBEE_SKILLS[skillId];
  if (!skill) return { ok: false, code: 'SKILL_NOT_ALLOWLISTED', steps: [] };
  if (!paramsByAction || typeof paramsByAction !== 'object' || Array.isArray(paramsByAction)) {
    return { ok: false, code: 'SKILL_PARAMS_INVALID', steps: [] };
  }
  const steps = [];
  for (const action of skill.actions) {
    const definition = RUBEE_ACTIONS[action];
    if (!definition || definition.security.effect !== 'read_only' || !definition.security.backendVerified) {
      return { ok: false, code: 'SKILL_ACTION_NOT_VERIFIED', action, steps: [] };
    }
    const params = { ...(skill.fixedParams[action] || {}), ...(paramsByAction[action] || {}) };
    const missing = (skill.requiredParams[action] || []).filter((field) => params[field] === undefined || params[field] === null || params[field] === '');
    if (missing.length) return { ok: false, code: 'SKILL_REQUIRED_PARAMETER_MISSING', action, missing, steps: [] };
    const validation = validateRubeeActionRequest({ action, params });
    if (!validation.valid || !validation.executable) {
      return { ok: false, code: validation.blockedReason || 'SKILL_ACTION_INVALID', action, errors: validation.errors, steps: [] };
    }
    steps.push(Object.freeze({
      action,
      params: Object.freeze({ ...validation.params }),
      permission: definition.security.permission,
      effect: 'read_only',
      authentication: 'supabase_bearer_required',
    }));
  }
  const unknownActions = Object.keys(paramsByAction).filter((action) => !skill.actions.includes(action));
  if (unknownActions.length) return { ok: false, code: 'SKILL_ACTION_NOT_IN_PLAN', unknownActions, steps: [] };
  return {
    ok: true, code: 'SKILL_PLAN_VALIDATED_NOT_EXECUTED',
    skillId, version: skill.version, requiresLiveData: skill.requiresLiveData,
    constraints: [...skill.constraints], steps,
    execution: 'not_implemented_by_registry',
  };
}
