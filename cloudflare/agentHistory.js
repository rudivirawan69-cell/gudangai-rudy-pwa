export const AGENT_HISTORY_VERSION = 2;
const MAX_TEXT = 8_000;
const MAX_META = 4_000;
const MAX_USER_ID = 200;
const MAX_CONVERSATION_ID = 200;

function sqliteNow(date = new Date()) { return date.toISOString().replace('T', ' ').slice(0, 19); }
function boundedText(value, max) {
  if (value === null || value === undefined) return null;
  const text = typeof value === 'string' ? value.trim() : JSON.stringify(value);
  return text ? text.slice(0, max) : null;
}
function toInt(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : null;
}
function resolveDb(dbOrEnv) {
  if (dbOrEnv && typeof dbOrEnv.prepare === 'function') return dbOrEnv;
  return dbOrEnv?.DB && typeof dbOrEnv.DB.prepare === 'function' ? dbOrEnv.DB : null;
}
function logHistory(event, payload) {
  const line = JSON.stringify({ event, ...payload });
  if (payload.outcome === 'error') console.error(line);
  else console.log(line);
}
function changesOf(result) { return Number(result?.meta?.changes ?? result?.changes ?? 0); }

export async function safeAppendExchange(dbOrEnv, exchange) {
  const startedMs = Date.now();
  const db = resolveDb(dbOrEnv);
  const conversationId = boundedText(exchange?.conversationId, MAX_CONVERSATION_ID);
  const userId = boundedText(exchange?.userId, MAX_USER_ID);
  if (!db) {
    logHistory('agent.history.persist', { outcome:'skipped', code:'D1_BINDING_MISSING', conversationId:conversationId || undefined });
    return { ok:false, code:'D1_BINDING_MISSING' };
  }
  const userMessage = boundedText(exchange?.userMessage, MAX_TEXT);
  const assistantMessage = boundedText(exchange?.assistantMessage, MAX_TEXT);
  if (!conversationId || !userId || !userMessage || !assistantMessage) {
    logHistory('agent.history.persist', { outcome:'skipped', code:'INVALID_AGENT_EXCHANGE', conversationId:conversationId || undefined });
    return { ok:false, code:'INVALID_AGENT_EXCHANGE', conversationId:conversationId || undefined };
  }

  try {
    const existing = await db.prepare(
      'SELECT id, user_id FROM agent_conversations WHERE id = ? LIMIT 1'
    ).bind(conversationId).first();
    if (existing && existing.user_id !== userId) {
      logHistory('agent.history.persist', { outcome:'denied', code:'CONVERSATION_FORBIDDEN', conversationId });
      return { ok:false, code:'CONVERSATION_FORBIDDEN', conversationId };
    }

    const now = sqliteNow();
    const channel = boundedText(exchange?.channel, 40) || 'pwa';
    const title = boundedText(exchange?.title, 200) || userMessage.slice(0, 120);
    const model = boundedText(exchange?.model, 120);
    const actionName = boundedText(exchange?.actionName, 120);
    const tokensIn = toInt(exchange?.tokensIn);
    const tokensOut = toInt(exchange?.tokensOut);
    const latencyMs = toInt(exchange?.latencyMs);
    const provider = boundedText(exchange?.provider, 60) || 'unknown';
    const extraMeta = exchange?.meta && typeof exchange.meta === 'object' ? exchange.meta : {};
    const userMeta = boundedText(JSON.stringify({ provider, direction:'inbound', version:AGENT_HISTORY_VERSION }), MAX_META);
    const assistantMeta = boundedText(JSON.stringify({ ...extraMeta, provider, direction:'outbound', version:AGENT_HISTORY_VERSION }), MAX_META);
    const userMsgId = crypto.randomUUID();
    const assistantMsgId = crypto.randomUUID();

    const conversationStmt = db.prepare(`
      INSERT INTO agent_conversations (
        id, user_id, channel, title, turn_count, started_at, last_message_at, archived
      ) VALUES (?, ?, ?, ?, 1, ?, ?, 0)
      ON CONFLICT(id) DO UPDATE SET
        last_message_at = excluded.last_message_at,
        turn_count = agent_conversations.turn_count + 1,
        title = COALESCE(agent_conversations.title, excluded.title)
      WHERE agent_conversations.user_id = excluded.user_id
    `).bind(conversationId, userId, channel, title, now, now);

    const userStmt = db.prepare(`
      INSERT INTO agent_messages (
        id, conversation_id, role, content, model, tokens_in, tokens_out,
        latency_ms, action_name, meta, created_at
      )
      SELECT ?, ?, 'user', ?, NULL, NULL, NULL, NULL, NULL, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM agent_conversations WHERE id = ? AND user_id = ?
      )
    `).bind(userMsgId, conversationId, userMessage, userMeta, now, conversationId, userId);

    const assistantStmt = db.prepare(`
      INSERT INTO agent_messages (
        id, conversation_id, role, content, model, tokens_in, tokens_out,
        latency_ms, action_name, meta, created_at
      )
      SELECT ?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM agent_conversations WHERE id = ? AND user_id = ?
      )
    `).bind(assistantMsgId, conversationId, assistantMessage, model, tokensIn, tokensOut,
      latencyMs, actionName, assistantMeta, now, conversationId, userId);

    if (typeof db.batch !== 'function') {
      logHistory('agent.history.persist', { outcome:'error', code:'D1_BATCH_UNAVAILABLE', conversationId });
      return { ok:false, code:'D1_BATCH_UNAVAILABLE', conversationId };
    }
    const results = await db.batch([conversationStmt, userStmt, assistantStmt]);
    if (!Array.isArray(results) || results.length !== 3 ||
        changesOf(results[0]) !== 1 || changesOf(results[1]) !== 1 || changesOf(results[2]) !== 1) {
      const current = await db.prepare(
        'SELECT id, user_id FROM agent_conversations WHERE id = ? LIMIT 1'
      ).bind(conversationId).first();
      const code = current && current.user_id !== userId ? 'CONVERSATION_FORBIDDEN' : 'D1_WRITE_INCOMPLETE';
      logHistory('agent.history.persist', {
        outcome:code === 'CONVERSATION_FORBIDDEN' ? 'denied' : 'error',
        code, conversationId, durationMs:Date.now() - startedMs,
      });
      return { ok:false, code, conversationId };
    }
    logHistory('agent.history.persist', {
      outcome:'ok', conversationId, userMsgId, assistantMsgId, durationMs:Date.now() - startedMs,
    });
    return { ok:true, id:assistantMsgId, conversationId, userMsgId, assistantMsgId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logHistory('agent.history.persist', {
      outcome:'error', code:'D1_WRITE_FAILED', conversationId,
      errorName:error instanceof Error ? error.name : 'UnknownError', durationMs:Date.now() - startedMs,
    });
    return { ok:false, code:'D1_WRITE_FAILED', conversationId };
  }
}

export async function getConversationHistory(dbOrEnv, {
  userId: rawUserId, conversationId: rawConversationId, limit: rawLimit = 100,
} = {}) {
  const db = resolveDb(dbOrEnv);
  const userId = boundedText(rawUserId, MAX_USER_ID);
  const conversationId = boundedText(rawConversationId, MAX_CONVERSATION_ID);
  if (!db) return { ok:false, code:'D1_BINDING_MISSING', messages:[] };
  if (!userId || !conversationId) return { ok:false, code:'INVALID_HISTORY_REQUEST', messages:[] };
  try {
    const conversation = await db.prepare(
      'SELECT id, user_id FROM agent_conversations WHERE id = ? LIMIT 1'
    ).bind(conversationId).first();
    if (!conversation) return { ok:false, code:'CONVERSATION_NOT_FOUND', messages:[] };
    if (conversation.user_id !== userId) {
      logHistory('agent.history.read', { outcome:'denied', code:'CONVERSATION_FORBIDDEN', conversationId });
      return { ok:false, code:'CONVERSATION_FORBIDDEN', messages:[] };
    }
    const limit = Math.max(1, Math.min(100, Math.trunc(Number(rawLimit) || 100)));
    const result = await db.prepare(`
      SELECT m.id, m.conversation_id, m.role, m.content, m.model, m.tokens_in,
        m.tokens_out, m.latency_ms, m.action_name, m.meta, m.created_at
      FROM agent_messages m
      INNER JOIN agent_conversations c ON c.id = m.conversation_id
      WHERE c.id = ? AND c.user_id = ?
      ORDER BY m.created_at ASC
      LIMIT ?
    `).bind(conversationId, userId, limit).all();
    const messages = Array.isArray(result?.results) ? result.results : [];
    logHistory('agent.history.read', { outcome:'ok', conversationId, count:messages.length });
    return { ok:true, conversationId, messages };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logHistory('agent.history.read', { outcome:'error', code:'D1_READ_FAILED', conversationId, error:message.slice(0, 300) });
    return { ok:false, code:'D1_READ_FAILED', messages:[] };
  }
}
