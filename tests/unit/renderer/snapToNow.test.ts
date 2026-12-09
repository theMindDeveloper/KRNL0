// Owner, 2026-12-08: pointing at the red now line starts a new block exactly on it.
import { describe, expect, it } from 'vitest';
import { nowReachMin, SNAP_NOW_MIN, SNAP_NOW_PX } from '../../../src/renderer/components/nodes/CalendarNode/calendarDrag';

describe('the now line reaches a fixed distance on screen', () => {
  it('zoomed out (few px a minute) it reaches many minutes', () => {
    // 48 px an hour: 0.8 px a minute → 12 px is 15 minutes.
    expect(nowReachMin(48 / 60)).toBeCloseTo(SNAP_NOW_PX / 0.8, 5);
  });
  it('zoomed in it never reaches less than SNAP_NOW_MIN', () => {
    expect(nowReachMin(10)).toBe(SNAP_NOW_MIN);
  });
  it('on the Clock: a 100 px radius dial (≈0.87 px a minute) reaches about 14 minutes', () => {
    expect(nowReachMin((2 * Math.PI * 100) / 720, 8)).toBeCloseTo(12 / ((2 * Math.PI * 100) / 720), 5);
  });
});
