import test from 'node:test';
import assert from 'node:assert/strict';
import { RUBEE_SKILLS, listRubeeSkills, validateRubeeSkillPlan } from '../dev/agent-ecosystem/skills.registry.v1.mjs';
import { GUDANGAI_MCP_TOOLS, listGudangaiMcpTools, validateGudangaiMcpToolCall } from '../dev/agent-ecosystem/mcp-readonly-contract.v1.mjs';
import { RUBEE_ACTIONS } from '../dev/agent-ecosystem/rubee-actions.v1.mjs';
import { validateRubeeMemoryCandidate } from '../dev/agent-ecosystem/memory-policy.v1.mjs';

test('skills registry is versioned, bounded, and uses only verified read-only Worker actions', () => {
  assert.equal(Object.keys(RUBEE_SKILLS).length, 5);
  for (const skill of Object.values(RUBEE_SKILLS)) {
    assert.match(skill.version, /^\d+\.\d+\.\d+$/);
    assert.equal(skill.requiresLiveData, true);
    for (const action of skill.actions) {
      assert.ok(RUBEE_ACTIONS[action], 'Unknown action: ' + action);
      assert.equal(RUBEE_ACTIONS[action].security.effect, 'read_only');
      assert.equal(RUBEE_ACTIONS[action].security.authentication, 'supabase_bearer_required');
      assert.equal(RUBEE_ACTIONS[action].security.backendVerified, true);
      assert.ok(action);
    }
  }
  assert.equal(listRubeeSkills().length, 5);
});

test('skills plans validate and never dispatch or execute', () => {
  const manifest = validateRubeeSkillPlan('spreadsheet-manifest');
  assert.equal(manifest.ok, true);
  assert.equal(manifest.steps[0].params.mode, 'manifest');
  assert.equal(manifest.execution, 'not_implemented_by_registry');
  const stock = validateRubeeSkillPlan('stock-overview', { getAllStock: { entitas: 'CV' } });
  assert.equal(stock.ok, true);
  assert.equal(stock.steps.every((step) => step.effect === 'read_only'), true);
});

test('unknown skills, mutation actions, and parameters outside a skill plan fail closed', () => {
  assert.equal(validateRubeeSkillPlan('shell-exec').code, 'SKILL_NOT_ALLOWLISTED');
  assert.equal(validateRubeeSkillPlan('stock-overview', { bulkTransaction: {} }).code, 'SKILL_ACTION_NOT_IN_PLAN');
  assert.equal(validateRubeeSkillPlan('stock-overview', { getAllStock: { entitas: 'INVALID' } }).ok, false);
});

test('MCP tool list exposes only the explicitly mapped verified read-only actions', () => {
  assert.equal(Object.keys(GUDANGAI_MCP_TOOLS).length, 7);
  assert.equal(listGudangaiMcpTools().length, 7);
  for (const tool of Object.values(GUDANGAI_MCP_TOOLS)) {
    assert.equal(tool.security.effect, 'read_only');
    assert.equal(tool.security.authentication, 'supabase_bearer_required');
    assert.equal(tool.inputSchema.additionalProperties, false);
  }
});

test('MCP calls are validated but never dispatched; manifest mode is fixed', () => {
  const manifest = validateGudangaiMcpToolCall('gudangai_spreadsheet_manifest');
  assert.equal(manifest.ok, true);
  assert.equal(manifest.params.mode, 'manifest');
  assert.equal(manifest.executable, false);
  assert.equal(manifest.dispatch, 'not_implemented');
  const stock = validateGudangaiMcpToolCall('gudangai_stock_list', { entitas: 'PT' });
  assert.equal(stock.ok, true);
  assert.equal(stock.executable, false);
});

test('MCP rejects unknown tools, malformed args, and mutation-shaped tools', () => {
  assert.equal(validateGudangaiMcpToolCall('gudangai_shell_exec').code, 'MCP_TOOL_NOT_ALLOWLISTED');
  assert.equal(validateGudangaiMcpToolCall('gudangai_stock_list', { entitas: 'PT', force: true }).ok, false);
  assert.equal(validateGudangaiMcpToolCall('gudangai_stock_list').code, 'MCP_REQUIRED_ARGUMENT_MISSING');
  assert.equal(validateGudangaiMcpToolCall('gudangai_stockout_risk').code, 'MCP_REQUIRED_ARGUMENT_MISSING');
});

test('memory policy requires approved non-sensitive non-operational notes', () => {
  assert.equal(validateRubeeMemoryCandidate({ category: 'workflow_preference', content: 'Prefer concise audit reports.', userApproved: true }).ok, true);
  assert.equal(validateRubeeMemoryCandidate({ category: 'workflow_preference', content: 'API_KEY=secret-value-very-long', userApproved: true }).code, 'MEMORY_SENSITIVE_DATA_BLOCKED');
  assert.equal(validateRubeeMemoryCandidate({ category: 'skill_note', content: 'Stok CV-0001 qty 500', userApproved: true }).code, 'MEMORY_OPERATIONAL_DATA_BLOCKED');
  assert.equal(validateRubeeMemoryCandidate({ category: 'user_preference', content: 'Use Indonesian language.' }).code, 'MEMORY_EXPLICIT_APPROVAL_REQUIRED');
  assert.equal(validateRubeeMemoryCandidate({ category: 'freeform', content: 'x', userApproved: true }).code, 'MEMORY_CATEGORY_NOT_ALLOWED');
});
