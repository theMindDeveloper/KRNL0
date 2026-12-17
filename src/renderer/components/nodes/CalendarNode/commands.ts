// ADR 0001 — CalendarNode pure command handlers.
// Each handler is pure: (state | config, args) => state | config.
// calendar.schedule is a cross-node router handled in commandDispatch.ts.

import type { CalendarConfig, CalendarState, CalendarView } from './types';
import { CAL_ZOOM_MIN, CAL_ZOOM_MAX, calendarLayersOf } from './types';

// calendar.setView — mutates config.view.
export const calendarSetView = (
  config: CalendarConfig,
  args: { view: CalendarView },
): CalendarConfig => ({ ...config, view: args.view });

// calendar.selectDate — mutates state.selectedDate.
// Passing the currently-selected date clears it (toggle behaviour).
export const calendarSelectDate = (
  state: CalendarState,
  args: { date: string | null },
): CalendarState => {
  const date = args.date ?? null;
  // Toggle: clicking the same date again clears the selection.
  const next = state.selectedDate === date ? null : date;
  return { ...state, selectedDate: next };
};

// calendar.setZoom — set the WeekView ruler zoom (row-height multiplier).
// Clamped to [CAL_ZOOM_MIN, CAL_ZOOM_MAX]; non-finite input is ignored.
export const calendarSetZoom = (
  state: CalendarState,
  args: { zoom: number },
): CalendarState => {
  if (typeof args.zoom !== 'number' || !Number.isFinite(args.zoom)) return state;
  const zoom = Math.min(CAL_ZOOM_MAX, Math.max(CAL_ZOOM_MIN, args.zoom));
  return { ...state, zoom };
};

// calendar.setDirection — how the day and week views lie (calendarAxis.ts).
// Anything but the two words keeps it as it is.
export const calendarSetDirection = (
  state: CalendarState,
  args: { direction?: unknown },
): CalendarState => (args.direction === 'columns' || args.direction === 'rows' ? { ...state, direction: args.direction } : state);

// calendar.setLayers — show or hide the recorded rail / habit pills.
// Only booleans are taken; anything else keeps the current value.
export const calendarSetLayers = (
  state: CalendarState,
  args: { recorded?: unknown; habits?: unknown; routines?: unknown; linked?: unknown; linkedNote?: unknown; sleep?: unknown; sleepStages?: unknown; sleepStagesWeek?: unknown },
): CalendarState => {
  const cur = calendarLayersOf(state);
  const next = {
    recorded: typeof args.recorded === 'boolean' ? args.recorded : cur.recorded,
    habits: typeof args.habits === 'boolean' ? args.habits : cur.habits,
    routines: typeof args.routines === 'boolean' ? args.routines : cur.routines,
    linked: typeof args.linked === 'boolean' ? args.linked : cur.linked,
    linkedNote: typeof args.linkedNote === 'boolean' ? args.linkedNote : cur.linkedNote,
    sleep: typeof args.sleep === 'boolean' ? args.sleep : cur.sleep,
    // (Stages on every night are stages shown.)
    sleepStages: typeof args.sleepStages === 'boolean' ? args.sleepStages : args.sleepStagesWeek === true || cur.sleepStages,
    sleepStagesWeek: typeof args.sleepStagesWeek === 'boolean' ? args.sleepStagesWeek : cur.sleepStagesWeek,
  };
  return { ...state, layers: next };
};

// calendar.setAnchor — mutates state.anchorDate.
// Used by year-drill-down and week/month navigation arrows.
export const calendarSetAnchor = (
  state: CalendarState,
  args: { date: string },
): CalendarState => ({ ...state, anchorDate: args.date });
