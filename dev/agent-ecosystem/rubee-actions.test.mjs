import test from "node:test";
import assert from "node:assert/strict";
import { RUBEE_ACTIONS, validateRubeeActionRequest } from "./rubee-actions.v1.mjs";

test("mapped Rubee capabilities are read-only and require Supabase bearer auth", () => {
  assert.ok(Object.keys(RUBEE_ACTIONS).length >= 20);
  for (const action of Object.values(RUBEE_ACTIONS)) {
    assert.equal(action.security.effect, "read_only", action.name);
    assert.equal(action.security.authentication, "supabase_bearer_required", action.name);
    assert.equal(action.security.execution, "existing_worker_gateway_only", action.name);
    assert.equal(action.input.additionalProperties, false, action.name);
  }
});
test("accepts known read action with bounded valid parameters", () => {
  const result = validateRubeeActionRequest({ action: "getStatusPO", params: { from: "2026-12-07", to: "2026-12-13", periode: "custom" } });
  assert.equal(result.valid, true);
  assert.equal(result.security.effect, "read_only");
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
  assert.equal(validateRubeeActionRequest({ action: "getStatusPO", params: { from: "2026-02-31" } }).valid, false);
  assert.equal(validateRubeeActionRequest({ action: "getLowStock", params: { limit: 501 } }).valid, false);
  assert.equal(validateRubeeActionRequest(null).valid, false);
  assert.equal(validateRubeeActionRequest({ action: "getAllStock", params: [] }).valid, false);
});
