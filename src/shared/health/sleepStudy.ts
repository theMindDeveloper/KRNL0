// What nights mean for study and work (health-biometrics F91). Built on what
// holds up (docs/research/study-coach-science.md 2.3): how long you sleep over
// a week and how regular it is go with better results; one night, and the exact
// stages a watch gives, do not. So: the week, the bedtime, the days after, and
// when to be asleep tonight. Planning help, never a verdict. Pure.

import type { SleepSpan } from './sleepSpans';

/** Adults do worse under this, also when they do not feel it. */
export const ENOUGH_MIN = 420;
/** Days each side needs before the two are compared. */
export const MIN_DAYS = 3;
/** A day counts as worked from this much focus. */
const WORKED_MIN = 15;

export interface StudyNight {
  /** The local day it ended on. */
  date: string;
  span: SleepSpan;
  start: number;
  end: number;
  asleep: number;
  /** Minutes after noon of the evening it began, so 23:30 and 00:30 are an hour apart. */
  bed: number;
  wake: number;
}

const ymd = (ms: number): string => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const sinceNoon = (ms: number): number => { const d = new Date(ms); return (d.getHours() * 60 + d.getMinutes() - 720 + 1440) % 1440; };
const middle = (v: readonly number[]): number => { const s = [...v].sort((a, b) => a - b); const n = s.length; return n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2; };
/** Minutes from `a` to `b` round the clock, -720 to 720. */
const round = (a: number, b: number): number => ((b - a + 720) % 1440 + 1440) % 1440 - 720;
/** The middle of clock times: 23:30, 00:30 and 15:00 have one, whatever hour a list of them starts at. */
const middleClock = (v: readonly number[]): number => {
  const far = (c: number): number => v.reduce((s, x) => s + Math.abs(round(c, x)), 0);
  const c = v.reduce((best, x) => (far(x) < far(best) ? x : best), v[0]!);
  return (c + middle(v.map((x) => round(c, x))) + 1440) % 1440;
};
const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

/** From this long on a sleep counts as one, whatever hour it was and whatever the watch calls it. */
export const LONG_NAP_MIN = 180;

