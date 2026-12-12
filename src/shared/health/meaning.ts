// What the numbers mean for someone who works or studies (health-biometrics
// F29-F34, owner 2026-12-11: "focus on what all of that information means for
// someone who wants to work"). Heart rate, HRV and sleep only feed these
// answers; the window shows words and times, never bpm or ms. Pure.

import type { HealthReport } from './engine';
import type { Readiness } from './readiness';
import type { SessionScore } from './session';
import { FORGOTTEN_MIN, LIVE_SPAN_ID, loadOf } from './session';
import { mean, median, quantile } from './stats';
import type { DailyFile, WorkSpan } from './types';
import { joinBlocks, workMinutesIn } from './spans';
import { MIN_SESSION_MIN } from './session';
import { addDaysYMD } from '../ymd';

export type Effort = 'calm' | 'steady' | 'high' | 'very high';
/** The window's word for a load 0-100 (the same four words as the engine's bands). */
export const effortOf = (load: number): Effort => (load < 25 ? 'calm' : load < 50 ? 'steady' : load < 75 ? 'high' : 'very high');

export type VerdictIcon = 'moon' | 'spark' | 'heart' | 'clock';
export interface Verdict {
  tone: 'good' | 'normal' | 'easy' | 'unknown';
  title: string;
  reasons: Array<{ icon: VerdictIcon; text: string }>;
}

export interface BestHours {
  /** Minutes of the day. */
  from: number;
  to: number;
  /** Average load inside the window. */
  load: number;
}

export interface HourEffort {
  hour: number;
  /** Average load while working in that hour; null = too little work to tell. */
  load: number | null;
  /** Work minutes measured in that hour. */
  minutes: number;
}

export interface SessionRow {
  id: string;
  name: string;
  tag: string | null;
  /** Minutes of the local day (where the block sits on the clock, a pause inside it included). */
  from: number;
  to: number;
  /** Minutes worked in it: its pieces summed, the pauses between them left out (audit F74). */
  worked: number;
  /** Load per 10 minutes (null = no heart rate then). */
  efforts: Array<number | null>;
  load: number | null;
  /** "calm, then high after 50 min". */
  story: string;
  /** Load per 5 minutes, for the drawn trace (null = no heart rate then). */
  trace: Array<number | null>;
}

export interface Advice {
  icon: 'coffee' | 'spark' | 'clock' | 'moon';
  lead: string;
  text: string;
}

export interface SoFar {
  workedMin: number;
  inBestMin: number | null;
  breaks: number;
  longestMin: number;
}

export interface SleepBucket {
  label: string;
  /** Average load of the next day's sessions; null below the minimum days. */
  load: number | null;
  days: number;
}

export interface HealthMeaning {
  verdict: Verdict;
  rows: SessionRow[];
  advice: Advice | null;
  soFar: SoFar;
  best: BestHours | null;
  hours: HourEffort[];
  /** Load by 10 minutes into a session (0, 10, ... 120); null = too few sessions. */
  through: Array<number | null>;
  /** Take a real break after this many minutes of work in a row: time on task, not heart rate
   *  (research A1: a rising heart rate is not tiredness). 90, or 60 when your usual stretch is short. */
  breakAfter: number;
  /** Your usual stretch of work without a real break (median, minutes); null below 10 working days. */
  stretchMin: number | null;
  tags: Array<{ tag: string; load: number; effort: Effort; sessions: number }>;
  sleep: SleepBucket[];
  /** Hours of sleep from which the next day is no harder: never under 7 (the consensus floor), null = not known yet. */
  sleepNeedH: number | null;
  /** v4 (owner, 2026-12-11): the running session, your usual session, the day and the week in detail. */
  live: LiveSession | null;
  usual: UsualPoint[];
  /** Minute into a session where your effort usually rises: a mark on the chart only, never a reason to break. */
  climbAt: number | null;
  effortMinutes: [number, number, number, number];
  breaksBetween: Array<{ after: string; minutes: number }>;
  lastNight: LastNight | null;
  nights: Array<{ date: string; minutes: number | null }>;
  /** Night sleep on this local day, minutes of the day (the night that ended and the one that began). */
  sleepSpans: Array<[number, number]>;
  grid: WeekGrid;
  outcomes: { before: number; past: number };
  tagMinutes: Array<{ tag: string; minutes: number }>;
}

