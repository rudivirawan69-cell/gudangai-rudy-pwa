#!/usr/bin/env node
/**
 * Read-only endpoint smoke checks for the canonical GudangAI Worker.
 *
 * Usage:
 *   npm run smoke:endpoint
 *   BASE_URL=https://example.workers.dev npm run smoke:endpoint
 *
 * Optional:
 *   CORS_ALLOWED_ORIGINS="https://host-a,https://host-b"
 *   CORS_DENIED_ORIGINS="https://nasgor69.com,https://app.nasgor69.com"
 *
 * This script sends only GET and OPTIONS requests. It never sends credentials,
 * writes warehouse data, triggers a deploy, or enables tracing.
 */
import { randomUUID } from 'node:crypto';

const DEFAULT_BASE_URL = 'https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev';
const DEFAULT_ALLOWED_ORIGINS = [
  'https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev',
  'https://gudangai-rudy-pwa-live.vercel.app',
];
const DEFAULT_DENIED_ORIGINS = [
  'https://nasgor69.com',
  'https://app.nasgor69.com',
  'https://www.nasgor69.com',
];
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS || 10000);
const baseUrl = new URL(process.env.BASE_URL || DEFAULT_BASE_URL);
if (baseUrl.protocol !== 'https:' && baseUrl.hostname !== 'localhost') {
  throw new Error('BASE_URL must use HTTPS (localhost is allowed for local testing).');
}
const splitOrigins = (value, fallback) => (value
  ? value.split(',').map((item) => item.trim()).filter(Boolean)
  : fallback);
const allowedOrigins = splitOrigins(process.env.CORS_ALLOWED_ORIGINS, DEFAULT_ALLOWED_ORIGINS);
const deniedOrigins = splitOrigins(process.env.CORS_DENIED_ORIGINS, DEFAULT_DENIED_ORIGINS);
const results = [];

function endpoint(path) {
  return new URL(path, baseUrl).toString();
}

async function request(path, options = {}) {
  const startedAt = performance.now();
  const response = await fetch(endpoint(path), {
    ...options,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: 'follow',
  });
  const elapsedMs = Math.round((performance.now() - startedAt) * 100) / 100;
  const bodyText = await response.text();
  let json = null;
  try { json = bodyText ? JSON.parse(bodyText) : null; } catch { /* non-JSON response */ }
  return { response, elapsedMs, bodyText, json };
}

async function check(name, fn) {
  const startedAt = performance.now();
  try {
    const details = await fn();
    results.push({ name, status: 'PASS', ...details });
  } catch (error) {
    results.push({
      name,
      status: 'FAIL',
      error: String(error?.message || error),
      elapsedMs: Math.round((performance.now() - startedAt) * 100) / 100,
    });
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

await check('GET /api/health returns successful JSON', async () => {
  const { response, elapsedMs, json } = await request('/api/health');
  assert(response.status === 200, `expected HTTP 200, received ${response.status}`);
  assert(json && typeof json === 'object' && json.success === true, 'health body must be JSON with success=true');
  return { httpStatus: response.status, elapsedMs, deploymentTarget: json.deploymentTarget || null };
});

await check('GET /api/mutation-history is JSON and remains auth-gated', async () => {
  const { response, elapsedMs, json } = await request('/api/mutation-history');
  assert([200, 401, 403].includes(response.status), `unexpected HTTP ${response.status}`);
  assert(json && typeof json === 'object' && !Array.isArray(json), 'mutation-history response must be a JSON object');
  return {
    httpStatus: response.status,
    elapsedMs,
    measurement: 'unauthenticated route/auth-gate latency only; not a downstream D1/Supabase latency measurement',
  };
});

for (const origin of allowedOrigins) {
  await check(`OPTIONS CORS allows ${origin}`, async () => {
    const { response, elapsedMs } = await request('/api/health', {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'authorization,content-type',
      },
    });
    assert(response.status === 200, `expected HTTP 200, received ${response.status}`);
    assert(response.headers.get('access-control-allow-origin') === origin, 'Access-Control-Allow-Origin does not match requested origin');
    const methods = response.headers.get('access-control-allow-methods') || '';
    assert(/\\bGET\\b/i.test(methods) && /\\bOPTIONS\\b/i.test(methods), 'CORS allow-methods must include GET and OPTIONS');
    const headers = response.headers.get('access-control-allow-headers') || '';
    assert(/authorization/i.test(headers) && /content-type/i.test(headers), 'CORS allow-headers must include authorization and content-type');
    return { httpStatus: response.status, elapsedMs, origin };
  });
}

for (const origin of deniedOrigins) {
  await check(`OPTIONS CORS rejects unconfigured origin ${origin}`, async () => {
    const { response, elapsedMs } = await request('/api/health', {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'authorization,content-type',
      },
    });
    assert(response.status === 403, `expected HTTP 403 for unconfigured origin, received ${response.status}`);
    assert(!response.headers.get('access-control-allow-origin'), 'disallowed origin must not receive Access-Control-Allow-Origin');
    return { httpStatus: response.status, elapsedMs, origin };
  });
}

await check('GET /sw.js returns JavaScript with revalidation cache policy', async () => {
  const { response, elapsedMs } = await request('/sw.js');
  assert(response.status === 200, `expected HTTP 200, received ${response.status}`);
  const cache = response.headers.get('cache-control') || '';
  assert(/no-cache|no-store|max-age=0/i.test(cache), `unexpected cache-control: ${cache || '(missing)'}`);
  return { httpStatus: response.status, elapsedMs, cacheControl: cache };
});

await check('GET /index.html returns HTML with revalidation cache policy', async () => {
  const { response, elapsedMs, bodyText } = await request('/index.html');
  assert(response.status === 200, `expected HTTP 200, received ${response.status}`);
  assert(/text\\/html/i.test(response.headers.get('content-type') || ''), 'content-type must be text/html');
  assert(/<html[\\s>]/i.test(bodyText), 'response body does not look like HTML');
  const cache = response.headers.get('cache-control') || '';
  assert(/no-cache|no-store|max-age=0/i.test(cache), `unexpected cache-control: ${cache || '(missing)'}`);
  return { httpStatus: response.status, elapsedMs, cacheControl: cache };
});

await check('GET nonexistent hashed asset returns real 404, not SPA fallback', async () => {
  const missingPath = `/assets/smoke-missing-${randomUUID()}.js`;
  const { response, elapsedMs } = await request(missingPath);
  assert(response.status === 404, `expected HTTP 404, received ${response.status}`);
  assert(!/text\\/html/i.test(response.headers.get('content-type') || ''), 'missing asset incorrectly returned HTML');
  return { httpStatus: response.status, elapsedMs, path: missingPath };
});

const failures = results.filter((item) => item.status === 'FAIL');
const timings = results.filter((item) => Number.isFinite(item.elapsedMs));
const summary = {
  baseUrl: baseUrl.origin,
  checkedAt: new Date().toISOString(),
  total: results.length,
  passed: results.length - failures.length,
  failed: failures.length,
  // Keep per-request timings. Do not average unlike routes or infer backend
  // latency from the unauthenticated mutation-history request.
  timingsMs: timings.map(({ name, elapsedMs, httpStatus }) => ({ name, elapsedMs, httpStatus })),
  results,
};
console.log(JSON.stringify(summary, null, 2));
if (failures.length) process.exitCode = 1;
