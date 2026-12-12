// Readiness per night (F10). Nightly HRV on a log scale: its 7-day rolling
// mean against the normal band (mean ± 0.5 SD) of the 28 nights before — the
// way HRV-guided training reads it, because one night alone is noisy. Resting
// heart rate against its 28-day median; sleep against the personal median.
// Pure.

import { addDaysYMD } from '../ymd';
import { madSd, mean, median, round, sd } from './stats';
import type { DailyHealth } from './types';

export const BASELINE_NIGHTS = 28;
export const MIN_NIGHTS = 5;

export type ReadinessState = 'recovered' | 'normal' | 'strained' | 'unknown';

export interface Readiness {
  date: string;
  state: ReadinessState;
  /** 0–100, 50 = a usual night for you. Null when unknown. */
  score: number | null;
  hrv: { tonight: number | null; avg7: number | null; bandLow: number | null; bandHigh: number | null; position: 'below' | 'within' | 'above' | null };
  restingHr: { tonight: number | null; median: number | null; delta: number | null };
  sleep: { minutes: number | null; median: number | null; efficiency: number | null };
  reasons: string[];
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

function prior(days: Record<string, DailyHealth>, date: string, n: number, pick: (d: DailyHealth) => number | undefined): number[] {
  const out: number[] = [];
  for (let i = 1; i <= n; i++) {
    const v = days[addDaysYMD(date, -i)];
    const x = v ? pick(v) : undefined;
    if (typeof x === 'number' && Number.isFinite(x)) out.push(x);
  }
  return out;
}

export function readinessFor(days: Record<string, DailyHealth>, date: string): Readiness {
  const d = days[date] ?? {};
  const reasons: string[] = [];

  // HRV (log RMSSD)
  const lnPrior = prior(days, date, BASELINE_NIGHTS, (x) => (x.hrvRmssd ? Math.log(x.hrvRmssd) : undefined));
  const last7 = [d.hrvRmssd ? Math.log(d.hrvRmssd) : NaN, ...prior(days, date, 6, (x) => (x.hrvRmssd ? Math.log(x.hrvRmssd) : undefined))].filter(Number.isFinite);
  let hrvZ = NaN;
  const hrv: Readiness['hrv'] = { tonight: d.hrvRmssd ?? null, avg7: null, bandLow: null, bandHigh: null, position: null };
  if (lnPrior.length >= MIN_NIGHTS && last7.length >= 3) {
    const m = mean(lnPrior);
    const s = Math.max(0.03, sd(lnPrior) || 0.03);
    const avg = mean(last7);
    hrvZ = (avg - m) / s;
    hrv.avg7 = round(Math.exp(avg), 1);
    hrv.bandLow = round(Math.exp(m - 0.5 * s), 1);
    hrv.bandHigh = round(Math.exp(m + 0.5 * s), 1);
    hrv.position = hrvZ < -0.5 ? 'below' : hrvZ > 0.5 ? 'above' : 'within';
    if (hrv.position === 'below') reasons.push(`HRV's 7-night average (${hrv.avg7} ms) is under your usual band (${hrv.bandLow}–${hrv.bandHigh} ms)`);
    if (hrv.position === 'above') reasons.push(`HRV's 7-night average (${hrv.avg7} ms) is above your usual band`);
  }

  // Resting heart rate
  const rPrior = prior(days, date, BASELINE_NIGHTS, (x) => x.restingHr);
  const restingHr: Readiness['restingHr'] = { tonight: d.restingHr ?? null, median: null, delta: null };
  let rhrZ = NaN;
  if (rPrior.length >= MIN_NIGHTS && d.restingHr) {
    const med = median(rPrior);
    const spread = Math.max(1.5, madSd(rPrior) || 1.5);
    restingHr.median = round(med, 1);
    restingHr.delta = round(d.restingHr - med, 1);
    rhrZ = (d.restingHr - med) / spread;
    if (restingHr.delta >= 3) reasons.push(`resting heart rate is ${restingHr.delta} bpm over your usual ${restingHr.median}`);
    if (restingHr.delta <= -3) reasons.push(`resting heart rate is ${Math.abs(restingHr.delta)} bpm under your usual ${restingHr.median}`);
  }

  // Sleep
  const sPrior = prior(days, date, BASELINE_NIGHTS, (x) => x.sleep?.minutesAsleep);
  const sleep: Readiness['sleep'] = { minutes: d.sleep?.minutesAsleep ?? null, median: null, efficiency: d.sleep ? round(d.sleep.efficiency, 2) : null };
  let sleepZ = NaN;
  if (sPrior.length >= MIN_NIGHTS && d.sleep) {
    const med = median(sPrior);
    sleep.median = Math.round(med);
    sleepZ = (d.sleep.minutesAsleep - med) / Math.max(20, madSd(sPrior) || 20);
    const short = d.sleep.minutesAsleep < 0.85 * med;
    if (short) reasons.push(`slept ${fmtH(d.sleep.minutesAsleep)}, under your usual ${fmtH(med)}`);
    if (d.sleep.efficiency < 0.8) reasons.push(`restless night (${Math.round(d.sleep.efficiency * 100)}% of time in bed asleep)`);
  }

  const parts = [Number.isFinite(hrvZ), Number.isFinite(rhrZ), Number.isFinite(sleepZ)].filter(Boolean).length;
  if (!Number.isFinite(hrvZ) && !Number.isFinite(rhrZ)) {
    return { date, state: 'unknown', score: null, hrv, restingHr, sleep, reasons: reasons.length ? reasons : ['not enough nights yet to know your usual'] };
  }
  const score = Math.round(clamp(
    50
    + (Number.isFinite(hrvZ) ? 12 * clamp(hrvZ, -2.5, 2.5) : 0)
    - (Number.isFinite(rhrZ) ? 10 * clamp(rhrZ, -2.5, 2.5) : 0)
    + (Number.isFinite(sleepZ) ? 6 * clamp(sleepZ, -2.5, 2.5) : 0),
    0, 100,
  ));
  // Smaller pulls on the score, so a state is never left without a why.
  if (Number.isFinite(hrvZ) && hrv.position === 'within' && hrvZ <= -0.25) reasons.push(`HRV a little under your usual (${hrv.avg7} ms, 7 nights)`);
  if (Number.isFinite(rhrZ) && (restingHr.delta ?? 0) > 0 && (restingHr.delta ?? 0) < 3 && rhrZ >= 0.5) reasons.push(`resting heart rate a little up (+${restingHr.delta} bpm)`);
  if (Number.isFinite(sleepZ) && sleepZ <= -0.5 && !reasons.some((x) => x.startsWith('slept'))) reasons.push(`a bit less sleep than usual (${fmtH(sleep.minutes!)})`);
  const shortSleep = sleep.minutes !== null && sleep.median !== null && sleep.minutes < 0.85 * sleep.median;
  const strained = score < 35 || (hrv.position === 'below' && ((restingHr.delta ?? 0) >= 3 || shortSleep));
  const state: ReadinessState = strained ? 'strained' : score >= 65 && hrv.position !== 'below' ? 'recovered' : 'normal';
  if (!reasons.length) reasons.push(parts > 1 ? 'everything in your usual range' : 'in your usual range');
  return { date, state, score, hrv, restingHr, sleep, reasons };
}

export function fmtH(min: number): string {
  const m = Math.round(min);
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}
