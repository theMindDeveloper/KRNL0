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
const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

/** The nights (no naps), oldest first, one per day. */
export function studyNights(spans: readonly SleepSpan[]): StudyNight[] {
  const byDay = new Map<string, StudyNight>();
  for (const span of spans) {
    if (span.nap) continue;
    const start = Date.parse(span.start);
    const end = Date.parse(span.end);
    if (!(end > start)) continue;
    byDay.set(ymd(end), { date: ymd(end), span, start, end, asleep: span.minutesAsleep, bed: sinceNoon(start), wake: sinceNoon(end) });
  }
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
  const bed = middle(nights.map((n) => n.bed));
  return {
    nights: nights.length,
    average: Math.round(mean(nights.map((n) => n.asleep))),
    enough: nights.filter((n) => n.asleep >= ENOUGH_MIN).length,
    bed, wake: middle(nights.map((n) => n.wake)),
    shift: nights.length >= 4 ? Math.round(mean(nights.map((n) => Math.abs(n.bed - bed)))) : null,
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
}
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
