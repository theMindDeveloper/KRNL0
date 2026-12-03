// Decision 70 — where a carried window would land in My layout (split-layout
// F2–F4). The common practice of VS Code's editor groups and browser tab
// docking: the pointer's place decides, no zones are drawn, and a see-through
// preview fills exactly the area the window will take.
//
// Pure: the window rectangles are measured once when the window is picked
// up (nothing reads layout while the pointer moves, NF4).

import type { LayoutWindow, Side } from '../../../shared/splitLayout';

export interface Rect { left: number; top: number; width: number; height: number }

export type Drop =
  | { kind: 'beside'; target: LayoutWindow; side: Side; preview: Rect }
  | { kind: 'swap'; target: LayoutWindow; preview: Rect }
  | { kind: 'edge'; side: Side; preview: Rect };

/** How close (px) to the Station's own edge the pointer must be to offer the whole side (F4). */
export const EDGE_PX = 28;
/** An edge zone of a window is a quarter of its size, at least this many px (NF6). */
export const MIN_ZONE_PX = 44;
/** The share a window dropped on the Station's edge takes (shared/splitLayout insertAtEdge). */
export const EDGE_SHARE = 0.3;

const inside = (r: Rect, x: number, y: number): boolean => x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height;

function half(r: Rect, side: Side): Rect {
  if (side === 'left') return { left: r.left, top: r.top, width: r.width / 2, height: r.height };
  if (side === 'right') return { left: r.left + r.width / 2, top: r.top, width: r.width / 2, height: r.height };
  if (side === 'top') return { left: r.left, top: r.top, width: r.width, height: r.height / 2 };
  return { left: r.left, top: r.top + r.height / 2, width: r.width, height: r.height / 2 };
}

function strip(r: Rect, side: Side, share: number): Rect {
  if (side === 'left') return { left: r.left, top: r.top, width: r.width * share, height: r.height };
  if (side === 'right') return { left: r.left + r.width * (1 - share), top: r.top, width: r.width * share, height: r.height };
  if (side === 'top') return { left: r.left, top: r.top, width: r.width, height: r.height * share };
  return { left: r.left, top: r.top + r.height * (1 - share), width: r.width, height: r.height * share };
}

/** The side of `r` the point is nearest, when it is within that side's zone; else null (the middle). */
export function zoneOf(r: Rect, x: number, y: number): Side | null {
  const zx = Math.max(MIN_ZONE_PX, r.width / 4);
  const zy = Math.max(MIN_ZONE_PX, r.height / 4);
  const d: Array<[Side, number, number]> = [
    ['left', x - r.left, zx], ['right', r.left + r.width - x, zx],
    ['top', y - r.top, zy], ['bottom', r.top + r.height - y, zy],
  ];
  let best: Side | null = null;
  let bestRatio = Infinity;
  for (const [side, dist, zone] of d) {
    const ratio = dist / zone;
    if (dist <= zone && ratio < bestRatio) { best = side; bestRatio = ratio; }
  }
  return best;
}

/**
 * The drop under the pointer: the Station's own edge first (a thin band along
 * it), then the window under the pointer (an edge of it, or its middle). The
 * carried window itself is no target. Null: let go here and it goes back.
 */
export function dropAt(
  area: Rect,
  windows: ReadonlyArray<{ window: LayoutWindow; rect: Rect }>,
  carried: LayoutWindow,
  x: number,
  y: number,
): Drop | null {
  if (!inside(area, x, y)) return null;
  const edges: Array<[Side, number]> = [
    ['left', x - area.left], ['right', area.left + area.width - x], ['top', y - area.top], ['bottom', area.top + area.height - y],
  ];
  const near = edges.filter(([, d]) => d <= EDGE_PX).sort((a, b) => a[1] - b[1])[0];
  if (near && windows.some((w) => w.window !== carried)) return { kind: 'edge', side: near[0], preview: strip(area, near[0], EDGE_SHARE) };
  const hit = windows.find((w) => w.window !== carried && inside(w.rect, x, y));
  if (!hit) return null;
  const side = zoneOf(hit.rect, x, y);
  return side ? { kind: 'beside', target: hit.window, side, preview: half(hit.rect, side) } : { kind: 'swap', target: hit.window, preview: hit.rect };
}

const SIDE_WORD: Record<Side, string> = { left: 'left', right: 'right', top: 'above', bottom: 'below' };

/** The preview's label ("Beside the Clock, left"). */
export function dropLabel(d: Drop, name: (w: LayoutWindow) => string): string {
  if (d.kind === 'swap') return `Swap with the ${name(d.target)}`;
  if (d.kind === 'edge') return d.side === 'left' || d.side === 'right' ? `Full height, far ${d.side}` : `Full width, ${d.side === 'top' ? 'top' : 'bottom'}`;
  const where = d.side === 'left' || d.side === 'right' ? `beside the ${name(d.target)}, ${d.side}` : `${SIDE_WORD[d.side]} the ${name(d.target)}`;
  return where.charAt(0).toUpperCase() + where.slice(1);
}

/** What the keyboard picks (F13): a side of the target, or its middle (a window only). */
export type KeyChoice = Side | 'middle';

/** The drop the keyboard has chosen: `target` a window, or the screen's own edges. */
export function keyDrop(
  area: Rect,
  windows: ReadonlyArray<{ window: LayoutWindow; rect: Rect }>,
  target: LayoutWindow | 'screen',
  choice: KeyChoice,
): Drop | null {
  if (target === 'screen') return choice === 'middle' ? null : { kind: 'edge', side: choice, preview: strip(area, choice, EDGE_SHARE) };
  const hit = windows.find((w) => w.window === target);
  if (!hit) return null;
  return choice === 'middle' ? { kind: 'swap', target, preview: hit.rect } : { kind: 'beside', target, side: choice, preview: half(hit.rect, choice) };
}
