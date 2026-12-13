// The Health window and the coach on the website (Decision 77 phase B):
// answered from this browser's synced copy with the same builders the
// desktop uses (shared/health/windowData.ts, shared/coach/input.ts). Read
// only: the website never syncs Google, runs the watch, or does the coach's
// due work (a computer does), and it logs nothing the coach would count.

import { addDaysYMD, localYMD } from '../shared/ymd';
import { utcDates } from '../shared/health/minutes';
import { buildWindowData, loadReportFrom, type HealthSource } from '../shared/health/windowData';
import { coachInputOf } from '../shared/coach/input';
import { coachOf, type CoachMoment, type CoachOutput } from '../shared/coach';
import type { HealthWindowData, LiveSpanInput } from '../shared/health/window';
import type { MinuteDay } from '../shared/health/types';
import type { WebHost } from './sync/host';

export function webHealthSource(host: WebHost): HealthSource {
  const data = host.data;
  return {
    readDays: (from, to) => utcDates(from, to).map((d) => data.day(d)).filter((d): d is MinuteDay => d !== null),
    readDaily: () => data.daily(),
    readState: () => data.state(),
    listDays: () => data.days(),
    readDemoSpans: () => [],
    timeLog: (from) => { const id = host.activeId(); return id ? host.queryTimelog(id, from) : []; },
    board: () => host.activeBoard() as Record<string, unknown> | null,
  };
}

function liveOf(v: unknown): LiveSpanInput | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o['start'] !== 'number' || !Number.isFinite(o['start'])) return null;
  return { start: o['start'], label: typeof o['label'] === 'string' ? o['label'].slice(0, 200) : '', tag: typeof o['tag'] === 'string' ? o['tag'] : null, taskId: typeof o['taskId'] === 'string' ? o['taskId'] : null };
}

export function webHealthData(host: WebHost, date: unknown, rangeDays: unknown, live: unknown, now = Date.now()): HealthWindowData {
  const d = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : localYMD(new Date(now));
  const r = [14, 30, 90].includes(Number(rangeDays)) ? Number(rangeDays) : 30;
  return buildWindowData(webHealthSource(host), { date: d, rangeDays: r, live: liveOf(live) }, now).data;
}

const MOMENTS: readonly CoachMoment[] = ['open', 'block-end', 'idle', 'in-block', 'task-length'];

/** The coach's answer, read only: nothing is done or logged here (a computer does that). */
export function webCoach(host: WebHost, momentIn: unknown, liveIn: unknown, now = Date.now()): CoachOutput {
  const src = webHealthSource(host);
  const live = liveOf(liveIn);
  const moment: CoachMoment = MOMENTS.includes(momentIn as CoachMoment) ? (momentIn as CoachMoment) : live ? 'in-block' : 'open';
  const boardId = host.activeId();
  const today = localYMD(new Date(now));
  const { input } = coachInputOf({
    board: () => host.activeBoard(),
    timeLog: (from) => (boardId ? host.queryTimelog(boardId, from) : []),
    healthState: () => src.readState(),
    daily: () => src.readDaily(),
    // the desktop keeps Health's scored sessions in summaries.json; here they are scored on the spot
    summaries: () => {
      if (host.data.days().length === 0) return null;
      const { report } = loadReportFrom(src, addDaysYMD(today, -59), today, now);
      return report.sessions.filter((s) => s.load !== null).map((s) => ({ start: s.start, end: s.end, tag: s.tag, load: s.load }));
    },
    log: () => (boardId ? host.data.coachLog(boardId) : []),
  }, { now, moment });
  if (live) input.running = { start: live.start, label: live.label, tag: live.tag };
  return { ...coachOf(input), due: [] };
}
