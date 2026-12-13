// Session score (F9): how far a study session lifted the heart above the
// wearer's own calm, still baseline. Heart rate only (Decision 76 §5). Pure.

import { blockAt, localHourOf, percentileIn, type Baseline, type HourOf } from './baseline';
import { minuteIndex, type MinuteSeries } from './minutes';
import { finite, mean, median, quantile, round, theilSen } from './stats';
import { MINUTE_MS, type WorkSpan } from './types';

export const MIN_SESSION_MIN = 10;
export const MIN_COVERAGE = 0.4;
export const MIN_STILL_MIN = 8;
export const BIN_MIN = 5;

export type LoadBand = 'calm' | 'steady' | 'high' | 'very high';

/**
 * bpm over calm at which load reaches 63 (1 − 1/e). Mental effort while
 * sitting typically lifts the heart 5–15 bpm; exam-like stress 15–25.
 */
export const LOAD_SCALE_BPM = 12;

/** Load 0–100 from bpm over the calm baseline: +5 → 34, +10 → 57, +15 → 71, +20 → 81, +30 → 92. */
export function loadOf(elevation: number): number {
  return Math.round(100 * (1 - Math.exp(-Math.max(0, elevation) / LOAD_SCALE_BPM)));
}

/** calm < +3.5 bpm · steady < +8 · high < +17 · very high beyond. */
export function bandOf(load: number): LoadBand {
  if (load >= 75) return 'very high';
  if (load >= 50) return 'high';
  if (load >= 25) return 'steady';
  return 'calm';
}

export interface SessionBin {
  /** Minutes from the session start. */
  at: number;
  /** Median still heart rate of the bin, bpm. */
  hr: number | null;
  /** hr − baseline centre. */
  elevation: number | null;
  steps: number;
}

export interface SessionScore {
  id: string;
  taskId: string | null;
  label: string;
  tag: string | null;
  start: string;
  end: string;
  minutes: number;
  /** Still minutes with heart rate ÷ minutes. */
  coverage: number;
  stillMinutes: number;
  status: 'scored' | 'insufficient' | 'no-baseline';
  /** F75: longer than FORGOTTEN_MIN: a timer left running, not scored. */
  forgotten?: true;
  /** 0–100 from bpm over your calm baseline (loadOf). */
  load: number | null;
  /** Share (0–100) of your calm minutes below this session's median still heart rate. */
  abovePct: number | null;
  /** Elevation in units of your calm spread. */
  z: number | null;
  band: LoadBand | null;
  medianHr: number | null;
  /** bpm over the calm baseline centre. */
  elevation: number | null;
  /** 90th-percentile elevation. */
  peak: number | null;
  /** bpm per 10 minutes (Theil–Sen), sessions of 20+ minutes. */
  drift: number | null;
  /** First 5 still minutes minus the session median. */
  warmup: number | null;
  /** Last 5 work minutes minus minutes 3–8 after (still only): how far it came down. */
  recovery: number | null;
  steps: number;
  /** Mean daytime RMSSD when the device gave any (rare). */
  hrv: number | null;
  baselineHr: number | null;
  bins: SessionBin[];
}

function stillVals(s: MinuteSeries, still: Uint8Array, a: number, b: number, skip?: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = Math.max(0, a); i < Math.min(s.length, b); i++) if (still[i] && !skip?.[i]) out.push(s.hr[i]!);
  return out;
}

/**
 * F75: a work span longer than this without a break is a timer left running:
 * it counts in Focused (as Analytics counts it) but is left out of effort
 * scoring, the usual stretch, break nudges and the coach. One rule for all
 * (the coach's forgottenTimerMin is this number).
 */
export const FORGOTTEN_MIN = 240;

/** The running timer's span (the Health window's Now) carries this id. */
export const LIVE_SPAN_ID = 'live';

/**
 * Score one work span. Returns null for spans shorter than MIN_SESSION_MIN or
 * outside the series; `anyLength` keeps a short one (the running timer: Now
 * follows it from its first minute, unscored until there is enough data).
 */
