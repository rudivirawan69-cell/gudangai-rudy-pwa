import test from 'node:test';
import assert from 'node:assert/strict';
import { RUBEE_ACTIONS } from '../dev/agent-ecosystem/rubee-actions.v1.mjs';
import { GUDANGAI_ORGANIZATION, listGudangaiRoles, validateGudangaiOrganization } from '../dev/agent-ecosystem/organization.registry.v1.mjs';

test('organization registry has unique roles and valid delegation targets', () => {
  const result = validateGudangaiOrganization();
  assert.equal(result.ok, true);
  assert.equal(result.roleCount, GUDANGAI_ORGANIZATION.length);
  assert.equal(listGudangaiRoles().length, GUDANGAI_ORGANIZATION.length);
  assert.ok(listGudangaiRoles({ kind: 'runtime' }).length > 0);
  assert.ok(listGudangaiRoles({ kind: 'development' }).length > 0);
});

test('every runtime role is limited to verified read-only Rubee actions', () => {
  for (const role of GUDANGAI_ORGANIZATION.filter((item) => item.kind === 'runtime')) {
    for (const action of role.allowedActions) {
      assert.ok(RUBEE_ACTIONS[action], role.id + ':' + action);
      assert.equal(RUBEE_ACTIONS[action].security.effect, 'read_only');
      assert.equal(RUBEE_ACTIONS[action].security.backendVerified, true);
    }
  }
});

test('development roles cannot receive warehouse runtime actions', () => {
  for (const role of GUDANGAI_ORGANIZATION.filter((item) => item.kind === 'development')) {
    assert.deepEqual(role.allowedActions, []);
  }
});

test('transaction-control is advisory and has no write or mutation actions', () => {
  const role = GUDANGAI_ORGANIZATION.find((item) => item.id === 'transaction-control');
  assert.ok(role);
  assert.deepEqual(role.allowedActions, ['getAllStock', 'getStockByCode', 'getTransactionHistory']);
  assert.ok(role.approvalRequired.includes('all-transaction-execution'));
});

test('cold-chain and SOP roles are not allowed to invent live source access', () => {
  for (const id of ['cold-chain-specialist', 'sop-knowledge-steward']) {
    const role = GUDANGAI_ORGANIZATION.find((item) => item.id === id);
    assert.ok(role);
    assert.deepEqual(role.allowedActions, []);
  }
});

test('all roles have explicit least-privilege denials', () => {
  for (const role of GUDANGAI_ORGANIZATION) {
    assert.ok(role.deniedCapabilities.includes('bulkTransaction'));
    assert.ok(role.deniedCapabilities.includes('manageSecrets'));
  }
});
