// The CLI's way to the arrange engine: one new card in its place, with no
// window open (Decision 86).

import { finishedCardIds } from '../shared/finishedCards';
import { placeNew, roomWords, type ABoard, type ANode, type ArrangeOpts, type Place } from '../shared/arrange';

/** Finished cards that have left the board are not in the way. Which ones is this device's setting; here the default rule. */
export function arrangeOpts(board: unknown): ArrangeOpts {
  return { hidden: finishedCardIds(board as Parameters<typeof finishedCardIds>[0], 'overnight', Date.now()) };
}

/** Puts `node` on the board (in place). Returns what had to make room, in words, with a space in front. */
export function placeOn(board: { nodes: unknown[] }, node: unknown, place: Place): string {
  const r = placeNew(board as unknown as ABoard, node as ANode, place, arrangeOpts(board));
  board.nodes = r.board.nodes;
  const said = roomWords(r.room);
  return said ? ` ${said}` : '';
}