export function scoreSession(
  span: WorkSpan,
  s: MinuteSeries,
  still: Uint8Array,
  baseline: Baseline,
  opts: { otherWork?: Uint8Array; hourOf?: HourOf; anyLength?: boolean } = {},
): SessionScore | null {
  // a block's minutes are the work in it: the pauses between its pieces are not (F74, audit)
  const minutes = Math.round((span.worked ?? span.end - span.start) / MINUTE_MS);
  if (minutes < MIN_SESSION_MIN && !opts.anyLength) return null;
  const hourOf = opts.hourOf ?? localHourOf;
  const a = minuteIndex(s, span.start);
  const b = a + minutes;
  if (b <= 0 || a >= s.length) return null;

  const idx: number[] = [];
  const vals: number[] = [];
  let steps = 0;
  for (let i = Math.max(0, a); i < Math.min(s.length, b); i++) {
    if (Number.isFinite(s.steps[i]!)) steps += s.steps[i]!;
    if (still[i]) { idx.push(i - a); vals.push(s.hr[i]!); }
  }
  const coverage = vals.length / minutes;
  const hrvs = finite(Array.from(s.hrv.subarray(Math.max(0, a), Math.min(s.length, b))));
  const bl = blockAt(baseline, (span.start + span.end) / 2, hourOf);
  const base = {
    id: span.id, taskId: span.taskId, label: span.label, tag: span.tag,
    start: new Date(span.start).toISOString(), end: new Date(span.end).toISOString(),
    minutes, coverage: round(coverage, 2), stillMinutes: vals.length, steps: Math.round(steps),
    hrv: hrvs.length ? round(mean(hrvs), 1) : null,
    baselineHr: bl ? round(bl.center, 1) : null,
  };
  const empty = { load: null, abovePct: null, z: null, band: null, medianHr: null, elevation: null, peak: null, drift: null, warmup: null, recovery: null };
  // F75: a timer left running is not scored (hours of sitting would read as one long session)
  if (minutes > FORGOTTEN_MIN) return { ...base, ...empty, status: 'insufficient', forgotten: true, bins: [] };

  // 5-minute bins (also for unscored sessions: the window can still draw them).
  const bins: SessionBin[] = [];
  for (let k = 0; k * BIN_MIN < minutes; k++) {
    const lo = a + k * BIN_MIN;
    const hi = Math.min(b, lo + BIN_MIN);
    const v = stillVals(s, still, lo, hi);
    let st = 0;
    for (let i = Math.max(0, lo); i < Math.min(s.length, hi); i++) if (Number.isFinite(s.steps[i]!)) st += s.steps[i]!;
    const hr = v.length ? round(median(v), 1) : null;
    bins.push({ at: k * BIN_MIN, hr, elevation: hr !== null && bl ? round(hr - bl.center, 1) : null, steps: Math.round(st) });
  }

  if (!bl) return { ...base, ...empty, status: 'no-baseline', bins };
  if (coverage < MIN_COVERAGE || vals.length < MIN_STILL_MIN) return { ...base, ...empty, status: 'insufficient', bins };

  const med = median(vals);
  const load = loadOf(med - bl.center);
  const drift = minutes >= 20 && vals.length >= 15 ? theilSen(idx, vals) * 10 : NaN;
  const first = vals.slice(0, 5);
  const last = stillVals(s, still, b - 5, b);
  const after = stillVals(s, still, b + 3, b + 8, opts.otherWork);
  return {
    ...base,
    status: 'scored',
    load,
    abovePct: Math.round(percentileIn(bl, med)),
    z: round((med - bl.center) / bl.spread, 1),
    band: bandOf(load),
    medianHr: round(med, 1),
    elevation: round(med - bl.center, 1),
    peak: round(quantile(vals, 0.9) - bl.center, 1),
    drift: Number.isFinite(drift) ? round(drift, 1) : null,
    warmup: first.length >= 3 ? round(mean(first) - med, 1) : null,
    recovery: last.length >= 2 && after.length >= 2 ? round(median(last) - median(after), 1) : null,
    bins,
  };
}
