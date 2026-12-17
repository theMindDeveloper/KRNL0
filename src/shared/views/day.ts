// What a board says about one day, read with the app's own rules
// (routineSpansOn, countOn, habitStreak, selectSchedule), so a view says what
// the app says (Decision 69). Pure: the board and the time come in.

import type { Board, Node } from '../types';
import type { TodoItem, TodoState } from '../../renderer/components/nodes/TodoNode/types';
import type { TaskState } from '../../renderer/components/nodes/TaskNode/types';
import type { PomoConfig, PomoState } from '../../renderer/components/nodes/PomoNode/types';
import { allDayEventOn, countOn, isDayScheduled, isRoutine, routineSpansOn, type Habit, type HabitState } from '../../renderer/components/nodes/HabitNode/types';
import { habitStreak } from '../../renderer/components/nodes/HabitNode/commands';
import { eventTitleAndPlaceOf } from '../../renderer/components/nodes/CalendarNode/eventText';
import { selectSchedule } from '../../renderer/store/scheduleSelector';
import { addDays, isoDow, minOnDay, wallAt, wallToMs, type Wall } from './time';

export interface PlanRow {
  id: string;
  text: string;
  done: boolean;
  /** Minutes on the shown day when it has a time there. */
  at: number | null;
  flag: 'overdue' | 'due' | null;
}

export type TimerStatus = 'idle' | 'focus' | 'paused' | 'break' | 'over';

export interface TimerInfo {
  status: TimerStatus;
  observe: boolean;
  label: string;
  /** focus: when the session reaches its length; break: when the break's length is up. */
  endsAt: number | null;
  startedAt: number | null;
  /** paused: minutes of the session left. */
  leftMin: number | null;
  sessionMin: number;
  breakMin: number;
  sessionsToday: number;
  focusMinToday: number;
}

export interface HabitRow {
  id: string;
  name: string;
  done: boolean;
  /** "3/8 glasses" habits. */
  count: { n: number; target: number; unit: string } | null;
  streak: number;
  streakUnit: 'day' | 'week';
  /** This week, Monday first: ticked, and whether the day counts for it. */
  week: Array<{ done: boolean; due: boolean; today: boolean }>;
}

export interface AgendaItem {
  id: string;
  title: string;
  place: string | null;
  start: number;
  end: number;
  kind: 'event' | 'plan';
}

export interface WeekDay {
  ymd: string;
  dow: number;
  today: boolean;
  items: Array<{ title: string; at: number | null }>;
}

export interface DayData {
  now: Wall;
  nowMs: number;
  plans: { open: PlanRow[]; done: PlanRow[]; undated: PlanRow[] };
  timer: TimerInfo;
  habits: HabitRow[];
  agenda: AgendaItem[];
  agendaTomorrow: AgendaItem[];
  week: WeekDay[];
  stats: { plansDone: number; plansOpen: number; habitsDone: number; habitsDue: number; focusMin: number; sessions: number };
  /** The next moment (epoch ms) this changes by itself. */
  nextChangeAt: number;
}

const motherOf = (nodes: readonly Node[], kind: string): Node | undefined => nodes.find((n) => n.kind === kind && n.isMother);
const ms = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
};

function todoItems(nodes: readonly Node[]): TodoItem[] {
  const st = motherOf(nodes, 'todo')?.state as Partial<TodoState> | undefined;
  return Array.isArray(st?.items) ? st.items.filter((i) => i && typeof i.id === 'string') : [];
}

function habitsOf(nodes: readonly Node[]): Habit[] {
  const out: Habit[] = [];
  for (const n of nodes) {
    if (n.kind !== 'habit' || !n.isMother) continue;
    const hs = (n.state as Partial<HabitState> | undefined)?.habits;
    if (Array.isArray(hs)) out.push(...hs.filter((h) => h && typeof h.id === 'string' && Array.isArray(h.log)));
  }
  return out;
}

/** Start times of planned plans (from the chain schedule, the app's own), by plan item id. */
function planTimes(board: Board, items: readonly TodoItem[]): Map<string, string> {
  const out = new Map<string, string>();
  const { placements } = selectSchedule(board);
  const byTask = new Map<string, string>();
  for (const p of placements.values()) byTask.set(p.taskId, p.startISO.slice(0, 16));
  for (const it of items) {
    const t = (it.taskNodeId && byTask.get(it.taskNodeId)) || it.scheduledFor;
    if (typeof t === 'string' && t.length >= 16) out.set(it.id, t.slice(0, 16));
  }
  return out;
}

