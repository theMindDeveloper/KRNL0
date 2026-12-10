// Decision 73 — the day lines behind the Analytics chapters: for each day of a
// range, the focus spans at the hours they happened, the tasks ticked and the
// habits checked. Pure: board + engine events + range + clock in, data out.
// Spans come from the same Timer reality the tag breakdown and the Calendar
// read (selectPomoReality), so every page agrees on the minutes.

import type { Board } from '../../shared/types';
import type { CompletionRecord } from '../../shared/types/board';
import { selectPomoReality } from '../store/pomoReality';
import { eachDay, parseYMD, toYMD } from './dateRange';
import type { AnalyticsEvent, RangeArg } from './types';

export interface DaySpan {
  /** Hours from the day's local midnight (0..24). */
  a: number;
  b: number;
  taskId: string | null;
  /** The task's text or the session's label, '' when it had neither. */
  label: string;
}

export interface DayTick {
  /** Hour of the day the task was ticked. */
  t: number;
  taskId: string;
  text: string;
}

export interface DayLine {
  date: string;
  /** Monday = 0 … Sunday = 6. */
  dow: number;
  spans: DaySpan[];
  done: DayTick[];
  /** Ids of the habits checked that day. */
  habits: string[];
  /** Minutes of focus (the sum of the spans). */
  focusMin: number;
}

const HOUR = 3_600_000;
const midnight = (ms: number): number => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const nextMidnight = (ms: number): number => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); };

export function dayLines(board: Board | null, events: readonly AnalyticsEvent[], range: RangeArg, nowMs: number): DayLine[] {
  const dates = eachDay(range);
  const map = new Map<string, DayLine>(dates.map((date) => [date, { date, dow: (parseYMD(date).getDay() + 6) % 7, spans: [], done: [], habits: [], focusMin: 0 }]));
  const taskText = new Map<string, string>();
  for (const n of board?.nodes ?? []) if (n.kind === 'todo.task') taskText.set(n.id, String((n.state as { text?: string } | undefined)?.text ?? ''));
  const ledger = (board?.completions ?? []) as CompletionRecord[];
  for (const c of ledger) if (!taskText.has(c.taskId)) taskText.set(c.taskId, c.text);

  for (const seg of selectPomoReality(board, nowMs)) {
    if (seg.kind === 'break' || !(seg.endMs > seg.startMs)) continue;
    // A span over midnight is drawn on both days.
    let s = seg.startMs;
    while (s < seg.endMs) {
      const day0 = midnight(s), end = Math.min(seg.endMs, nextMidnight(s));
      const line = map.get(toYMD(new Date(s)));
      if (line) {
        const label = (seg.taskId ? taskText.get(seg.taskId) : '') || seg.label || '';
        line.spans.push({ a: (s - day0) / HOUR, b: (end - day0) / HOUR, taskId: seg.taskId, label });
        line.focusMin += (end - s) / 60_000;
      }
      s = end;
    }
  }
  for (const c of ledger) {
    const ms = Date.parse(c.completedAt);
    if (!Number.isFinite(ms)) continue;
    const line = map.get(toYMD(new Date(ms)));
    if (line) line.done.push({ t: (ms - midnight(ms)) / HOUR, taskId: c.taskId, text: c.text });
  }
  for (const e of events) {
    if (e.type !== 'habit.checkin') continue;
    const line = map.get(e.date);
    const id = e.metadata?.['habitId'];
    if (line && typeof id === 'string' && !line.habits.includes(id)) line.habits.push(id);
  }
  for (const line of map.values()) { line.spans.sort((x, y) => x.a - y.a); line.done.sort((x, y) => x.t - y.t); }
  return dates.map((d) => map.get(d)!);
}

/** The hours worth drawing: from the earliest start to the latest end, at least `min` hours wide. */
export function hourWindow(lines: readonly DayLine[], min = 10): { h0: number; h1: number } {
  const spans = lines.flatMap((l) => l.spans);
  if (spans.length === 0) return { h0: 8, h1: 8 + min };
  let h0 = Math.floor(Math.min(...spans.map((s) => s.a)));
  let h1 = Math.ceil(Math.max(...spans.map((s) => s.b)));
  if (h1 - h0 < min) { h1 = Math.min(24, h0 + min); h0 = h1 - min; }
  return { h0: Math.max(0, h0), h1: Math.min(24, h1) };
}

/** Focus minutes and tasks ticked for each weekday (Mon = 0) and hour. */
export function weekBoard(lines: readonly DayLine[]): { focus: number[][]; tasks: number[][]; days: number[] } {
  const focus = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  const tasks = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  const days = Array<number>(7).fill(0);
  for (const l of lines) {
    days[l.dow]! += 1;
    for (const s of l.spans) for (let h = Math.floor(s.a); h < Math.ceil(s.b) && h < 24; h++) focus[l.dow]![h]! += Math.max(0, Math.min(s.b, h + 1) - Math.max(s.a, h)) * 60;
    for (const d of l.done) tasks[l.dow]![Math.min(23, Math.floor(d.t))]! += 1;
  }
  return { focus, tasks, days };
}

/** Runs of consecutive true values: the current run (ending at the last day) and the longest. */
export function runs(on: readonly boolean[]): { current: number; best: number } {
  let best = 0, run = 0;
  for (const v of on) { run = v ? run + 1 : 0; best = Math.max(best, run); }
  return { current: run, best };
}

export function median(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
