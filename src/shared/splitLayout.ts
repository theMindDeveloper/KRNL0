// My layout as a split tree (Decision 70, split-layout.md). The screen is a
// row (side by side) or a column (stacked) of parts; each part is a window or
// another split, with a share of its split. Pure: every function takes a
// layout and returns a new, valid one (NF2, NF3). Shared by the Station
// (renderer) and `krnl window …` (CLI).

export const LAYOUT_WINDOWS = ['pomo', 'todo', 'habit', 'calendar', 'clock', 'analytics', 'health', 'term', 'canvas'] as const;
export type LayoutWindow = (typeof LAYOUT_WINDOWS)[number];
export type Side = 'left' | 'right' | 'top' | 'bottom';
export type Dir = 'row' | 'column';

export interface Leaf { window: LayoutWindow }
export interface Split { dir: Dir; parts: Part[] }
export interface Part { share: number; item: Item }
export type Item = Split | Leaf;

/** Where a hidden window was: beside `near`, on `side` of it, with its share of that split (F7). */
export interface HiddenAt { near: LayoutWindow | null; side: Side; share?: number }

/** What the Station keeps (per device, `layoutGeometry.station.split`). */
export interface SplitLayout {
  /** Null when every window is hidden. */
  tree: Item | null;
  hidden: Partial<Record<LayoutWindow, HiddenAt>>;
}

const MAX_DEPTH = 8;
const EPS = 1e-6;

export const isWindow = (v: unknown): v is LayoutWindow => typeof v === 'string' && (LAYOUT_WINDOWS as readonly string[]).includes(v);
export const isLeaf = (i: Item): i is Leaf => 'window' in i;
const dirOf = (side: Side): Dir => (side === 'left' || side === 'right' ? 'row' : 'column');
const before = (side: Side): boolean => side === 'left' || side === 'top';

// ── Names ────────────────────────────────────────────────────────────────────

const NAMES: Record<LayoutWindow, string> = {
  pomo: 'timer', todo: 'todos', habit: 'habits', calendar: 'calendar', clock: 'clock', analytics: 'analytics', health: 'health', term: 'terminal', canvas: 'canvas',
};
const ALIASES: Record<string, LayoutWindow> = {
  pomo: 'pomo', timer: 'pomo', pomodoro: 'pomo', todo: 'todo', todos: 'todo', plans: 'todo', habit: 'habit', habits: 'habit',
  calendar: 'calendar', cal: 'calendar', clock: 'clock', analytics: 'analytics', health: 'health', watch: 'health', fitbit: 'health', term: 'term', terminal: 'term', canvas: 'canvas',
};
/** The name a person uses for a window ("timer" for pomo). */
export const windowName = (w: LayoutWindow): string => NAMES[w];
/** A window from a person's word, or null. */
export function parseWindow(word: string | undefined): LayoutWindow | null {
  return word ? ALIASES[word.trim().toLowerCase()] ?? null : null;
}

// ── The default (F8) ─────────────────────────────────────────────────────────

/**
 * Decision 79 — the default and Reset are "Laptop" (the owner's own laptop
 * layout): Timer, Clock and Todos side by side on top, the Calendar across the
 * whole bottom. These are its shares with no screen known; the app builds it
 * for the real screen with `layoutPresets.ts` (same arrangement).
 */
/** Laptop's top row (the owner's own arrangement, 2026-12-13): a narrow Clock, the room to the Todos. */
export const LAPTOP_TOP_SHARES: Readonly<Record<'pomo' | 'clock' | 'todo', number>> = { pomo: 0.27, clock: 0.21, todo: 0.52 };

export function defaultTree(): Split {
  return {
    dir: 'column',
    parts: [
      { share: 0.45, item: { dir: 'row', parts: [
        { share: LAPTOP_TOP_SHARES.pomo, item: { window: 'pomo' } },
        { share: LAPTOP_TOP_SHARES.clock, item: { window: 'clock' } },
        { share: LAPTOP_TOP_SHARES.todo, item: { window: 'todo' } },
      ] } },
      { share: 0.55, item: { window: 'calendar' } },
    ],
  };
}

/** The windows the default hides, and where each comes back when shown. */
export function defaultLayout(): SplitLayout {
  return {
    tree: defaultTree(),
    hidden: {
      habit: { near: 'todo', side: 'right' },
      analytics: { near: 'calendar', side: 'right' },
      health: { near: 'calendar', side: 'right' },
      term: { near: 'calendar', side: 'right' },
      canvas: { near: 'calendar', side: 'right' },
    },
  };
}

// ── Reading ──────────────────────────────────────────────────────────────────

