// Boxes and the curve a wire is drawn with.

import type { Box } from '../spawnPlace';

export type { Box };
export interface Point { x: number; y: number }

/** Closer than `gapX` / `gapY` (exactly that far apart is fine). */
export const near = (a: Box, b: Box, gapX = 0, gapY = gapX): boolean =>
  a.x < b.x + b.w + gapX && b.x < a.x + a.w + gapX && a.y < b.y + b.h + gapY && b.y < a.y + a.h + gapY;

export const holds = (outer: Box, inner: Box, slack = 0): boolean =>
  inner.x >= outer.x - slack && inner.y >= outer.y - slack
  && inner.x + inner.w <= outer.x + outer.w + slack && inner.y + inner.h <= outer.y + outer.h + slack;

export const centreIn = (outer: Box, b: Box): boolean => {
  const x = b.x + b.w / 2;
  const y = b.y + b.h / 2;
  return x >= outer.x && x <= outer.x + outer.w && y >= outer.y && y <= outer.y + outer.h;
};

export function boundsOf(boxes: Iterable<Box>): Box | null {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Reading order: rows from the top, each from the left. Boxes that overlap by
 * more than half their height are one row, so a crooked line reads as a line.
 */
export function readingOrder<T>(items: readonly T[], box: (t: T) => Box): T[] {
  const rest = items.map((t, i) => ({ t, i, b: box(t) })).sort((a, b) => a.b.y - b.b.y || a.b.x - b.b.x || a.i - b.i);
  const out: T[] = [];
  while (rest.length) {
    const first = rest[0]!.b;
    const row = rest.filter((r) => {
      const shared = Math.min(first.y + first.h, r.b.y + r.b.h) - Math.max(first.y, r.b.y);
      return shared > Math.min(first.h, r.b.h) / 2;
    });
    const picked = row.length ? row : [rest[0]!];
    picked.sort((a, b) => a.b.x - b.b.x || a.b.y - b.b.y || a.i - b.i);
    for (const r of picked) { out.push(r.t); rest.splice(rest.indexOf(r), 1); }
  }
  return out;
}

/** The ends of the wire from one card to another: the middle of its right side to the middle of the other's left. */
export const wireEnds = (a: Box, b: Box): { p: Point; q: Point } => ({
  p: { x: a.x + a.w, y: a.y + a.h / 2 },
  q: { x: b.x, y: b.y + b.h / 2 },
});

/** How far the curve's handles reach (React Flow's getBezierPath, curvature 0.25). */
const reach = (d: number): number => (d >= 0 ? d / 2 : 0.25 * 25 * Math.sqrt(-d));

/** Where the drawn curve is at `t`. */
export function wireAt(p: Point, q: Point, t: number): Point {
  const r = reach(q.x - p.x);
  const u = 1 - t;
  const a = u * u * u; const b = 3 * u * u * t; const c = 3 * u * t * t; const d = t * t * t;
  return { x: a * p.x + b * (p.x + r) + c * (q.x - r) + d * q.x, y: (a + b) * p.y + (c + d) * q.y };
}

/** Does the drawn wire go behind this box? */
export function wireHits(p: Point, q: Point, b: Box, clear = 0): boolean {
  const r = reach(q.x - p.x);
  const x0 = b.x - clear; const x1 = b.x + b.w + clear; const y0 = b.y - clear; const y1 = b.y + b.h + clear;
  if (Math.max(p.x, q.x) + r < x0 || Math.min(p.x, q.x) - r > x1) return false;
  if (Math.max(p.y, q.y) <= y0 || Math.min(p.y, q.y) >= y1) return false;
  if (q.x >= p.x) {
    // It only ever moves right and one way up or down: the two ends of the
    // stretch under the box say everything.
    if (q.x <= x0 || p.x >= x1) return false;
    const a = wireYAt(p, q, Math.max(x0, p.x)); const c = wireYAt(p, q, Math.min(x1, q.x));
    return Math.max(a, c) > y0 && Math.min(a, c) < y1;
  }
  for (let i = 0; i <= 32; i++) {
    const at = wireAt(p, q, i / 32);
    if (at.x > x0 && at.x < x1 && at.y > y0 && at.y < y1) return true;
  }
  return false;
}

/** The height of a wire that runs to the right, at `x`. */
export function wireYAt(p: Point, q: Point, x: number): number {
  if (x <= p.x || q.x <= p.x) return p.y;
  if (x >= q.x) return q.y;
  const f = (x - p.x) / (q.x - p.x);
  let lo = 0; let hi = 1;
  for (let i = 0; i < 20; i++) {
    const t = (lo + hi) / 2;
    if (1.5 * t * (1 - t) + t * t * t < f) lo = t; else hi = t;
  }
  const t = (lo + hi) / 2;
  return p.y + (q.y - p.y) * (3 * t * t - 2 * t * t * t);
}
