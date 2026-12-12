// Folding raw Google Health samples into minutes (F4, F5), and reading a run of
// minute days back as one continuous series for the analytics. Pure.

import { DAY_MS, MINUTES_PER_DAY, MINUTE_MS, type MinuteDay } from './types';

export interface HrSample { t: number; bpm: number; /** Google's motion context said the wearer was moving. */ moving?: boolean }
export interface HrvSample { t: number; rmssd: number }
export interface StepsInterval { start: number; end: number; count: number }

const nulls = (): Array<number | null> => new Array<number | null>(MINUTES_PER_DAY).fill(null);

export function emptyDay(date: string): MinuteDay {
  return { v: 1, date, hr: nulls(), hrMin: nulls(), hrMax: nulls(), hrN: nulls(), steps: nulls(), hrv: nulls() };
}

/** 00:00 UTC of a YYYY-MM-DD, in ms. */
export function utcDayStart(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function utcDateOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Every UTC date from `from` to `to` inclusive. */
export function utcDates(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = utcDayStart(from), end = utcDayStart(to); t <= end; t += DAY_MS) out.push(utcDateOf(t));
  return out;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Heart rate of one UTC day, folded per minute (mean, min, max, count). Samples outside the day are ignored. */
export function foldHeartRate(date: string, samples: readonly HrSample[]): Pick<MinuteDay, 'hr' | 'hrMin' | 'hrMax' | 'hrN' | 'move'> {
  const start = utcDayStart(date);
  const sum = new Array<number>(MINUTES_PER_DAY).fill(0);
  const moving = new Array<number>(MINUTES_PER_DAY).fill(0);
  let anyMotion = false;
  const out = { hr: nulls(), hrMin: nulls(), hrMax: nulls(), hrN: nulls() };
  for (const s of samples) {
    if (!Number.isFinite(s.bpm) || s.bpm < 25 || s.bpm > 240) continue;
    const i = Math.floor((s.t - start) / MINUTE_MS);
    if (i < 0 || i >= MINUTES_PER_DAY) continue;
    sum[i]! += s.bpm;
    if (s.moving !== undefined) anyMotion = true;
    if (s.moving) moving[i]! += 1;
    out.hrN[i] = (out.hrN[i] ?? 0) + 1;
    out.hrMin[i] = Math.min(out.hrMin[i] ?? Infinity, s.bpm);
    out.hrMax[i] = Math.max(out.hrMax[i] ?? -Infinity, s.bpm);
  }
  for (let i = 0; i < MINUTES_PER_DAY; i++) {
    const n = out.hrN[i];
    if (n) out.hr[i] = round1(sum[i]! / n);
  }
  if (!anyMotion) return out;
  return { ...out, move: out.hrN.map((n, i) => (n ? Math.round((100 * moving[i]!) / n) / 100 : null)) };
}

/** HRV samples of one UTC day, mean RMSSD per minute. */
export function foldHrv(date: string, samples: readonly HrvSample[]): Array<number | null> {
  const start = utcDayStart(date);
  const sum = new Array<number>(MINUTES_PER_DAY).fill(0);
  const n = new Array<number>(MINUTES_PER_DAY).fill(0);
  for (const s of samples) {
    if (!Number.isFinite(s.rmssd) || s.rmssd <= 0 || s.rmssd > 300) continue;
    const i = Math.floor((s.t - start) / MINUTE_MS);
    if (i < 0 || i >= MINUTES_PER_DAY) continue;
    sum[i]! += s.rmssd;
    n[i]! += 1;
  }
  return n.map((c, i) => (c ? round1(sum[i]! / c) : null));
}

/**
 * Step intervals of one UTC day, per minute. An interval longer than a minute
 * is spread over the minutes it covers by overlap, so totals stay exact.
 */
export function foldSteps(date: string, intervals: readonly StepsInterval[]): Array<number | null> {
  const start = utcDayStart(date);
  const end = start + DAY_MS;
  const out = new Array<number>(MINUTES_PER_DAY).fill(0);
  const seen = new Array<boolean>(MINUTES_PER_DAY).fill(false);
  for (const iv of intervals) {
    if (!Number.isFinite(iv.count) || iv.count < 0 || !(iv.end > iv.start)) continue;
    const a = Math.max(iv.start, start);
    const b = Math.min(iv.end, end);
    if (b <= a) continue;
    const len = iv.end - iv.start;
    for (let i = Math.floor((a - start) / MINUTE_MS); i < MINUTES_PER_DAY && start + i * MINUTE_MS < b; i++) {
      const ms = Math.max(a, start + i * MINUTE_MS);
      const me = Math.min(b, start + (i + 1) * MINUTE_MS);
      if (me <= ms) continue;
      out[i]! += (iv.count * (me - ms)) / len;
      seen[i] = true;
    }
  }
  return out.map((v, i) => (seen[i] ? Math.round(v) : null));
}

/**
 * Rebuild a day (F4): each type given replaces that type's arrays entirely;
 * a type not given (its fetch failed or its scope is off) keeps what `prev` had.
 */
export function buildDay(
  date: string,
  parts: { hr?: readonly HrSample[]; steps?: readonly StepsInterval[]; hrv?: readonly HrvSample[] },
  prev?: MinuteDay | null,
): MinuteDay {
  const base = prev && prev.date === date ? { ...prev } : emptyDay(date);
  delete base.demo;
  if (parts.hr) {
    delete base.move;
    const keep = base.ble ? { hr: base.hr, hrMin: base.hrMin, hrMax: base.hrMax, hrN: base.hrN, ble: base.ble } : null;
    Object.assign(base, foldHeartRate(date, parts.hr));
    delete base.ble;
    // F67: a Bluetooth minute stays where Google still has none
    if (keep) keepBle(base, keep, 0);
  }
  if (parts.steps) base.steps = foldSteps(date, parts.steps);
  if (parts.hrv) base.hrv = foldHrv(date, parts.hrv);
  return base;
}

/** F67: from minute `from` on, puts back the Bluetooth minutes of `prev` where `out` has no heart rate (Google's minute wins). */
function keepBle(out: MinuteDay, prev: Pick<MinuteDay, 'hr' | 'hrMin' | 'hrMax' | 'hrN' | 'ble'>, from: number): void {
  if (!prev.ble) return;
  const ble = out.ble ? [...out.ble] : nulls();
  for (let i = from; i < MINUTES_PER_DAY; i++) ble[i] = null;
  let any = false;
  for (let i = 0; i < MINUTES_PER_DAY; i++) {
    if (i >= from && prev.ble[i] === 1 && out.hr[i] == null && prev.hr[i] != null) {
      out.hr[i] = prev.hr[i]!; out.hrMin[i] = prev.hrMin[i] ?? null; out.hrMax[i] = prev.hrMax[i] ?? null; out.hrN[i] = prev.hrN[i] ?? null; ble[i] = 1;
    }
    if (ble[i] === 1) any = true;
  }
  if (any) out.ble = ble; else delete out.ble;
}

export function dayHasData(d: MinuteDay): boolean {
  return d.hr.some((x) => x !== null) || d.steps.some((x) => x !== null) || d.hrv.some((x) => x !== null);
}

/**
 * A continuous run of minutes from `start` (ms, minute-aligned) for the
 * analytics: NaN where nothing was measured.
 */
export interface MinuteSeries {
  start: number;
  length: number;
  hr: Float64Array;
  steps: Float64Array;
  hrv: Float64Array;
  /** Share of moving samples (NaN = unknown). */
  move: Float64Array;
  demo: boolean;
}

export function seriesFromDays(days: readonly MinuteDay[], fromMs: number, toMs: number): MinuteSeries {
  const start = Math.floor(fromMs / MINUTE_MS) * MINUTE_MS;
  const length = Math.max(0, Math.ceil((toMs - start) / MINUTE_MS));
  const hr = new Float64Array(length).fill(NaN);
  const steps = new Float64Array(length).fill(NaN);
  const hrv = new Float64Array(length).fill(NaN);
  const move = new Float64Array(length).fill(NaN);
  let demo = false;
  for (const d of days) {
    const ds = utcDayStart(d.date);
    if (!Number.isFinite(ds)) continue;
    if (d.demo) demo = true;
    const off = Math.round((ds - start) / MINUTE_MS);
    for (let i = 0; i < MINUTES_PER_DAY; i++) {
      const j = off + i;
      if (j < 0 || j >= length) continue;
      const h = d.hr[i];
      const s = d.steps[i];
      const v = d.hrv[i];
      const mv = d.move?.[i];
      if (mv != null) move[j] = mv;
      if (h != null) hr[j] = h;
      if (s != null) steps[j] = s;
      if (v != null) hrv[j] = v;
    }
  }
  return { start, length, hr, steps, hrv, move, demo };
}

/** Index of the minute holding `ms` in `s` (may be out of bounds). */
export const minuteIndex = (s: MinuteSeries, ms: number): number => Math.floor((ms - s.start) / MINUTE_MS);

/** F59: how far back a routine sync re-reads the current day: the last stored minute minus this. */
export const RESYNC_OVERLAP_MIN = 60;

/**
 * The last minute of the day (0-1439) with data from Google: heart rate
 * ('hr', Bluetooth minutes left out, F67: Google may still send the minutes
 * under them), steps ('steps'), or either ('any'); null when none. F78: each
 * type has its own, because the phone's steps can run hours ahead of the
 * watch's heart rate.
 */
export function lastStoredMinute(d: MinuteDay | null | undefined, kind: 'hr' | 'steps' | 'any' = 'any'): number | null {
  if (!d) return null;
  for (let i = MINUTES_PER_DAY - 1; i >= 0; i--) {
    const hr = d.hr[i] != null && d.ble?.[i] !== 1, st = d.steps[i] != null;
    if (kind === 'hr' ? hr : kind === 'steps' ? st : hr || st) return i;
  }
  return null;
}

/**
 * F59: where a routine sync starts reading the current UTC day (ms): the last
 * stored minute minus an hour (the phone uploads late and in order), or the
 * day's start when nothing usable is stored.
 */
export function resyncFrom(date: string, prev: MinuteDay | null | undefined, kind: 'hr' | 'steps' | 'any' = 'any'): number {
  const start = utcDayStart(date);
  if (!prev || prev.demo || prev.date !== date) return start;
  const last = lastStoredMinute(prev, kind);
  return last === null ? start : start + Math.max(0, last - RESYNC_OVERLAP_MIN) * MINUTE_MS;
}

/**
 * F59: merges what was read from `fromMs` on into the stored day. Minutes
 * before it are kept as stored; from it on, the new reading replaces them
 * (types that were not read keep their stored minutes).
 */
export function mergeDayFrom(
  date: string,
  parts: { hr?: readonly HrSample[]; steps?: readonly StepsInterval[]; hrv?: readonly HrvSample[] },
  prev: MinuteDay | null | undefined,
  fromMs: number,
): MinuteDay {
  if (!prev || prev.demo || prev.date !== date) return buildDay(date, parts, prev);
  const from = Math.max(0, Math.min(MINUTES_PER_DAY, Math.floor((fromMs - utcDayStart(date)) / MINUTE_MS)));
  const fresh = buildDay(date, parts, null);
  const out: MinuteDay = { ...prev, hr: [...prev.hr], hrMin: [...prev.hrMin], hrMax: [...prev.hrMax], hrN: [...prev.hrN], steps: [...prev.steps], hrv: [...prev.hrv] };
  delete out.demo;
  const keys: Array<'hr' | 'hrMin' | 'hrMax' | 'hrN' | 'steps' | 'hrv'> = [];
  if (parts.hr) keys.push('hr', 'hrMin', 'hrMax', 'hrN');
  if (parts.steps) keys.push('steps');
  if (parts.hrv) keys.push('hrv');
  for (const k of keys) for (let i = from; i < MINUTES_PER_DAY; i++) out[k][i] = fresh[k][i] ?? null;
  // F67: Bluetooth minutes Google does not have yet stay (Google's minute wins where it has one)
  if (parts.hr && prev.ble) keepBle(out, prev, from);
  if (parts.hr && (fresh.move || prev.move)) {
    const move = prev.move ? [...prev.move] : nulls();
    for (let i = from; i < MINUTES_PER_DAY; i++) move[i] = fresh.move?.[i] ?? null;
    out.move = move;
  }
  return out;
}