function readPlans(items: readonly TodoItem[], times: Map<string, string>, now: Wall, tz: string): DayData['plans'] {
  const today = now.ymd;
  const open: Array<PlanRow & { rank: number; order: number }> = [];
  const undated: PlanRow[] = [];
  const done: PlanRow[] = [];
  items.forEach((it, order) => {
    if (it.droppedAt !== undefined) return;
    const text = typeof it.text === 'string' && it.text.trim() ? it.text.trim() : 'Untitled';
    const when = times.get(it.id);
    const at = minOnDay(when, today);
    if (it.done) {
      const doneAt = ms(it.completedAt);
      if (doneAt !== null && wallAt(doneAt, tz).ymd === today && it.archivedAt === undefined) done.push({ id: it.id, text, done: true, at, flag: null });
      return;
    }
    const overdue = (typeof it.dueOn === 'string' && it.dueOn < today) || (when !== undefined && when.slice(0, 10) < today);
    const due = typeof it.dueOn === 'string' && it.dueOn === today;
    const onToday = it.onDay === today || at !== null;
    const row: PlanRow = { id: it.id, text, done: false, at, flag: overdue ? 'overdue' : due ? 'due' : null };
    if (overdue || due || onToday) open.push({ ...row, rank: at !== null ? 0 : overdue ? 1 : due ? 2 : 3, order });
    else if (!when && typeof it.onDay !== 'string') undated.push(row);
  });
  open.sort((a, b) => a.rank - b.rank || (a.at ?? 0) - (b.at ?? 0) || a.order - b.order);
  return { open: open.map(({ rank: _r, order: _o, ...r }) => r), done, undated };
}

function readTimer(nodes: readonly Node[], nowMs: number, now: Wall, tz: string): TimerInfo {
  const pomo = motherOf(nodes, 'pomo') ?? nodes.find((n) => n.kind === 'pomo');
  const st = (pomo?.state ?? {}) as Partial<PomoState>;
  const cfg = (pomo?.config ?? {}) as Partial<PomoConfig>;
  const observe = cfg.mode === 'observe';
  const sessionMin = typeof st.durationMin === 'number' && st.durationMin > 0 ? st.durationMin : cfg.sessionMin ?? 25;
  const breakMin = typeof st.breakMin === 'number' && st.breakMin > 0 ? st.breakMin : cfg.shortBreakMin ?? 5;
  let label = typeof st.label === 'string' ? st.label.trim() : '';
  if (!label && st.activeTaskId) {
    const task = nodes.find((n) => n.id === st.activeTaskId);
    const t = (task?.state as Partial<TaskState> | undefined)?.text;
    if (typeof t === 'string') label = t.trim();
  }
  let sessionsToday = 0;
  let focusMinToday = 0;
  for (const r of Array.isArray(st.history) ? st.history : []) {
    const s = ms(r?.startedAt);
    if (s === null || wallAt(s, tz).ymd !== now.ymd) continue;
    if ((r.kind ?? 'work') !== 'work') continue;
    focusMinToday += typeof r.durationMin === 'number' ? r.durationMin : 0;
    if (r.completed) sessionsToday++;
  }
  const startedAt = ms(st.startedAt);
  const workSec = typeof st.sessionWorkSec === 'number' ? st.sessionWorkSec : 0;
  const base = { observe, label, sessionMin, breakMin, sessionsToday, focusMinToday, startedAt };
  if (st.status === 'running' && startedAt !== null) {
    const endsAt = observe ? null : startedAt + (sessionMin * 60 - workSec) * 1000;
    return { ...base, status: endsAt !== null && nowMs >= endsAt ? 'over' : 'focus', endsAt, leftMin: null };
  }
  if (st.status === 'paused') return { ...base, status: 'paused', endsAt: null, leftMin: Math.max(0, Math.round(sessionMin - workSec / 60)) };
  if (st.status === 'break' && startedAt !== null) {
    // A break whose time is up is over: the timer waits for the next session
    // (the board keeps 'break' until the app opens again).
    const endsAt = startedAt + breakMin * 60_000;
    if (nowMs < endsAt) return { ...base, status: 'break', endsAt, leftMin: null };
  }
  return { ...base, status: 'idle', endsAt: null, leftMin: null, startedAt: null };
}

function readHabits(habits: readonly Habit[], now: Wall): HabitRow[] {
  const monday = addDays(now.ymd, 1 - now.dow);
  const out: HabitRow[] = [];
  for (const h of habits) {
    if (isRoutine(h) || h.archived) continue;
    const weekly = typeof h.perWeek === 'number' && h.perWeek >= 1;
    if (!weekly && !isDayScheduled(h.schedule, now.ymd)) continue;
    const n = countOn(h, now.ymd);
    const target = h.amount?.target ?? 1;
    const streak = habitStreak(h, now.ymd);
    const week = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(monday, i);
      return { done: h.log.includes(d), due: weekly || isDayScheduled(h.schedule, d), today: d === now.ymd };
    });
    out.push({
      id: h.id,
      name: typeof h.name === 'string' && h.name.trim() ? h.name.trim() : 'Habit',
      done: h.log.includes(now.ymd) || n >= target,
      count: h.amount ? { n, target: h.amount.target, unit: h.amount.unit } : null,
      streak: streak.current,
      streakUnit: streak.unit,
      week,
    });
  }
  return out;
}

