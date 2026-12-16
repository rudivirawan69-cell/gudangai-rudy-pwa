const MAX_USER_MESSAGE_LENGTH = 20_000;
const MAX_ASSISTANT_MESSAGE_LENGTH = 80_000;
const MAX_METADATA_LENGTH = 120;

function boundedText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

export async function safeAppendExchange(env, exchange) {
  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return { ok: false, code: 'D1_NOT_CONFIGURED' };
  }

  const userId = boundedText(exchange?.userId, MAX_METADATA_LENGTH);
  const userMessage = boundedText(exchange?.userMessage, MAX_USER_MESSAGE_LENGTH);
  const assistantMessage = boundedText(exchange?.assistantMessage, MAX_ASSISTANT_MESSAGE_LENGTH);
  const provider = boundedText(exchange?.provider, MAX_METADATA_LENGTH) || 'unknown';
  const model = boundedText(exchange?.model, MAX_METADATA_LENGTH) || 'unknown';

  if (!userId || !userMessage || !assistantMessage) {
    return { ok: false, code: 'INVALID_AGENT_EXCHANGE' };
  }

  try {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const result = await db.prepare(
      'INSERT INTO agent_messages (id, user_id, user_message, assistant_message, provider, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).bind(id, userId, userMessage, assistantMessage, provider, model, createdAt).run();

    if (result?.success === false) throw new Error('D1 insert failed');
    return { ok: true, id };
  } catch {
    console.error(JSON.stringify({ event: 'agent.history.persist', outcome: 'failed', code: 'D1_WRITE_FAILED' }));
    return { ok: false, code: 'D1_WRITE_FAILED' };
  }
}
