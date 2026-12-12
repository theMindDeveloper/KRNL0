// The data behind the analytics reads (Decision 74, analytics-cli.md §2.6,
// §2.11): the open board and its folded time log, joined on local time by one
// set of rules. Every read builds its rows from here, so they agree.

import { dirname } from 'path';
import { loadBoardFrom } from '../../main/persistence/board';
import { asBackfillBoard, ensureTimeLogBackfilled, queryTimeLog } from '../../main/persistence/timelog';
import { foldTimeLog, type TimeLogFold, type FoldedSpan } from '../../shared/timelog';
import { addDaysYMD, localYMD } from '../../shared/ymd';
import { classifyTask, mergeTagLibrary } from '../../shared/tags/classify';
import { linksOf } from '../../shared/calsync/types';
import { tagExamples } from '../../renderer/components/nodes/TodoNode/commands';
import type { TodoItem, TodoState } from '../../renderer/components/nodes/TodoNode/types';
import { isDayScheduled, routineOccurrence, type Habit } from '../../renderer/components/nodes/HabitNode/types';
import { habitStreak } from '../../renderer/components/nodes/HabitNode/commands';
import { splitMinutesByLocalDay } from '../../renderer/analytics/dateRange';
import { hmLocal, isoLocal, type ReadRange } from '../../shared/insight/envelope';
import { daysBetween } from '../../shared/insight/args';

export const UNTAGGED = 'untagged';
/** A gap this long between work spans counts as a break (minSinceLastBreak). */
export const GAP_IS_BREAK_MIN = 30;

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);

export interface InsightCtx {
  boardPath: string;
  now?: () => number;
  /** An AI assistant runs this (health consent, F16). */
  byAssistant?: boolean;
  /** Shows the user the health-sharing question in the window (health-biometrics F17). */
  requestHealthConsent?: () => void;
  /**
   * Decision 73 (F82): this run is not the window's own (an assistant's
   * terminal): events of Google-linked calendars are left out of `linked`,
   * titles, times and counts alike. ICS and CalDAV calendars stay.
   */
  hideGoogle?: boolean;
}

export interface Completion { taskId: string; text: string; plannedMin: number; completedAt: string; tag?: string }

export interface SpanRow {
  id: string;
  kind: 'work' | 'break';
  date: string;
  dow: number;
  hour: number;
  startAt: string;
  endAt: string;
  minutes: number;
  taskId: string | null;
  task: string;
  tag: string;
  /** Reached the timer's session length. */
  session: boolean;
  /** Overlaps a planned block of its task. */
  inPlan: boolean;
  plannedMin: number | null;
  /** 1-based order among the day's work spans (breaks: null). */
  indexInDay: number | null;
  minSinceLastBreak: number | null;
  eventsMinBefore: number;
  focusMinBefore: number;
  manual: boolean;
}

export interface EventOcc { name: string; source: 'routine' | 'event' | 'linked'; calendar?: string; date: string; startMs: number; endMs: number; allDay: boolean }

export interface Loaded {
  range: ReadRange;
  now: number;
  today: string;
  board: Loose;
  nodes: Loose[];
  fold: TimeLogFold;
  completions: Completion[];
  habits: Habit[];
  routines: Habit[];
  todoItems: TodoItem[];
  tagOf: (taskId: string | null, text: string, stored: string | null) => string;
  /** Work and break spans in range, by start. */
  spans: SpanRow[];
  events: EventOcc[];
  /** Days in range with no time-log entry at all. */
  emptyLogDays: number;
}

const ymdOfMs = (ms: number): string => localYMD(new Date(ms));
const dowOf = (ymd: string): number => (new Date(`${ymd}T00:00:00`).getDay() + 6) % 7;
const dayStartMs = (ymd: string): number => new Date(`${ymd}T00:00:00`).getTime();

function datesOf(r: ReadRange): string[] {
  const out: string[] = [];
  for (let d = r.from; d <= r.to && out.length <= 400; d = addDaysYMD(d, 1)) out.push(d);
  return out;
}
export { datesOf, dowOf, ymdOfMs };

function loadBoard(boardPath: string): Loose {
  const raw = loadBoardFrom(boardPath);
  return isObj(raw) ? raw : { nodes: [] };
}

