import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EXTRA_READ_ACTIONS } from "../../cloudflare/agentSkills.js";
import { RUBEE_ACTIONS, validateRubeeActionRequest } from "./rubee-actions.v1.mjs";

test("mapped Rubee capabilities are read-only and require Supabase bearer auth", () => {
  assert.equal(Object.keys(RUBEE_ACTIONS).length, 22);
  for (const action of Object.values(RUBEE_ACTIONS)) {
    assert.equal(action.security.effect, "read_only", action.name);
    assert.equal(action.security.authentication, "supabase_bearer_required", action.name);
    assert.equal(action.input.additionalProperties, false, action.name);
  }
});
test("accepts verified read actions with actual Apps Script parameter names", () => {
  const po = validateRubeeActionRequest({ action: "getStatusPO", params: {} });
  assert.equal(po.valid, true);
  assert.equal(po.executable, true);
  const risk = validateRubeeActionRequest({ action: "getStockoutRisk", params: { windowDays: 30, thresholdDays: 3 } });
  assert.equal(risk.valid, true);
  assert.equal(risk.executable, true);
  const delta = validateRubeeActionRequest({ action: "getStockDelta", params: { sinceTimestamp: "2026-12-13T10:00:00.000Z", entitas: "ALL" } });
  assert.equal(delta.valid, true);
  assert.equal(delta.executable, true);
  const search = validateRubeeActionRequest({ action: "searchByName", params: { q: "ayam", query: "ayam", nama: "ayam", name: "ayam" } });
  assert.equal(search.valid, true);
  assert.equal(search.executable, true);
});
test("blocks Worker allowlist entries without a verified Apps Script handler", () => {
  for (const action of ["getMutationRecommendations", "getPendingAgentDrafts"]) {
    const result = validateRubeeActionRequest({ action, params: {} });
    assert.equal(result.valid, true, action);
    assert.equal(result.executable, false, action);
    assert.equal(result.blockedReason, "backend_handler_unverified", action);
  }
});
test("blocks AgentKnowledge modes not implemented by the Apps Script snapshot", () => {
  const manifest = validateRubeeActionRequest({ action: "getAgentKnowledge", params: { mode: "manifest" } });
  const context = validateRubeeActionRequest({ action: "getAgentKnowledge", params: { mode: "context" } });
  assert.equal(manifest.executable, true);
  assert.equal(context.valid, true);
  assert.equal(context.executable, false);
  assert.equal(context.blockedReason, "apps_script_only_supports_manifest_mode");
});
test("validates import payload structure and bounds", () => {
  assert.equal(validateRubeeActionRequest({ action: "validateImportedItems", params: { entitas: "CV", items: [{ kode: "CV-0001", qty: 2 }] } }).valid, true);
  assert.equal(validateRubeeActionRequest({ action: "validateImportedItems", params: { entitas: "CV", items: [{ kode: "CV-0001", qty: 0 }] } }).valid, false);
  assert.equal(validateRubeeActionRequest({ action: "validateImportedItems", params: { entitas: "ALL", items: [{ kode: "CV-0001", qty: 2 }] } }).valid, false);
});
test("rejects mutation-shaped actions before execution", () => {
  for (const action of ["addTransaction", "bulkTransaction", "stageAgentDraft", "deleteAll", "writeCell"]) {
    const result = validateRubeeActionRequest({ action, params: {} });
    assert.equal(result.valid, false, action);
    assert.match(result.errors[0], /forbidden|allowlisted/);
  }
});
test("rejects unknown and extra parameters", () => {
  assert.equal(validateRubeeActionRequest({ action: "getAllStock", params: { entitas: "CV", secret: "x" } }).valid, false);
  assert.equal(validateRubeeActionRequest({ action: "getAllStock", params: { entitas: "CV", force: true } }).valid, false);
  assert.equal(validateRubeeActionRequest({ action: "getAllStock", params: { entitas: "UNKNOWN" } }).valid, false);
});
test("rejects invalid dates, bounds and malformed requests", () => {
  assert.equal(validateRubeeActionRequest({ action: "getStockDelta", params: { sinceTimestamp: "yesterday" } }).valid, false);
  assert.equal(validateRubeeActionRequest({ action: "getLowStock", params: { limit: 501 } }).valid, false);
  assert.equal(validateRubeeActionRequest({ action: "getTransactionHistory", params: { sheet: "purchase order" } }).valid, false);
  assert.equal(validateRubeeActionRequest(null).valid, false);
  assert.equal(validateRubeeActionRequest({ action: "getAllStock", params: [] }).valid, false);
});
test("executable contract action names exactly match the Worker read allowlist", () => {
  const workerSource = readFileSync(new URL("../../worker.js", import.meta.url), "utf8");
  const start = workerSource.indexOf("const READ_ONLY_ACTIONS = new Set([");
  const end = workerSource.indexOf("]);", start);
  assert.ok(start >= 0 && end > start, "Worker READ_ONLY_ACTIONS declaration must remain discoverable");
  const block = workerSource.slice(start, end);
  const workerNames = [...block.matchAll(/'([^']+)'/g)].map((match) => match[1]);
  const expected = [...new Set([...workerNames, ...EXTRA_READ_ACTIONS])].sort();
  const executableContractNames = Object.values(RUBEE_ACTIONS).filter((action) => action.security.backendVerified).map((action) => action.name).sort();
  assert.deepEqual(executableContractNames, expected);
});
