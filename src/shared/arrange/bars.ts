// Bars: the frames of the board's topics, wide and low, under each other.
//
// Where they stand, what they hold and how they grow. A bar that gets taller
// makes room the way a list does: the bars under it go down, each with
// everything in it. A frame that must grow and has something else in its way
// goes, whole, to the next place that holds it.

import {
  BAR_FREE, BAR_GAP, BAR_MIN_W, BAR_ROW_H, CARD_GAP, CARD_W, FAR, FRAME_HEAD, FRAME_PAD, HABIT_GAP, ROW_GAP, WINDOW_GAP,
} from './constants';
import { boundsOf, centreIn, near, readingOrder, type Box, type Point } from './geometry';
import { clearBelow, isClear, type Draft, type Obstacle } from './draft';
import { flow, groupsOf, type Flow } from './flow';
import { makeWay } from './room';

export interface Stack { x: number; w: number; frames: string[] }

/** The bars already on the board: frames that share a left edge, the largest such group. */
export function stackOf(d: Draft): Stack | null {
  const groups = new Map<number, string[]>();
  for (const f of d.topFrames()) {
    const b = d.box(f);
    if (b.x >= FAR) continue;
    if (b.w < BAR_MIN_W * 0.55 || b.w < b.h * 1.2) continue;
    const x = [...groups.keys()].find((k) => Math.abs(k - b.x) <= 2) ?? b.x;
    const list = groups.get(x);
    if (list) list.push(f); else groups.set(x, [f]);
  }
  let best: Stack | null = null;
  for (const [x, list] of groups) {
    const frames = list.sort((a, b) => d.box(a).y - d.box(b).y);
    // One frame alone is a bar only when it has a bar's width.
    if (frames.length === 1 && d.box(frames[0]!).w < BAR_MIN_W) continue;
    if (best && (frames.length < best.frames.length
      || (frames.length === best.frames.length && d.box(frames[0]!).y >= d.box(best.frames[0]!).y))) continue;
    best = { x, w: commonWidth(d, frames), frames };
  }
  return best;
}

function commonWidth(d: Draft, frames: readonly string[]): number {
  const count = new Map<number, number>();
  for (const f of frames) { const w = d.box(f).w; count.set(w, (count.get(w) ?? 0) + 1); }
  return [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]![0];
}

/** Where a first bar `w` wide goes: under the windows, as high and as far left as there is room. */
export function areaFor(d: Draft, w: number, h: number, obstacles: readonly Obstacle[]): Point {
  const wins = d.windows.map((x) => x.box);
  if (!wins.length) {
    const all = boundsOf([...obstacles.map((o) => o.box)]);
    const x = all ? all.x : 0;
    return { x, y: clearBelow({ x, y: all ? all.y : 0, w, h }, obstacles) };
  }
  const left = Math.min(...wins.map((b) => b.x));
  const top = Math.min(...wins.map((b) => b.y));
  let best: (Point & { cost: number }) | null = null;
  for (const x of [...new Set(wins.map((b) => b.x))].sort((a, b) => a - b)) {
    const under = wins.filter((b) => near({ x, y: b.y, w, h: 1 }, b));
    const from = Math.max(top, ...under.map((b) => b.y + b.h + WINDOW_GAP));
    const y = clearBelow({ x, y: from, w, h }, obstacles);
    // Far to the right is as far away as far down is.
    const cost = y + (x - left) / 2;
    if (!best || cost < best.cost) best = { x, y, cost };
  }
  return { x: best!.x, y: best!.y };
}

/** Under the Habits window, in the window's order. Returns the ids that have no window to stand under. */
export function placeHabits(d: Draft, ids: readonly string[], ignore: ReadonlySet<string>): string[] {
  const win = d.windows.find((w) => w.kind === 'habit')?.box;
  if (!win) return [...ids];
  const x = win.x + (win.w - CARD_W) / 2;
  const left = new Set([...ignore, ...ids]);
  let y = win.y + win.h + WINDOW_GAP;
  for (const id of ids) {
    const b = d.box(id);
    y = clearBelow({ ...b, x, y }, d.obstacles(left));
    d.place(id, x, y);
    left.delete(id);
    y += b.h + HABIT_GAP;
  }
  return [];
}

// ── What is in a frame ───────────────────────────────────────────────────────

export interface Inside {
  /** The cards, relative to the frame's corner. */
  cards: Flow;
  /** Where its cards start (under a heading the person wrote there). */
  top: number;
  needW: number;
}

