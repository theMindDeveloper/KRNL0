/** Free canvas, owner 2026-12-13: a window can be put under (or above) another, not only beside it or swapped. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CANVAS_HEIGHT_BY_KIND, MOTHER_GAP, dockMotherIn, motherColumns, motherPlaces, motherSizeOf, resizeMotherIn, swapMothersIn, underOf, type DockSide } from '../../../src/shared/motherLayout';
import { boxOf, drawnMotherBoxes, type PlaceNode } from '../../../src/shared/spawnPlace';
import { pushItemsOffWindows } from '../../../src/shared/pushAside';
import { migrateBoard, seedBoard } from '../../../src/shared/boardMigrate';

type N = PlaceNode & { position: { x: number; y: number } };
const m = (id: string, x: number, config: Record<string, unknown> = {}): N => ({ id, kind: id, isMother: true, position: { x, y: 0 }, config });
const row = (): N[] => [m('pomo', -1400), m('todo', -840), m('habit', -280), m('clock', 280)];
const cols = (nodes: readonly N[]): string => motherColumns(nodes).map((c) => c.map((n) => n.id).join('/')).join(' | ');
const xs = (nodes: readonly N[]): number[] => nodes.map((n) => n.position.x).sort((a, b) => a - b);

describe('Free canvas columns', () => {
  it('a board without stacks is the row it always was', () => {
    expect(cols(row())).toBe('pomo | todo | habit | clock');
    const at = motherPlaces(row(), -1400, 0);
    expect(at.get('todo')).toEqual({ x: -1400 + 540 + MOTHER_GAP, y: 0 });
  });

  it('under: the window joins the target\'s column, a gap below it; the row closes up', () => {
    const out = dockMotherIn(row(), 'habit', 'todo', 'bottom') as N[];
    expect(cols(out)).toBe('pomo | todo/habit | clock');
    expect(underOf(out.find((n) => n.id === 'habit')!)).toBe('todo');
    // The order stays on the row's own x's (boardMigrate keeps it), y untouched.
    expect(xs(out)).toEqual(xs(row()));
    expect(out.every((n) => n.position.y === 0)).toBe(true);
    const at = motherPlaces(out, -1400, 0);
    expect(at.get('habit')).toEqual({ x: at.get('todo')!.x, y: 540 + MOTHER_GAP });
    expect(at.get('clock')!.x).toBe(-1400 + 2 * (540 + MOTHER_GAP));
  });

  it('above, then left and right of a column', () => {
    const above = dockMotherIn(row(), 'clock', 'todo', 'top') as N[];
    expect(cols(above)).toBe('pomo | clock/todo | habit');
    const left = dockMotherIn(above, 'habit', 'todo', 'left') as N[];
    expect(cols(left)).toBe('pomo | habit | clock/todo');
    const right = dockMotherIn(left, 'pomo', 'clock', 'right') as N[];
    expect(cols(right)).toBe('habit | clock/todo | pomo');
  });

  it('under a window that already has one under it: it goes between them', () => {
    const one = dockMotherIn(row(), 'habit', 'todo', 'bottom') as N[];
    const two = dockMotherIn(one, 'clock', 'todo', 'bottom') as N[];
    expect(cols(two)).toBe('pomo | todo/clock/habit');
  });

  it('taking the top window away lifts the one under it into the row', () => {
    const one = dockMotherIn(row(), 'habit', 'todo', 'bottom') as N[];
    const out = dockMotherIn(one, 'todo', 'clock', 'right') as N[];
    expect(cols(out)).toBe('pomo | habit | clock | todo');
    expect(underOf(out.find((n) => n.id === 'habit')!)).toBeUndefined();
  });

  it('a hidden window above: the one under it moves up', () => {
    const one = dockMotherIn(row(), 'habit', 'todo', 'bottom') as N[];
    const shown = one.filter((n) => n.id !== 'todo');
    expect(motherColumns(shown, one).map((c) => c.map((n) => n.id).join('/')).join(' | ')).toBe('pomo | habit | clock');
  });

  it('a swap trades places in the columns too', () => {
    const one = dockMotherIn(row(), 'habit', 'todo', 'bottom') as N[];
    expect(cols(swapMothersIn(one, 'habit', 'clock') as N[])).toBe('pomo | todo/clock | habit');
    expect(cols(swapMothersIn(one, 'todo', 'habit') as N[])).toBe('pomo | habit/todo | clock');
  });

  it('nothing to change: the same array', () => {
    const nodes = row();
    expect(dockMotherIn(nodes, 'todo', 'pomo', 'right')).toBe(nodes);
    expect(dockMotherIn(nodes, 'todo', 'todo', 'bottom')).toBe(nodes);
  });
});

describe('a window put under another pushes what is in its way', () => {
  it('a card under the Todos window moves when Habits lands there (any window, not only the Calendar)', () => {
    const card: N = { id: 'c', kind: 'todo.task', position: { x: -820, y: 600 } };
    const before = [...row(), card];
    expect(pushItemsOffWindows({ nodes: before }, () => false)).toBe(before);
    const docked = dockMotherIn(before, 'habit', 'todo', 'bottom');
    const out = pushItemsOffWindows({ nodes: docked }, () => false);
    const moved = out.find((n) => n.id === 'c')!;
    const b = boxOf(moved);
    for (const w of drawnMotherBoxes(out, () => false)) {
      expect(b.x < w.x + w.w && w.x < b.x + b.w && b.y < w.y + w.h && w.y < b.y + b.h).toBe(false);
    }
  });
});

describe('the board keeps it', () => {
  it('a board with a window under another loads with its order and stack intact', () => {
    const seed = seedBoard() as unknown as { nodes: N[] };
    const todo = seed.nodes.find((n) => n.isMother && n.kind === 'todo')!;
    const habit = seed.nodes.find((n) => n.isMother && n.kind === 'habit')!;
    const nodes = dockMotherIn(seed.nodes, habit.id, todo.id, 'bottom') as N[];
    const loaded = migrateBoard(JSON.parse(JSON.stringify({ ...seed, nodes }))) as { nodes: N[] };
    const h = loaded.nodes.find((n) => n.id === habit.id)!;
    expect(underOf(h)).toBe(todo.id);
    expect(h.position).toEqual(nodes.find((n) => n.id === habit.id)!.position);
  });
});

describe('no two windows ever overlap (owner: "if you put a node under Health, it overlaps")', () => {
  const KINDS = ['pomo', 'todo', 'habit', 'calendar', 'clock', 'term', 'analytics', 'health'];
  const all = (): N[] => KINDS.map((k, i) => m(k, -1400 + i * 560));
  const shownAll = (): boolean => false;
  const expectApart = (nodes: readonly N[], what: string): void => {
    const boxes = drawnMotherBoxes(nodes, shownAll);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!; const b = boxes[j]!;
        expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${what}: ${i}/${j}`).toBe(false);
      }
    }
  };

  it('Health is drawn 690 tall (as tall as Analytics): a window under it starts below its real bottom', () => {
    expect(motherSizeOf(m('health', 0))).toEqual({ width: 540, height: 690 });
    const out = dockMotherIn(all(), 'todo', 'health', 'bottom') as N[];
    const at = motherPlaces(out, -1400, 0);
    expect(at.get('todo')!.y).toBe(690 + MOTHER_GAP);
    expectApart(out, 'todo under health');
  });

  it('every window kind as the target, every side, every carried window', () => {
    const sides: DockSide[] = ['bottom', 'top', 'left', 'right'];
    for (const target of KINDS) for (const carried of KINDS) for (const side of sides) {
      if (target === carried) continue;
      expectApart(dockMotherIn(all(), carried, target, side) as N[], `${carried} ${side} ${target}`);
    }
  });

  it('a mixed column (Calendar, Health, Todos), a window dropped between two stacked ones, and a window that grows later', () => {
    let nodes = dockMotherIn(all(), 'health', 'calendar', 'bottom') as N[];
    nodes = dockMotherIn(nodes, 'todo', 'health', 'bottom') as N[];
    expect(motherColumns(nodes).some((c) => c.map((n) => n.id).join('/') === 'calendar/health/todo')).toBe(true);
    expectApart(nodes, 'mixed column');
    nodes = dockMotherIn(nodes, 'clock', 'calendar', 'bottom') as N[]; // between the Calendar and Health
    expect(motherColumns(nodes).some((c) => c.map((n) => n.id).join('/') === 'calendar/clock/health/todo')).toBe(true);
    expectApart(nodes, 'between');
    nodes = resizeMotherIn(nodes, 'calendar', 540) as N[]; // smaller, then larger again
    expectApart(nodes, 'calendar smaller');
    nodes = resizeMotherIn(nodes, 'calendar', 1400) as N[];
    expectApart(nodes, 'calendar grown');
    // A wide window in a column pushes the next column right by its own width.
    const at = motherPlaces(nodes, -1400, 0);
    const calX = at.get('calendar')!.x;
    const next = [...at.values()].filter((p) => p.x > calX).map((p) => p.x).sort((a, b) => a - b)[0]!;
    expect(next).toBe(calX + 1400 + MOTHER_GAP);
  });
});

describe('the Health window\'s height is one number', () => {
  it('HealthNode draws it as tall as the layout thinks (no window placed into its lower part)', () => {
    const src = readFileSync('src/renderer/components/nodes/HealthNode/index.tsx', 'utf8');
    const drawn = Number(/HEALTH_CANVAS_HEIGHT\s*=\s*(\d+)/.exec(src)?.[1]);
    expect(drawn).toBe(CANVAS_HEIGHT_BY_KIND['health']);
  });
});
