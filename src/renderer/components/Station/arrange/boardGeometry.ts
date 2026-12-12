// The layout maker's board, as numbers (Decision 73, layout-maker F5–F6).
//
// `rectsOf` lays a layout out in a box the way the Station does (shares, 9 px
// gaps scaled to the board), so the board is drawn from it and its windows can
// glide between layouts (each card keyed by its window, moved with CSS).
// `targetsOf` lists every place a carried window may go on that board, each
// with the box the pointer must be in and the layout it makes; only places the
// gate allows are listed (two rows at most, room on this screen). Measured once
// when a drag starts: nothing is read from the page while the pointer moves.

import { contains, hideWindow, isLeaf, moveBeside, removeWindow, swapWindows, windowsIn, type Item, type LayoutWindow, type SplitLayout } from '../../../../shared/splitLayout';
import { layoutGate, placeInRow, placesOf, rowsOf } from '../../../../shared/layoutShape';
import type { Size } from '../../../../shared/windowSizes';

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

export type TargetKind = 'slot' | 'stack' | 'swap' | 'row' | 'tray';

export interface Target {
  /** Stable while the drag lasts (the board re-renders only when it changes). */
  key: string;
  kind: TargetKind;
  /** Where the pointer must be, in board coordinates (the tray: page coordinates). */
  hit: Box;
  /** The draft after letting go here. */
  next: SplitLayout;
  /** A short label for screen readers. */
  label: string;
}

const inBox = (b: Box, x: number, y: number): boolean => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const union = (a: Box, b: Box): Box => { const x = Math.min(a.x, b.x); const y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };

/** `w` (shown or hidden) in `target`'s place; `target` goes to the hidden list. */
export function replaceWindow(layout: SplitLayout, w: LayoutWindow, target: LayoutWindow): SplitLayout {
  if (contains(layout.tree, w)) return swapWindows(layout, w, target);
  const swap = (it: Item): Item => (isLeaf(it) ? (it.window === target ? { window: w } : it) : { dir: it.dir, parts: it.parts.map((p) => ({ share: p.share, item: swap(p.item) })) });
  const { [w]: _gone, ...hidden } = layout.hidden;
  return { tree: layout.tree ? swap(layout.tree) : { window: w }, hidden: { ...hidden, [target]: { near: w, side: 'right' } } };
}

export interface TargetsInput {
  /** The draft as it is (the carried window still in it when it came from the board). */
  draft: SplitLayout;
  carried: LayoutWindow;
  /** The board's box (board coordinates, 0,0 at its top left). */
  board: Box;
  gap: number;
  /** The real Station's size, for the room check; null skips it. */
  area: Size | null;
}

/** Every allowed place for `carried` on the board. */
export function targetsOf({ draft, carried, board, gap, area }: TargetsInput): Target[] {
  const fromBoard = contains(draft.tree, carried);
  // The board without the carried window: the places are measured on it.
  const base: SplitLayout = fromBoard ? { tree: removeWindow(draft.tree, carried).tree, hidden: draft.hidden } : draft;
  const rects = rectsOf(base.tree, board, gap);
  const rows = rowsOf(base.tree);
  const out: Target[] = [];
  const add = (t: Omit<Target, 'next'>, next: SplitLayout): void => {
    if (next === draft) return;
    if (!layoutGate(draft.tree, next.tree, area).ok) return;
    out.push({ ...t, next });
  };

  // An empty board: anywhere makes the first row.
  if (!base.tree) {
    add({ key: 'row-0', kind: 'row', hit: board, label: 'The first row' }, placeInRow(base, carried, 0, 0));
    return out;
  }

  // A new row along the board's top or bottom edge (when there is one row).
  const band = Math.max(18, board.h * 0.14);
  if (rows.length < 2) {
    add({ key: 'row-top', kind: 'row', hit: { x: board.x, y: board.y - 12, w: board.w, h: band + 12 }, label: 'A new row on top' }, placeInRow(base, carried, -1, 0));
    add({ key: 'row-bottom', kind: 'row', hit: { x: board.x, y: board.y + board.h - band, w: board.w, h: band + 12 }, label: 'A new row at the bottom' }, placeInRow(base, carried, rows.length, 0));
  }

  rows.forEach((row, ri) => {
    const places = placesOf(row);
    places.forEach((place, pi) => {
      const ws = windowsIn(place);
      const pr = ws.map((w) => rects.get(w)!).reduce(union);
      // A third of the place on each side adds beside it; only the centre swaps.
      const side = pr.w * 0.34;
      // Left / right of a place: a new place in the row there.
      add({ key: `slot-${ri}-${pi}`, kind: 'slot', hit: { x: pr.x, y: pr.y, w: side, h: pr.h }, label: `In the row, before the ${ws[0]}` }, placeInRow(base, carried, ri, pi));
      add({ key: `slot-${ri}-${pi + 1}`, kind: 'slot', hit: { x: pr.x + pr.w - side, y: pr.y, w: side, h: pr.h }, label: `In the row, after the ${ws[ws.length - 1]}` }, placeInRow(base, carried, ri, pi + 1));
      // Each window of the place: above / below it (a stack), or its middle (swap).
      for (const w of ws) {
        const r = rects.get(w)!;
        const inner = { x: r.x + side, w: Math.max(0, r.w - 2 * side) };
        const edge = r.h * 0.3;
        add({ key: `stack-${w}-top`, kind: 'stack', hit: { x: inner.x, y: r.y, w: inner.w, h: edge }, label: `Above the ${w}` }, moveBeside(base, carried, w, 'top'));
        add({ key: `stack-${w}-bottom`, kind: 'stack', hit: { x: inner.x, y: r.y + r.h - edge, w: inner.w, h: edge }, label: `Below the ${w}` }, moveBeside(base, carried, w, 'bottom'));
        add({ key: `swap-${w}`, kind: 'swap', hit: { x: inner.x, y: r.y + edge, w: inner.w, h: Math.max(0, r.h - 2 * edge) }, label: fromBoard ? `Swap with the ${w}` : `In place of the ${w}` }, replaceWindow(draft, carried, w));
      }
    });
  });
  return out;
}

/** The target under a point (board coordinates): new rows first, then the tightest box. */
export function targetAt(targets: readonly Target[], x: number, y: number): Target | null {
  let best: Target | null = null;
  for (const t of targets) {
    if (!inBox(t.hit, x, y)) continue;
    if (t.kind === 'row') return t;
    if (!best || t.hit.w * t.hit.h < best.hit.w * best.hit.h) best = t;
  }
  return best;
}

/** The draft with `w` hidden (dragged onto the list of windows). */
export const hideIn = (draft: SplitLayout, w: LayoutWindow): SplitLayout => hideWindow(draft, w);
