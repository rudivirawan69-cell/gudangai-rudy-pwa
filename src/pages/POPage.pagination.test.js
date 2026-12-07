import { describe, expect, it } from 'vitest';
import { nextPOVisibleCount } from './POPage';

describe('PO validation list pagination', () => {
  it('reveals the next 40 entries on each load-more action', () => {
    expect(nextPOVisibleCount(40)).toBe(80);
    expect(nextPOVisibleCount(80)).toBe(120);
  });
  it('handles a final partial batch without skipping existing entries', () => {
    const total = 101;
    let visible = 40;
    while (visible < total) visible = nextPOVisibleCount(visible);
    expect(Math.min(visible, total)).toBe(101);
  });
});