/** The windows in the tree, left to right, top to bottom. */
export function windowsIn(item: Item | null): LayoutWindow[] {
  if (!item) return [];
  if (isLeaf(item)) return [item.window];
  return item.parts.flatMap((p) => windowsIn(p.item));
}

export const contains = (item: Item | null, w: LayoutWindow): boolean => windowsIn(item).includes(w);

/** True when `item` is a tree every function here may take (NF3). */
export function isValid(item: unknown, depth = 0): item is Item {
  if (depth > MAX_DEPTH || typeof item !== 'object' || item === null) return false;
  const seen = new Set<string>();
  const walk = (it: unknown, d: number): boolean => {
    if (d > MAX_DEPTH || typeof it !== 'object' || it === null) return false;
    const o = it as Record<string, unknown>;
    if ('window' in o) {
      if (!isWindow(o.window) || seen.has(o.window)) return false;
      seen.add(o.window);
      return Object.keys(o).length === 1;
    }
    if ((o.dir !== 'row' && o.dir !== 'column') || !Array.isArray(o.parts) || o.parts.length < 2) return false;
    let sum = 0;
    for (const p of o.parts as unknown[]) {
      const part = p as { share?: unknown; item?: unknown } | null;
      if (!part || typeof part.share !== 'number' || !Number.isFinite(part.share) || part.share <= 0) return false;
      sum += part.share;
      if (!walk(part.item, d + 1)) return false;
    }
    return Math.abs(sum - 1) < 1e-3;
  };
  return walk(item, depth);
}

export function isValidLayout(v: unknown): v is SplitLayout {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as { tree?: unknown; hidden?: unknown };
  if (o.tree !== null && !isValid(o.tree)) return false;
  if (typeof o.hidden !== 'object' || o.hidden === null) return false;
  const inTree = new Set(o.tree ? windowsIn(o.tree as Item) : []);
  for (const [k, at] of Object.entries(o.hidden as Record<string, unknown>)) {
    if (!isWindow(k) || inTree.has(k)) return false;
    const a = at as { near?: unknown; side?: unknown } | null;
    if (!a || (a.near !== null && !isWindow(a.near)) || !['left', 'right', 'top', 'bottom'].includes(String(a.side))) return false;
    const share = (a as { share?: unknown }).share;
    if (share !== undefined && !(typeof share === 'number' && share > 0 && share < 1)) return false;
  }
  return true;
}

/** A layout read from disk: as saved when valid, else the default (NF3). */
export function layoutOr(v: unknown): SplitLayout {
  return isValidLayout(v) ? v : defaultLayout();
}

// ── Keeping it tidy ──────────────────────────────────────────────────────────

/**
 * Shares add up to 1; a split with one part is that part; a row inside a row
 * (or a column in a column) joins its parent. Every change ends here.
 */
export function normalize(item: Item): Item {
  if (isLeaf(item)) return item;
  const parts: Part[] = [];
  for (const p of item.parts) {
    if (!(p.share > 0)) continue;
    const inner = normalize(p.item);
    if (!isLeaf(inner) && inner.dir === item.dir) {
      for (const q of inner.parts) parts.push({ share: p.share * q.share, item: q.item });
    } else parts.push({ share: p.share, item: inner });
  }
  if (parts.length === 0) throw new Error('empty split');
  if (parts.length === 1) return parts[0]!.item;
  const sum = parts.reduce((s, p) => s + p.share, 0);
  return { dir: item.dir, parts: parts.map((p) => ({ share: p.share / sum, item: p.item })) };
}

// ── Changes ──────────────────────────────────────────────────────────────────

/** The tree without `w` (its neighbours share its space), and where it was. */
export function removeWindow(item: Item | null, w: LayoutWindow): { tree: Item | null; at: HiddenAt } {
  let at: HiddenAt = { near: null, side: 'right' };
  const cut = (it: Item): Item | null => {
    if (isLeaf(it)) return it.window === w ? null : it;
    const idx = it.parts.findIndex((p) => isLeaf(p.item) && p.item.window === w);
    if (idx >= 0) {
      const prev = it.parts[idx - 1];
      const next = it.parts[idx + 1];
      const share = it.parts[idx]!.share;
      if (prev) at = { near: lastWindow(prev.item), side: it.dir === 'row' ? 'right' : 'bottom', share };
      else if (next) at = { near: firstWindow(next.item), side: it.dir === 'row' ? 'left' : 'top', share };
      const parts = it.parts.filter((_, i) => i !== idx);
      return parts.length ? normalize({ dir: it.dir, parts }) : null;
    }
    const parts: Part[] = [];
    for (const p of it.parts) {
      const inner = cut(p.item);
      if (inner) parts.push({ share: p.share, item: inner });
    }
    return parts.length ? normalize({ dir: it.dir, parts }) : null;
  };
  return { tree: item ? cut(item) : null, at };
}

