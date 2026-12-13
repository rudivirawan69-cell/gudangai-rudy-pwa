import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const lock = JSON.parse(await readFile(new URL('../docs/agent-ecosystem/upstreams.lock.json', import.meta.url), 'utf8'));
const guide = await readFile(new URL('../docs/agent-ecosystem/README.md', import.meta.url), 'utf8');

test('upstream repositories are pinned to immutable full commit SHAs', () => {
  assert.equal(lock.schemaVersion, 1);
  assert.equal(lock.upstreams.length, 2);
  for (const upstream of lock.upstreams) {
    assert.match(upstream.commit, /^[a-f0-9]{40}$/);
    assert.equal(upstream.license, 'MIT');
    assert.match(upstream.url, /^https:\/\/github\.com\//);
  }
});

test('runtime integrations and production deployment remain disabled', () => {
  assert.equal(lock.integrationStatus, 'foundation-only-runtime-disabled');
  assert.equal(lock.safety.runtimeConnectorEnabled, false);
  assert.equal(lock.safety.productionDeploymentAuthorized, false);
  assert.equal(lock.safety.operationalDataIngestion, false);
  assert.equal(lock.safety.rubeeMemoryWriteToolsAllowed, false);
  assert.equal(lock.safety.autonomousProductionCodeEdits, false);
});

test('integration contract preserves explicit security and rollout boundaries', () => {
  for (const phrase of [
    'source of truth for business operations',
    'must run as a separate developer-side or separately hosted service',
    'read-only',
    'fail closed',
    'human review before merge',
    'Supabase authentication and authorization unchanged',
  ]) assert.ok(guide.includes(phrase), `Missing contract phrase: ${phrase}`);
});
