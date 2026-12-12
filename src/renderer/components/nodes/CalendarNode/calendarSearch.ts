// Calendar search (owner, 2026-12-10: the header field finds things as well as
// adding them). Pure: the Calendar's field and `sys cal search` share it.
// Finds plans on the calendar (Todo tasks with a day) and events (routines),
// by name; each result knows the day to jump to.

import type { TaskState } from '../TaskNode/types';
import type { Habit } from '../HabitNode/types';

export interface CalendarHit {
  id: string;
  name: string;
  kind: 'plan' | 'event';
  /** The day to show: a plan's day, or an event's next day from today (or its last). */
  date: string;
  /** HH:MM, when it has one. */
  time: string | null;
  /** For a repeating event: "every Mon, Wed", "every day", "weekdays". */
  repeat: string | null;
  done: boolean;
}

interface NodeLike { id: string; kind: string; isMother?: boolean; state?: unknown }
interface BoardLike { nodes: readonly NodeLike[] }

const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function isoDow(day: string): number {
  return ((new Date(`${day}T00:00:00`).getDay() + 6) % 7) + 1;
}
function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

function daysOf(h: Habit): number[] {
  const s = h.schedule;
  if (!s || s.kind === 'daily') return [1, 2, 3, 4, 5, 6, 7];
  if (s.kind === 'weekdays') return [1, 2, 3, 4, 5];
  return [...s.days];
}

function repeatText(h: Habit): string | null {
  if (h.startsOn && h.endsOn && h.startsOn === h.endsOn) return null; // once
  const s = h.schedule;
  if (!s || s.kind === 'daily') return 'every day';
  if (s.kind === 'weekdays') return 'weekdays';
  return `every ${[...s.days].sort().map((d) => SHORT[d - 1]).join(', ')}`;
}

/** The day an event next happens, from `today` (within a year), else its last or first day. */
function nextDay(h: Habit, today: string): string {
  if (h.startsOn && h.endsOn && h.startsOn === h.endsOn) return h.startsOn;
  const days = daysOf(h);
  let d = h.startsOn && h.startsOn > today ? h.startsOn : today;
  for (let i = 0; i < 370; i++) {
    if (h.endsOn && d > h.endsOn) break;
    if (days.includes(isoDow(d))) return d;
    d = addDays(d, 1);
  }
  return h.endsOn ?? h.startsOn ?? today;
}

/** Higher is a better match: whole name, start of the name, start of a word, anywhere. */
function score(name: string, q: string): number {
  const n = name.toLowerCase();
  if (n === q) return 4;
  if (n.startsWith(q)) return 3;
  if (n.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q))) return 2;
  return n.includes(q) ? 1 : 0;
}

export function searchCalendar(board: BoardLike | null | undefined, query: string, today: string, limit = 8): CalendarHit[] {
  const q = query.trim().toLowerCase();
  if (!board || q.length === 0) return [];
  const hits: Array<CalendarHit & { s: number }> = [];
  for (const n of board.nodes) {
    if (n.kind === 'todo.task') {
      const t = n.state as TaskState | undefined;
      if (!t || typeof t.text !== 'string' || !t.scheduledFor) continue;
      const s = score(t.text, q);
      if (!s) continue;
      const at = t.scheduledFor;
      hits.push({ id: n.id, name: t.text, kind: 'plan', date: at.slice(0, 10), time: at.length >= 16 ? at.slice(11, 16) : null, repeat: null, done: !!(t as { done?: boolean }).done, s });
    } else if (n.kind === 'habit' && n.isMother) {
      const habits = ((n.state as { habits?: Habit[] } | undefined)?.habits ?? []);
      for (const h of habits) {
        if (h.kind !== 'routine' || h.archived) continue;
        const s = score(h.name, q);
        if (!s) continue;
        hits.push({ id: `habit-${h.id}`, name: h.name, kind: 'event', date: nextDay(h, today), time: h.schedule?.timeOfDay ?? null, repeat: repeatText(h), done: false, s });
      }
    }
  }
  // Best match first; then what is coming soonest, then the most recent past.
  const dist = (d: string) => (d >= today ? 0 : 1) * 1e6 + Math.abs(new Date(`${d}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 864e5;
  hits.sort((a, b) => b.s - a.s || dist(a.date) - dist(b.date) || (a.time ?? '').localeCompare(b.time ?? ''));
  return hits.slice(0, limit).map(({ s: _s, ...h }) => h);
}

/** "Thu 10 Dec · 15:45" / "every Mon · 17:30 · next Mon 14 Dec" — one line for a hit. */
export function hitWhen(h: CalendarHit, today: string): string {
  const d = new Date(`${h.date}T00:00:00`);
  const day = h.date === today ? 'Today' : h.date === addDays(today, 1) ? 'Tomorrow'
    : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  if (h.repeat) return `${h.repeat}${h.time ? ` · ${h.time}` : ''} · ${h.date === today || h.date === addDays(today, 1) ? day.toLowerCase() : `next ${day}`}`;
  return `${day}${h.time ? ` · ${h.time}` : ''}`;
}
