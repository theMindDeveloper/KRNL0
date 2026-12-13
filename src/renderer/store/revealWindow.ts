// Bring a window (a mother: the Terminal, Health, …) into view, the way its
// top-bar toggle does, before anything points the camera at it or types into it.
//
// Owner, 2026-12-13: "When you click on the Claude Code terminal thing and the
// terminal is not showing, it just moves the camera to a terminal that is not
// even on the canvas." A hidden window is not drawn: the camera went to its
// stored spot, where there is nothing. So:
//   1. If it is hidden, show it through the layout (My layout's split tree is
//      the one truth, Decision 70; Free reads the same flag), like its toggle.
//   2. If it still can't be shown (Easy has no Terminal, the web app neither,
//      or the layout refuses it), say so: nothing moves.
//   3. On the Free canvas, centre it only once it is drawn.

import type { Board, Node } from '../../shared/types';
import { contains, isWindow } from '../../shared/splitLayout';
import { isStationHidden } from '../components/Station/stationVisibility';
import { useBoardStore } from './boardStore';
import { changeSplit, showWindowFitting, splitOf } from './splitLayout';
import { focusNode } from './scheduleActions';

export type RevealResult = { ok: true; id: string } | { ok: false; message: string };

/** Is this window shown in the board's current layout? */
export function windowShown(board: Board, node: Node): boolean {
  if (isStationHidden(node)) return false;
  if (board.layoutMode === 'station' && isWindow(node.kind)) return contains(splitOf(board).tree, node.kind);
  return true;
}

/** Centre a window on the Free canvas once it is drawn (a moment after it is shown). */
export function focusWhenDrawn(nodeId: string, tries = 40): void {
  const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(nodeId) : nodeId;
  const drawn = typeof document !== 'undefined' && !!document.querySelector(`.react-flow__node[data-id="${esc}"]`);
  if (drawn || tries <= 0) { if (drawn) focusNode(nodeId); return; }
  window.setTimeout(() => focusWhenDrawn(nodeId, tries - 1), 50);
}

/**
 * Show the first window of `kind`, then (on the Free canvas, `focus`) centre it
 * once it is drawn. `name` is how it is called in the line said when it can't be shown.
 */
export function revealWindow(kind: string, name: string, focus = true): RevealResult {
  const board = useBoardStore.getState().board;
  const node = board?.nodes.find((n) => n.kind === kind && n.isMother);
  if (!board || !node) return { ok: false, message: `There is no ${name} on this board.` };
  if (!windowShown(board, node) && isWindow(kind)) {
    // The toggle's own action: put it back in the layout (also clears the hidden flag).
    changeSplit((l) => (contains(l.tree, kind) ? l : showWindowFitting(l, kind)), { force: true });
  }
  const after = useBoardStore.getState().board;
  const nodeAfter = after?.nodes.find((n) => n.id === node.id);
  if (!after || !nodeAfter || !windowShown(after, nodeAfter)) {
    return { ok: false, message: `The ${name} can't be shown here.` };
  }
  if (focus && after.layoutMode !== 'station') focusWhenDrawn(node.id);
  return { ok: true, id: node.id };
}
