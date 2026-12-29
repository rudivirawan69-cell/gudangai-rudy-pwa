import { RUBEE_ACTIONS, validateRubeeActionRequest } from './rubee-actions.v1.mjs';

const mappings = [
  ['gudangai_stock_list', 'getAllStock', 'Membaca daftar stok berdasarkan entitas.', ['entitas']],
  ['gudangai_stock_search', 'searchByName', 'Mencari barang berdasarkan nama.', ['q']],
  ['gudangai_po_status', 'getStatusPO', 'Membaca status purchase order.'],
  ['gudangai_po_analysis', 'getPOAnalysis', 'Membaca analisis PO read-only.'],
  ['gudangai_stockout_risk', 'getStockoutRisk', 'Membaca estimasi risiko stok habis.', ['windowDays', 'thresholdDays']],
  ['gudangai_sync_metrics', 'getSyncMetrics', 'Membaca metrik sinkronisasi.'],
  ['gudangai_spreadsheet_manifest', 'getAgentKnowledge', 'Membaca manifest daftar sheet.'],
];

export const GUDANGAI_MCP_PROTOCOL_VERSION = '2025-03-26';

export const GUDANGAI_MCP_TOOLS = Object.freeze(Object.fromEntries(mappings.map(([name, action, description, required = []]) => {
  const definition = RUBEE_ACTIONS[action];
  if (!definition || definition.security.effect !== 'read_only' || !definition.security.backendVerified) {
    throw new Error('MCP action is not a verified read-only action: ' + action);
  }
  return [name, Object.freeze({
    name, description, action,
    inputSchema: Object.freeze({
      type: 'object',
      additionalProperties: false,
      ...(required.length ? { required: [...required] } : {}),
      properties: Object.freeze({ ...definition.input.properties }),
    }),
    security: Object.freeze({
      effect: 'read_only',
      authentication: 'supabase_bearer_required',
      permission: definition.security.permission,
      execution: 'existing_worker_gateway_only',
    }),
  })];
})));

export function listGudangaiMcpTools() {
  return Object.values(GUDANGAI_MCP_TOOLS).map((tool) => ({
    name: tool.name, description: tool.description, inputSchema: tool.inputSchema,
  }));
}

export function validateGudangaiMcpToolCall(name, args = {}) {
  const tool = GUDANGAI_MCP_TOOLS[name];
  if (!tool) return { ok: false, code: 'MCP_TOOL_NOT_ALLOWLISTED', executable: false };
  if (name === 'gudangai_spreadsheet_manifest') {
    args = { ...args, mode: 'manifest' };
  }
  const missing = (tool.inputSchema.required || []).filter((key) => args[key] === undefined || args[key] === null || args[key] === '');
  if (missing.length) return { ok: false, code: 'MCP_REQUIRED_ARGUMENT_MISSING', executable: false, missing };
  const validation = validateRubeeActionRequest({ action: tool.action, params: args });
  if (!validation.valid || !validation.executable) {
    return {
      ok: false, code: validation.blockedReason || validation.errors?.[0] || 'MCP_ARGUMENTS_INVALID',
      executable: false, errors: validation.errors || [],
    };
  }
  return {
    ok: true, code: 'MCP_CALL_VALIDATED_NOT_EXECUTED',
    executable: false,
    action: tool.action,
    params: validation.params,
    security: tool.security,
    dispatch: 'not_implemented',
  };
}
