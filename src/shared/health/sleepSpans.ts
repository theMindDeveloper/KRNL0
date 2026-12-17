// Sleep on the Calendar (health-biometrics F88): the nights and naps of some
// days as plain spans. Read when drawn, never stored on the board. Pure.

import { addDaysYMD } from '../ymd';
import { stagesOf } from './stages';
import type { DailyHealth } from './types';

export interface SleepSpan {
  /** ISO. */
  start: string;
  end: string;
  nap: boolean;
  minutesAsleep: number;
  /** F89: the night's stages (stages.ts), when the watch gave them. */
  stages?: string;
}

export interface SleepOnCalendar {
  spans: SleepSpan[];
  /** Whether any sleep is stored at all (no watch connected: false). */
  any: boolean;
  /** The middle of the last 30 nights' minutes asleep; null under five nights. */
  usualMin?: number | null;
}

/** Every night and nap that touches the local days from..to (a night is filed on the day it ends). */
export function sleepOnCalendar(days: Record<string, DailyHealth>, from: string, to: string): SleepOnCalendar {
  const first = addDaysYMD(from, -1);
  const last = addDaysYMD(to, 1);
  const spans: SleepSpan[] = [];
  let any = false;
  for (const [date, d] of Object.entries(days)) {
    if (!d.sleep && !d.naps?.length) continue;
    any = true;
    if (date < first || date > last) continue;
    const stages = stagesOf(d);
    if (d.sleep) spans.push({ start: d.sleep.start, end: d.sleep.end, nap: false, minutesAsleep: d.sleep.minutesAsleep, ...(stages ? { stages } : {}) });
    for (const n of d.naps ?? []) spans.push({ start: n.start, end: n.end, nap: true, minutesAsleep: n.minutesAsleep });
  }
  const lately = Object.entries(days).filter(([date, d]) => d.sleep && date <= last).sort(([a], [b]) => a.localeCompare(b)).slice(-30).map(([, d]) => d.sleep!.minutesAsleep).sort((a, b) => a - b);
  const usualMin = lately.length >= 5 ? Math.round((lately[Math.floor((lately.length - 1) / 2)]! + lately[Math.ceil((lately.length - 1) / 2)]!) / 2) : null;
  return { spans: spans.sort((a, b) => a.start.localeCompare(b.start)), any, usualMin };
}

const isYmd = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** The answer to a window's request (its arguments are checked here, for the desktop and the website). */
export function answerSleep(days: () => Record<string, DailyHealth>, from: unknown, to: unknown): SleepOnCalendar {
  if (!isYmd(from) || !isYmd(to) || to < from) return { spans: [], any: false };
  return sleepOnCalendar(days(), from, to);
}

export interface SleepPiece {
  key: string;
  nap: boolean;
  /** Minutes of the local day. */
  startMin: number;
  endMin: number;
  /** Where the whole sleep began and ended (ms), for its words. */
  from: number;
  to: number;
  minutesAsleep: number;
  /** The longer part of a night cut by midnight: it carries the words. */
  main: boolean;
  /** F89: the stages, and which minutes of the night this part is. */
  stages?: string;
  offFrom: number;
  offTo: number;
}

/** The sleep at a minute of a local day, or null (a nap wins over a night it lies in). */
export function sleepAt(spans: readonly SleepSpan[], dayYMD: string, minute: number): SleepSpan | null {
  const hit = sleepPiecesOn(spans, dayYMD).filter((p) => minute >= p.startMin && minute < p.endMin).sort((a, b) => Number(b.nap) - Number(a.nap))[0];
  return hit ? spans.find((s) => hit.key === `${s.start}|${s.nap ? 'nap' : 'night'}`) ?? null : null;
}

/** The parts of the spans on one local day, cut at midnight. */
export function sleepPiecesOn(spans: readonly SleepSpan[], dayYMD: string): SleepPiece[] {
  const [y, m, d] = dayYMD.split('-').map(Number) as [number, number, number];
  const dayStart = new Date(y, m - 1, d).getTime();
  const dayEnd = new Date(y, m - 1, d + 1).getTime();
  const out: SleepPiece[] = [];
  for (const s of spans) {
    const from = Date.parse(s.start);
    const to = Date.parse(s.end);
    if (!(to > from) || to <= dayStart || from >= dayEnd) continue;
    const a = Math.max(from, dayStart);
    const b = Math.min(to, dayEnd);
    const minuteOf = (ms: number): number => { const t = new Date(ms); return t.getHours() * 60 + t.getMinutes(); };
    out.push({
      key: `${s.start}|${s.nap ? 'nap' : 'night'}`,
      nap: s.nap,
      // Clock minutes, so a day with a clock change still lines up with its hours.
      startMin: a === dayStart ? 0 : minuteOf(a),
      endMin: b === dayEnd ? 1440 : minuteOf(b),
      from, to, minutesAsleep: s.minutesAsleep,
      main: (b - a) * 2 >= to - from,
      ...(s.stages ? { stages: s.stages } : {}),
      offFrom: Math.round((a - from) / 60_000),
      offTo: Math.round((b - from) / 60_000),
    });
  }
  return out.filter((p) => p.endMin > p.startMin);
}

/** The parts of a day (minutes, 0 to `until`) that were not slept through. Slivers under 5 minutes are left out. */
export function awakeParts(pieces: ReadonlyArray<{ startMin: number; endMin: number }>, until: number): Array<{ from: number; to: number }> {
  const out: Array<{ from: number; to: number }> = [];
  let from = 0;
  for (const p of [...pieces].sort((a, b) => a.startMin - b.startMin)) {
    if (p.startMin - from >= 5) out.push({ from, to: Math.min(p.startMin, until) });
    from = Math.max(from, p.endMin);
    if (from >= until) return out;
  }
  if (until - from >= 5) out.push({ from, to: until });
  return out;
}

/**
 * Where time can be added on a day, the ONE rule of the Calendar and the Clock
 * (they are two pictures of the same day). `at` and `now` are minutes from the
 * day's 00:00 (below 0 and past 1440: the days beside it). Null: you were
 * asleep then, nothing can be added. Else how far a span that holds `at` may
 * reach: it stops at sleep, and one begun in the past stops now.
 */
export function addableAround(spans: readonly SleepSpan[], dayStartMs: number, at: number, now: number): { from: number; to: number } | null {
  let from = -Infinity;
  let to = at < now ? now : Infinity;
  for (const s of spans) {
    const a = Math.round((Date.parse(s.start) - dayStartMs) / 60_000);
    const b = Math.round((Date.parse(s.end) - dayStartMs) / 60_000);
    if (!(b > a)) continue;
    if (at >= a && at < b) return null;
    if (b <= at) from = Math.max(from, b);
    else to = Math.min(to, a);
  }
  return { from, to };
}