function motherState<T>(nodes: Loose[], kind: string): T | undefined {
  const n = nodes.find((x) => x['kind'] === kind && x['isMother'] === true) ?? nodes.find((x) => x['kind'] === kind);
  return n && isObj(n['state']) ? (n['state'] as T) : undefined;
}

/** Load the open board and its time log for `range` (plus `pad` days before, for streak-like context). */
export function loadInsight(ctx: InsightCtx, range: ReadRange, opts: { linked?: boolean } = {}): Loaded {
  const now = ctx.now?.() ?? Date.now();
  const today = ymdOfMs(now);
  const board = loadBoard(ctx.boardPath);
  const nodes = Array.isArray(board['nodes']) ? (board['nodes'] as unknown[]).filter(isObj) : [];
  const dir = dirname(ctx.boardPath);
  try { ensureTimeLogBackfilled(dir, () => asBackfillBoard(board)); } catch { /* answer from what the log holds */ }
  let entries: ReturnType<typeof queryTimeLog> = [];
  try { entries = queryTimeLog(dir, range.from, range.to); } catch { entries = []; }
  const fold = foldTimeLog(entries, { fromYMD: range.from, toYMD: range.to });
  const logDays = new Set(entries.map((e) => ymdOfMs(Date.parse(e.at))));
  const emptyLogDays = datesOf(range).filter((d) => !logDays.has(d)).length;

  const completions = completionsOf(board);

  const habitState = motherState<{ habits?: Habit[] }>(nodes, 'habit');
  const allHabits = (habitState?.habits ?? []).filter((h) => isObj(h) && typeof h.id === 'string');
  const habits = allHabits.filter((h) => h.kind !== 'routine');
  const routines = allHabits.filter((h) => h.kind === 'routine');

  const todoState = motherState<TodoState>(nodes, 'todo');
  const todoItems = (todoState?.items ?? []).filter((i) => isObj(i));
  const tagOf = makeTagResolver(nodes, completions);

  const events = eventsIn(range, routines, opts.linked ? board : null, ctx.hideGoogle === true);
  const spans = spanRows(fold, range, nodes, tagOf, events);
  return { range, now, today, board, nodes, fold, completions, habits, routines, todoItems, tagOf, spans, events, emptyLogDays };
}

/**
 * One tag rule for every read (§2.6 rule 8): the todo item's tag, else the
 * span's stored tag, else the finished task's, else the classifier on the
 * task text, else "untagged".
 */
export function makeTagResolver(nodes: readonly Loose[], completions: readonly Completion[]): (taskId: string | null, text: string, stored: string | null) => string {
  const todoState = motherState<TodoState>([...nodes], 'todo');
  const todoItems = (todoState?.items ?? []).filter((i) => isObj(i));
  const library = mergeTagLibrary(todoState?.tagLibrary);
  const examples = todoState ? tagExamples(todoState) : [];
  const itemTag = new Map<string, string>();
  for (const it of todoItems) if (it.taskNodeId && it.tag) itemTag.set(it.taskNodeId, it.tag);
  const ledgerTag = new Map<string, string>();
  for (const c of completions) if (c.tag) ledgerTag.set(c.taskId, c.tag);
  const taskText = new Map<string, string>();
  for (const n of nodes) if (n['kind'] === 'todo.task' && isObj(n['state'])) taskText.set(n['id'] as string, String((n['state'] as Loose)['text'] ?? ''));
  const classified = new Map<string, string | null>();
  const classify = (text: string): string | null => {
    const k = text.trim().toLowerCase();
    if (!k) return null;
    if (!classified.has(k)) classified.set(k, classifyTask(text, library, examples));
    return classified.get(k) ?? null;
  };
  return (taskId, text, stored) =>
    (taskId ? itemTag.get(taskId) : undefined) ?? stored ?? (taskId ? ledgerTag.get(taskId) : undefined) ?? classify((taskId ? taskText.get(taskId) : undefined) || text) ?? UNTAGGED;
}

/** The completion ledger of a board, read defensively. */
export function completionsOf(board: Loose): Completion[] {
  return (Array.isArray(board['completions']) ? (board['completions'] as unknown[]) : [])
    .filter(isObj)
    .filter((c) => typeof c['taskId'] === 'string' && typeof c['completedAt'] === 'string')
    .map((c) => ({ taskId: c['taskId'] as string, text: String(c['text'] ?? ''), plannedMin: Number(c['plannedMin'] ?? 0) || 0, completedAt: c['completedAt'] as string, ...(typeof c['tag'] === 'string' ? { tag: c['tag'] } : {}) }));
}

