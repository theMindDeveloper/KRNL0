// The first thing on a morning, from everything the Calendar shows: plans,
// events, and other calendars (a lecture).

import type { Board } from '../../../../shared/types/board';
import { linksOf, partOnDay } from '../../../../shared/calsync/types';
import { selectScheduledTasksForRange } from '../../../store/scheduleSelector';
import { isRoutine, routineSpansOn, type HabitState } from '../HabitNode/types';

/** Everything with a time that begins on a day. */
export function plansOn(board: Board | null, day: string): Array<{ min: number; name: string }> {
  if (!board) return [];
  const all: Array<{ min: number; name: string }> = [];
  const names = new Map(board.nodes.map((n) => [n.id, (n.state as { text?: string } | null)?.text ?? '']));
  for (const p of selectScheduledTasksForRange(board, `${day}T00:00`, `${day}T23:59`)) {
    if (p.startISO.slice(0, 10) === day) all.push({ min: Number(p.startISO.slice(11, 13)) * 60 + Number(p.startISO.slice(14, 16)), name: names.get(p.taskId) ?? '' });
  }
  for (const n of board.nodes) if (n.kind === 'habit' && n.isMother) {
    for (const h of (n.state as HabitState).habits ?? []) {
      if (!isRoutine(h) || h.archived) continue;
      for (const s of routineSpansOn(h, day)) if (!s.spill && !s.skipped) all.push({ min: s.startMin, name: h.name });
    }
  }
  for (const l of linksOf(board)) if (l.on) for (const ev of l.events ?? []) {
    if (ev.allDay || ev.start.slice(0, 10) !== day) continue;
    const part = partOnDay(ev, day);
    if (part) all.push({ min: part.startMin, name: ev.title });
  }
  return all.sort((a, b) => a.min - b.min);
}

export function firstPlanOn(board: Board | null, day: string): { min: number; name: string } | null {
  // Something before 04:00 belongs to the evening before.
  return plansOn(board, day).find((x) => x.min >= 240) ?? null;
}