export interface LiveSession {
  name: string;
  tag: string | null;
  /** Minute of the day it started. */
  from: number;
  elapsed: number;
  /** Load per 5 minutes so far (null = not synced yet). */
  trace: Array<number | null>;
  /** The latest known load, and the one ten minutes before it. */
  now: number | null;
  before: number | null;
  /** Minutes of work without a real break so far, this session and any block right before it. */
  stretch: number;
  /** When that stretch began (ms), so the ring can count on between reloads. */
  stretchFrom: number;
  /** F75: the block has run past the forgotten-timer limit (4 h): Now asks "Still working?". */
  forgotten?: boolean;
  /** Minutes until a real break is due (0 = now). */
  breakIn: number;
  /** Minutes since the newest heart-rate minute. */
  dataAgeMin: number | null;
}

/** Your usual session: load at a minute into it (the middle half of your sessions, and the median). */
export interface UsualPoint { at: number; lo: number; mid: number; hi: number }

export interface LastNight {
  word: 'Well rested' | 'As usual' | 'Less rested' | 'Not known yet';
  sleptMin: number | null;
  usualMin: number | null;
  stages: { deep: number; light: number; rem: number; awake: number } | null;
}

export interface WeekGrid {
  /** Monday first. */
  days: string[];
  hours: number[];
  /** Average load while working, per weekday and hour (null = too little work then). */
  load: Array<Array<number | null>>;
  /** The calmest two hours of each weekday (hour of the day), or null. */
  bestFrom: Array<number | null>;
}

const FIRST_HOUR = 6;
const LAST_HOUR = 23;
const MIN_HOUR_MINUTES = 30;
const MIN_THROUGH = 3;
const MIN_SLEEP_DAYS = 2;
/** A sleep need is said only from 5+ days in each of 3+ groups (research A5). */
const NEED_DAYS = 5;
const NEED_FLOOR_H = 7;
const BREAK_GAP = 5;
/** Time on task (research SC-03): a real break by 90 minutes, by 60 when your stretches are short; never later than 120. */
const BREAK_DEFAULT = 90;
const BREAK_SHORT = 60;
const SHORT_STRETCH = 40;
const MIN_STRETCH_DAYS = 10;

const pad = (n: number): string => String(n).padStart(2, '0');
/** A minute of the day as HH:MM; a minute before midnight (negative, a session that began yesterday) or past it wraps. */
export const hhmm = (m: number): string => { const t = ((Math.round(m) % 1440) + 1440) % 1440; return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };
export const hoursText = (min: number): string => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? (m ? `${h} h ${m} m` : `${h} h`) : `${m} m`;
};
const minuteOfDay = (iso: string, dayStart: number): number => Math.round((Date.parse(iso) - dayStart) / 60_000);
const localDayStart = (ymd: string): number => {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getTime();
};
const localYmdOf = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Load per 10 minutes from a session's 5-minute bins. */
export function effortsOf(s: SessionScore): Array<number | null> {
  const n = Math.max(1, Math.ceil(s.minutes / 10));
  const out: Array<number | null> = [];
  for (let k = 0; k < n; k++) {
    const el = s.bins.filter((b) => b.at >= k * 10 && b.at < k * 10 + 10 && b.elevation !== null).map((b) => b.elevation!);
    out.push(el.length ? loadOf(mean(el)) : null);
  }
  return out;
}

/** How a session went, in words: "calm all through", "steady, then high after 50 min". */
export function storyOf(efforts: ReadonlyArray<number | null>): string {
  const words = efforts.map((v) => (v === null ? null : effortOf(v)));
  const order: Effort[] = ['calm', 'steady', 'high', 'very high'];
  const known = words.filter((w): w is Effort => w !== null);
  if (!known.length) return 'not enough heart rate';
  const first = known[0]!;
  const top = known.reduce((a, w) => (order.indexOf(w) > order.indexOf(a) ? w : a), first);
  if (top === first) return `${first} all through`;
  const at = words.findIndex((w) => w === top);
  return `${first}, then ${top} after ${Math.max(10, at * 10)} min`;
}

/** How rested the body looks today, from the night before (readiness). It says nothing about how well
 *  you will think: no study links a night's HRV to that (research A4), so no "deep work" claim. */