/** Every real sleep, oldest first: nights, and long ones by day (someone who sleeps from 15:00 to 21:00 has no "night"). */
export function studySleeps(spans: readonly SleepSpan[]): StudyNight[] {
  const out: StudyNight[] = [];
  for (const span of spans) {
    const start = Date.parse(span.start);
    const end = Date.parse(span.end);
    if (!(end > start) || (span.nap && span.minutesAsleep < LONG_NAP_MIN)) continue;
    out.push({ date: ymd(end), span, start, end, asleep: span.minutesAsleep, bed: sinceNoon(start), wake: sinceNoon(end) });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** The day's sleep, oldest first, one per day: its longest. */
export function studyNights(spans: readonly SleepSpan[]): StudyNight[] {
  const byDay = new Map<string, StudyNight>();
  for (const s of studySleeps(spans)) if ((byDay.get(s.date)?.asleep ?? -1) < s.asleep) byDay.set(s.date, s);
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export interface SleepWeek {
  nights: number;
  /** Mean minutes asleep. */
  average: number;
  /** Nights of seven hours or more. */
  enough: number;
  /** Usual bedtime and wake-up, minutes after noon. */
  bed: number;
  wake: number;
  /** How far bedtimes lie from the usual one, on average; null under four nights. */
  shift: number | null;
}

export function sleepWeek(nights: readonly StudyNight[]): SleepWeek | null {
  if (!nights.length) return null;
  const bed = middleClock(nights.map((n) => n.bed));
  return {
    nights: nights.length,
    average: Math.round(mean(nights.map((n) => n.asleep))),
    enough: nights.filter((n) => n.asleep >= ENOUGH_MIN).length,
    bed, wake: middleClock(nights.map((n) => n.wake)),
    shift: nights.length >= 4 ? Math.round(mean(nights.map((n) => Math.abs(round(bed, n.bed))))) : null,
  };
}

export interface DayWork { date: string; focusMin: number; meanLoad: number | null }
export interface AfterGroup { days: number; focusMin: number; load: number | null }

/** Focus and effort on worked days after a night of seven hours or more, and after a shorter one. */
export function daysAfter(nights: readonly StudyNight[], days: readonly DayWork[], today: string): { enough: AfterGroup; short: AfterGroup; known: boolean } {
  const asleep = new Map(nights.map((n) => [n.date, n.asleep]));
  const group = (want: (min: number) => boolean): AfterGroup => {
    // Today is not over, and a day off says nothing about the night before it.
    const list = days.filter((d) => d.date < today && d.focusMin >= WORKED_MIN && asleep.has(d.date) && want(asleep.get(d.date)!));
    const loads = list.map((d) => d.meanLoad).filter((l): l is number => l !== null);
    return { days: list.length, focusMin: list.length ? Math.round(mean(list.map((d) => d.focusMin))) : 0, load: loads.length >= MIN_DAYS ? Math.round(mean(loads)) : null };
  };
  const enough = group((m) => m >= ENOUGH_MIN);
  const short = group((m) => m < ENOUGH_MIN);
  return { enough, short, known: enough.days >= MIN_DAYS && short.days >= MIN_DAYS };
}

export interface TonightPlan {
  /** The moments, ms. */
  asleepBy: number;
  wakeAt: number;
  needMin: number;
  /** Whether the first plan sets the wake-up (else it is your usual one). */
  early: boolean;
  /** Set for sleep that moves around: worked out from when you last woke up, not from a usual night. */
  next?: true;
}
/** Bedtimes this far from the usual one, on average: there is no usual night to plan with. */
export const MOVING_MIN = 120;
/** A last sleep older than this is not the last one: the watch was not worn, or did not sync. */
const STALE_MS = 30 * 3_600_000;
/** Time between getting up and the first plan. */
export const READY_MIN = 60;

/**
 * When to be asleep for a full night: up at your usual time, or an hour before
 * the morning's first plan when that is earlier. `morning` is its local midnight.
 */
export function tonight(morning: number, week: SleepWeek | null, firstPlanMin: number | null, usualMin: number | null | undefined): TonightPlan | null {
  const usualWake = week ? (week.wake + 720) % 1440 : null;
  const forPlan = firstPlanMin === null ? null : firstPlanMin - READY_MIN;
  if (usualWake === null && forPlan === null) return null;
  const early = forPlan !== null && (usualWake === null || forPlan < usualWake);
  const wake = early ? forPlan! : usualWake!;
  const needMin = Math.min(540, Math.max(ENOUGH_MIN, Math.round((usualMin ?? ENOUGH_MIN) / 5) * 5));
  return { asleepBy: morning + (wake - needMin) * 60_000, wakeAt: morning + wake * 60_000, needMin, early };
}

/**
 * When to sleep next for someone whose sleep moves around. A night at "your
 * usual time" means nothing to them, so it goes by the body: after a day awake
 * (24 hours less the sleep you need) from when you last woke up. A plan in the
 * middle of that sleep brings it forward, up an hour before. `plans`: when the
 * coming ones start (ms). Null when the last sleep is not known.
 */
export function nextSleep(now: number, lastEnd: number | null, plans: readonly number[], usualMin: number | null | undefined): TonightPlan | null {
  if (lastEnd === null || lastEnd > now || now - lastEnd > STALE_MS) return null;
  const need = Math.min(540, Math.max(ENOUGH_MIN, Math.round((usualMin ?? ENOUGH_MIN) / 5) * 5));
  const step = 10 * 60_000;
  const start = Math.max(now, Math.round((lastEnd + (1440 - need) * 60_000) / step) * step);
  const up = start + need * 60_000;
  const inTheWay = [...plans].sort((a, b) => a - b).find((p) => p > start && p - READY_MIN * 60_000 < up);
  if (inTheWay === undefined) return { asleepBy: start, wakeAt: up, needMin: need, early: false, next: true };
  const wakeAt = inTheWay - READY_MIN * 60_000;
  const asleepBy = Math.max(now, wakeAt - need * 60_000);
  const left = Math.round((wakeAt - asleepBy) / 60_000);
  // Under an hour and a half left before it: no sleep to plan there, the body's own time stays.
  if (left < 90) return { asleepBy: start, wakeAt: up, needMin: need, early: false, next: true };
  return { asleepBy, wakeAt, needMin: left, early: true, next: true };
}
