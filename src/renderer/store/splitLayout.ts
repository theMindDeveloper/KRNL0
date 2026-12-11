// Decision 70 — My layout's split tree in the store: read it (carried over from
// the old two-row layout when the board has none yet) and save a changed one.
// The tree is the one truth of where windows are and which are shown; each
// mother's `stationHidden` and the canvas's `canvasHidden` are kept in step on
// save, so code that still asks "is this window hidden?" answers the same.

import { useMemo } from 'react';
import { useBoardStore } from './boardStore';
import { saveBoard } from './eventLog';
import { splitLayoutOf, withPreset, type OldPlace } from '../../shared/stationLayouts';
import { contains, insertBeside, isWindow, removeWindow, showWindow, windowsIn, type LayoutWindow, type Side, type SplitLayout } from '../../shared/splitLayout';
import { fitsNoWorse, shortfallOf, splitAreaSize } from '../components/Station/minSize';
import type { Board, MotherNodeConfig } from '../../shared/types';
import { IS_WEB } from '../platform';

/** The mother windows' old places, for carrying an old layout over. */
export function placesOf(board: Board | null): OldPlace[] {
  return (board?.nodes ?? [])
    .filter((n) => n.isMother)
    .map((n) => {
      const cfg = (n.config ?? {}) as MotherNodeConfig;
      return { kind: n.kind, slot: cfg.stationSlot, hidden: cfg.stationHidden ?? n.kind === 'term' };
    });
}

/** My layout as saved, or carried over, or the default. */
export function splitOf(board: Board | null): SplitLayout {
  return splitLayoutOf(board?.layoutGeometry?.station, placesOf(board));
}

/** The windows this app cannot show (the website has no terminal, Decision 51). */
export function unavailable(w: LayoutWindow): boolean {
  return IS_WEB && w === 'term';
}

/** The tree as drawn here: without windows this app cannot show (never saved like this). */
export function drawnTree(layout: SplitLayout): SplitLayout['tree'] {
  let tree = layout.tree;
  for (const w of ['term'] as const) if (unavailable(w) && contains(tree, w)) tree = removeWindow(tree, w).tree;
  return tree;
}

/** The layout, re-read only when the geometry or the mothers change (a stable object for React). */
export function useSplit(): SplitLayout {
  const geo = useBoardStore((s) => s.board?.layoutGeometry?.station);
  const nodes = useBoardStore((s) => s.board?.nodes);
  return useMemo(() => splitLayoutOf(geo, placesOf(nodes ? ({ nodes } as Board) : null)), [geo, nodes]);
}

/** Saves a changed layout (and keeps the old hidden flags in step). */
export function saveSplit(next: SplitLayout): void {
  const { board, setLayoutGeometry, updateNode } = useBoardStore.getState();
  if (!board) return;
  for (const n of board.nodes) {
    if (!n.isMother || !isWindow(n.kind)) continue;
    const cfg = (n.config ?? {}) as MotherNodeConfig & Record<string, unknown>;
    const hidden = !contains(next.tree, n.kind);
    if ((cfg.stationHidden ?? n.kind === 'term') !== hidden) updateNode(n.id, { config: { ...cfg, stationHidden: hidden } });
  }
  const geo = useBoardStore.getState().board?.layoutGeometry?.station;
  setLayoutGeometry({
    ...useBoardStore.getState().board?.layoutGeometry,
    station: { ...withPreset(geo, 'classic'), canvasHidden: !contains(next.tree, 'canvas'), split: next },
  });
  const saved = useBoardStore.getState().board;
  if (saved) void saveBoard(saved);
}

/**
 * Changes the layout with one of the model's functions and saves it. A change
 * that would squeeze windows under their good minimum (Station/minSize.ts) is
 * refused, unless `force` (a reset); returns whether it was made.
 */
export function changeSplit(fn: (l: SplitLayout) => SplitLayout, opts?: { force?: boolean }): boolean {
  const board = useBoardStore.getState().board;
  if (!board) return false;
  const before = splitOf(board);
  const after = fn(before);
  if (after === before) return false;
  if (!opts?.force && !fitsNoWorse(drawnTree(before), drawnTree(after), splitAreaSize())) return false;
  saveSplit(after);
  return true;
}

/** Would this change keep every window at its minimum (or no worse than now)? For drop previews. */
export function changeFits(fn: (l: SplitLayout) => SplitLayout): boolean {
  const board = useBoardStore.getState().board;
  if (!board) return true;
  const before = splitOf(board);
  return fitsNoWorse(drawnTree(before), drawnTree(fn(before)), splitAreaSize());
}

/**
 * Shows a hidden window where it fits (owner, 2026-12-11): its old place first,
 * else beside the window and on the side that leaves every window at its
 * minimum, else wherever it is squeezed least.
 */
export function showWindowFitting(layout: SplitLayout, w: LayoutWindow): SplitLayout {
  const area = splitAreaSize();
  const first = showWindow(layout, w);
  if (!area || shortfallOf(first.tree, area.width, area.height) === 0) return first;
  let best = first;
  let bestShort = shortfallOf(first.tree, area.width, area.height);
  for (const near of windowsIn(layout.tree)) {
    for (const side of ['right', 'bottom', 'left', 'top'] as Side[]) {
      const tree = insertBeside(layout.tree, w, near, side);
      const short = shortfallOf(tree, area.width, area.height);
      if (short < bestShort) { best = { ...first, tree }; bestShort = short; }
      if (short === 0) return best;
    }
  }
  return best;
}
