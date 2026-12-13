/**
 * Development-only contract. Derived from worker.js READ_ONLY_ACTIONS and
 * cloudflare/agentSkills.js EXTRA_READ_ACTIONS at main 70d119e.
 * Never imported by the production Worker.
 */
const common = {
  entitas: { type: "string", enum: ["CV", "PT", "ALL", "BAHAN_BAKU"] },
  from: { type: "string", format: "date" }, to: { type: "string", format: "date" },
  days: { type: "integer", minimum: 1, maximum: 365 },
  limit: { type: "integer", minimum: 1, maximum: 500 },
};
const definitions = [
  ["ping", "health.read", {}], ["status", "health.read", {}],
  ["getConfig", "config.read", {}], ["getDashboard", "dashboard.read", {}],
  ["getDashboardData", "dashboard.read", {}],
  ["getAllStock", "stock.read", { entitas: common.entitas }],
  ["getStockAll", "stock.read", { entitas: common.entitas }],
  ["getStockByCode", "stock.read", { kode: { type: "string", minLength: 1, maxLength: 64 }, kodeBarang: { type: "string", minLength: 1, maxLength: 64 }, entitas: common.entitas }],
  ["searchByName", "stock.search", { query: { type: "string", minLength: 1, maxLength: 120 }, nama: { type: "string", minLength: 1, maxLength: 120 }, entitas: common.entitas }],
  ["getLowStock", "stock.read", { entitas: common.entitas, limit: common.limit }],
  ["getTransactionHistory", "transactions.read", { ...common }],
  ["getStatusPO", "purchase-order.read", { from: common.from, to: common.to, periode: { type: "string", enum: ["minggu-ini", "bulan-ini", "custom"] } }],
  ["bootstrap", "agent.context.read", {}], ["validateImportedItems", "imports.validate", {}],
  ["getStockDelta", "stock.changes.read", { ...common }],
  ["getSyncMetrics", "sync.metrics.read", { from: common.from, to: common.to, days: common.days }],
  ["getLastUpdate", "system.last-update.read", {}],
  ["getPOAnalysis", "purchase-order.analysis.read", { entitas: common.entitas, limit: common.limit }],
  ["getStockoutRisk", "stockout-risk.read", { entitas: common.entitas, days: common.days, limit: common.limit }],
  ["getAgentKnowledge", "agent.knowledge.read", { mode: { type: "string", enum: ["manifest", "context"] } }],
  ["getMutationRecommendations", "mutation.recommendations.read", { entitas: common.entitas }],
  ["getPendingAgentDrafts", "agent.drafts.read", { status: { type: "string", enum: ["pending", "approved", "rejected", "all"] }, limit: common.limit }],
];
export const RUBEE_ACTION_CONTRACT_VERSION = "1.0.0";
export const RUBEE_ACTIONS = Object.freeze(Object.fromEntries(definitions.map(([name, permission, properties]) => [
  name, Object.freeze({
    name, description: "Existing Rubee capability: " + name,
    input: Object.freeze({ type: "object", additionalProperties: false, properties: Object.freeze(properties) }),
    security: Object.freeze({
      authentication: "supabase_bearer_required", permission, effect: "read_only",
      execution: "existing_worker_gateway_only", approval: "not_applicable",
    }),
  }),
])));
const DENIED_ACTIONS = new Set(["addTransaction", "bulkTransaction", "stageAgentDraft", "deleteAll", "updateStock", "createPurchaseOrder", "writeCell", "setFormula"]);
function validDate(value) {
  if (typeof value !== "string" || value.length !== 10 || value[4] !== "-" || value[7] !== "-") return false;
  const parts = value.split("-").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part))) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
export function validateRubeeActionRequest(request) {
  const errors = [];
  if (!request || typeof request !== "object" || Array.isArray(request)) return { valid: false, errors: ["request_must_be_object"] };
  const { action, params = {} } = request;
  if (typeof action !== "string" || !Object.hasOwn(RUBEE_ACTIONS, action)) {
    return { valid: false, errors: [DENIED_ACTIONS.has(action) ? "mutation_action_forbidden" : "action_not_allowlisted"] };
  }
  if (!params || typeof params !== "object" || Array.isArray(params)) errors.push("params_must_be_object");
  else for (const [key, value] of Object.entries(params)) {
    const rule = RUBEE_ACTIONS[action].input.properties[key];
    if (!rule) { errors.push("parameter_not_allowed:" + key); continue; }
    if (/(secret|token|authorization|password|pin)/i.test(key)) { errors.push("sensitive_parameter_forbidden:" + key); continue; }
    if (rule.type === "string") {
      if (typeof value !== "string" || value.length < (rule.minLength || 0) || value.length > (rule.maxLength || 256)) errors.push("invalid_string:" + key);
      else if (rule.enum && !rule.enum.includes(value)) errors.push("invalid_enum:" + key);
      else if (rule.format === "date" && !validDate(value)) errors.push("invalid_date:" + key);
    } else if (rule.type === "integer" && (!Number.isInteger(value) || value < rule.minimum || value > rule.maximum)) errors.push("invalid_integer:" + key);
  }
  return errors.length ? { valid: false, errors } : {
    valid: true, errors: [], action, params: { ...params }, security: RUBEE_ACTIONS[action].security,
  };
}
