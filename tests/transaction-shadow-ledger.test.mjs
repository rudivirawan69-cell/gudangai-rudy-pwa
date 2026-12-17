import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getShadowEvent, writeShadowEvent } from '../cloudflare/transactionShadowLedger.js';

class MemoryD1 {
  constructor() { this.rows = new Map(); }
  prepare(sql) {
    return {
      bind: (...values) => ({
        first: async () => {
          if (sql.includes('SELECT') && sql.includes('transaction_shadow_events')) {
            const row = this.rows.get(`${values[0]}|${values[1]}`);
            return row ? { ...row } : null;
          }
          return null;
        },
        run: async () => {
          if (sql.includes('INSERT INTO transaction_shadow_events')) {
            const [id, userId, requestId, payloadHash, transactionId, transactionDate, operation, entity, sku, qty,
              availableQty, shortageQty, decision, reasonCode, sourceReadAt, createdAt] = values;
            const key = `${userId}|${requestId}`;
            if (this.rows.has(key)) return { meta: { changes: 0 } };
            this.rows.set(key, { id, user_id:userId, request_id:requestId, payload_hash:payloadHash,
              transaction_id:transactionId, transaction_date:transactionDate, operation, entity, sku, qty, available_qty:availableQty,
              shortage_qty:shortageQty, decision, reason_code:reasonCode, source_read_at:sourceReadAt,
              created_at:createdAt });
            return { meta: { changes: 1 } };
          }
          throw new Error('Unexpected SQL in test adapter');
        },
      }),
    };
  }
}

const event = (overrides = {}) => ({
  userId: 'user-shadow-1',
  requestId: 'shadow-request-0001',
  payloadHash: 'a'.repeat(64),
  transactionId: 'TX-SHADOW-0001',
  transactionDate: '2026-12-18',
  operation: 'BARANG_KELUAR',
  entity: 'CV',
  sku: 'CV-0001',
  qty: 10,
  availableQty: 4,
  shortageQty: 6,
  decision: 'SHORTAGE',
  reasonCode: 'STOCK_SHORTAGE',
  sourceReadAt: '2026-12-18T00:00:00.000Z',
  ...overrides,
});

test('writes one immutable shadow event and reads it back', async () => {
  const db = new MemoryD1();
  const saved = await writeShadowEvent(db, event());
  assert.equal(saved.ok, true);
  assert.equal(saved.created, true);
  const loaded = await getShadowEvent(db, 'user-shadow-1', 'shadow-request-0001');
  assert.equal(loaded.ok, true);
  assert.equal(loaded.event.payload_hash, 'a'.repeat(64));
  assert.equal(loaded.event.transaction_date, '2026-12-18');
  assert.equal(loaded.event.decision, 'SHORTAGE');
});

test('same user and request ID with same payload hash is idempotent', async () => {
  const db = new MemoryD1();
  await writeShadowEvent(db, event());
  const replay = await writeShadowEvent(db, event());
  assert.equal(replay.ok, true);
  assert.equal(replay.created, false);
  assert.equal(db.rows.size, 1);
});

test('same user and request ID with a different payload hash is a conflict', async () => {
  const db = new MemoryD1();
  await writeShadowEvent(db, event());
  const conflict = await writeShadowEvent(db, event({ payloadHash: 'b'.repeat(64) }));
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, 'SHADOW_IDENTITY_CONFLICT');
  assert.equal(db.rows.size, 1);
});

test('rejects a missing database or malformed audit event', async () => {
  assert.equal((await writeShadowEvent(null, event())).code, 'D1_BINDING_MISSING');
  assert.equal((await writeShadowEvent(new MemoryD1(), event({ qty: 0 }))).code, 'INVALID_SHADOW_EVENT');
});

test('D1 migration protects the audit ledger from update and delete', () => {
  const sql = readFileSync(new URL('../migrations/0002_transaction_shadow_events.sql', import.meta.url), 'utf8');
  assert.match(sql, /UNIQUE\s*\(user_id,\s*request_id\)/i);
  assert.match(sql, /BEFORE UPDATE ON transaction_shadow_events/i);
  assert.match(sql, /BEFORE DELETE ON transaction_shadow_events/i);
});
