import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPECTED_WORKER = 'gudangai-rudy-pwa-69';
const EXPECTED_D1_NAME = 'gudangai-rudy-pwa-69-db';
const EXPECTED_D1_ID = '76d2e260-1435-4b26-8324-a331cb8ea3f0';
const REQUIRED_SECRETS = [
  'ANTHROPIC_API_KEY',
  'GUDANGAI_BACK_TOKEN',
  'GUDANGAI_SHEETS_API_SECRET',
  'NOTION_API_KEY',
  'SUPABASE_URL',
];
const REQUIRED_VARS = [
  'AI_MODEL',
  'ALLOWED_ORIGINS',
  'ANTHROPIC_FALLBACK_ENABLED',
  'ANTHROPIC_MODEL',
  'CACHE_VERSI',
  'FRONT_WRITE_USER_IDS',
  'GUDANGAI_BACK_API_URL',
  'GUDANGAI_BACK_SPREADSHEET_ID',
  'GUDANGAI_BACK_WRITES_ENABLED',
  'GUDANGAI_FRONT_SPREADSHEET_ID',
  'GUDANGAI_SHEETS_API_URL',
  'GUDANGAI_TRANSACTION_SHADOW_ENABLED',
  'SUPABASE_PUBLISHABLE_KEY',
];
const SUPPORTED_MODELS = {
  AI_MODEL: new Set(['@cf/meta/llama-3.1-8b-instruct-fast']),
  ANTHROPIC_MODEL: new Set(['claude-sonnet-5-5']),
};

function stripJsonComments(source) {
  return source.replace(/^\s*\/\/.*$/gm, '');
}

export function loadWranglerConfig(configPath = path.join(ROOT, 'wrangler.jsonc')) {
  const source = fs.readFileSync(configPath, 'utf8');
  return JSON.parse(stripJsonComments(source));
}

export function validatePreflight(config, env = process.env) {
  const errors = [];
  const add = (message) => errors.push(message);

  if (config.name !== EXPECTED_WORKER) add(`Worker name must be ${EXPECTED_WORKER}.`);
  if (config.main !== 'worker.js') add('Worker entrypoint must remain worker.js.');
  if (config.keep_vars !== true) add('keep_vars must remain true.');
  if (config.assets?.directory !== './dist') add('Worker assets directory must remain ./dist.');
  if (!config.assets?.run_worker_first?.includes('/assets/*')) add('Hashed assets must remain routed through Worker first.');
  if (config.ai?.binding !== 'AI') add('Workers AI binding must remain AI.');

  const db = config.d1_databases?.find((item) => item.binding === 'DB');
  if (!db || db.database_name !== EXPECTED_D1_NAME || db.database_id !== EXPECTED_D1_ID || db.migrations_dir !== 'migrations') {
    add('D1 DB binding, database identity, or migrations directory does not match the approved production target.');
  } else if (!fs.existsSync(path.join(ROOT, db.migrations_dir))) {
    add('Configured D1 migrations directory does not exist.');
  }

  const declaredSecrets = new Set(config.secrets?.required || []);
  for (const name of REQUIRED_SECRETS) {
    if (!declaredSecrets.has(name)) add(`Required Worker secret declaration is missing: ${name}.`);
  }

  for (const name of REQUIRED_VARS) {
    if (!String(config.vars?.[name] ?? '').trim()) add(`Required Worker variable is missing or empty: ${name}.`);
  }

  for (const [name, allowed] of Object.entries(SUPPORTED_MODELS)) {
    const value = String(config.vars?.[name] ?? '').trim();
    if (!allowed.has(value)) add(`Unsupported or invalid ${name} model identifier: ${value || '(empty)'}.`);
  }

  if (String(config.vars?.ANTHROPIC_FALLBACK_ENABLED).toLowerCase() !== 'true') {
    add('ANTHROPIC_FALLBACK_ENABLED must remain true.');
  }
  if (String(config.vars?.GUDANGAI_BACK_WRITES_ENABLED).toLowerCase() !== 'true') {
    add('GUDANGAI_BACK_WRITES_ENABLED must remain true.');
  }
  if (String(config.vars?.GUDANGAI_TRANSACTION_SHADOW_ENABLED).toLowerCase() !== 'true') {
    add('Transaction Shadow Mode must be explicitly enabled in the reviewed source configuration.');
  }

  const token = String(env.CLOUDFLARE_API_TOKEN || '').trim();
  if (!token) add('GitHub Production secret CLOUDFLARE_API_TOKEN is missing.');
  const accountId = String(env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  if (!/^[a-f0-9]{32}$/i.test(accountId)) {
    add('CLOUDFLARE_ACCOUNT_ID is missing or is not a 32-character hexadecimal Cloudflare account ID.');
  }

  return {
    ok: errors.length === 0,
    errors,
    workerName: config.name,
    databaseName: db?.database_name || null,
    databaseId: db?.database_id || null,
    accountId,
    token,
  };
}

async function cloudflareRequest(url, token, options = {}, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
    signal: AbortSignal.timeout(15000),
  });
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error(`Cloudflare API returned a non-JSON response (HTTP ${response.status}).`);
  }
  if (!response.ok || body?.success !== true) {
    const code = Array.isArray(body?.errors) ? body.errors.map((item) => item.code).filter(Boolean).join(',') : '';
    const endpoint = new URL(url).pathname;
    throw new Error(`Cloudflare API request ${endpoint} failed (HTTP ${response.status}${code ? `, code ${code}` : ''}).`);
  }
  return body;
}

