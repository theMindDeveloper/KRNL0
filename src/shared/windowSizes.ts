// Decision 79 — each window's good minimum: the smallest size at which its whole
// design still shows (checked window by window in the preview, 2026-12-11).
// The Calendar has two: a full-width strip or a large window (owner: "either
// the length is big or the width"). Pure; shared by the app and `krnl`.
//
// A layout's need is worked out as every size it could take at its minimums
// (one per choice of the Calendar's shapes), keeping only those no other beats
// ("pareto"): a row adds widths and takes the tallest, a stack adds heights and
// takes the widest. A layout fits an area when one of its needs does.

import { isLeaf, type Item, type LayoutWindow } from './splitLayout';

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

/** Every size `item` can take with all its windows at their minimums (none beaten by another). */
export function needsOf(item: Item): Size[] {
  if (isLeaf(item)) return [...(WINDOW_MINS[item.window] ?? [{ width: 240, height: 240 }])];
  const along = item.dir === 'row' ? 'width' : 'height';
  const across = along === 'width' ? 'height' : 'width';
  let acc: Size[] = [{ width: 0, height: 0 }];
  item.parts.forEach((p, i) => {
    const next: Size[] = [];
    for (const a of acc) for (const n of needsOf(p.item)) {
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
 * The least `item` needs along `axis` when it has `cross` px the other way:
 * the Station's dividers stop there. With no need that fits `cross`, the
 * smallest there is.
 */
export function minAlong(item: Item, axis: 'width' | 'height', cross: number): number {
  const other = axis === 'width' ? 'height' : 'width';
  const needs = needsOf(item);
  const ok = needs.filter((n) => n[other] <= cross);
  return Math.min(...(ok.length ? ok : needs).map((n) => n[axis]));
}
