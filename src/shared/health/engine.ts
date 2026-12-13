// The health report (Decision 76): minutes + nights + the time log's spans in,
// sessions, nights, tags and findings out. Computed on read, so data that
// arrives late is always counted. Pure: the CLI and the window call the same.

import { addDaysYMD, localYMD } from '../ymd';
import { buildBaseline, localHourOf, maskIntervals, stillMask, type Baseline, type HourOf } from './baseline';
import { findInsights, type DayPoint, type Finding } from './insights';
import { seriesFromDays, type MinuteSeries } from './minutes';
import { readinessFor, type Readiness } from './readiness';
import { LIVE_SPAN_ID, scoreSession, type SessionScore } from './session';
import { mean, round } from './stats';
import { joinBlocks, workMinutesIn } from './spans';
import { BASELINE_NIGHTS } from './readiness';
import { DAY_MS, MINUTE_MS, type DailyFile, type MinuteDay, type WorkSpan } from './types';

/** Days of calm minutes the baseline looks back over (F8). */
export const BASELINE_DAYS = 28;

export interface HealthInput {
  /** Minute days covering at least [from − BASELINE_DAYS, to + 1]. */
  days: readonly MinuteDay[];
  daily: DailyFile;
  /** Work and break spans from the time log (same window as `days`). */
  spans: readonly WorkSpan[];
  /** Local days of the report, inclusive. */
  from: string;
  to: string;
  now?: number;
  hourOf?: HourOf;
  /** Local YYYY-MM-DD of a moment (tests pass a fixed zone). */
  ymdOf?: (ms: number) => string;
  /** Local midnight of a YYYY-MM-DD, ms. */
  dayStart?: (ymd: string) => number;
}

export interface DaySummary {
  date: string;
  focusMin: number;
  sessions: number;
  scored: number;
  meanLoad: number | null;
  restingHr: number | null;
  hrv: number | null;
  sleepMin: number | null;
  readiness: Readiness;
}

export interface TagRow {
  tag: string;
  sessions: number;
  scored: number;
  minutes: number;
  meanLoad: number | null;
  meanElevation: number | null;
  meanDrift: number | null;
}

export interface BaselineSummary {
  ok: boolean;
  calmMinutes: number;
  centerHr: number | null;
  spread: number | null;
  blocks: Array<{ from: string; to: string; centerHr: number | null; minutes: number }>;
}

export interface HealthReport {
  from: string;
  to: string;
  demo: boolean;
  baseline: BaselineSummary;
  quality: {
    daysWithHeartRate: number;
    heartRateMinutes: number;
    /** Share of work minutes in range with a still, measured heart rate. */
    workCoverage: number | null;
    sessions: number;
    scored: number;
    insufficient: number;
  };
  /** Newest first. */
  sessions: SessionScore[];
  days: DaySummary[];
  tags: TagRow[];
  findings: Finding[];
}

const defaultDayStart = (ymd: string): number => {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getTime();
};
const defaultYmdOf = (ms: number): string => localYMD(new Date(ms));

function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 4000; d = addDaysYMD(d, 1)) out.push(d);
  return out;
}

function summarizeBaseline(b: Baseline): BaselineSummary {
  const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
  return {
    ok: b.ok,
    calmMinutes: b.n,
    centerHr: b.all ? round(b.all.center, 1) : null,
    spread: b.all ? round(b.all.spread, 1) : null,
    blocks: b.blocks.map((bl, i) => ({ from: hh(i * 4), to: hh((i + 1) * 4 % 24), centerHr: bl ? round(bl.center, 1) : null, minutes: bl?.n ?? 0 })),
  };
}

export interface Prepared {
  series: MinuteSeries;
  still: Uint8Array;
  baseline: Baseline;
  workMask: Uint8Array;
}

/** Series, still mask and baseline for a window (shared by the report and `health day`). */
export function prepare(input: Pick<HealthInput, 'days' | 'daily' | 'spans' | 'hourOf'>, fromMs: number, toMs: number): Prepared {
  const series = seriesFromDays(input.days, fromMs, toMs);
  const still = stillMask(series);
  const sleep = Object.values(input.daily.days)
    .map((d) => d.sleep)
    .filter((x): x is NonNullable<typeof x> => !!x)
    .map((x) => ({ start: Date.parse(x.start), end: Date.parse(x.end) }))
    .filter((x) => Number.isFinite(x.start) && Number.isFinite(x.end));
  const work = input.spans.filter((s) => s.kind === 'work');
  const baseline = buildBaseline(series, still, work, sleep, input.hourOf ?? localHourOf);
  return { series, still, baseline, workMask: maskIntervals(series, work) };
}

