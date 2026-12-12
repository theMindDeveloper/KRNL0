// Decision 74 — a task or habit card can be on several boards. The menu rows
// for that: "Show on <board>" for each board it is not on, and "Remove from
// this board" while it is on another board too. Shared by the task card and
// the habit card menus, and by the Todo list's "Show card here".

import { useBoardStore } from '../../store/boardStore';
import { activeCanvasOf, boardsOfCard, isCard, isOnCanvas, positionOn } from '../../../shared/canvas';

export interface CardBoardRow {
  label: string;
  hint?: string;
  testId: string;
  kind: 'show' | 'remove';
  onSelect: () => void;
}

/** The board rows for a card's menu; empty when there is only one board. */
export function cardBoardRows(nodeId: string): CardBoardRow[] {
  const board = useBoardStore.getState().board;
  if (!board) return [];
  const node = board.nodes.find((n) => n.id === nodeId);
  const canvases = board.canvases ?? [];
  if (!node || !isCard(node) || canvases.length < 2) return [];
  const active = activeCanvasOf(board);
  // The same spot as here: the view is the same on every board.
  const here = positionOn(node, active);
  const rows: CardBoardRow[] = canvases
    .filter((c) => !isOnCanvas(node, c.id))
    .map((c) => ({
      label: `Show on ${c.name}`,
      testId: `card-show-on-${c.id}`,
      kind: 'show' as const,
      onSelect: () => { useBoardStore.getState().showCardOn(nodeId, c.id, here); },
    }));
  const on = boardsOfCard(node);
  if (on.length > 1 && on.includes(active)) {
    const others = on.filter((c) => c !== active).map((id) => canvases.find((c) => c.id === id)?.name ?? '').filter(Boolean);
    rows.push({
      label: 'Remove from this board',
      hint: `stays on ${others.join(', ')}`,
      testId: 'card-remove-here',
      kind: 'remove',
      onSelect: () => { useBoardStore.getState().hideCardFrom(nodeId, active); },
    });
  }
  return rows;
}

/** A task's card is not on the open board: put it here, near the middle of the view. */
export function showCardHere(nodeId: string, at: { x: number; y: number }): void {
  const s = useBoardStore.getState();
  if (!s.board) return;
  s.showCardOn(nodeId, activeCanvasOf(s.board), at);
}

/** Is this task's card on the open board? */
export function cardIsHere(nodeId: string): boolean {
  const board = useBoardStore.getState().board;
  const node = board?.nodes.find((n) => n.id === nodeId);
  return !!board && !!node && isOnCanvas(node, activeCanvasOf(board));
}
