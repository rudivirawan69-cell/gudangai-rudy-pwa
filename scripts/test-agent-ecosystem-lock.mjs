import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const lock = JSON.parse(await readFile(new URL('../docs/agent-ecosystem/upstreams.lock.json', import.meta.url), 'utf8'));
const guide = await readFile(new URL('../docs/agent-ecosystem/README.md', import.meta.url), 'utf8');
const adoption = await readFile(new URL('../docs/agent-ecosystem/HERMES_LANGBOT_ADOPTION.md', import.meta.url), 'utf8');
test('all upstream repositories are pinned to immutable full commit SHAs with declared licenses', () => {
  assert.equal(lock.schemaVersion, 1); assert.equal(lock.upstreams.length, 4);
  const ids = new Set(lock.upstreams.map((item) => item.id));
  for (const id of ['agent-native', 'ai-memory', 'hermes-agent', 'langbot']) assert.ok(ids.has(id), 'Missing upstream: ' + id);
  for (const upstream of lock.upstreams) { assert.match(upstream.commit, /^[a-f0-9]{40}$/); assert.ok(['MIT', 'Apache-2.0'].includes(upstream.license)); assert.match(upstream.url, /^https:\/\/github\.com\//); }
});
test('runtime integrations and production deployment remain disabled', () => {
  assert.equal(lock.integrationStatus, 'foundation-only-runtime-disabled');
  for (const key of ['runtimeConnectorEnabled','productionDeploymentAuthorized','operationalDataIngestion','rubeeMemoryWriteToolsAllowed','autonomousProductionCodeEdits','transactionWriteToolsAllowed','externalMessagingEnabled']) assert.equal(lock.safety[key], false, key + ' must remain disabled');
});
test('integration contract preserves explicit security and rollout boundaries', () => {
  const guideText = guide.toLowerCase(); const adoptionText = adoption.toLowerCase();
  for (const phrase of ['source of truth for business operations','read-only','fail closed','supabase authentication and authorization unchanged']) assert.ok(guideText.includes(phrase), 'Missing contract phrase: ' + phrase);
  for (const phrase of ['cloudflare workers','hermes agent','langbot','mcp','write transactions','no direct database credentials','production deployment remains disabled','reviewable branch/pr and mandatory ci','separately hosted, isolated service']) assert.ok(adoptionText.includes(phrase), 'Missing adoption guard: ' + phrase);
});
