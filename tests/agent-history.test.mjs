import test from 'node:test';
import assert from 'node:assert/strict';
import { safeAppendExchange } from '../cloudflare/agentHistory.js';

function createD1Mock({ success = true, failure = null } = {}) {
  const calls = [];
  return {
    calls,
    prepare(query) {
      return {
        bind(...values) {
          return {
            async run() {
              if (failure) throw failure;
              calls.push({ query, values });
              return { success };
            },
          };
        },
      };
    },
  };
}

test('safeAppendExchange writes only a verified user-owned exchange with bound parameters', async () => {
  const DB = createD1Mock();
  const result = await safeAppendExchange({ DB }, {
    userId: 'verified-user-1',
    userMessage: '  Cek stok  ',
    assistantMessage: '  Ada 4 item kritis.  ',
    provider: 'cloudflare-workers-ai',
    model: '@cf/meta/llama-3.1-8b-instruct-fast',
  });

  assert.equal(result.ok, true);
  assert.match(result.id, /^[0-9a-f-]{36}$/i);
  assert.equal(DB.calls.length, 1);
  assert.match(DB.calls[0].query, /INSERT INTO agent_messages/);
  assert.deepEqual(DB.calls[0].values.slice(1, 6), [
    'verified-user-1', 'Cek stok', 'Ada 4 item kritis.',
    'cloudflare-workers-ai', '@cf/meta/llama-3.1-8b-instruct-fast',
  ]);
  assert.equal(Number.isNaN(Date.parse(DB.calls[0].values[6])), false);
});

test('safeAppendExchange fails closed for missing binding or invalid exchanges', async () => {
  assert.deepEqual(await safeAppendExchange({}, {
    userId: 'u1', userMessage: 'tanya', assistantMessage: 'jawab',
  }), { ok: false, code: 'D1_NOT_CONFIGURED' });

  const DB = createD1Mock();
  assert.deepEqual(await safeAppendExchange({ DB }, {
    userId: '', userMessage: 'tanya', assistantMessage: 'jawab',
  }), { ok: false, code: 'INVALID_AGENT_EXCHANGE' });
  assert.equal(DB.calls.length, 0);
});

test('safeAppendExchange contains D1 failures without exposing exchange text', async () => {
  const DB = createD1Mock({ failure: new Error('database unavailable') });
  const originalError = console.error;
  const logs = [];
  console.error = (value) => logs.push(String(value));
  try {
    const result = await safeAppendExchange({ DB }, {
      userId: 'verified-user-1', userMessage: 'private prompt', assistantMessage: 'private answer',
    });
    assert.deepEqual(result, { ok: false, code: 'D1_WRITE_FAILED' });
    assert.equal(logs.length, 1);
    assert.doesNotMatch(logs[0], /private prompt|private answer|database unavailable/);
  } finally {
    console.error = originalError;
  }
});
