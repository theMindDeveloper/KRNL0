// layout-maker F5–F6: arranging as numbers — two rows, windows side by side;
// the pointer picks a row and a position, and the board shows the gap.
import { describe, it, expect } from 'vitest';
import { boardOf, makePicker, planDrop, rectsOf } from '../../../src/renderer/components/Station/arrange/boardGeometry';
import { presetOf } from '../../../src/shared/layoutPresets';
import { rowsOf } from '../../../src/shared/layoutShape';
import { windowsIn, type SplitLayout } from '../../../src/shared/splitLayout';

const area = { width: 1800, height: 900 };
const laptop = presetOf('laptop')!.build(area);
const hiddenAll = (keep: string[]): SplitLayout['hidden'] =>
  Object.fromEntries(['pomo', 'todo', 'habit', 'calendar', 'clock', 'analytics', 'term', 'canvas'].filter((w) => !keep.includes(w)).map((w) => [w, { near: null, side: 'right' as const }]));
const row = (...ws: string[]): SplitLayout => ({
  tree: ws.length === 1 ? { window: ws[0] } : { dir: 'row', parts: ws.map((w) => ({ share: 1 / ws.length, item: { window: w } })) },
  hidden: hiddenAll(ws),
} as SplitLayout);

describe('rectsOf', () => {
  it('lays the windows out like the Station', () => {
    const r = rectsOf(laptop.tree, { x: 0, y: 0, w: 708, h: 418 }, 6);
    expect([...r.keys()]).toEqual(['pomo', 'clock', 'todo', 'calendar']);
    expect(r.get('calendar')!.w).toBeCloseTo(708, 5);
  });
});

describe('boardOf', () => {
  it('empty: one empty place; one row: the second row is an empty lane under it; two rows: neither', () => {
    expect(boardOf({ tree: null, hidden: hiddenAll([]) }, area).empty).toEqual({ x: 0, y: 0, w: 1800, h: 900 });
    const one = boardOf(row('pomo', 'todo'), area);
    expect(one.lane!.h).toBeGreaterThanOrEqual(150);
    expect(one.cards.get('pomo')!.h).toBeLessThan(900 - 150);
    expect(boardOf(laptop, area).lane).toBeNull();
  });
  it('a lone window shares its row with an empty place', () => {
    const b = boardOf(row('pomo'), area);
    expect(b.empty).not.toBeNull();
    expect(b.cards.get('pomo')!.w).toBeLessThan(area.width * 0.75);
  });
});

describe('carrying', () => {
  const draft = row('pomo', 'todo', 'clock');
  const plan = planDrop(draft, 'habit', area);
  const y = 200;
  const mid = (w: string): number => { const b = plan.ref.cards.get(w as 'pomo')!; return b.x + b.w / 2; };

  it('the position in the row follows the cards\' middles; the board shows the gap there', () => {
    const t = makePicker(plan)(mid('todo') + 40, y, true)!;
    expect(windowsIn(t.next!.tree)).toEqual(['pomo', 'todo', 'habit', 'clock']);
    expect(t.board.cards.get('habit')).toBeDefined();
    expect(windowsIn(makePicker(plan)(5, y, true)!.next!.tree)[0]).toBe('habit');
  });
  it('the empty lane makes the second row', () => {
    const t = makePicker(plan)(900, 880, true)!;
    expect(rowsOf(t.next!.tree)).toHaveLength(2);
    expect(windowsIn(rowsOf(t.next!.tree)[1]!)).toEqual(['habit']);
  });
  it('nothing is ever replaced or stacked by a drop', () => {
    const pick = makePicker(plan);
    for (let x = 5; x < area.width; x += 60) for (const yy of [100, 400, 860]) {
      const t = pick(x, yy, true)!;
      if (!t.next) continue;
      expect(windowsIn(t.next.tree).sort()).toEqual(['clock', 'habit', 'pomo', 'todo']);
      for (const r of rowsOf(t.next.tree)) expect(windowsIn(r).length).toBe(r && 'window' in r ? 1 : (r as { parts: unknown[] }).parts.length);
    }
  });
  it('inside the gap it made, the board does not change; a sweep across the row never goes back', () => {
    const pick = makePicker(plan);
    const seq: string[] = [];
    for (let x = 5; x < area.width; x += 3) {
      const k = pick(x, y, true)!.key;
      if (seq[seq.length - 1] !== k) seq.push(k);
    }
    expect(seq).toEqual(['0-0', '0-1', '0-2', '0-3']);
    const p2 = makePicker(plan);
    const t = p2(mid('todo') + 40, y, true)!;
    const gap = t.board.cards.get('habit')!;
    expect(p2(gap.x + 5, gap.y + 5, true)).toBe(t);
    expect(p2(gap.x + gap.w - 5, gap.y + gap.h - 5, true)).toBe(t);
  });
  it('a row with no room says so and changes nothing', () => {
    const small = { width: 1128, height: 900 };
    const p = planDrop(row('pomo', 'todo', 'clock'), 'calendar', small);
    const t = makePicker(p)(500, 200, true)!;
    expect(t.next).toBeNull();
    expect(t.board).toBe(p.ref);
  });
  it('a card picked up from the board leaves it; putting it back where it was is the same layout', () => {
    const p = planDrop(draft, 'todo', area);
    expect(p.ref.cards.has('todo')).toBe(false);
    const b = boardOf(draft, area).cards.get('todo')!;
    const t = makePicker(p)(b.x + b.w / 2, y, true)!;
    expect(windowsIn(t.next!.tree)).toEqual(['pomo', 'todo', 'clock']);
  });
});