export function verdictOf(r: Readiness | undefined, best: BestHours | null, isToday: boolean): Verdict {
  const reasons: Verdict['reasons'] = [];
  const slept = r?.sleep.minutes ?? null;
  const usual = r?.sleep.median ?? null;
  const sleptText = slept !== null ? `You slept ${hoursText(slept)}` : null;
  const bestText = best ? { icon: 'spark' as const, text: `Your calmest hours: ${hhmm(best.from)} to ${hhmm(best.to)}` } : null;
  let tone: Verdict['tone'] = 'unknown';
  let title = isToday ? 'Wear the watch tonight to see how ready you are' : 'Not enough data for this day';
  if (r && r.state === 'recovered') {
    tone = 'good';
    title = isToday ? 'Your body looks well rested' : 'Your body looked well rested';
    reasons.push({ icon: 'moon', text: `${sleptText ?? 'You slept well'} and your body recovered well` });
  } else if (r && r.state === 'normal') {
    tone = 'normal';
    title = isToday ? 'Your body looks as rested as usual' : 'Your body looked as rested as usual';
    reasons.push({ icon: 'moon', text: `${sleptText ?? 'A usual night'}; your body recovered as usual` });
  } else if (r && r.state === 'strained') {
    tone = 'easy';
    title = isToday ? 'Your body looks less rested than usual' : 'Your body looked less rested than usual';
    const short = slept !== null && usual !== null && slept < usual - 30;
    reasons.push({ icon: 'moon', text: short ? `${sleptText}, less than your usual ${hoursText(usual!)}` : `${sleptText ?? 'Last night'}; your body has not fully recovered` });
  }
  if (bestText) reasons.push(bestText);
  return { tone, title, reasons };
}

/** Average load per hour of the day while working, and the calmest window (2-3 h). Calm is not the same as
 *  your best (easy tasks are calm too, research A3), so the window says "calmest hours", never "best". */
export function bestHoursOf(sessions: readonly SessionScore[]): { hours: HourEffort[]; best: BestHours | null } {
  const acc = new Map<number, { el: number[]; minutes: number }>();
  for (const s of sessions) {
    if (s.status !== 'scored') continue;
    const start = Date.parse(s.start);
    for (const b of s.bins) {
      if (b.elevation === null) continue;
      const h = new Date(start + b.at * 60_000).getHours();
      const a = acc.get(h) ?? { el: [], minutes: 0 };
      a.el.push(b.elevation); a.minutes += 5;
      acc.set(h, a);
    }
  }
  const hours: HourEffort[] = [];
  for (let h = FIRST_HOUR; h <= LAST_HOUR; h++) {
    const a = acc.get(h);
    hours.push({ hour: h, minutes: a?.minutes ?? 0, load: a && a.minutes >= MIN_HOUR_MINUTES ? loadOf(mean(a.el)) : null });
  }
  let best: BestHours | null = null;
  for (const len of [3, 2]) {
    for (let i = 0; i + len <= hours.length; i++) {
      const win = hours.slice(i, i + len);
      if (win.some((x) => x.load === null)) continue;
      const load = mean(win.map((x) => x.load!));
      if (!best || load < best.load) best = { from: win[0]!.hour * 60, to: (win[len - 1]!.hour + 1) * 60, load: Math.round(load) };
    }
    if (best) break;
  }
  return { hours, best };
}

/** Load by minutes into a session. */
export function throughOf(sessions: readonly SessionScore[]): { through: Array<number | null> } {
  const through: Array<number | null> = [];
  for (let m = 0; m <= 120; m += 10) {
    const v = sessions.filter((s) => s.status === 'scored').map((s) => s.bins.filter((b) => b.at >= m && b.at < m + 10 && b.elevation !== null).map((b) => b.elevation!)).filter((x) => x.length).map((x) => mean(x));
    through.push(v.length >= MIN_THROUGH ? loadOf(median(v)) : null);
  }
  return { through };
}

/** Stretches of work without a real break (gaps under 5 minutes join blocks), per local day. */
/** Spans need only id, start and end (the study coach passes time-log spans). */
export type StretchSpan = Pick<SessionScore, 'id' | 'start' | 'end'>;

export function stretchesOf(sessions: readonly StretchSpan[]): { stretches: number[]; days: number } {
  const byDay = new Map<string, Array<[number, number]>>();
  for (const s of sessions) {
    if (s.id === LIVE_ID) continue;
    const a = Date.parse(s.start), b = Date.parse(s.end);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) continue;
    if ((b - a) / 60_000 > FORGOTTEN_MIN) continue; // F75: a timer left running is not a stretch
    const k = localYmdOf(s.start);
    byDay.set(k, [...(byDay.get(k) ?? []), [a, b]]);
  }
  const stretches: number[] = [];
  for (const spans of byDay.values()) {
    spans.sort((x, y) => x[0] - y[0]);
    let from = spans[0]![0], to = spans[0]![1];
    for (const [a, b] of spans.slice(1)) {
      if (a - to < BREAK_GAP * 60_000) to = Math.max(to, b);
      else { stretches.push(Math.round((to - from) / 60_000)); from = a; to = b; }
    }
    stretches.push(Math.round((to - from) / 60_000));
  }
  return { stretches: stretches.filter((m) => m >= 10), days: byDay.size };
}

