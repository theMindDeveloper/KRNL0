// ADR 0001 — CalendarNode state contract.
// Mirrors the hybrid-scheduling design: Calendar owns only its view/navigation
// state; it reads task, habit, and pomo data through direct store selectors.

import { z } from 'zod';
import { toYMD } from '../HabitNode/types';
import type { CalendarDirection } from './calendarAxis';

export type CalendarView = 'day' | 'week' | 'month' | 'year';

export interface CalendarState {
  selectedDate: string | null; // YYYY-MM-DD (local) — null = no day selected
  anchorDate: string;          // YYYY-MM-DD — controls what week/month/year is in view
  // Ruler zoom for WeekView — a row-height multiplier. 1 = default 28px/hour;
  // higher values stretch the grid so pomo/task blocks are easier to read and
  // the gutter shows :30 / :15 sub-marks. Clamped to [CAL_ZOOM_MIN, CAL_ZOOM_MAX].
  zoom?: number;
  /** Day and week: days side by side with the hours down ('columns', also when
   *  missing), or days under each other with the hours to the right ('rows'). */
  direction?: CalendarDirection;
  /** Layers over the plan (calendar-clock-visuals F-layers): the recorded rail
   *  and the habit pills. Missing = both on. */
  layers?: CalendarLayers;
}

export interface CalendarLayers {
  recorded: boolean;
  habits: boolean;
  /** Decision 39 — routine bands behind the plans. */
  routines: boolean;
  /** Decision 64 — events from other calendars (Google, iCloud, links). */
  linked: boolean;
  /** The quiet "Nothing from Google Calendar this week · next: …" note
   *  (calendar-sync F-empty). Its × turns it off; the Calendar menu turns it back on. */
  linkedNote: boolean;
  /** health-biometrics F88 — nights and naps from the watch. */
  sleep: boolean;
  /** F89 — its stages as a coloured graph: on the day you look at, and in a week on the
   *  night you point at (most days you do not need them). Off: never. */
  sleepStages: boolean;
  /** F89 — the stages on every night of a week too, all the time. Off unless asked for. */
  sleepStagesWeek: boolean;
}

export const DEFAULT_CAL_LAYERS: CalendarLayers = { recorded: true, habits: true, routines: true, linked: true, linkedNote: true, sleep: true, sleepStages: false, sleepStagesWeek: false };

export function calendarLayersOf(state: { layers?: Partial<CalendarLayers> | undefined } | null | undefined): CalendarLayers {
  const l = state?.layers;
  return { recorded: l?.recorded !== false, habits: l?.habits !== false, routines: l?.routines !== false, linked: l?.linked !== false, linkedNote: l?.linkedNote !== false, sleep: l?.sleep !== false, sleepStages: l?.sleepStages === true, sleepStagesWeek: l?.sleepStagesWeek === true };
}

export const CAL_ZOOM_MIN = 1;
export const CAL_ZOOM_MAX = 6;
export const CAL_ZOOM_STEP = 0.5;

/**
 * #11/#8 — the time grid + snap increment is driven by zoom, so the same value
 * controls gridline density, the gutter label cadence, drop/resize snapping, and
 * the snap-preview band. Zooming in literally gives you a finer grid to place on
 * (hourly → 30 → 15 → 5), which kills the "only 15-min grid" complaint.
 */
export function granularityFor(zoom: number): 60 | 30 | 15 | 5 {
  if (zoom >= 4) return 5;
  if (zoom >= 2.5) return 15;
  if (zoom >= 1.5) return 30;
  return 60;
}

export interface CalendarConfig {
  view: CalendarView;          // default 'week'
  weekStartsOn: 'monday';      // locked, mirrors HabitConfig
  showHabits: boolean;         // default true
  showPomoHeatmap: boolean;    // default true (mostly relevant in year view)
  hourRange: { start: number; end: number }; // default { start: 0, end: 23 }
}

// Zod schema — state only. Config is plain JSON, healed by the migration layer.
export const CalendarStateSchema = z.object({
  selectedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  anchorDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  zoom: z.number().min(CAL_ZOOM_MIN).max(CAL_ZOOM_MAX).optional(),
  direction: z.enum(['columns', 'rows']).optional(),
  layers: z.object({ recorded: z.boolean(), habits: z.boolean() }).optional(),
});

export const defaultCalendarState = (): CalendarState => ({
  selectedDate: null,
  anchorDate: toYMD(new Date()),
  zoom: 1,
});

export const defaultCalendarConfig = (): CalendarConfig => ({
  view: 'week',
  weekStartsOn: 'monday',
  showHabits: true,
  showPomoHeatmap: true,
  hourRange: { start: 0, end: 23 },
});
