// Health reports from the files beside the board (Decision 76). Shared by the
// sys CLI (`krnl health …`) and the Health window (IPC), so both show the same
// numbers. Pure fs + the pure engine: no Electron.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { HealthStore, healthDirOf } from './store';
import { queryTimeLog } from '../persistence/timelog';
import { foldTimeLog } from '../../shared/timelog';
import { addDaysYMD, localYMD } from '../../shared/ymd';
import { BASELINE_DAYS, buildHealthReport, type HealthReport } from '../../shared/health/engine';
import { workSpansOf } from '../../shared/health/spans';
import { makeTagOrNull, tagCompletionsOf } from '../../shared/tags/resolver';
import { loadBoardFrom } from '../persistence/board';
import { utcDateOf } from '../../shared/health/minutes';
import { buildDayDetail } from '../../shared/health/dayDetail';
import { pulseOf } from '../../shared/health/pulse';
import { LIVE_ID, meaningOf } from '../../shared/health/meaning';
import { DAY_MS, type WorkSpan } from '../../shared/health/types';
import type { HealthDayDetail, HealthWindowData, LiveSpanInput } from '../../shared/health/window';

export const localStart = (ymd: string): number => {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getTime();
};

export interface LoadedReport {
  store: HealthStore;
  report: HealthReport;
  spans: WorkSpan[];
}

/** Work spans from the time log (plus demo sessions while demo data is shown). */
export function spansFor(boardPath: string, store: HealthStore, from: string, to: string): WorkSpan[] {
  let spans: WorkSpan[] = [];
  try {
    spans = workSpansOf(foldTimeLog(queryTimeLog(dirname(boardPath), from, to), { fromYMD: from, toYMD: to }).spans);
  } catch { /* no log yet */ }
  // one tag rule with Analytics, the coach and the running timer (audit)
  try {
    const board = loadBoardFrom(boardPath) as unknown as Record<string, unknown>;
    const tagOf = makeTagOrNull((Array.isArray(board['nodes']) ? board['nodes'] : []) as Array<Record<string, unknown>>, tagCompletionsOf(board));
    spans = spans.map((s) => ({ ...s, tag: tagOf(s.taskId, s.label, s.tag) }));
  } catch { /* the stored tags stay */ }
  if (store.readState().demo) spans = [...spans, ...store.readDemoSpans()].sort((a, b) => a.start - b.start);
  return spans;
}

export function loadHealthReport(boardPath: string, from: string, to: string, now = Date.now(), extra: readonly WorkSpan[] = []): LoadedReport {
  const store = new HealthStore(healthDirOf(boardPath));
  const winFrom = addDaysYMD(from, -BASELINE_DAYS - 1);
  const days = store.readDays(utcDateOf(localStart(winFrom) - DAY_MS), utcDateOf(localStart(to) + 2 * DAY_MS));
  const spans = [...spansFor(boardPath, store, winFrom, to), ...extra];
  const report = buildHealthReport({ days, daily: store.readDaily(), spans, from, to, now });
  return { store, report, spans };
}

/** The newest Google client file in a folder (`health setup --find`, the window's own-project card). */
export function findClientFile(dir: string, sinceMs = 0): string | null {
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir)
    .filter((f) => /^client_secret_.*\.json$/i.test(f))
    .map((f) => ({ f: join(dir, f), t: statSync(join(dir, f)).mtimeMs }))
    .filter((x) => x.t >= sinceMs)
    .sort((a, b) => b.t - a.t);
  return files[0]?.f ?? null;
}

export type { HealthDayDetail, HealthWindowData };

export function healthDayDetail(_boardPath: string, date: string, loaded: LoadedReport, now = Date.now()): HealthDayDetail {
  const { store, report, spans } = loaded;
  const a = localStart(date);
  return buildDayDetail({ days: store.readDays(utcDateOf(a - DAY_MS), utcDateOf(a + 2 * DAY_MS)), daily: store.readDaily(), spans, report, date, now });
}

/**
 * The running timer as a span up to now. F70: it never covers work the time
 * log already has (an older window sent the whole block's start after a
 * pause, so the logged piece was counted twice): it starts after the newest
 * logged work span that ended inside it.
 */