/**
 * Where the running stretch began: from the running span's start, back over
 * work spans of any length (the time log, not only scored sessions) whose gap
 * to the next is under `gapMin` minutes (no real break), across midnight too.
 * One rule for Now's ring and cards and the coach's break nudge (SC-03).
 */
export function runningStretchStart(work: ReadonlyArray<{ start: number; end: number }>, runningStart: number, gapMin = BREAK_GAP): number {
  // F75: a span past the forgotten-timer limit is a timer left running, not work that runs into this stretch
  const spans = work.filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start && s.start < runningStart && (s.end - s.start) / 60_000 <= FORGOTTEN_MIN).slice().sort((a, b) => b.end - a.end);
  let start = runningStart;
  for (const s of spans) {
    if (s.end > start) { start = Math.min(start, s.start); continue; } // overlaps the stretch
    if ((start - s.end) / 60_000 < gapMin) start = s.start; else break;
  }
  return start;
}

/** When a real break is due: by time on task, never from the heart rate. */
export function breakRuleOf(sessions: readonly StretchSpan[]): { breakAfter: number; stretchMin: number | null } {
  const { stretches, days } = stretchesOf(sessions);
  const stretchMin = days >= MIN_STRETCH_DAYS && stretches.length ? Math.round(median(stretches)) : null;
  return { breakAfter: stretchMin !== null && stretchMin < SHORT_STRETCH ? BREAK_SHORT : BREAK_DEFAULT, stretchMin };
}

/** The working days the break rule reads, and what makes a working day (study-coach R SC-03: one rule, one answer). */
export const BREAK_RULE_DAYS = 10;
export const WORKING_DAY_MIN = 30;

/**
 * When a real break is due, as Health and the coach both say it (audit: they
 * gave two answers): the work of the last `days` working days before `today`
 * (a day with at least `workingDayMin` minutes), timers left running over
 * `forgottenMin` left out, through `breakRuleOf`.
 */
export function recentBreakRule(
  work: ReadonlyArray<{ id: string; start: number; end: number }>,
  today: string,
  opts: { days?: number; workingDayMin?: number; forgottenMin?: number } = {},
): { breakAfter: number; stretchMin: number | null } {
  const days = opts.days ?? BREAK_RULE_DAYS, dayMin = opts.workingDayMin ?? WORKING_DAY_MIN, forgotten = opts.forgottenMin ?? FORGOTTEN_MIN;
  const clean = work.filter((s) => s.end > s.start && (s.end - s.start) / 60_000 <= forgotten);
  const ymd = (t: number): string => localYmdOf(new Date(t).toISOString());
  const perDay = new Map<string, number>();
  for (const s of clean) { const d = ymd(s.start); if (d < today) perDay.set(d, (perDay.get(d) ?? 0) + (s.end - s.start) / 60_000); }
  const recent = new Set([...perDay].filter(([, m]) => m >= dayMin).map(([d]) => d).sort().reverse().slice(0, days));
  return breakRuleOf(clean.filter((s) => recent.has(ymd(s.start))).map((s) => ({ id: s.id, start: new Date(s.start).toISOString(), end: new Date(s.end).toISOString() })));
}

/** Effort the day after, by hours slept. */
export function sleepEffectOf(report: HealthReport): { buckets: SleepBucket[]; needH: number | null } {
  const defs: Array<[string, number, number]> = [['under 6 h', 0, 360], ['6 to 7 h', 360, 420], ['7 to 8 h', 420, 480], ['8 h or more', 480, 24 * 60]];
  const sleepOf = new Map(report.days.map((d) => [d.date, d.readiness.sleep.minutes ?? d.sleepMin]));
  const buckets = defs.map(([label, lo, hi]) => {
    const days = new Set<string>();
    const loads: number[] = [];
    for (const s of report.sessions) {
      if (s.load === null) continue;
      const day = localYmdOf(s.start);
      const sl = sleepOf.get(day);
      if (sl === null || sl === undefined || sl < lo || sl >= hi) continue;
      days.add(day); loads.push(s.load);
    }
    return { label, days: days.size, load: days.size >= MIN_SLEEP_DAYS ? Math.round(mean(loads)) : null };
  });
  const known = buckets.map((b, i) => ({ ...b, i })).filter((b) => b.load !== null && b.days >= NEED_DAYS);
  let needH: number | null = null;
  if (known.length >= 3) {
    const low = Math.min(...known.map((b) => b.load!));
    const first = known.find((b) => b.load! <= low * 1.06);
    if (first) needH = Math.max(NEED_FLOOR_H, [0, 6, 7, 8][first.i]!);
  }
  return { buckets, needH };
}

