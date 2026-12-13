// Decision 79 — each window's good minimum: the smallest size at which its whole
// design still shows (checked window by window in the preview, 2026-12-11).
// The Calendar has two: a full-width strip or a large window (owner: "either
// the length is big or the width"). Pure; shared by the app and `krnl`.
//
// A layout's need is worked out as every size it could take at its minimums
// (one per choice of the Calendar's shapes), keeping only those no other beats
// ("pareto"): a row adds widths and takes the tallest, a stack adds heights and
// takes the widest. A layout fits an area when one of its needs does.

import { isLeaf, windowsIn, type Item, type LayoutWindow } from './splitLayout';

export interface Size { width: number; height: number }

/** The gap a divider takes between two parts (Station splitter, 9 px). */
export const SPLIT_GAP = 9;

export const WINDOW_MINS: Readonly<Record<LayoutWindow, readonly Size[]>> = {
  calendar: [{ width: 720, height: 520 }, { width: 960, height: 260 }],
  pomo: [{ width: 360, height: 380 }],
  todo: [{ width: 320, height: 340 }],
  habit: [{ width: 360, height: 320 }],
  clock: [{ width: 340, height: 360 }],
  analytics: [{ width: 400, height: 420 }],
  // Health: measured 2026-12-12, every view (Now, Today, Patterns, Coach) whole without scrolling; at 340 x 360 the Coach view scrolls.
  health: [{ width: 380, height: 400 }],
  term: [{ width: 340, height: 260 }],
  canvas: [{ width: 360, height: 260 }],
};

function pareto(sizes: Size[]): Size[] {
  const out: Size[] = [];
  for (const s of sizes) {
    if (sizes.some((o) => o !== s && o.width <= s.width && o.height <= s.height && (o.width < s.width || o.height < s.height))) continue;
    if (!out.some((o) => o.width === s.width && o.height === s.height)) out.push(s);
  }
  return out;
}

// Owner, 2026-12-13: in My layout the Calendar and the Canvas are never smaller
// than a quarter of the Station, in any shape: narrower and taller or wider and
// shorter, as long as width x height stays a quarter (on top of the px minimums
// above). When the windows shown cannot all have that, the Canvas's share
// shrinks first, then the Calendar's, and further than strictly needed: a
// minimum that filled all the room would pin every divider where it is.

export const QUARTER_WINDOWS: ReadonlySet<LayoutWindow> = new Set<LayoutWindow>(['calendar', 'canvas']);

/** The quarter rule on a Station `area`; `calendar` and `canvas` (0..1): how much of it the layout has room for. */
export interface Floor { area: Size; calendar: number; canvas: number }

/** Widths (share of the area) the quarter is offered in; each has the height that makes a quarter. */
const QUARTER_WIDTHS = [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1] as const;
/** The part of the room a shrunken quarter keeps, so the dividers can still move. */
const SQUEEZED = 0.75;

function quarterShapes(area: Size, k: number): Size[] {
  // Half the area less the gap between two windows: two halves side by side are quarters too.
  const w = area.width - SPLIT_GAP;
  const h = area.height - SPLIT_GAP;
  return QUARTER_WIDTHS.map((x) => ({ width: Math.floor(k * x * w), height: Math.floor((k * h) / (4 * x)) }));
}

function leafNeeds(w: LayoutWindow, floor?: Floor): Size[] {
  const base = WINDOW_MINS[w] ?? [{ width: 240, height: 240 }];
  if (!floor || (w !== 'calendar' && w !== 'canvas')) return [...base];
  return pareto(base.flatMap((b) => quarterShapes(floor.area, floor[w]).map((q) => ({ width: Math.max(b.width, q.width), height: Math.max(b.height, q.height) }))));
}

/** Every size `item` can take with all its windows at their minimums (none beaten by another). */
export function needsOf(item: Item, floor?: Floor): Size[] {
  if (isLeaf(item)) return leafNeeds(item.window, floor);
  const along = item.dir === 'row' ? 'width' : 'height';
  const across = along === 'width' ? 'height' : 'width';
  let acc: Size[] = [{ width: 0, height: 0 }];
  item.parts.forEach((p, i) => {
    const next: Size[] = [];
    for (const a of acc) for (const n of needsOf(p.item, floor)) {
      next.push({
        [along]: a[along] + n[along] + (i > 0 ? SPLIT_GAP : 0),
        [across]: Math.max(a[across], n[across]),
      } as unknown as Size);
    }
    acc = pareto(next);
  });
  return acc;
}

/** How far (px) `item` is from fitting `area` at its minimums; 0 = it fits. */
export function shortfallOf(item: Item | null, area: Size | null): number {
  if (!item || !area || !(area.width > 0) || !(area.height > 0)) return 0;
  return Math.min(...needsOf(item).map((n) => Math.max(0, n.width - area.width) + Math.max(0, n.height - area.height)));
}

export const fitsArea = (item: Item | null, area: Size | null): boolean => shortfallOf(item, area) === 0;

/**
 * The quarter rule for this layout on `area`: in full when everything fits
 * with it, else as much as fits (the Calendar's before the Canvas's).
 * Undefined: nothing to hold (no Calendar or Canvas, no area, or a screen too
 * small even without the rule).
 */
export function floorFor(tree: Item | null, area: Size | null): Floor | undefined {
  if (!tree || !area || !(area.width > 0) || !(area.height > 0) || !windowsIn(tree).some((w) => QUARTER_WINDOWS.has(w))) return undefined;
  const fits = (calendar: number, canvas: number): boolean =>
    needsOf(tree, { area, calendar, canvas }).some((n) => n.width <= area.width && n.height <= area.height);
  const most = (ok: (k: number) => boolean): number => {
    if (ok(1)) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (ok(mid)) lo = mid; else hi = mid;
    }
    return lo;
  };
  if (!fits(0, 0)) return undefined;
  const squeeze = (k: number): number => (k < 1 ? k * SQUEEZED : 1);
  const calendar = squeeze(most((k) => fits(k, 0)));
  return { area, calendar, canvas: squeeze(most((k) => fits(calendar, k))) };
}

/**
 * The least `item` needs along `axis` when it has `cross` px the other way:
 * the Station's dividers stop there. With no need that fits `cross`, the
 * smallest there is.
 */
export function minAlong(item: Item, axis: 'width' | 'height', cross: number, floor?: Floor): number {
  const other = axis === 'width' ? 'height' : 'width';
  const needs = needsOf(item, floor);
  // With the quarter rule a measured box may be a pixel short of its half (rounding).
  const ok = needs.filter((n) => n[other] <= cross + (floor ? 2 : 0));
  return Math.min(...(ok.length ? ok : needs).map((n) => n[axis]));
}
