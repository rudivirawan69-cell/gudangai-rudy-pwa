/**
 * Development-only contract. Mirrors the Worker read allowlist, but distinguishes
 * Apps Script handlers verified in the repository snapshot from unverified routes.
 * Never imported by the production Worker.
 */
const common = {
  entitas: { type: "string", enum: ["CV", "PT", "ALL", "BAHAN_BAKU"] },
  days: { type: "integer", minimum: 1, maximum: 3650 },
  limit: { type: "integer", minimum: 1, maximum: 500 },
  timestamp: { type: "string", format: "date-time", minLength: 20, maxLength: 40 },
};
const importedItem = {
  type: "object", additionalProperties: false,
  properties: {
    kode: { type: "string", minLength: 1, maxLength: 64 },
    kodeBarang: { type: "string", minLength: 1, maxLength: 64 },
    nama: { type: "string", minLength: 1, maxLength: 160 },
    name: { type: "string", minLength: 1, maxLength: 160 },
    nameFromPdf: { type: "string", minLength: 1, maxLength: 160 },
    satuan: { type: "string", minLength: 1, maxLength: 32 },
    qty: { type: "number", exclusiveMinimum: 0, maximum: 1000000 },
  },
};
const definitions = [
  ["ping", "health.read", {}, true],
  ["status", "health.read", {}, true],
  ["getConfig", "config.read", {}, true],
  ["getDashboard", "dashboard.read", {}, true],
  ["getDashboardData", "dashboard.read", {}, true],
  ["getAllStock", "stock.read", { entitas: common.entitas }, true],
  ["getStockAll", "stock.read", { entitas: common.entitas }, true],
  ["getStockByCode", "stock.read", { kode: { type: "string", minLength: 1, maxLength: 64 }, kodeBarang: { type: "string", minLength: 1, maxLength: 64 }, entitas: common.entitas }, true],
  ["searchByName", "stock.search", { q: { type: "string", minLength: 1, maxLength: 120 }, query: { type: "string", minLength: 1, maxLength: 120 }, nama: { type: "string", minLength: 1, maxLength: 120 }, name: { type: "string", minLength: 1, maxLength: 120 } }, true],
  ["getLowStock", "stock.read", {}, true],
  ["getTransactionHistory", "transactions.read", {
    sheet: { type: "string", enum: ["Barang masuk", "Barang keluar", "Rusak"] },
    days: { type: "integer", minimum: 1, maximum: 3650 },
    limit: common.limit,
    beforeRow: { type: "integer", minimum: 1, maximum: 10000000 },
  }, true],
  ["getStatusPO", "purchase-order.read", {}, true],
  ["bootstrap", "agent.context.read", {}, true],
  ["validateImportedItems", "imports.validate", {
    entitas: { type: "string", enum: ["CV", "PT"] },
    items: { type: "array", minItems: 1, maxItems: 200, items: importedItem },
    rows: { type: "array", minItems: 1, maxItems: 200, items: importedItem },
    data: { type: "array", minItems: 1, maxItems: 200, items: importedItem },
  }, true],
  ["getStockDelta", "stock.changes.read", { sinceTimestamp: common.timestamp, since: common.timestamp, entitas: common.entitas }, true],
  ["getSyncMetrics", "sync.metrics.read", {}, true],
  ["getLastUpdate", "system.last-update.read", {}, true],
  ["getPOAnalysis", "purchase-order.analysis.read", {}, true],
  ["getStockoutRisk", "stockout-risk.read", {
    windowDays: { type: "integer", minimum: 7, maximum: 90 },
    thresholdDays: { type: "integer", minimum: 1, maximum: 14 },
  }, true],
  ["getAgentKnowledge", "agent.knowledge.read", {
    mode: { type: "string", enum: ["manifest", "context", "mutasi"] },
  }, true],
  ["getMutationRecommendations", "mutation.recommendations.read", { entitas: common.entitas }, false],
  ["getPendingAgentDrafts", "agent.drafts.read", {
    status: { type: "string", enum: ["pending", "approved", "rejected", "all"] },
    limit: common.limit,
  }, false],
];
export const RUBEE_ACTION_CONTRACT_VERSION = "1.1.0";
export const RUBEE_ACTIONS = Object.freeze(Object.fromEntries(definitions.map(([name, permission, properties, backendVerified]) => [
  name, Object.freeze({
    name, description: "Existing Rubee capability: " + name,
    input: Object.freeze({ type: "object", additionalProperties: false, properties: Object.freeze(properties) }),
    security: Object.freeze({
      authentication: "supabase_bearer_required", permission, effect: "read_only",
      execution: backendVerified ? "existing_worker_gateway_only" : "blocked_backend_handler_unverified",
      backendVerified, approval: "not_applicable",
    }),
  }),
])));
const DENIED_ACTIONS = new Set(["addTransaction", "bulkTransaction", "stageAgentDraft", "deleteAll", "updateStock", "createPurchaseOrder", "writeCell", "setFormula"]);
function validDateTime(value) {
  if (typeof value !== "string" || value.length < 20 || value.length > 40) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && /T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(value);
}
function validateValue(rule, value, key, errors) {
  if (rule.type === "string") {
    if (typeof value !== "string" || value.length < (rule.minLength || 0) || value.length > (rule.maxLength || 256)) errors.push("invalid_string:" + key);
    else if (rule.enum && !rule.enum.includes(value)) errors.push("invalid_enum:" + key);
    else if (rule.format === "date-time" && !validDateTime(value)) errors.push("invalid_date_time:" + key);
  } else if (rule.type === "integer") {
    if (!Number.isInteger(value) || value < rule.minimum || value > rule.maximum) errors.push("invalid_integer:" + key);
  } else if (rule.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= rule.exclusiveMinimum || value > rule.maximum) errors.push("invalid_number:" + key);
  } else if (rule.type === "array") {
    if (!Array.isArray(value) || value.length < rule.minItems || value.length > rule.maxItems) errors.push("invalid_array:" + key);
    else value.forEach((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) { errors.push("invalid_array_item:" + key + ":" + index); return; }
      for (const [itemKey, itemValue] of Object.entries(item)) {
        const itemRule = rule.items.properties[itemKey];
        if (!itemRule) { errors.push("parameter_not_allowed:" + key + "." + itemKey); continue; }
        validateValue(itemRule, itemValue, key + "." + itemKey, errors);
      }
    });
  }
}
export function validateRubeeActionRequest(request) {
  const errors = [];
  if (!request || typeof request !== "object" || Array.isArray(request)) return { valid: false, executable: false, errors: ["request_must_be_object"] };
  const { action, params = {} } = request;
  if (typeof action !== "string" || !Object.hasOwn(RUBEE_ACTIONS, action)) {
    return { valid: false, executable: false, errors: [DENIED_ACTIONS.has(action) ? "mutation_action_forbidden" : "action_not_allowlisted"] };
  }
  if (!params || typeof params !== "object" || Array.isArray(params)) errors.push("params_must_be_object");
  else for (const [key, value] of Object.entries(params)) {
    const rule = RUBEE_ACTIONS[action].input.properties[key];
    if (!rule) { errors.push("parameter_not_allowed:" + key); continue; }
    if (/(secret|token|authorization|password|pin)/i.test(key)) { errors.push("sensitive_parameter_forbidden:" + key); continue; }
    validateValue(rule, value, key, errors);
  }
  if (errors.length) return { valid: false, executable: false, errors };
  const security = RUBEE_ACTIONS[action].security;
  const modeBlocked = action === "getAgentKnowledge" && params.mode && params.mode !== "manifest";
  return {
    valid: true, executable: security.backendVerified && !modeBlocked,
    blockedReason: !security.backendVerified ? "backend_handler_unverified" : modeBlocked ? "apps_script_only_supports_manifest_mode" : null,
    errors: [], action, params: { ...params }, security,
  };
}
