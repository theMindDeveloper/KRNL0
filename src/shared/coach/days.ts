// Spans into blocks, stretches and day rows (study-coach F2, F3, F5). Pure.

import { addDaysYMD, localYMD } from '../ymd';
import { P } from './params';
import { runningStretchStart as sharedRunningStretchStart } from '../health/meaning';
import type { CoachEvent, CoachLogEvent, CoachSpan } from './types';

const MIN = 60_000;

export const ymdOf = (ms: number): string => localYMD(new Date(ms));
export const minuteOfDay = (ms: number): number => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
export const dayStartOf = (ymd: string): number => { const [y, m, d] = ymd.split('-').map(Number) as [number, number, number]; return new Date(y, m - 1, d).getTime(); };

export interface Block {
  day: string;
  start: number;
  end: number;
  workedMin: number;
  tag: string | null;
  taskId: string | null;
  manual: boolean;
  /** The length the timer was set to (F4), or null when unknown or in observe mode. */
  targetMin: number | null;
  finished: boolean | null;
  stoppedEarly: boolean | null;
  endedByEvent: boolean;
  /** A finished block followed by work within 2 minutes. */
  skippedBreakAfter: boolean | null;
}

export interface Stretch { day: string; start: number; end: number; minutes: number }

export interface DayRow {
  day: string;
  workMin: number;
  firstWork: number | null;
  lastWorkEnd: number | null;
  blocks: Block[];
  stretches: Stretch[];
}

/** The timer setting in force at a moment, from the coach's own record (F4 fallback 3). */
export function configAt(log: readonly CoachLogEvent[], at: number): { sessionMin: number; mode: 'pomodoro' | 'observe' } | null {
  let found: { sessionMin: number; mode: 'pomodoro' | 'observe' } | null = null;
  for (const e of log) {
    if (e.type !== 'config.seen') continue;
    if (Date.parse(e.at) > at) break;
    found = { sessionMin: e.sessionMin, mode: e.mode };
  }
  return found;
}

/** Work spans worth learning from (F2): no forgotten timers, sorted. */
export function cleanWork(spans: readonly CoachSpan[]): CoachSpan[] {
  return spans
    .filter((s) => s.kind === 'work' && s.end > s.start && (s.end - s.start) / MIN <= P('forgottenTimerMin'))
    .sort((a, b) => a.start - b.start);
}

/** F3: "Extend" closes the finished piece and opens the next at the same moment; a real new block starts later. */
export const EXTEND_GAP_MS = 2_000;
const sameWork = (a: CoachSpan, b: CoachSpan): boolean => (a.taskId || b.taskId ? a.taskId === b.taskId : (a.label ?? '') === (b.label ?? ''));

export function buildBlocks(work: readonly CoachSpan[], events: readonly CoachEvent[], log: readonly CoachLogEvent[]): Block[] {
  const groups: CoachSpan[][] = [];
  for (const s of work) {
    const g = groups[groups.length - 1];
    const prev = g?.[g.length - 1];
    // F3: an "Extend" at the bell continues the block: the finished piece and the next of the same
    // task with no gap at all (a skipped break always has one) are one block, finished, break not skipped
    const extended = !!prev && prev.completed === true && s.start - prev.end < EXTEND_GAP_MS && sameWork(prev, s);
    if (g && prev && ymdOf(prev.start) === ymdOf(s.start) && (s.start - prev.end) / MIN < P('blockGapMin') && (prev.completed !== true || extended)) g.push(s);
    else groups.push([s]);
  }
  const blocks: Block[] = groups.map((g) => {
    const first = g[0]!, last = g[g.length - 1]!;
    const workedMin = g.reduce((a, s) => a + (s.end - s.start) / MIN, 0);
    const tagMin = new Map<string | null, number>();
    for (const s of g) tagMin.set(s.tag, (tagMin.get(s.tag) ?? 0) + (s.end - s.start));
    const tag = [...tagMin].sort((a, b) => b[1] - a[1])[0]![0];
    const manual = g.every((s) => s.manual);
    const fromSpan = g.find((s) => typeof s.targetMin === 'number')?.targetMin;
    const cfg = fromSpan === undefined ? configAt(log, first.start) : null;
    const targetMin = fromSpan ?? (cfg && cfg.mode === 'pomodoro' ? cfg.sessionMin : null);
    const completed = g.some((s) => s.completed === true);
    const endedByEvent = events.some((e) => Math.abs(e.start - last.end) <= 2 * MIN);
    const finished = targetMin === null ? null : completed || workedMin >= targetMin;
    const stoppedEarly = targetMin === null || manual ? null : !completed && !endedByEvent && workedMin < P('stoppedEarlyShare') * targetMin;
    return { day: ymdOf(first.start), start: first.start, end: last.end, workedMin, tag, taskId: first.taskId, manual, targetMin, finished, stoppedEarly, endedByEvent, skippedBreakAfter: null };
  });
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!, next = blocks[i + 1];
    if (b.finished !== true) continue;
    b.skippedBreakAfter = !!next && next.day === b.day && (next.start - b.end) / MIN <= P('skippedBreakMin');
  }
  return blocks;
}

export function buildStretches(work: readonly CoachSpan[]): Stretch[] {
  const out: Stretch[] = [];
  for (const s of work) {
    const cur = out[out.length - 1];
    if (cur && cur.day === ymdOf(s.start) && (s.start - cur.end) / MIN < P('stretchGapMin')) { cur.end = Math.max(cur.end, s.end); cur.minutes += (s.end - s.start) / MIN; }
    else out.push({ day: ymdOf(s.start), start: s.start, end: s.end, minutes: (s.end - s.start) / MIN });
  }
  return out;
}

/** Work minutes per local day, splitting spans at midnight. */
export function minutesByDay(work: readonly CoachSpan[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of work) {
    for (let t = s.start; t < s.end;) {
      const d = ymdOf(t);
      const next = Math.min(s.end, dayStartOf(addDaysYMD(d, 1)));
      out.set(d, (out.get(d) ?? 0) + (next - t) / MIN);
      t = next;
    }
  }
  return out;
}

export function buildDays(work: readonly CoachSpan[], blocks: readonly Block[], stretches: readonly Stretch[]): Map<string, DayRow> {
  const mins = minutesByDay(work);
  const rows = new Map<string, DayRow>();
  const row = (day: string): DayRow => {
    let r = rows.get(day);
    if (!r) { r = { day, workMin: mins.get(day) ?? 0, firstWork: null, lastWorkEnd: null, blocks: [], stretches: [] }; rows.set(day, r); }
    return r;
  };
  for (const d of mins.keys()) row(d);
  for (const s of work) {
    const r = row(ymdOf(s.start));
    r.firstWork = r.firstWork === null ? s.start : Math.min(r.firstWork, s.start);
    r.lastWorkEnd = r.lastWorkEnd === null ? s.end : Math.max(r.lastWorkEnd, s.end);
  }
  for (const b of blocks) row(b.day).blocks.push(b);
  for (const s of stretches) row(s.day).stretches.push(s);
  return rows;
}

export const isWorkingDay = (r: DayRow | undefined): boolean => !!r && r.workMin >= P('workingDayMin');

/** The running stretch: from the running span's start, chained back over gaps under 5 minutes (the Health window's rule). */
export function runningStretchStart(work: readonly CoachSpan[], runningStart: number): number {
  return sharedRunningStretchStart(work, runningStart, P('stretchGapMin'));
}