export async function verifyCloudflareAccess({ accountId, databaseId, token, fetchImpl = globalThis.fetch }) {
  if (!token) throw new Error('Cloudflare API token is missing.');
  if (!/^[a-f0-9]{32}$/i.test(String(accountId || ''))) throw new Error('Cloudflare account ID is invalid.');
  if (!databaseId) throw new Error('Cloudflare D1 database ID is missing.');

  const base = 'https://api.cloudflare.com/client/v4';
  const verification = await cloudflareRequest(`${base}/accounts/${accountId}/tokens/verify`, token, {}, fetchImpl);
  if (verification.result?.status !== 'active') throw new Error('Cloudflare API token is not active.');

  // A read-only SELECT through the same D1 query endpoint used by Wrangler catches
  // a wrong account/database ID and missing D1 query permission before migrations.
  const query = await cloudflareRequest(
    `${base}/accounts/${accountId}/d1/database/${databaseId}/query`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql: 'SELECT 1 AS preflight' }),
    },
    fetchImpl,
  );
  if (!Array.isArray(query.result) || query.result.length === 0 || query.result.some((item) => item.success === false)) {
    throw new Error('Cloudflare D1 read-only permission probe did not return a successful result.');
  }
  return { tokenActive: true, d1QueryAccess: true };
}

export async function runPreflight({ configPath, env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const config = loadWranglerConfig(configPath);
  const checked = validatePreflight(config, env);
  if (!checked.ok) {
    for (const error of checked.errors) console.error(`::error::${error}`);
    return false;
  }

  try {
    await verifyCloudflareAccess({
      accountId: checked.accountId,
      databaseId: checked.databaseId,
      token: checked.token,
      fetchImpl,
    });
  } catch (error) {
    console.error(`::error::Cloudflare preflight failed: ${error.message}`);
    return false;
  }

  console.log(`Preflight passed: ${checked.workerName}; D1 ${checked.databaseName}; token active; D1 query permission verified; model IDs valid; required bindings and vars present.`);
  return true;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  runPreflight().then((ok) => {
    if (!ok) process.exitCode = 1;
  }).catch((error) => {
    console.error(`::error::Preflight could not read deployment configuration: ${error.message}`);
    process.exitCode = 1;
  });
}