const firstWindow = (it: Item): LayoutWindow => (isLeaf(it) ? it.window : firstWindow(it.parts[0]!.item));
const lastWindow = (it: Item): LayoutWindow => (isLeaf(it) ? it.window : lastWindow(it.parts[it.parts.length - 1]!.item));

/**
 * `w` beside `target` on `side`, taking half of `target`'s place (F2). With
 * `share`, and `target` in a split of that direction, `w` joins that split
 * beside it at that share instead (a hidden window back at its old size).
 * `w` must not be in the tree.
 */
export function insertBeside(item: Item | null, w: LayoutWindow, target: LayoutWindow, side: Side, share?: number): Item {
  const leaf: Leaf = { window: w };
  if (!item) return leaf;
  if (share !== undefined && share > 0 && share < 1) {
    let done = false;
    const join = (it: Item): Item => {
      if (isLeaf(it)) return it;
      const idx = it.parts.findIndex((p) => isLeaf(p.item) && p.item.window === target);
      if (idx >= 0 && it.dir === dirOf(side) && !done) {
        done = true;
        const parts = it.parts.map((p) => ({ share: p.share * (1 - share), item: p.item }));
        parts.splice(before(side) ? idx : idx + 1, 0, { share, item: leaf });
        return { dir: it.dir, parts };
      }
      return { dir: it.dir, parts: it.parts.map((p) => ({ share: p.share, item: join(p.item) })) };
    };
    const joined = join(item);
    if (done) return normalize(joined);
  }
  const put = (it: Item): Item => {
    if (isLeaf(it)) {
      if (it.window !== target) return it;
      const mine = share !== undefined && share > 0 && share < 1 ? share : 0.5;
      const pair: Part[] = before(side) ? [{ share: mine, item: leaf }, { share: 1 - mine, item: it }] : [{ share: 1 - mine, item: it }, { share: mine, item: leaf }];
      return { dir: dirOf(side), parts: pair };
    }
    return { dir: it.dir, parts: it.parts.map((p) => ({ share: p.share, item: put(p.item) })) };
  };
  return normalize(contains(item, target) ? put(item) : item);
}

/** `w` along the whole edge of the screen on `side` (F4), at `share` of it. `w` must not be in the tree. */
export function insertAtEdge(item: Item | null, w: LayoutWindow, side: Side, share = 0.3): Item {
  const leaf: Leaf = { window: w };
  if (!item) return leaf;
  const s = Math.min(0.8, Math.max(0.1, share));
  const parts: Part[] = before(side) ? [{ share: s, item: leaf }, { share: 1 - s, item }] : [{ share: 1 - s, item }, { share: s, item: leaf }];
  return normalize({ dir: dirOf(side), parts });
}

/** Moves `w` beside `target` (F2). Unchanged when they are the same window or `target` is not shown. */
export function moveBeside(layout: SplitLayout, w: LayoutWindow, target: LayoutWindow, side: Side): SplitLayout {
  if (w === target || !contains(layout.tree, target)) return layout;
  const { tree } = removeWindow(layout.tree, w);
  return { tree: insertBeside(tree, w, target, side), hidden: withoutKey(layout.hidden, w) };
}

/** Moves `w` along the screen's edge (F4). */
export function moveToEdge(layout: SplitLayout, w: LayoutWindow, side: Side): SplitLayout {
  const { tree } = removeWindow(layout.tree, w);
  return { tree: insertAtEdge(tree, w, side), hidden: withoutKey(layout.hidden, w) };
}

/** The two windows trade places and sizes (F3). */
export function swapWindows(layout: SplitLayout, a: LayoutWindow, b: LayoutWindow): SplitLayout {
  if (a === b || !contains(layout.tree, a) || !contains(layout.tree, b)) return layout;
  const swap = (it: Item): Item => {
    if (isLeaf(it)) return it.window === a ? { window: b } : it.window === b ? { window: a } : it;
    return { dir: it.dir, parts: it.parts.map((p) => ({ share: p.share, item: swap(p.item) })) };
  };
  return { ...layout, tree: swap(layout.tree!) };
}

/** Hides `w`, remembering where it was (F7). */
export function hideWindow(layout: SplitLayout, w: LayoutWindow): SplitLayout {
  if (!contains(layout.tree, w)) return layout;
  const { tree, at } = removeWindow(layout.tree, w);
  return { tree, hidden: { ...layout.hidden, [w]: at } };
}

