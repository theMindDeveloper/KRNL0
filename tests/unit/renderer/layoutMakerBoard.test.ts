// layout-maker F5–F6: the maker's board as numbers — boxes from a layout, and
// only the places the gate allows (two rows at most, room on this screen).
import { describe, it, expect } from 'vitest';
import { rectsOf, targetsOf, targetAt, replaceWindow } from '../../../src/renderer/components/Station/arrange/boardGeometry';
import { presetOf } from '../../../src/shared/layoutPresets';
import { isAllowedShape, rowsOf } from '../../../src/shared/layoutShape';
import { fitsArea } from '../../../src/shared/windowSizes';
import { contains, windowsIn } from '../../../src/shared/splitLayout';

const area = { width: 1416, height: 837 };
const board = { x: 0, y: 0, w: 708, h: 418 };
const laptop = presetOf('laptop')!.build(area);

describe('rectsOf', () => {
  it('lays the windows out like the Station: three on top, the Calendar across the bottom', () => {
    const r = rectsOf(laptop.tree, board, 6);
    expect([...r.keys()]).toEqual(['pomo', 'clock', 'todo', 'calendar']);
    const cal = r.get('calendar')!;
    expect(cal.w).toBeCloseTo(board.w, 5);
    expect(r.get('pomo')!.y).toBe(0);
    expect(cal.y).toBeGreaterThan(r.get('pomo')!.h);
  });
});

describe('targetsOf', () => {
  const targets = targetsOf({ draft: laptop, carried: 'habit', board, gap: 6, area });
  it('every offered place keeps two rows at most and fits the screen', () => {
    expect(targets.length).toBeGreaterThan(3);
    for (const t of targets) {
      expect(isAllowedShape(t.next.tree)).toBe(true);
      expect(fitsArea(t.next.tree, area)).toBe(true);
      expect(contains(t.next.tree, 'habit')).toBe(true);
    }
  });
  it('offers the top row (it has room for Habits at 1440 x 900) but no third row', () => {
    expect(targets.some((t) => t.kind === 'slot' && rowsOf(t.next.tree)[0] && windowsIn(rowsOf(t.next.tree)[0]!).includes('habit'))).toBe(true);
    expect(targets.some((t) => rowsOf(t.next.tree).length > 2)).toBe(false);
  });
  it('the Calendar cannot go into the full top row on this screen', () => {
    const withHabits = targets.find((t) => t.key === 'slot-0-3')!.next;
    const cal = targetsOf({ draft: withHabits, carried: 'calendar', board, gap: 6, area });
    expect(cal.some((t) => t.kind === 'slot' && t.key.startsWith('slot-0'))).toBe(false);
  });
  it('the pointer finds the tightest place under it', () => {
    const r = rectsOf(laptop.tree, board, 6).get('todo')!;
    const t = targetAt(targets, r.x + r.w - 2, r.y + r.h / 2);
    expect(t?.key).toBe('slot-0-3');
  });
});

describe('replaceWindow', () => {
  it('a window from the list takes another one\'s place; that one goes to the list', () => {
    const next = replaceWindow(laptop, 'habit', 'clock');
    expect(windowsIn(next.tree)).toEqual(['pomo', 'habit', 'todo', 'calendar']);
    expect(next.hidden.clock).toBeDefined();
    expect(next.hidden.habit).toBeUndefined();
  });
});
