import { describe, expect, it } from 'vitest';
import { validateMutationPair } from './mutationValidation.js';
const pair = [{ entity: 'CV', txType: 'keluar', kode: 'CV-0001', nama: 'Ayam Fillet', qty: 12 }, { entity: 'PT', txType: 'masuk', kode: 'WK-0001', nama: 'Ayam Fillet', qty: 12 }];
describe('cross-entity mutation pair validation', () => {
  it('accepts a balanced CV/PT outbound-inbound pair', () => expect(validateMutationPair(pair)).toEqual({ valid: true, reason: '' }));
  it('rejects incomplete or same-entity pairs', () => {
    expect(validateMutationPair(pair.slice(0, 1)).valid).toBe(false);
    expect(validateMutationPair([pair[0], { ...pair[1], entity: 'CV' }]).valid).toBe(false);
  });
  it('accepts entity-specific codes for the same product and rejects different products or quantities', () => {
    expect(validateMutationPair([pair[0], { ...pair[1], kode: 'PT-0001' }]).valid).toBe(true);
    expect(validateMutationPair([pair[0], { ...pair[1], nama: 'Bebek' }]).valid).toBe(false);
    expect(validateMutationPair([pair[0], { ...pair[1], qty: 11 }]).valid).toBe(false);
  });
  it('requires exactly one inbound and one outbound row', () => {
    expect(validateMutationPair([pair[0], { ...pair[1], txType: 'keluar' }]).valid).toBe(false);
    expect(validateMutationPair([{ ...pair[0], txType: 'unknown' }, pair[1]]).valid).toBe(false);
  });
  it('rejects invalid entities, blank codes and non-positive quantities', () => {
    expect(validateMutationPair([pair[0], { ...pair[1], entity: 'BB' }]).valid).toBe(false);
    expect(validateMutationPair([pair[0], { ...pair[1], kode: '' }]).valid).toBe(false);
    expect(validateMutationPair([pair[0], { ...pair[1], qty: 0 }]).valid).toBe(false);
  });
});
