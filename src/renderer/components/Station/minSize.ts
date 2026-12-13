/**
 * Decision 59 / 73 — a Station window has a real, good minimum size.
 *
 * The minimums themselves, the Calendar's two shapes and the fit check live in
 * `shared/windowSizes.ts` (one source for the app and `krnl`); this file turns
 * them into what the Station's resizable panels need, and reads the Station's
 * area from the page.
 */

import type { Item } from '../../../shared/splitLayout';
import { minAlong, SPLIT_GAP, type Floor, type Size } from '../../../shared/windowSizes';

export { SPLIT_GAP };

/** Kept for older callers: the smallest any window may be. */
export const MIN_WINDOW = { width: 240, height: 240 } as const;

/** What each part of a split needs along `axis` when the split is `cross` px the other way. */
export function partNeeds(items: readonly Item[], axis: 'width' | 'height', cross: number, floor?: Floor): number[] {
  return items.map((it) => minAlong(it, axis, cross, floor));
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
  const k = total > room ? (room * 0.98) / total : 1;
  return mins.map((m) => `${Math.floor(((m * k) / containerPx) * 1000) / 10}%`);
}

/** The minimum as a percent string for a panel among `count` in a row `containerPx` long (older callers). */
export function minSizeOf(px: number, containerPx: number, count: number): string {
  if (!(containerPx > 0)) return '0%';
  const fair = 100 / Math.max(1, count);
  const want = (px / containerPx) * 100;
  return `${Math.round(Math.min(fair * 0.9, want) * 10) / 10}%`;
}

/** My layout's drawing area right now (the Station's split area), or null when it is not on screen. */
export function splitAreaSize(): Size | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector<HTMLElement>('[data-split-area]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? { width: r.width, height: r.height } : null;
}
