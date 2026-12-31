import test from 'node:test';
import assert from 'node:assert/strict';
import { persistAgentSkillRun } from '../cloudflare/agentSkillRuns.js';

test('skill-run telemetry is fail-closed when the explicit feature flag is disabled', async () => {
  let calls = 0;
  const result = await persistAgentSkillRun({ DB:{ prepare(){ calls += 1; throw new Error('must not run'); } } }, { skill:'stock', action:'getAllStock' });
  assert.deepEqual(result, { ok:false, code:'SKILL_RUN_TELEMETRY_DISABLED' });
  assert.equal(calls, 0);
});

test('skill-run telemetry stores one privacy-safe row and verifies only validated reads', async () => {
  let statement = '';
  let bindings = [];
  let writes = 0;
  const DB = {
    prepare(sql) {
      statement = sql;
      return { bind(...values) {
        bindings = values;
        return { run:async () => { writes += 1; return { meta:{ changes:1 } }; } };
      } };
    },
  };
  const result = await persistAgentSkillRun({ DB, AGENT_SKILL_RUNS_TELEMETRY_ENABLED:'true' }, {
    skill:'stock', action:'getAllStock', warehouseId:'BACK', correlationId:'ray-123',
    ok:true, code:'OK', latencyMs:123, verified:true,
    message:'do not persist this raw prompt', params:{ token:'do-not-persist' },
  });
  assert.equal(result.ok, true);
  assert.equal(result.verified, 1);
  assert.equal(writes, 1);
  assert.match(statement, /INSERT INTO agent_skill_runs/);
  assert.deepEqual(bindings.slice(1, 4), ['stock','stock','getAllStock']);
  assert.equal(bindings[4], JSON.stringify({ warehouseId:'BACK' }));
  assert.equal(bindings[5], 'live_read_validated');
  assert.equal(bindings[6], 'ok');
  assert.equal(bindings[8], 123);
  assert.equal(bindings[9], 'ray-123');
  assert.equal(bindings[10], 1);
  assert.equal(statement.includes('message'), false);
  assert.equal(JSON.stringify(bindings).includes('do not persist this raw prompt'), false);
  assert.equal(JSON.stringify(bindings).includes('do-not-persist'), false);
});

test('rejected skill runs persist safe error codes and remain unverified', async () => {
  let bindings = [];
  const DB = { prepare(){ return { bind(...values){ bindings = values; return { run:async()=>({ meta:{ changes:1 } }) }; } }; } };
  const originalLog = console.log;
  console.log = () => {};
  try {
    const result = await persistAgentSkillRun({ DB, AGENT_SKILL_RUNS_TELEMETRY_ENABLED:'true' }, {
      skill:'codegs', action:'getAgentKnowledge', warehouseId:'FRONT', correlationId:'ray-fail',
      ok:false, code:'SOURCE_TIMESTAMP_INVALID', latencyMs:9, verified:false,
    });
    assert.equal(result.ok, true);
    assert.equal(result.verified, 0);
    assert.equal(bindings[6], 'error');
    assert.equal(bindings[7], 'SOURCE_TIMESTAMP_INVALID');
    assert.equal(bindings[10], 0);
  } finally { console.log = originalLog; }
});

test('skill-run telemetry rejects non-machine error text before D1 persistence', async () => {
  let bindings = [];
  const DB = { prepare(){ return { bind(...values){ bindings = values; return { run:async()=>({ meta:{ changes:1 } }) }; } }; } };
  const originalLog = console.log;
  console.log = () => {};
  try {
    await persistAgentSkillRun({ DB, AGENT_SKILL_RUNS_TELEMETRY_ENABLED:'true' }, {
      skill:'general', action:'getAllStock', ok:false, code:'secret prompt text', verified:false,
    });
    assert.equal(bindings[7], 'UNKNOWN_ERROR');
    assert.equal(JSON.stringify(bindings).includes('secret prompt text'), false);
  } finally { console.log = originalLog; }
});
