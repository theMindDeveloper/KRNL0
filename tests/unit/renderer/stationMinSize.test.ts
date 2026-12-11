// Owner, 2026-12-11: every window in My layout keeps a GOOD minimum (its whole
// design shows), the Calendar most of all. The Station's panels take them from
// shared/windowSizes.ts for the room they have the other way.
import { describe, it, expect } from 'vitest';
import { partMins, partNeeds } from '../../../src/renderer/components/Station/minSize';
import { WINDOW_MINS } from '../../../src/shared/windowSizes';
import { layoutGate } from '../../../src/shared/layoutShape';

const row = (...ws: Array<'pomo' | 'todo' | 'habit' | 'calendar' | 'clock'>) => ({ dir: 'row' as const, parts: ws.map((w) => ({ share: 1 / ws.length, item: { window: w } })) });

describe('Station good minimums', () => {
  it('every window is at least 320 wide and 260 tall; the Calendar is the biggest', () => {
    for (const sizes of Object.values(WINDOW_MINS)) for (const m of sizes) { expect(m.width).toBeGreaterThanOrEqual(320); expect(m.height).toBeGreaterThanOrEqual(260); }
    const calArea = Math.min(...WINDOW_MINS.calendar.map((m) => m.width * m.height));
    for (const [k, sizes] of Object.entries(WINDOW_MINS)) if (k !== 'calendar') expect(sizes[0]!.width * sizes[0]!.height).toBeLessThan(calArea);
  });
  it('a short Calendar panel must be wide, a tall one may be narrower', () => {
    expect(partNeeds([{ window: 'calendar' }], 'width', 300)).toEqual([960]);
    expect(partNeeds([{ window: 'calendar' }], 'width', 700)).toEqual([720]);
  });
  it('keeps the minimums when they fit, and shrinks them evenly when the screen is too small', () => {
    expect(partMins([560, 360], 1400)).toEqual(['40%', '25.7%']);
    const tight = partMins([560, 360, 360, 320], 1420).map((p) => parseFloat(p));
    expect(tight.reduce((a, b) => a + b, 0)).toBeLessThan(100);
    expect(tight[0]! / tight[3]!).toBeCloseTo(560 / 320, 1);
  });
});

describe('a layout change may not squeeze windows (owner, 2026-12-11: "enforce")', () => {
  it('refuses a fourth window in a row that cannot hold it, allows one that fits', () => {
    const area = { width: 1420, height: 840 };
    expect(layoutGate(row('pomo', 'calendar'), row('pomo', 'calendar', 'todo'), area).ok).toBe(true);
    expect(layoutGate(row('pomo', 'calendar', 'todo'), row('pomo', 'calendar', 'todo', 'habit'), area)).toEqual({ ok: false, reason: 'room' });
  });
  it('a screen that never fitted still allows changes that are no worse', () => {
    const area = { width: 900, height: 600 };
    expect(layoutGate(row('pomo', 'calendar'), row('calendar', 'pomo'), area).ok).toBe(true);
  });
});
