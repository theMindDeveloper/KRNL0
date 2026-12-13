// Decision 60 — the Calendar window can be resized on the Free canvas.
//
// The owner's rules (2026-11-21): it grows like a picture (it keeps its square
// shape), never below the standard size the other windows have (540 × 540),
// with a small snap back to that size, and the size stays on this device —
// it is never synced (`config.canvasSize` is a per-device key in sync/shape.ts).
//
// Nothing is moved to make room: the canvas draws the row of windows itself
// (render-only, CanvasFlow), each one a gap after the one before at its own
// width, and lifts the row above the topmost note by the tallest window — so a
// bigger Calendar never covers a window beside it or a note under it, and no
// saved position changes.
//
// Pure: used by the board store (the window) and `krnl window size` (the CLI).

export const MOTHER_SIZE = 540;
export const MOTHER_GAP = 20;
/** The row never starts right of this x (CanvasFlow draws it from here at the latest). */
export const MOTHER_ROW_START_X = -1400;
/** Which windows can be resized (the owner: "at least the calendar"). */
export const RESIZABLE_MOTHERS: ReadonlySet<string> = new Set(['calendar']);
export const MOTHER_MIN = { width: MOTHER_SIZE, height: MOTHER_SIZE } as const;
export const MOTHER_MAX = { width: 1400, height: 1400 } as const;
/** Within this much of the smallest or largest size, the window snaps to it. */
export const MOTHER_SNAP = 28;
/** Decision 60 — the Calendar starts at its largest size on the canvas (the owner). */
export const DEFAULT_SIZE_BY_KIND: Readonly<Record<string, number>> = { calendar: 1400 };
const defaultSide = (kind: string): number => DEFAULT_SIZE_BY_KIND[kind] ?? MOTHER_SIZE;
/**
 * Analytics and Health on the Free canvas (owner, 2026-12-13): the same size,
 * stacked beside the Calendar, together exactly as tall as it (its default
 * 1400 = 690 + gap + 690), so their top and bottom edges line up with its.
 */
export const STACKED_BESIDE_CALENDAR_HEIGHT = (DEFAULT_SIZE_BY_KIND['calendar']! - MOTHER_GAP) / 2;
/** Windows drawn taller than the rest on the Free canvas (their real height there):
 *  Analytics (AnalyticsMother) and Health (HealthNode HEALTH_CANVAS_HEIGHT) are
 *  540 x 690. The row, the columns and push-aside all use it, so nothing is
 *  placed under their lower part. */
export const CANVAS_HEIGHT_BY_KIND: Readonly<Record<string, number>> = { analytics: STACKED_BESIDE_CALENDAR_HEIGHT, health: STACKED_BESIDE_CALENDAR_HEIGHT };

interface LayoutNode {
  id: string;
  kind: string;
  isMother?: boolean;
  config?: unknown;
}

/** A window's size on the canvas (this device). */
export function motherSizeOf(n: LayoutNode): { width: number; height: number } {
  const s = (n.config as { canvasSize?: { width?: unknown; height?: unknown } } | undefined)?.canvasSize;
  const d = defaultSide(n.kind);
  const w = typeof s?.width === 'number' && Number.isFinite(s.width) ? s.width : d;
  const h = typeof s?.height === 'number' && Number.isFinite(s.height) ? s.height : (CANVAS_HEIGHT_BY_KIND[n.kind] ?? d);
  return { width: w, height: h };
}

/** A size the window may take: square, 540 to 1400, in 10 px steps, snapping to 540 near it. */
export function clampMotherSize(width: number, height: number = width): { width: number; height: number } {
  let side = Math.round(Math.max(width, height) / 10) * 10;
  if (side < MOTHER_SIZE + MOTHER_SNAP) side = MOTHER_SIZE;
  if (side > MOTHER_MAX.width - MOTHER_SNAP) side = MOTHER_MAX.width;
  return { width: side, height: side };
}

