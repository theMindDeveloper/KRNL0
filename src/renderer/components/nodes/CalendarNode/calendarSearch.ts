// Calendar search (owner, 2026-12-10: the header field finds things as well as
// adding them). Pure: the Calendar's field and `sys cal search` share it.
// Finds plans (timed, any time, deadline, or with no day yet), events
// (routines) and events of other calendars, by name; each result knows the day
// to jump to and what to point at there (calendarReveal.ts).

import type { TaskState } from '../TaskNode/types';
import { isAllDayEvent, isOneTimeEvent, isRoutine, lastRoutineDate, nextEventDay, routineOccurrence, type Habit } from '../HabitNode/types';
import { selectSchedule } from '../../../store/scheduleSelector';
import { linksOf } from '../../../../shared/calsync/types';
import type { Board } from '../../../../shared/types';

export interface CalendarHit {
  id: string;
  name: string;
  kind: 'plan' | 'event';
  /** The day to show: a plan's day, or an event's next day from today (or its last). Null = no day yet. */
  date: string | null;
  /** HH:MM, when it has one. */
  time: string | null;
  /** For a repeating event: "every Mon, Wed", "every day", "weekdays". */
  repeat: string | null;
  done: boolean;
  /** The day is the plan's Deadline, not a day it is planned on. */
  deadline?: true;
  // What to point at.
  taskId?: string;
  itemId?: string;
  habitId?: string;
  linkedId?: string;
}

interface NodeLike { id: string; kind: string; isMother?: boolean; state?: unknown }
interface BoardLike { nodes: readonly NodeLike[]; edges?: readonly unknown[]; calendarLinks?: unknown; }
interface ItemLike { id: string; text: string; done: boolean; dueOn?: string; onDay?: string; droppedAt?: string; taskNodeId: string | null }

const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function hm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

function repeatText(h: Habit): string | null {
  if (isOneTimeEvent(h)) return null; // once
  const s = h.schedule;
  if (!s || s.kind === 'daily') return 'every day';
  if (s.kind === 'weekdays') return 'weekdays';
  return `every ${[...s.days].sort().map((d) => SHORT[d - 1]).join(', ')}`;
}

/** The day an event next happens (skips, pauses and moved times counted), else the last day it did. */
function eventWhen(habit: Habit, today: string): { date: string; startMin: number | null } | null {
  if (isAllDayEvent(habit)) return { date: nextEventDay(habit, today) ?? habit.endsOn, startMin: null };
  // An event saved without its creation date has always been there.
  const h = habit.createdAt ? habit : { ...habit, createdAt: '1970-01-01T00:00:00' };
  let d = h.startsOn && h.startsOn > today ? h.startsOn : today;
  for (let i = 0; i < 370; i++) {
    if (h.endsOn && d > h.endsOn) break;
    const occ = routineOccurrence(h, d);
    if (occ && !occ.skipped) return occ;
    d = addDays(d, 1);
  }
  const last = lastRoutineDate(h, today);
  return last ? routineOccurrence(h, last) : null;
}

/** Higher is a better match: whole name, start of the name, start of a word, anywhere. */
function score(name: string, q: string): number {
  const n = name.toLowerCase();
  if (n === q) return 4;
  if (n.startsWith(q)) return 3;
  if (n.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q))) return 2;
  return n.includes(q) ? 1 : 0;
}

type Scored = CalendarHit & { s: number };

/** Todo tasks and Todo lines: timed, any time, deadline or no day yet. */
function planHits(board: BoardLike, q: string): Scored[] {
  const out: Scored[] = [];
  const todo = board.nodes.find((n) => n.kind === 'todo' && n.isMother);
  const items = (todo?.state as { items?: ItemLike[] } | undefined)?.items ?? [];
  const itemOf = new Map(items.filter((i) => i.taskNodeId).map((i) => [i.taskNodeId!, i]));
  const placements = selectSchedule({ ...board, edges: board.edges ?? [] } as unknown as Board).placements;
  const seen = new Set<string>();

  /** The day of a plan without a time: its any-time day, else its deadline. */
  const dayOf = (item: ItemLike | undefined): Pick<CalendarHit, 'date' | 'deadline'> => {
    if (item?.onDay) return { date: item.onDay };
    if (item?.dueOn) return { date: item.dueOn, deadline: true };
    return { date: null };
  };

  for (const n of board.nodes) {
    if (n.kind !== 'todo.task') continue;
    const t = n.state as TaskState | undefined;
    if (!t || typeof t.text !== 'string') continue;
    const item = itemOf.get(n.id);
    if (item) seen.add(item.id);
    const s = score(t.text, q);
    if (!s || item?.droppedAt) continue;
    const done = !!t.done || !!item?.done;
    const base = { id: n.id, name: t.text, kind: 'plan' as const, repeat: null, done, taskId: n.id, ...(item ? { itemId: item.id } : {}), s };
    // The block's real start: a chain follower has no scheduledFor, and a
    // pushed anchor can sit on a later day than it stores.
    const at = placements.get(n.id)?.startISO ?? t.scheduledFor;
    if (at) {
      const d = at.length > 10 ? new Date(at) : new Date(`${at}T00:00:00`);
      out.push({ ...base, date: ymd(d), time: at.length > 10 ? hm(d) : null });
      continue;
    }
    const day = dayOf(item);
    // With no day, only an open To-do line is somewhere to go.
    if (day.date === null && (!item || done)) continue;
    out.push({ ...base, ...day, time: null });
  }
  for (const it of items) {
    if (seen.has(it.id) || it.droppedAt || typeof it.text !== 'string') continue;
    const s = score(it.text, q);
    if (!s) continue;
    const day = dayOf(it);
    if (day.date === null && it.done) continue;
    out.push({ id: it.id, name: it.text, kind: 'plan', repeat: null, done: it.done, itemId: it.id, time: null, ...day, s });
  }
  return out;
}