/** Everything the window says, for one local day, from the report. */
export function meaningOf(report: HealthReport, date: string, now = Date.now(), daily?: DailyFile, spans?: readonly WorkSpan[]): HealthMeaning {
  const dayStart = localDayStart(date);
  const isToday = now >= dayStart && now < dayStart + 86_400_000;
  const nowMin = isToday ? Math.floor((now - dayStart) / 60_000) : null;
  const { hours, best } = bestHoursOf(report.sessions);
  const climb = report.findings.find((f) => f.kind === 'climb');
  const climbAt = typeof climb?.data?.['climbAt'] === 'number' ? (climb.data['climbAt'] as number) : null;
  const { through } = throughOf(report.sessions);
  // the time log's work spans of any length (short blocks too), when the caller has them; else the scored sessions
  const work = spans ? spans.filter((s) => s.kind === 'work' && s.id !== LIVE_ID && s.end > s.start) : null;
  // one rule for Health and the coach: the last 10 working days of the time log (audit)
  const { breakAfter, stretchMin } = work ? recentBreakRule(work, localYmdOf(new Date(now).toISOString())) : breakRuleOf(report.sessions);
  const day = report.days.find((d) => d.date === date);
  const verdict = verdictOf(day?.readiness, best, isToday);

  const daySessions = report.sessions.filter((s) => localYmdOf(s.start) === date).sort((a, b) => a.start.localeCompare(b.start));
  const dayEnd = localDayStart(addDaysYMD(date, 1));
  const rowOf = (s: SessionScore): SessionRow => {
    const efforts = effortsOf(s);
    return { id: s.id, name: s.label || 'Work', tag: s.tag, from: minuteOfDay(s.start, dayStart), to: minuteOfDay(s.end, dayStart), worked: s.minutes, efforts, load: s.load, story: storyOf(efforts), trace: traceOf(s) };
  };
  // F70: with the time log's spans, the day's rows are its blocks (paused pieces joined, short ones too,
  // the part of a block over midnight that falls in the day), each with its score when it has one
  const rows: SessionRow[] = spans
    // F74: a block under a minute (a Start then Stop) is no row (Focused still counts its seconds);
    // a span ending in the future (a clock change) ends now, one starting after now is no row
    ? joinBlocks(spans).filter((b) => b.kind === 'work' && b.end > dayStart && b.start < dayEnd && b.start < now && Math.min(b.end, now) - b.start >= 60_000).map((b) => {
      const sc = report.sessions.find((s) => s.id === b.id);
      // F79: by clock time, so a block after a clock change sits at the hour the clock showed
      const from = clockMinOf(b.start, dayStart, dayEnd), to = Math.max(from, clockMinOf(Math.min(b.end, now), dayStart, dayEnd));
      const worked = Math.round((Math.min(b.end, now) - b.start - (b.end - b.start - (b.worked ?? b.end - b.start))) / 60_000);
      if (sc) return { ...rowOf(sc), from, to, worked: Math.max(0, worked) };
      const short = (b.worked ?? b.end - b.start) / 60_000 < MIN_SESSION_MIN;
      return { id: b.id, name: b.label || 'Work', tag: b.tag, from, to, worked: Math.max(0, worked), efforts: [], load: null, story: short ? 'too short to score' : 'not enough heart rate', trace: [] };
    })
    : daySessions.map(rowOf);

  // So far: time worked, in the calmest hours, breaks between blocks, the longest block
  let worked = 0, inBest = 0, breaks = 0, longest = 0, blockFrom = -1, blockTo = -1;
  for (const r of rows) {
    worked += r.to - r.from;
    if (best) inBest += Math.max(0, Math.min(r.to, best.to) - Math.max(r.from, best.from));
    if (blockTo >= 0 && r.from - blockTo >= BREAK_GAP) { breaks++; longest = Math.max(longest, blockTo - blockFrom); blockFrom = r.from; }
    if (blockFrom < 0) blockFrom = r.from;
    blockTo = Math.max(blockTo, r.to);
  }
  if (blockFrom >= 0) longest = Math.max(longest, blockTo - blockFrom);
  // F70: Focused is the time log's work in the day (short blocks and the day's part of a block over midnight count)
  if (spans) worked = Math.round(workMinutesIn(spans.map((s) => ({ ...s, end: Math.min(s.end, now) })), dayStart, dayEnd));
  const soFar: SoFar = { workedMin: worked, inBestMin: best ? inBest : null, breaks, longestMin: longest };

  const advice = adviceOf(rows, best, breakAfter, nowMin, soFar);
  const tags = report.tags.filter((t) => t.meanLoad !== null && t.scored >= 2)
    .map((t) => ({ tag: t.tag, load: Math.round(t.meanLoad!), effort: effortOf(t.meanLoad!), sessions: t.scored }))
    .sort((a, b) => b.load - a.load);
  const { buckets, needH } = sleepEffectOf(report);

  // v4 details
  const liveScore = report.sessions.find((s) => s.id === LIVE_ID) ?? null;
  // a block that ended under 5 minutes before the running one counts toward the stretch
  let before = 0;
  let stretchStart: number | undefined;
  if (liveScore && work) {
    const liveStart = Date.parse(liveScore.start);
    stretchStart = runningStretchStart(work, liveStart);
    before = Math.max(0, Math.round((liveStart - stretchStart) / 60_000));
  } else if (liveScore) {
    let edge = minuteOfDay(liveScore.start, dayStart);
    for (const r of rows.filter((x) => x.id !== LIVE_ID).slice().reverse()) {
      if (r.to > edge || edge - r.to >= BREAK_GAP) { if (r.to <= edge) break; continue; }
      before += r.to - r.from; edge = r.from;
    }
  }
  const live = liveScore && isToday ? liveOf(liveScore, dayStart, now, breakAfter, before, stretchStart) : null;
  const effortMinutes: [number, number, number, number] = [0, 0, 0, 0];
  // a bin counts the minutes of it the session really had (the last one is often short)
  for (const s of daySessions) for (const b of s.bins) if (b.elevation !== null) effortMinutes[stepOf(loadOf(b.elevation))] += Math.max(0, Math.min(5, s.minutes - b.at));
  const breaksBetween = rows.slice(1).map((r, i) => ({ after: rows[i]!.name, minutes: Math.max(0, r.from - rows[i]!.to) }));
  const longOnes = report.sessions.filter((s) => s.status === 'scored' && s.minutes >= 30);
  const outcomes = { before: longOnes.filter((s) => s.minutes <= breakAfter).length, past: longOnes.filter((s) => s.minutes > breakAfter).length };
  const tagMinutes = report.tags.map((t) => ({ tag: t.tag, minutes: Math.round(t.minutes) })).sort((a, b) => b.minutes - a.minutes);
  const nights = report.days.slice(-14).map((d) => ({ date: d.date, minutes: d.readiness.sleep.minutes ?? d.sleepMin }));
  return {
    verdict, rows, advice, soFar, best, hours, through, breakAfter, stretchMin, tags, sleep: buckets, sleepNeedH: needH,
    live, usual: usualOf(report.sessions), climbAt, effortMinutes, breaksBetween,
    lastNight: lastNightOf(day?.readiness, daily?.days[date]?.sleep),
    nights, sleepSpans: sleepSpansOf(daily, date, dayStart), grid: weekGridOf(report.sessions), outcomes, tagMinutes,
  };
}