/** The board's nodes with one window at a new size (only its own config changes). */
export function resizeMotherIn<T extends LayoutNode>(nodes: readonly T[], id: string, width: number, height?: number): T[] {
  const target = nodes.find((n) => n.id === id);
  if (!target || !target.isMother || !RESIZABLE_MOTHERS.has(target.kind)) return nodes.slice();
  const old = motherSizeOf(target);
  const next = clampMotherSize(width, height ?? width);
  if (next.width === old.width && next.height === old.height) return nodes.slice();
  return nodes.map((n) => {
    if (n.id !== id) return n;
    const cfg = { ...((n.config as Record<string, unknown> | undefined) ?? {}) };
    // Its default size is no size at all: nothing left on the node.
    if (next.width === defaultSide(n.kind)) delete cfg['canvasSize'];
    else cfg['canvasSize'] = next;
    return { ...n, config: cfg };
  });
}

/** The drawn x of each window in the row: from `startX`, each a gap after the one before, at its own width. */
export function motherRowXs(ordered: readonly LayoutNode[], startX: number): Map<string, number> {
  const out = new Map<string, number>();
  let x = startX;
  for (const n of ordered) {
    out.set(n.id, x);
    x += motherSizeOf(n).width + MOTHER_GAP;
  }
  return out;
}

/** The tallest window of the row (the row lifts above the notes by this much). */
export function tallestMother(nodes: readonly LayoutNode[]): number {
  let h = MOTHER_SIZE;
  for (const n of nodes) if (n.isMother) h = Math.max(h, motherSizeOf(n).height);
  return h;
}

// ── Columns: a window under another (owner, 2026-12-13) ─────────────────────
//
// "I want the user to be also able to drag a node and put it under another
// node, not only on the right or on the left of it or swap with it."
//
// The row is made of columns. A window may stand under another: its
// `config.canvasUnder` names the window above it, and the two sit next to each
// other in the row's order (position.x). The order stays a set of the row's
// own x's, so boardMigrate keeps it, and nothing new is written to position.
// A column is as wide as its widest window; each window in it starts a gap
// under the one above. A window whose window above is hidden moves up to the
// next shown one, or into the row when there is none.
//
// Like canvasSize, `canvasUnder` belongs to this device (sync/shape.ts).

export const UNDER_KEY = 'canvasUnder';
export type DockSide = 'left' | 'right' | 'top' | 'bottom';

interface PosNode extends LayoutNode { position?: { x: number; y: number } }

const xOf = (n: PosNode): number => n.position?.x ?? 0;
/** The window this one stands under (its id), if any. */
export function underOf(n: LayoutNode): string | undefined {
  const v = (n.config as Record<string, unknown> | undefined)?.[UNDER_KEY];
  return typeof v === 'string' && v ? v : undefined;
}

/**
 * The drawn columns of the row: `shown` windows (any order), each column top
 * first. A window joins the column before it when the first shown window
 * above it (its `canvasUnder`, skipping hidden ones in `all`) is that
 * column's lowest window.
 */
export function motherColumns<T extends PosNode>(shown: readonly T[], all: readonly PosNode[] = shown): T[][] {
  const byId = new Map<string, PosNode>(all.map((n) => [n.id, n]));
  const shownIds = new Set(shown.map((n) => n.id));
  const ordered = shown.slice().sort((a, b) => xOf(a) - xOf(b));
  const cols: T[][] = [];
  for (const n of ordered) {
    let above = underOf(n);
    for (let i = 0; above && !shownIds.has(above) && i < all.length; i++) {
      const hidden = byId.get(above);
      above = hidden ? underOf(hidden) : undefined;
    }
    const col = cols[cols.length - 1];
    if (above && col && col[col.length - 1]!.id === above) col.push(n);
    else cols.push([n]);
  }
  return cols;
}

/** Where the canvas draws each shown window: columns from `startX`, a gap apart, at the row's `rowY`. */
export function motherPlaces(shown: readonly PosNode[], startX: number, rowY: number, all: readonly PosNode[] = shown): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  let x = startX;
  for (const col of motherColumns(shown, all)) {
    let y = rowY;
    let w = 0;
    for (const n of col) {
      const s = motherSizeOf(n);
      out.set(n.id, { x, y });
      y += s.height + MOTHER_GAP;
      w = Math.max(w, s.width);
    }
    x += w + MOTHER_GAP;
  }
  return out;
}

interface Arrangement { order: string[]; under: Map<string, string | undefined> }

