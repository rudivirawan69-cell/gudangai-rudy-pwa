import { describe, expect, it } from 'vitest';
import { INITIAL_LAMP_STATE, LAMP_DRAG_THRESHOLD_PX, shouldToggleLamp } from './lampState';

describe('pull-cord lamp state', () => {
  it('starts ON for every fresh login page mount', () => {
    expect(INITIAL_LAMP_STATE).toBe(true);
  });

  it('requires a deliberate downward pull of at least the configured threshold', () => {
    expect(LAMP_DRAG_THRESHOLD_PX).toBeGreaterThanOrEqual(28);
    expect(shouldToggleLamp(100, 100 + LAMP_DRAG_THRESHOLD_PX - 1)).toBe(false);
    expect(shouldToggleLamp(100, 100 + LAMP_DRAG_THRESHOLD_PX)).toBe(true);
    expect(shouldToggleLamp(100, 80)).toBe(false);
  });
});
