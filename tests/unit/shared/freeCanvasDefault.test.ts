// The Free canvas of a new board (owner, 2026-12-13): Timer, Clock, Todos in a
// row; the Calendar tall beside them; Analytics over Health beside it, the same
// size, the pair exactly as tall as the Calendar. Existing boards keep theirs.
import { describe, it, expect } from 'vitest';
import { FREE_CANVAS_DEFAULT, migrateBoard, seedBoard } from '../../../src/shared/boardMigrate';
import { CANVAS_HEIGHT_BY_KIND, MOTHER_GAP, MOTHER_ROW_START_X, motherColumns, motherPlaces, motherSizeOf } from '../../../src/shared/motherLayout';

type N = { id: string; kind: string; isMother?: boolean; position: { x: number; y: number }; config?: Record<string, unknown> };
const mothersOf = (b: unknown): N[] => ((b as { nodes: N[] }).nodes).filter((n) => n.isMother);
/** Every window shown (the Free canvas as it is once the hidden ones are shown). */
const shownAll = (ns: N[]): N[] => ns.map((n) => ({ ...n, config: { ...n.config, stationHidden: false } }));

describe('the Free canvas of a new board', () => {
  const mothers = shownAll(mothersOf(seedBoard()));
  const at = motherPlaces(mothers, MOTHER_ROW_START_X, 0);
  const box = (id: string) => { const n = mothers.find((m) => m.id === id)!; const s = motherSizeOf(n); const p = at.get(id)!; return { ...p, w: s.width, h: s.height }; };

  it('columns: Timer over Habits, Clock over Terminal, Todos, the Calendar, Analytics over Health', () => {
    expect(motherColumns(mothers).map((c) => c.map((n) => n.id))).toEqual(FREE_CANVAS_DEFAULT);
  });

  it('Timer, Clock and Todos form one row of the same height, the Calendar right of them', () => {
    const [pomo, clock, todo, cal] = ['mother-pomo', 'mother-clock', 'mother-todo', 'mother-calendar'].map(box);
    for (const b of [clock!, todo!, cal!]) expect(b.y).toBe(pomo!.y);
    expect(new Set([pomo!.h, clock!.h, todo!.h]).size).toBe(1);
    expect(cal!.x).toBe(todo!.x + todo!.w + MOTHER_GAP);
    expect(cal!.h).toBeGreaterThan(todo!.h);
  });

  it('Analytics and Health are the same size, and together exactly as tall as the Calendar', () => {
    const cal = box('mother-calendar');
    const an = box('mother-analytics');
    const he = box('mother-health');
    expect([an.w, an.h]).toEqual([he.w, he.h]);
    expect(CANVAS_HEIGHT_BY_KIND['analytics']).toBe(CANVAS_HEIGHT_BY_KIND['health']);
    expect(an.x).toBe(cal.x + cal.w + MOTHER_GAP);
    expect(an.y).toBe(cal.y);
    expect(he.y + he.h).toBe(cal.y + cal.h);
  });

  it('nothing overlaps (Habits and the Terminal below the row)', () => {
    const boxes = mothers.map((m) => box(m.id));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!, b = boxes[j]!;
      expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false);
    }
  });

  it('the migration keeps the order (every window on its own canonical slot)', () => {
    const migrated = shownAll(mothersOf(migrateBoard(seedBoard())));
    expect(motherColumns(migrated).map((c) => c.map((n) => n.id))).toEqual(FREE_CANVAS_DEFAULT);
  });

  it('an existing board is never moved', () => {
    const old = seedBoard() as unknown as { nodes: N[] };
    const before = new Map(old.nodes.map((n) => [n.id, n.position.x]));
    old.nodes = old.nodes.map((n) => (n.id === 'mother-todo' ? { ...n, position: { x: -1400, y: 0 } } : n.id === 'mother-pomo' ? { ...n, position: { x: 840, y: 0 } } : n));
    const after = mothersOf(migrateBoard(old));
    expect(after.find((n) => n.id === 'mother-todo')!.position.x).toBe(-1400);
    expect(after.find((n) => n.id === 'mother-pomo')!.position.x).toBe(840);
    expect(after.find((n) => n.id === 'mother-calendar')!.position.x).toBe(before.get('mother-calendar'));
  });
});
