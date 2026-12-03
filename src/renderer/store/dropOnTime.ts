// #315 — what letting go of a plan or an event at a time does, for surfaces
// other than the Calendar's own grid (the Clock face). The same commands as the
// Calendar (calendar.schedule on the Calendar mother, habit.setSchedule and
// routine.setOn on the Habit mother), so a drop on the Clock and a drop on the
// Calendar end in the same board.
//
// Returns the drag engine's "has the board got it?" check (the ghost holds
// until it says yes), or null when there is nothing to wait for.

import { useBoardStore } from './boardStore';
import type { DragItem } from '../components/nodes/CalendarNode/calendarDrag';
import { isOneTimeEvent, type Habit } from '../components/nodes/HabitNode/types';

const hm = (m: number): string => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function habitById(id: string): Habit | undefined {
  for (const n of useBoardStore.getState().board?.nodes ?? []) {
    if (n.kind !== 'habit' || !n.isMother) continue;
    const h = ((n.state as { habits?: Habit[] } | null)?.habits ?? []).find((x) => x.id === id);
    if (h) return h;
  }
  return undefined;
}

async function dispatch(kind: 'calendar' | 'habit', command: string, args: Record<string, unknown>): Promise<void> {
  const mother = useBoardStore.getState().board?.nodes.find((n) => n.kind === kind && n.isMother);
  if (!mother) return;
  // Lazy: commandDispatch stays out of the Clock's render graph (scheduleActions.ts does the same).
  const { makeCommandHandler } = await import('../components/Canvas/commandDispatch');
  makeCommandHandler(mother.id)(command, args);
}

/** Lands a carried plan or event at `day`, `startMin`–`endMin` (local minutes). */
export function dropOnTime(item: DragItem, day: string, startMin: number, endMin: number): (() => boolean) | null {
  const iso = `${day}T${hm(startMin)}`;
  if (item.kind === 'task') {
    if (item.itemOnly) {
      void dispatch('calendar', 'calendar.schedule', { itemId: item.id, scheduledFor: iso, scheduledDurationMin: item.plannedMin ?? item.lenMin });
      return null;
    }
    const node = useBoardStore.getState().board?.nodes.find((n) => n.id === item.id);
    const ts = node?.state as { plannedMin?: number; durationMin?: number } | undefined;
    const planned = item.plannedMin ?? ts?.plannedMin ?? ts?.durationMin ?? item.lenMin;
    void dispatch('calendar', 'calendar.schedule', { taskId: item.id, scheduledFor: iso, scheduledDurationMin: planned });
    return () => {
      const n = useBoardStore.getState().board?.nodes.find((x) => x.id === item.id);
      return ((n?.state as { scheduledFor?: string | null } | undefined)?.scheduledFor ?? '').slice(0, 16) === iso;
    };
  }
  const h = habitById(item.id);
  const sched = h?.schedule;
  // A habit from the Habit window asks how it repeats: that card lives on the Calendar.
  if (!h || !sched || (item.kind === 'habit' && item.choose)) return null;
  const timeOfDay = hm(startMin);
  if (item.kind === 'habit') {
    void dispatch('habit', 'habit.setSchedule', { habitId: h.id, schedule: { ...sched, timeOfDay } });
    return () => habitById(item.id)?.schedule?.timeOfDay === timeOfDay;
  }
  // An event: a new time (and length) for every day it is on; a one-time event also moves to this day.
  const durationMin = Math.max(15, endMin - startMin);
  const once = isOneTimeEvent(h);
  void dispatch('habit', 'habit.setSchedule', { habitId: h.id, schedule: { ...sched, timeOfDay, durationMin } });
  if (once && h.startsOn !== day) void dispatch('habit', 'routine.setOn', { id: h.id, date: day });
  return () => {
    const now = habitById(item.id);
    return !!now && now.schedule?.timeOfDay === timeOfDay && now.schedule?.durationMin === durationMin && (!once || now.startsOn === day);
  };
}
