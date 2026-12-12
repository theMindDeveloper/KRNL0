// What the Health window draws, from any copy of the data (Decision 77 phase
// B): the desktop reads its files, the website its synced copy in the
// browser. Both go through this one builder, so they show the same numbers.
// Pure: the source does the reading.

import { foldTimeLog, type TimeLogEntry } from '../timelog';
import { addDaysYMD, localYMD } from '../ymd';
import { BASELINE_DAYS, buildHealthReport, type HealthReport } from './engine';
import { workSpansOf } from './spans';
import { makeTagOrNull, tagCompletionsOf } from '../tags/resolver';
import { utcDateOf } from './minutes';
import { buildDayDetail } from './dayDetail';
import { pulseOf } from './pulse';
import { LIVE_ID, meaningOf } from './meaning';
import { DAY_MS, type DailyFile, type HealthState, type MinuteDay, type WorkSpan } from './types';
import type { HealthDayDetail, HealthWindowData, LiveSpanInput } from './window';

/** Where the health data and the work it is read against come from. */
export interface HealthSource {
  /** Minute days that exist from one UTC date to another. */
  readDays(fromUtc: string, toUtc: string): MinuteDay[];
  readDaily(): DailyFile;
  readState(): HealthState;
  /** UTC dates that have a minute file. */
  listDays(): string[];
  /** Sessions `krnl health demo` made up (empty without demo data). */
  readDemoSpans(): WorkSpan[];
  /** Raw time-log entries covering these local days (more is fine: the fold clips). */
  timeLog(fromYMD: string, toYMD: string): TimeLogEntry[];
  /** The open board (tags of tasks), or null. */
  board(): Record<string, unknown> | null;
}

export const localStart = (ymd: string): number => {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getTime();
};

export interface LoadedReport {
  report: HealthReport;
  spans: WorkSpan[];
  daily: DailyFile;
}

/** Work spans from the time log, tagged by the one tag rule (plus demo sessions while demo data is shown). */
export function spansFrom(src: HealthSource, from: string, to: string): WorkSpan[] {
  let spans: WorkSpan[] = [];
  try {
    spans = workSpansOf(foldTimeLog(src.timeLog(from, to), { fromYMD: from, toYMD: to }).spans);
  } catch { /* no log yet */ }
  try {
    const board = src.board();
    if (board) {
      const tagOf = makeTagOrNull((Array.isArray(board['nodes']) ? board['nodes'] : []) as Array<Record<string, unknown>>, tagCompletionsOf(board));
      spans = spans.map((s) => ({ ...s, tag: tagOf(s.taskId, s.label, s.tag) }));
    }
  } catch { /* the stored tags stay */ }
  if (src.readState().demo) spans = [...spans, ...src.readDemoSpans()].sort((a, b) => a.start - b.start);
  return spans;
}

export function loadReportFrom(src: HealthSource, from: string, to: string, now = Date.now(), extra: readonly WorkSpan[] = []): LoadedReport {
  const winFrom = addDaysYMD(from, -BASELINE_DAYS - 1);
  const days = src.readDays(utcDateOf(localStart(winFrom) - DAY_MS), utcDateOf(localStart(to) + 2 * DAY_MS));
  const spans = [...spansFrom(src, winFrom, to), ...extra];
  const daily = src.readDaily();
  const report = buildHealthReport({ days, daily, spans, from, to, now });
  return { report, spans, daily };
}

export function dayDetailFrom(src: HealthSource, date: string, loaded: LoadedReport, now = Date.now()): HealthDayDetail {
  const a = localStart(date);
  return buildDayDetail({ days: src.readDays(utcDateOf(a - DAY_MS), utcDateOf(a + 2 * DAY_MS)), daily: loaded.daily, spans: loaded.spans, report: loaded.report, date, now });
}

/**
 * The running timer as a span up to now. F70: it never covers work the time
 * log already has: it starts after the newest logged work span that ended
 * inside it. F75: a timer left running stays a session for up to a week.
 */
export function liveSpanOf(live: LiveSpanInput | null, logged: readonly WorkSpan[], now: number): WorkSpan | null {
  if (!live || !(live.start < now) || now - live.start >= 7 * 86_400_000) return null;
  let start = live.start;
  for (const s of logged) if (s.kind === 'work' && s.end > start && s.end <= now) start = s.end;
  if (!(start < now)) return null;
  return { id: LIVE_ID, taskId: live.taskId, label: live.label, tag: live.tag, kind: 'work', start, end: now };
}

/** Everything the Health window needs, and the scored days it came from (the desktop keeps them for the coach). */
export function buildWindowData(src: HealthSource, opts: { date: string; rangeDays: number; live?: LiveSpanInput | null }, now = Date.now()): { data: HealthWindowData; loaded: LoadedReport; from: string; to: string } {
  const today = localYMD(new Date(now));
  const to = opts.date > today ? today : opts.date;
  const from = addDaysYMD(today, -(Math.max(14, opts.rangeDays) - 1));
  // the running timer is scored like any session, up to now (LIVE_ID marks it)
  const loadFrom = from < addDaysYMD(to, -13) ? from : addDaysYMD(to, -13);
  const live = liveSpanOf(opts.live ?? null, spansFrom(src, addDaysYMD(today, -1), today), now);
  const loaded = loadReportFrom(src, loadFrom, today, now, live ? [live] : []);
  const daily = loaded.daily.days;
  const stages: HealthWindowData['stages'] = {};
  for (const d of loaded.report.days) {
    const sl = daily[d.date]?.sleep;
    stages[d.date] = { deep: sl?.deepMin ?? null, rem: sl?.remMin ?? null, light: sl?.lightMin ?? null };
  }
  const data: HealthWindowData = {
    state: src.readState(),
    storedDays: src.listDays().length,
    report: loaded.report,
    day: dayDetailFrom(src, to, loaded, now),
    meaning: meaningOf(loaded.report, to, now, loaded.daily, loaded.spans),
    stages,
    // the newest heart rate there is (F51): today's and yesterday's minutes, by UTC day
    pulse: pulseOf(src.readDays(utcDateOf(now - DAY_MS), utcDateOf(now)), loaded.report.baseline, now),
  };
  return { data, loaded, from: loadFrom, to: today };
}
