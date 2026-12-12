// Health reports from the files beside the board (Decision 76). Shared by the
// sys CLI (`krnl health …`) and the Health window (IPC), so both show the same
// numbers. Pure fs + the pure engine: no Electron.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { HealthStore, healthDirOf } from './store';
import { queryTimeLog } from '../persistence/timelog';
import { addDaysYMD, localYMD } from '../../shared/ymd';
import type { HealthReport } from '../../shared/health/engine';
import { loadBoardFrom } from '../persistence/board';
import { LIVE_ID } from '../../shared/health/meaning';
import type { WorkSpan } from '../../shared/health/types';
import type { HealthDayDetail, HealthWindowData, LiveSpanInput } from '../../shared/health/window';
import { buildWindowData, dayDetailFrom, liveSpanOf, loadReportFrom, localStart, spansFrom, type HealthSource } from '../../shared/health/windowData';

export { liveSpanOf, localStart };

/** The desktop's health files and time log as a source for the shared builder (Decision 77 phase B). */
export function fileHealthSource(boardPath: string, store = new HealthStore(healthDirOf(boardPath))): HealthSource {
  return {
    readDays: (from, to) => store.readDays(from, to),
    readDaily: () => store.readDaily(),
    readState: () => store.readState(),
    listDays: () => store.listDays(),
    readDemoSpans: () => store.readDemoSpans(),
    timeLog: (from, to) => queryTimeLog(dirname(boardPath), from, to),
    board: () => { try { return loadBoardFrom(boardPath) as unknown as Record<string, unknown>; } catch { return null; } },
  };
}

export interface LoadedReport {
  store: HealthStore;
  report: HealthReport;
  spans: WorkSpan[];
}

/** Work spans from the time log (plus demo sessions while demo data is shown). */
export function spansFor(boardPath: string, store: HealthStore, from: string, to: string): WorkSpan[] {
  return spansFrom(fileHealthSource(boardPath, store), from, to);
}

export function loadHealthReport(boardPath: string, from: string, to: string, now = Date.now(), extra: readonly WorkSpan[] = []): LoadedReport {
  const store = new HealthStore(healthDirOf(boardPath));
  const { report, spans } = loadReportFrom(fileHealthSource(boardPath, store), from, to, now, extra);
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

export function healthDayDetail(boardPath: string, date: string, loaded: LoadedReport, now = Date.now()): HealthDayDetail {
  const src = fileHealthSource(boardPath, loaded.store);
  return dayDetailFrom(src, date, { report: loaded.report, spans: loaded.spans, daily: loaded.store.readDaily() }, now);
}

/** Everything the Health window needs in one call (the shared builder, from this computer's files). */
export function healthWindowData(boardPath: string, opts: { date: string; rangeDays: number; live?: LiveSpanInput | null }, now = Date.now()): HealthWindowData {
  const { data, loaded, from, to } = buildWindowData(fileHealthSource(boardPath), opts, now);
  try { writeSummaries(boardPath, loaded.report.sessions, from, to); } catch { /* the coach does without */ }
  return data;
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
