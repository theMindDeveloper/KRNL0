// Decision 70 — My layout's split tree in the store: read it (carried over from
// the old two-row layout when the board has none yet) and save a changed one.
// The tree is the one truth of where windows are and which are shown; each
// mother's `stationHidden` and the canvas's `canvasHidden` are kept in step on
// save, so code that still asks "is this window hidden?" answers the same.

import { useMemo } from 'react';
import { useBoardStore } from './boardStore';
import { saveBoard } from './eventLog';
import { splitLayoutOf, withPreset, type OldPlace } from '../../shared/stationLayouts';
import { contains, isWindow, removeWindow, type LayoutWindow, type SplitLayout } from '../../shared/splitLayout';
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

/** Changes the layout with one of the model's functions and saves it. */
export function changeSplit(fn: (l: SplitLayout) => SplitLayout): void {
  const board = useBoardStore.getState().board;
  if (!board) return;
  const before = splitOf(board);
  const after = fn(before);
  if (after !== before) saveSplit(after);
}
