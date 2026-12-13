// Arranging My layout, as numbers (Decision 79, layout-maker F5–F6).
//
// One rule (owner, 2026-12-11): TWO ROWS, windows side by side. Arranging is
// re-ordering, the way apps are moved on a phone's home screen:
//
//  - `boardOf`: the cards of a layout. With one row, the second row is an
//    empty lane under it (always there, so there is nothing to discover).
//  - `planDrop`: a carry's reference, worked out once: the board WITHOUT the
//    carried window, and its lanes (each row, plus the empty lane).
//  - `makePicker`: the pointer picks a lane by its height and a position in it
//    by the cards' middles on the reference board. The answer is the layout
//    with the carried window put there, and the board it makes: the Station
//    draws that board, so the cards part and show the gap at its real size.
//    While the pointer stays inside that gap nothing changes, so the board
//    never flips back and forth.
//
// No halves, no stacks made by a drop, nothing replaced. A row with no room
// (or a screen with no room for a second row) answers with `next: null`.

import { contains, hideWindow, isLeaf, LAYOUT_WINDOWS, windowsIn, type Item, type LayoutWindow, type SplitLayout } from '../../../../shared/splitLayout';
import { layoutGate, placeInRow, placesOf, rowsOf } from '../../../../shared/layoutShape';
import { fitShares, holdMins } from '../../../../shared/layoutFit';
import { SPLIT_GAP, type Size } from '../../../../shared/windowSizes';

export interface Box { x: number; y: number; w: number; h: number }

/** Every window's box in `box`, with `gap` px between parts. */
export function rectsOf(tree: Item | null, box: Box, gap: number): Map<LayoutWindow, Box> {
  const out = new Map<LayoutWindow, Box>();
  const walk = (it: Item, b: Box): void => {
    if (isLeaf(it)) { out.set(it.window, b); return; }
    const along = it.dir === 'row' ? b.w : b.h;
    const room = along - gap * (it.parts.length - 1);
    let at = it.dir === 'row' ? b.x : b.y;
    for (const p of it.parts) {
      const len = room * p.share;
      walk(p.item, it.dir === 'row' ? { x: at, y: b.y, w: len, h: b.h } : { x: b.x, y: at, w: b.w, h: len });
      at += len + gap;
    }
  };
  if (tree) walk(tree, box);
  return out;
}

const inBox = (b: Box, x: number, y: number): boolean => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const grow = (b: Box, d: number): Box => ({ x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d });
const union = (a: Box, b: Box): Box => { const x = Math.min(a.x, b.x); const y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };

/** The empty second row's share of the Station's height (and its least height). */
export const LANE_SHARE = 0.3;
export const LANE_MIN = 150;

export interface ArrangeBoard {
  cards: Map<LayoutWindow, Box>;
  /** The empty place beside a lone window (a first window never fills its row alone). */
  empty: Box | null;
  /** The empty second row (while there is one row). */
  lane: Box | null;
}

/**
 * The arrange board for `draft` on a Station `area` big. `fit`: sized to every
 * window's good minimum (Arrange); off for a quick move, which keeps the sizes
 * the windows have (only a Calendar or Canvas under a quarter is raised).
 */
export function boardOf(draft: SplitLayout, area: Size, fit = true): ArrangeBoard {
  const sized = (t: SplitLayout['tree'], a: Size): SplitLayout['tree'] => (fit ? fitShares(t, a) : holdMins(t, a));
  const full: Box = { x: 0, y: 0, w: area.width, h: area.height };
  if (!draft.tree) return { cards: new Map(), empty: full, lane: null };
  const rows = rowsOf(draft.tree);
  if (rows.length > 1) return { cards: rectsOf(sized(draft.tree, area), full, SPLIT_GAP), empty: null, lane: null };
  const laneH = Math.min(area.height / 2, Math.max(LANE_MIN, area.height * LANE_SHARE));
  const top: Box = { x: 0, y: 0, w: area.width, h: area.height - laneH - SPLIT_GAP };
  const lane: Box = { x: 0, y: area.height - laneH, w: area.width, h: laneH };
  const inner: Size = { width: top.w, height: top.h };
  // One window (or one stack) alone: an empty place beside it, sized like a real window would be.
  if (placesOf(rows[0]!).length === 1) {
    const standIn = LAYOUT_WINDOWS.find((w) => !contains(draft.tree, w) && w !== 'calendar');
    const next = standIn ? placeInRow(draft, standIn, 0, 99) : null;
    if (standIn && next && layoutGate(draft.tree, next.tree, area).ok) {
      const cards = rectsOf(sized(next.tree, inner), top, SPLIT_GAP);
      const empty = cards.get(standIn)!;
      cards.delete(standIn);
      return { cards, empty, lane };
    }
  }
  return { cards: rectsOf(sized(draft.tree, inner), top, SPLIT_GAP), empty: null, lane };
}