export function buildHealthReport(input: HealthInput): HealthReport {
  const hourOf = input.hourOf ?? localHourOf;
  const ymdOf = input.ymdOf ?? defaultYmdOf;
  const dayStart = input.dayStart ?? defaultDayStart;
  const rangeStart = dayStart(input.from);
  const rangeEnd = dayStart(addDaysYMD(input.to, 1));
  const p = prepare(input, Math.min(rangeStart, rangeEnd - BASELINE_DAYS * DAY_MS), rangeEnd + DAY_MS);

  // F70: pieces of one paused block are scored as one session
  const inRange = joinBlocks(input.spans).filter((s) => s.kind === 'work' && s.end > rangeStart && s.start < rangeEnd);
  const sessions: SessionScore[] = [];
  for (const span of inRange) {
    // the running timer is kept from its first minute (Now follows it); stored sessions need 10 minutes
    const sc = scoreSession(span, p.series, p.still, p.baseline, { otherWork: p.workMask, hourOf, anyLength: span.id === LIVE_SPAN_ID });
    if (sc) sessions.push(sc);
  }
  sessions.sort((a, b) => b.start.localeCompare(a.start));

  // Quality
  let hrMin = 0;
  const daysWithHr = new Set<string>();
  const a0 = Math.max(0, Math.floor((rangeStart - p.series.start) / MINUTE_MS));
  const a1 = Math.min(p.series.length, Math.ceil((rangeEnd - p.series.start) / MINUTE_MS));
  for (let i = a0; i < a1; i++) {
    if (Number.isFinite(p.series.hr[i]!)) { hrMin++; daysWithHr.add(ymdOf(p.series.start + i * MINUTE_MS)); }
  }
  // the raw pieces, not the joined blocks: a pause inside a block is not work (audit: 53 vs 44 minutes)
  const pieces = input.spans.filter((s) => s.kind === 'work' && s.end > rangeStart && s.start < rangeEnd);
  // a minute worked twice (a timer and the same hour logged by hand) counts once
  const worked = new Uint8Array(Math.max(0, a1 - a0));
  for (const s of pieces) {
    const a = Math.max(a0, Math.floor((s.start - p.series.start) / MINUTE_MS));
    const b = Math.min(a1, Math.ceil((s.end - p.series.start) / MINUTE_MS));
    for (let i = a; i < b; i++) worked[i - a0] = 1;
  }
  let workMin = 0; let workStill = 0;
  for (let k = 0; k < worked.length; k++) if (worked[k]) { workMin++; if (p.still[a0 + k]) workStill++; }

  // Days
  const byDay = new Map<string, SessionScore[]>();
  for (const s of sessions) {
    const d = ymdOf(Date.parse(s.start));
    (byDay.get(d) ?? byDay.set(d, []).get(d)!).push(s);
  }
  // each day's focus is the union of its pieces (split at local midnight, so a late session books on both days)
  const focusByDay = new Map<string, number>();
  for (const date of datesBetween(input.from, input.to)) focusByDay.set(date, workMinutesIn(pieces, dayStart(date), dayStart(addDaysYMD(date, 1))));
  const days: DaySummary[] = datesBetween(input.from, input.to).map((date) => {
    const ss = byDay.get(date) ?? [];
    const loads = ss.filter((s) => s.load !== null).map((s) => s.load!);
    const dh = input.daily.days[date];
    return {
      date,
      focusMin: Math.round(focusByDay.get(date) ?? 0),
      sessions: ss.length,
      scored: loads.length,
      meanLoad: loads.length ? round(mean(loads), 1) : null,
      restingHr: dh?.restingHr ?? null,
      hrv: dh?.hrvRmssd ?? null,
      sleepMin: dh?.sleep?.minutesAsleep ?? null,
      readiness: readinessFor(input.daily.days, date),
    };
  });

  // Tags
  const tagMap = new Map<string, SessionScore[]>();
  for (const s of sessions) {
    const t = s.tag ?? 'untagged';
    (tagMap.get(t) ?? tagMap.set(t, []).get(t)!).push(s);
  }
  const avg = (xs: Array<number | null>): number | null => {
    const v = xs.filter((x): x is number => x !== null);
    return v.length ? round(mean(v), 1) : null;
  };
  const tags: TagRow[] = [...tagMap].map(([tag, ss]) => ({
    tag,
    sessions: ss.length,
    scored: ss.filter((s) => s.status === 'scored').length,
    minutes: ss.reduce((a, s) => a + s.minutes, 0),
    meanLoad: avg(ss.map((s) => s.load)),
    meanElevation: avg(ss.map((s) => s.elevation)),
    meanDrift: avg(ss.map((s) => s.drift)),
  })).sort((a, b) => (b.meanLoad ?? -1) - (a.meanLoad ?? -1) || b.minutes - a.minutes);

  const dayPoints: DayPoint[] = days.map((d) => ({ date: d.date, focusMin: d.focusMin, meanLoad: d.meanLoad, sleepMin: d.sleepMin, readiness: d.readiness.state === 'unknown' ? null : d.readiness }));
  const demo = p.series.demo || Object.values(input.daily.days).some((d) => d.demo === true);

  return {
    from: input.from,
    to: input.to,
    demo,
    baseline: summarizeBaseline(p.baseline),
    quality: {
      daysWithHeartRate: daysWithHr.size,
      heartRateMinutes: hrMin,
      workCoverage: workMin ? round(workStill / workMin, 2) : null,
      sessions: sessions.length,
      scored: sessions.filter((s) => s.status === 'scored').length,
      insufficient: sessions.filter((s) => s.status === 'insufficient').length,
    },
    sessions,
    days,
    tags,
    findings: findInsights(sessions, dayPoints, hourOf),
  };
}

/** How many nights back readiness needs, for loaders. */
export const READINESS_LOOKBACK_DAYS = BASELINE_NIGHTS + 7;