function routineHits(board: BoardLike, q: string, today: string): Scored[] {
  const out: Scored[] = [];
  for (const n of board.nodes) {
    if (n.kind !== 'habit' || !n.isMother) continue;
    for (const h of (n.state as { habits?: Habit[] } | undefined)?.habits ?? []) {
      if (!isRoutine(h) || h.archived) continue;
      const s = score(h.name, q);
      if (!s) continue;
      const w = eventWhen(h, today);
      const time = w && w.startMin !== null ? `${String(Math.floor(w.startMin / 60)).padStart(2, '0')}:${String(w.startMin % 60).padStart(2, '0')}` : null;
      out.push({ id: `habit-${h.id}`, name: h.name, kind: 'event', date: w?.date ?? null, time, repeat: repeatText(h), done: false, habitId: h.id, s });
    }
  }
  return out;
}

/** Other calendars (Decision 64): one result per name and time of day, its nearest occurrence. */
function linkedHits(board: BoardLike, q: string, today: string): Scored[] {
  const nearest = new Map<string, Scored & { rank: number }>();
  for (const link of linksOf(board)) {
    if (!link.on) continue;
    for (const ev of link.events ?? []) {
      const s = score(ev.title, q);
      if (!s) continue;
      const first = ev.start.slice(0, 10);
      // An all-day event's end is the day after its last day.
      const last = ev.allDay ? (ev.end > ev.start ? addDays(ev.end.slice(0, 10), -1) : first) : ev.end.slice(0, 10);
      const time = ev.allDay ? null : ev.start.slice(11, 16);
      const date = first >= today ? first : last >= today ? today : first;
      const rank = dist(date, today);
      const key = `${link.id}|${ev.title}|${time}`;
      const cur = nearest.get(key);
      if (cur && cur.rank <= rank) continue;
      nearest.set(key, { id: `linked-${link.id}-${ev.id}`, name: ev.title, kind: 'event', date, time: date === first ? time : null, repeat: null, done: false, linkedId: ev.id, s, rank });
    }
  }
  return [...nearest.values()].map(({ rank: _rank, ...h }) => h);
}

/** Coming days first (soonest), then the past (most recent), then no day. */
function dist(date: string | null, today: string): number {
  if (date === null) return 3e6;
  return (date >= today ? 0 : 1e6) + Math.abs(new Date(`${date}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 864e5;
}

export function searchCalendar(board: BoardLike | null | undefined, query: string, today: string, limit = 8): CalendarHit[] {
  const q = query.trim().toLowerCase();
  if (!board || q.length === 0) return [];
  const hits = [...planHits(board, q), ...routineHits(board, q, today), ...linkedHits(board, q, today)];
  hits.sort((a, b) => b.s - a.s || dist(a.date, today) - dist(b.date, today) || (a.time ?? '').localeCompare(b.time ?? ''));
  return hits.slice(0, limit).map(({ s: _s, ...h }) => h);
}

/** "Thu 10 Dec · 15:45" / "every Mon · 17:30 · next Mon 14 Dec" — one line for a hit. */
export function hitWhen(h: CalendarHit, today: string): string {
  if (h.date === null) return h.kind === 'plan' ? 'No day yet · in To-do' : 'No time yet · in Habits';
  const d = new Date(`${h.date}T00:00:00`);
  const day = h.date === today ? 'Today' : h.date === addDays(today, 1) ? 'Tomorrow'
    : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  if (h.repeat) {
    const near = h.date === today || h.date === addDays(today, 1) ? day.toLowerCase() : `${h.date > today ? 'next' : 'last'} ${day}`;
    return `${h.repeat}${h.time ? ` · ${h.time}` : ''} · ${near}`;
  }
  if (h.deadline) return `Deadline · ${day}`;
  return `${day}${h.time ? ` · ${h.time}` : ''}`;
}
