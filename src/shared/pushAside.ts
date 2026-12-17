// Nothing is left under a window (owner: cards under a small window "all overlap
// with the calendar" when it swaps in). After a swap, a resize, a window being
// shown or a layout change, whatever a window now covers is pushed out from
// under it. Windows never move.
//
// - Covered items and the ones packed beside them move as one block, so their
//   arrangement stays, by the shortest distance that reaches clear space.
// - A frame and its contents are one item.
// - Each board (Decision 80) is cleared at its own spots.
//
// Pure: the board store calls it inside the change that moved the window, so one
// undo step restores both.

import { isEverywhere, nodesOn, withPositionOn, DEFAULT_CANVAS_ID, type CanvasMeta } from './canvas';
import { boxOf, drawnMotherBoxes, MIN_GAP, PLACE_GAP, type Box, type PlaceNode } from './spawnPlace';

/** Items closer than this belong to the same arrangement and move together
 *  (above the widest spacing tasks were ever spawned with: 140 between two rows
 *  on boards from before the arrange engine). */
export const LINK_GAP = 150;

type Item = PlaceNode & { position: { x: number; y: number }; canvasId?: string; shownOn?: Record<string, { x: number; y: number }> };

interface Unit { ids: string[]; boxes: Box[] }

const overlaps = (a: Box, b: Box, gap = 0): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const inside = (a: Box, b: Box): boolean => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

/** A frame with everything in it is one unit; every other node is its own. */
function unitsOf(items: readonly Item[]): Unit[] {
  const parent = new Map<string, string>(items.map((n) => [n.id, n.id]));
  const root = (id: string): string => {
    let r = id;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(id, r);
    return r;
  };
  const boxes = new Map(items.map((n) => [n.id, boxOf(n)]));
  for (const f of items) {
    if (f.kind !== 'frame') continue;
    const listed = (f.state as { childIds?: unknown } | undefined)?.childIds;
    const children = new Set(Array.isArray(listed) ? (listed as string[]) : []);
    for (const n of items) {
      if (n.id !== f.id && (children.has(n.id) || inside(boxes.get(n.id)!, boxes.get(f.id)!))) parent.set(root(n.id), root(f.id));
    }
  }
  const out = new Map<string, Unit>();
  for (const n of items) {
    const key = root(n.id);
    const unit = out.get(key) ?? { ids: [], boxes: [] };
    unit.ids.push(n.id);
    unit.boxes.push(boxes.get(n.id)!);
    out.set(key, unit);
  }
  return [...out.values()];
}

/** The shortest move that takes every box clear of every obstacle. */
export function shortestPush(boxes: readonly Box[], obstacles: ReadonlyArray<Box & { gap: number }>): { x: number; y: number } {
  // Each box against each obstacle forbids one open rectangle of moves.
  const no: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
  for (const b of boxes) {
    for (const o of obstacles) {
      no.push({ x0: o.x - o.gap - b.w - b.x, x1: o.x + o.w + o.gap - b.x, y0: o.y - o.gap - b.h - b.y, y1: o.y + o.h + o.gap - b.y });
    }
  }
  // The nearest allowed move lies on an edge of those rectangles (or is zero).
  const xs = [...new Set([0, ...no.flatMap((r) => [r.x0, r.x1])])].sort((a, b) => Math.abs(a) - Math.abs(b) || b - a);
  no.sort((a, b) => a.y0 - b.y0);
  let best = { x: 0, y: 0 };
  let bestDist = Infinity;
  for (const x of xs) {
    if (Math.abs(x) >= bestDist) break;
    let lo = -Infinity;
    let hi = -Infinity;
    let y = 0;
    const settle = (): void => { if (lo < 0 && hi > 0) y = hi <= -lo ? hi : lo; };
    for (const r of no) {
      if (!(r.x0 < x && x < r.x1)) continue;
      if (r.y0 < hi) hi = Math.max(hi, r.y1);
      else { settle(); lo = r.y0; hi = r.y1; }
    }
    settle();
    const dist = Math.hypot(x, y);
    if (dist < bestDist) { bestDist = dist; best = { x, y }; }
  }
  return best;
}

/**
 * The board's nodes with nothing under a drawn window. Returns the same array
 * when nothing had to move.
 */
export function pushItemsOffWindows<T extends PlaceNode>(
  board: { nodes: readonly T[]; canvases?: CanvasMeta[] },
  isHidden?: (n: PlaceNode) => boolean,
): readonly T[] {
  const windows = drawnMotherBoxes(board.nodes, isHidden);
  if (windows.length === 0) return board.nodes;
  let nodes = board.nodes as unknown as Item[];
  const canvasIds = board.canvases?.length ? board.canvases.map((c) => c.id) : [DEFAULT_CANVAS_ID];
  let changed = false;

  for (const canvasId of canvasIds) {
    // What is drawn on this board: not the windows, not their pure data.
    const items = nodesOn(nodes, canvasId).filter((n) => !n.isMother && !isEverywhere(n) && n.position);
    const units = unitsOf(items);
    const covered = units.filter((u) => u.boxes.some((b) => windows.some((w) => overlaps(b, w))));
    if (covered.length === 0) continue;

    const taken = new Set<Unit>();
    const moves = new Map<string, { x: number; y: number }>();
    for (const first of covered) {
      if (taken.has(first)) continue;
      // The arrangement it belongs to.
      const group = [first];
      taken.add(first);
      for (let i = 0; i < group.length; i++) {
        for (const u of units) {
          if (taken.has(u) || !u.boxes.some((b) => group[i]!.boxes.some((g) => overlaps(b, g, LINK_GAP)))) continue;
          taken.add(u);
          group.push(u);
        }
      }
      const obstacles = [
        ...windows.map((w) => ({ ...w, gap: PLACE_GAP })),
        ...units.filter((u) => !group.includes(u)).flatMap((u) => u.boxes.map((b) => ({ ...b, gap: MIN_GAP }))),
      ];
      const d = shortestPush(group.flatMap((u) => u.boxes), obstacles);
      if (!d.x && !d.y) continue;
      for (const u of group) {
        // Later blocks see where this one now is.
        u.boxes = u.boxes.map((b) => ({ ...b, x: b.x + d.x, y: b.y + d.y }));
        u.ids.forEach((id, i) => moves.set(id, { x: u.boxes[i]!.x, y: u.boxes[i]!.y }));
      }
    }
    if (moves.size === 0) continue;
    changed = true;
    nodes = nodes.map((n) => { const to = moves.get(n.id); return to ? withPositionOn(n, canvasId, to) : n; });
  }
  return changed ? (nodes as unknown as T[]) : board.nodes;
}