function arrangementOf(nodes: readonly PosNode[]): Arrangement & { xs: number[] } {
  const mothers = nodes.filter((n) => n.isMother).slice().sort((a, b) => xOf(a) - xOf(b));
  const ids = new Set(mothers.map((n) => n.id));
  const under = new Map<string, string | undefined>();
  for (const n of mothers) {
    const u = underOf(n);
    under.set(n.id, u && ids.has(u) && u !== n.id ? u : undefined);
  }
  return { order: mothers.map((n) => n.id), under, xs: mothers.map(xOf) };
}

/** Writes an arrangement back: the row's own x's in the new order, and each window's canvasUnder. */
function written<T extends PosNode>(nodes: readonly T[], xs: readonly number[], a: Arrangement): readonly T[] {
  const xAt = new Map(a.order.map((id, i) => [id, xs[i]!]));
  let changed = false;
  const out = nodes.map((n) => {
    const x = xAt.get(n.id);
    if (x === undefined) return n;
    const want = a.under.get(n.id);
    const had = underOf(n);
    const pos = n.position ?? { x: 0, y: 0 };
    if (pos.x === x && had === want) return n;
    changed = true;
    const cfg = { ...((n.config as Record<string, unknown> | undefined) ?? {}) };
    if (want) cfg[UNDER_KEY] = want; else delete cfg[UNDER_KEY];
    return { ...n, position: { x, y: pos.y }, config: cfg };
  });
  return changed ? out : nodes;
}

/** The lowest window of the column `id` stands in (following the windows under it). */
function bottomOf(a: Arrangement, id: string): string {
  let cur = id;
  for (let i = 0; i < a.order.length; i++) {
    const next = a.order.find((o) => a.under.get(o) === cur);
    if (!next) break;
    cur = next;
  }
  return cur;
}
function topOf(a: Arrangement, id: string): string {
  let cur = id;
  for (let i = 0; i < a.order.length; i++) {
    const up = a.under.get(cur);
    if (!up) break;
    cur = up;
  }
  return cur;
}

/**
 * The board's nodes with window `id` put beside, above or under window
 * `target` on the Free canvas: left / right make it a column of its own next
 * to the target's column; top / bottom put it in the target's column. The
 * window it leaves closes up. Returns the same array when nothing changes.
 */
export function dockMotherIn<T extends PosNode>(nodes: readonly T[], id: string, target: string, side: DockSide): readonly T[] {
  if (id === target) return nodes;
  const a = arrangementOf(nodes);
  if (!a.order.includes(id) || !a.order.includes(target)) return nodes;
  // Lift it out: whatever stood under it moves up into its place.
  const above = a.under.get(id);
  for (const o of a.order) if (a.under.get(o) === id) a.under.set(o, above);
  a.under.set(id, undefined);
  a.order.splice(a.order.indexOf(id), 1);
  const insertAt = (i: number): void => { a.order.splice(i, 0, id); };
  if (side === 'bottom') {
    const below = a.order.find((o) => a.under.get(o) === target);
    insertAt(a.order.indexOf(target) + 1);
    a.under.set(id, target);
    if (below) a.under.set(below, id);
  } else if (side === 'top') {
    insertAt(a.order.indexOf(target));
    a.under.set(id, a.under.get(target));
    a.under.set(target, id);
  } else if (side === 'left') {
    insertAt(a.order.indexOf(topOf(a, target)));
  } else {
    insertAt(a.order.indexOf(bottomOf(a, target)) + 1);
  }
  return written(nodes, a.xs, a);
}

/** Two windows trade places on the Free canvas, their places in columns too. */
export function swapMothersIn<T extends PosNode>(nodes: readonly T[], idA: string, idB: string): readonly T[] {
  if (idA === idB) return nodes;
  const a = arrangementOf(nodes);
  const ia = a.order.indexOf(idA);
  const ib = a.order.indexOf(idB);
  if (ia < 0 || ib < 0) return nodes;
  const swap = (v: string | undefined): string | undefined => (v === idA ? idB : v === idB ? idA : v);
  const ua = a.under.get(idA);
  const ub = a.under.get(idB);
  for (const o of a.order) a.under.set(o, swap(a.under.get(o)));
  a.under.set(idA, swap(ub));
  a.under.set(idB, swap(ua));
  a.order[ia] = idB;
  a.order[ib] = idA;
  return written(nodes, a.xs, a);
}
