import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadWranglerConfig, validatePreflight, verifyCloudflareAccess } from './preflight.mjs';

const config = loadWranglerConfig();
const env = {
  CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: 'af'.repeat(16),
};

test('production config passes static preflight with required credentials', () => {
  const result = validatePreflight(config, env);
  assert.equal(result.ok, true, result.errors.join('; '));
  assert.equal(result.workerName, 'gudangai-rudy-pwa-69');
  assert.equal(result.databaseId, '76d2e260-1435-4b26-8324-a331cb8ea3f0');
});

test('missing or malformed Cloudflare credentials fail closed', () => {
  assert.equal(validatePreflight(config, {}).ok, false);
  assert.equal(validatePreflight(config, { ...env, CLOUDFLARE_ACCOUNT_ID: 'wrong' }).ok, false);
  assert.equal(validatePreflight(config, { ...env, CLOUDFLARE_API_TOKEN: '' }).ok, false);
});

test('missing D1 binding fails closed', () => {
  const changed = structuredClone(config);
  changed.d1_databases = [];
  const result = validatePreflight(changed, env);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /D1 DB binding/);
});

test('unsupported AI model identifier fails closed', () => {
  const changed = structuredClone(config);
  changed.vars.AI_MODEL = '@cf/meta/llama-unknown';
  const result = validatePreflight(changed, env);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /Unsupported or invalid AI_MODEL/);
});

test('enabled Shadow Mode passes preflight while Back Writes remains explicitly enabled', () => {
  const changed = structuredClone(config);
  changed.vars.GUDANGAI_TRANSACTION_SHADOW_ENABLED = 'true';
  changed.vars.GUDANGAI_BACK_WRITES_ENABLED = 'true';
  const result = validatePreflight(changed, env);
  assert.equal(result.ok, true, result.errors.join('; '));
  assert.equal(changed.vars.GUDANGAI_BACK_WRITES_ENABLED, 'true');
});

test('Shadow Mode disabled or Back Writes changed fails closed', () => {
  const shadowDisabled = structuredClone(config);
  shadowDisabled.vars.GUDANGAI_TRANSACTION_SHADOW_ENABLED = 'false';
  const shadowResult = validatePreflight(shadowDisabled, env);
  assert.equal(shadowResult.ok, false);
  assert.match(shadowResult.errors.join(' '), /Shadow Mode/);

  const backWritesDisabled = structuredClone(config);
  backWritesDisabled.vars.GUDANGAI_BACK_WRITES_ENABLED = 'false';
  const backResult = validatePreflight(backWritesDisabled, env);
  assert.equal(backResult.ok, false);
  assert.match(backResult.errors.join(' '), /GUDANGAI_BACK_WRITES_ENABLED/);

  const noWriterAllowlist = structuredClone(config);
  noWriterAllowlist.vars.FRONT_WRITE_USER_IDS = '  ';
  const allowlistResult = validatePreflight(noWriterAllowlist, env);
  assert.equal(allowlistResult.ok, false);
  assert.match(allowlistResult.errors.join(' '), /FRONT_WRITE_USER_IDS/);
});

test('Cloudflare access probe verifies active token and performs only a read-only D1 query', async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith(`/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/tokens/verify`)) {
      return { ok: true, status: 200, json: async () => ({ success: true, result: { status: 'active' } }) };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, result: [{ success: true, results: [{ preflight: 1 }] }] }),
    };
  };
  const result = await verifyCloudflareAccess({
    accountId: env.CLOUDFLARE_ACCOUNT_ID,
    databaseId: '76d2e260-1435-4b26-8324-a331cb8ea3f0',
    token: env.CLOUDFLARE_API_TOKEN,
    fetchImpl,
  });
  assert.deepEqual(result, { tokenActive: true, d1QueryAccess: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/tokens/verify`);
  assert.doesNotMatch(calls[0].url, /\/user\/tokens\/verify$/);
  assert.equal(calls[1].options.method, 'POST');
  assert.equal(JSON.parse(calls[1].options.body).sql, 'SELECT 1 AS preflight');
});

test('D1 permission failure blocks preflight before migration', async () => {
  let call = 0;
  const fetchImpl = async () => {
    call += 1;
    if (call === 1) {
      return { ok: true, status: 200, json: async () => ({ success: true, result: { status: 'active' } }) };
    }
    return { ok: false, status: 403, json: async () => ({ success: false, errors: [{ code: 7403 }] }) };
  };
  await assert.rejects(
    verifyCloudflareAccess({
      accountId: env.CLOUDFLARE_ACCOUNT_ID,
      databaseId: '76d2e260-1435-4b26-8324-a331cb8ea3f0',
      token: env.CLOUDFLARE_API_TOKEN,
      fetchImpl,
    }),
    /HTTP 403, code 7403/,
  );
});


test('production deploy is manual-only and requires explicit deploy=true on main', () => {
  const workflow = readFileSync(new URL('../.github/workflows/webpack.yml', import.meta.url), 'utf8');
  const deployCondition = workflow.match(/^\s+if:\s*>-\s*\n([\s\S]*?)(?=^\s+runs-on:)/m)?.[1] || '';
  assert.match(deployCondition, /workflow_dispatch/);
  assert.match(deployCondition, /inputs\.deploy == true/);
  assert.match(deployCondition, /refs\/heads\/main/);
  assert.doesNotMatch(deployCondition, /github\.event_name == 'push'/);
  assert.doesNotMatch(deployCondition, /github\.event_name == 'pull_request'/);
});