export function liveSpanOf(live: LiveSpanInput | null, logged: readonly WorkSpan[], now: number): WorkSpan | null {
  // F75: a timer left running stays a running session (Now asks "Still working?"), up to a week
  if (!live || !(live.start < now) || now - live.start >= 7 * 86_400_000) return null;
  let start = live.start;
  for (const s of logged) if (s.kind === 'work' && s.end > start && s.end <= now) start = s.end;
  if (!(start < now)) return null;
  return { id: LIVE_ID, taskId: live.taskId, label: live.label, tag: live.tag, kind: 'work', start, end: now };
}

/** Everything the Health window needs in one call. */
export function healthWindowData(boardPath: string, opts: { date: string; rangeDays: number; live?: LiveSpanInput | null }, now = Date.now()): HealthWindowData {
  const today = localYMD(new Date(now));
  const to = opts.date > today ? today : opts.date;
  const from = addDaysYMD(today, -(Math.max(14, opts.rangeDays) - 1));
  // the running timer is scored like any session, up to now (LIVE_ID marks it)
  const loadFrom = from < addDaysYMD(to, -13) ? from : addDaysYMD(to, -13);
  const live = liveSpanOf(opts.live ?? null, spansFor(boardPath, new HealthStore(healthDirOf(boardPath)), addDaysYMD(today, -1), today), now);
  const loaded = loadHealthReport(boardPath, loadFrom, today, now, live ? [live] : []);
  try { writeSummaries(boardPath, loaded.report.sessions, loadFrom, today); } catch { /* the coach does without */ }
  const daily = loaded.store.readDaily().days;
  const stages: HealthWindowData['stages'] = {};
  for (const d of loaded.report.days) {
    const sl = daily[d.date]?.sleep;
    stages[d.date] = { deep: sl?.deepMin ?? null, rem: sl?.remMin ?? null, light: sl?.lightMin ?? null };
  }
  return {
    state: loaded.store.readState(),
    storedDays: loaded.store.listDays().length,
    report: loaded.report,
    day: healthDayDetail(boardPath, to, loaded, now),
    meaning: meaningOf(loaded.report, to, now, loaded.store.readDaily(), loaded.spans),
    stages,
    // the newest heart rate Google has (F51): today's and yesterday's minutes, by UTC day
    pulse: pulseOf(loaded.store.readDays(utcDateOf(now - DAY_MS), utcDateOf(now)), loaded.report.baseline, now),
  };
}

/**
 * study-coach F31 (audit: nothing wrote it): one row per scored session for
 * the coach, `health/summaries.json` (start, end, tag, effort load). Written
 * whenever Health scores sessions; demo data and the running session are left
 * out. `health forget` deletes it.
 */
export function writeSummaries(boardPath: string, sessions: ReadonlyArray<{ id: string; start: string; end: string; tag: string | null; load: number | null }>, from: string, to: string): void {
  const store = new HealthStore(healthDirOf(boardPath));
  if (store.readState().demo) return;
  const path = join(healthDirOf(boardPath), 'summaries.json');
  // the rows of the scored days are replaced; rows of other days stay (a 30-day window never shrinks a 60-day file)
  const a = localStart(from), z = localStart(addDaysYMD(to, 1));
  let kept: Array<{ start: string; end: string; tag: string | null; load: number | null }> = [];
  try {
    const old = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as { sessions?: typeof kept }).sessions ?? [] : [];
    kept = old.filter((r) => { const t = Date.parse(r.start); return Number.isFinite(t) && (t < a || t >= z); });
  } catch { kept = []; }
  const rows = [...kept, ...sessions.filter((s) => s.id !== LIVE_ID && s.load !== null).map((s) => ({ start: s.start, end: s.end, tag: s.tag, load: s.load }))]
    .sort((x, y) => x.start.localeCompare(y.start));
  const text = JSON.stringify({ v: 1, sessions: rows });
  if (existsSync(path) && readFileSync(path, 'utf8') === text) return;
  mkdirSync(healthDirOf(boardPath), { recursive: true });
  writeFileSync(`${path}.tmp`, text, 'utf8');
  renameSync(`${path}.tmp`, path);
}

/** The summaries brought up to date without the window (after a sync): the last 60 days scored. */
export function refreshSummaries(boardPath: string, now = Date.now()): void {
  const today = localYMD(new Date(now));
  const { report } = loadHealthReport(boardPath, addDaysYMD(today, -59), today, now);
  writeSummaries(boardPath, report.sessions, addDaysYMD(today, -59), today);
}
