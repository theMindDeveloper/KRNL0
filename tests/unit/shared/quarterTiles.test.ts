// Owner, 2026-12-13: in My layout the Calendar and the Canvas are never smaller
// than a quarter of the Station, in any shape.
import { describe, it, expect } from 'vitest';
import { fitShares, holdMins } from '../../../src/shared/layoutFit';
import { LAYOUT_PRESETS } from '../../../src/shared/layoutPresets';
import { floorFor, SPLIT_GAP, type Size } from '../../../src/shared/windowSizes';
import { defaultTree, windowsIn, type Item, type LayoutWindow } from '../../../src/shared/splitLayout';
import { partNeeds } from '../../../src/renderer/components/Station/minSize';
import { rectsOf } from '../../../src/renderer/components/Station/arrange/boardGeometry';

const big: Size = { width: 2560, height: 1340 };
const laptop: Size = { width: 1416, height: 837 };
const leaf = (window: LayoutWindow): Item => ({ window });
const split = (dir: 'row' | 'column', ...parts: Array<[number, Item]>): Item => ({ dir, parts: parts.map(([share, item]) => ({ share, item })) });

const quarter = (tree: Item | null, area: Size, w: LayoutWindow): boolean => {
  const b = rectsOf(tree, { x: 0, y: 0, w: area.width, h: area.height }, SPLIT_GAP).get(w)!;
  // By area, any shape; a little slack for whole pixels.
  return b.w * b.h >= 0.98 * (area.width - SPLIT_GAP) * (area.height - SPLIT_GAP) / 4;
};
const sharesAddUp = (i: Item): void => {
  if ('window' in i) return;
  expect(i.parts.reduce((a, p) => a + p.share, 0)).toBeCloseTo(1);
  i.parts.forEach((p) => sharesAddUp(p.item));
};

/** A saved layout with both tiles far under a quarter. */
const small = split('column',
  [0.85, split('row', [0.4, leaf('pomo')], [0.4, leaf('todo')], [0.2, leaf('canvas')])],
  [0.15, leaf('calendar')]);

describe('the quarter rule', () => {
  it('raises a smaller saved layout, the others giving way; shares add up and it settles', () => {
    const t = holdMins(small, big)!;
    expect(quarter(t, big, 'calendar')).toBe(true);
    expect(quarter(t, big, 'canvas')).toBe(true);
    expect(windowsIn(t)).toEqual(windowsIn(small));
    expect(holdMins(t, big)).toBe(t);
    sharesAddUp(t);
  });
  it('arranging (fitShares) holds it too', () => {
    const t = fitShares(small, big);
    expect(quarter(t, big, 'calendar')).toBe(true);
    expect(quarter(t, big, 'canvas')).toBe(true);
  });
  it('the dividers stop at the quarter', () => {
    const cal = leaf('calendar');
    const floor = floorFor(split('row', [0.5, cal], [0.5, leaf('todo')]), big);
    // Any shape of a quarter: narrow when tall, short when wide.
    expect(partNeeds([cal], 'width', big.height, floor)).toEqual([765]);
    expect(partNeeds([cal], 'height', big.width, floor)).toEqual([332]);
    // Half height: half the width, and every step between.
    expect(partNeeds([cal], 'width', big.height / 2, floor)[0]).toBeLessThanOrEqual(1403);
  });
  it('leaves the built-in layouts as they are', () => {
    for (const area of [laptop, big]) {
      for (const p of LAYOUT_PRESETS) { const t = p.build(area).tree; expect(holdMins(t, area)).toBe(t); }
      const d = defaultTree();
      expect(holdMins(d, area)).toBe(d);
    }
  });
  it('gives way only as far as needed when the windows cannot all fit with it', () => {
    const crowded = split('column',
      [0.45, split('row', [0.25, leaf('pomo')], [0.25, leaf('clock')], [0.25, leaf('todo')], [0.25, leaf('canvas')])],
      [0.55, leaf('calendar')]);
    const floor = floorFor(crowded, laptop)!;
    expect(floor.calendar).toBe(1);
    expect(floor.canvas).toBeGreaterThan(0);
    expect(floor.canvas).toBeLessThan(1);
    expect(windowsIn(holdMins(crowded, laptop))).toEqual(windowsIn(crowded));
  });
  it('the Calendar keeps its quarter beside a Canvas that cannot have one (laptop)', () => {
    const bottom = split('row', [0.5, leaf('calendar')], [0.5, leaf('canvas')]);
    const tree = split('column',
      [0.45, split('row', [0.34, leaf('pomo')], [0.33, leaf('clock')], [0.33, leaf('todo')])],
      [0.55, bottom]);
    const floor = floorFor(tree, laptop)!;
    expect(floor.calendar).toBe(1);
    expect(floor.canvas).toBeLessThan(1);
    expect(quarter(holdMins(tree, laptop), laptop, 'calendar')).toBe(true);
  });
  it('never pins the dividers: a quarter that cannot fit gives way further than needed', () => {
    // The owner's layout (Canvas over Calendar, To-do beside, Timer below).
    const cc = split('column', [0.311, leaf('canvas')], [0.689, leaf('calendar')]);
    const tree = split('column', [0.705, split('row', [0.868, cc], [0.132, leaf('todo')])], [0.295, leaf('pomo')]);
    const area = { width: 2000, height: 1030 };
    const floor = floorFor(tree, area)!;
    expect(floor.calendar).toBe(1);
    const column = partNeeds([cc], 'width', area.height * 0.705, floor)[0]!;
    expect(column).toBeLessThan(area.width * 0.7);
  });
  it('is off without a Calendar or Canvas, and on a screen too small for anything', () => {
    expect(floorFor(leaf('pomo'), big)).toBeUndefined();
    expect(floorFor(small, { width: 500, height: 300 })).toBeUndefined();
    expect(holdMins(small, { width: 500, height: 300 })).toBe(small);
  });
});
