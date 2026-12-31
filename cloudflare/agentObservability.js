const ALLOWED_KEYS = new Set([
  'event', 'timestamp', 'correlationId', 'skill', 'action',
  'ok', 'outcome', 'code', 'latencyMs', 'failureCodes', 'sourceReadAtRaw',
]);

export function agentCorrelationId(request) {
  const candidate = request?.headers?.get?.('cf-ray')
    || request?.headers?.get?.('x-request-id')
    || request?.headers?.get?.('x-correlation-id');
  if (typeof candidate === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(candidate.trim())) {
    return candidate.trim();
  }
  return globalThis.crypto?.randomUUID?.()
    || `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function logAgentAction(entry = {}) {
  const ok = entry.ok === true;
  const record = {
    event: 'rubee.action',
    timestamp: new Date().toISOString(),
    correlationId: typeof entry.correlationId === 'string' ? entry.correlationId.slice(0, 128) : null,
    skill: typeof entry.skill === 'string' ? entry.skill.slice(0, 64) : null,
    action: typeof entry.action === 'string' ? entry.action.slice(0, 96) : 'unknown',
    ok,
    outcome: ok ? 'accepted' : 'rejected',
    code: typeof entry.code === 'string' ? entry.code.slice(0, 96) : (ok ? 'OK' : 'UNKNOWN_ERROR'),
    latencyMs: Number.isFinite(entry.latencyMs) ? Math.max(0, Math.round(entry.latencyMs)) : null,
    failureCodes: typeof entry.failureCodes === 'string'
      ? entry.failureCodes.replace(/[^A-Za-z0-9_.:; -]/g, '').slice(0, 512)
      : null,
    sourceReadAtRaw: typeof entry.sourceReadAtRaw === 'string'
      ? entry.sourceReadAtRaw.slice(0, 64)
      : (entry.sourceReadAtRaw == null ? null : String(entry.sourceReadAtRaw).slice(0, 32)),
  };
  const clean = Object.fromEntries(
    [...ALLOWED_KEYS].filter((key) => record[key] !== null && record[key] !== undefined)
      .map((key) => [key, record[key]])
  );
  console.log(JSON.stringify(clean));
  return clean;
}

const PROVIDER_ALLOWED_KEYS = new Set([
  'event', 'timestamp', 'correlationId', 'provider', 'stage', 'outcome', 'code', 'latencyMs',
]);

export function logAgentProvider(entry = {}) {
  const record = {
    event:'rubee.provider',
    timestamp:new Date().toISOString(),
    correlationId:typeof entry.correlationId === 'string' ? entry.correlationId.slice(0, 128) : null,
    provider:typeof entry.provider === 'string' ? entry.provider.slice(0, 64) : 'unknown',
    stage:typeof entry.stage === 'string' ? entry.stage.slice(0, 32) : 'unknown',
    outcome:entry.outcome === 'success' ? 'success' : 'error',
    code:typeof entry.code === 'string' && /^[A-Z0-9_.:-]{1,96}$/.test(entry.code) ? entry.code : 'UNKNOWN_PROVIDER_ERROR',
    latencyMs:Number.isFinite(entry.latencyMs) ? Math.max(0, Math.round(entry.latencyMs)) : null,
  };
  const clean = Object.fromEntries(
    [...PROVIDER_ALLOWED_KEYS].filter((key) => record[key] !== null && record[key] !== undefined)
      .map((key) => [key, record[key]])
  );
  console.log(JSON.stringify(clean));
  return clean;
}