/** Routine / one-time events (and linked calendars when given a board) per day of `range`. */
function eventsIn(range: ReadRange, routines: readonly Habit[], linkedBoard: Loose | null, hideGoogle = false): EventOcc[] {
  const out: EventOcc[] = [];
  for (const d of datesOf(range)) {
    const base = dayStartMs(d);
    for (const h of routines) {
      const occ = routineOccurrence(h, d);
      if (!occ || occ.skipped) continue;
      const once = !!h.startsOn && h.startsOn === h.endsOn;
      out.push({ name: h.name, source: once ? 'event' : 'routine', date: d, startMs: base + occ.startMin * 60_000, endMs: base + occ.endMin * 60_000, allDay: false });
    }
  }
  if (linkedBoard) {
    for (const l of linksOf(linkedBoard)) {
      if (!l.on || (hideGoogle && l.kind === 'google')) continue;
      for (const e of l.events) {
        const allDay = e.allDay === true || e.start.length <= 10;
        const s = Date.parse(allDay ? `${e.start.slice(0, 10)}T00:00:00` : e.start);
        const en = Date.parse(allDay ? `${e.end.slice(0, 10)}T00:00:00` : e.end);
        if (!Number.isFinite(s)) continue;
        const date = ymdOfMs(s);
        if (date < range.from || date > range.to) continue;
        out.push({ name: e.title, source: 'linked', calendar: l.name, date, startMs: s, endMs: allDay ? s : Math.max(s, Number.isFinite(en) ? en : s), allDay });
      }
    }
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

interface HistLike { id?: string; completed?: boolean }

function spanRows(fold: TimeLogFold, range: ReadRange, nodes: readonly Loose[], tagOf: Loaded['tagOf'], events: readonly EventOcc[]): SpanRow[] {
  // Whether a span reached the session length: the timer history knows.
  const completed = new Map<string, boolean>();
  let sessionLenMin = 25;
  for (const n of nodes) {
    if (n['kind'] !== 'pomo' || !isObj(n['state'])) continue;
    const st = n['state'] as Loose;
    if (typeof st['durationMin'] === 'number' && st['durationMin'] > 0) sessionLenMin = st['durationMin'];
    const hist = Array.isArray(st['history']) ? (st['history'] as HistLike[]) : [];
    for (const h of hist) if (h && typeof h.id === 'string') completed.set(h.id, h.completed === true);
  }
  // Planned blocks per task (latest plan).
  const plans = new Map<string, { startMs: number; endMs: number; durationMin: number }>();
  for (const t of fold.tasks) {
    if (!t.taskId || !t.plan) continue;
    const s = Date.parse(t.plan.start);
    if (Number.isFinite(s)) plans.set(t.taskId, { startMs: s, endMs: s + t.plan.durationMin * 60_000, durationMin: t.plan.durationMin });
  }
  const sorted = [...fold.spans].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  const rows: SpanRow[] = [];
  const perDay = new Map<string, { idx: number; focus: number; lastBreakEnd: number | null; lastWorkEnd: number | null; sinceBreak: number }>();
  for (const s of sorted) {
    const a = Date.parse(s.startedAt);
    const b = Date.parse(s.endedAt);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const date = ymdOfMs(a);
    const endDate = ymdOfMs(Math.max(a, b - 1));
    if (endDate < range.from || date > range.to) continue;
    const day = perDay.get(date) ?? { idx: 0, focus: 0, lastBreakEnd: null, lastWorkEnd: null, sinceBreak: 0 };
    perDay.set(date, day);
    const isWork = s.kind === 'work';
    const plan = s.taskId ? plans.get(s.taskId) : undefined;
    const evBefore = events.filter((e) => e.date === date && !e.allDay && e.endMs <= a).reduce((m, e) => m + (e.endMs - e.startMs) / 60_000, 0);
    let since: number | null = null;
    if (isWork) {
      if (day.lastWorkEnd !== null && a - day.lastWorkEnd >= GAP_IS_BREAK_MIN * 60_000) day.sinceBreak = 0;
      since = Math.round(day.sinceBreak);
    }
    const known = completed.get(s.spanId);
    rows.push({
      id: s.spanId,
      kind: s.kind,
      date,
      dow: dowOf(date),
      hour: new Date(a).getHours(),
      startAt: isoLocal(a),
      endAt: isoLocal(b),
      minutes: s.minutes,
      taskId: s.taskId,
      task: s.taskText,
      tag: isWork ? tagOf(s.taskId, s.taskText, s.tag) : 'break',
      session: isWork && (known ?? s.minutes >= sessionLenMin),
      inPlan: !!plan && a < plan.endMs && b > plan.startMs,
      plannedMin: plan ? plan.durationMin : null,
      indexInDay: isWork ? ++day.idx : null,
      minSinceLastBreak: since,
      eventsMinBefore: Math.round(evBefore),
      focusMinBefore: Math.round(day.focus),
      manual: s.manual,
    });
    if (isWork) {
      day.focus += s.minutes;
      day.sinceBreak += s.minutes;
      day.lastWorkEnd = b;
    } else {
      day.sinceBreak = 0;
      day.lastBreakEnd = b;
    }
  }
  return rows;
}

// ── day rows ────────────────────────────────────────────────────────────────

export interface DayRow {
  date: string;
  dow: number;
  focusMin: number;
  breakMin: number;
  sessions: number;
  spans: number;
  firstFocusAt: string | null;
  lastFocusAt: string | null;
  longestSpanMin: number;
  tasksDone: number;
  plannedMin: number;
  plannedTasks: number;
  plannedDoneShare: number | null;
  habitsDone: number;
  habitsDue: number;
  habitsMissed: string[];
  eventsMin: number;
  eventCount: number;
  firstEventAt: string | null;
}

/** A habit is due on `date` (its schedule, not a rest day, after it was made; weekly targets are counted per week). */
export function habitDue(h: Habit, date: string): boolean {
  if (h.archived || typeof h.perWeek === 'number') return false;
  if (h.createdAt && date < localYMD(new Date(h.createdAt))) return false;
  if (h.rest?.includes(date)) return false;
  return isDayScheduled(h.schedule, date);
}

/** Split a span's minutes per local day (focus booked on the days worked). */
export function minutesByDay(startMs: number, endMs: number, minutes: number): Array<{ date: string; min: number }> {
  if (!(endMs > startMs)) return [{ date: ymdOfMs(startMs), min: minutes }];
  return splitMinutesByLocalDay(startMs, endMs, minutes).map((p) => ({ date: p.date, min: p.min }));
}

/** Minutes of [startMs, endMs) per local hour of each day. */
export function minutesByHour(startMs: number, endMs: number): Array<{ date: string; hour: number; min: number }> {
  const out: Array<{ date: string; hour: number; min: number }> = [];
  let t = startMs;
  for (let guard = 0; t < endMs && guard < 24 * 400; guard++) {
    const d = new Date(t);
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
    const end = Math.min(endMs, next);
    out.push({ date: ymdOfMs(t), hour: d.getHours(), min: (end - t) / 60_000 });
    t = end;
  }
  return out;
}

export function dayRows(L: Loaded): DayRow[] {
  const rows = new Map<string, DayRow>();
  for (const d of datesOf(L.range)) {
    rows.set(d, { date: d, dow: dowOf(d), focusMin: 0, breakMin: 0, sessions: 0, spans: 0, firstFocusAt: null, lastFocusAt: null, longestSpanMin: 0, tasksDone: 0, plannedMin: 0, plannedTasks: 0, plannedDoneShare: null, habitsDone: 0, habitsDue: 0, habitsMissed: [], eventsMin: 0, eventCount: 0, firstEventAt: null });
  }
  for (const s of L.spans) {
    const a = Date.parse(s.startAt);
    const b = Date.parse(s.endAt);
    for (const p of minutesByDay(a, b, s.minutes)) {
      const r = rows.get(p.date);
      if (!r) continue;
      if (s.kind === 'work') r.focusMin += p.min; else r.breakMin += p.min;
    }
    if (s.kind !== 'work') continue;
    const endDay = rows.get(ymdOfMs(Math.max(a, b - 1)));
    if (endDay && s.session) endDay.sessions += 1;
    const r = rows.get(s.date);
    if (!r) continue;
    r.spans += 1;
    r.longestSpanMin = Math.max(r.longestSpanMin, s.minutes);
    const st = hmLocal(a);
    const en = hmLocal(b);
    if (r.firstFocusAt === null || st < r.firstFocusAt) r.firstFocusAt = st;
    if (r.lastFocusAt === null || en > r.lastFocusAt) r.lastFocusAt = en;
  }
  for (const c of L.completions) {
    const r = rows.get(ymdOfMs(Date.parse(c.completedAt)));
    if (r) r.tasksDone += 1;
  }
  const plannedDone = new Map<string, number>();
  for (const t of L.fold.tasks) {
    if (!t.plan) continue;
    const d = t.plan.start.slice(0, 10);
    const r = rows.get(d);
    if (!r) continue;
    r.plannedMin += t.plan.durationMin;
    r.plannedTasks += 1;
    if (t.done) plannedDone.set(d, (plannedDone.get(d) ?? 0) + 1);
  }
  for (const r of rows.values()) {
    if (r.plannedTasks > 0) r.plannedDoneShare = round2((plannedDone.get(r.date) ?? 0) / r.plannedTasks);
    for (const h of L.habits) {
      const done = (h.log ?? []).includes(r.date);
      if (done) r.habitsDone += 1;
      if (habitDue(h, r.date)) {
        r.habitsDue += 1;
        if (!done && r.date < L.today) r.habitsMissed.push(h.name);
      }
    }
  }
  for (const e of L.events) {
    const r = rows.get(e.date);
    if (!r) continue;
    r.eventCount += 1;
    if (!e.allDay) {
      r.eventsMin += Math.round((e.endMs - e.startMs) / 60_000);
      const at = hmLocal(e.startMs);
      if (r.firstEventAt === null || at < r.firstEventAt) r.firstEventAt = at;
    }
  }
  return [...rows.values()].map((r) => ({ ...r, focusMin: Math.round(r.focusMin), breakMin: Math.round(r.breakMin) }));
}

export const round2 = (x: number): number => Math.round(x * 100) / 100;
export const round1 = (x: number): number => Math.round(x * 10) / 10;

export function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

// ── tasks, habits, tags ─────────────────────────────────────────────────────

export interface TaskRow {
  taskId: string;
  task: string;
  tag: string;
  plannedMin: number | null;
  trackedMin: number;
  ratio: number | null;
  done: boolean;
  deleted: boolean;
  completedAt: string | null;
  dueOn: string | null;
  metDeadline: boolean | null;
  overdue: boolean;
}

export function taskRows(L: Loaded): TaskRow[] {
  const live = new Set(L.nodes.filter((n) => n['kind'] === 'todo.task').map((n) => n['id'] as string));
  const itemOf = new Map<string, TodoItem>();
  for (const it of L.todoItems) if (it.taskNodeId) itemOf.set(it.taskNodeId, it);
  const ledger = new Map<string, Completion>();
  for (const c of L.completions) ledger.set(c.taskId, c);
  const rows = new Map<string, TaskRow>();
  const mk = (taskId: string, text: string, stored: string | null): TaskRow => {
    const it = itemOf.get(taskId);
    const c = ledger.get(taskId);
    return { taskId, task: text || it?.text || c?.text || '', tag: L.tagOf(taskId, text, stored), plannedMin: null, trackedMin: 0, ratio: null, done: false, deleted: !live.has(taskId), completedAt: c ? isoLocal(Date.parse(c.completedAt)) : null, dueOn: it?.dueOn ?? null, metDeadline: null, overdue: false };
  };
  for (const t of L.fold.tasks) {
    if (!t.taskId) continue;
    const r = mk(t.taskId, t.taskText, t.tag);
    r.plannedMin = t.plannedMin;
    r.trackedMin = Math.round(t.totalMin);
    r.done = t.done;
    rows.set(t.taskId, r);
  }
  for (const c of L.completions) {
    const d = ymdOfMs(Date.parse(c.completedAt));
    if (d < L.range.from || d > L.range.to || rows.has(c.taskId)) continue;
    const r = mk(c.taskId, c.text, c.tag ?? null);
    r.plannedMin = c.plannedMin || null;
    r.done = true;
    rows.set(c.taskId, r);
  }
  for (const it of L.todoItems) {
    if (!it.taskNodeId || !it.dueOn || rows.has(it.taskNodeId) || it.droppedAt !== undefined) continue;
    if (it.dueOn < L.range.from || it.dueOn > L.range.to) continue;
    const r = mk(it.taskNodeId, it.text, it.tag ?? null);
    r.done = it.done;
    rows.set(it.taskNodeId, r);
  }
  for (const r of rows.values()) {
    if (r.plannedMin && r.trackedMin > 0) r.ratio = round2(r.trackedMin / r.plannedMin);
    const c = ledger.get(r.taskId);
    if (c) r.done = r.done || true;
    if (r.dueOn) {
      if (c) r.metDeadline = ymdOfMs(Date.parse(c.completedAt)) <= r.dueOn;
      else r.overdue = !r.done && r.dueOn < L.today;
    }
  }
  return [...rows.values()].sort((a, b) => b.trackedMin - a.trackedMin || a.task.localeCompare(b.task));
}

export interface HabitRow {
  id: string;
  name: string;
  perWeek: number | null;
  due: number;
  done: number;
  rate: number | null;
  current: number;
  best: number;
  unit: 'day' | 'week';
  doneByDow: number[];
  dueByDow: number[];
  missed: string[];
}

export function habitRows(L: Loaded): HabitRow[] {
  const dates = datesOf(L.range);
  return L.habits.filter((h) => !h.archived).map((h) => {
    const log = new Set(h.log ?? []);
    const doneByDow = [0, 0, 0, 0, 0, 0, 0];
    const dueByDow = [0, 0, 0, 0, 0, 0, 0];
    let due = 0; let done = 0; let doneOnDue = 0;
    const missed: string[] = [];
    for (const d of dates) {
      const isDone = log.has(d);
      const isDue = habitDue(h, d);
      const w = dowOf(d);
      if (isDone) { done++; doneByDow[w]! += 1; }
      if (isDue) {
        due++; dueByDow[w]! += 1;
        if (isDone) doneOnDue++;
        else if (d < L.today) missed.push(d);
      }
    }
    const s = habitStreak({ log: h.log ?? [], ...(h.schedule ? { schedule: h.schedule } : {}), ...(typeof h.perWeek === 'number' ? { perWeek: h.perWeek } : {}), ...(h.rest ? { rest: h.rest } : {}) }, L.today);
    const perWeek = typeof h.perWeek === 'number' ? h.perWeek : null;
    // A weekly target: due = target × weeks in range.
    if (perWeek) due = Math.round((perWeek * dates.length) / 7);
    const rate = due > 0 ? round2(Math.min(1, (perWeek ? done : doneOnDue) / due)) : null;
    return { id: h.id, name: h.name, perWeek, due, done, rate, current: s.current, best: s.best, unit: s.unit, doneByDow, dueByDow, missed };
  });
}

export interface TagRow { tag: string; focusMin: number; tagShare: number; tasksDone: number; spans: number }

export function tagRows(L: Loaded): TagRow[] {
  const m = new Map<string, TagRow>();
  let total = 0;
  const row = (tag: string): TagRow => { const r = m.get(tag) ?? { tag, focusMin: 0, tagShare: 0, tasksDone: 0, spans: 0 }; m.set(tag, r); return r; };
  for (const s of L.spans) {
    if (s.kind !== 'work') continue;
    const inRange = minutesByDay(Date.parse(s.startAt), Date.parse(s.endAt), s.minutes).filter((p) => p.date >= L.range.from && p.date <= L.range.to).reduce((a, p) => a + p.min, 0);
    const r = row(s.tag);
    r.focusMin += inRange;
    r.spans += 1;
    total += inRange;
  }
  for (const c of L.completions) {
    const d = ymdOfMs(Date.parse(c.completedAt));
    if (d < L.range.from || d > L.range.to) continue;
    row(L.tagOf(c.taskId, c.text, c.tag ?? null)).tasksDone += 1;
  }
  return [...m.values()]
    .map((r) => ({ ...r, focusMin: Math.round(r.focusMin), tagShare: total > 0 ? round2(r.focusMin / total) : 0 }))
    .sort((a, b) => b.focusMin - a.focusMin || b.tasksDone - a.tasksDone);
}

// ── hours ───────────────────────────────────────────────────────────────────

export interface HourRow { date: string; hour: number; focusMin: number; breakMin: number; tasksDone: number; eventsMin: number; inPlan: boolean }

export function hourRows(L: Loaded): HourRow[] {
  const m = new Map<string, HourRow>();
  const row = (date: string, hour: number): HourRow | null => {
    if (date < L.range.from || date > L.range.to) return null;
    const k = `${date}|${hour}`;
    const r = m.get(k) ?? { date, hour, focusMin: 0, breakMin: 0, tasksDone: 0, eventsMin: 0, inPlan: false };
    m.set(k, r);
    return r;
  };
  for (const s of L.spans) {
    for (const p of minutesByHour(Date.parse(s.startAt), Date.parse(s.endAt))) {
      const r = row(p.date, p.hour);
      if (!r) continue;
      if (s.kind === 'work') r.focusMin += p.min; else r.breakMin += p.min;
    }
  }
  for (const c of L.completions) {
    const t = Date.parse(c.completedAt);
    const r = row(ymdOfMs(t), new Date(t).getHours());
    if (r) r.tasksDone += 1;
  }
  for (const e of L.events) {
    if (e.allDay) continue;
    for (const p of minutesByHour(e.startMs, e.endMs)) { const r = row(p.date, p.hour); if (r) r.eventsMin += p.min; }
  }
  for (const t of L.fold.tasks) {
    if (!t.plan) continue;
    const a = Date.parse(t.plan.start);
    if (!Number.isFinite(a)) continue;
    for (const p of minutesByHour(a, a + t.plan.durationMin * 60_000)) { const r = row(p.date, p.hour); if (r) r.inPlan = true; }
  }
  return [...m.values()]
    .map((r) => ({ ...r, focusMin: Math.round(r.focusMin), breakMin: Math.round(r.breakMin), eventsMin: Math.round(r.eventsMin) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour);
}

// ── timeline ────────────────────────────────────────────────────────────────

export interface TimelineRow { at: string | null; date: string; type: string; text: string; tag?: string; minutes?: number; id?: string }

export function timelineRows(L: Loaded, withTitles: boolean): TimelineRow[] {
  const out: Array<TimelineRow & { k: number }> = [];
  const inR = (d: string): boolean => d >= L.range.from && d <= L.range.to;
  for (const s of L.spans) {
    const a = Date.parse(s.startAt);
    const b = Date.parse(s.endAt);
    const label = s.kind === 'work' ? (s.task || 'work') : 'break';
    if (inR(ymdOfMs(a))) out.push({ k: a, at: s.startAt, date: ymdOfMs(a), type: `${s.kind}.start`, text: label, ...(s.kind === 'work' ? { tag: s.tag } : {}), id: s.id });
    if (inR(ymdOfMs(Math.max(a, b - 1)))) out.push({ k: b, at: s.endAt, date: ymdOfMs(Math.max(a, b - 1)), type: `${s.kind}.end`, text: label, minutes: s.minutes, id: s.id });
  }
  for (const c of L.completions) {
    const t = Date.parse(c.completedAt);
    if (inR(ymdOfMs(t))) out.push({ k: t, at: isoLocal(t), date: ymdOfMs(t), type: 'task.done', text: c.text, tag: L.tagOf(c.taskId, c.text, c.tag ?? null), id: c.taskId });
  }
  for (const t of L.fold.tasks) {
    if (!t.plan || !t.taskId) continue;
    const a = Date.parse(t.plan.start);
    if (Number.isFinite(a) && inR(ymdOfMs(a))) out.push({ k: a, at: isoLocal(a), date: ymdOfMs(a), type: 'plan', text: t.taskText, minutes: t.plan.durationMin, id: t.taskId });
  }
  for (const e of L.events) {
    const text = e.source === 'linked' ? (withTitles ? `${e.name} (${e.calendar ?? 'linked'})` : `event (${e.calendar ?? 'linked'})`) : e.name;
    out.push({ k: e.startMs, at: e.allDay ? null : isoLocal(e.startMs), date: e.date, type: e.source, text, ...(e.allDay ? {} : { minutes: Math.round((e.endMs - e.startMs) / 60_000) }) });
  }
  for (const h of L.habits) {
    for (const d of h.log ?? []) if (inR(d)) out.push({ k: dayStartMs(d) - 1, at: null, date: d, type: 'habit.done', text: h.name });
  }
  return out.sort((a, b) => a.k - b.k).map(({ k: _k, ...r }) => r);
}

export function rangeDays(r: ReadRange): number {
  return daysBetween(r.from, r.to);
}

export type { FoldedSpan };
