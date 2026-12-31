import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../worker.js';

const ORIGIN = 'https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev';
const SUPABASE_URL = 'https://project.supabase.co';
const request = () => new Request(`${ORIGIN}/api/agent`, {
  method:'POST',
  headers:{ Origin:ORIGIN, Authorization:'Bearer test-access-token', 'Content-Type':'application/json', 'x-request-id':'rubee-reliability-test-01' },
  body:JSON.stringify({ message:'Halo', conversationId:'rubee-conversation-test' }),
});

test('provider terminal failure returns a safe reply and preserves request correlation', async () => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const logs = [];
  globalThis.fetch = async (url) => {
    assert.equal(String(url), `${SUPABASE_URL}/auth/v1/user`);
    return new Response(JSON.stringify({ id:'rubee-test-user' }), { status:200 });
  };
  console.log = (line) => logs.push(String(line));
  try {
    const response = await worker.fetch(request(), {
      SUPABASE_URL, SUPABASE_ANON_KEY:'test-anon-key', ALLOWED_ORIGINS:ORIGIN,
      AI:{ run:async () => { throw new Error('private upstream detail'); } },
    });
    const payload = await response.json();
    assert.equal(response.status, 503);
    assert.equal(payload.success, false);
    assert.equal(payload.correlationId, 'rubee-reliability-test-01');
    assert.equal(typeof payload.reply, 'string');
    assert.ok(payload.reply.length > 0);
    assert.equal(JSON.stringify(payload).includes('private upstream detail'), false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const events = logs.map((line) => { try { return JSON.parse(line); } catch { return {}; } });
    assert.ok(events.some((event) => event.event === 'rubee.provider' && event.correlationId === payload.correlationId));
    assert.ok(events.some((event) => event.event === 'agent.history.persist' && event.code === 'D1_BINDING_MISSING'));
  } finally { globalThis.fetch = originalFetch; console.log = originalLog; }
});

test('frontend bounds the request wait and reports timeout without automatic resubmission', () => {
  const source = readFileSync(new URL('../src/pages/AIAssistantPage.jsx', import.meta.url), 'utf8');
  assert.match(source, /AGENT_REQUEST_TIMEOUT_MS/);
  assert.match(source, /timedOut/);
  assert.match(source, /Waktu tunggu Rubee habis/);
  assert.match(source, /controller\.abort\(\)/);
  assert.doesNotMatch(source, /setTimeout\([^)]*sendMessage/);
});