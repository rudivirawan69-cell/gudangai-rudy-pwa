import { describe, expect, it } from 'vitest';
import { dateKeyInWib, shiftDateKey, todayWibKey, weekdayWibShort } from './wibDate';

describe('WIB date helpers', () => {
  it('uses Asia/Jakarta to derive the active date', () => {
    expect(todayWibKey(new Date('2026-12-17T17:30:00.000Z'))).toBe('2026-12-18');
  });
  it('builds a seven-day range ending on the WIB date', () => {
    const end = todayWibKey(new Date('2026-12-17T17:30:00.000Z'));
    expect(Array.from({ length: 7 }, (_, index) => shiftDateKey(end, index - 6))).toEqual([
      '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15',
      '2026-12-16', '2026-12-17', '2026-12-18',
    ]);
    expect(weekdayWibShort(end)).toBe('Jum');
  });
  it('converts timestamps to their WIB calendar date', () => {
    expect(dateKeyInWib('2026-12-17T17:30:00.000Z')).toBe('2026-12-18');
    expect(dateKeyInWib('18/12/2026')).toBe('2026-12-18');
  });
  it('rejects impossible calendar dates', () => {
    expect(dateKeyInWib('2026-02-30')).toBe('');
    expect(shiftDateKey('2026-02-30', 0)).toBe('');
  });
});
