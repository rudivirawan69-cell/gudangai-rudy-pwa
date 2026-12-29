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
  for (const phrase of ['source of truth for business operations','must run as a separate developer-side or separately hosted service','read-only','fail closed','human review before merge','Supabase authentication and authorization unchanged']) assert.ok(guide.includes(phrase), 'Missing contract phrase: ' + phrase);
  for (const phrase of ['Cloudflare Workers','Hermes Agent','LangBot','MCP','transaction-write','no direct database credentials','production deployment remains disabled']) assert.ok(adoption.includes(phrase), 'Missing adoption guard: ' + phrase);
});
