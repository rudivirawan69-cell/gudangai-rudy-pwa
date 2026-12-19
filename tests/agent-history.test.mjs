import test from 'node:test';
import assert from 'node:assert/strict';
import { getConversationHistory, safeAppendExchange } from '../cloudflare/agentHistory.js';

function createD1Mock() {
  const conversations = new Map();
  const messages = [];
  const batches = [];
  const reads = [];
  return {
    conversations, messages, batches, reads,
    prepare(query) {
      return {
        bind(...values) {
          return {
            query, values,
            async first() {
              reads.push({ query, values });
              if (/SELECT id, user_id FROM agent_conversations/.test(query)) {
                const [id] = values;
                const userId = conversations.get(id);
                return userId ? { id, user_id:userId } : null;
              }
              return null;
            },
            async all() {
              reads.push({ query, values });
              const [id, userId] = values;
              if (!/INNER JOIN agent_conversations/.test(query)) return { results:[] };
              if (conversations.get(id) !== userId) return { results:[] };
              return { results:messages.filter((message) => message.conversation_id === id) };
            },
            async run() { return { success:true, meta:{ changes:1 } }; },
          };
        },
      };
    },
    async batch(statements) {
      batches.push(statements);
      const [conversationStmt, userStmt, assistantStmt] = statements;
      const [conversationId, userId] = conversationStmt.values;
      const existingOwner = conversations.get(conversationId);
      if (existingOwner && existingOwner !== userId) {
        return [{ meta:{ changes:0 } }, { meta:{ changes:0 } }, { meta:{ changes:0 } }];
      }
      conversations.set(conversationId, userId);
      for (const stmt of [userStmt, assistantStmt]) {
        const values = stmt.values;
        if (conversations.get(values[1]) !== values[values.length - 1]) continue;
        messages.push({
          id:values[0], conversation_id:values[1],
          role:stmt.query.includes("'user'") ? 'user' : 'assistant',
          content:values[2], created_at:values[4] || values[9],
        });
      }
      return [{ meta:{ changes:1 } }, { meta:{ changes:1 } }, { meta:{ changes:1 } }];
    },
  };
}

function exchange(overrides = {}) {
  return {
    conversationId:'conversation-A',
    userId:'user-A',
    userMessage:'Cek stok',
    assistantMessage:'Data berhasil dibaca.',
    provider:'workers-ai',
    model:'test-model',
    actionName:'getAllStock',
    tokensIn:12,
    tokensOut:20,
    latencyMs:150,
    ...overrides,
  };
}

test('safeAppendExchange stores one user and one assistant message in an owned conversation', async () => {
  const DB = createD1Mock();
  const result = await safeAppendExchange({ DB }, exchange());
  assert.equal(result.ok, true);
  assert.equal(result.conversationId, 'conversation-A');
  assert.equal(DB.conversations.get('conversation-A'), 'user-A');
  assert.equal(DB.batches.length, 1);
  assert.equal(DB.batches[0].length, 3);
  assert.match(DB.batches[0][1].query, /INSERT INTO agent_messages[\s\S]*SELECT[\s\S]*WHERE EXISTS/);
  assert.match(DB.batches[0][2].query, /INSERT INTO agent_messages[\s\S]*SELECT[\s\S]*WHERE EXISTS/);
  assert.equal(DB.messages.length, 2);
});

test('user B cannot append messages to user A conversation', async () => {
  const DB = createD1Mock();
  assert.equal((await safeAppendExchange({ DB }, exchange())).ok, true);
  const before = DB.messages.length;
  const denied = await safeAppendExchange({ DB }, exchange({
    userId:'user-B',
    userMessage:'Try to inject into A history',
  }));
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'CONVERSATION_FORBIDDEN');
  assert.equal(DB.messages.length, before);
  assert.equal(DB.conversations.get('conversation-A'), 'user-A');
  assert.equal(DB.batches.length, 1);
});

test('user B cannot read user A conversation; owner can read it', async () => {
  const DB = createD1Mock();
  await safeAppendExchange({ DB }, exchange());

  const denied = await getConversationHistory({ DB }, {
    userId:'user-B', conversationId:'conversation-A',
  });
  assert.deepEqual(denied, {
    ok:false, code:'CONVERSATION_FORBIDDEN', messages:[],
  });
  assert.equal(DB.reads.filter((entry) => /INNER JOIN agent_conversations/.test(entry.query)).length, 0);

  const allowed = await getConversationHistory({ DB }, {
    userId:'user-A', conversationId:'conversation-A',
  });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.messages.length, 2);
  assert.match(DB.reads.at(-1).query, /c\.id = \? AND c\.user_id = \?/);
});

test('safeAppendExchange fails closed for missing binding, conversation ID, or invalid messages', async () => {
  assert.equal((await safeAppendExchange({}, exchange())).code, 'D1_BINDING_MISSING');
  const DB = createD1Mock();
  assert.equal((await safeAppendExchange({ DB }, exchange({ conversationId:null }))).code, 'INVALID_AGENT_EXCHANGE');
  assert.equal((await safeAppendExchange({ DB }, exchange({ userMessage:'' }))).code, 'INVALID_AGENT_EXCHANGE');
  assert.equal(DB.batches.length, 0);
});

test('D1 failures are logged structurally without leaking conversation text', async () => {
  const DB = createD1Mock();
  DB.batch = async () => { throw new Error('database unavailable'); };
  const originalError = console.error;
  const logs = [];
  console.error = (value) => logs.push(String(value));
  try {
    const result = await safeAppendExchange({ DB }, exchange({
      userMessage:'private user prompt',
      assistantMessage:'private assistant response',
    }));
    assert.equal(result.code, 'D1_WRITE_FAILED');
    assert.equal(logs.length, 1);
    assert.match(logs[0], /agent\.history\.persist/);
    assert.doesNotMatch(logs[0], /private user prompt|private assistant response|database unavailable/);
  } finally {
    console.error = originalError;
  }
});


test('getConversationHistory returns a structured failure when D1 read fails', async () => {
  const DB = {
    prepare(query) {
      return {
        bind() {
          return {
            async first() {
              if (/SELECT id, user_id FROM agent_conversations/.test(query)) {
                return { id:'conversation-A', user_id:'user-A' };
              }
              return null;
            },
            async all() { throw new Error('database unavailable'); },
          };
        },
      };
    },
  };
  const originalError = console.error;
  const logs = [];
  console.error = (value) => logs.push(String(value));
  try {
    const result = await getConversationHistory({ DB }, {
      userId:'user-A', conversationId:'conversation-A',
    });
    assert.deepEqual(result, { ok:false, code:'D1_READ_FAILED', messages:[] });
    assert.equal(logs.length, 1);
    assert.match(logs[0], /agent\\.history\\.read/);
    assert.doesNotMatch(logs[0], /database unavailable/);
  } finally {
    console.error = originalError;
  }
});