/** Cards of a frame in the order they are read; events by date. */
export function cardsIn(d: Draft, frame: string, dateOf?: (id: string) => string | null): string[] {
  const ids = readingOrder(d.members(frame).filter((id) => d.items.get(id)!.kind === 'card'), (id) => d.box(id));
  return byDate(ids, dateOf);
}

/** A row of nothing but events goes by date. Anything else keeps its order. */
export function byDate(ids: readonly string[], dateOf?: (id: string) => string | null): string[] {
  if (!dateOf || ids.length < 2) return [...ids];
  const dates = new Map(ids.map((id) => [id, dateOf(id)]));
  if ([...dates.values()].some((v) => v === null)) return [...ids];
  return [...ids].sort((a, b) => (dates.get(a)! < dates.get(b)! ? -1 : dates.get(a)! > dates.get(b)! ? 1 : 0));
}

/** Past this many columns a step is not sent after another topic's: the bar would be mostly empty. */
const FLOOR_MOST = 6;

/**
 * Steps of a frame that wait for a step of another one stand to the right of
 * it, so the line between the two topics runs on and not back across both
 * (left to right is time, also from one bar to the next).
 */
function floorsOf(d: Draft, order: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  const own = new Set(order);
  const across = d.wires.filter(([a, b]) => own.has(b) && !own.has(a) && d.parent.has(a));
  if (!across.length) return out;
  const before = new Map<string, string[]>();
  for (const [a, b] of d.wires) before.set(b, [...(before.get(b) ?? []), a]);
  const seen = new Map<string, number>();
  // The wires have no circles (Draft), so this ends.
  const column = (id: string): number => {
    const hit = seen.get(id);
    if (hit !== undefined) return hit;
    const c = Math.max(-1, ...(before.get(id) ?? []).map(column)) + 1;
    seen.set(id, c);
    return c;
  };
  for (const [a, b] of across) {
    const c = column(a) + 1;
    if (c <= FLOOR_MOST) out.set(b, Math.max(out.get(b) ?? 0, c));
  }
  return out;
}

/** How the cards would stand in a frame `width` wide, with `free` left at its right end. */
export function inside(d: Draft, frame: string, order: readonly string[], width: number, free: number): Inside {
  const f = d.box(frame);
  const top = headingBottom(d, frame, f);
  const groups = groupsOf(order.map((id) => ({ id, w: d.box(id).w, h: d.box(id).h })), d.wires, d.rank, floorsOf(d, order));
  const cards = flow(groups, Math.max(CARD_W, width - 2 * FRAME_PAD - free));
  return { cards, top, needW: cards.w + 2 * FRAME_PAD };
}

/** A heading (text above every card) keeps its place, and the cards start under it. */
function headingBottom(d: Draft, frame: string, f: Box): number {
  const members = d.members(frame);
  // Cards on their way into the frame are not in it yet.
  const cards = members.filter((id) => d.items.get(id)!.kind === 'card').map((id) => d.box(id)).filter((b) => centreIn(f, b));
  const first = Math.min(...cards.map((b) => b.y));
  let top = FRAME_HEAD;
  if (!cards.length) return top;
  for (const id of members) {
    const i = d.items.get(id)!;
    const b = d.box(id);
    if (i.node?.kind !== 'text' || b.y < f.y || b.y + b.h > first) continue;
    top = Math.max(top, b.y + b.h - f.y + 16);
  }
  return top;
}

/**
 * Sets a frame's cards and gives it its size (its place stays). Notes, pictures
 * and drawings keep their place in it, unless a card now stands there: those go
 * to the free room at the right, or under the cards.
 */
export function setFrame(d: Draft, frame: string, order: readonly string[], width: number, plan: Inside): void {
  const f = d.box(frame);
  for (const [id, p] of plan.cards.at) {
    d.place(id, f.x + FRAME_PAD + p.x, f.y + plan.top + p.y);
    d.setParent(id, frame);
  }
  const placed: Box[] = order.map((id) => d.box(id));
  const right = f.x + width - FRAME_PAD;
  const things = readingOrder(d.members(frame).filter((id) => d.items.get(id)!.kind !== 'card'), (id) => d.box(id));
  const covered: string[] = [];
  for (const id of things) {
    const b = d.box(id);
    const free = !placed.some((p) => near(b, p, 8)) && b.x >= f.x && b.y >= f.y && b.x + b.w <= right + FRAME_PAD;
    if (free) placed.push(b); else covered.push(id);
  }
  for (const id of covered) {
    const b = d.box(id);
    const to = spotIn(placed, { ...b, x: f.x + FRAME_PAD, y: f.y + FRAME_HEAD }, right, CARD_GAP);
    d.shift(id, to.x - b.x, to.y - b.y);
    placed.push(d.box(id));
  }
  const all = boundsOf(placed);
  d.size(frame, Math.max(width, all ? all.x + all.w + FRAME_PAD - f.x : 0), Math.max(BAR_ROW_H, all ? all.y + all.h + FRAME_PAD - f.y : 0));
  d.touch(frame);
}