/** Shows `w` where it was; when that place is gone, beside the largest window, on its right (F7). */
export function showWindow(layout: SplitLayout, w: LayoutWindow): SplitLayout {
  if (contains(layout.tree, w)) return layout;
  const at = layout.hidden[w];
  const hidden = withoutKey(layout.hidden, w);
  if (at?.near && contains(layout.tree, at.near)) return { tree: insertBeside(layout.tree, w, at.near, at.side, at.share), hidden };
  const big = largestWindow(layout.tree);
  return { tree: big ? insertBeside(layout.tree, w, big, 'right') : { window: w }, hidden };
}

/** New shares for the split at `path` (indices from the root), from a divider drag (F6). */
export function setShares(layout: SplitLayout, path: readonly number[], shares: readonly number[]): SplitLayout {
  if (!layout.tree) return layout;
  const go = (it: Item, depth: number): Item => {
    if (isLeaf(it)) return it;
    if (depth === path.length) {
      if (shares.length !== it.parts.length || shares.some((s) => !(s > 0))) return it;
      return { dir: it.dir, parts: it.parts.map((p, i) => ({ share: shares[i]!, item: p.item })) };
    }
    const k = path[depth]!;
    return { dir: it.dir, parts: it.parts.map((p, i) => (i === k ? { share: p.share, item: go(p.item, depth + 1) } : p)) };
  };
  return { ...layout, tree: normalize(go(layout.tree, 0)) };
}

/** The split at `path`, or null. */
export function splitAt(item: Item | null, path: readonly number[]): Split | null {
  let it = item;
  for (const k of path) {
    if (!it || isLeaf(it)) return null;
    it = it.parts[k]?.item ?? null;
  }
  return it && !isLeaf(it) ? it : null;
}

/** The window with the most area (its shares multiplied down the tree). */
export function largestWindow(item: Item | null): LayoutWindow | null {
  let best: LayoutWindow | null = null;
  let area = -1;
  const walk = (it: Item, a: number): void => {
    if (isLeaf(it)) { if (a > area + EPS) { area = a; best = it.window; } return; }
    for (const p of it.parts) walk(p.item, a * p.share);
  };
  if (item) walk(item, 1);
  return best;
}

function withoutKey<T>(o: Partial<Record<LayoutWindow, T>>, k: LayoutWindow): Partial<Record<LayoutWindow, T>> {
  const { [k]: _drop, ...rest } = o;
  void _drop;
  return rest;
}

// ── From the two-row layout (F10) ────────────────────────────────────────────

export interface OldRows {
  /** Top row windows, left to right, with their fractions (may be empty). */
  top: Array<{ window: LayoutWindow; share: number }>;
  /** Bottom row windows, left to right, with their fractions. */
  bottom: Array<{ window: LayoutWindow; share: number }>;
  /** The top row's height (0..1). */
  rowFraction: number;
  /** Windows that were hidden. */
  hidden: LayoutWindow[];
}

/** The same arrangement as a tree: a column of the top row and the bottom row. */
export function fromRows(old: OldRows): SplitLayout {
  const row = (items: OldRows['top']): Item | null => {
    const seen = new Set<string>();
    const ok = items.filter((i) => isWindow(i.window) && !seen.has(i.window) && seen.add(i.window) && true);
    if (ok.length === 0) return null;
    if (ok.length === 1) return { window: ok[0]!.window };
    const fair = 1 / ok.length;
    return normalize({ dir: 'row', parts: ok.map((i) => ({ share: i.share > 0 && Number.isFinite(i.share) ? i.share : fair, item: { window: i.window } })) });
  };
  const topWins = new Set(old.top.map((t) => t.window));
  const top = row(old.top);
  const bottom = row(old.bottom.filter((b) => !topWins.has(b.window)));
  const f = Number.isFinite(old.rowFraction) ? Math.min(0.85, Math.max(0.15, old.rowFraction)) : 0.45;
  const tree: Item | null = top && bottom ? normalize({ dir: 'column', parts: [{ share: f, item: top }, { share: 1 - f, item: bottom }] }) : top ?? bottom;
  const hidden: SplitLayout['hidden'] = {};
  for (const w of old.hidden) {
    if (!isWindow(w) || contains(tree, w)) continue;
    const near = largestWindow(tree);
    hidden[w] = { near, side: 'right' };
  }
  return { tree, hidden };
}

// ── Printing (F12) ───────────────────────────────────────────────────────────

const pct = (s: number): string => String(Math.round(s * 100));

/** `row 31/69 [ column 37/27/36 [clock, timer, todos], calendar ]`. */
export function printTree(item: Item | null): string {
  if (!item) return '(every window is hidden)';
  if (isLeaf(item)) return windowName(item.window);
  return `${item.dir} ${item.parts.map((p) => pct(p.share)).join('/')} [ ${item.parts.map((p) => printTree(p.item)).join(', ')} ]`;
}
