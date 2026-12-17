// Groups of cards set in rows, like words on a page: wired steps stay one
// piece (steps.ts), cards nothing joins stand beside each other, and a row that
// is full goes on under itself.

import { CARD_GAP, CARD_H, GROUP_GAP, ROW_GAP } from './constants';
import type { Point } from './geometry';
import { layoutSteps, type Floors, type StepNode, type Wire } from './steps';

export interface Group {
  ids: string[];
  at: Map<string, Point>;
  column: Map<string, number>;
  w: number;
  h: number;
  /** Joined by wires. */
  wired: boolean;
}

export interface Flow { at: Map<string, Point>; w: number; h: number }

/** Higher than one card: several steps at the same time. It gets a row of its own. */
export const isTall = (h: number): boolean => h > CARD_H * 1.5;

/**
 * Steps in an order that does not depend on where they happen to stand, or a
 * second tidy would shuffle what the first one set. Only steps that could trade
 * places (they wait for the same, and the same waits for them) keep the order
 * the person gave them.
 */
function steady(list: StepNode[], wires: readonly Wire[], rank: ReadonlyMap<string, number>): StepNode[] {
  if (list.length < 2) return list;
  const links = new Map<string, { i: string[]; o: string[] }>(list.map((c) => [c.id, { i: [], o: [] }]));
  for (const [a, b] of wires) { links.get(a)!.o.push(b); links.get(b)!.i.push(a); }
  const twins = new Map<string, StepNode[]>();
  const keyOf = (c: StepNode): string => { const l = links.get(c.id)!; return JSON.stringify([l.i.sort(), l.o.sort()]); };
  const keys = new Map(list.map((c) => [c.id, keyOf(c)]));
  for (const c of list) { const k = keys.get(c.id)!; const t = twins.get(k); if (t) t.push(c); else twins.set(k, [c]); }
  return [...list].sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0)).map((c) => twins.get(keys.get(c.id)!)!.shift()!);
}

/**
 * The groups the wires make, in the order of their first card, each laid out.
 * `rank`: an order of the cards that never changes (the board's own).
 */
export function groupsOf(cards: readonly StepNode[], wires: readonly Wire[], rank: ReadonlyMap<string, number>, floors?: Floors): Group[] {
  const root = new Map(cards.map((c) => [c.id, c.id]));
  const find = (id: string): string => {
    let r = id;
    while (root.get(r) !== r) r = root.get(r)!;
    root.set(id, r);
    return r;
  };
  const inside = wires.filter(([a, b]) => root.has(a) && root.has(b));
  for (const [a, b] of inside) root.set(find(b), find(a));
  const members = new Map<string, StepNode[]>();
  for (const c of cards) {
    const r = find(c.id);
    const list = members.get(r);
    if (list) list.push(c); else members.set(r, [c]);
  }
  const wiresOf = new Map<string, Wire[]>();
  for (const w of inside) {
    const r = find(w[0]);
    const list = wiresOf.get(r);
    if (list) list.push(w); else wiresOf.set(r, [w]);
  }
  return [...members.entries()].map(([r, list]) => {
    const joined = wiresOf.get(r) ?? [];
    const s = layoutSteps(steady(list, joined, rank), joined, floors);
    return { ids: list.map((c) => c.id), at: s.at, column: s.column, w: s.w, h: s.h, wired: list.length > 1 };
  });
}

export interface Shelf { groups: Array<{ group: Group; x: number; y: number }>; w: number; h: number }

/** The rows the groups make in a room `width` wide. A group wider than that still gets its whole width. */
export function shelvesOf(groups: readonly Group[], width: number): Shelf[] {
  const out: Shelf[] = [];
  let open: Shelf | null = null;
  for (const g of groups) {
    const last = open?.groups[open.groups.length - 1]?.group;
    const gap = last ? (last.wired || g.wired ? GROUP_GAP : CARD_GAP) : 0;
    if (!open || isTall(g.h) || isTall(open.h) || open.w + gap + g.w > width) {
      open = { groups: [{ group: g, x: 0, y: 0 }], w: g.w, h: g.h };
      out.push(open);
    } else {
      open.groups.push({ group: g, x: open.w + gap, y: 0 });
      open.w += gap + g.w;
      open.h = Math.max(open.h, g.h);
    }
  }
  // One line through the middle of a row, so its wires and cards are level.
  for (const s of out) for (const p of s.groups) p.y = Math.round((s.h - p.group.h) / 2);
  return out;
}

export function flow(groups: readonly Group[], width: number): Flow {
  const at = new Map<string, Point>();
  let y = 0;
  let w = 0;
  for (const s of shelvesOf(groups, width)) {
    for (const p of s.groups) for (const [id, q] of p.group.at) at.set(id, { x: p.x + q.x, y: y + p.y + q.y });
    w = Math.max(w, s.w);
    y += s.h + ROW_GAP;
  }
  return { at, w, h: Math.max(0, y - ROW_GAP) };
}