/** The first free spot from `want` on: along its row, then under what is there. */
export function spotIn(taken: readonly Box[], want: Box, right: number, gap: number): Point {
  const ys = [want.y, ...taken.map((b) => b.y + b.h + ROW_GAP).filter((y) => y > want.y)].sort((a, b) => a - b);
  for (const y of ys) {
    const row = taken.filter((b) => near({ ...want, y, x: b.x, w: b.w }, b, 0, 0.5));
    for (const x of [want.x, ...row.map((b) => b.x + b.w + gap)].sort((a, b) => a - b)) {
      if (x < want.x || (x + want.w > right && x > want.x)) continue;
      if (!taken.some((b) => near({ ...want, x, y }, b, gap, 8))) return { x, y };
    }
  }
  const bottom = Math.max(want.y, ...taken.map((b) => b.y + b.h + ROW_GAP));
  return { x: want.x, y: bottom };
}

// ── Places ───────────────────────────────────────────────────────────────────

/**
 * A frame after its size changed: it stays where it is when only things below
 * it are in the way (they make room, room.ts). When something beside it or a
 * window is, it goes down, whole, to the next place that holds it.
 */
export function settleFrame(d: Draft, frame: string, was: Box): void {
  if (d.parent.has(frame)) return;
  const bottom = was.y + was.h;
  const b = d.box(frame);
  d.shift(frame, 0, clearBelow(b, besides(d, frame, was)) - b.y);
  makeWay(d, d.box(frame), bottom, new Set([frame]));
}

/** What a frame cannot push: the windows, and whatever is not below it. */
export function besides(d: Draft, frame: string, was: Box): Obstacle[] {
  const below = new Set([frame]);
  for (const i of d.items.values()) if (!d.parent.has(i.id) && d.box(i.id).y >= was.y + was.h) below.add(i.id);
  return d.obstacles(below);
}

/** Every bar as wide as the widest, when that pushes nothing. */
export function shareWidth(d: Draft, frames: readonly string[], later: ReadonlySet<string> = new Set()): void {
  const w = Math.max(0, ...frames.map((f) => d.box(f).w));
  const fits = frames.every((f) => isClear({ ...d.box(f), w }, d.obstacles(new Set([...frames, ...later]))));
  if (fits) for (const f of frames) d.size(f, w, d.box(f).h);
}

/**
 * Puts frames under each other as bars, each already holding its cards' order.
 */
export function placeBars(
  d: Draft,
  frames: readonly string[],
  where: { x: number; y: number; w: number },
  orderOf: (frame: string) => string[],
  /** Other things that have no place yet. */
  later: ReadonlySet<string> = new Set(),
): void {
  const left = new Set([...frames, ...later]);
  let y = where.y;
  for (const f of frames) {
    const order = orderOf(f);
    d.shift(f, where.x - d.box(f).x, y - d.box(f).y);
    const at = (width: number): { plan: Inside; box: Box } => {
      const plan = inside(d, f, order, width, BAR_FREE);
      const w = Math.max(width, plan.needW);
      return { plan, box: { x: where.x, y, w, h: Math.max(BAR_ROW_H, plan.top + plan.cards.h + FRAME_PAD) } };
    };
    const least = at(where.w);
    const roomy = { ...least.box, w: Math.max(where.w, least.plan.needW + BAR_FREE) };
    const obstacles = d.obstacles(left);
    // Free room at its end, unless that is what sends it further down.
    const box = clearBelow(roomy, obstacles) <= clearBelow(least.box, obstacles) ? roomy : least.box;
    setFrame(d, f, order, box.w, least.plan);
    const now = d.box(f);
    d.shift(f, 0, clearBelow(now, obstacles) - now.y);
    left.delete(f);
    y = d.box(f).y + d.box(f).h + BAR_GAP;
  }
  shareWidth(d, frames, later);
}