/** The running timer's span carries this id; the window shows it as Now. */
export const LIVE_ID = LIVE_SPAN_ID;
const stepOf = (load: number): 0 | 1 | 2 | 3 => (load < 25 ? 0 : load < 50 ? 1 : load < 75 ? 2 : 3);

/** Load per 5 minutes, from the session's bins. */
export function traceOf(s: SessionScore): Array<number | null> {
  const n = Math.max(1, Math.ceil(s.minutes / 5));
  return Array.from({ length: n }, (_, k) => { const b = s.bins.find((x) => x.at === k * 5); return b && b.elevation !== null ? loadOf(b.elevation) : null; });
}

export function liveOf(s: SessionScore, dayStart: number, now: number, breakAfter = BREAK_DEFAULT, before = 0, stretchStart?: number): LiveSession {
  const trace = traceOf(s);
  let last = -1;
  for (let i = trace.length - 1; i >= 0; i--) if (trace[i] !== null) { last = i; break; }
  const elapsed = Math.max(0, Math.round((now - Date.parse(s.start)) / 60_000));
  const ageMin = last >= 0 ? Math.max(0, elapsed - (last * 5 + 5)) : null;
  return {
    name: s.label || 'Work', tag: s.tag, from: minuteOfDay(s.start, dayStart), elapsed, trace,
    now: last >= 0 ? trace[last]! : null,
    before: last >= 2 ? trace[last - 2] ?? null : null,
    ...stretchOf(stretchStart ?? Date.parse(s.start) - before * 60_000, now, breakAfter),
    ...(elapsed > FORGOTTEN_MIN ? { forgotten: true } : {}),
    dataAgeMin: ageMin,
  };
}

