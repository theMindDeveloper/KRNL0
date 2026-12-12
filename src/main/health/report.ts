// Health reports from the files beside the board (Decision 76). Shared by the
// sys CLI (`krnl health …`) and the Health window (IPC), so both show the same
// numbers. Pure fs + the pure engine: no Electron.

import { existsSync, readdirSync, statSync } from 'fs';
import { dirname, join } from 'path';
import { HealthStore, healthDirOf } from './store';
import { queryTimeLog } from '../persistence/timelog';
import { foldTimeLog } from '../../shared/timelog';
import { addDaysYMD, localYMD } from '../../shared/ymd';
import { BASELINE_DAYS, buildHealthReport, type HealthReport } from '../../shared/health/engine';
import { workSpansOf } from '../../shared/health/spans';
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
