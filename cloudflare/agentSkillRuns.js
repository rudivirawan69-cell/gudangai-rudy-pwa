const MAX_TEXT = 160;
function safeText(value, max = MAX_TEXT) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export async function persistAgentSkillRun(env, entry = {}) {
  if (String(env?.AGENT_SKILL_RUNS_TELEMETRY_ENABLED || '').toLowerCase() !== 'true') {
    return { ok:false, code:'SKILL_RUN_TELEMETRY_DISABLED' };
  }
  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    console.error(JSON.stringify({ event:'rubee.skill.persist', outcome:'error', code:'D1_BINDING_MISSING' }));
    return { ok:false, code:'D1_BINDING_MISSING' };
  }
  const id = globalThis.crypto?.randomUUID?.();
  if (!id) {
    console.error(JSON.stringify({ event:'rubee.skill.persist', outcome:'error', code:'UUID_UNAVAILABLE' }));
    return { ok:false, code:'UUID_UNAVAILABLE' };
  }
  const skill = safeText(entry.skill, 64) || 'general';
  const action = safeText(entry.action, 96) || 'unknown';
  const correlationId = safeText(entry.correlationId, 128) || null;
  const warehouseId = entry.warehouseId === 'BACK' ? 'BACK' : 'FRONT';
  const ok = entry.ok === true;
  const rawCode = safeText(entry.code, 96);
  const code = /^[A-Z0-9_.:-]{1,96}$/.test(rawCode) ? rawCode : (ok ? 'OK' : 'UNKNOWN_ERROR');
  const verified = ok && entry.verified === true ? 1 : 0;
  const input = JSON.stringify({ warehouseId });
  const outputSummary = ok ? 'live_read_validated' : 'live_read_rejected';
  const status = ok ? 'ok' : 'error';
  const durationMs = Number.isFinite(entry.latencyMs) ? Math.max(0, Math.round(entry.latencyMs)) : null;
  try {
    const result = await db.prepare(`
      INSERT INTO agent_skill_runs (
        id, skill_id, skill_name, action_name, input, output_summary, status,
        error, duration_ms, correlation_id, verified
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(id, skill, skill, action, input, outputSummary, status, ok ? null : code, durationMs, correlationId, verified).run();
    const changes = Number(result?.meta?.changes ?? result?.changes ?? 0);
    if (changes !== 1) throw Object.assign(new Error('D1_WRITE_INCOMPLETE'), { code:'D1_WRITE_INCOMPLETE' });
    console.log(JSON.stringify({ event:'rubee.skill.persist', outcome:'ok', id, skill, action, correlationId, verified, durationMs }));
    return { ok:true, id, correlationId, verified };
  } catch (error) {
    const failureCode = typeof error?.code === 'string' && /^[A-Z0-9_]{1,96}$/.test(error.code)
      ? error.code : 'D1_SKILL_RUN_WRITE_FAILED';
    console.error(JSON.stringify({ event:'rubee.skill.persist', outcome:'error', code:failureCode, skill, action, correlationId }));
    return { ok:false, code:failureCode };
  }
}