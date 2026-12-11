/**
 * Decision 59 — a Station window has a real minimum size.
 *
 * react-resizable-panels 4 reads a plain number as PIXELS, so the old
 * `minSize={10}` ("10 %") let a window shrink to 10 px (the owner squeezed
 * the Todos to a sliver).
 *
 * Owner, 2026-12-11: one 240 px floor for every window let the Calendar get so
 * small the product "feels cheap". Each window now has its own GOOD minimum:
 * the smallest size at which it still shows its whole design (header on one
 * line, its main content readable, nothing folded away that matters), checked
 * window by window in every style. A part made of several windows needs the
 * sum of theirs along its direction and the largest across it.
 */

import { isLeaf, type Item, type LayoutWindow } from '../../../shared/splitLayout';

/** Kept for older callers: the smallest any window may be. */
export const MIN_WINDOW = { width: 240, height: 240 } as const;

/** Each window's good minimum, px (window-frame.md, "Minimum sizes"). */
export const MIN_BY_WINDOW: Readonly<Record<LayoutWindow, { width: number; height: number }>> = {
  // Checked one by one in the preview (Tonal, 2026-12-11): the smallest size
  // that still shows the window's whole design.
  calendar: { width: 720, height: 520 }, // owner, 2026-12-11: 560 was "too small to be useful"; a week of readable event names
  pomo: { width: 360, height: 380 },     // the time, task, Today strip and Start
  todo: { width: 320, height: 340 },     // name, seven rows, the add field
  habit: { width: 360, height: 320 },    // the name beside Week / Month / Year
  clock: { width: 340, height: 360 },    // the dial, the date and Day / Week
  analytics: { width: 400, height: 420 },
  term: { width: 340, height: 260 },
  canvas: { width: 360, height: 260 },
};

/** The gap a divider takes between two parts. */
export const SPLIT_GAP = 9;

/** The px an item needs along `axis` ('width' for a row's direction, 'height' for a column's). */
export function minExtentOf(item: Item, axis: 'width' | 'height'): number {
  if (isLeaf(item)) return MIN_BY_WINDOW[item.window]?.[axis] ?? MIN_WINDOW[axis];
  const along = (item.dir === 'row') === (axis === 'width');
  const each = item.parts.map((p) => minExtentOf(p.item, axis));
  return along ? each.reduce((a, b) => a + b, 0) + SPLIT_GAP * (each.length - 1) : Math.max(0, ...each);
}

/**
 * Each part's minimum as a percent of a split `containerPx` long. When the
 * screen is too small for every minimum, all of them shrink by the same factor
 * so the row still fits (the windows then use their compact forms).
 */
export function partMins(mins: readonly number[], containerPx: number): string[] {
  if (!(containerPx > 0)) return mins.map(() => '0%');
  const room = containerPx - SPLIT_GAP * Math.max(0, mins.length - 1);
  const total = mins.reduce((a, b) => a + b, 0);
  const k = total > room * 0.98 ? (room * 0.98) / total : 1;
  return mins.map((m) => `${Math.floor(((m * k) / containerPx) * 1000) / 10}%`);
}

/** The minimum as a percent string for a panel among `count` in a row `containerPx` long (older callers). */
export function minSizeOf(px: number, containerPx: number, count: number): string {
  if (!(containerPx > 0)) return '0%';
  const fair = 100 / Math.max(1, count);
  const want = (px / containerPx) * 100;
  return `${Math.round(Math.min(fair * 0.9, want) * 10) / 10}%`;
}

/** How many px a tree is short of fitting a `w` × `h` area at its windows' minimums (0 = it fits). */
export function shortfallOf(tree: Item | null, w: number, h: number): number {
  if (!tree || !(w > 0) || !(h > 0)) return 0;
  return Math.max(0, minExtentOf(tree, 'width') - w) + Math.max(0, minExtentOf(tree, 'height') - h);
}

/** My layout's drawing area right now (the Station's split area), or null when it is not on screen. */
export function splitAreaSize(): { width: number; height: number } | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector<HTMLElement>('[data-split-area]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? { width: r.width, height: r.height } : null;
}

/**
 * Owner, 2026-12-11 ("yes, enforce"): a change may not squeeze windows under
 * their minimum. It is allowed when the new layout fits the area, or at least
 * fits no worse than the old one (a small screen that never fitted).
 */
export function fitsNoWorse(before: Item | null, after: Item | null, area: { width: number; height: number } | null): boolean {
  if (!area) return true;
  return shortfallOf(after, area.width, area.height) <= shortfallOf(before, area.width, area.height);
}