function readAgenda(board: Board, habits: readonly Habit[], items: readonly TodoItem[], times: Map<string, string>, day: string): AgendaItem[] {
  const out: AgendaItem[] = [];
  for (const h of habits) {
    if (!isRoutine(h) || h.archived) continue;
    for (const s of routineSpansOn(h, day)) {
      if (s.skipped) continue;
      const { title, place } = eventTitleAndPlaceOf(h);
      out.push({ id: `${h.id}:${s.date}${s.spill ? ':spill' : ''}`, title: title || 'Event', place, start: s.startMin, end: s.endMin, kind: 'event' });
    }
  }
  const tasks = new Map(board.nodes.filter((n) => n.kind === 'todo.task').map((n) => [n.id, n.state as Partial<TaskState>]));
  for (const p of selectSchedule(board).placements.values()) {
    if (p.startISO.slice(0, 10) !== day) continue;
    const st = tasks.get(p.taskId);
    if (!st || st.done) continue;
    const start = minOnDay(p.startISO, day) ?? 0;
    const endSameDay = minOnDay(p.endISO, day);
    out.push({ id: p.taskId, title: (st.text ?? '').trim() || 'Plan', place: null, start, end: endSameDay ?? 1440, kind: 'plan' });
  }
  // Plans with a time and no card yet (cards are placed by the schedule above).
  for (const it of items) {
    if (it.done || it.droppedAt !== undefined || it.taskNodeId) continue;
    const at = minOnDay(times.get(it.id), day);
    if (at === null) continue;
    out.push({ id: it.id, title: it.text.trim() || 'Plan', place: null, start: at, end: Math.min(1440, at + 30), kind: 'plan' });
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end || a.title.localeCompare(b.title));
}

function readWeek(board: Board, habits: readonly Habit[], items: readonly TodoItem[], times: Map<string, string>, now: Wall): WeekDay[] {
  const monday = addDays(now.ymd, 1 - now.dow);
  return Array.from({ length: 7 }, (_, i) => {
    const ymd = addDays(monday, i);
    const timed = readAgenda(board, habits, items, times, ymd).map((a) => ({ title: a.title, at: a.start }));
    const allDay = habits.filter((h) => allDayEventOn(h, ymd)).map((h) => ({ title: eventTitleAndPlaceOf(h).title || 'Event', at: null }));
    const untimed = items
      .filter((it) => !it.done && it.droppedAt === undefined && (it.onDay === ymd || it.dueOn === ymd) && !times.has(it.id))
      .map((it) => ({ title: it.text.trim() || 'Plan', at: null }));
    return { ymd, dow: isoDow(ymd), today: ymd === now.ymd, items: [...allDay, ...timed, ...untimed] };
  });
}

/** What `board` says about the day at `nowMs` in `tz`. */
export function readDay(board: Board, nowMs: number, tz: string): DayData {
  const now = wallAt(nowMs, tz);
  const nodes = Array.isArray(board.nodes) ? board.nodes : [];
  const items = todoItems(nodes);
  const habits = habitsOf(nodes);
  const times = planTimes(board, items);
  const plans = readPlans(items, times, now, tz);
  const timer = readTimer(nodes, nowMs, now, tz);
  const habitRows = readHabits(habits, now);
  const agenda = readAgenda(board, habits, items, times, now.ymd);
  const agendaTomorrow = readAgenda(board, habits, items, times, addDays(now.ymd, 1));
  const week = readWeek(board, habits, items, times, now);

  // Moments this changes on its own: midnight, the timer's end, each
  // event or planned time starting or ending today.
  const candidates: number[] = [wallToMs(now.ymd, 1440, tz)];
  if (timer.endsAt !== null && timer.endsAt > nowMs) candidates.push(timer.endsAt);
  for (const a of agenda) {
    for (const m of [a.start, a.end]) if (m > now.min && m < 1440) candidates.push(wallToMs(now.ymd, m, tz));
  }
  const nextChangeAt = Math.min(...candidates.filter((t) => t > nowMs));

  return {
    now,
    nowMs,
    plans,
    timer,
    habits: habitRows,
    agenda,
    agendaTomorrow,
    week,
    stats: {
      plansDone: plans.done.length,
      plansOpen: plans.open.length,
      habitsDone: habitRows.filter((h) => h.done).length,
      habitsDue: habitRows.length,
      focusMin: timer.focusMinToday,
      sessions: timer.sessionsToday,
    },
    nextChangeAt,
  };
}
