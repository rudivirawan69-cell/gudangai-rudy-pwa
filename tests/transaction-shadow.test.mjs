import test from 'node:test';
import assert from 'node:assert/strict';
import { validateShadowRequest, evaluateShadowOutgoing } from '../cloudflare/transactionShadow.js';

const validRequest = () => ({
  requestId: 'shadow-request-0001',
  transactionId: 'TX-SHADOW-0001',
  operation: 'BARANG_KELUAR',
  entity: 'CV',
  sku: 'CV-0001',
  qty: 10,
  transactionDate: '2026-12-18',
});

test('accepts a valid outgoing transaction shadow request and normalizes identity', () => {
  const result = validateShadowRequest(validRequest());
  assert.equal(result.ok, true);
  assert.equal(result.request.requestId, 'shadow-request-0001');
  assert.equal(result.request.entity, 'CV');
  assert.equal(result.request.sku, 'CV-0001');
  assert.equal(result.request.qty, 10);
});

test('rejects an unsupported operation before any source lookup', () => {
  const result = validateShadowRequest({ ...validRequest(), operation: 'SUBMIT_PO' });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'SHADOW_OPERATION_NOT_SUPPORTED');
});

test('rejects malformed transaction identity, entity, quantity, and date', () => {
  for (const patch of [
    { requestId: '' },
    { transactionId: '' },
    { entity: 'WK' },
    { qty: 0 },
    { qty: -1 },
    { qty: 'not-a-number' },
    { transactionDate: '2026-02-30' },
  ]) {
    const result = validateShadowRequest({ ...validRequest(), ...patch });
    assert.equal(result.ok, false, JSON.stringify(patch));
  }
});

test('classifies outgoing quantity equal to live stock as sufficient', () => {
  const request = validateShadowRequest(validRequest()).request;
  const result = evaluateShadowOutgoing({
    request,
    stock: { success: true, kode: 'CV-0001', entitas: 'CV', stockAkhir: 10 },
  });
  assert.equal(result.decision, 'SUFFICIENT');
  assert.equal(result.availableQty, 10);
  assert.equal(result.shortageQty, 0);
  assert.equal(result.reasonCode, 'STOCK_SUFFICIENT');
});

test('classifies outgoing quantity above live stock as shortage without changing stock', () => {
  const request = validateShadowRequest(validRequest()).request;
  const result = evaluateShadowOutgoing({
    request,
    stock: { success: true, kode: 'CV-0001', entitas: 'CV', stockAkhir: 4 },
  });
  assert.equal(result.decision, 'SHORTAGE');
  assert.equal(result.availableQty, 4);
  assert.equal(result.shortageQty, 6);
  assert.equal(result.projectedStock, undefined);
});

test('marks missing, failed, mismatched, or invalid stock snapshots unverifiable', () => {
  const request = validateShadowRequest(validRequest()).request;
  for (const stock of [
    null,
    { success: false, error: 'timeout' },
    { success: true, kode: 'PT-0001', entitas: 'CV', stockAkhir: 10 },
    { success: true, kode: 'CV-0001', entitas: 'PT', stockAkhir: 10 },
    { success: true, kode: 'CV-0001', entitas: 'CV', stockAkhir: 'unknown' },
    { success: true, kode: 'CV-0001', entitas: 'CV', stockAkhir: '' },
    { success: true, kode: 'CV-0001', entitas: 'CV', stockAkhir: null },
    { success: true, kode: 'CV-0001', entitas: 'CV' },
    { success: true, kode: 'CV-0001', entitas: 'CV', stockAkhir: -2 },
  ]) {
    const result = evaluateShadowOutgoing({ request, stock });
    assert.equal(result.decision, 'UNVERIFIABLE');
  }
});