export interface DropTarget {
  key: string;
  /** The layout after a drop here; null: no room (nothing changes). */
  next: SplitLayout | null;
  /** The board to draw while the pointer is here: `next`'s, the carried window's card being the gap. */
  board: ArrangeBoard;
  /** The lane the pointer is in (where "no room" is said). */
  lane: Box;
  row: number;
  at: number;
}

interface Lane { row: number; box: Box; middles: number[] }

export interface DropPlan {
  carried: LayoutWindow;
  /** The board without the carried window: drawn while the pointer is over no place. */
  ref: ArrangeBoard;
  lanes: Lane[];
  target: (row: number, at: number) => DropTarget;
}

/** A carry's reference, worked out once when it starts. */
export function planDrop(draft: SplitLayout, carried: LayoutWindow, area: Size, fit = true): DropPlan {
  const base = contains(draft.tree, carried) ? hideWindow(draft, carried) : draft;
  const ref = boardOf(base, area, fit);
  const rows = rowsOf(base.tree);
  const lanes: Lane[] = rows.map((row, ri) => {
    const places = placesOf(row).map((p) => windowsIn(p).map((w) => ref.cards.get(w)!).reduce(union));
    return { row: ri, box: places.reduce(union), middles: places.map((b) => b.x + b.w / 2) };
  });
  if (rows.length === 0) lanes.push({ row: 0, box: { x: 0, y: 0, w: area.width, h: area.height }, middles: [] });
  if (ref.lane) lanes.push({ row: 1, box: ref.lane, middles: [] });

  const made = new Map<string, DropTarget>();
  const target = (row: number, at: number): DropTarget => {
    const key = `${row}-${at}`;
    let t = made.get(key);
    if (!t) {
      const put = placeInRow(base, carried, row, at);
      const ok = layoutGate(draft.tree, put.tree, area).ok;
      t = { key, next: ok ? put : null, board: ok ? boardOf(put, area, fit) : ref, lane: lanes.find((l) => l.row === row)!.box, row, at };
      made.set(key, t);
    }
    return t;
  };
  return { carried, ref, lanes, target };
}

/** How far (px) the pointer must pass a card's middle, or leave the gap, before the board changes. */
export const HOLD = 12;

/**
 * The place under the pointer (Station coordinates), remembering what it had.
 * Outside the Station: null.
 */
export function makePicker(plan: DropPlan): (x: number, y: number, inArea: boolean) => DropTarget | null {
  let cur: DropTarget | null = null;
  return (x, y, inArea) => {
    if (!inArea) { cur = null; return null; }
    // Inside the gap it is making: nothing changes.
    const gap = cur?.next ? cur.board.cards.get(plan.carried) : undefined;
    if (cur && gap && inBox(grow(gap, HOLD), x, y)) return cur;
    // The lane: the nearest one by height.
    let lane = plan.lanes[0]!;
    for (const l of plan.lanes) {
      const d = y < l.box.y ? l.box.y - y : y > l.box.y + l.box.h ? y - (l.box.y + l.box.h) : 0;
      const best = y < lane.box.y ? lane.box.y - y : y > lane.box.y + lane.box.h ? y - (lane.box.y + lane.box.h) : 0;
      if (d < best) lane = l;
    }
    // The position: after every card whose middle the pointer has passed.
    let at = 0;
    for (const m of lane.middles) if (x > m) at++;
    if (cur && cur.row === lane.row && Math.abs(at - cur.at) === 1) {
      const crossed = lane.middles[Math.min(at, cur.at)]!;
      if (Math.abs(x - crossed) < HOLD) at = cur.at;
    }
    cur = plan.target(lane.row, at);
    return cur;
  };
}

