// Decision 79 / layout-maker.md — the pure model: minimums with the Calendar's
// two shapes, two rows at most, one gate, presets built per screen.
import { describe, it, expect } from 'vitest';
import { needsOf, fitsArea, minAlong, shortfallOf } from '../../../src/shared/windowSizes';
import { isAllowedShape, layoutGate, rowsOf, placeInRow, shapeDebt } from '../../../src/shared/layoutShape';
import { LAYOUT_PRESETS, presetFits, presetOf } from '../../../src/shared/layoutPresets';
import { insertAtEdge, isValidLayout, moveBeside, type Item } from '../../../src/shared/splitLayout';

const SCREENS = { s1280: { width: 1256, height: 737 }, s1440: { width: 1416, height: 837 }, s1920: { width: 1896, height: 1017 } };
const laptop = presetOf('laptop')!;
const calFirst = presetOf('calendar-first')!;

describe('F2 good minimums, the Calendar wide or large', () => {
  it('a Calendar alone needs either 720 x 520 or 960 x 260', () => {
    expect(needsOf({ window: 'calendar' })).toEqual([{ width: 720, height: 520 }, { width: 960, height: 260 }]);
  });
  it('a row adds widths, a stack adds heights (with the 9 px gap)', () => {
    const stack: Item = { dir: 'column', parts: [{ share: 0.5, item: { window: 'clock' } }, { share: 0.5, item: { window: 'pomo' } }] };
    expect(needsOf(stack)).toEqual([{ width: 360, height: 360 + 380 + 9 }]);
  });
  it('the divider stops at the least the part needs for its height', () => {
    expect(minAlong({ window: 'calendar' }, 'width', 300)).toBe(960);
    expect(minAlong({ window: 'calendar' }, 'width', 600)).toBe(720);
  });
});

describe('F4 presets fit the common screens', () => {
  it('Laptop fits 1280 x 800, 1440 x 900 and 1920 x 1080', () => {
    for (const a of Object.values(SCREENS)) expect(fitsArea(laptop.build(a).tree, a)).toBe(true);
  });
  it('Calendar first needs a tall screen (its stack needs 1098 px): a 1920 x 1200 monitor, not a laptop or 1080p', () => {
    expect(presetFits(calFirst, { width: 1896, height: 1137 })).toBe(true);
    expect(presetFits(calFirst, SCREENS.s1920)).toBe(false);
    expect(presetFits(calFirst, SCREENS.s1440)).toBe(false);
  });
  it('every preset is a valid layout with the allowed shape', () => {
    for (const p of LAYOUT_PRESETS) {
      const l = p.build(SCREENS.s1440);
      expect(isValidLayout(l)).toBe(true);
      expect(isAllowedShape(l.tree)).toBe(true);
    }
  });
});

describe('F1 two rows at most', () => {
  const l = laptop.build(SCREENS.s1440);
  it('Laptop is two rows; a stack is one row', () => {
    expect(rowsOf(l.tree)).toHaveLength(2);
    expect(rowsOf(calFirst.build(null).tree)).toHaveLength(1);
  });
  it('a third row is refused', () => {
    const third = insertAtEdge(l.tree, 'habit', 'bottom');
    expect(shapeDebt(third)).toBeGreaterThan(0);
    expect(layoutGate(l.tree, third, null)).toEqual({ ok: false, reason: 'shape' });
  });
  it('a window beside one in a row joins the row; one above a window in a row stacks', () => {
    const beside = moveBeside(l, 'habit', 'todo', 'right');
    expect(isAllowedShape(beside.tree)).toBe(true);
    const stacked = moveBeside(l, 'habit', 'todo', 'bottom');
    expect(isAllowedShape(stacked.tree)).toBe(true);
  });
  it('placeInRow adds a place keeping the others, or a new row', () => {
    const one = calFirst.build(null);
    const two = placeInRow(one, 'habit', 1, 0);
    expect(rowsOf(two.tree)).toHaveLength(2);
    expect(isValidLayout(two)).toBe(true);
    const three = placeInRow(two, 'analytics', 2, 0);
    expect(shapeDebt(three.tree)).toBeGreaterThan(0);
  });
});

describe('F3 no room, no change', () => {
  it('Habits in Laptop\'s top row on a 1280 screen is refused for room, on 1920 allowed', () => {
    const at = (a: { width: number; height: number }) => { const l = laptop.build(a); return layoutGate(l.tree, placeInRow(l, 'habit', 0, 3).tree, a); };
    expect(at(SCREENS.s1280).reason).toBe('room');
    expect(at(SCREENS.s1920).ok).toBe(true);
  });
  it('a screen that never fitted allows a change no worse', () => {
    const tiny = { width: 1000, height: 577 };
    const l = laptop.build(tiny);
    expect(shortfallOf(l.tree, tiny)).toBeGreaterThan(0);
    expect(layoutGate(l.tree, l.tree, tiny).ok).toBe(true);
  });
});