/**
 * Time on task from one stretch start (ms): whole minutes since it, and the
 * minutes until a real break is due. Every place in Now shows these numbers.
 */
export function stretchOf(stretchFrom: number, now: number, breakAfter: number): { stretch: number; stretchFrom: number; breakIn: number } {
  const stretch = Math.max(0, Math.floor((now - stretchFrom) / 60_000));
  return { stretch, stretchFrom, breakIn: Math.max(0, breakAfter - stretch) };
}

/** A start this close to the last one is the same stretch (a reload, rounding); further on, a new stretch. */
const SAME_STRETCH_MS = 5 * 60_000;

/**
 * Time on task never steps back while one stretch runs: a reload whose start
 * is a little later keeps the higher count; a start more than 5 minutes away
 * (a real break, a new session) starts over.
 */
export function steadyStretch(prev: { from: number; value: number } | null, from: number, now: number): { from: number; value: number } {
  const at = (f: number): number => (Number.isFinite(f) ? Math.max(0, Math.floor((now - f) / 60_000)) : 0);
  if (prev && Number.isFinite(from) && Math.abs(from - prev.from) < SAME_STRETCH_MS) {
    const f = Math.min(from, prev.from);
    return { from: f, value: Math.max(at(f), prev.value) };
  }
  return { from, value: at(from) };
}

/** A count of minutes that is safe to show: a missing, NaN or negative value is 0. */
export const safeMin = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/**
 * The running session as the window shows it, every number checked: data from
 * an older main process (a field it did not send yet) or a bad value shows as
 * 0 minutes, never NaN.
 */
export function safeLive(l: LiveSession, now = Date.now()): LiveSession {
  const elapsed = safeMin(l.elapsed), stretch = Math.max(elapsed, safeMin(l.stretch));
  return {
    ...l,
    name: typeof l.name === 'string' && l.name ? l.name : 'Work',
    from: typeof l.from === 'number' && Number.isFinite(l.from) ? l.from : 0,
    elapsed, stretch,
    breakIn: safeMin(l.breakIn),
    stretchFrom: typeof l.stretchFrom === 'number' && Number.isFinite(l.stretchFrom) ? l.stretchFrom : now - stretch * 60_000,
    trace: Array.isArray(l.trace) ? l.trace.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)) : [],
    now: typeof l.now === 'number' && Number.isFinite(l.now) ? l.now : null,
  };
}

/** Load by minutes into a session (every 5, to 90): the middle half of your scored sessions and its median. */
export function usualOf(sessions: readonly SessionScore[]): UsualPoint[] {
  const out: UsualPoint[] = [];
  for (let at = 0; at <= 90; at += 5) {
    const v = sessions.filter((s) => s.status === 'scored' && s.id !== LIVE_ID).map((s) => s.bins.find((b) => b.at === at)).filter((b) => b && b.elevation !== null).map((b) => loadOf(b!.elevation!));
    if (v.length >= MIN_THROUGH) out.push({ at, lo: Math.round(quantile(v, 0.25)), mid: Math.round(median(v)), hi: Math.round(quantile(v, 0.75)) });
  }
  return out;
}

export function lastNightOf(r: Readiness | undefined, sleep: { minutesAsleep?: number; deepMin?: number; lightMin?: number; remMin?: number; start?: string; end?: string } | undefined): LastNight | null {
  if (!r && !sleep) return null;
  const word: LastNight['word'] = !r || r.state === 'unknown' ? 'Not known yet' : r.state === 'recovered' ? 'Well rested' : r.state === 'normal' ? 'As usual' : 'Less rested';
  const slept = r?.sleep.minutes ?? sleep?.minutesAsleep ?? null;
  let stages: LastNight['stages'] = null;
  if (sleep && (sleep.deepMin ?? sleep.lightMin ?? sleep.remMin) !== undefined) {
    const inBed = sleep.start && sleep.end ? Math.round((Date.parse(sleep.end) - Date.parse(sleep.start)) / 60_000) : null;
    const deep = sleep.deepMin ?? 0, light = sleep.lightMin ?? 0, rem = sleep.remMin ?? 0;
    stages = { deep, light, rem, awake: inBed !== null ? Math.max(0, inBed - deep - light - rem) : 0 };
  }
  return { word, sleptMin: slept, usualMin: r?.sleep.median ?? null, stages };
}

