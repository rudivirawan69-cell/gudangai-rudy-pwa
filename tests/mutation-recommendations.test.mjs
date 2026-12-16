import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMutationRecommendations } from '../shared/mutationRecommendations.js';

const sourceReadAt = '2026-12-16T11:33:00.000Z';
const stock = [
  { kode: 'CV-0001', entitas: 'CV', nama: 'Ayam Fillet Dada', satuan: 'Pack', stockAkhir: 8, stockAman: 20 },
  { kode: 'PT-0001', entitas: 'PT', nama: 'ayam fillet dada', satuan: 'Pack', stockAkhir: 200, stockAman: 20 },
];

test('recommends only the target deficit capped by source surplus for an exact CV/PT item match', () => {
  const result = buildMutationRecommendations(stock, { warehouseId: 'BACK', sourceReadAt });
  assert.equal(result.ok, true);
  assert.equal(result.recommendations.length, 1);
  const [item] = result.recommendations;
  assert.equal(item.warehouseId, 'BACK');
  assert.equal(item.fromEntity, 'PT');
  assert.equal(item.toEntity, 'CV');
  assert.equal(item.fromKode, 'PT-0001');
  assert.equal(item.toKode, 'CV-0001');
  assert.equal(item.suggestedQty, 12);
  assert.equal(item.stockSnapshot.from.stock, 200);
  assert.equal(item.stockSnapshot.to.stock, 8);
});

test('does not match similar but non-identical names, units, or sizes', () => {
  const variants = [
    { ...stock[1], nama: 'Ayam Fillet Paha' },
    { ...stock[1], satuan: 'Kg' },
    { ...stock[1], size: 'Besar' },
  ];
  for (const pt of variants) {
    const result = buildMutationRecommendations([stock[0], pt], { warehouseId: 'FRONT', sourceReadAt });
    assert.equal(result.recommendations.length, 0);
  }
});

test('fails closed for missing timestamp, invalid values, and ambiguous duplicate names', () => {
  assert.equal(buildMutationRecommendations(stock, { warehouseId: 'FRONT' }).code, 'SOURCE_TIMESTAMP_INVALID');
  assert.equal(buildMutationRecommendations(stock, { warehouseId: 'COMBINED', sourceReadAt }).code, 'WAREHOUSE_INVALID');
  const duplicate = [...stock, { ...stock[0], kode: 'CV-0002' }];
  assert.equal(buildMutationRecommendations(duplicate, { warehouseId: 'FRONT', sourceReadAt }).recommendations.length, 0);
  const missingMinimum = stock.map((item) => ({ ...item, stockAman: 0 }));
  assert.equal(buildMutationRecommendations(missingMinimum, { warehouseId: 'FRONT', sourceReadAt }).recommendations.length, 0);
});

test('does not recommend when both entities are below minimum or neither is short', () => {
  const bothShort = stock.map((item) => ({ ...item, stockAkhir: 5 }));
  const bothSafe = stock.map((item) => ({ ...item, stockAkhir: 30 }));
  assert.equal(buildMutationRecommendations(bothShort, { warehouseId: 'FRONT', sourceReadAt }).recommendations.length, 0);
  assert.equal(buildMutationRecommendations(bothSafe, { warehouseId: 'FRONT', sourceReadAt }).recommendations.length, 0);
});

test('supports locale-formatted stock numbers and non-integer units', () => {
  const kg = [
    { kode: 'CV-0001', entitas: 'CV', nama: 'Daging', satuan: 'Kg', stockAkhir: '8,5', stockAman: '20,0' },
    { kode: 'PT-0001', entitas: 'PT', nama: 'Daging', satuan: 'Kg', stockAkhir: '200,5', stockAman: '20,0' },
  ];
  const result = buildMutationRecommendations(kg, { warehouseId: 'FRONT', sourceReadAt });
  assert.equal(result.recommendations[0].suggestedQty, 11.5);
});
