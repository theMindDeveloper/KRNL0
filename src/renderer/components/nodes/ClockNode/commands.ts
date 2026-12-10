import type { ClockPlanView, ClockState } from './types';
import { CLOCK_PLAN_VIEWS, todayLocalYMD } from './types';
import { isValidYMD } from '../../../../shared/ymd';

export const clockLinkTodo = (
  s: ClockState,
  args: { todoNodeId: string | null },
): ClockState => ({ ...s, linkedTodoId: args.todoNodeId });

// Decision 24.2 — replaces clockSetWindowStart (Decision 23.1).
// Pure FSM: any non-1 input collapses to 0 (defensive).
export const clockSetViewWindow = (
  s: ClockState,
  args: { window: 0 | 1 },
): ClockState => ({
  ...s,
  viewWindow: args.window === 1 ? 1 : 0,
});

// ── ADR 0004 §3.2 — day-selector commands ──────────────────────────────────


/** Set the clock's selected day. Validates YYYY-MM-DD; otherwise no-op. */
export const clockSetSelectedDate = (
  s: ClockState,
  args: { date: string },
): ClockState => {
  if (!isValidYMD(args.date)) return s;
  return { ...s, selectedDate: args.date };
};

/** Advance the selected day by ±1. Uses local Date arithmetic. */
export const clockAdvanceDay = (
  s: ClockState,
  args: { delta: -1 | 1 },
): ClockState => {
  const delta = args.delta === -1 ? -1 : args.delta === 1 ? 1 : 0;
  if (delta === 0) return s;
  // Parse the current YYYY-MM-DD as local-midnight (avoid UTC TZ shift).
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.selectedDate);
  if (!match) return { ...s, selectedDate: todayLocalYMD() };
  const y = Number.parseInt(match[1]!, 10);
  const mo = Number.parseInt(match[2]!, 10) - 1;
  const da = Number.parseInt(match[3]!, 10);
  const d = new Date(y, mo, da);
  d.setDate(d.getDate() + delta);
  const yy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return { ...s, selectedDate: `${yy}-${mm}-${dd}` };
};

/** Dial-only view: the dial alone, as big as the window allows. */
export const clockSetDialOnly = (s: ClockState, args: { on?: boolean }): ClockState => ({
  ...s,
  dialOnly: args?.on === undefined ? !s.dialOnly : !!args.on,
});

/** How the day's plans show beside the dial. Unknown values fall back to the list. */
export const clockSetPlanView = (s: ClockState, args: { view?: string }): ClockState => {
  const v = (CLOCK_PLAN_VIEWS as readonly string[]).includes(args?.view ?? '') ? (args.view as ClockPlanView) : 'list';
  return { ...s, planView: v };
};

/** #207 — Week view: the last 7 days as small static dials (toggles without
 *  `on`). Opening it leaves dial-only so the week fits the panel. */
export const clockSetWeekView = (s: ClockState, args: { on?: boolean }): ClockState => {
  const on = args?.on === undefined ? !s.weekView : !!args.on;
  return on ? { ...s, weekView: true, dialOnly: false } : { ...s, weekView: false };
};

/** Reset the clock's selected day to today (local). */
export const clockGoToday = (s: ClockState): ClockState => ({
  ...s,
  selectedDate: todayLocalYMD(),
});

/**
 * #9 — snap to NOW: today's date AND the 12-hour window (AM/PM) that contains the
 * current hour, so the live half of the day is on screen in one click.
 */
export const clockGoNow = (s: ClockState): ClockState => ({
  ...s,
  selectedDate: todayLocalYMD(),
  viewWindow: new Date().getHours() >= 12 ? 1 : 0,
});