/**
 * F79: the minute of the local day (0-1440) a moment sits at on the clock:
 * 0 before the day, 1440 after it. A day with a clock change has 23 or 25
 * hours; its points still sit where the clock showed them.
 */
export function clockMinOf(t: number, dayStart: number, dayEnd: number): number {
  if (t <= dayStart) return 0;
  if (t >= dayEnd) return 1440;
  const d = new Date(t);
  return d.getHours() * 60 + d.getMinutes();
}

export function sleepSpansOf(daily: DailyFile | undefined, date: string, dayStart: number): Array<[number, number]> {
  if (!daily) return [];
  const dayEnd = localDayStart(addDaysYMD(date, 1));
  const out: Array<[number, number]> = [];
  for (const d of Object.values(daily.days)) {
    const sl = d.sleep; if (!sl) continue;
    const a = Date.parse(sl.start), b = Date.parse(sl.end);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= dayStart || a >= dayEnd) continue;
    const from = clockMinOf(a, dayStart, dayEnd);
    out.push([from, Math.max(from, clockMinOf(b, dayStart, dayEnd))]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export function weekGridOf(sessions: readonly SessionScore[]): WeekGrid {
  const hours = Array.from({ length: 15 }, (_, i) => 7 + i);
  const acc = WEEKDAYS.map(() => hours.map(() => [] as number[]));
  for (const s of sessions) {
    if (s.status !== 'scored' || s.id === LIVE_ID) continue;
    const start = Date.parse(s.start);
    for (const b of s.bins) {
      if (b.elevation === null) continue;
      const t = new Date(start + b.at * 60_000);
      const hi = hours.indexOf(t.getHours()); if (hi < 0) continue;
      acc[(t.getDay() + 6) % 7]![hi]!.push(b.elevation);
    }
  }
  const load = acc.map((row) => row.map((v) => (v.length * 5 >= 15 ? loadOf(mean(v)) : null)));
  const bestFrom = load.map((row) => {
    let bi = -1, bv = Infinity;
    for (let i = 0; i + 1 < row.length; i++) if (row[i] !== null && row[i + 1] !== null && row[i]! + row[i + 1]! < bv) { bv = row[i]! + row[i + 1]!; bi = i; }
    return bi < 0 ? null : hours[bi]!;
  });
  return { days: WEEKDAYS, hours, load, bestFrom };
}

/** One thing to do now (today) or what the day came to (other days). Never medical advice, never a
 *  claim the data cannot carry: breaks come from time on task, calm hours are only called calm. */
export function adviceOf(rows: readonly SessionRow[], best: BestHours | null, breakAfter: number, nowMin: number | null, soFar: SoFar): Advice | null {
  if (nowMin === null) {
    if (!rows.length) return null;
    return { icon: 'clock', lead: `You worked ${hoursText(soFar.workedMin)}.`, text: soFar.inBestMin !== null ? `${hoursText(soFar.inBestMin)} of it in your calmest hours; the longest stretch without a break was ${hoursText(soFar.longestMin)}.` : `The longest stretch without a break was ${hoursText(soFar.longestMin)}.` };
  }
  const last = rows[rows.length - 1];
  if (last && nowMin - last.to <= 15 && nowMin >= last.to - 5) {
    // the stretch that just ended (or is running): blocks joined by gaps under 5 minutes
    let from = last.from;
    for (let i = rows.length - 2; i >= 0 && from - rows[i]!.to < BREAK_GAP; i--) from = rows[i]!.from;
    const stretch = last.to - from;
    if (stretch >= breakAfter) {
      const tail = last.efforts.slice(-3).filter((v): v is number => v !== null);
      const hot = tail.length >= 2 && tail.every((v) => v >= 50) ? ` Your effort has been ${effortOf(Math.min(...tail))} for the last ${tail.length * 10} minutes.` : '';
      return { icon: 'coffee', lead: 'Time for a real break.', text: `You have worked ${hoursText(stretch)} without one. A break away from the screen tends to make the next block easier.${hot}` };
    }
  }
  if (best && nowMin < best.from) return { icon: 'spark', lead: `Your calmest hours start at ${hhmm(best.from)}.`, text: 'Your effort is usually lowest while you work then.' };
  if (best && nowMin < best.to) return { icon: 'spark', lead: `You are in your calmest hours until ${hhmm(best.to)}.`, text: 'Your effort is usually lowest while you work now.' };
  return { icon: 'clock', lead: `Take a real break every ${breakAfter} minutes or so.`, text: 'Long stretches without one tend to make later work harder.' };
}
