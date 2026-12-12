// Decision 73 — after any drop, every window gets at least its minimum and the
// Calendar gets the room that is left; checked on the boxes the Station draws.
import { describe, it, expect } from 'vitest';
import { fitShares } from '../../../src/shared/layoutFit';
import { presetOf } from '../../../src/shared/layoutPresets';
import { placeInRow } from '../../../src/shared/layoutShape';
import { moveBeside, windowsIn, type Item } from '../../../src/shared/splitLayout';
import { WINDOW_MINS, fitsArea } from '../../../src/shared/windowSizes';
import { rectsOf } from '../../../src/renderer/components/Station/arrange/boardGeometry';

const area = { width: 1416, height: 837 };
const boxesOk = (tree: Item | null): boolean => {
  const r = rectsOf(tree, { x: 0, y: 0, w: area.width, h: area.height }, 9);
  return [...r.entries()].every(([w, b]) => WINDOW_MINS[w].some((m) => b.w + 0.5 >= m.width && b.h + 0.5 >= m.height));
};

describe('fitShares', () => {
  const laptop = presetOf('laptop')!.build(area);
  it('Habits dropped into Laptop\'s top row: every box at least its minimum', () => {
    const t = placeInRow(laptop, 'habit', 0, 3).tree;
    expect(fitsArea(t, area)).toBe(true);
    expect(boxesOk(fitShares(t, area))).toBe(true);
  });
  it('the Calendar dropped beside the Timer gets at least its 720 px, not half', () => {
    const one: Item = { window: 'pomo' };
    const t = moveBeside({ tree: one, hidden: {} }, 'calendar', 'pomo', 'right').tree;
    const fitted = fitShares(t, area);
    const r = rectsOf(fitted, { x: 0, y: 0, w: area.width, h: area.height }, 9);
    expect(r.get('calendar')!.w).toBeGreaterThanOrEqual(720);
    expect(r.get('calendar')!.w / area.width).toBeGreaterThanOrEqual(0.55);
    expect(boxesOk(fitted)).toBe(true);
  });
  it('keeps the windows and their order', () => {
    const t = placeInRow(laptop, 'habit', 0, 1).tree;
    expect(windowsIn(fitShares(t, area))).toEqual(windowsIn(t));
  });
});
