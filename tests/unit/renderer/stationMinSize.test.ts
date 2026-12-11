// Owner, 2026-12-11: every window in My layout keeps a GOOD minimum (its whole
// design shows), the Calendar most of all; a part of several windows needs the
// sum along its direction and the largest across it.
import { describe, it, expect } from 'vitest';
import { MIN_BY_WINDOW, SPLIT_GAP, minExtentOf, partMins } from '../../../src/renderer/components/Station/minSize';

describe('Station good minimums', () => {
  it('the Calendar is the largest and every window is at least 260 px each way', () => {
    for (const m of Object.values(MIN_BY_WINDOW)) { expect(m.width).toBeGreaterThanOrEqual(320); expect(m.height).toBeGreaterThanOrEqual(260); }
    expect(MIN_BY_WINDOW.calendar.width).toBeGreaterThanOrEqual(Math.max(...Object.values(MIN_BY_WINDOW).map((m) => m.width)));
  });
  it('a column of windows needs their heights added, and the widest width', () => {
    const col = { dir: 'column' as const, parts: [{ share: 0.5, item: { window: 'clock' as const } }, { share: 0.5, item: { window: 'pomo' as const } }] };
    expect(minExtentOf(col, 'height')).toBe(MIN_BY_WINDOW.clock.height + MIN_BY_WINDOW.pomo.height + SPLIT_GAP);
    expect(minExtentOf(col, 'width')).toBe(Math.max(MIN_BY_WINDOW.clock.width, MIN_BY_WINDOW.pomo.width));
  });
  it('keeps the minimums when they fit, and shrinks them evenly when the screen is too small', () => {
    expect(partMins([560, 360], 1400)).toEqual(['40%', '25.7%']);
    const tight = partMins([560, 360, 360, 320], 1420).map((p) => parseFloat(p));
    expect(tight.reduce((a, b) => a + b, 0)).toBeLessThan(100);
    expect(tight[0]! / tight[3]!).toBeCloseTo(560 / 320, 1);
  });
});

describe('a layout change may not squeeze windows (owner, 2026-12-11: "enforce")', async () => {
  const { fitsNoWorse, shortfallOf } = await import('../../../src/renderer/components/Station/minSize');
  const row = (...ws: Array<'pomo' | 'todo' | 'habit' | 'calendar' | 'clock'>) => ({ dir: 'row' as const, parts: ws.map((w) => ({ share: 1 / ws.length, item: { window: w } })) });
  it('refuses a fourth window in a row that cannot hold it, allows one that fits', () => {
    const area = { width: 1420, height: 840 };
    expect(fitsNoWorse(row('pomo', 'calendar'), row('pomo', 'calendar', 'todo'), area)).toBe(true);
    expect(fitsNoWorse(row('pomo', 'calendar', 'todo'), row('pomo', 'calendar', 'todo', 'habit'), area)).toBe(false);
  });
  it('a screen that never fitted still allows changes that are no worse', () => {
    const area = { width: 900, height: 600 };
    const a = row('pomo', 'calendar');
    expect(shortfallOf(a, area.width, area.height)).toBeGreaterThan(0);
    expect(fitsNoWorse(a, row('calendar', 'pomo'), area)).toBe(true);
  });
});
