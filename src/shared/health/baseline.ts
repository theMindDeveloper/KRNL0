// Still minutes (F7) and the personal calm baseline (F8). Pure.
//
// Heart rate is mostly movement. A minute only says something about mental
// load when the body is still and has been still long enough to settle: no
// steps that minute (a few from wrist fidgeting are allowed) and no walking in
// the minutes before. The baseline is the wearer's own still heart rate while
// NOT working and NOT asleep, so a session is compared with "you, sitting
// calmly at the same time of day".

import type { MinuteSeries } from './minutes';
import { minuteIndex } from './minutes';
import { madSd, median } from './stats';
import { MINUTE_MS, type WorkSpan } from './types';

/** Steps in a minute still counted as "no steps" (typing, fidgeting). */
export const STILL_MAX_STEPS = 3;
/** A minute with more steps than this is walking… */
export const WALK_STEPS = 20;
/** …and the heart needs this many minutes after it to settle. */
export const SETTLE_MIN = 8;
/** Below this many calm minutes there is no baseline (F8). */
export const MIN_BASELINE_MINUTES = 120;
/** A 4-hour block needs this many calm minutes to get its own centre. */
export const MIN_BLOCK_MINUTES = 60;
/** After a work span the heart is still coming down: not calm yet. */
export const AFTER_WORK_PAD_MIN = 10;
/** Spread is never taken under this (bpm): a very steady baseline would make every rise look huge. */
export const MIN_SPREAD = 2;

export type HourOf = (ms: number) => number;
export const localHourOf: HourOf = (ms) => new Date(ms).getHours();

/** 1 = still minute with heart rate (F7). */
export function stillMask(s: MinuteSeries): Uint8Array {
  const out = new Uint8Array(s.length);
  let lastWalk = -Infinity;
  for (let i = 0; i < s.length; i++) {
    const st = s.steps[i]!;
    if (Number.isFinite(st) && st > WALK_STEPS) lastWalk = i;
    const mv = s.move[i]!;
    // No step data (scope off): Google's own motion context stands in for walking.
    if (!Number.isFinite(st) && Number.isFinite(mv) && mv > 0.5) lastWalk = i;
    const stepsOk = !Number.isFinite(st) || st <= STILL_MAX_STEPS;
    const moveOk = !Number.isFinite(mv) || mv <= 0.5;
    if (Number.isFinite(s.hr[i]!) && stepsOk && moveOk && i - lastWalk > SETTLE_MIN) out[i] = 1;
  }
  return out;
}

export interface BaselineBlock {
  center: number;
  spread: number;
  n: number;
  /** Sorted calm heart rates, for percentiles. */
  sorted: number[];
}

export interface Baseline {
  ok: boolean;
  /** Calm minutes used. */
  n: number;
  all: BaselineBlock | null;
  /** Six 4-hour blocks of the local day (00–04, 04–08, …). */
  blocks: Array<BaselineBlock | null>;
}

function block(vals: number[]): BaselineBlock {
  const sorted = [...vals].sort((a, b) => a - b);
  const spread = madSd(sorted);
  return { center: median(sorted), spread: Math.max(MIN_SPREAD, Number.isFinite(spread) ? spread : MIN_SPREAD), n: sorted.length, sorted };
}

/** Mark minutes inside [start, end) of each interval. */
export function maskIntervals(s: MinuteSeries, intervals: ReadonlyArray<{ start: number; end: number }>, padAfterMin = 0): Uint8Array {
  const out = new Uint8Array(s.length);
  for (const iv of intervals) {
    const a = Math.max(0, minuteIndex(s, iv.start));
    const b = Math.min(s.length, Math.ceil((iv.end - s.start) / MINUTE_MS) + padAfterMin);
    for (let i = a; i < b; i++) out[i] = 1;
  }
  return out;
}

/**
 * The calm baseline (F8) from the still minutes of `s` that are outside work
 * (plus a settling pad) and outside sleep.
 */
export function buildBaseline(
  s: MinuteSeries,
  still: Uint8Array,
  work: readonly WorkSpan[],
  sleep: ReadonlyArray<{ start: number; end: number }>,
  hourOf: HourOf = localHourOf,
): Baseline {
  const busy = maskIntervals(s, work.filter((w) => w.kind === 'work'), AFTER_WORK_PAD_MIN);
  const asleep = maskIntervals(s, sleep);
  const byBlock: number[][] = [[], [], [], [], [], []];
  const all: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (!still[i] || busy[i] || asleep[i]) continue;
    const v = s.hr[i]!;
    all.push(v);
    byBlock[Math.min(5, Math.floor(hourOf(s.start + i * MINUTE_MS) / 4))]!.push(v);
  }
  if (all.length < MIN_BASELINE_MINUTES) return { ok: false, n: all.length, all: null, blocks: [null, null, null, null, null, null] };
  return {
    ok: true,
    n: all.length,
    all: block(all),
    blocks: byBlock.map((b) => (b.length >= MIN_BLOCK_MINUTES ? block(b) : null)),
  };
}

/** The block for a moment (its own 4-hour block when it has one, else the whole day). */
export function blockAt(b: Baseline, ms: number, hourOf: HourOf = localHourOf): BaselineBlock | null {
  if (!b.ok) return null;
  return b.blocks[Math.min(5, Math.floor(hourOf(ms) / 4))] ?? b.all;
}

/** Share (0–100) of calm minutes below `v` (ties count half). */
export function percentileIn(bl: BaselineBlock, v: number): number {
  const a = bl.sorted;
  let lo = 0; let hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m]! < v) lo = m + 1; else hi = m; }
  let eq = lo;
  while (eq < a.length && a[eq] === v) eq++;
  return (100 * (lo + (eq - lo) / 2)) / a.length;
}
