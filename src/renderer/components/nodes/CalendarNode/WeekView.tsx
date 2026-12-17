// ADR 0001 Decision 24 — WeekView (Slice 3).
// ADR 0002 — Habit drag-to-schedule integration + habit block visualisation.
// Renders a 7-column × N-row hour grid. Supports drag-to-schedule from TodoNode
// rows and TaskNode blocks. Supports drag-to-schedule from HabitNode rows via
// HabitSwapModal. NowLine is rendered as an overlay.

import { pickerOpen } from '../../ui/Popover';
import { passRightClick, useOneOverlay } from '../../ui/oneOverlay';
import { KindIcon, KIND_LABEL } from '../../ui/kindIcons';
import { beginCalendarDrag, nowReachMin, edgeZonePx, isTouchPress, checkCalendarDragLanded, isCalendarDragging, nowMark, registerCalendarSurface, SNAP_EDGE_PX, SNAP_NOW_MIN, type CalendarSurface, type DragItem, type DragKind, type DragMode, type DragOrigin, type Target, dragStepFor } from './calendarDrag';
import { sharedLanes, type KindSpan } from './routineLanes';
import { CalendarGhostLayer, calendarGhost, ghostTimes, setCalendarGhost } from './DropGhost';
import { doneLabel, markDoneAsPlanned, plannedEndMs, todoRowOf, wontDoTask } from '../../../store/planActions';
import { CALENDAR_LAYOUT_EVENT, CALENDAR_REVEAL_EVENT, showTask, unscheduleTask } from '../../../store/scheduleActions';
import { highlightElement } from '../../../store/highlight';
import { startTransition, useContext, useMemo, useRef, useCallback, useState, useEffect, type ReactNode } from 'react';
import { CalendarMinHourContext } from './minHour';
import type { DragEvent, MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { DateNav } from '../../ui/DateNav';
import { useReactFlow } from '@xyflow/react';
import { useBoardStore } from '../../../store/boardStore';
import { effectiveDraft, type PlanDraft, type PlanOverrides } from '../TodoNode/PlanAddCard';
import { taskSetPlannedMin, taskSetSchedule } from '../TaskNode/commands';
import { pomoDeleteSegment, pomoRetagSegment } from '../PomoNode/commands';
import type { PomoState } from '../PomoNode/types';
import { decodeTargets, encodeTargets, spanTaskName as spanTaskNameOf, spanTaskTargets } from '../PomoNode/taskTargets';
import { saveBoard } from '../../../store/eventLog';
import { useShallow } from 'zustand/react/shallow';
import { selectScheduledTasksForRange, selectSchedule } from '../../../store/scheduleSelector';
import { packLanes } from '../../../store/laneLayout';
import { layoutDayBlocks, BLOCK_TEXT_INSET, LANE_CAP, MIN_LANE_PX, READABLE_LANE_PX } from './dayBlockLayout';
import { clashLabels } from './clashLabels';
import { lineUp } from './lineUp';
import { AppSelect } from '../../ui/AppSelect';
import { SpanTimeEditor, CountsToward, openLogTime, logTimeDefaults } from '../../ui/SpanEditor';
import { popupColumn } from '../../ui/spacing';
import { useAppMarkers } from '../../../store/appSessions';
import { addableAround, awakeParts, sleepAt, sleepPiecesOn, type SleepSpan } from '../../../../shared/health/sleepSpans';
import { SleepCardHost, sleepMenuItems, type SleepCardHandle } from '../../ui/SleepCard';
import { useSleep } from '../../../hooks/useSleep';
import { StageBand, StageKey, stageWords } from '../../ui/SleepGraph';
import { trackedSecondsByTask, selectPomoNode, pomoOnlyBoard } from '../../../store/trackedTime';
import { selectPomoReality, untilNow, pomoIsLive } from '../../../store/pomoReality';
import type { PomoBreakdown } from '../../../store/pomoSchedule';
import type { TaskKind, TaskState } from '../TaskNode/types';
import type { CalendarConfig, CalendarLayers, CalendarState } from './types';
import { CAL_ZOOM_MIN, CAL_ZOOM_MAX, CAL_ZOOM_STEP, calendarLayersOf, granularityFor } from './types';
import { getMondayOf, toYMD, hasTimeOfDay, isRoutine, isOneTimeEvent, isAllDayEvent, allDayEventOn, dayRangeWords, routineOccurrence, routineSpansOn, countOn, type RoutineOccurrence, type RoutineSpan } from '../HabitNode/types';
import { routineLanes } from './routineLanes';
import { dayOnlyPlans } from './dayOnly';
import { DueFlag } from './DueFlag';
import { TimeField } from '../../ui/TimeField';
import { addPastSegment, addPlanAt, applyPlanWhen, deletePlanOfTask, deleteRoutine, habitMotherCommand, planWhenOf, putPlanOnDay, toggleTaskDone } from '../../../store/scheduleActions';
import { WhenPopover } from '../../ui/WhenPopover';
import type { Habit, HabitSchedule, IsoDow } from '../HabitNode/types';
import { NowLine, NowTick } from './NowLine';
import { HabitSwapModal } from '../../ui/HabitSwapModal';
import type { HabitDragPayload } from '../../../dnd/habitDrag';
import { habitStreak } from '../HabitNode/commands';
import { neighbourShades, toneVarForTask } from '../../../utils/taskColor';
import { useTaskColors } from '../../../store/taskColors';
import { boardTagLibrary, spanTone } from '../../../store/spanTags';
import { useEasyMode } from '../../../store/uiMode';
import { ContextMenu, type ContextMenuItem } from '../../ContextMenu';
import { segmentMenuItems, taskMenuItems, colourMenuItem } from '../../ContextMenu/scheduleMenus';
import { PagedView } from '../../ui/PagedView';
import { TaskPopup } from './TaskPopup';
import { useDismissOutside } from '../../ui/useDismissOutside';
import { TaskInfoPopup } from '../../ui/TaskInfoPopup';
import { showPlanGuide } from '../../PlanGuide';
import { hourWindow, stepHourWindow } from './hourWindow';
import { allDayOn, linksOf, partOnDay, type CalendarLink, type LinkedEvent } from '../../../../shared/calsync/types';
import { LinkedEmptyHint, LinkedInfoCard, linkedLook } from './OtherCalendars';
import { DragAddCard, addCardSpot, hmOfMin } from './DragAddCard';
import { holdToDraw } from './holdToDraw';
import { useLayoutEffect, type PointerEvent as ReactPointerEvent } from 'react';
import { EVENT_TEXT, eventLines, eventTitleAndPlace, eventTitleAndPlaceOf } from './eventText';
import { parseQuickAdd } from '../../../../shared/quickAdd';
import { Z } from '../../ui/layers';
import { MenuIcon } from '../../ui/menuIcons';
import { HabitIcon, iconOfHabit } from '../HabitNode/HabitIcon';
import { RemindPicker } from '../../ui/RemindPicker';
import { EventCard, type EventDraft } from './EventCard';
import { screenScale } from './screenScale';
import { HABIT_PX, HABIT_STRIP, NAME_GAP, ROW_ANY_W, NAME_LINE, ROW_MIN_HOUR, ROW_NAMES_W, ROW_PAD, ROW_SCALE_H, besideNamePx, insideLines, placeHabits, rowReach, smallTimeFits, stacksOf, type Reach, type Stack } from './rowsLayout';
import { RowsGrid } from './RowsGrid';
import { sleepFitColumns, sleepFitRows } from './sleepFit';
import { axisOf, blockEdgeAt, boxRect, dayPointAt, inBox, slotInDays, type Box, type DayPoint, type ScreenPoint, type ScreenRect } from './calendarAxis';
import { useLocalDay } from '../../../hooks/useLocalDay';
import { AddFab, usePhoneAdd, useShellAddMark } from '../../ui/PhoneAdd';
import { useCalPhoneTop } from './phoneTop';
import { floatingSurface, menuSurface, popRadiusSm } from '../../ui/surface';
import { useFollowAnchor } from '../../ui/followAnchor';
import { useKeepInView } from '../../ui/keepInView';

// ── Helpers ────────────────────────────────────────────────────────────────────

// Parse a YYYY-MM-DD string to a Date at local midnight.
function parseYMD(ymd: string): Date {
  return new Date(ymd + 'T00:00:00');
}

// Add n days to a YYYY-MM-DD string, returning the new YYYY-MM-DD.
function addDays(ymd: string, n: number): string {
  const d = parseYMD(ymd);
  d.setDate(d.getDate() + n);
  return toYMD(d);
}

// Format a YYYY-MM-DD as "Month D", e.g. "May 12".
function formatWeekLabel(mondayYMD: string): string {
  const d = parseYMD(mondayYMD);
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

// Return the YYYY-MM-DD of the Monday of the week containing the anchor.
function getMondayYMD(anchorYMD: string): string {
  const d = parseYMD(anchorYMD);
  return toYMD(getMondayOf(d));
}

// Return today's YYYY-MM-DD.
function todayYMD(): string {
  return toYMD(new Date());
}

// Format an epoch-ms as local "HH:MM".
function fmtHM(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Short day labels Mon-Sun.
const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

// Convert JS getDay() (0=Sun..6=Sat) to ISO-8601 day-of-week (1=Mon..7=Sun).
function jsGetDayToIsoDow(jsDay: number): IsoDow {
  return (jsDay === 0 ? 7 : jsDay) as IsoDow;
}

// Convert a YYYY-MM-DD to its ISO day-of-week (1=Mon..7=Sun).
function ymdToIsoDow(ymd: string): IsoDow {
  const d = parseYMD(ymd);
  return jsGetDayToIsoDow(d.getDay());
}

// Check if a habit is scheduled on a given ISO day-of-week.
function habitScheduledOnDow(schedule: HabitSchedule, isoDow: IsoDow): boolean {
  switch (schedule.kind) {
    case 'daily': return true;
    case 'weekly': return schedule.days.includes(isoDow);
    case 'weekdays': return isoDow >= 1 && isoDow <= 5;
  }
}

// ── Types ──────────────────────────────────────────────────────────────────────

interface ScheduledTask {
  id: string;
  text: string;
  startISO: string;             // ADR 0003: cascade-derived placement start
  done: boolean;                // PR #122: for past/done graying
  scheduledDurationMin: number; // calendar block duration (fallback: plannedMin or durationMin)
  plannedMin: number;           // for drag payload
  isAnchor: boolean;            // ADR 0003: true iff the user explicitly anchored this task
  anchorTaskId: string;         // the chain's anchor (itself when it has its own time)
  kind: TaskKind;               // Decision 28: 'focus' | 'event'
  breakdown: PomoBreakdown | null; // Decision 28: null iff kind === 'event'
  timeOpen: boolean;            // no duration set — drawn open-ended (fades out)
}

// One day's slice of a (potentially multi-day) task. `sliceStartMin` and
// `sliceEndMin` are measured from local midnight of THIS day.
interface TaskSlice {
  task: ScheduledTask;
  sliceStartMin: number; // 0–1440
  sliceEndMin: number;   // 0–1440
  isContinuation: boolean; // true on every day after the first
  hasContinuation: boolean; // true if the task continues past this day
}

// Side-by-side columns for overlapping slices — the shared lane packer
// (store/laneLayout.ts) so Calendar and Clock agree on parallel tasks. Every
// slice in an overlap cluster gets the same column count, and a slice widens
// into columns that stay free for its whole interval.
function computeColumnLayout(
  slices: TaskSlice[],
  reachOf: (slice: TaskSlice) => Reach,
): Map<string, { colIndex: number; colCount: number; span: number }> {
  // Pack by the DRAWN extent: a short block is stretched to a minimum height,
  // so two tasks that don't overlap in time can still overlap on screen.
  const lanes = packLanes(
    slices.map((sl) => { const r = reachOf(sl); return { id: sl.task.id, start: r.from, end: r.to }; }),
  );
  const result = new Map<string, { colIndex: number; colCount: number; span: number }>();
  for (const [id, p] of lanes) result.set(id, { colIndex: p.lane, colCount: p.laneCount, span: p.span });
  return result;
}

/** "YYYY-MM-DDTHH:MM" read as wall-clock time (no DST shifts). */
function wallClockMs(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return new Date(iso).getTime();
  return Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
}

function fmtDur(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  return r === 0 ? `${h}h` : `${h}h${String(r).padStart(2, '0')}`;
}

function fmtMinOfDay(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

interface ScheduledHabit {
  id: string;
  name: string;
  color: string;        // CSS color token name (e.g. 'acid', 'cyan')
  icon: string | undefined;
  /** Timed habits only — untimed ("Any time") habits and routines are not pills (Decision 39). */
  schedule: HabitSchedule & { timeOfDay: string };
  /** Days done ("YYYY-MM-DD") — the pill shows done / not done. */
  log: readonly string[];
  /** The habit mother, to tick the habit from the calendar. */
  motherId: string;
  /** "8 glasses a day": the pill shows the day's count (each click adds one). */
  amount?: { target: number; unit: string };
  counts?: Record<string, number>;
}

// ── Layers (calendar-visual-grammar) ─────────────────────────────────────────
// One rule per kind of thing, so nothing covers anything else:
//   plan      → the only real blocks (outlined, titled), side by side when they overlap
//   recorded  → a thin rail at the left edge of each day; a break is a gap in it
//   habits    → small pills at their time on the right edge, ticked from here
// Recorded and Habits can be switched off in the header (kept per install).
type CalLayers = CalendarLayers;

interface WeekViewProps {
  state: CalendarState;
  config: CalendarConfig;
  onCommand: (cmd: string, args: Record<string, unknown>) => void;
  /** #10 — when true, render a single day (anchorDate) instead of Mon–Sun. */
  singleDay?: boolean;
  /** window-frame.md — where the Calendar's menu button goes: a slot in the
   *  window's header (the header is drawn by the Calendar window itself). */
  /** The Calendar's header menu button opens this view's menu through it. */
  menuRef?: { current: ((x: number, y: number, anchor?: { left: number; right: number; top: number; bottom: number }) => void) | null };
  /** Decision 64 — the menu's "Other calendars…" opens the Calendar's card there. */
  onOtherCalendars?: (x: number, y: number) => void;
  /** The Calendar's header field (owner, 2026-12-10: search or add at the top).
   *  Its words drive the add card here; `api.submit` adds what the card shows. */
  addField?: CalendarAddField;
  /** The Calendar header's slot: the day view's arrows and day go there. */
  navSlot?: HTMLElement | null;
  /** A narrow header: the day view's short label ("Thu 10", no recorded total). */
  navCompact?: boolean;
  /** A tight header has no Today: pressing the date goes back (set only while away). */
  navToday?: (() => void) | undefined;
}

export interface CalendarAddField {
  text: string;
  setText: (t: string) => void;
  /** The field's box: the card opens under it and a click inside it keeps the card. */
  anchor: { current: HTMLElement | null };
  /** False while search results are shown instead of the card. */
  cardOn: boolean;
  api: { current: { submit: () => boolean } | null };
}

// ── Constants ──────────────────────────────────────────────────────────────────

/** Window event: scroll the hour window to this week's first routine (routines tour). */
export const SHOW_ROUTINES_EVENT = 'krnl:calendar-show-routines';
// The Month and Year menus open the events list in the week (it lives here).
let eventsListAt: { x: number; y: number } | null = null;
export function requestEventsList(x: number, y: number): void { eventsListAt = { x, y }; }
function takeEventsListRequest(): { x: number; y: number } | null { const a = eventsListAt; eventsListAt = null; return a; }
const GUTTER_WIDTH = 48; // px — time gutter: the hours on their lines, and the time now (owner, 2026-11-21: "06:13" touched the edge at 40)
// The week on a phone (phone shell only, owner 2026-12-14): seven days squeezed
// into a phone's width were unreadable, so it shows three and a half at a time
// (the cut half says "there is more") and the days scroll sideways under a fixed
// hour column, one day per snap. The iPad, the phone on its side and the desktop
// keep all seven.
const PHONE_WEEK_COLS = 3.5;
/** The days' width as a share of the room beside the hours (7 / 3.5 = 200%). */
const PHONE_WEEK_SPAN = `${(7 / PHONE_WEEK_COLS) * 100}%`;
/** On a phone, a row's day cells sit in a strip that follows the hours' sideways scroll; elsewhere they are the row's own children, as before. */
function PhoneDayStrip({ on, stripRef, anyTime = false, children }: { on: boolean; stripRef: React.RefObject<HTMLDivElement>; anyTime?: boolean; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return (
    <div ref={stripRef} className="cal-pweek-strip" {...(anyTime ? { 'data-cal-anystrip': '' } : {})} style={{ flex: 1, minWidth: 0, overflow: 'hidden', display: 'flex' }}>
      <div style={{ flex: 'none', width: PHONE_WEEK_SPAN, display: 'flex', alignItems: 'stretch' }}>{children}</div>
    </div>
  );
}
/** On a phone, the hour column and the days share one wide row, so the hour column can stay put (sticky) over the whole sideways scroll. */
function PhoneWeekRow({ on, children }: { on: boolean; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return <div data-testid="calendar-phone-week-row" style={{ flex: 'none', display: 'flex', alignItems: 'flex-start', width: `calc(${GUTTER_WIDTH}px + (100% - ${GUTTER_WIDTH}px) * ${7 / PHONE_WEEK_COLS})` }}>{children}</div>;
}
// Room above 00:00 and below 24:00, so the first and last hour labels sit on
// their lines without touching the ANY TIME row or the footer.
const GRID_PAD = 10;
const MIN_ROW_HEIGHT = 28; // px — minimum row height
/** Decision 60 — the zoom at which the whole day fits the window. */
const ZOOM_FIT = 2;
// Grid lines (owner, 2026-11-21: they were too faint to read). Frame styles
// can still set --k-cal-grid. The half hour is a faint dashed line (4 % ink, owner 2026-12-09: "less opacity").
const CAL_HALF_LINE = 'linear-gradient(to right, color-mix(in srgb, var(--ink) 4%, transparent) 50%, transparent 0)';
const CAL_HALF_LINE_ROWS = CAL_HALF_LINE.replace('to right', 'to bottom');
const CAL_HOUR_LINE = 'var(--k-cal-grid, color-mix(in srgb, var(--ink) 11%, transparent))';
const CAL_DAY_LINE = 'var(--k-cal-grid, color-mix(in srgb, var(--ink) 11%, transparent))';
// Owner, 2026-11-24 (twice): the every-other-hour shade read as stripes, even at
// 1.1 % (3 brightness levels, plain on a VA screen). No shade: the hour lines mark the hours.
/** F31 — the wrapped name in a narrow block: 10 px mono, one letter about 5.5 px wide, 11 px a line. */
const WRAP_CH_PX = 5.5;
const WRAP_LINE_PX = 11;
/** Rows: how long something carried rests at the edge of the hours before they move on. */
const EDGE_REST_MS = 260;
/** Rows: days that overflow by less than this leave the wheel to the hours. */
const DAYS_SLIVER = 40;
/** Rows: the least room a day keeps for plans, empty or not. */
const MIN_ROW_PLANS = 22;
/** Rows: the shortest a plan is drawn: its real time, only never too thin to see (its name stands beside it). */
const ROW_MIN_BLOCK = 4;
const MIN_BLOCK_PX = 14; // px — a planned block is never thinner than one text line
/** Every drag on the hours (move, resize, add) snaps to this many minutes (owner, 2026-11-24). */
export const DRAG_STEP_MIN = 5;
/** Space between two blocks that touch in time. */
const BLOCK_GAP = 3;

const CAL_ICONS = {
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  on: 'M5 12h14M13 6l6 6-6 6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  replan: 'M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5',
  chevUp: 'M6 15l6-6 6 6',
  chevDown: 'M6 9l6 6 6-6',
  repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  grid: 'M4 4h16v16H4zM4 9.5h16M4 15h16M9.5 4v16',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  clash: 'M4 4h10v10H4zM10 10h10v10H10z',
  stairs: 'M3 6h6v6h6v6h6M17 14l4 4-4 4',
  grip: 'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01',
  tray: 'M3 14h5l1.5 3h5l1.5-3h5M3 14l2.5-8h13l2.5 8v6H3zM12 2.5v7M9 7l3 3 3-3',
} as const;

/** Rows: whether a block's name is written small and wrapped: where the usual type has no line for it (13 px, about 7.4 px a letter, its corner mark beside it). */
const smallName = (name: string, widthPx: number, heightPx: number): boolean =>
  widthPx < 84 || (heightPx < 48 && name.length * 7.4 + 26 > widthPx);
/** Whole lines of the small type in so many px (`ends`: what its block keeps at top and bottom), the last one with dots when the name goes on. */
const nameClamp = (thickPx: number, ends = 4): React.CSSProperties => ({ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: Math.max(1, Math.floor((thickPx - ends) / NAME_LINE)) });

/** How long a plan or an event is, after its time: quiet, and only in a big block (owner, 2026-12-17: more was "too noisy"); every block's card says it. */
function Length({ min }: { min: number }) {
  return <span className="cal-len">{fmtDur(min)}</span>;
}

/** px: a block this wide and high says how long it is too. */
const saysLength = (widthPx: number, heightPx: number): boolean => widthPx >= 110 && heightPx >= 48;

/** Rows: the time under a small name. */
function SmallTime({ from, to, color }: { from: string; to: string; color?: string }) {
  return <span className="cal-smalltime" style={{ color }}>{from}–<wbr />{to}</span>;
}

/** Rows: the name of a block too short to hold it, whole and upright beside it, and nothing more: a time is for a block big enough to hold it (owner, 2026-12-17). (The block keeps its real length; it is pressed and dragged by its name too). */
function BesideName({ place, name, thickPx, testId, done = false, color }: { place: Reach['name']; name: string; thickPx: number; testId: string; done?: boolean; color?: string }) {
  return (
    <span data-testid={testId} className="cal-wrap cal-beside" data-done={done ? 'true' : undefined} style={{ [place === 'before' ? 'right' : 'left']: `calc(100% + ${NAME_GAP}px)`, width: besideNamePx(name), ...nameClamp(thickPx, 0), textAlign: place === 'before' ? 'right' : undefined, color }}>{name}</span>
  );
}

function CalIcon({ name, size = 11 }: { name: keyof typeof CAL_ICONS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={CAL_ICONS[name]} />
    </svg>
  );
}

/**
 * F29 — the Clock rail: recorded time as a track that fills up, drawn with
 * the Clock's own parts — a track one shade LIGHTER than the day
 * (--paper-3, the Clock's ring track), round-capped fills riding on it at
 * the same width, and today's "now" as a knob on the track.
 *   A1 ring track · A2 + hour marks · A3 thin ring · A4 track only up to now
 */
type RailStyle = 'A1' | 'A2' | 'A3' | 'A4';
const RAIL_STYLE = 'A4' as RailStyle;
/** Gap from the day's own line to its track (Decision 59: tight, the owner
 *  found the old gaps around the line too wide). */
const TRACK_LEFT = (tiny = false): number => (tiny ? 2 : 3);
const TRACK_W = (singleDay: boolean, tiny = false): number => {
  if (RAIL_STYLE === 'A3') return tiny ? 3 : 4;
  if (RAIL_STYLE === 'A4') return singleDay ? 5 : tiny ? 3 : 4;
  return singleDay ? 8 : tiny ? 5 : 7;
};
/** Plans start 3 px after the track (2 px in a Station-width day). */
const RAIL_PX = (singleDay: boolean, tiny = false): number => TRACK_LEFT(tiny) + TRACK_W(singleDay, tiny) + (tiny ? 2 : 3);

type HabitScheduleKind = 'weekly' | 'daily';

// ── Component ─────────────────────────────────────────────────────────────────

export function WeekView({ state, config, onCommand, singleDay = false, menuRef, onOtherCalendars, addField, navSlot, navCompact = false, navToday }: WeekViewProps) {
  // Width of the per-day reality rail (left edge of each column), as a CSS
  // length so it scales with the column: wide in the day view (carries a
  // minutes label), at most 12% of a narrow week column (station panels can
  // be ~25px per day).
  // A thin strip in every view: a wide labelled rail read as extra task
  // blocks next to the plan. Minutes live in the hover / click popup.
  // Pomo spans are background highlights now, so blocks need no rail gutter.
  // The recorded rail's lane: inset from the day line, then the plan blocks.
  // Layers live in the calendar's state (calendar.setLayers / `krnl cal layers`).
  const layers: CalLayers = calendarLayersOf(state);
  // Which way the hours and the days lie (calendarAxis.ts): everything below
  // places and reads things by TIME and LANE, never by x and y.
  const axis = axisOf(state.direction);
  const toggleLayer = (k: keyof CalLayers): void => {
    onCommand('calendar.setLayers', { [k]: !layers[k] });
  };
  // Always render the full day (00 → 23) regardless of any persisted
  // hourRange in the node config. This guarantees every calendar shows
  // the same 24-hour grid.
  void config;
  const hourRange = { start: 0, end: 23 };
  const rowCount = 24;
  const gridBodyRef = useRef<HTMLDivElement>(null);
  // Real grid width, so blocks know how many pixels they actually have and
  // only draw the text that fits (station panels give ~25px per day).
  const rootRef = useRef<HTMLDivElement>(null);
  const [gridW, setGridW] = useState(0);
  // Once before the first paint: with a guessed width the day names and their
  // totals were drawn over each other for a moment (owner, 2026-12-17, iPad).
  useLayoutEffect(() => {
    const w = rootRef.current?.clientWidth ?? 0;
    if (w > 0) setGridW(w);
  }, []);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      // Decision 61 — in the background: the layout is CSS; this only refines text.
      startTransition(() => setGridW((prev) => (prev === w ? prev : w)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Decision 59 — the hours' scrollbar narrows only the grid, so the rows
  // above it (day names, ANY TIME) keep the same room at their right, or
  // their day lines drift off the grid's (owner, 2026-11-21).
  const [sbW, setSbW] = useState(0);
  // Decision 60 — the hours' own height: the day fills it (no empty band
  // under 23:00 in a tall or resized window).
  const [bodyH, setBodyH] = useState(0);
  // Whether the hours really scroll (zoomed in): then the wheel scrolls them.
  const [canScroll, setCanScroll] = useState(false);
  useEffect(() => {
    const el = gridBodyRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const w = Math.max(0, el.offsetWidth - el.clientWidth);
      const h = axis.viewSize(el);
      const scrolls = el.scrollHeight > el.clientHeight + 1 || (axis.rows && el.scrollWidth > el.clientWidth + 1);
      startTransition(() => {
        setSbW((p) => (p === w ? p : w));
        setBodyH((p) => (Math.abs(p - h) < 1 ? p : h));
        setCanScroll(scrolls);
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [axis]);

  // #10 — day view anchors on anchorDate and shows one column; week view anchors
  // on the Monday and shows seven. dayCount drives the column grid throughout.
  const dayCount = singleDay ? 1 : 7;
  // The phone's week scrolls sideways (PHONE_WEEK_COLS shown); the signal is the
  // phone shell's own (PhoneAddContext: true only when MobileShell is a phone).
  // Rows need no such strip: all seven days stand under each other and the hours scroll.
  const onPhone = usePhoneAdd();
  const phoneWeek = onPhone && !singleDay && !axis.rows;
  /** How many day columns share the width beside the hours. */
  const shownCols = phoneWeek ? PHONE_WEEK_COLS : dayCount;
  /** One day column's width in px (from the measured width; a stand-in before it is measured). */
  const colPxNow = gridW > 0 ? (gridW - GUTTER_WIDTH) / shownCols : 220;
  const dayStripRef = useRef<HTMLDivElement>(null);
  const anyStripRef = useRef<HTMLDivElement>(null);
  /** Phone week: the day names and the any-time strip take the hours' sideways scroll. */
  const syncPhoneStrips = (left: number): void => {
    for (const s of [dayStripRef.current, anyStripRef.current]) if (s && s.scrollLeft !== left) s.scrollLeft = left;
  };
  /** Phone week: brings a day's column to the left edge, just right of the hours. */
  const showPhoneDay = (day: string, smooth = false): boolean => {
    const el = gridBodyRef.current;
    const col = el?.querySelector<HTMLElement>(`[data-cal-day="${day}"]`);
    if (!el || !col || el.clientWidth <= 0) return false;
    // The column's place in the row of days (its parent is as wide as all seven).
    const left = col.offsetLeft;
    if (smooth && typeof el.scrollTo === 'function') el.scrollTo({ left, behavior: 'smooth' });
    else { el.scrollLeft = left; syncPhoneStrips(el.scrollLeft); }
    return true;
  };
  const tinyDays = !singleDay && !axis.rows && gridW > 0 && (gridW - GUTTER_WIDTH) / shownCols < 70;
  const mondayYMD = getMondayYMD(state.anchorDate);
  const baseYMD = singleDay ? state.anchorDate : mondayYMD;

  // Build the day columns (1 for day view, Mon–Sun for week view).
  const weekDays = useMemo<string[]>(() => {
    return Array.from({ length: dayCount }, (_, i) => addDays(baseYMD, i));
  }, [baseYMD, dayCount]);
  // #207 follow-up — app open / close markers for the shown days.
  const appMarkers = useAppMarkers(weekDays[0] ?? '', weekDays[weekDays.length - 1] ?? '');
  // health-biometrics F88 — the nights and naps of the shown days, from the watch.
  const sleep = useSleep(weekDays[0] ?? '', weekDays[weekDays.length - 1] ?? '');
  // F90 — the card of a clicked night or nap. It waits out a double-click, which adds an event there.
  const sleepCard = useRef<SleepCardHandle>(null);
  useTaskColors();

  // useLocalDay re-renders at midnight, so today's column and every
  // todayYMD() below move with the clock.
  const today = useLocalDay();

  // Column index of today within the visible range, -1 if not shown.
  const todayColIndex = weekDays.indexOf(today);

  const setZoom = (z: number) => onCommand('calendar.setZoom', { zoom: z });
  const setToday = () => onCommand('calendar.setAnchor', { date: todayYMD() });

  // #8 — snap preview. While dragging over the grid we track the snapped slot
  // (day + minute-of-day) and paint a thin band there, so the user sees the
  // EXACT target slot instead of the whole hour cell lighting up.
  // Decision 60 — one preview for every drag onto the Calendar (Todo row,
  // task card, Calendar block, canvas card): the plan as a soft block with its
  // name and times at the slot it would land on.
  // Sub-header nav handlers — step a day in day view, a week otherwise.
  const handlePrev = () => {
    onCommand('calendar.setAnchor', { date: addDays(baseYMD, -dayCount) });
  };
  const handleNext = () => {
    onCommand('calendar.setAnchor', { date: addDays(baseYMD, dayCount) });
  };

  const reactFlow = useReactFlow();

  // Recenter the canvas on a task's node — restored as an explicit popup action
  // (was previously a right-click side-effect on the block; the right-click is
  // now the overlap picker, so jump-to-node moved into the task info popup).
  const jumpToTaskNode = (taskId: string) => {
    const board = useBoardStore.getState().board;
    const taskNode = board?.nodes.find((n) => n.id === taskId);
    if (taskNode) {
      reactFlow.setCenter(taskNode.position.x + 110, taskNode.position.y + 80, { duration: 400, zoom: 0.9 });
    }
  };

  // Apply a pure TaskState transform to a task node, push history, and persist.
  // Dispatches via the store directly (not commandDispatch) to keep this heavy
  // module out of the calendar/clock render graph — importing it statically blew
  // render-only tests past their 5s timeout.
  // Set below (scheduleTask is declared after the resize handler).
  const scheduleTaskRef = useRef<(taskId: string, scheduledFor: string, durationMin: number) => void>(() => {});
  const applyTaskState = (taskId: string, fn: (s: TaskState) => TaskState) => {
    const st = useBoardStore.getState();
    const node = st.board?.nodes.find((n) => n.id === taskId);
    if (!node || node.kind !== 'todo.task') return;
    st.updateNode(taskId, { state: fn(node.state as TaskState) });
    const b = useBoardStore.getState().board;
    if (b) void saveBoard(b);
  };

  // #12 — delete a tracked-reality segment by id (history-pushed → undoable;
  // analytics reads history live so it vanishes there too).
  const deleteRealitySegment = (segId: string) => {
    const st = useBoardStore.getState();
    const pomo = st.board?.nodes.find((n) => n.kind === 'pomo');
    if (!pomo) return;
    st.updateNode(pomo.id, { state: pomoDeleteSegment(pomo.state as PomoState, { id: segId }) });
    const b = useBoardStore.getState().board;
    if (b) void saveBoard(b);
  };

  // Plan vs reality — change which task a recorded span counts toward.
  const retagRealitySegment = (segId: string, taskId: string | null) => {
    const st = useBoardStore.getState();
    const pomo = st.board?.nodes.find((n) => n.kind === 'pomo');
    if (!pomo) return;
    const task = taskId ? st.board?.nodes.find((n) => n.id === taskId) : undefined;
    st.updateNode(pomo.id, {
      state: pomoRetagSegment(pomo.state as PomoState, {
        id: segId,
        taskId,
        ...(task ? { label: (task.state as TaskState).text } : {}),
      }),
    });
    const b = useBoardStore.getState().board;
    if (b) void saveBoard(b);
  };

  // 60-second tick for "now" — used to gray out past task blocks (PR #122).
  const [nowMs, setNowMs] = useState(() => Date.now());
  // Minutes into today: the gutter shows the time on the now-line.
  const nowMin = new Date(nowMs).getHours() * 60 + new Date(nowMs).getMinutes();
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  // Issue #166 — while a pomo session is live, the tracked block must grow in
  // real time. 1-second cursor that only runs when a segment is in-flight.
  const isLive = useBoardStore((s) => pomoIsLive(s.board));
  const [liveMs, setLiveMs] = useState(() => Date.now());
  useEffect(() => {
    if (!isLive) return;
    setLiveMs(Date.now());
    const id = setInterval(() => setLiveMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isLive]);

  // Issue #166 — tracked REALITY blocks per day (work + break spans the pomo
  // actually recorded + the live in-flight span). Filled, drawn ON TOP of the
  // hour grid, distinct from scheduled event blocks. Same-day clipping only
  // (a span crossing midnight is clamped to its start day for now).
  const realityByDay = useBoardStore(
    useShallow((s) => {
      const segs = untilNow(selectPomoReality(s.board, liveMs));
      const map = new Map<string, Array<{
        id: string; kind: 'work' | 'break'; taskId: string | null; tag: string | null; label: string;
        startMin: number; endMin: number; live: boolean;
        startMs: number; endMs: number;
      }>>();
      for (const seg of segs) {
        // Split a span that crosses midnight into one piece per day.
        let cursor = seg.startMs;
        for (let guard = 0; guard < 14 && cursor < seg.endMs; guard++) {
          const d = new Date(cursor);
          const ymd = toYMD(d);
          const dayEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
          const pieceEnd = Math.min(seg.endMs, dayEnd);
          const startMin = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
          const endMin = Math.min(1440, startMin + Math.max(1, (pieceEnd - cursor) / 60_000));
          const arr = map.get(ymd) ?? [];
          arr.push({ id: seg.id, kind: seg.kind, taskId: seg.taskId, tag: seg.tag, label: seg.label, startMin, endMin, live: seg.live, startMs: seg.startMs, endMs: seg.endMs });
          map.set(ymd, arr);
          cursor = pieceEnd;
        }
      }
      return map;
    }),
  );

  // Plan vs reality — tracked seconds per task (tagged pomo work spans), used
  // to flag an overrun on the planned block.
  const pomoNodeForTracked = useBoardStore(selectPomoNode);
  // Easy mode: planned blocks show the plan only (no tracked / overrun badges).
  const easy = useEasyMode();
  const trackedByTask = useMemo(
    () => (easy ? new Map<string, number>() : trackedSecondsByTask(pomoOnlyBoard(pomoNodeForTracked), liveMs)),
    [easy, pomoNodeForTracked, liveMs],
  );

  // Root tasks a reality span can be retagged to: open first, then done
  // (#204 — the same list the Pomo offers, so a finished task stays taggable).
  const retagKeys = useBoardStore(useShallow((s) => encodeTargets(spanTaskTargets(s.board?.nodes))));
  const retagTargets = useMemo(() => decodeTargets(retagKeys), [retagKeys]);
  // #204 — the name of the task a span counts toward (falls back to the span's
  // own label when the task node is gone).
  const spanTaskName = (seg: { taskId: string | null; label: string }): string | null =>
    spanTaskNameOf(useBoardStore.getState().board?.nodes, seg);
  // Title of a span: Break, the task it counts toward, its own name, else
  // `fallback`. Easy mode never links spans to tasks.
  const spanTitle = (seg: { kind: 'work' | 'break'; taskId: string | null; label: string }, fallback: string): string => {
    if (seg.kind !== 'work') return 'Break';
    if (easy) return (!seg.taskId && seg.label) || fallback;
    return spanTaskName(seg) ?? (seg.label || fallback);
  };

  // Decision 63: a task lands exactly where it is put (connections are only
  // drawn, nothing pushes it), so there is nothing to explain after a drop.
  const scheduleTask = (taskId: string, scheduledFor: string, scheduledDurationMin: number) => {
    onCommand('calendar.schedule', { taskId, scheduledFor, scheduledDurationMin });
  };
  scheduleTaskRef.current = scheduleTask;

  // Decision 63 — the one thing being carried from this view (it steps back).
  const [carriedId, setCarriedId] = useState<string | null>(null);
  // The habit boxes that glide while a habit is carried (DOM only).
  const glide = useRef<{ id: string; els: HTMLElement[] } | null>(null);
  const surfaceImpl = useRef<CalendarSurface | null>(null);
  // Decision 63 — an edge pulled: the Calendar draws the block at its new
  // times while it is pulled (the same code as after the drop), so its size,
  // its text and its times are exactly what they will be when it is let go:
  // nothing changes on release. Drawn again only when the time changes (a
  // 15-minute step), not on every pointer move.
  const [pull, setPull] = useState<{ id: string; kind: DragKind; day: string; startMin: number; endMin: number } | null>(null);
  // Decision 63 (performance, owner 2026-12-13: "extremely stuttery") — the
  // drag asks for these on every frame; a state setter called with the value
  // it already has still re-drew this whole view (about once per pointer
  // move, 20–70 ms a frame on a zoomed canvas). So they are set only when
  // the value really changes (the last one kept in a ref).
  const pullNow = useRef<{ id: string; day: string; startMin: number; endMin: number } | null>(null);
  const pullBlock = (item: DragItem, target: Target | null, origin: DragOrigin | null, mode?: DragMode) => {
    if (!target || !origin || !mode || mode === 'move') {
      if (pullNow.current) { pullNow.current = null; setPull(null); }
      return;
    }
    const p = pullNow.current;
    if (p && p.id === item.id && p.day === origin.day && p.startMin === target.startMin && p.endMin === target.endMin) return;
    const next = { id: item.id, kind: item.kind, day: origin.day, startMin: target.startMin, endMin: target.endMin };
    pullNow.current = next;
    setPull(next);
  };
  // Decision 63 (performance) — where the slots are, measured once per drag
  // (the engine calls measure / release): moving the pointer reads no layout.
  const geom = useRef<{
    agenda: Array<{ box: Box; day: string; min: number }>;
    any: Array<{ box: Box; day: string }>;
    cols: Array<{ box: Box; day: string }>;
    clip: Box | null;
    hourPx: number;
    /** One hour in the Calendar's own pixels (the canvas zoom taken out). */
    hourCss: number;
  } | null>(null);
  const readGeom = () => {
    const root = rootRef.current;
    const boxOf = (el: Element): Box => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    if (!root) return { agenda: [], any: [], cols: [], clip: null, hourPx: 0, hourCss: 0 };
    const cols = Array.from(root.querySelectorAll<HTMLElement>('[data-cal-day]')).map((el) => ({ box: boxOf(el), day: el.dataset['calDay']! }));
    const first = cols[0] && { size: { width: cols[0].box.r - cols[0].box.l, height: cols[0].box.b - cols[0].box.t } };
    // Phone week: the days scroll sideways, so a day's any-time cell or hours
    // can lie under the fixed hour column or off the screen. Only the part in
    // view takes a drop (the strip's box; the hours' box less the hour column).
    const anyStrip = root.querySelector<HTMLElement>('[data-cal-anystrip]');
    const anyClip = anyStrip ? boxOf(anyStrip) : null;
    const any = Array.from(root.querySelectorAll<HTMLElement>('[data-cal-anytime]')).flatMap((el) => {
      const box = boxOf(el);
      if (anyClip) { box.l = Math.max(box.l, anyClip.l); box.r = Math.min(box.r, anyClip.r); }
      return box.r > box.l ? [{ box, day: el.dataset['calAnytime']! }] : [];
    });
    const clip = gridBodyRef.current ? boxOf(gridBodyRef.current) : null;
    if (clip && phoneWeek) clip.l += GUTTER_WIDTH * screenScale(root);
    // Rows: the names and the scale of hours stay put over what scrolls under them.
    if (clip && axis.rows) {
      const z = screenScale(root);
      clip.t += ROW_SCALE_H * z;
      for (const a of any) a.box.t = Math.max(a.box.t, clip.t);
      clip.l += lead * z;
    }
    return {
      agenda: Array.from(root.querySelectorAll<HTMLElement>('[data-agenda-min]')).map((el) => ({ box: boxOf(el), day: el.dataset['agendaDay']!, min: Number(el.dataset['agendaMin']) })),
      any,
      cols,
      // The hours scroll: only their visible part takes a drop.
      clip,
      // One hour as the browser drew it (CSS-sized hours, any canvas zoom).
      hourPx: first ? axis.timeSize(first.size) / rowCount : 0,
      hourCss: first ? axis.timeSize(first.size) / rowCount / screenScale(root) : 0,
    };
  };
  const readGeomNow = useRef(readGeom);
  readGeomNow.current = readGeom;
  // Stable, registered once; it reads this render's functions through the ref.
  const surface = useMemo<CalendarSurface>(() => ({
    get el() { return rootRef.current; },
    slotAt: (x, y) => surfaceImpl.current?.slotAt(x, y) ?? null,
    gran: () => surfaceImpl.current?.gran() ?? 15,
    commit: (item, result, origin, mode) => surfaceImpl.current?.commit(item, result, origin, mode) ?? null,
    setCarried: (id, mode) => surfaceImpl.current?.setCarried?.(id, mode),
    preview: (item, target, origin, mode) => surfaceImpl.current?.preview?.(item, target, origin, mode),
    hover: (slot) => surfaceImpl.current?.hover?.(slot),
    measure: () => { geom.current = readGeomNow.current(); },
    release: () => { geom.current = null; edgeSince.current = null; },
    glide: (x, y) => surfaceImpl.current?.glide?.(x, y) ?? false,
  }), []);
  useEffect(() => registerCalendarSurface(surface), [surface]);


  // Popup shown when a task block is clicked (PR #122).
  const [taskPopup, setTaskPopup] = useState<{
    task: ScheduledTask;
    x: number;
    y: number;
  } | null>(null);

  // #6/#7 — a tracked-reality segment with the day it was clipped to, used by
  // the reality info popup (when it started / ended / duration).
  type RealitySeg = {
    id: string; kind: 'work' | 'break'; taskId: string | null; tag: string | null; label: string;
    startMin: number; endMin: number; live: boolean; startMs: number; endMs: number;
  };
  // #7 — exact-time editor fields inside the task popup (seeded when it opens).
  const [exactTime, setExactTime] = useState('');
  const [exactDur, setExactDur] = useState('');
  useEffect(() => {
    if (!taskPopup) return;
    const d = new Date(taskPopup.task.startISO);
    setExactTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
    setExactDur(taskPopup.task.timeOpen ? '' : String(taskPopup.task.scheduledDurationMin));
  }, [taskPopup]);

  // #7 — apply the typed exact time + duration to the task (bypasses the grid
  // snap entirely → solves the "only 15-min grid" complaint). #4 — unschedule
  // pulls the task off the calendar. Both dispatch to the TASK node.
  const applyExactTime = (task: ScheduledTask, time: string = exactTime) => {
    const day = task.startISO.slice(0, 10);
    const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
    const h = m ? Math.min(23, Math.max(0, parseInt(m[1]!, 10))) : new Date(task.startISO).getHours();
    const min = m ? Math.min(59, Math.max(0, parseInt(m[2]!, 10))) : 0;
    const durN = Math.max(1, Math.round(Number(exactDur) || task.scheduledDurationMin));
    const scheduledFor = `${day}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    // Same path as a drag (Todo row follows; a chained task lands where put).
    applyTaskState(task.id, (s) => taskSetPlannedMin(s, { minutes: durN }));
    scheduleTask(task.id, scheduledFor, durN);
  };

  // #6 — info popup for a clicked tracked-reality (pomo) segment.
  const [realityPopup, setRealityPopup] = useState<{ seg: RealitySeg; x: number; y: number } | null>(null);
  // The card stays on its block while the canvas pans and zooms (ui/followAnchor.ts).
  const realityRef = useRef<HTMLDivElement>(null);
  useKeepInView(realityRef, realityPopup && { x: realityPopup.x + 4, y: realityPopup.y + 6 });
  useFollowAnchor(realityRef, !!realityPopup, { at: realityPopup && { x: realityPopup.x, y: realityPopup.y }, onGone: () => setRealityPopup(null) });
  // Escape closes the span details popup (it used to close only on an outside click).
  useEffect(() => {
    if (!realityPopup) return;
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') setRealityPopup(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [realityPopup]);
  // #7 — overlap disambiguation. A right-click enumerates EVERY layer under the
  // cursor (scheduled task blocks + tracked-reality segments) into one picker so
  // the user can choose which to act on even when they cover the same minute.
  type LayerItem =
    | { kind: 'task'; task: ScheduledTask }
    | { kind: 'reality'; seg: RealitySeg };
  // `open`: what picking a row does — its right-click menu, or (left click on
  // overlapping spans, #203) its details popup.
  const [layerMenu, setLayerMenu] = useState<{ x: number; y: number; items: LayerItem[]; open?: 'menu' | 'details' } | null>(null);
  // Stays on the blocks it lists while the canvas pans and zooms (ui/followAnchor.ts).
  const layerMenuRef = useRef<HTMLDivElement>(null);
  useFollowAnchor(layerMenuRef, !!layerMenu, { at: layerMenu && { x: layerMenu.x, y: layerMenu.y }, onGone: () => setLayerMenu(null) });
  // A task row dragged out of the layer picker: the picker goes see-through so
  // the drop reaches the grid underneath, and closes when the drag ends.
  const [layerDragging, setLayerDragging] = useState(false);
  // Decision 40 — the ANY TIME cell a plan is dragged over (browser drags that remain: agenda and picker rows).
  const [anyHot, setAnyHot] = useState<string | null>(null);
  const anyHotNow = useRef<string | null>(null);
  // Right-click menu (shared with the Clock — ContextMenu/scheduleMenus.ts).
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  // Decision 59 — a left click shows what it is (the info card, as on the
  // Clock and the month); changing it is "Details" (here or right-click).
  const [infoPopup, setInfoPopup] = useState<{ taskId: string; x: number; y: number; startMs?: number; endMs?: number; task?: ScheduledTask; routine?: { h: Habit; date: string; startMin: number; endMin: number } } | null>(null);
  const openTaskInfo = (task: ScheduledTask, x: number, y: number) => {
    // Decision 60 — one card or menu at a time: nothing stacks on another.
    setCtxMenu(null);
    setLayerMenu(null);
    setTaskPopup(null);
    const startMs = new Date(task.startISO).getTime();
    setInfoPopup({ taskId: task.id, x, y, startMs, endMs: startMs + task.scheduledDurationMin * 60_000, task });
  };
  const openItemMenu = (item: LayerItem, x: number, y: number) => {
    setInfoPopup(null);
    setTaskPopup(null);
    if (item.kind === 'task') {
      const t = item.task;
      const startMs = new Date(t.startISO).getTime();
      setCtxMenu({
        x, y,
        items: taskMenuItems(
          { id: t.id, text: t.text, done: t.done, startMs, endMs: startMs + t.scheduledDurationMin * 60_000 },
          { easy, onDetails: () => setTaskPopup({ task: t, x, y }) },
        ),
      });
    } else {
      // Recorded time: right-click opens the same popup as left-click — one
      // place with the task, the times (double-click to change) and delete.
      setRealityPopup({ seg: item.seg, x, y });
    }
  };
  // #203 — what a left click opens: a span's details popup, a task's popup.
  const openItemDetails = (item: LayerItem, x: number, y: number) => {
    if (item.kind === 'task') openTaskInfo(item.task, x, y);
    else setRealityPopup({ seg: item.seg, x, y });
  };

  // ADR 0003 §4 — read placements from the cascade selector, not raw
  // scheduledFor. The selector derives successor start times from the chain's
  // single anchor; WeekView no longer cares which task is the anchor for
  // rendering, only the resulting placements.
  const weekRangeFromISO = `${baseYMD}T00:00`;
  const weekRangeToISO = `${addDays(baseYMD, dayCount)}T00:00`;
  // Perf: subscribe to the board only (not hover / viewport) and derive in a
  // memo. The previous useShallow selectors built new objects on every store
  // change, so the whole calendar re-rendered on every hover and pan.
  const boardForCal = useBoardStore((s) => s.board);
  const tagLibrary = boardTagLibrary(boardForCal);
  const scheduledTasks = useMemo((): ScheduledTask[] => {
      const s = { board: boardForCal };
      if (!s.board) return [];
      const placements = selectScheduledTasksForRange(
        s.board,
        weekRangeFromISO,
        weekRangeToISO,
      );
      const out: ScheduledTask[] = [];
      for (const p of placements) {
        const node = s.board.nodes.find((n) => n.id === p.taskId);
        if (!node || node.kind !== 'todo.task') continue;
        const st = node.state as TaskState;
        if ((st.kind ?? 'focus') !== 'event') continue;
        const plannedMin = st.plannedMin ?? st.durationMin ?? 25;
        // Decision 28: block duration comes from placement endISO - startISO
        // (effectiveMin for focus tasks, which already includes breaks).
        // For event tasks and legacy cases, fall back to plannedMin.
        // Wall-clock difference (local fields read as UTC), so a block that
        // crosses a DST change keeps its planned length on the grid.
        const startMs = wallClockMs(p.startISO);
        const endMs = wallClockMs(p.endISO);
        const blockDurationMin =
          Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
            ? Math.round((endMs - startMs) / 60_000)
            : plannedMin;
        out.push({
          id: p.taskId,
          text: typeof st.text === 'string' ? st.text : '',
          startISO: p.startISO,
          done: st.done === true,
          scheduledDurationMin: blockDurationMin,
          plannedMin,
          isAnchor: p.isAnchor,
          anchorTaskId: p.anchorTaskId,
          kind: p.kind,
          breakdown: p.breakdown,
          timeOpen: st.timeOpen === true,
        });
      }
      return out;
  }, [boardForCal, weekRangeFromISO, weekRangeToISO]);

  // Decision 63: no "after …" line (a connection says nothing about time).

  // Read scheduled habits from the board store (ADR 0002 §6).
  const scheduledHabits = useMemo((): ScheduledHabit[] => {
      const s = { board: boardForCal };
      if (!s.board) return [];
      const result: ScheduledHabit[] = [];
      for (const n of s.board.nodes) {
        if (n.kind !== 'habit') continue;
        const habitState = n.state as { habits?: Habit[] } | null;
        if (!habitState?.habits) continue;
        for (const h of habitState.habits) {
          // Pills are for timed habits; routines are bands (routinesForCal),
          // untimed habits live in the Habit grid (Decision 39).
          if (h.archived || isRoutine(h) || !hasTimeOfDay(h)) continue;
          result.push({
            id: h.id,
            name: h.name,
            color: h.color,
            icon: h.icon,
            schedule: h.schedule,
            log: h.log,
            motherId: n.id,
            ...(h.amount ? { amount: h.amount, ...(h.counts ? { counts: h.counts } : {}) } : {}),
          });
        }
      }
      return result;
  }, [boardForCal]);

  // The DAY line (draft D, "slim line"): a plan due a day with no time yet
  // (drag it onto the grid to give it a time), and the deadline of a plan
  // planned on another day (marked "due").
  const dueByDay = useMemo(
    () => dayOnlyPlans(boardForCal?.nodes ?? [], weekDays, new Map(scheduledTasks.map((t) => [t.id, t.startISO.slice(0, 10)])), todayYMD()),
    [boardForCal, scheduledTasks, weekDays],
  );

  // Decision 39 — routines: bands behind the plans (F6), never ticked.
  const [eventsOpen, setEventsOpen] = useState<{ x: number; y: number } | null>(null);
  // window-frame.md — the Calendar's one menu (header, last button): what it
  // shows besides your plans, the repeating events, the zoom.
  const [calMenu, setCalMenu] = useState<{ x: number; y: number; anchor?: { left: number; right: number; top: number; bottom: number } } | null>(null);
  const listedEvents = useMemo((): Habit[] => {
    const today = todayYMD();
    const nodes = boardForCal?.nodes ?? [];
    const all: Habit[] = [];
    for (const n of nodes) if (n.kind === 'habit') for (const h of ((n.state as { habits?: Habit[] } | null)?.habits ?? [])) if (isRoutine(h) && !h.archived) all.push(h);
    const repeating = all.filter((h) => !isOneTimeEvent(h));
    const once = all.filter((h) => isOneTimeEvent(h) && h.endsOn! >= today).sort((a, b) => `${a.startsOn}${a.schedule?.timeOfDay ?? ''}`.localeCompare(`${b.startsOn}${b.schedule?.timeOfDay ?? ''}`));
    return [...repeating, ...once];
  }, [boardForCal]);
  const routinesForCal = useMemo((): Habit[] => {
    const out: Habit[] = [];
    for (const n of boardForCal?.nodes ?? []) {
      if (n.kind !== 'habit') continue;
      for (const h of ((n.state as { habits?: Habit[] } | null)?.habits ?? [])) if (isRoutine(h) && !h.archived) out.push(h);
    }
    return out;
  }, [boardForCal]);
  // Decision 87 — all-day events: bars in the band over the hours, each on one
  // line across all its days (a lane), so an exam period reads as one thing.
  const allDayLanes = useMemo(() => {
    const first = weekDays[0] ?? '';
    const last = weekDays[weekDays.length - 1] ?? '';
    const shown = (layers.routines ? routinesForCal : []).filter((h) => isAllDayEvent(h) && h.startsOn! <= last && h.endsOn! >= first)
      .sort((a, b) => a.startsOn!.localeCompare(b.startsOn!) || b.endsOn!.localeCompare(a.endsOn!));
    const lanes: Habit[][] = [];
    for (const h of shown) {
      const free = lanes.find((l) => l.every((o) => o.endsOn! < h.startsOn! || o.startsOn! > h.endsOn!));
      if (free) free.push(h); else lanes.push([h]);
    }
    return lanes;
  }, [routinesForCal, weekDays, layers.routines]);
  const ownAllDayOn = (d: string): Habit[] => allDayLanes.flatMap((l) => l.filter((h) => allDayEventOn(h, d)));
  // A day's routines with their lanes: overlapping ones sit side by side.
  const routineHitsOn = (dayYMD: string): Array<{ h: Habit; occ: RoutineSpan }> => {
    const hits: Array<{ h: Habit; occ: RoutineSpan }> = [];
    // Its own time that day, and the after-midnight part of last night's (a night shift).
    if (layers.routines) for (const h of routinesForCal) for (const occ0 of routineSpansOn(h, dayYMD)) {
      // Decision 63 — an edge being pulled: the event is at its new times
      // here, so its lane (beside what it now overlaps) is the one it will
      // have when let go; its width and text do not change on release.
      const occ = pull && pull.kind === 'event' && pull.id === h.id && pull.day === dayYMD && !occ0.spill
        ? { ...occ0, startMin: pull.startMin, endMin: Math.min(1440, pull.endMin), fullStart: pull.startMin, fullEnd: pull.endMin }
        : occ0;
      hits.push({ h, occ });
    }
    return hits;
  };
  const routineKey = (r: { h: Habit; occ: RoutineSpan }) => `rt:${r.h.id}${r.occ.spill ? ':spill' : ''}`;
  // -- Decision 64: events from other calendars (Look A), read-only --
  const calendarLinksRaw = (boardForCal as { calendarLinks?: unknown } | null)?.calendarLinks;
  const shownLinks = useMemo((): CalendarLink[] => (layers.linked ? linksOf({ calendarLinks: calendarLinksRaw }).filter((l) => l.on) : []), [calendarLinksRaw, layers.linked]);
  /** Each shown day's timed and all-day events of other calendars. */
  const linkedByDay = useMemo(() => {
    const timed = new Map<string, Array<{ link: CalendarLink; ev: LinkedEvent; startMin: number; endMin: number }>>();
    const allDay = new Map<string, Array<{ link: CalendarLink; ev: LinkedEvent }>>();
    if (!shownLinks.length || !weekDays.length) return { timed, allDay };
    const first = weekDays[0]!;
    const last = weekDays[weekDays.length - 1]!;
    for (const link of shownLinks) {
      for (const ev of link.events) {
        // The events are sorted by start: nothing after the last day shown.
        if (ev.start.slice(0, 10) > last) break;
        if (ev.allDay) {
          for (const d of weekDays) if (allDayOn(ev, d)) (allDay.get(d) ?? allDay.set(d, []).get(d)!).push({ link, ev });
          continue;
        }
        if (ev.end.slice(0, 10) < first) continue;
        for (const d of weekDays) {
          const part = partOnDay(ev, d);
          if (part) (timed.get(d) ?? timed.set(d, []).get(d)!).push({ link, ev, startMin: part.startMin, endMin: part.endMin });
        }
      }
    }
    return { timed, allDay };
  }, [shownLinks, weekDays]);
  // #5 — ruler zoom. rowHeight scales with the persisted zoom multiplier so the
  // user can stretch the grid to clearly read where pomo sections start/end.
  // Default 2× (56px per hour): at 1× a 20-minute task is a ~10px sliver.
  // The whole day doesn't need to fit — the grid scrolls (see below).
  const zoom = Math.min(CAL_ZOOM_MAX, Math.max(CAL_ZOOM_MIN, state.zoom ?? 2));
  // Decision 58 — zoom is a gesture, not a button: pinch on a trackpad,
  // Ctrl/⌘ + wheel, two fingers on a touch screen, or dragging the hour
  // gutter. While the gesture runs the zoom is live (no save per frame); it is
  // saved once it rests.
  const [liveZoom, setLiveZoom] = useState<number | null>(null);
  const shownZoom = liveZoom ?? zoom;
  // Decision 60 — the day fits the window by default (no scroll, no empty
  // band under 23:00, at any size); zooming in makes the hours taller from
  // there. Zoom ZOOM_FIT (the old default, 2) is "fits"; more is taller.
  // A screen too short to fit the day readably (a phone on its side) sets a
  // floor for an hour (CalendarMinHourContext); the hours then scroll.
  const floorHour = useContext(CalendarMinHourContext);
  // Rows: 24 hours across a window are too narrow to read long before 24 down
  // it are too short, so an hour has a least width there and the hours scroll.
  const minHour = axis.rows ? Math.max(floorHour, ROW_MIN_HOUR) : floorHour;
  // Rows: the days' names and their any-time things stand left of the hours and stay put.
  const narrowRows = gridW > 0 && gridW < 560;
  const anyInRows = weekDays.some((d) => ownAllDayOn(d).length > 0 || (dueByDay.get(d) ?? []).length > 0 || (linkedByDay.allDay.get(d) ?? []).length > 0);
  // (A single day's column only holds the hour pager, which a phone has no need of.)
  const namesW = singleDay && onPhone ? 0 : ROW_NAMES_W[singleDay ? 'single' : narrowRows ? 'narrow' : 'wide'];
  const anyW = ROW_ANY_W[!anyInRows ? 'empty' : narrowRows ? 'narrow' : 'wide'];
  const lead = axis.rows ? namesW + anyW : 0;
  const pad = axis.rows ? ROW_PAD : GRID_PAD;
  const fillRow = bodyH > 0 ? Math.max(minHour, (bodyH - lead - 2 * pad) / rowCount) : 0;
  // (A container unit counts the scrollbar in; the days' own scrollbar is taken off.)
  /** One hour as the browser sizes it from the hours box itself, `k` times the fitted one (--rh). */
  const hourCss = (k: number): string => (axis.rows
    ? `calc(max(${minHour}px, (100cqw - ${lead + 2 * pad + sbW}px) / ${rowCount}) * ${k})`
    : `calc(max(${minHour}px, 100cqh / ${rowCount}) * ${k})`);
  const rowFor = (z: number): number => (fillRow > 0 ? fillRow * Math.max(1, z / ZOOM_FIT) : MIN_ROW_HEIGHT * z);
  const zoomFloor = fillRow > 0 ? ZOOM_FIT : CAL_ZOOM_MIN;
  const rowHeight = rowFor(shownZoom);
  // Decision 61 — the hours are sized by the browser from the hours box's own
  // height (container units): a window resize redraws them in the same frame,
  // smoothly, with no React work and no stale measure (a stale one left a gap
  // under 23:00). React only refines what text fits, in the background.
  // Without a measured box (tests), plain pixels.
  const cssRows = fillRow > 0;
  const zoomK = Math.max(1, shownZoom / ZOOM_FIT);
  const rh = (hours: number, addPx = 0): number | string => (cssRows ? `calc(var(--rh) * ${hours} + ${addPx}px)` : hours * rowHeight + addPx);
  const rhMax = (minPx: number, hours: number, addPx = 0): number | string => (cssRows ? `max(${minPx}px, calc(var(--rh) * ${hours} + ${addPx}px))` : Math.max(minPx, hours * rowHeight + addPx));
  // Decision 61 — on the Free canvas, a Calendar whose day fits has nothing to
  // scroll: the plain wheel over it zooms (mouse) or moves (trackpad) the
  // canvas, like anywhere else on it (owner, 2026-11-21). Once the hours are
  // zoomed in, the wheel scrolls them. Ctrl + wheel and a pinch always zoom
  // the hours. In My layout the Calendar is not on a canvas and keeps the wheel.
  const [onCanvas, setOnCanvas] = useState(false);
  useLayoutEffect(() => { setOnCanvas(!!gridBodyRef.current?.closest('.react-flow__node')); }, []);
  const wheelToCanvas = onCanvas && fillRow > 0 && !canScroll;
  // #11/#8 — one granularity drives gridlines, gutter labels, AND snapping.
  // Decision 60 — the marks follow the hours' drawn height, not the zoom
  // number: small hours (a fitted day in a small window) get no half-hour
  // dashes, which crowded into stripes (owner, 2026-11-21).
  const gridGran = granularityFor(rowHeight / MIN_ROW_HEIGHT);
  // Dropping and resizing still snap as finely as before.
  const gran = granularityFor(shownZoom);
  // Sub-hour marks at every granularity step inside the hour (skip :00).
  const subMarks: number[] = gridGran >= 60
    ? []
    : Array.from({ length: Math.floor(60 / gridGran) - 1 }, (_, i) => (i + 1) * gridGran);

  const linkedKey = (x: { link: CalendarLink; ev: LinkedEvent }) => `ln:${x.link.id}:${x.ev.id}`;
  const [linkedInfo, setLinkedInfo] = useState<{ link: CalendarLink; ev: LinkedEvent; x: number; y: number } | null>(null);
  // Rows: how thick each day is drawn (they share the window, and a day with
  // many plans beside each other is thicker). Only text fitting reads it.
  const [rowPx, setRowPx] = useState<ReadonlyMap<string, number>>(new Map());
  // What text fits is decided by a day's even share of the window, never by how
  // thick it is drawn: a day that grows for its names cannot change them again.
  const [dayShare, setDayShare] = useState(0);
  const nameLines = insideLines(dayShare - HABIT_STRIP);
  /**
   * Decision 60 — ONE lane plan per day for plans and repeating events
   * (routineLanes.sharedLanes): a plan and an event at the same time sit side
   * by side, never on top of each other.
   */
  const dayLanes = (dayYMD: string) => sharedLanes(dayReaches(dayYMD).map(({ id, kind, at }): KindSpan => ({ id, kind, startMin: at.from, endMin: at.to })));
  type DayReach = { id: string; kind: KindSpan['kind']; at: Reach };
  const reachesSeen = new Map<string, DayReach[]>();
  const dayReaches = (dayYMD: string): DayReach[] => {
    const seen = reachesSeen.get(dayYMD);
    if (seen) return seen;
    const things = [
      ...routineHitsOn(dayYMD).map((r) => ({ id: routineKey(r), kind: 'event' as const, a: r.occ.startMin, b: r.occ.endMin, name: eventTitleAndPlaceOf(r.h).title })),
      ...(slicesByDay.get(dayYMD) ?? []).map((sl) => ({ id: sl.task.id, kind: 'task' as const, a: sl.sliceStartMin, b: sl.sliceEndMin, name: sl.task.text })),
      // Decision 64: events from other calendars share the day's lanes too.
      ...(linkedByDay.timed.get(dayYMD) ?? []).map((x) => ({ id: linkedKey(x), kind: 'event' as const, a: x.startMin, b: x.endMin, name: x.ev.title })),
    ];
    const out: DayReach[] = things.map((t) => ({ id: t.id, kind: t.kind, at: reachOf(t.a, t.b, t.name) }));
    reachesSeen.set(dayYMD, out);
    return out;
  };
  /** What one thing on a day takes up as it is drawn. */
  const reachOn = (dayYMD: string, id: string, startMin: number, endMin: number): Reach => dayReaches(dayYMD).find((x) => x.id === id)?.at ?? { from: startMin, to: endMin, name: 'inside', thick: 0 };
  /**
   * The minutes a thing takes up as it is drawn: never less than one line of
   * text down the hours; in rows, a short one with the name beside it.
   */
  const reachOf = (startMin: number, endMin: number, name: string): Reach => (axis.rows
    ? rowReach(startMin, endMin, rowHeight, name, nameLines)
    : { from: startMin, to: Math.max(endMin, startMin + (MIN_BLOCK_PX / rowHeight) * 60), name: 'inside', thick: 0 });
  const sliceReach = (dayYMD: string) => (sl: TaskSlice): Reach => reachOn(dayYMD, sl.task.id, sl.sliceStartMin, sl.sliceEndMin);
  const routineReach = (dayYMD: string, r: { h: Habit; occ: RoutineSpan }): Reach => reachOn(dayYMD, routineKey(r), r.occ.startMin, r.occ.endMin);
  const linkedReach = (dayYMD: string, x: { link: CalendarLink; ev: LinkedEvent; startMin: number; endMin: number }): Reach => reachOn(dayYMD, linkedKey(x), x.startMin, x.endMin);
  /**
   * Owner, 2026-11-25: the starts and ends of what is on a day (plans, events,
   * other calendars' events), so a block carried or drawn near one lands on it.
   */
  const edgesOf = (dayYMD: string, exceptId: string): number[] => {
    const out: number[] = [];
    if (layers.routines) for (const r of routineHitsOn(dayYMD)) if (r.h.id !== exceptId && !r.occ.skipped) out.push(r.occ.startMin, r.occ.endMin);
    for (const sl of slicesByDay.get(dayYMD) ?? []) if (sl.task.id !== exceptId) out.push(sl.sliceStartMin, sl.sliceEndMin);
    for (const x of linkedByDay.timed.get(dayYMD) ?? []) out.push(x.startMin, x.endMin);
    return out;
  };
  /** SNAP_EDGE_PX in minutes at the zoom shown (screen px per hour). */
  // Never past half a step: in a small Calendar another block's edge must not pull a plan off the half hour.
  const edgeRangeAt = (hourScreenPx: number): number => (hourScreenPx > 0 ? Math.min(15, (SNAP_EDGE_PX * 60) / hourScreenPx, dragStepFor(hourScreenPx) / 2) : 0);
  const inLane = (r: { lane: number; lanes: number }, frac: number): boolean => frac >= r.lane / r.lanes && frac < (r.lane + 1) / r.lanes;
  /** Whether a place across the day (0..1) is in a thing's lane (`min`: a minute it is on, which says what its stack keeps free). */
  const onLane = (dayYMD: string, r: { lane: number; lanes: number }, frac: number, min: number): boolean => {
    if (!axis.rows) return inLane(r, frac);
    const at = frac * dayLanePx(dayYMD) - railPxFor(dayYMD);
    const thick = lanesPx(dayYMD, min) / r.lanes;
    return at >= r.lane * thick && at < (r.lane + 1) * thick;
  };
  const linkedOnDay = (dayYMD: string) => {
    const hits = linkedByDay.timed.get(dayYMD) ?? [];
    if (!hits.length) return [];
    const lanes = dayLanes(dayYMD);
    return hits.map((x) => { const l = lanes.get(linkedKey(x)); return { ...x, lane: l?.lane ?? 0, lanes: l?.lanes ?? 1 }; });
  };
  /** The event of another calendar under a click (exact: only in its own lane). */
  const linkedAt = (dayYMD: string, minute: number, xFrac: number, exact: boolean) => {
    const under = linkedOnDay(dayYMD).filter((r) => { const at = linkedReach(dayYMD, r); return minute >= at.from && minute < at.to; });
    const hit = under.find((r) => onLane(dayYMD, r, xFrac, r.startMin));
    return hit ?? (exact ? null : under[0] ?? null);
  };
  const routinesOnDay = (dayYMD: string): Array<{ h: Habit; occ: RoutineSpan; lane: number; lanes: number }> => {
    const hits = routineHitsOn(dayYMD);
    const lanes = dayLanes(dayYMD);
    return hits.map((r) => {
      const l = lanes.get(routineKey(r));
      return { ...r, lane: l?.lane ?? 0, lanes: l?.lanes ?? 1 };
    });
  };
  /** The routine under a click: by time, then by lane (xFrac = 0..1 across the day). */
  const routineAt = (dayYMD: string, minute: number, xFrac = 0): { h: Habit; occ: RoutineOccurrence } | null => {
    if (!layers.routines) return null;
    const under = routinesOnDay(dayYMD).filter((r) => {
      // Rows: the name beside a short event answers for it too.
      const at = axis.rows ? routineReach(dayYMD, r) : { from: r.occ.startMin, to: r.occ.endMin };
      return minute >= at.from && minute < at.to;
    });
    const hit = under.find((r) => onLane(dayYMD, r, xFrac, r.occ.startMin)) ?? under[0];
    return hit ? { h: hit.h, occ: hit.occ } : null;
  };
  const [routineMove, setRoutineMove] = useState<{ id: string; name: string; date: string; value: string; x: number; y: number } | null>(null);
  // These cards stay on what they were opened on while the canvas pans and zooms (ui/followAnchor.ts).
  const eventsRef = useRef<HTMLDivElement>(null);
  useFollowAnchor(eventsRef, !!eventsOpen, { at: eventsOpen, onGone: () => setEventsOpen(null) });
  const routineMoveRef = useRef<HTMLDivElement>(null);
  useFollowAnchor(routineMoveRef, !!routineMove, { at: routineMove && { x: routineMove.x, y: routineMove.y }, onGone: () => setRoutineMove(null) });
  // ── Decision 59 — drag a repeating event like a plan ──────────────────────
  // Drag it to another time (or another weekday), or pull its bottom / top
  // edge: the event changes for every week, not just this one (owner,
  // 2026-11-21). The bands take no pointer events (drops on the hours under
  // them must still land), so the day column finds the event under the press.
  const RT_EDGE_PX = 6;
  /** The night or nap under a place on a day. */
  const sleptAt = (dayYMD: string, p: DayPoint): SleepSpan | null => (layers.sleep ? sleepAt(sleep.spans, dayYMD, p.minute) : null);
  /** The minute and lane under the pointer, on the day it is over (`currentTarget`). */
  const pointOn = (e: ScreenPoint & { currentTarget: HTMLElement }): DayPoint =>
    dayPointAt(axis, e.currentTarget.getBoundingClientRect(), screenScale(e.currentTarget), rowHeight, e);
  const routineEdgeAt = (dayYMD: string, e: { clientX: number; clientY: number; currentTarget: HTMLElement; pointerType?: string }) => {
    const { minute, frac } = pointOn(e);
    const r = routineAt(dayYMD, minute, frac);
    if (!r || r.occ.skipped || (r.occ as RoutineSpan).spill) return null;
    const scale = screenScale(e.currentTarget);
    const at = (minute / 60) * rowHeight;
    const startPx = (r.occ.startMin / 60) * rowHeight;
    const endPx = (r.occ.endMin / 60) * rowHeight;
    // Decision 68 — a finger gets a fingertip's worth of edge (zones in grid px).
    const z = isTouchPress(e) ? edgeZonePx(true, (endPx - startPx) * scale) : null;
    const end = z ? z.bottom / scale : RT_EDGE_PX;
    const start = z ? z.top / scale : (endPx - startPx > 3 * RT_EDGE_PX ? RT_EDGE_PX - 1 : 0);
    // On the name beside a short event (rows): the event itself, not its edge.
    const mode: DragMode = at > endPx || at < startPx ? 'move' : at >= endPx - end ? 'bottom' : start > 0 && at <= startPx + start ? 'top' : 'move';
    return { r, mode };
  };
  // Decision 60 — the event under the pointer lights up like a plan does.
  // The night under the pointer shows its stages: marked on the elements
  // themselves, so pointing never draws the week again.
  const peeked = useRef<string | null>(null);
  const peekAt = (dayYMD: string | null, e?: ReactPointerEvent<HTMLElement>): void => {
    let key: string | null = null;
    if (dayYMD && e && e.pointerType === 'mouse' && layers.sleep && layers.sleepStages && !singleDay && !layers.sleepStagesWeek) {
      const slept = sleptAt(dayYMD, pointOn(e));
      key = slept?.stages ? `${slept.start}|${slept.nap ? 'nap' : 'night'}` : null;
    }
    if (key === peeked.current) return;
    peeked.current = key;
    rootRef.current?.querySelectorAll<HTMLElement>('[data-night]').forEach((n) => n.toggleAttribute('data-peek', n.dataset['night'] === key));
  };
  const [rtHover, setRtHover] = useState<string | null>(null);
  const onColumnPointerMove = (dayYMD: string, e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 0 || isCalendarDragging()) return;
    const t = e.target as HTMLElement;
    if (t.closest?.('.cal-block, .cal-habit, button')) { if (e.currentTarget.style.cursor) e.currentTarget.style.cursor = ''; if (rtHover) setRtHover(null); return; }
    const hit = layers.routines ? routineEdgeAt(dayYMD, e) : null;
    const cur = !hit ? '' : hit.mode === 'move' ? 'grab' : axis.resizeCursor;
    if (e.currentTarget.style.cursor !== cur) e.currentTarget.style.cursor = cur;
    const key = hit ? `${hit.r.h.id}@${dayYMD}` : null;
    if (key !== rtHover) setRtHover(key);
  };
  // F93 — drag to add (owner pick B): press on empty time and drag; the box
  // grows with you, and on release a small card beside it names it.
  const [drawBox, setDrawBox] = useState<{ day: string; a: number; b: number; card: null | { x: number; y: number } } | null>(null);
  const drewRef = useRef(0);
  // On a touch screen it starts after a hold (holdToDraw): the box shows at
  // once, and a hold let go without a drag opens the card for half an hour.
  const startDrawBox = (dayYMD: string, e: { currentTarget: HTMLDivElement; clientX: number; clientY: number; altKey: boolean }, touch = false): void => {
    const col = e.currentTarget;
    const rect = col.getBoundingClientRect();
    const scale = screenScale(col);
    const minAt = (p: ScreenPoint): number => Math.min(1440, dayPointAt(axis, rect, scale, rowHeight, p).minute);
    // Alt held: precise, the 5-minute step at any size (and no landing on edges, as before).
    const S = e.altKey ? DRAG_STEP_MIN : dragStepFor(rowHeight * scale);
    // An edge within a few minutes of the time now (today) lands exactly on it.
    // Minutes are counted from this day's 00:00; the day after is 1440 and up,
    // the day before below 0 (owner, 2026-11-25: "from now until 2 a.m.").
    const [yy, mo, dd0] = dayYMD.split('-').map(Number) as [number, number, number];
    const nowRel = Math.floor((Date.now() - new Date(yy, mo - 1, dd0).getTime()) / 60_000);
    // Near the time now or another block's start or end (owner, 2026-11-25), an
    // edge lands exactly on it: the nearest wins; Alt held, only the time now.
    const edges = [
      ...edgesOf(dayYMD, ''),
      ...edgesOf(addDays(dayYMD, 1), '').map((m) => m + 1440),
      ...edgesOf(addDays(dayYMD, -1), '').map((m) => m - 1440),
    ];
    const er = edgeRangeAt(rowHeight * scale);
    // Pointing at the red now line starts (or ends) exactly on it, at any zoom; it wins over a block's edge.
    const nowReach = nowReachMin((rowHeight * scale) / 60);
    const toNow = (raw: number, onGrid: number, alt = false): number => {
      if (Math.abs(raw - nowRel) <= nowReach) return nowRel;
      let best = onGrid;
      let bd = Infinity;
      if (!alt) for (const x of edges) { const dd = Math.abs(raw - x); if (dd <= er && dd < bd) { best = x; bd = dd; } }
      return best;
    };
    // Carried into the next (or the day before's) column, the box goes on there.
    const colOf = (d: string): DOMRect | null => rootRef.current?.querySelector(`[data-cal-day="${d}"]`)?.getBoundingClientRect() ?? null;
    const nextCol = colOf(addDays(dayYMD, 1));
    const prevCol = colOf(addDays(dayYMD, -1));
    const across = (r: DOMRect | null, p: ScreenPoint): number => (r ? (axis.laneOf(p) - axis.laneStart(r)) / Math.max(1, axis.laneSize(r)) : NaN);
    const on = (f: number): boolean => f >= 0 && f <= 1;
    const minAtPoint = (p: ScreenPoint): number => {
      const m = minAt(p);
      if (across(rect, p) > 1 && on(across(nextCol, p))) return 1440 + m;
      if (across(rect, p) < 0 && on(across(prevCol, p))) return m - 1440;
      return m;
    };
    const raw0 = minAt(e);
    // Time asleep is already known: no box starts on it, and one beside it stops at it.
    const a = Math.max(0, Math.min(1440 - S, toNow(raw0, Math.floor(raw0 / S) * S, e.altKey)));
    // (A start that landed on the now line starts now: it may run on.)
    const free = addableAround(layers.sleep ? sleep.spans : [], new Date(yy, mo - 1, dd0).getTime(), a === nowRel ? a : raw0, nowRel);
    if (!free) return;
    // A box that starts in the past (before the now line) stops at the now
    // line: it is always logged time (owner, 2026-11-25).
    const endCap = free.to;
    const startCap = free.from;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let moved = touch;
    let dragged = false;
    if (touch) setDrawBox({ day: dayYMD, a, b: Math.min(endCap, a + S), card: null });
    const move = (ev: PointerEvent): void => {
      if (!dragged && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
      moved = true;
      dragged = true;
      const raw = minAtPoint(ev);
      const m = toNow(raw, Math.round(raw / S) * S, ev.altKey);
      // At least 5 minutes, at most 12 hours (an event's limit); it may run into the next day.
      const b = m >= a ? Math.min(endCap, Math.max(a + S, Math.min(m, a + 720))) : Math.min(a - S, Math.max(m, a - 720, startCap));
      setDrawBox({ day: dayYMD, a, b, card: null });
    };
    const stop = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
    // The browser took the pointer (a scroll, a lost window): no card, no box.
    const cancel = (): void => { stop(); if (moved) setDrawBox(null); };
    const up = (): void => {
      stop();
      if (!moved) return;
      drewRef.current = Date.now();
      const r = col.getBoundingClientRect();
      setDrawBox((prev) => {
        // A hold let go where it started: half an hour (to the now line from the past).
        const cur = prev && touch && !dragged ? { ...prev, b: Math.min(endCap, a + 30) } : prev;
        if (!cur) return cur;
        const from = axis.timeStart(r) + (Math.max(0, Math.min(cur.a, cur.b)) / 60) * rowHeight * scale;
        const to = axis.timeStart(r) + (Math.min(1440, Math.max(cur.a, cur.b)) / 60) * rowHeight * scale;
        const box = axis.rows ? { left: from, right: to, top: r.top, bottom: r.bottom } : { left: r.left, right: r.right, top: from, bottom: to };
        return { ...cur, card: addCardSpot([box], Math.max(cur.a, cur.b) <= nowRel) };
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  const onColumnPointerDown = (dayYMD: string, e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest?.('.cal-block, .cal-habit, button')) return;
    const hit = layers.routines ? routineEdgeAt(dayYMD, e) : null;
    if (!hit) {
      // Empty time (no plan, event, habit or another calendar's event there): draw a box.
      // Recorded time is background here: a drag over it logs around it (time-log F23).
      if (layersAt(dayYMD, e as unknown as ReactMouseEvent<HTMLDivElement>).some((it) => it.kind !== 'reality')) return;
      const { minute, frac } = pointOn(e);
      if (routineAt(dayYMD, minute, frac) || linkedAt(dayYMD, minute, frac, true)) return;
      // A finger that moves scrolls the hours; a finger held still draws (holdToDraw).
      if (e.pointerType === 'touch') {
        const col = e.currentTarget;
        holdToDraw(e, (p) => startDrawBox(dayYMD, { currentTarget: col, clientX: p.clientX, clientY: p.clientY, altKey: false }, true));
        return;
      }
      startDrawBox(dayYMD, e);
      return;
    }
    const { r, mode } = hit;
    const span = r.occ as RoutineSpan;
    const len = Math.max(15, span.fullEnd - span.fullStart);
    // Decision 63 — the one engine (the same drag as a plan or a habit).
    beginCalendarDrag(e, {
      item: { kind: 'event', id: r.h.id, name: r.h.name, tone: `var(--pick-${r.h.color})`, lenMin: len, repeat: isOneTimeEvent(r.h) ? 'once' : r.h.schedule?.kind === 'weekly' ? 'weekly' : 'daily' },
      origin: { day: dayYMD, startMin: span.fullStart, endMin: span.fullStart + len },
      mode,
      home: surface,
    });
    e.stopPropagation();
    e.preventDefault();
  };
  useEffect(() => {
    if (!routineMove) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !pickerOpen()) setRoutineMove(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [routineMove]);
  // Decision 40 — "New here…" / "Edit event…": the card that makes a plan or a repeating event.
  const [eventCard, setEventCard] = useState<{ x: number; y: number; day: string; initial: EventDraft; allowOnce: boolean; editId?: string } | null>(null);
  const [eventRemind, setEventRemind] = useState<{ id: string; x: number; y: number; value: number | null } | null>(null);
  // One overlay at a time (the owner's rule): each of these, when it opens,
  // closes whatever else was open, here or anywhere in the app (menus and
  // info cards do the same themselves).
  useOneOverlay(!!taskPopup, () => setTaskPopup(null));
  useOneOverlay(!!realityPopup, () => setRealityPopup(null));
  useOneOverlay(!!layerMenu, () => setLayerMenu(null));
  useOneOverlay(!!routineMove, () => setRoutineMove(null));
  useOneOverlay(!!eventsOpen, () => setEventsOpen(null));
  useOneOverlay(!!eventRemind, () => setEventRemind(null));
  // The Calendar's header menu (in every view, Decision 63): this view's items.
  useEffect(() => {
    if (!menuRef) return undefined;
    menuRef.current = (x, y, anchor) => setCalMenu({ x, y, ...(anchor ? { anchor } : {}) });
    return () => { menuRef.current = null; };
  }, [menuRef]);
  // Asked for from the Month or Year menu: the events list opens here.
  useEffect(() => {
    const at = takeEventsListRequest();
    if (at) setEventsOpen(at);
  }, []);
  const DAY_LETTER = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const daysOf = (h: Habit): number[] => !h.schedule || h.schedule.kind === 'daily' ? [1, 2, 3, 4, 5, 6, 7] : h.schedule.kind === 'weekdays' ? [1, 2, 3, 4, 5] : [...h.schedule.days];
  // phone-web F3b — on a phone the add row waits behind a green + (a field of its own) and
  // closes after each add; elsewhere the words come from the Calendar's header field.
  const phoneAdd = usePhoneAdd();
  const [phoneAdding, setPhoneAdding] = useState(false);
  const [phoneText, setPhoneText] = useState('');
  const fromHeader = !phoneAdd;
  const calAddText = fromHeader ? (addField?.text ?? '') : phoneText;
  const setCalAddText = (t: string) => { if (fromHeader) addField?.setText(t); else setPhoneText(t); };
  const calAdding = fromHeader ? calAddText.trim() !== '' && (addField?.cardOn ?? false) : phoneAdding;
  useShellAddMark(calAdding);
  const setCalAdding = (v: boolean) => setPhoneAdding(v);
  // Decision 59 — one rule with Todo and Habits: while you type, the plan
  // card shows above the field, filled from the words; Enter adds.
  const [calOv, setCalOv] = useState<PlanOverrides>({});
  // Decision 60 — a click away hides the card (as in Todo); typing brings it back.
  const [calCardHidden, setCalCardHidden] = useState(false);
  const calDefaultDay = (): string => (weekDays.includes(todayYMD()) ? todayYMD() : weekDays[0]!);
  const calDraftOf = (raw: string): { text: string; hint: boolean; d: PlanDraft } => {
    // Events can be up to 12 h (the event card's limit).
    const q = parseQuickAdd(raw, new Date(), { maxMin: 720 });
    const fromWords: PlanDraft = { day: q.day ?? calDefaultDay(), time: q.time ?? null, lengthMin: q.durationMin ?? null, deadline: q.deadline ?? null };
    return { text: q.text || raw, hint: !!q.hint, d: effectiveDraft(fromWords, calOv) };
  };
  // Decision 62 — what the field will add: from the words, with whatever was
  // changed on its card (Once / Repeats, days, time, length).
  const [calEvOv, setCalEvOv] = useState<Partial<EventDraft>>({});
  const calEventDraft = (): { draft: EventDraft; words: EventDraft; day: string } | null => {
    const raw = calAddText.trim();
    if (!raw) return null;
    const { text, hint, d } = calDraftOf(raw);
    const day = d.day ?? calDefaultDay();
    const words: EventDraft = { name: text || raw, mode: hint ? 'repeat' : 'once', days: [isoDowOfYMD(day)], time: d.time ?? '09:00', lengthMin: d.lengthMin ?? 60 };
    return { draft: { ...words, ...calEvOv }, words, day };
  };
  const submitCalEvent = (draft: EventDraft, day: string) => {
    const name = draft.name.trim();
    if (!name) return;
    if (draft.mode === 'once' && draft.allDay) addAllDayEvent(name, day, draft.until ?? day);
    else if (draft.mode === 'once') addOneTimeEvent(name, day, draft.time, draft.lengthMin);
    else {
      if (draft.days.length === 0) return;
      const days = [...draft.days].sort() as Array<1 | 2 | 3 | 4 | 5 | 6 | 7>;
      const schedule = days.length === 7
        ? { kind: 'daily' as const, timeOfDay: draft.time, durationMin: draft.lengthMin }
        : { kind: 'weekly' as const, days, timeOfDay: draft.time, durationMin: draft.lengthMin };
      void habitMotherCommand('habit.add', { name, kind: 'routine', schedule });
    }
    setCalAddText('');
    setCalOv({});
    setCalEvOv({});
    if (phoneAdd) setCalAdding(false);
  };
  // The phone's own add row; elsewhere the header field is the anchor.
  const calFootRef = useRef<HTMLDivElement>(null);
  const calAddInputRef = useRef<HTMLInputElement>(null);
  const calAddRowRef: React.RefObject<HTMLElement> = phoneAdd ? calFootRef : (addField?.anchor ?? calFootRef);
  // Typing again brings a hidden card back.
  useEffect(() => { setCalCardHidden(false); if (!calAddText.trim()) { setCalEvOv({}); setCalOv({}); } }, [calAddText]);
  useEffect(() => {
    if (!addField) return undefined;
    addField.api.current = {
      submit: () => {
        const ev = calEventDraft();
        if (!ev) return false;
        submitCalEvent(ev.draft, ev.day);
        return true;
      },
    };
    return () => { addField.api.current = null; };
  });
  useEffect(() => {
    const ev = calAdding && !calCardHidden ? calEventDraft() : null;
    if (!ev || ev.draft.mode !== 'once' || ev.draft.allDay || !weekDays.includes(ev.day)) {
      if (calendarGhost()?.testId === 'calendar-add-ghost') setCalendarGhost(null);
      return;
    }
    const startMin = Number(ev.draft.time.slice(0, 2)) * 60 + Number(ev.draft.time.slice(3));
    const endMin = Math.min(1440, startMin + ev.draft.lengthMin);
    setCalendarGhost({ day: ev.day, startMin, endMin, name: ev.draft.name, times: ghostTimes(startMin, endMin), tone: 'var(--acid)', testId: 'calendar-add-ghost', refKind: 'event' });
  }, [calAdding, calAddText, calCardHidden, calEvOv, weekDays.join(',')]);
  useEffect(() => () => { if (calendarGhost()?.testId === 'calendar-add-ghost') setCalendarGhost(null); }, []);
  useDismissOutside(calAdding && !calCardHidden, ['[data-testid="event-card"]', '[data-testid="when-popover"]', calAddRowRef as React.RefObject<HTMLElement>], () => setCalCardHidden(true));
  const openNewAt = (dayYMD: string, minute: number, x: number, y: number) => {
    const step = dragStepFor(rowHeight * (rootRef.current ? screenScale(rootRef.current) : 1));
    const snapMin = Math.max(0, Math.min(1440 - step, Math.floor(minute / step) * step));
    const at = `${String(Math.floor(snapMin / 60)).padStart(2, '0')}:${String(snapMin % 60).padStart(2, '0')}`;
    const isoDow = ((new Date(`${dayYMD}T00:00:00`).getDay() + 6) % 7) + 1;
    setEventCard({ x, y, day: dayYMD, allowOnce: true, initial: { name: '', mode: 'once', days: [isoDow], time: at, lengthMin: 60 } });
  };
  // Decision 62 — the Calendar makes only events (once or repeating); tasks
  // come from the Todo node. "Once" is an event on that day, never a plan.
  const isoDowOfYMD = (ymd: string): 1 | 2 | 3 | 4 | 5 | 6 | 7 => (((new Date(`${ymd}T00:00:00`).getDay() + 6) % 7) + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
  const addOneTimeEvent = (name: string, day: string, time: string, lengthMin: number) => {
    void habitMotherCommand('habit.add', { name, kind: 'routine', schedule: { kind: 'weekly', days: [isoDowOfYMD(day)], timeOfDay: time, durationMin: lengthMin }, on: day });
  };
  const addAllDayEvent = (name: string, day: string, until: string) => { void habitMotherCommand('habit.add', { name, kind: 'routine', on: day, until }); };
  /** The event card for an event: Once or Repeats, as it is now. */
  const editEventCard = (h: Habit, day: string, x: number, y: number, fallbackTime: string) => {
    const once = isOneTimeEvent(h);
    setEventCard({
      x, y, day: once ? h.startsOn! : day, allowOnce: true, editId: h.id,
      initial: { ...(isAllDayEvent(h) ? { allDay: true, until: h.endsOn } : {}), name: h.name, mode: once ? 'once' : 'repeat', days: daysOf(h), time: h.schedule?.timeOfDay ?? fallbackTime, lengthMin: h.schedule?.durationMin ?? 60 },
    });
  };
  const submitEvent = (card: NonNullable<typeof eventCard>, d: EventDraft) => {
    setEventCard(null);
    if (d.mode === 'once' && d.allDay) {
      if (!card.editId) { addAllDayEvent(d.name, card.day, d.until ?? card.day); return; }
      void habitMotherCommand('habit.rename', { id: card.editId, name: d.name });
      void habitMotherCommand('routine.setAllDay', { id: card.editId, from: card.day, to: d.until ?? card.day });
      return;
    }
    if (d.mode === 'once') {
      if (!card.editId) { addOneTimeEvent(d.name, card.day, d.time, d.lengthMin); return; }
      void habitMotherCommand('habit.rename', { id: card.editId, name: d.name });
      void habitMotherCommand('habit.setSchedule', { habitId: card.editId, schedule: { kind: 'weekly', days: [isoDowOfYMD(card.day)], timeOfDay: d.time, durationMin: d.lengthMin } });
      void habitMotherCommand('routine.setOn', { id: card.editId, date: card.day });
      return;
    }
    const days = [...d.days].sort() as Array<1 | 2 | 3 | 4 | 5 | 6 | 7>;
    const schedule = days.length === 7
      ? { kind: 'daily' as const, timeOfDay: d.time, durationMin: d.lengthMin }
      : { kind: 'weekly' as const, days, timeOfDay: d.time, durationMin: d.lengthMin };
    if (card.editId) {
      void habitMotherCommand('habit.rename', { id: card.editId, name: d.name });
      // A one-time event made to repeat: no first or last day any more.
      void habitMotherCommand('routine.setOn', { id: card.editId, date: null });
      void habitMotherCommand('habit.setSchedule', { habitId: card.editId, schedule });
    } else {
      void habitMotherCommand('habit.add', { name: d.name, kind: 'routine', schedule });
    }
  };
  // ── Decision 63 — what this view does as a drop surface ───────────────────
  const hmOfMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  // The board as it is now (the landed check runs after later renders: a
  // render's own board would never show the change, and every event or
  // habit drop waited for the 1.5 s fallback).
  const habitById = (id: string): Habit | undefined => {
    for (const n of useBoardStore.getState().board?.nodes ?? []) {
      if (n.kind !== 'habit') continue;
      const h = ((n.state as { habits?: Habit[] } | null)?.habits ?? []).find((x) => x.id === id);
      if (h) return h;
    }
    return undefined;
  };
  surfaceImpl.current = {
    el: rootRef.current,
    slotAt: (x, y) => {
      const g = geom.current ?? readGeom();
      // The list (agenda): it goes after the row under the pointer.
      let after: { day: string; min: number } | null = null;
      for (const row of g.agenda) if (inBox(row.box, x, y)) after = { day: row.day, min: row.min };
      if (after) return after;
      for (const cell of g.any) if (inBox(cell.box, x, y)) return { anyTime: cell.day };
      if (g.clip && !inBox(g.clip, x, y)) return null;
      return slotInDays(axis, g.cols, g.hourPx, x, y);
    },
    // The list has no hour grid: a plan goes right after the row it is let go on.
    // Owner, 2026-11-24: 5 minutes for every move, resize and add, at any zoom
    // (15 was too coarse; with no glide the ghost then follows the pointer).
    // Owner, 2026-12-09: where 5 minutes can't be aimed at (a small Calendar) it steps by 15 or 30 (dragStepFor).
    gran: () => dragStepFor(geom.current && geom.current.hourPx > 0 ? geom.current.hourPx : rowHeight * (rootRef.current ? screenScale(rootRef.current) : 1)),
    edges: (day, exceptId) => edgesOf(day, exceptId),
    edgeRange: () => edgeRangeAt(geom.current && geom.current.hourPx > 0 ? geom.current.hourPx : rowHeight * (rootRef.current ? screenScale(rootRef.current) : 1)),
    // Set only when it changes (see pullBlock: a same-value set re-drew the week).
    hover: (slot) => { const next = slot && 'anyTime' in slot ? slot.anyTime : null; if (anyHotNow.current !== next) { anyHotNow.current = next; setAnyHot(next); } },
    // Rows mostly show part of the day, so what is carried can reach the rest of it:
    // the hours move on while it rests at their edge (over a day, not over the
    // names; only passing the edge on the way in moves nothing).
    glide: (x, y) => {
      // (The hours' box as measured for this drag: nothing is read from the page while it only passes.)
      const clip = geom.current?.clip;
      const el = gridBodyRef.current;
      const way = axis.rows && canScroll && el && clip && inBox(clip, x, y) ? atHoursEdge({ clientX: x, clientY: y }, boxRect(clip)) : 0;
      if (!el || !way) { edgeSince.current = null; return false; }
      edgeSince.current ??= Date.now();
      if (Date.now() - edgeSince.current < EDGE_REST_MS) return true;
      const before = axis.scrollPos(el);
      axis.setScrollPos(el, before + way * 9);
      return axis.scrollPos(el) !== before;
    },
    // An edge pulled: the block is not stepped back (it stretches itself).
    setCarried: (id, mode) => { setCarriedId(mode && mode !== 'move' ? null : id); if (id) setTaskPopup(null); },
    preview: (item, target, origin, mode) => {
      if (item.kind !== 'habit') { pullBlock(item, target, origin, mode); return; }
      const g = glide.current;
      if (!target || !origin) {
        if (g) { for (const el of g.els) { el.style.transition = 'none'; el.style.transform = ''; el.classList.remove('is-moving'); } requestAnimationFrame(() => { for (const el of g.els) el.style.transition = ''; }); }
        glide.current = null;
        return;
      }
      const els = g && g.id === item.id ? g.els : Array.from(rootRef.current?.querySelectorAll<HTMLElement>(`[data-habit-id="${item.id}"]`) ?? []);
      glide.current = { id: item.id, els };
      const hourPx = geom.current && geom.current.hourCss > 0 ? geom.current.hourCss : rowHeight;
      const by = ((target.startMin - origin.startMin) / 60) * hourPx;
      for (const el of els) { el.classList.add('is-moving'); el.style.transform = by ? axis.shift(by) : ''; }
    },
    commit: (item, result, origin, mode) => {
      const st = useBoardStore.getState();
      if (item.kind === 'task') {
        if ('anyTime' in result) { void putPlanOnDay(item.itemOnly ? { itemId: item.id } : { taskId: item.id }, result.anyTime); return null; }
        if ('monthDay' in result) return null;
        const iso = `${result.day}T${hmOfMin(result.startMin)}`;
        if (item.itemOnly) {
          onCommand('calendar.schedule', { itemId: item.id, scheduledFor: iso, scheduledDurationMin: item.plannedMin ?? item.lenMin });
          return null;
        }
        const node = st.board?.nodes.find((n) => n.id === item.id);
        const ts = node?.state as { plannedMin?: number; durationMin?: number } | undefined;
        const planned = item.plannedMin ?? ts?.plannedMin ?? ts?.durationMin ?? item.lenMin;
        if (origin && mode !== 'move') {
          const durN = Math.max(DRAG_STEP_MIN, result.endMin - result.startMin);
          applyTaskState(item.id, (s0) => taskSetPlannedMin(s0, { minutes: durN }));
          scheduleTaskRef.current(item.id, iso, durN);
        } else scheduleTask(item.id, iso, planned);
        return () => {
          const n = useBoardStore.getState().board?.nodes.find((x) => x.id === item.id);
          return ((n?.state as { scheduledFor?: string | null } | undefined)?.scheduledFor ?? '').slice(0, 16) === iso;
        };
      }
      // A habit from the Habit window: the swap card asks how it repeats, at that time.
      if (item.kind === 'habit' && item.choose) {
        if ('anyTime' in result || 'monthDay' in result) return null;
        const mother = st.board?.nodes.find((n) => n.kind === 'habit' && ((n.state as { habits?: Habit[] } | null)?.habits ?? []).some((x) => x.id === item.id));
        setSwapModal({
          dayYMD: result.day,
          hour: Math.floor(result.startMin / 60),
          minute: result.startMin % 60,
          habit: { habitId: item.id, habitMotherId: mother?.id ?? '', color: habitById(item.id)?.color ?? 'acid', name: item.name },
          isoDow: ymdToIsoDow(result.day),
        });
        return null;
      }
      const h = habitById(item.id);
      const sched = h?.schedule;
      if (!h || !sched || 'anyTime' in result || 'monthDay' in result) return null;
      const timeOfDay = hmOfMin(result.startMin);
      if (item.kind === 'habit') {
        void habitMotherCommand('habit.setSchedule', { habitId: h.id, schedule: { ...sched, timeOfDay } });
        return () => habitById(item.id)?.schedule?.timeOfDay === timeOfDay;
      }
      // An event: the same for every week (a one-time event moves its date).
      const durationMin = Math.max(15, result.endMin - result.startMin);
      let next = { ...sched, timeOfDay, durationMin } as typeof sched;
      const once = isOneTimeEvent(h);
      if (!once && origin && sched.kind === 'weekly' && result.day !== origin.day) {
        const fromDow = ymdToIsoDow(origin.day);
        const toDow = ymdToIsoDow(result.day);
        next = { ...sched, days: [...new Set([...sched.days.filter((d) => d !== fromDow), toDow])].sort((a, b) => a - b), timeOfDay, durationMin } as typeof sched;
      }
      // A one-off moved occurrence follows the series again.
      if (origin) { const occ = routineOccurrence(h, origin.day); if (occ?.moved) void habitMotherCommand('routine.unskip', { id: h.id, date: origin.day }); }
      void habitMotherCommand('habit.setSchedule', { habitId: h.id, schedule: next });
      if (once && h.startsOn !== result.day) void habitMotherCommand('routine.setOn', { id: h.id, date: result.day });
      return () => {
        const now = habitById(item.id);
        return !!now && now.schedule?.timeOfDay === timeOfDay && now.schedule?.durationMin === durationMin && (!once || now.startsOn === result.day);
      };
    },
  };
  // The board has what was let go: hand over before this frame is drawn.
  useLayoutEffect(() => { checkCalendarDragLanded(); }, [boardForCal]);

  const routineMenuItems = (h: Habit, occ: RoutineOccurrence | RoutineSpan, x: number, y: number): ContextMenuItem[] => {
    const hmOf = (m: number) => { const mm = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`; };
    const s0 = 'fullStart' in occ ? occ.fullStart : occ.startMin;
    const s1 = 'fullEnd' in occ ? occ.fullEnd : occ.endMin;
    const dayHint = new Date(`${occ.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
    const days = daysOf(h);
    // Owner, 2026-12-08: the event's colour, from the same palette as plans.
    const colourRow = colourMenuItem({
      value: h.color ?? null, shown: `var(--pick-${h.color ?? 'acid'})`, icon: <MenuIcon name="color" />, testId: 'menu-event-colour',
      onPick: (c) => { if (c) void habitMotherCommand('habit.setColor', { id: h.id, color: c }); },
    });
    if (isOneTimeEvent(h)) {
      return [
        { header: true, label: `${h.name} · ${hmOf(s0)}–${hmOf(s1)}${s1 > 1440 ? ' (next day)' : ''} · ${new Date(`${occ.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`, onSelect: () => {} },
        { label: 'Edit event…', icon: <MenuIcon name="rename" />, onSelect: () => editEventCard(h, occ.date, x, y, hmOf(s0)) },
        ...(easy && h.remindMin === undefined ? [] : [{ label: 'Remind me…', icon: <MenuIcon name="reminder" />, hint: h.remindMin === undefined ? 'Off' : h.remindMin === 0 ? 'at start' : `${h.remindMin} min`, onSelect: () => setEventRemind({ id: h.id, x, y, value: h.remindMin ?? null }) }]),
        colourRow,
        { label: 'Delete event', icon: <MenuIcon name="delete" />, danger: true, divider: true, onSelect: () => { void deleteRoutine(h.id); } },
      ];
    }
    return [
      { header: true, label: `${h.name} · ${hmOf(s0)}–${hmOf(s1)}${s1 > 1440 ? ' (next day)' : ''} · ${days.length === 7 ? 'every day' : days.map((n) => DAY_LETTER[n - 1]).join(' ')}`, onSelect: () => {} },
      occ.skipped
        ? { label: 'Undo skip', icon: <MenuIcon name="undo" />, hint: dayHint, onSelect: () => { void habitMotherCommand('routine.unskip', { id: h.id, date: occ.date }); } }
        : { label: 'Skip this one', icon: <MenuIcon name="skip" />, hint: dayHint, onSelect: () => { void habitMotherCommand('routine.skip', { id: h.id, date: occ.date }); } },
      // menus.md — six rows at most: this one (skip, move or back), the event
      // (edit), More, then the two ways out. The reminder and the less likely
      // of move / back sit behind More.
      // Decision 59 — moving is a drag now (the whole series); a one-off moved
      // earlier can still go back.
      ...(occ.skipped || !occ.moved ? [] : [{ label: 'Back to its usual time', icon: <MenuIcon name="undo" />, onSelect: () => { void habitMotherCommand('routine.unskip', { id: h.id, date: occ.date }); } }]),
      {
        label: 'Edit event…', icon: <MenuIcon name="rename" />,
        onSelect: () => editEventCard(h, occ.date, x, y, hmOf(s0)),
      },
      // Reminders are Advanced (owner, 2026-11-09); a reminder set earlier still shows in Easy, to turn it off.
      ...((): ContextMenuItem[] => {
        const more: ContextMenuItem[] = [
          ...(easy && h.remindMin === undefined ? [] : [{ label: 'Remind me…', icon: <MenuIcon name="reminder" />, hint: h.remindMin === undefined ? 'Off' : h.remindMin === 0 ? 'at start' : `${h.remindMin} min`, onSelect: () => setEventRemind({ id: h.id, x, y, value: h.remindMin ?? null }) }]),
        ];
        return more.length > 0 ? [{ label: 'More', icon: <MenuIcon name="more" />, children: more, onSelect: () => {} }] : [];
      })(),
      colourRow,
      { label: 'End after this day', icon: <MenuIcon name="end" />, hint: 'keeps past', divider: true, onSelect: () => { void habitMotherCommand('routine.end', { id: h.id, date: occ.date }); } },
      { label: 'Delete event', icon: <MenuIcon name="delete" />, danger: true, onSelect: () => { void deleteRoutine(h.id); } },
    ];
  };

  // Decision 60 — the committed resize gives way once the plan is drawn there.

  // Build a map from YYYY-MM-DD → TaskSlice[], splitting any task whose
  // duration crosses midnight into one slice per affected day.
  const slicesByDay = useMemo(() => {
    const map = new Map<string, TaskSlice[]>();
    const weekSet = new Set(weekDays);
    // An edge being pulled: the plan is drawn at its new times (Decision 63).
    const shown = pull && pull.kind === 'task'
      ? scheduledTasks.map((t) => (t.id === pull.id ? { ...t, startISO: `${pull.day}T${fmtMinOfDay(pull.startMin)}`, scheduledDurationMin: Math.max(1, pull.endMin - pull.startMin), timeOpen: false } : t))
      : scheduledTasks;
    for (const task of shown) {
      const startDayYMD = task.startISO.slice(0, 10);
      const [hStr, mStr] = task.startISO.slice(11, 16).split(':');
      const startMinOfDay =
        (parseInt(hStr ?? '0', 10)) * 60 + (parseInt(mStr ?? '0', 10));
      let remainingMin = Math.max(1, task.scheduledDurationMin);
      let currentDayYMD = startDayYMD;
      let sliceStart = startMinOfDay;
      let isContinuation = false;
      // Hard safety cap — a single task should never span more than 14 days.
      for (let i = 0; i < 14 && remainingMin > 0; i++) {
        const dayCapacity = 1440 - sliceStart;
        const sliceLen = Math.min(remainingMin, dayCapacity);
        const sliceEnd = sliceStart + sliceLen;
        const hasContinuation = sliceLen < remainingMin;
        if (weekSet.has(currentDayYMD)) {
          const slice: TaskSlice = {
            task,
            sliceStartMin: sliceStart,
            sliceEndMin: sliceEnd,
            isContinuation,
            hasContinuation,
          };
          const arr = map.get(currentDayYMD);
          if (arr) arr.push(slice);
          else map.set(currentDayYMD, [slice]);
        }
        remainingMin -= sliceLen;
        sliceStart = 0;
        isContinuation = true;
        currentDayYMD = addDays(currentDayYMD, 1);
      }
    }
    return map;
  }, [scheduledTasks, weekDays, pull]);

  /** Rows in a window too low for all seven days: brings a day up under the scale of hours. */
  const showRow = (dayYMD: string): void => {
    const el = gridBodyRef.current;
    const row = el?.querySelector<HTMLElement>(`[data-cal-day="${dayYMD}"]`);
    if (!axis.rows || !el || !row || el.scrollHeight <= el.clientHeight + DAYS_SLIVER) return;
    el.scrollTop = Math.max(0, row.offsetTop - ROW_SCALE_H);
  };
  // Open scrolled to where the day happens — 90 min before now when today is
  // shown, else the earliest planned block in view — instead of midnight.
  // Runs once per shown range so it never fights the user's own scrolling.
  const autoScrolledFor = useRef<string | null>(null);
  useEffect(() => {
    const el = gridBodyRef.current;
    const key = `${baseYMD}:${dayCount}:${axis.direction}`;
    if (!el || autoScrolledFor.current === key) return;
    // The hours box has a size but is not measured yet: the rows are drawn
    // from a stand-in height this once (28 px x zoom), so a scroll now lands
    // hours too late once they are sized (13:00 at 07:48 on a phone). It runs
    // again as soon as they are (rowHeight changes).
    if (!cssRows && axis.viewSize(el) > 0) return;
    autoScrolledFor.current = key;
    let target = 8 * 60;
    let found = false;
    for (const ymd of weekDays) {
      for (const sl of slicesByDay.get(ymd) ?? []) {
        if (!found || sl.sliceStartMin < target) target = sl.sliceStartMin;
        found = true;
      }
    }
    const todayYmd = todayYMD();
    if (weekDays.includes(todayYmd)) {
      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      // Today: start a little before now (what's next matters most) — except
      // in the small hours with nothing planned near now: a new user opening
      // the app at 4 am saw an empty 02:00–03:30 strip, not their day.
      const nearNow = (slicesByDay.get(todayYmd) ?? []).some((sl) => sl.sliceEndMin > nowMin - 180 && sl.sliceStartMin < nowMin + 180);
      if (nowMin >= 6 * 60 || nearNow) target = Math.max(0, nowMin - 90);
    }
    // The hour as it is drawn (sized by the browser, Decision 61).
    const hours = axis.contentSize(el) - lead - 2 * pad;
    const drawnHour = hours > 0 ? hours / rowCount : 0;
    const hourPx = drawnHour > 0 ? drawnHour : rowHeight;
    // Open on a whole hour (the last page too — the browser would stop
    // mid-hour) and never on a block cut in half: step back to its start.
    const maxHour = Math.max(0, Math.floor((axis.contentSize(el) - axis.viewSize(el)) / hourPx));
    let hour = Math.min(maxHour, Math.max(0, Math.floor((target - 20) / 60)));
    for (let moved = true; moved && hour > 0;) {
      moved = false;
      for (const ymd of weekDays) {
        for (const sl of slicesByDay.get(ymd) ?? []) {
          if (sl.sliceStartMin < hour * 60 && sl.sliceEndMin > hour * 60) { hour = Math.floor(sl.sliceStartMin / 60); moved = true; }
        }
      }
    }
    axis.setScrollPos(el, hour * hourPx);
    showRow(todayYmd);
    setGridTop(axis.scrollPos(el));
  }, [axis, baseYMD, dayCount, weekDays, slicesByDay, rowHeight, cssRows]);

  // Phone week: open with today at the left edge (beside the hours), or the
  // week's first day when today is not in it. Once per week shown, and only
  // once the days have a width (it runs again when they are measured).
  const phoneScrolledFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!phoneWeek) { phoneScrolledFor.current = null; return; }
    if (phoneScrolledFor.current === baseYMD) return;
    const day = weekDays.includes(today) ? today : weekDays[0];
    if (day && showPhoneDay(day)) phoneScrolledFor.current = baseYMD;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phoneWeek, baseYMD, weekDays, today, gridW]);

  // ── No scrolling: the hour grid shows whole-hour windows ───────────────────
  // The grid never shows a scrollbar. The wheel (and the ‹ › pager, and a
  // drag held at the top/bottom edge) flips to the previous / next window of
  // hours that fits the panel.
  const [gridTop, setGridTop] = useState(0);
  const [gridH, setGridH] = useState(0);
  useEffect(() => {
    const el = gridBodyRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const read = (): void => setGridH(Math.max(0, axis.viewSize(el) - lead));
    const ro = new ResizeObserver(read);
    ro.observe(el);
    read();
    return () => ro.disconnect();
  }, [axis, lead]);
  // Decision 58 — the hours scroll smoothly (the wheel, a trackpad, a finger);
  // the arrows glide by most of a screen.
  const flipHours = (dir: 1 | -1) => {
    const el = gridBodyRef.current;
    if (!el) return;
    const by = dir * Math.max(rowHeight, (axis.viewSize(el) - lead) * 0.8);
    if (typeof el.scrollBy === 'function') el.scrollBy(axis.scrollBy(by));
    else { axis.setScrollPos(el, axis.scrollPos(el) + by); setGridTop(axis.scrollPos(el)); }
  };
  void stepHourWindow;
  /** Whether a screen point is close to the last (1) or the first (-1) hour shown in the box `hours`; 0: neither. */
  const atHoursEdge = (p: ScreenPoint, hours: ScreenRect): 1 | -1 | 0 => {
    const at = axis.timeOf(p);
    const first = axis.timeStart(hours);
    if (!Number.isFinite(at) || axis.timeSize(hours) <= 0) return 0;
    if (at > first + axis.timeSize(hours) - 28) return 1;
    return at < first + 28 ? -1 : 0;
  };
  /** Since when what is carried rests at an edge of the hours (rows). */
  const edgeSince = useRef<number | null>(null);

  // ── Zoom gestures (Decision 58) ─────────────────────────────────────────
  // The hour under the pointer stays under the pointer while the zoom changes.
  const zoomAnchor = useRef<{ min: number; offset: number } | null>(null);
  const zoomCommit = useRef<number | null>(null);
  const liveZoomRef = useRef<number | null>(null);
  /** `at`: the pointer's place along the hours (screen px); null: the middle of what is shown. */
  const zoomTo = useCallback((next: number, at: number | null) => {
    const el = gridBodyRef.current;
    const z = Math.min(CAL_ZOOM_MAX, Math.max(zoomFloor, next));
    const cur = liveZoomRef.current ?? Math.min(CAL_ZOOM_MAX, Math.max(zoomFloor, state.zoom ?? 2));
    if (el) {
      const view = axis.viewSize(el) - lead;
      // (Rows measure the pointer in the Calendar's own px, whatever the canvas zoom.)
      const scale = axis.rows ? screenScale(el) : 1;
      const offset = at === null ? view / 2 : Math.max(0, Math.min(view, (at - axis.timeStart(el.getBoundingClientRect())) / scale - lead));
      const min = ((axis.scrollPos(el) + offset - pad) / rowFor(cur)) * 60;
      zoomAnchor.current = { min, offset };
    }
    liveZoomRef.current = z;
    // Decision 61 — smooth: the hours take the new height at once (CSS), and
    // the hour under the pointer stays put in the same frame; the week's
    // text catches up in the background.
    const a = zoomAnchor.current;
    if (el && fillRow > 0 && a) {
      const k = Math.max(1, z / ZOOM_FIT);
      el.style.setProperty('--rh', hourCss(k));
      axis.setScrollPos(el, Math.max(0, (a.min / 60) * (fillRow * k) + pad - a.offset));
      zoomAnchor.current = null;
      startTransition(() => setLiveZoom(z));
    } else setLiveZoom(z);
    if (zoomCommit.current !== null) window.clearTimeout(zoomCommit.current);
    zoomCommit.current = window.setTimeout(() => {
      zoomCommit.current = null;
      onCommand('calendar.setZoom', { zoom: Math.round(z * 20) / 20 });
    }, 320);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onCommand, state.zoom, fillRow, zoomFloor, rowCount, axis, lead]);
  // Once the saved zoom has caught up, the live one steps aside.
  useEffect(() => {
    if (liveZoom !== null && zoomCommit.current === null && Math.abs((state.zoom ?? 2) - liveZoom) < 0.06) { liveZoomRef.current = null; setLiveZoom(null); }
  }, [state.zoom, liveZoom]);
  useLayoutEffect(() => {
    const el = gridBodyRef.current;
    const a = zoomAnchor.current;
    if (!el || !a) return;
    zoomAnchor.current = null;
    axis.setScrollPos(el, Math.max(0, (a.min / 60) * rowHeight + pad - a.offset));
  }, [rowHeight]);
  useEffect(() => {
    const el = gridBodyRef.current;
    if (!el) return;
    // Pinch on a trackpad arrives as Ctrl + wheel; Ctrl/⌘ + a mouse wheel too.
    const onWheel = (e: WheelEvent): void => {
      if (!e.ctrlKey && !e.metaKey) {
        // Rows: a plain wheel moves the hours (they run sideways), unless the
        // days themselves do not fit by more than a sliver and it is theirs;
        // Shift always moves the hours.
        if (!axis.rows || e.shiftKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
        if (el.scrollHeight > el.clientHeight + DAYS_SLIVER || el.scrollWidth <= el.clientWidth + 1) return;
        e.preventDefault();
        el.scrollLeft += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const base = liveZoomRef.current ?? Math.min(CAL_ZOOM_MAX, Math.max(CAL_ZOOM_MIN, state.zoom ?? 2));
      zoomTo(base * Math.exp(-e.deltaY * 0.004), axis.timeOf(e));
    };
    // Two fingers on a touch screen.
    let pinch: { d: number; z: number } | null = null;
    const dist = (t: TouchList): number => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
    // Decision 68 (#306) — a pinch on the hours zooms the hours only: it stops
    // here, so the canvas behind (React Flow listens further up) does not zoom
    // or pan, and the browser does not zoom the page.
    const onTouchStart = (e: TouchEvent): void => {
      if (e.touches.length !== 2) return;
      pinch = { d: dist(e.touches), z: liveZoomRef.current ?? (state.zoom ?? 2) };
      e.stopPropagation();
    };
    const onTouchMove = (e: TouchEvent): void => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      e.stopPropagation();
      zoomTo(pinch.z * (dist(e.touches) / Math.max(1, pinch.d)), (axis.timeOf(e.touches[0]!) + axis.timeOf(e.touches[1]!)) / 2);
    };
    const onTouchEnd = (e: TouchEvent): void => { if (e.touches.length < 2) pinch = null; };
    // Safari's own page zoom.
    const onGesture = (e: Event): void => { e.preventDefault(); e.stopPropagation(); };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('gesturestart', onGesture, { passive: false });
    el.addEventListener('gesturechange', onGesture, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('gesturestart', onGesture);
      el.removeEventListener('gesturechange', onGesture);
    };
  }, [zoomTo, state.zoom, axis]);
  // Dragging the hours' scale along itself stretches the hours, like a ruler.
  const gutterDrag = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const from = axis.timeOf(e);
    const z0 = liveZoomRef.current ?? zoom;
    const target = e.currentTarget;
    target.setPointerCapture?.(e.pointerId);
    const move = (ev: PointerEvent): void => zoomTo(z0 * Math.exp((axis.timeOf(ev) - from) / 180), from);
    const up = (): void => { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up); };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };
  const win = hourWindow(gridTop, gridH, rowHeight, rowCount);

  // Decision 39 — the routines tour: bring this week's earliest routine into
  // the hour window (a step says "your routine is now a band").
  useEffect(() => {
    const onShow = () => {
      const el = gridBodyRef.current;
      if (!el) return;
      let first: number | null = null;
      for (const ymd of weekDays) for (const h of routinesForCal) {
        const o = routineOccurrence(h, ymd);
        if (o && (first === null || o.startMin < first)) first = o.startMin;
      }
      if (first === null) return;
      axis.setScrollPos(el, Math.max(0, Math.floor((first - 30) / 60)) * rowHeight);
      setGridTop(axis.scrollPos(el));
    };
    window.addEventListener(SHOW_ROUTINES_EVENT, onShow);
    return () => window.removeEventListener(SHOW_ROUTINES_EVENT, onShow);
  }, [weekDays, routinesForCal, rowHeight, axis]);

  // "Show on calendar" (task right-click): scroll the hour window to the
  // task and pulse its block.
  useEffect(() => {
    const onReveal = (e: Event) => {
      const det = (e as CustomEvent<{ taskId?: string; startISO?: string; itemId?: string }>).detail;
      const el = gridBodyRef.current;
      if (det?.itemId) {
        // An any-time plan: blink its chip in the ANY TIME strip.
        window.setTimeout(() => {
          const chip = document.querySelector<HTMLElement>(`[data-testid="calendar-day-only-${CSS.escape(det.itemId!)}"]`);
          if (chip) highlightElement(chip);
        }, 80);
        return;
      }
      if (!el) return;
      const start = det?.startISO ? new Date(det.startISO) : null;
      if (start && !Number.isNaN(start.getTime())) {
        axis.setScrollPos(el, Math.max(0, (start.getHours() - 1) * rowHeight));
        setGridTop(axis.scrollPos(el));
        // Rows: its day too (after the week it is in has drawn).
        if (axis.rows) window.setTimeout(() => showRow(toYMD(start)), 60);
        // Phone week: bring its day to the left edge too (after the week it is in has drawn).
        if (el.dataset['phoneWeek'] === 'true') {
          const day = toYMD(start);
          window.setTimeout(() => {
            const col = el.querySelector<HTMLElement>(`[data-cal-day="${day}"]`);
            if (col) { el.scrollLeft = col.offsetLeft; syncPhoneStrips(el.scrollLeft); }
          }, 60);
        }
      }
      // No task: just bring that hour into view (the tour opens today at now).
      if (!det?.taskId) return;
      window.setTimeout(() => {
        const block = el.querySelector<HTMLElement>(`[data-testid="task-block-${CSS.escape(det.taskId!)}"]`);
        if (!block) return;
        highlightElement(block);
      }, 80);
    };
    window.addEventListener(CALENDAR_REVEAL_EVENT, onReveal);
    return () => window.removeEventListener(CALENDAR_REVEAL_EVENT, onReveal);
  }, [rowHeight, axis]);

  // Whether any task is scheduled this week (controls empty-state hint).
  const hasTasksThisWeek = slicesByDay.size > 0;

  // Column width fallback for NowLine.
  const NOMINAL_COLUMN_WIDTH = 40;

  // ── HabitSwapModal for habit drops (ADR 0002 A1) ────────────────────────────

  // swapModal: set when a habit is dropped onto a cell; cleared on confirm/cancel.
  // Snapshots drop context at drop time because `dragend` fires after `drop`
  // and clears the habitDrag singleton — the payload must be captured here.
  const [swapModal, setSwapModal] = useState<{
    dayYMD: string;
    hour: number;
    /** The minute it was let go at (the one drag engine is exact). */
    minute?: number;
    habit: HabitDragPayload;
    isoDow: IsoDow;
  } | null>(null);

  // Resolve the habit record and mother-node index for the HabitSwapModal header.
  // Reads directly from store state — no re-render subscription needed since
  // the modal is only mounted momentarily after a drop.
  function resolveHabitMeta(
    habitId: string,
    habitMotherId: string,
  ): { habitRecord: Habit | null; habitIndex: number } {
    const board = useBoardStore.getState().board;
    if (!board) return { habitRecord: null, habitIndex: 0 };
    const motherNode = board.nodes.find((n) => n.id === habitMotherId);
    if (!motherNode || motherNode.kind !== 'habit') return { habitRecord: null, habitIndex: 0 };
    const habitState = motherNode.state as { habits?: Habit[] };
    const habits = habitState.habits ?? [];
    const idx = habits.findIndex((h) => h.id === habitId);
    return {
      habitRecord: idx >= 0 ? (habits[idx] ?? null) : null,
      habitIndex: idx,
    };
  }

  // ── Overlap disambiguation (#6 / #7) ────────────────────────────────────────
  // A right-click on a day column enumerates EVERY layer under the cursor —
  // scheduled task blocks AND tracked-reality (pomo) segments — into a single
  // picker. This solves both "let me click a pomo section for its info" (#6)
  // and "a task and a pomo section overlap, how do I select one" (#7) with one
  // interaction, instead of fighting z-index. Left-click on a task block keeps
  // its existing direct-open behaviour.
  function layersAt(dayYMD: string, e: ReactMouseEvent<HTMLDivElement>): LayerItem[] {
    const { minute, lanePx } = pointOn(e);

    const items: LayerItem[] = [];
    // Task slices covering this minute — and, when they clash, every plan of
    // that clash (all that overlap them, directly or through another), so a
    // short plan beside the click (a "TS" chip) is listed too, in time order.
    const daySlices = slicesByDay.get(dayYMD) ?? [];
    const hit = new Set(daySlices.filter((sl) => minute >= sl.sliceStartMin && minute < sl.sliceEndMin));
    for (let grew = hit.size > 0; grew;) {
      grew = false;
      for (const sl of daySlices) {
        if (hit.has(sl)) continue;
        if ([...hit].some((h) => sl.sliceStartMin < h.sliceEndMin && h.sliceStartMin < sl.sliceEndMin)) { hit.add(sl); grew = true; }
      }
    }
    for (const slice of [...hit].sort((x, y) => x.sliceStartMin - y.sliceStartMin)) {
      items.push({ kind: 'task', task: slice.task });
    }
    // Tracked-reality segments covering this minute on this day — only when the
    // click is on the thin line itself (a few px of slack), never anywhere in
    // the day at that time (owner, 2026-11-09).
    const SLACK = 3;
    // Decision 59 — only the line itself (3 px either side) answers: a plan
    // beside it keeps its own click (it stops the click before it gets here).
    const onLine = layers.recorded && lanePx >= trackLeft - SLACK && lanePx <= trackLeft + trackW + SLACK;
    if (onLine) for (const seg of realityByDay.get(dayYMD) ?? []) {
      if (minute >= seg.startMin && minute < seg.endMin) {
        items.push({ kind: 'reality', seg });
      }
    }
    return items;
  }

  function handleColumnContextMenu(dayYMD: string, e: ReactMouseEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    // Decision 60 — a menu never opens over a card.
    setInfoPopup(null);
    setTaskPopup(null);
    const items = layersAt(dayYMD, e);
    // #207 F7b — empty time: offer to log time that wasn't recorded.
    if (items.length === 0) {
      const { minute, frac } = pointOn(e);
      // Decision 64: an event from another calendar has nothing to edit here, so its card.
      const lk = linkedAt(dayYMD, minute, frac, true);
      if (lk) { setLinkedInfo({ link: lk.link, ev: lk.ev, x: e.clientX, y: e.clientY }); return; }
      const [yy, mm, dd] = dayYMD.split('-').map(Number) as [number, number, number];
      const clickMs = new Date(yy, mm - 1, dd, 0, Math.floor(minute)).getTime();
      const x = e.clientX;
      const y = e.clientY;
      const future = clickMs > Date.now();
      const r = routineAt(dayYMD, minute, frac);
      const step = dragStepFor(rowHeight * (rootRef.current ? screenScale(rootRef.current) : 1));
    const snapMin = Math.max(0, Math.min(1440 - step, Math.floor(minute / step) * step));
      const at = `${String(Math.floor(snapMin / 60)).padStart(2, '0')}:${String(snapMin % 60).padStart(2, '0')}`;
      const isoDow = ((new Date(yy, mm - 1, dd).getDay() + 6) % 7) + 1;
      const slept = r ? null : sleptAt(dayYMD, pointOn(e));
      setCtxMenu({
        x, y,
        items: [
          ...(r ? routineMenuItems(r.h, r.occ, x, y) : []),
          ...(slept ? sleepMenuItems(slept, layers.sleepStages, () => sleepCard.current?.open(slept, x, y)) : []),
          // Empty time: the menu says which time it is about.
          ...(!r && !slept ? [{ label: at, sub: new Date(yy, mm - 1, dd).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), header: true, onSelect: () => {} }] : []),
          {
            label: 'New here…',
            icon: <MenuIcon name="plus" />,
            ...(r || slept ? { hint: at, divider: true } : {}),
            onSelect: () => setEventCard({ x, y, day: dayYMD, allowOnce: true, initial: { name: '', mode: 'once', days: [isoDow], time: at, lengthMin: 60 } }),
          },
          {
            label: slept ? 'Log time here… (you were asleep)' : future ? 'Log time here… (only past time)' : 'Log time here…',
            icon: <MenuIcon name="when" />,
            disabled: future || !!slept,
            onSelect: () => openLogTime({ ...logTimeDefaults(clickMs), x, y }),
          },
        ],
      });
      return;
    }

    // Single hit → its right-click menu directly, no picker noise.
    if (items.length === 1) {
      openItemMenu(items[0]!, e.clientX, e.clientY);
      return;
    }
    setLayerMenu({ x: e.clientX, y: e.clientY, items, open: 'menu' });
  }

  // #203 — a LEFT click on a recorded (pomo) span opens its details popup.
  // The bands take no pointer events (F16), so the column hit-tests. A task
  // block stops its own click, so only reality spans are hit here; several
  // overlapping spans open the picker, which then opens the details.
  function handleColumnClick(dayYMD: string, e: ReactMouseEvent<HTMLDivElement>) {
    // The click that ends a drag-to-add is not a click on the hours.
    if (Date.now() - drewRef.current < 400) return;
    const items = layersAt(dayYMD, e).filter((it) => it.kind === 'reality');
    if (items.length === 0) {
      // Decision 39 — a click on a routine band: skip, move or end it.
      const { minute, frac } = pointOn(e);
      // Decision 64: an event from another calendar opens its card (read-only).
      const lk = linkedAt(dayYMD, minute, frac, true);
      if (lk) { setLinkedInfo({ link: lk.link, ev: lk.ev, x: e.clientX, y: e.clientY }); return; }
      const r = routineAt(dayYMD, minute, frac);
      if (r) {
        const [yy, mo, dd] = r.occ.date.split('-').map(Number) as [number, number, number];
        const base = new Date(yy, mo - 1, dd).getTime();
        const span = r.occ as RoutineSpan;
        setInfoPopup({
          taskId: `habit-${r.h.id}`, x: e.clientX, y: e.clientY,
          startMs: base + span.fullStart * 60_000, endMs: base + span.fullEnd * 60_000,
          routine: { h: r.h, date: r.occ.date, startMin: span.fullStart, endMin: span.fullEnd },
        });
        return;
      }
      const slept = sleptAt(dayYMD, pointOn(e));
      if (slept) {
        // At once (owner: "a huge latency"): a double-click adds there, and closes it again.
        if (e.detail < 2) sleepCard.current?.open(slept, e.clientX, e.clientY);
        return;
      }
      // A single click on empty hours does nothing: it got in the way of
      // moving and selecting. Adding is a double-click (or + / right-click).
      return;
    }
    if (items.length === 1) {
      openItemDetails(items[0]!, e.clientX, e.clientY);
      return;
    }
    setLayerMenu({ x: e.clientX, y: e.clientY, items, open: 'details' });
  }

  /** Double-click on empty hours: add a plan or a repeating event there. */
  function handleColumnDoubleClick(dayYMD: string, e: ReactMouseEvent<HTMLDivElement>) {
    // A double-click on anything drawn there (a habit, a plan, an event) is not "add here".
    sleepCard.current?.close();
    if ((e.target as HTMLElement).closest?.('.cal-habit, .cal-block, button')) return;
    if (layersAt(dayYMD, e).length > 0) return;
    const { minute, frac } = pointOn(e);
    if (routineAt(dayYMD, minute, frac)) return;
    if (linkedAt(dayYMD, minute, frac, true)) return;
    openNewAt(dayYMD, minute, e.clientX, e.clientY);
  }

  // ── Task block renderer ─────────────────────────────────────────────────────

  /** Room kept at a day's left for its recorded-time track — only on days
   *  that draw one (recorded time that day, or today with the Recorded layer
   *  on); elsewhere plans start 4 px from the day line, like the right side. */
  // Decision 59 — the recorded-time line is back (the owner disliked only its
  // moving stripes and the wide gaps), slimmer and closer to the plans.
  function railPxFor(dayYMD: string): number {
    const hasTrack = layers.recorded && ((realityByDay.get(dayYMD)?.length ?? 0) > 0 || dayYMD === toYMD(new Date()));
    return hasTrack ? RAIL_PX(singleDay, tinyDays) : 3;
  }

  useLayoutEffect(() => {
    const root = gridBodyRef.current;
    if (!axis.rows || !root) return undefined;
    const days = Array.from(root.querySelectorAll<HTMLElement>('[data-cal-day]'));
    const read = (): void => setRowPx((prev) => {
      const next = new Map(days.map((el) => [el.dataset['calDay']!, el.clientHeight] as const));
      return next.size === prev.size && [...next].every(([d, h]) => prev.get(d) === h) ? prev : next;
    });
    const share = (): void => setDayShare(Math.max(0, (root.clientHeight - ROW_SCALE_H) / Math.max(1, days.length)));
    read();
    share();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { read(); share(); });
    ro.observe(root);
    for (const el of days) ro.observe(el);
    return () => ro.disconnect();
  }, [axis, weekDays]);

  /** One day's habits on its own time line; in rows they stand on the day's bottom line, over the plans. */
  function habitsOn(dayYMD: string): ScheduledHabit[] {
    return layers.habits ? scheduledHabits.filter((h) => habitScheduledOnDow(h.schedule, ymdToIsoDow(dayYMD))) : [];
  }
  function habitSpots(dayYMD: string): { lane: Map<string, number>; lanes: number } {
    return placeHabits(habitsOn(dayYMD).map((h) => {
      const [hh, mm] = h.schedule.timeOfDay.split(':').map(Number);
      return { id: h.id, startMin: (hh ?? 0) * 60 + (mm ?? 0) };
    }), rowHeight);
  }
  function habitStripOf(dayYMD: string): number {
    return axis.rows ? habitSpots(dayYMD).lanes * HABIT_STRIP : 0;
  }
  /** How thick a day is across its hours (px): a column's width, a row's height. */
  function dayLanePx(dayYMD: string): number {
    return axis.rows ? rowPx.get(dayYMD) || 80 : colPxNow;
  }
  /** Rows: a day's stacks, and what each keeps free at the day's bottom for a habit (rowsLayout.ts). One render asks often. */
  const stacksSeen = new Map<string, Stack[]>();
  function stacksOn(dayYMD: string): Stack[] {
    const seen = stacksSeen.get(dayYMD);
    if (seen) return seen;
    const lanes = dayLanes(dayYMD);
    const min = (px: number): number => (px / rowHeight) * 60;
    const pills = habitsOn(dayYMD).map((h) => {
      const [hh, mm] = h.schedule.timeOfDay.split(':').map(Number);
      const at = (hh ?? 0) * 60 + (mm ?? 0) - min(HABIT_PX / 2);
      return { from: at, to: at + min(HABIT_PX) };
    });
    const out = stacksOf(dayReaches(dayYMD).map((x) => ({ from: x.at.from, to: x.at.to, lanes: lanes.get(x.id)?.lanes ?? 1 })), pills, dayLanePx(dayYMD) - railPxFor(dayYMD), habitStripOf(dayYMD));
    stacksSeen.set(dayYMD, out);
    return out;
  }
  /** Rows: what is kept free at the day's bottom under what is there at a minute. */
  const keepAt = (dayYMD: string, min: number | undefined): number => (min === undefined ? 0 : stacksOn(dayYMD).find((g) => min >= g.from && min < g.to)?.keep ?? 0);
  /** Rows: what the lanes at a minute take together (px). */
  const lanesPx = (dayYMD: string, min: number): number => Math.max(0, dayLanePx(dayYMD) - railPxFor(dayYMD) - keepAt(dayYMD, min));
  /** Rows: the least height that keeps every lane readable. */
  function dayMinPx(dayYMD: string): number {
    const lanes = dayLanes(dayYMD);
    const plans = Math.max(MIN_ROW_PLANS, ...dayReaches(dayYMD).map((x) => (lanes.get(x.id)?.lanes ?? 1) * x.at.thick));
    return railPxFor(dayYMD) + habitStripOf(dayYMD) + plans;
  }
  /**
   * Where a thing lies across its day, as CSS: in columns a share of the width
   * past the recorded line (`from`..`to` of 0..1, less the gaps at its sides);
   * in rows the same share of the height, less what its stack keeps for a
   * habit (`min`: a minute it is on).
   */
  function laneCss(dayYMD: string, at: { lane: number; lanes: number; span?: number; min?: number }, gap: { start: number; end: number }): React.CSSProperties {
    const rail = `${railPxFor(dayYMD)}px`;
    const { lane, lanes, span = 1 } = at;
    const keep = axis.rows ? keepAt(dayYMD, at.min) : 0;
    if (!keep) {
      const room = `(100% - ${rail})`;
      return axis.lane(`calc(${rail} + ${room} * ${lane / lanes} + ${gap.start}px)`, `calc(${room} * ${(lanes - lane - span) / lanes} + ${gap.end}px)`);
    }
    const room = `(100% - ${rail} - ${keep}px)`;
    return axis.lane(`calc(${rail} + ${room} * ${lane / lanes} + ${gap.start}px)`, `calc(${keep}px + ${room} * ${(lanes - lane - span) / lanes} + ${gap.end}px)`);
  }
  /** An event's: as `laneCss`, by its width in columns. */
  function eventLaneCss(dayYMD: string, at: { lane: number; lanes: number; min: number }): React.CSSProperties {
    if (axis.rows) return laneCss(dayYMD, at, { start: 2, end: 2 });
    const rail = `${railPxFor(dayYMD)}px`;
    return axis.laneSized(`calc(${rail} + (100% - ${rail}) * ${at.lane / at.lanes} + 2px)`, `calc((100% - ${rail}) / ${at.lanes} - 4px)`);
  }
  /** How thick a thing is drawn across its day (px), from its share of the lanes. */
  function drawnLanePx(dayYMD: string, lanes: number, span: number, min: number): number {
    if (!axis.rows) return ((dayLanePx(dayYMD) - railPxFor(dayYMD)) * span) / lanes;
    return (lanesPx(dayYMD, min) * span) / lanes;
  }
  /** A block as it is drawn (px), from how long it lasts and its share of the day. */
  function drawnBox(dayYMD: string, minutes: number, lanes: number, min: number): { width: number; height: number } {
    // (Rows: the text stands across the day, so the room kept between lanes comes off here.)
    return axis.box((minutes / 60) * rowHeight, drawnLanePx(dayYMD, lanes, 1, min) - (axis.rows ? 2 : 0));
  }

  /** Of a drawn box, the side that lies across the day. */
  const laneOfBox = (width: number, height: number): number => axis.laneSize({ width, height });

  function renderTaskBlocks(dayYMD: string) {
    const slices = slicesByDay.get(dayYMD);
    const dayRailPx = railPxFor(dayYMD);
    if (!slices || slices.length === 0) return null;

    const rawLayout = computeColumnLayout(slices, sliceReach(dayYMD));
    const shades = neighbourShades(slices.map((sl) => ({ id: sl.task.id, start: sl.sliceStartMin, end: sl.sliceEndMin, tone: toneVarForTask(sl.task.id) })), 10);

    // Readable parallel tasks: names only where lanes are READABLE_LANE_PX wide.
    // A clash narrower than that is slim letter bars (F28) — every plan still
    // its own block at its own time, nothing hidden behind a count.
    const colPxAll = colPxNow;
    const railNumAll = dayRailPx;
    const dayLayout = axis.rows
      // Rows: lanes lie under each other, so a name always has its line; a full day grows instead.
      ? layoutDayBlocks(slices.map((sl) => { const at = sliceReach(dayYMD)(sl); return { id: sl.task.id, startMin: at.from, endMin: at.to, slice: sl }; }), rawLayout, Number.MAX_SAFE_INTEGER, 1, Number.MAX_SAFE_INTEGER)
      : layoutDayBlocks(
        slices.map((sl) => ({ id: sl.task.id, startMin: sl.sliceStartMin, endMin: sl.sliceEndMin, slice: sl })),
        rawLayout,
        colPxAll - railNumAll,
        READABLE_LANE_PX,
        singleDay ? LANE_CAP.day : LANE_CAP.week,
        (MIN_BLOCK_PX / rowHeight) * 60,
      );
    const colLayout = dayLayout.placements;
    // Decision 60 — a plan that overlaps a repeating event takes its lane from
    // the day's one shared plan (no letter bar: the event is beside it).
    const shared = dayLanes(dayYMD);
    for (const sl of slices) {
      const l = shared.get(sl.task.id);
      if (!l?.mixed) continue;
      colLayout.set(sl.task.id, { colIndex: l.lane, colCount: l.lanes, span: 1 });
      dayLayout.lettered.delete(sl.task.id);
    }
    dayLayout.clashes = dayLayout.clashes.filter((cg) => !cg.slices.some((x) => shared.get(x.slice.task.id)?.mixed));
    // F28 — a clash too narrow for names: every plan stays its own slim bar at
    // its real time, named by a letter. A clash still ahead gets a Line up tab,
    // placed above it (or below) only where it covers nothing.
    const letterOf = new Map<string, string>();
    const lineUpTabs: ReactNode[] = [];
    const isoDowT = ymdToIsoDow(dayYMD);
    const habitMins = layers.habits
      ? scheduledHabits.filter((h) => habitScheduledOnDow(h.schedule, isoDowT)).map((h) => {
          const [hh, mm] = h.schedule.timeOfDay.split(':');
          return parseInt(hh ?? '0', 10) * 60 + parseInt(mm ?? '0', 10);
        })
      : [];
    for (const cg of dayLayout.clashes) {
      const g = cg.slices.map((x) => x.slice);
      const labels = clashLabels(g.map((x) => x.task.text));
      g.forEach((x, i) => letterOf.set(x.task.id, labels[i]!));
      // Decision 60 — no "Fix overlap" tab: plans that overlap stay as you put them (owner, 2026-11-21).
    }

    const blocks = slices.map((slice) => {
      const { task, sliceStartMin, sliceEndMin, isContinuation, hasContinuation } = slice;

      const effStartMin = sliceStartMin;
      const effLenMin = Math.max(1, sliceEndMin - sliceStartMin);
      // Decision 63 — carried (moved or resized): it steps back, the ghost shows where.
      const carried = carriedId === task.id;

      // Convert minutes-from-midnight to grid-row offsets (rowHeight per hour).
      const sliceLen = effLenMin;
      const minTimePx = axis.rows ? ROW_MIN_BLOCK : MIN_BLOCK_PX;
      const timePx = Math.max(minTimePx, (sliceLen / 60) * rowHeight);
      // Resize handles only on a self-contained head block (no cross-midnight).
      const resizable = !isContinuation && !hasContinuation;
      // The edge zone: 7 screen px, never more than a third of a short block.
      const edgeAt = (e: ReactMouseEvent<HTMLDivElement>): 'top' | 'bottom' | null => {
        const r = e.currentTarget.getBoundingClientRect();
        const len = axis.timeSize(r);
        const zone = Math.min(7, len / 3);
        const edge = blockEdgeAt(axis, r, { end: zone, start: len >= 18 ? zone : 0 }, e);
        return edge === 'end' ? 'bottom' : edge === 'start' ? 'top' : null;
      };

      // Side-by-side layout inside the plan area (right of the reality rail):
      // equal columns per overlap cluster, widened over free columns.
      const { colIndex, colCount, span } = colLayout.get(task.id) ?? { colIndex: 0, colCount: 1, span: 1 };

      // Gray out if done OR if the WHOLE scheduled task has finished (not just
      // this slice — a multi-day task should not gray out the morning slice
      // while it's still running in the evening of the prior day).
      const scheduledEndMs =
        new Date(task.startISO).getTime() + task.scheduledDurationMin * 60_000;
      const isPast = scheduledEndMs <= nowMs;
      // #171 — completed and overrun must read differently. Done tasks get a
      // ✓ badge (and the grey treatment); overrun = scheduled time elapsed but
      // never marked done, which stays greyed-only with no checkmark.
      // Plan vs reality: done (✓), missed (planned time passed, still open)
      // and overrun (more tracked than planned) each read differently.
      const isDone = task.done;
      const isMissed = isPast && !task.done;
      const isGrayed = isDone;
      const trackedMin = (trackedByTask.get(task.id) ?? 0) / 60;
      // A done task shows its time neutrally ("took X"), never as an overrun (C11).
      const overrunMin = task.done ? 0 : Math.round(trackedMin - task.plannedMin);
      // Decision 39 — a plan on top of a routine says so (F6).
      const overlapRoutines = layers.routines
        ? routinesForCal.filter((r) => routineSpansOn(r, dayYMD).some((o) => !o.skipped && o.startMin < slice.sliceEndMin && slice.sliceStartMin < o.endMin)).map((r) => r.name)
        : [];
      // Labels show the task's real start/end, not this day's slice edges
      // (a 22:30–01:00 block must not read "22:30–00:00").
      const taskStartDate = new Date(task.startISO);
      const blockStartMin = taskStartDate.getHours() * 60 + taskStartDate.getMinutes();
      const blockEndMin = blockStartMin + task.scheduledDurationMin;
      // #207 storyboard B — when real work on this task began vs the plan:
      // the first work span tagged with it that touches the planned window
      // (±3h) on the plan's day. |delta| < 5 min reads as on time.
      const planStartMs = taskStartDate.getTime();
      let firstWorkMs: number | null = null;
      for (const seg of realityByDay.get(dayYMD) ?? []) {
        if (seg.kind !== 'work' || seg.taskId !== task.id) continue;
        if (Math.abs(seg.startMs - planStartMs) > 3 * 3_600_000) continue;
        if (firstWorkMs === null || seg.startMs < firstWorkMs) firstWorkMs = seg.startMs;
      }
      const startDeltaMin = firstWorkMs === null ? null : Math.round((firstWorkMs - planStartMs) / 60_000);
      const startNote = startDeltaMin === null || task.timeOpen || Math.abs(startDeltaMin) < 5
        ? (startDeltaMin === null || task.timeOpen ? '' : ' · on time')
        : ` · started ${fmtDur(Math.abs(startDeltaMin))} ${startDeltaMin > 0 ? 'late' : 'early'}`;

      // Decision 63 — the one engine: a press on the block moves it; on its
      // top or bottom edge, that edge moves.
      const startBlockDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
        if (e.button !== 0 || isContinuation) return;
        const r = e.currentTarget.getBoundingClientRect();
        // Decision 68 — a finger gets a fingertip's worth of edge (a short block: its lower half).
        const zone = edgeZonePx(isTouchPress(e), axis.timeSize(r));
        const edge = resizable ? blockEdgeAt(axis, r, { start: zone.top, end: zone.bottom }, e) : null;
        const mode: DragMode = edge === 'end' ? 'bottom' : edge === 'start' ? 'top' : 'move';
        if (mode !== 'move') { e.preventDefault(); e.stopPropagation(); }
        beginCalendarDrag(e, {
          item: { kind: 'task', id: task.id, name: task.text, tone: taskTone, lenMin: Math.max(1, sliceEndMin - sliceStartMin), plannedMin: task.plannedMin },
          origin: { day: dayYMD, startMin: sliceStartMin, endMin: sliceEndMin },
          mode,
          home: surface,
          // Let go elsewhere in the app: it comes off the Calendar.
          onOutside: (it) => { void unscheduleTask(it.id); },
        });
      };

      const handleBlockClick = (e: ReactMouseEvent<HTMLDivElement>) => {
        e.stopPropagation();
        openTaskInfo(task, e.clientX, e.clientY);
      };

      // Visual cue: continuation slices are clipped flat on the top edge,
      // slices that continue past midnight are clipped flat on the bottom.
      const borderRadius = axis.corners(isContinuation ? 0 : 4, hasContinuation ? 0 : 4);

      // Decision 28 §6 — break tail sub-region.
      // Render only when kind==='focus' AND breakdown.breakMin > 0.
      // §8: zero-breakMin → no DOM (not even a zero-height node, which would
      // produce a visible 1px hairline from the border).
      const breakdown = task.breakdown;
      const showTail =
        task.kind === 'focus' &&
        breakdown !== null &&
        breakdown.breakMin > 0 &&
        breakdown.effectiveMin > 0;

      // Per-task tone — shared palette with Clock + Todo so users can link
      // the same task visually across surfaces.
      const taskTone = toneVarForTask(task.id);
      // Beside a plan of the same colour it takes a stronger or a softer tint of it.
      const wash = [24, 38, 13][shades.get(task.id) ?? 0]!;
      // How much text fits: measured column width × this block's lanes.
      // Unmeasured (tests / first paint) counts as roomy.
      const lanePx = drawnLanePx(dayYMD, colCount, span, effStartMin) - 3;
      // The gap to the next block is at the end of its time: `blockH` takes it
      // off a column's height below, a row's width has it off here.
      const { width: widthPx, height: heightPx } = axis.rows
        ? axis.box(timePx - BLOCK_GAP, lanePx + BLOCK_GAP)
        : axis.box(timePx, lanePx);
      // Text is never rotated: a lane too narrow for a title is a plain bar
      // (its name is in the tooltip); short blocks show the title on one line.
      // F28 — a plan in a clash too narrow for names is a slim bar with its
      // letter (the name is in the tooltip and the popup).
      // A block alone but too narrow for a readable name (the Station week)
      // follows the same rule: its first character, not "O…".
      // F31 — a block alone in a column too narrow for a one-line name (the
      // Station week) wraps its name down the block in small type: whole
      // lines only, words first, a long word where it must. It falls back to
      // the first character only when not even three letters fit across.
      const blockH = Math.max(MIN_BLOCK_PX, heightPx - BLOCK_GAP);
      // Rows: a block too short for its name has it beside it, in the room the lane plan kept free.
      const namePlace = sliceReach(dayYMD)(slice).name;
      const wrapCols = Math.floor((widthPx - 4) / WRAP_CH_PX);
      const wrapLines = Math.floor((blockH - 3) / WRAP_LINE_PX);
      const wrap = axis.rows ? namePlace === 'inside' && smallName(task.text, widthPx, blockH)
        : !letterOf.has(task.id) && widthPx < MIN_LANE_PX && wrapCols >= 3 && wrapLines >= 1;
      const letter = namePlace !== 'inside' ? undefined : letterOf.get(task.id) ?? (widthPx < MIN_LANE_PX && !wrap ? clashLabels([task.text])[0] : undefined);
      const detail: 'none' | 'beside' | 'wrap' | 'letter' | 'title' | 'full' =
        namePlace !== 'inside' ? 'beside'
        : wrap ? 'wrap'
        : letter !== undefined ? 'letter'
        // Decision 61 — a short or slim plan still says what it is (one small line); only a sliver is bare.
        : heightPx < 9 || widthPx < 16 ? 'none'
        // Decision 60 — the same look at every width (the owner's pick): a tall
        // block shows its name and, small, its time; only a short one centres its name.
        : heightPx < 40 || widthPx < 44 ? 'title' : 'full';
      const textual = detail === 'title' || detail === 'full';
      // The letter shows when it fits the bar; the tick under it when there is room.
      // A name too wide for the bar stands its letters one above the other
      // (never rotated) when the bar is tall enough; 11px mono is ~6.6px a letter.
      const letterRow = letter !== undefined && blockH >= 12 && widthPx >= letter.length * 6.6 + 3;
      const letterStack = letter !== undefined && !letterRow && letter.length > 1 && widthPx >= 7 && blockH >= letter.length * 11 + 2;
      const letterFits = letterRow || letterStack;
      const tickFits = letterFits && blockH >= (letterStack ? letter.length * 11 + 18 : 34) && widthPx >= 12;
      // Whole lines the time row may use under the title (never a sliver of a
      // wrapped piece): the title's lines are over-estimated (7.2 px a letter,
      // room kept for the corner badge), so the row never claims space it lacks.
      const titleInner = widthPx - 2 * BLOCK_TEXT_INSET - 20;
      // Decision 55 — a tall block gives a long name all the lines it needs
      // (it used to stop at two), keeping one line for the time under it.
      const titleNeeded = Math.max(1, Math.ceil((task.text.length * 7.8) / Math.max(1, titleInner)));
      const titleLinesEst = blockH >= 48 ? Math.max(1, Math.min(titleNeeded, Math.floor((blockH - 6 - 14) / 15.6))) : 1;
      const timeRowLines = Math.max(1, Math.min(2, Math.floor((blockH - 6 - titleLinesEst * 15.6) / 14)));
      const titleClamp = detail === 'full' ? Math.max(2, titleLinesEst) : Math.max(2, Math.floor((blockH - 4) / 15));
      // A short bar centres its letter; a tall one keeps it at the top, tick below.
      const letterTop = blockH >= (letterStack ? letter.length * 11 + 14 : 30);

      return (
        <div
          key={`${task.id}-${isContinuation ? 'cont' : 'head'}`}
          data-testid={`task-block-${task.id}${isContinuation ? '-cont' : ''}`}
          data-lane={`${colIndex}/${colCount}`}
          onPointerDown={startBlockDrag}
          onClick={handleBlockClick}
          // Decision 59 — the top and bottom edges are found in SCREEN pixels
          // on the block itself, so they sit exactly on its drawn edge at any
          // canvas zoom (the fixed 6 px strips shrank to 2 px zoomed out).
          onMouseMove={resizable ? (e) => {
            if (isCalendarDragging()) return;
            const edge = edgeAt(e);
            const cur = edge ? axis.resizeCursor : '';
            if (e.currentTarget.style.cursor !== cur) e.currentTarget.style.cursor = cur;
          } : undefined}
          data-time-open={task.timeOpen ? 'true' : undefined}
          data-plan-state={isDone ? 'done' : isMissed ? 'missed' : 'planned'}
          title={
            `${task.text} · ${fmtMinOfDay(blockStartMin)}–${fmtMinOfDay(blockEndMin)} · plan ${fmtDur(task.plannedMin)}` +
            (trackedMin > 0 ? ` · tracked ${fmtDur(trackedMin)}` : '') +
            (overrunMin > 0 ? ` (${fmtDur(overrunMin)} over plan)` : '') +
            (overlapRoutines.length ? ` · overlaps ${overlapRoutines.join(', ')}` : '') +
            (isMissed ? ' · missed' : '') +

            (isContinuation ? ' (continued from previous day)' : '')
          }
          className={`cal-block${carried ? ' is-carried' : ''}`}
          style={{
            position: 'absolute',
            // A fixed gap between stacked blocks so back-to-back tasks never
            // read as one slab.
            // On its start line (the owner: centred on the line); the gap is at the bottom.
            ...axis.time(rh(effStartMin / 60), rhMax(minTimePx, sliceLen / 60, -BLOCK_GAP)),
            // The tracked-time rail keeps the left edge; plans fill the rest.
            // Letter bars sit 1 px apart on each side (a 2 px gap) so narrow
            // lanes keep their width; named blocks keep the roomier inset.
            ...laneCss(dayYMD, { lane: colIndex, lanes: colCount, span, min: effStartMin }, detail === 'letter' ? { start: 1, end: 1 } : { start: 2, end: 3 }),
            // Its colour, for themes that draw blocks their own way (themes-2026.css).
            ['--tone' as string]: taskTone,
            // Calm by default: a tinted card with a solid colour edge. Done
            // fades; missed is a lighter tint; overrun is a rust strip on the
            // right edge (drawn below) — states that survive any block size.
            // No set time: the block fades out at the bottom (open-ended).
            background: task.timeOpen
              ? `linear-gradient(${axis.towardsEnd}, color-mix(in srgb, ${taskTone} 28%, var(--paper)) 0%, color-mix(in srgb, ${taskTone} 14%, transparent) 55%, transparent 100%)`
              : `color-mix(in srgb, ${taskTone} ${isDone ? Math.round(wash * 0.46) : isMissed ? Math.round(wash * 0.7) : wash}%, var(--paper))`,
            // Soft full outline in the task colour (no left accent strip).
            border: `1px solid color-mix(in srgb, ${taskTone} ${task.timeOpen || isDone ? 35 : isMissed ? 48 : 55}%, transparent)`,
            ...(task.timeOpen ? axis.endBorder('transparent') : {}),
            borderRadius: detail === 'beside' ? Math.min(6, Math.max(2, widthPx / 2)) : borderRadius,
            cursor: isContinuation ? 'pointer' : 'grab',
            // (A name beside a short block lies outside its box.)
            overflow: detail === 'beside' ? 'visible' : 'hidden',
            zIndex: 2,
            padding: detail === 'full' ? `3px ${BLOCK_TEXT_INSET + 2}px` : detail === 'title' ? `0 ${BLOCK_TEXT_INSET}px` : detail === 'letter' ? (letterTop ? '3px 0 0' : 0) : detail === 'wrap' ? '2px 0 0 1px' : 0,
            // Decision 61 — moved or resized: it steps back while the ghost shows the new place.
            opacity: carried ? 0.35 : 1,
            // Decision 58 — a plan (a task) floats above the grid with a soft
            // shadow; a repeating event lies flat on it. A ring of the ground
            // keeps back-to-back plans apart.
            boxShadow: task.timeOpen ? 'none' : '0 0 0 1px var(--paper), 0 1px 2px rgba(0,0,0,0.28), 0 6px 14px -6px rgba(0,0,0,0.45)',
            display: 'flex',
            flexDirection: 'column',
            // A one-line title sits centred in short blocks instead of being
            // clipped at the top.
            justifyContent: detail === 'title' || (detail === 'letter' && !letterTop) ? 'center' : 'flex-start',
            alignItems: detail === 'letter' ? 'center' : undefined,
            gap: 1,
          }}
        >
          {/* Continuation arrows — ↑ on continuation slices, ↓ on slices that
              spill into the next day. */}
          {isContinuation && textual && (
            <span aria-hidden style={{ position: 'absolute', top: 3, left: 3, color: 'var(--ink-3)', lineHeight: 0, pointerEvents: 'none' }}>
              <CalIcon name={axis.rows ? 'back' : 'up'} />
            </span>
          )}
          {hasContinuation && textual && (
            <span aria-hidden title="Continues tomorrow" style={{ position: 'absolute', bottom: 3, right: 3, color: 'var(--ink-3)', lineHeight: 0, pointerEvents: 'none' }}>
              <CalIcon name={axis.rows ? 'on' : 'down'} />
            </span>
          )}
          {/* ONE mark in the top-right corner of a plan, never two (owner,
              2026-11-24: the list mark, the task mark and the done check sat on
              top of each other). Done: the check. Missed: the replan button.
              Otherwise: the task kind mark (Decision 63) below. */}
          {isDone && !isContinuation && textual && (
            <span data-testid={`task-done-check-${task.id}`} aria-hidden style={{ position: 'absolute', top: blockH >= 22 ? 4 : '50%', transform: blockH >= 22 ? undefined : 'translateY(-50%)', right: 4, color: 'var(--acid-ink, var(--acid))', lineHeight: 0, pointerEvents: 'none' }}>
              <CalIcon name="check" />
            </span>
          )}
          {/* Decision 28 §6 — work/break sub-regions.
              Only rendered when showTail is true (focus task with break time > 0).
              The entire block height is effectiveMin (workMin + breakMin).
              Top region = workMin fraction of blockHeight (task tone colour).
              Bottom region = breakMin fraction of blockHeight (paper-3 + tone border).
              §8: when breakMin === 0, showTail is false and no sub-region DOM is emitted. */}
          {showTail && breakdown !== null && (
            <>
              {/* Work region — overlays the top fraction of the block */}
              <div
                style={{
                  position: 'absolute',
                  ...axis.time(0, `${(breakdown.workMin / breakdown.effectiveMin) * 100}%`),
                  ...axis.lane(0, 0),
                  background: isGrayed ? 'var(--paper-3)' : 'color-mix(in srgb, ' + taskTone + ' 22%, transparent)',
                  pointerEvents: 'none',
                }}
              />
              {/* Break tail — bottom fraction of the block.
                  Diagonal-stripe texture in the task tone so it reads as
                  "same task, not work" instead of "different colored block".
                  No more solid green/black/gray zones.
                  Long-break stripes are wider so the eye can still see the cadence. */}
              {(() => {
                const tailPct = (breakdown.breakMin / breakdown.effectiveMin) * 100;
                const hasLong = breakdown.segments.some((seg) => seg.kind === 'long');
                // Wider stripe spacing if a long break exists in this block.
                const stripeSize = hasLong ? 10 : 6;
                return (
                  <div
                    data-testid="calendar-task-break-tail"
                    style={{
                      position: 'absolute',
                      ...axis.time(`${100 - tailPct}%`, `${tailPct}%`),
                      ...axis.lane(0, 0),
                      [axis.rows ? 'borderLeft' : 'borderTop']: `1px dashed ${taskTone}`,
                      pointerEvents: 'none',
                      // A planned break: the block's own tone, much lighter, under a
                      // dashed line — calm, no stripes. Long breaks get a deeper line.
                      background: `color-mix(in srgb, ${taskTone} ${stripeSize > 6 ? 4 : 7}%, transparent)`,
                      opacity: 0.9,
                    }}
                  />
                );
              })()}
            </>
          )}
          {/* Label — only what fits (see `detail`). Everything else is in the
              hover title and the click popup. */}
          {detail === 'beside' && <BesideName place={namePlace} name={task.text} thickPx={lanePx} testId={`task-beside-${task.id}`} done={isDone} />}
          {detail === 'wrap' && (
            <span data-testid={`task-wrap-${task.id}`} className="cal-wrap" style={axis.rows ? nameClamp(blockH) : { maxHeight: wrapLines * WRAP_LINE_PX }}>{task.text}</span>
          )}
          {detail === 'wrap' && axis.rows && !task.timeOpen && smallTimeFits(task.text, widthPx, blockH - (isDone ? 14 : 0)) && <SmallTime from={fmtMinOfDay(blockStartMin)} to={fmtMinOfDay(blockEndMin)} />}
          {detail === 'wrap' && isDone && !isContinuation && blockH >= Math.min(wrapLines, Math.ceil(task.text.length / wrapCols) + 1) * WRAP_LINE_PX + 15 && (
            <span aria-hidden style={{ color: 'var(--acid-ink, var(--acid))', lineHeight: 0, position: 'relative', zIndex: 1, paddingLeft: 1 }}><CalIcon name="check" size={10} /></span>
          )}
          {detail === 'letter' && letterFits && (
            <span data-testid={`task-letter-${task.id}`} className={`cal-letter${letterStack ? ' cal-letter--stack' : ''}`} aria-hidden>{letter}</span>
          )}
          {detail === 'letter' && tickFits && isDone && !isContinuation && (
            <span aria-hidden style={{ color: 'var(--acid-ink, var(--acid))', lineHeight: 0, position: 'relative', zIndex: 1 }}><CalIcon name="check" size={10} /></span>
          )}
          {(detail === 'title' || detail === 'full') && (
            <span
              style={{
                // Decision 55 — names in the reading font, like the events beside them.
                fontFamily: 'var(--font-read, var(--font-sans))',
                // Decision 60 — a size up (the owner liked how the zoomed Free canvas read).
                fontSize: detail === 'full' ? 13 : heightPx < 14 ? 9.5 : heightPx < 18 ? 11 : 12.5,
                fontWeight: 600,
                color: isDone ? 'var(--ink-2)' : 'var(--ink)',
                textDecoration: 'none',
                // A tall block gives its title two lines (the time still fits
                // under it) instead of cutting it at the first.
                flexShrink: 0,
                ...((detail === 'full' && blockH >= 48) || (detail === 'title' && blockH >= 34)
                  ? { display: '-webkit-box', WebkitLineClamp: titleClamp, WebkitBoxOrient: 'vertical' as const, whiteSpace: 'normal', overflowWrap: 'break-word' as const, overflow: 'hidden', textAlign: detail === 'title' ? 'center' as const : undefined }
                  : { display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }),
                minWidth: 0,
                paddingLeft: isContinuation ? 12 : 0,
                paddingRight: isContinuation ? 0 : 15,
                pointerEvents: 'none',
                position: 'relative',
                zIndex: 1,
                lineHeight: heightPx < 18 ? 1 : 1.2,
              }}
            >
              {task.text}
            </span>
          )}
          {detail === 'full' && (
            // The time comes first and never cuts; "Missed" (and tracked or
            // over notes) wrap under it as whole pieces, so a short block
            // loses those pieces at its bottom edge, never half the time.
            // Decision 60 — the time small (10 px), wrapping at the dash in a narrow block.
            <span style={{ display: 'flex', flexWrap: 'wrap', columnGap: 8, fontFamily: 'var(--font-mono)', fontSize: 10, lineHeight: '13px', color: 'var(--ink-3)', overflow: 'hidden', minHeight: 13, maxHeight: Math.max(timeRowLines, widthPx < 110 ? 2 : 1) * 13, flexShrink: 0, pointerEvents: 'none', position: 'relative', zIndex: 1, marginTop: 1 }}>
              <span className="cal-times">
                <span>{task.timeOpen ? `${fmtMinOfDay(blockStartMin)} · no set time` : <>{fmtMinOfDay(blockStartMin)}–<wbr />{fmtMinOfDay(blockEndMin)}</>}</span>
                {!task.timeOpen && saysLength(widthPx, blockH) && <Length min={blockEndMin - blockStartMin} />}
              </span>
              {startNote && <span data-testid={`task-start-delta-${task.id}`} style={{ whiteSpace: 'nowrap' }}>{startNote.replace(/^ · /, '')}</span>}
              {isMissed && !isContinuation && <span style={{ whiteSpace: 'nowrap', color: 'var(--ink-2)', fontWeight: 600 }}>Missed</span>}
              {overrunMin > 0
                ? <span data-testid={`task-overrun-${task.id}`} style={{ whiteSpace: 'nowrap', color: 'var(--rust)', fontWeight: 700 }}>+{fmtDur(overrunMin)} over</span>
                : trackedMin > 0 ? <span style={{ whiteSpace: 'nowrap' }}>{task.done ? `took ${fmtDur(trackedMin)}` : `${fmtDur(trackedMin)} tracked`}</span> : null}
            </span>
          )}
          {/* engagement.md F19 — a missed block asks, it doesn't accuse: a
              REPLAN badge pinned to its corner at any size, and in a roomy
              block the question too. REPLAN shows how to drag it. */}
          {/* Only where it fits beside the title: in a small block the dashed
              outline says "missed" and the click popup offers the move. */}
          {!isDone && !isMissed && !isContinuation && textual && widthPx >= 60 && blockH >= 14 && (
            <span
              aria-hidden
              data-testid={`task-kind-${task.id}`}
              data-kind="task"
              style={{
                position: 'absolute', top: blockH >= 24 ? 4 : '50%', transform: blockH >= 24 ? undefined : 'translateY(-50%)', right: 4, zIndex: 2,
                display: 'inline-flex', pointerEvents: 'none', color: `color-mix(in srgb, ${taskTone} 45%, var(--ink-3))`,
              }}
            >
              <KindIcon kind="task" size={11} strokeWidth={2.4} />
            </span>
          )}
          {isMissed && !isContinuation && textual && (
            <button
              type="button"
              className="nodrag cal-replan"
              data-testid={`task-replan-${task.id}`}
              title="Didn't happen? Replan it"
              aria-label={`Replan ${task.text}`}
              draggable={false}
              onClick={(e) => { e.stopPropagation(); showPlanGuide({ mode: 'replan', taskId: task.id, text: task.text }); }}
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                position: 'absolute', top: blockH >= 24 ? 3 : '50%', transform: blockH >= 24 ? undefined : 'translateY(-50%)', right: 3, zIndex: 4,
                // Never taller than a short block (the block's edge would cut it; window-frame.md).
                width: Math.max(12, Math.min(18, blockH - 2)), height: Math.max(12, Math.min(18, blockH - 2)), padding: 0, borderRadius: 5, cursor: 'pointer', display: 'grid', placeItems: 'center',
                border: 0, background: 'var(--paper)', color: 'var(--rust)',
              }}
            >
              <KindIcon kind="replan" size={11} strokeWidth={2.4} />
            </button>
          )}
          {/* Overrun is said in words ("+5m over" in the time line, and the
              tooltip) — no unexplained colour strip on the block's edge. */}
          {/* #7 — resize handles: drag the top edge to move the start, the
              bottom edge to change the duration. Snapped to granularity. */}
        </div>
      );
    });
    return [...blocks, ...lineUpTabs];
  }

  // ── Agenda (narrow day view) ────────────────────────────────────────────────
  // One full-width row per planned task / habit in time order, a "now"
  // divider, and a compact day strip on top (plan line + what the pomo
  // recorded). Parallel tasks are just consecutive rows with a pill — nothing
  // is ever squeezed side by side.
  function renderAgenda(dayYMD: string) {
    type Item = {
      key: string; taskId: string | null; title: string; tone: string;
      startMin: number; endMin: number; done: boolean; missed: boolean;
      plannedMin: number; trackedMin: number; habit: boolean; task?: ScheduledTask;
      /** Real end (minutes from this day's midnight; may exceed 1440). */
      endLabelMin: number;
      /** Decision 64: an event from another calendar (read-only). */
      linked?: { link: CalendarLink; ev: LinkedEvent };
    };
    const items: Item[] = [];
    for (const sl of slicesByDay.get(dayYMD) ?? []) {
      const t = sl.task;
      const endMs = new Date(t.startISO).getTime() + t.scheduledDurationMin * 60_000;
      items.push({
        key: t.id, taskId: t.id, title: t.text, tone: toneVarForTask(t.id),
        startMin: sl.sliceStartMin, endMin: sl.sliceEndMin, done: t.done,
        missed: !t.done && endMs <= nowMs, plannedMin: t.plannedMin,
        trackedMin: (trackedByTask.get(t.id) ?? 0) / 60, habit: false, task: t,
        endLabelMin: sl.isContinuation ? sl.sliceEndMin : sl.sliceStartMin + t.scheduledDurationMin,
      });
    }
    const isoDow = ymdToIsoDow(dayYMD);
    for (const h of scheduledHabits) {
      if (!habitScheduledOnDow(h.schedule, isoDow)) continue;
      const [hh, mm] = h.schedule.timeOfDay.split(':').map((x) => parseInt(x, 10));
      const start = (hh ?? 0) * 60 + (mm ?? 0);
      const dur = h.schedule.durationMin ?? 30;
      items.push({
        key: `habit-${h.id}`, taskId: null, title: h.name, tone: `var(--pick-${h.color})`,
        startMin: start, endMin: start + dur, done: false, missed: false,
        plannedMin: dur, trackedMin: 0, habit: true, endLabelMin: start + dur,
      });
    }
    // Decision 64: events from other calendars, in time order with the rest.
    for (const x of linkedByDay.timed.get(dayYMD) ?? []) {
      items.push({
        key: `ln-${x.link.id}-${x.ev.id}`, taskId: null, title: x.ev.title, tone: `var(--pick-${x.link.color})`,
        startMin: x.startMin, endMin: x.endMin, done: false, missed: false,
        plannedMin: x.endMin - x.startMin, trackedMin: 0, habit: true, endLabelMin: x.endMin, linked: { link: x.link, ev: x.ev },
      });
    }
    items.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

    const isToday = dayYMD === todayYMD();
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const reality = realityByDay.get(dayYMD) ?? [];
    const trackedDayMin = reality.filter((r) => r.kind === 'work').reduce((a, r) => a + (r.endMin - r.startMin), 0);
    const plannedDayMin = items.filter((i) => !i.habit).reduce((a, i) => a + (i.endMin - i.startMin), 0);

    // Day strip window: from the earliest item/reality (or 06:00) to 24:00.
    const first = Math.min(6 * 60, ...items.map((i) => i.startMin), ...reality.map((r) => r.startMin));
    const stripStart = Math.floor(first / 60) * 60;
    const stripLen = 1440 - stripStart;
    const pct = (m: number) => `${((Math.max(stripStart, Math.min(1440, m)) - stripStart) / stripLen) * 100}%`;
    const widthPct = (a: number, b: number) => `${((Math.min(1440, b) - Math.max(stripStart, a)) / stripLen) * 100}%`;

    const parallelCount = (it: Item) =>
      items.filter((o) => o !== it && !o.habit && !it.habit && o.startMin < it.endMin && it.startMin < o.endMin).length;

    const rows: ReactNode[] = [];
    let nowPlaced = !isToday;
    const nowDivider = (
      <div
        key="now"
        data-testid="agenda-now"
        ref={(el) => {
          // Open today's list at "now" once per shown day.
          if (el && agendaScrolledFor.current !== dayYMD) {
            agendaScrolledFor.current = dayYMD;
            el.scrollIntoView?.({ block: 'center' });
          }
        }}
        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0' }}>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 700, color: 'var(--rust)' }}>{fmtMinOfDay(nowMin)}</span>
        <span style={{ flex: 1, height: 2, background: 'var(--rust)', borderRadius: 1 }} />
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--rust)', letterSpacing: '0.08em' }}>NOW</span>
      </div>
    );
    for (const it of items) {
      if (!nowPlaced && it.startMin > nowMin) { rows.push(nowDivider); nowPlaced = true; }
      const active = isToday && it.startMin <= nowMin && nowMin < it.endMin && !it.done;
      const over = Math.round(it.trackedMin - it.plannedMin);
      const par = parallelCount(it);
      rows.push(
        <div
          key={it.key}
          data-testid={`agenda-row-${it.key}`}
          data-agenda-day={dayYMD}
          data-agenda-min={Math.min(1440 - 15, it.endMin)}
          onPointerDown={it.task ? (e) => {
            const t = it.task!;
            beginCalendarDrag(e, {
              item: { kind: 'task', id: t.id, name: t.text, tone: toneVarForTask(t.id), lenMin: Math.max(1, it.endMin - it.startMin), plannedMin: t.plannedMin },
              home: surface,
            });
          } : undefined}
          onClick={(e) => { if (it.task) openTaskInfo(it.task, e.clientX, e.clientY); else if (it.linked) setLinkedInfo({ ...it.linked, x: e.clientX, y: e.clientY }); }}
          style={{
            display: 'grid', gridTemplateColumns: '42px 1fr', gap: 8, alignItems: 'start',
            padding: '7px 8px 7px 0', borderRadius: 6, cursor: it.task || it.linked ? 'pointer' : 'default',
            background: active ? `color-mix(in srgb, ${it.tone} 14%, transparent)` : 'transparent',
            opacity: it.done ? 0.5 : 1,
          }}
        >
          <div style={{ fontFamily: 'var(--font-mono)', textAlign: 'right', lineHeight: 1.3 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: active ? 'var(--acid)' : 'var(--ink)' }}>{fmtMinOfDay(it.startMin)}</div>
            <div style={{ fontSize: 11, color: 'var(--ink-4)' }}>{fmtMinOfDay(it.endLabelMin)}</div>
          </div>
          <div style={{ position: 'relative', paddingLeft: 14, minWidth: 0 }}>
            <span aria-hidden style={{ position: 'absolute', left: 2, top: 5, width: 7, height: 7, borderRadius: 999, background: it.tone }} />
            <div style={{ fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, color: 'var(--ink)', lineHeight: 1.25, wordBreak: 'break-word' }}>
              {it.done && <span style={{ color: 'var(--acid-ink, var(--acid))', marginRight: 4, display: 'inline-block', verticalAlign: '-1px' }}><CalIcon name="check" size={10} /></span>}{it.title}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 3, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-3)' }}>
              <span>{it.linked ? `from ${it.linked.link.name}` : it.habit ? `habit · ${fmtDur(it.plannedMin)}` : `${fmtDur(it.plannedMin)} planned`}</span>
              {it.trackedMin > 0 && <span>· {fmtDur(it.trackedMin)} tracked</span>}
              {over > 0 && <span style={{ color: 'var(--rust)', fontWeight: 700 }}>+{fmtDur(over)} over</span>}
              {it.missed && <span style={{ color: 'var(--ink-4)' }}>· missed</span>}
              {par > 0 && (
                <span style={{ padding: '0 5px', borderRadius: 999, border: '1px solid var(--paper-3)', color: 'var(--ink-2)' }}>
                  overlaps {par}
                </span>
              )}
            </div>
          </div>
        </div>,
      );
    }
    if (!nowPlaced) rows.push(nowDivider);

    return (
      <div data-testid="calendar-agenda" style={{ flex: 1, minHeight: 0, overflow: 'hidden', padding: '8px 10px 4px', position: 'relative', display: 'flex', flexDirection: 'column' }}>
        {ownAllDayOn(dayYMD).length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 8 }}>{renderOwnAllDay(dayYMD, true)}</div>}
        {/* Day strip: plan line + reality line across the day */}
        <div style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-3)', marginBottom: 4 }}>
            <span>{fmtDur(plannedDayMin)} planned</span>
            <span style={{ color: 'var(--ink-2)' }}>{fmtDur(trackedDayMin)} tracked</span>
          </div>
          <div style={{ position: 'relative', height: 8, background: 'var(--paper-2)', borderRadius: 2 }}>
            {items.filter((i) => !i.habit).map((i) => (
              <span key={`sp-${i.key}`} style={{ position: 'absolute', top: 0, bottom: 0, left: pct(i.startMin), width: widthPct(i.startMin, i.endMin), background: i.tone, opacity: i.done ? 0.4 : 0.85, borderRadius: 1 }} />
            ))}
            {isToday && <span style={{ position: 'absolute', top: -2, bottom: -6, left: pct(nowMin), width: 2, background: 'var(--rust)' }} />}
          </div>
          <div style={{ position: 'relative', height: 4, marginTop: 2, background: 'var(--paper-2)', borderRadius: 2 }}>
            {reality.map((r, i) => (
              <span
                key={`sr-${r.id}-${i}`}
                style={{
                  position: 'absolute', top: 0, bottom: 0, left: pct(r.startMin), width: widthPct(r.startMin, r.endMin),
                  // A break is a gap with a faint outline, never stripes.
                  background: r.kind === 'work' ? spanTone(tagLibrary, r, easy) : 'transparent',
                  boxShadow: r.kind === 'work' ? undefined : 'inset 0 0 0 1px color-mix(in srgb, var(--ink-3) 40%, transparent)',
                }}
              />
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-4)', marginTop: 3 }}>
            <span>{fmtMinOfDay(stripStart)}</span>
            <span>{fmtMinOfDay(stripStart + stripLen / 2)}</span>
            <span>24:00</span>
          </div>
        </div>

        <div data-agenda-day={dayYMD} data-agenda-min={Math.min(1440 - 15, Math.ceil((isToday ? nowMin : 9 * 60) / 15) * 15)} style={{ minHeight: 40, flex: '1 1 0', display: 'flex', flexDirection: 'column' }}>
          {items.length === 0 && (
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-3)', padding: '16px 4px' }}>
              Nothing planned. Drag a task here to plan it next.
            </div>
          )}
          {/* No scrolling: rows page (PagedView). */}
          <PagedView testId="calendar-agenda-pages" style={{ flex: '1 1 0' }} resetKey={baseYMD}>
            {rows}
          </PagedView>
        </div>

        <button
          type="button"
          data-testid="calendar-show-grid"
          onClick={() => setLayoutPref('grid')}
          style={{ marginTop: 10, fontFamily: 'var(--font-mono)', fontSize: 11, padding: '4px 8px', borderRadius: 4, border: '1px solid var(--paper-3)', background: 'transparent', color: 'var(--ink-3)', cursor: 'pointer' }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><CalIcon name="grid" size={11} />Time grid</span>
        </button>
      </div>
    );
  }

  // ── Tracked reality as background highlights (plan vs reality) ────────────
  // What the pomo actually recorded is a soft band BEHIND the planned blocks,
  // across the plan area — not a component-like block. Focus = a faint wash in
  // the tagged task's tone (acid when untagged) with a thin edge; break = a
  // faint neutral hatch. A pause is a gap. The bands take no pointer events so
  // drops reach the hour cells; right-click is resolved by the column's
  // hit-test (handleColumnContextMenu) → retag / delete menu.
  // When KRNL0 was first opened / last closed that day: a thin dashed line
  // across the column, no words (the time is in the tooltip).
  function renderAppMarkers(dayYMD: string) {
    const list = appMarkers.filter((m) => toYMD(new Date(m.ms)) === dayYMD);
    if (list.length === 0) return null;
    return list.map((m) => {
      const d = new Date(m.ms);
      const min = d.getHours() * 60 + d.getMinutes();
      return (
        <div
          key={`${m.kind}-${m.ms}`}
          data-testid={`calendar-app-${m.kind}`}
          title={`KRNL0 ${m.kind === 'open' ? 'first opened' : 'last closed'} ${fmtMinOfDay(min)}`}
          style={{
            // A thin dashed line across the whole day, no words (time in the tooltip).
            position: 'absolute', ...axis.lane(0, 0), ...axis.time(rh(min / 60), 0),
            [axis.rows ? 'borderLeft' : 'borderTop']: `1px dashed ${m.kind === 'open' ? 'var(--cyan, var(--ink-3))' : 'var(--ink-3)'}`,
            opacity: 0.75, pointerEvents: 'none', zIndex: 2,
          }}
        />
      );
    });
  }

  // Decision 39 / routines.md F6 — a repeating event across its day, behind
  // the plans, every week; a skipped one is a dashed outline. No pointer
  // events (drops reach the hour cells); the column hit-tests clicks.
  // Decision 55 (owner, 2026-11-21) — readable: a calm tinted card (no
  // hatching), the whole name over as many lines as it has, then the time and
  // the place (eventText.ts). Only a lane too thin for words writes sideways.
  // Decision 64 (design: Look A): an event from another calendar is a paler
  // card with an outline in its calendar's colour, its time and calendar's
  // name, and the link mark. Read-only: no pointer events (the column
  // hit-tests a click and opens its card), never dragged.
  function renderLinkedBlocks(dayYMD: string) {
    const hits = linkedOnDay(dayYMD);
    if (!hits.length) return null;
    return hits.map(({ link, ev, startMin, endMin, lane, lanes }) => {
      const look = linkedLook(link.color);
      const { width: laneW, height: boxH } = drawnBox(dayYMD, endMin - startMin, lanes, startMin);
      const blockH = Math.max(5, Math.max(6, boxH) - 2);
      const place = linkedReach(dayYMD, { link, ev, startMin, endMin }).name;
      const slim = axis.rows && place === 'inside' && smallName(ev.title, laneW - BLOCK_GAP, blockH);
      const textW = laneW - 4 - 6 - 6;
      const showIcon = textW >= 110;
      const time = `${ev.start.slice(11, 16)}–${ev.end.slice(11, 16)}`;
      const mins = Math.max(1, Math.round((Date.parse(ev.end) - Date.parse(ev.start)) / 60_000));
      const lines = eventLines(blockH, textW - (showIcon ? 15 : 0), ev.title, !!ev.place, `${time}${saysLength(laneW, blockH) ? ` ${fmtDur(mins)}` : ''} · ${link.name}`);
      return (
        <div
          key={`linked-${link.id}-${ev.id}`}
          data-testid={`calendar-linked-${ev.id}`}
          data-lane={`${lane}/${lanes}`}
          className="cal-event cal-linked"
          aria-label={`${ev.title}, from ${link.name}, ${time}`}
          title={`${ev.title} · ${time} · from ${link.name} · click for details`}
          style={{
            position: 'absolute', ...eventLaneCss(dayYMD, { lane, lanes, min: startMin }),
            ...axis.time(rh(startMin / 60), rhMax(5, (endMin - startMin) / 60, -BLOCK_GAP)),
            zIndex: 0, pointerEvents: 'none', boxSizing: 'border-box', borderRadius: place === 'inside' ? 6 : 4, overflow: place === 'inside' ? 'hidden' : 'visible',
            border: `1px solid ${look.border}`, background: look.bg,
          }}
        >
          {place !== 'inside' ? <BesideName place={place} name={ev.title} thickPx={laneOfBox(laneW, blockH)} testId={`calendar-linked-beside-${ev.id}`} color={look.text} />
          : slim ? <span className="cal-wrap cal-wrap--in" style={{ color: look.text, ...nameClamp(blockH) }}>{ev.title}{smallTimeFits(ev.title, laneW - BLOCK_GAP, blockH) && <SmallTime from={ev.start.slice(11, 16)} to={ev.end.slice(11, 16)} color={look.meta} />}</span>
          : lines.titleLines === 0 ? (blockH >= 9 && textW >= 10 && (
            <span style={{ position: 'absolute', left: 4, right: 3, top: 0, bottom: 0, display: 'flex', alignItems: 'center', minWidth: 0, fontFamily: 'var(--font-read, var(--font-sans))', fontSize: blockH >= 13 ? 10.5 : 9, fontWeight: 600, lineHeight: 1, color: look.text, whiteSpace: 'nowrap', overflow: 'hidden' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{ev.title}</span>
            </span>
          )) : (
            <div style={{ position: 'absolute', inset: 0, padding: `${EVENT_TEXT.padY}px 6px ${EVENT_TEXT.padY}px 6px`, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 4, minWidth: 0 }}>
                <span style={{ flex: 1, minWidth: 0, fontFamily: 'var(--font-read, var(--font-sans))', fontSize: 13, fontWeight: 600, lineHeight: `${EVENT_TEXT.titleLine}px`, color: look.text, overflowWrap: 'break-word', display: '-webkit-box', WebkitLineClamp: lines.titleLines, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {ev.title}
                </span>
                {showIcon && <span aria-hidden data-kind="linked" title={KIND_LABEL.linked} style={{ flexShrink: 0, display: 'inline-flex', marginTop: 2, color: look.mark }}><KindIcon kind="linked" size={11} strokeWidth={2.4} /></span>}
              </div>
              {lines.showTime && (
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, lineHeight: `${EVENT_TEXT.metaLine}px`, color: look.meta, whiteSpace: 'normal', overflow: 'hidden', maxHeight: lines.metaLines * EVENT_TEXT.metaLine, fontVariantNumeric: 'tabular-nums', marginTop: 1 }}>
                  {ev.start.slice(11, 16)}–<wbr />{ev.end.slice(11, 16)}{saysLength(laneW, blockH) && <> <Length min={mins} /></>}<span style={{ whiteSpace: 'nowrap' }}>{` · ${link.name}`}</span>
                </span>
              )}
              {lines.showPlace && ev.place && (
                <span style={{ fontFamily: 'var(--font-read, var(--font-sans))', fontSize: 11.5, lineHeight: `${EVENT_TEXT.metaLine}px`, color: 'var(--ink-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ev.place}</span>
              )}
            </div>
          )}
        </div>
      );
    });
  }

  // health-biometrics F88 — a night or a nap: a quiet block of its own colour
  // behind everything else, over the day's whole width, so it never takes
  // room from a plan. Its stages are one band at its right edge, wider the
  // deeper the sleep (the Clock's ring, unrolled); the words stand beside it.
  // A night cut by midnight says its words once.
  // Most days a week's nights need not shout (owner, 2026-12-17: "cluttering for
  // 90 % of the usage"): they are quiet blocks with their length, and the stages
  // come on the night you point at. A single day shows them, and so does the
  // week when asked to (layers.sleepStagesWeek).
  function renderSleep(dayYMD: string) {
    if (!layers.sleep) return null;
    const clock = (ms: number): string => fmtHM(ms);
    const len = (min: number): string => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}` : `${min}m`);
    // (The recorded line stops at sleep, so the words need not keep clear of it.)
    const left = 3;
    return sleepPiecesOn(sleep.spans, dayYMD).map((p) => {
      const long = ((p.endMin - p.startMin) / 60) * rowHeight;
      const name = p.nap ? 'Nap' : 'Sleep';
      const stages = layers.sleepStages && p.stages ? p.stages : null;
      const always = singleDay || layers.sleepStagesWeek;
      const graph = always ? stages : null;
      const words = `${name} ${clock(p.from)}–${clock(p.to)}, ${len(p.minutesAsleep)} asleep${stages ? ` (${stageWords(stages)})` : ''}`;
      const fit = axis.rows
        ? sleepFitRows({ long, thick: dayLanePx(dayYMD), graph: !!graph, main: p.main, nap: p.nap, name })
        : sleepFitColumns({ long, thick: colPxNow - left, rowHeight, graph: !!graph, main: p.main, nap: p.nap, ends: p.endMin < 1440, rail: 0 });
      const { band, room, withKey, named, roomy, lenBeside, lenUnder, withTimes, upBelow } = fit;
      const peek = !always && stages ? stages : null;
      // Cut by midnight: that edge runs on into the next day.
      const cut = p.startMin === 0 && p.offFrom > 0 ? 'start' : p.endMin === 1440 ? 'end' : undefined;
      return (
        <div
          key={`sleep-${p.key}`}
          data-testid={p.nap ? 'calendar-nap' : 'calendar-sleep'}
          className={`cal-sleep${graph ? ' cal-sleep--stages' : ''}${withKey ? ' cal-sleep--key' : ''}`}
          data-cut={cut}
          data-night={peek ? p.key : undefined}
          role="note"
          aria-label={words}
          title={words}
          style={{ ...axis.time(rh(p.startMin / 60), rhMax(6, (p.endMin - p.startMin) / 60, -1)), ...(axis.rows ? axis.laneSized(1, 'calc(100% - 2px)') : {}), ['--sleep-left' as string]: `${left}px` }}
        >
          {graph && <StageBand seq={graph} from={p.offFrom} to={p.offTo} width={band} pxPerMin={rowHeight / 60} lying={axis.rows} />}
          {peek && <span className="cal-sleep__peek"><StageBand seq={peek} from={p.offFrom} to={p.offTo} width={fit.peekBand} pxPerMin={rowHeight / 60} lying={axis.rows} /></span>}
          {named && (
            <span className="cal-sleep__words">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M20.5 14.2A8.6 8.6 0 0 1 9.8 3.5a8.6 8.6 0 1 0 10.7 10.7z" /></svg>
              {roomy && <span>{name}</span>}
              {lenBeside && <span className="cal-sleep__len">{len(p.minutesAsleep)}</span>}
            </span>
          )}
          {lenUnder && <span className="cal-sleep__len cal-sleep__len--under">{Math.floor(p.minutesAsleep / 60)}h{String(p.minutesAsleep % 60).padStart(2, '0')}</span>}
          {withTimes && <span className="cal-sleep__side" style={axis.rows && !withKey ? undefined : { width: room }}><small>{upBelow ? `asleep at ${clock(p.from)}` : `${clock(p.from)} to ${clock(p.to)}`}</small>{withKey && graph && <StageKey seq={graph} bars={room >= 220} />}</span>}
          {upBelow && <small className="cal-sleep__up">up at {clock(p.to)}</small>}
        </div>
      );
    });
  }

  function renderRoutineBands(dayYMD: string) {
    if (!layers.routines) return null;
    const out: ReactNode[] = [];
    for (const { h, occ, lane, lanes } of routinesOnDay(dayYMD)) {
      const col = `var(--pick-${h.color})`;
      const { width: laneW, height: boxH } = drawnBox(dayYMD, occ.endMin - occ.startMin, lanes, occ.startMin);
      const lead = 6;
      const blockH = Math.max(5, Math.max(6, boxH) - 2);
      const nameAt = routineReach(dayYMD, { h, occ }).name;
      // Rows: an hour is narrow, so the name wraps down it in the small type plans use.
      const slim = axis.rows && nameAt === 'inside' && smallName(eventTitleAndPlaceOf(h).title, laneW - BLOCK_GAP, blockH);
      const { title, place } = eventTitleAndPlaceOf(h);
      const textW = laneW - 4 - lead - 6;
      const sideways = !axis.rows && textW < 22 && blockH > 40;
      // Decision 62 — a one-time event: no repeat mark, just its time.
      const once = isOneTimeEvent(h);
      // Its kind in the corner: a one-time event, or a repeating one.
      const showIcon = textW >= 110;
      const time = occ.spill
        ? `until ${fmtMinOfDay(occ.endMin)} · from last night`
        : `${fmtMinOfDay(occ.fullStart)}–${fmtMinOfDay(occ.fullEnd)}`;
      const mins = occ.fullEnd - occ.fullStart;
      const timeAndLength = occ.spill || !saysLength(laneW, blockH) ? time : `${time} ${fmtDur(mins)}`;
      // Decision 60 — how often, in words, beside the time (small).
      const every = occ.skipped ? 'skipped' : occ.moved ? 'moved' : !h.schedule || h.schedule.kind === 'daily' ? 'every day' : h.schedule.kind === 'weekdays' ? 'weekdays' : 'every week';
      const lines = sideways || slim || nameAt !== 'inside' ? { titleLines: 0, showTime: false, metaLines: 0, showPlace: false } : eventLines(blockH, textW - (showIcon ? 15 : 0), title, !!place, once ? timeAndLength : `${timeAndLength} · ${every}`);
      out.push(
        <div
          key={`routine-${h.id}${occ.spill ? '-spill' : ''}`}
          data-testid={`calendar-routine-${h.id}${occ.spill ? '-spill' : ''}`}
          data-date={occ.date}
          data-lane={`${lane}/${lanes}`}
          data-skipped={occ.skipped ? 'true' : undefined}
          className={`cal-event${rtHover === `${h.id}@${dayYMD}` && carriedId === null ? ' is-hot' : ''}${carriedId === h.id ? ' is-carried' : ''}`}
          aria-label={`${h.name}, repeating event, ${time}${occ.skipped ? ', skipped this time' : ''}`}
          title={`${h.name} · ${time} · repeating event${occ.moved ? ' (moved this time)' : ''}${occ.skipped ? ' · skipped this time' : ''} · click for options`}
          style={{
            position: 'absolute', ...eventLaneCss(dayYMD, { lane, lanes, min: occ.startMin }), ...axis.time(rh(occ.startMin / 60), rhMax(5, (occ.endMin - occ.startMin) / 60, -BLOCK_GAP)),
            zIndex: 0, pointerEvents: 'none', boxSizing: 'border-box', borderRadius: nameAt === 'inside' ? 6 : 4, overflow: nameAt === 'inside' ? 'hidden' : 'visible', ['--tone' as string]: col,
            ...(occ.skipped
              ? { border: `1px dashed color-mix(in srgb, ${col} 55%, transparent)`, background: 'transparent' }
              : { border: `1px solid color-mix(in srgb, ${col} 30%, transparent)`, background: `color-mix(in srgb, ${col} 13%, var(--paper))` }),
          }}
        >
          {sideways && (
            <span style={{
              position: 'absolute', top: 4, left: lead - 3, writingMode: 'vertical-rl', maxHeight: blockH - 8, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              fontFamily: 'var(--font-read, var(--font-sans))', fontSize: 11, fontWeight: 600, lineHeight: '13px', color: `color-mix(in srgb, ${col} 22%, var(--ink))`,
            }}>{title}</span>
          )}
          {/* Decision 61 — a short event in a small Calendar still says what it is:
              one small line of its name (it read nothing before). */}
          {nameAt !== 'inside' && <BesideName place={nameAt} name={title} thickPx={laneOfBox(laneW, blockH)} testId={`calendar-routine-title-${h.id}`} color={`color-mix(in srgb, ${col} 22%, var(--ink))`} />}
          {slim && <span data-testid={`calendar-routine-title-${h.id}`} className="cal-wrap cal-wrap--in" style={{ color: `color-mix(in srgb, ${col} 22%, var(--ink))`, opacity: occ.skipped ? 0.75 : 1, ...nameClamp(blockH) }}>{title}{!occ.spill && smallTimeFits(title, laneW - BLOCK_GAP, blockH) && <SmallTime from={fmtMinOfDay(occ.fullStart)} to={fmtMinOfDay(occ.fullEnd)} />}</span>}
          {!sideways && !slim && nameAt === 'inside' && lines.titleLines === 0 && blockH >= 9 && textW >= 10 && (
            <span
              data-testid={`calendar-routine-title-${h.id}`}
              style={{
                position: 'absolute', left: Math.max(3, lead - 2), right: 3, top: 0, bottom: 0, display: 'flex', alignItems: 'center', minWidth: 0,
                fontFamily: 'var(--font-read, var(--font-sans))', fontSize: blockH >= 13 ? 10.5 : 9, fontWeight: 600, lineHeight: 1,
                color: `color-mix(in srgb, ${col} 22%, var(--ink))`, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'clip',
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</span>
            </span>
          )}
          {lines.titleLines > 0 && (
            <div style={{ position: 'absolute', inset: 0, padding: `${EVENT_TEXT.padY}px 6px ${EVENT_TEXT.padY}px ${lead}px`, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 4, minWidth: 0 }}>
                <span
                  data-testid={`calendar-routine-title-${h.id}`}
                  style={{
                    flex: 1, minWidth: 0, fontFamily: 'var(--font-read, var(--font-sans))', fontSize: 13, fontWeight: 600, lineHeight: `${EVENT_TEXT.titleLine}px`,
                    color: `color-mix(in srgb, ${col} 22%, var(--ink))`, overflowWrap: 'break-word',
                    display: '-webkit-box', WebkitLineClamp: lines.titleLines, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                    opacity: occ.skipped ? 0.75 : 1,
                  }}
                >
                  {title}
                </span>
                {showIcon && <span aria-hidden data-testid={`calendar-routine-kind-${h.id}`} data-kind={once ? 'event' : 'repeat'} title={KIND_LABEL[once ? 'event' : 'repeat']} style={{ flexShrink: 0, display: 'inline-flex', marginTop: 2, color: `color-mix(in srgb, ${col} 45%, var(--ink-3))` }}><KindIcon kind={once ? 'event' : 'repeat'} size={11} strokeWidth={2.4} /></span>}
              </div>
              {lines.showTime && (
                // Decision 60 — the time and how often, small, wrapping in a narrow block.
                <span data-testid={`calendar-routine-time-${h.id}`} style={{ fontFamily: 'var(--font-mono)', fontSize: 10, lineHeight: `${EVENT_TEXT.metaLine}px`, color: 'var(--ink-3)', whiteSpace: 'normal', overflow: 'hidden', maxHeight: lines.metaLines * EVENT_TEXT.metaLine, fontVariantNumeric: 'tabular-nums', marginTop: 1 }}>
                  {occ.spill ? time : <>{fmtMinOfDay(occ.fullStart)}–<wbr />{fmtMinOfDay(occ.fullEnd)}{saysLength(laneW, blockH) && <> <Length min={mins} /></>}</>}{!once && <span style={{ whiteSpace: 'nowrap' }}>{` · ${every}`}</span>}
                </span>
              )}
              {lines.showPlace && place && (
                <span data-testid={`calendar-routine-place-${h.id}`} style={{ fontFamily: 'var(--font-read, var(--font-sans))', fontSize: 11.5, lineHeight: `${EVENT_TEXT.metaLine}px`, color: 'var(--ink-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {place}
                </span>
              )}
            </div>
          )}
        </div>,
      );
    }
    return out;
  }

  // What really happened (F16, F29): the Clock rail (see RAIL_STYLE). A
  // break is a gap in the fill; a running span is a calm solid fill that
  // grows to now (Decision 59: no moving stripes). The rail sits beside the
  // plans, never under them.
  const trackW = TRACK_W(singleDay, tinyDays);
  const trackLeft = TRACK_LEFT(tinyDays);
  function renderRealityBlocks(dayYMD: string) {
    if (!layers.recorded) return null;
    const segs = realityByDay.get(dayYMD) ?? [];
    const todayYMD = toYMD(new Date());
    const nowD = new Date();
    const nowPx = ((nowD.getHours() * 60 + nowD.getMinutes()) / 60) * rowHeight;
    const dayPx = rowCount * rowHeight;
    // A4: the track only covers time that has passed — the whole day before
    // today, up to now today, nothing on days still ahead.
    // A day with nothing recorded gets no empty track (a week of bare tracks
    // reads as scrollbars) — except today, whose track carries the knob.
    const trackEnd = segs.length === 0 && dayYMD !== todayYMD ? 0
      : RAIL_STYLE !== 'A4' || dayYMD < todayYMD ? dayPx - 3 : dayYMD === todayYMD ? nowPx : 0;
    const out: ReactNode[] = [];
    // It starts where you woke up: time asleep is not time to record (owner, 2026-12-17).
    const until = dayYMD === todayYMD && RAIL_STYLE === 'A4' ? nowD.getHours() * 60 + nowD.getMinutes() : rowCount * 60;
    const awake = trackEnd > 3 ? awakeParts(layers.sleep ? sleepPiecesOn(sleep.spans, dayYMD) : [], until) : [];
    for (const part of awake) {
      out.push(
        <div
          key={`reality-track-${part.from}`}
          data-testid="calendar-reality-track"
          className="cal-rail"
          aria-hidden
          style={{
            position: 'absolute', ...axis.time(rh(part.from / 60, 3), rh((part.to - part.from) / 60, part.to === rowCount * 60 ? -6 : -3)), ...axis.laneSized(trackLeft, trackW),
            borderRadius: trackW / 2, pointerEvents: 'none', zIndex: 0,
          }}
        />,
      );
    }
    if (RAIL_STYLE === 'A2') {
      for (let h = 1; h < rowCount; h++) {
        if (h * rowHeight >= trackEnd) break;
        out.push(
          <div key={`reality-hour-${h}`} aria-hidden style={{
            position: 'absolute', ...axis.time(rh(h, -0.5), 1), ...axis.laneSized(trackLeft, trackW),
            background: 'var(--node-bg, var(--paper))', pointerEvents: 'none', zIndex: 2,
          }} />,
        );
      }
    }
    segs.forEach((seg, i) => {
      const isWork = seg.kind === 'work';
      const raw = spanTone(tagLibrary, seg, easy);
      // Bright acid vanishes on light paper: the deeper mix there (dark mode
      // maps --acid-ink straight back to --acid).
      const tone = raw === 'var(--acid)' ? 'color-mix(in srgb, var(--acid) 55%, var(--acid-ink, var(--acid)))' : raw;
      const minutes = Math.max(1, Math.round((seg.endMs - seg.startMs) / 60_000));
      out.push(
        <div
          key={`reality-${seg.id}-${i}`}
          data-testid="calendar-reality-block"
          data-reality-kind={seg.kind}
          data-reality-live={seg.live ? 'true' : undefined}
          data-reality-task={isWork && !easy ? spanTaskName(seg) ?? undefined : undefined}
          aria-label={
            seg.live
              ? `${spanTitle(seg, 'Focus')} ${fmtHM(seg.startMs)} to now (recording)`
              : `${spanTitle(seg, 'Focus')} ${fmtHM(seg.startMs)}–${fmtHM(seg.endMs)}, ${minutes} minutes`
          }
          title={isWork ? `Recorded: ${spanTitle(seg, 'Focus')} · ${fmtHM(seg.startMs)}–${seg.live ? 'now' : fmtHM(seg.endMs)}` : `Break · ${minutes}m`}
          style={{
            position: 'absolute',
            // Decision 59 — spans touch (no 1 px gaps between back-to-back
            // sessions); only a real break leaves the track bare.
            // Never shorter than its round caps.
            ...axis.time(rh(seg.startMin / 60), rhMax(trackW, (seg.endMin - seg.startMin) / 60)),
            ...axis.laneSized(trackLeft, trackW),
            pointerEvents: 'none',
            zIndex: 1,
            borderRadius: trackW / 2,
            // A break draws nothing: it is the empty track (hover keeps its title).
            background: !isWork ? 'transparent' : tone,
          }}
        />,
      );
    });
    // Today's "now" is the now line's own dot, centred on this track (NowLine dotX).
    return out;
  }

  // ── Habit block renderer (ADR 0002 §6) ──────────────────────────────────────

  // Decision 60 — a habit's box can be carried to another time on the
  // Calendar (the same ghost as everything else); the habit moves for every day.
  const habitClickBlock = useRef(0);
  // Decision 61/63 — a habit is moved as itself: the engine carries it, and
  // all of its boxes (every day it is on) glide by transform while it moves.
  const startHabitDrag = (e: ReactPointerEvent<HTMLButtonElement>, habit: ScheduledHabit, dayYMD: string, startMin: number, tone: string) => {
    const len = habit.schedule.durationMin && habit.schedule.durationMin > 0 ? habit.schedule.durationMin : 30;
    beginCalendarDrag(e, {
      item: { kind: 'habit', id: habit.id, name: habit.name, tone, lenMin: len },
      origin: { day: dayYMD, startMin, endMin: startMin + len },
      home: surface,
    });
  };

  function renderHabitBlocks(dayYMD: string) {
    if (!layers.habits) return null;
    const isoDow = ymdToIsoDow(dayYMD);
    const blocks: ReactNode[] = [];
    const isFuture = dayYMD > toYMD(new Date());
    // A narrow day column shows each habit as a round icon (name in the tooltip).
    const colPxH = colPxNow;
    const placed = axis.rows ? habitSpots(dayYMD).lane : null;

    for (const habit of scheduledHabits) {
      if (!habitScheduledOnDow(habit.schedule, isoDow)) continue;

      const [hStr, mStr] = habit.schedule.timeOfDay.split(':');
      const habitHour = parseInt(hStr ?? '0', 10);
      const habitMin = parseInt(mStr ?? '0', 10);

      // Per ADR 0002 §6: if timeOfDay is outside hourRange, do not render.
      if (habitHour < hourRange.start || habitHour > hourRange.end) continue;

      const hoursFromStart = habitHour - hourRange.start + habitMin / 60;
      // Rows: its tick on its time on the day's bottom line (owner, 2026-12-17: "keep habits icons only").
      const spot = placed?.get(habit.id);
      // A week shows ticks only, either way: a name there lay over the plans. A single day side by side has room for it.
      const iconOnly = axis.rows || !singleDay || colPxH < 96;
      const done = habit.log.includes(dayYMD);
      const colour = `var(--pick-${habit.color})`;
      const titleSuffix = habit.schedule.durationMin ? ` (${habit.schedule.durationMin} min)` : '';

      blocks.push(
        <button
          type="button"
          key={`habit-block-${habit.id}`}
          data-testid={`habit-block-${habit.id}-${dayYMD}`}
          data-habit-id={habit.id}
          data-habit-done={done ? 'true' : undefined}
          aria-disabled={isFuture || undefined}
          title={`${habit.name} · ${habit.schedule.timeOfDay}${titleSuffix}${habit.amount ? ` · ${countOn({ amount: habit.amount, ...(habit.counts ? { counts: habit.counts } : {}), log: [...habit.log] }, dayYMD)}/${habit.amount.target}` : ''} — ${isFuture ? 'not yet: tick it on the day' : done ? 'done · click to undo' : 'click to tick it'}`}
          aria-label={`${habit.name} at ${habit.schedule.timeOfDay}${isFuture ? ', not yet' : done ? ', done' : ''}`}
          // Decision 59 — a double-click on a habit is two ticks, never "add a plan here".
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => startHabitDrag(e, habit, dayYMD, habitHour * 60 + habitMin, colour)}
          onClick={(e) => {
            e.stopPropagation();
            // Letting go of a carried habit is not a tick.
            if (Date.now() - habitClickBlock.current < 400) return;
            if (isFuture) return;
            const st = useBoardStore.getState();
            const mother = st.board?.nodes.find((n) => n.id === habit.motherId);
            if (!mother) return;
            import('../../Canvas/commandDispatch').then(({ makeCommandHandler }) => {
              makeCommandHandler(mother.id)('habit.toggleDay', { id: habit.id, date: dayYMD });
            }).catch(() => { /* never break the calendar */ });
          }}
          onMouseDown={(e) => e.stopPropagation()}
          className="nodrag cal-habit"
          data-icon-only={iconOnly ? 'true' : undefined}
          style={{
            // Decision 58 — a habit is a small tick box on its time line (centred
            // on it), at the right of the day: the box in the habit's colour,
            // filled with a check when done; its name beside it when there is
            // room. No ring with a dot inside.
            // Owner, 2026-12-11 ("they look really bad", "text not centred"): a
            // round pill on its time line, a round tick in the habit's colour and
            // the name centred beside it (line-height 1, so the text sits in the
            // middle whatever the font). Quieter once ticked.
            position: 'absolute',
            ...(spot !== undefined
              ? { left: rh(hoursFromStart, -HABIT_PX / 2), bottom: 2 + spot * HABIT_STRIP }
              : { top: rh(hoursFromStart, -11), right: 4, left: 'auto', maxWidth: singleDay ? 180 : 'calc(100% - 10px)' }),
            height: HABIT_PX,
            padding: iconOnly ? 2 : '0 10px 0 4px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            borderRadius: 999,
            lineHeight: 1,
            border: 0,
            background: iconOnly ? 'transparent' : `color-mix(in srgb, ${colour} ${done ? 9 : 18}%, var(--node-bg, var(--paper)))`,
            color: 'var(--ink)',
            boxShadow: 'none',
            zIndex: 3,
            cursor: isFuture ? 'default' : 'pointer',
            font: 'inherit',
            fontFamily: 'var(--font-read, var(--font-sans))',
            fontSize: 11,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            // A day still ahead can't be ticked yet: faded, with a dashed box.
            opacity: isFuture ? 0.5 : 1,
          }}
        >
          {/* Decision 59 — a narrow day has no room for the name, so the box
              carries the habit's own icon (or its first letter) in its colour. */}
          <span aria-hidden className="cal-habit__box" style={{
            width: iconOnly ? 18 : 14, height: iconOnly ? 18 : 14, flexShrink: 0, boxSizing: 'border-box', borderRadius: 999,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            border: done ? '0' : `1.5px ${isFuture ? 'dashed' : 'solid'} ${colour}`,
            background: done ? colour : (iconOnly ? 'var(--node-bg, var(--paper))' : 'transparent'),
            color: done ? 'var(--ink-on-bright)' : colour,
            boxShadow: 'none',
            fontFamily: 'var(--font-read, var(--font-sans))', fontSize: 10, fontWeight: 700, lineHeight: 1,
          }}>
            {done
              ? <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              : iconOnly ? <HabitIcon icon={iconOfHabit(habit)} size={12} fallback={(habit.name.trim()[0] ?? '').toUpperCase()} /> : null}
          </span>
          {!iconOnly && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, lineHeight: 1, paddingBlock: 1, color: done ? 'var(--ink-3)' : 'var(--ink)', textDecoration: done ? 'line-through' : 'none', textDecorationColor: 'color-mix(in srgb, var(--ink) 35%, transparent)' }}>{habit.name}</span>}
          {habit.amount && !done && !iconOnly && (
            <span data-testid={`calendar-habit-count-${habit.id}`} style={{ flexShrink: 0, fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink-3)' }}>
              {countOn({ amount: habit.amount, ...(habit.counts ? { counts: habit.counts } : {}), log: [...habit.log] }, dayYMD)}/{habit.amount.target}
            </span>
          )}
        </button>,
      );
    }

    return blocks;
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  const weekLabel = formatWeekLabel(baseYMD);
  // phone-web F3c — the phone's top row says the day ("Friday 11 December",
  // with the time recorded) or the week; the view switch comes back to sit
  // between this row's arrows.
  const dayRecordedMin = singleDay && layers.recorded
    ? Math.round((realityByDay.get(weekDays[0] ?? '') ?? []).filter((x) => x.kind === 'work').reduce((acc, x) => acc + (x.endMin - x.startMin), 0))
    : 0;
  // Away from today the "Today" chip needs room: the words shorten (Sat 12 Dec, Week of Dec 14).
  const phoneAway = singleDay ? baseYMD !== today : !weekDays.includes(today);
  const phoneSwitch = useCalPhoneTop(
    singleDay
      ? parseYMD(baseYMD).toLocaleDateString('en-GB', phoneAway ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long' })
      : (() => {
        // The Week switch under it says it is a week: the title is its dates ("7 to 13 December").
        const a = parseYMD(weekDays[0] ?? baseYMD), b = parseYMD(weekDays[weekDays.length - 1] ?? baseYMD);
        const mon = (d: Date): string => d.toLocaleDateString('en-GB', { month: phoneAway ? 'short' : 'long' });
        const to = phoneAway ? ' – ' : ' to ';
        return a.getMonth() === b.getMonth() ? `${a.getDate()}${to}${b.getDate()} ${mon(b)}` : `${a.getDate()} ${mon(a)}${to}${b.getDate()} ${mon(b)}`;
      })(),
    singleDay ? (dayRecordedMin > 0 ? `${fmtDur(dayRecordedMin)} recorded` : undefined) : undefined,
    phoneAway,
    setToday,
  );

  // Narrow day view → agenda. A proportional hour grid can't show parallel
  // or short tasks readably in ~200px; a time-ordered list can.
  const [layoutPref, setLayoutPref] = useState<'auto' | 'list' | 'grid'>('auto');
  // A tour step that says "drag it onto a time" needs the hours, however narrow the window is.
  useEffect(() => {
    const on = (e: Event): void => {
      const pref = (e as CustomEvent<{ pref?: string }>).detail?.pref;
      if (pref === 'grid' || pref === 'auto' || pref === 'list') setLayoutPref(pref);
    };
    window.addEventListener(CALENDAR_LAYOUT_EVENT, on);
    return () => window.removeEventListener(CALENDAR_LAYOUT_EVENT, on);
  }, []);
  const agendaScrolledFor = useRef<string | null>(null);
  const narrowDay = singleDay && gridW > 0 && gridW < 360;
  const useAgenda = singleDay && (layoutPref === 'list' || (layoutPref === 'auto' && narrowDay && !axis.rows));

  // ── Parts both directions draw ──────────────────────────────────────────────

  const dayTitleStyle = (dayYMD: string): React.CSSProperties => ({
    fontFamily: 'var(--font-read, var(--font-sans))',
    fontSize: 10.5,
    fontWeight: 600,
    color: dayYMD === today ? 'var(--acid-ink, var(--acid))' : ymdToIsoDow(dayYMD) >= 6 ? 'var(--ink-4)' : 'var(--ink-3)',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    whiteSpace: 'nowrap',
  });
  /** "MON 7"; `tiny`: "M 7"; `stacked` (rows): the date under the name. */
  function renderDayTitle(dayYMD: string, tiny: boolean, stacked = false) {
    const isToday = dayYMD === today;
    const dayNum = parseInt(dayYMD.slice(8, 10), 10);
    return (
      <>
        <span style={{ display: 'inline-flex', alignItems: 'center', flexDirection: stacked ? 'column' : 'row', gap: stacked ? 1 : tiny ? 3 : 6 }}>
        <span>{tiny ? DAY_LABELS[ymdToIsoDow(dayYMD) - 1]!.slice(0, 1) : DAY_LABELS[ymdToIsoDow(dayYMD) - 1]}</span>
        <span
          data-testid={`week-col-date-${dayYMD}`}
          style={{
            fontFamily: 'var(--font-read, var(--font-sans))',
            fontSize: tiny ? 12 : 14,
            fontWeight: 600,
            letterSpacing: 0,
            fontVariantNumeric: 'tabular-nums',
            lineHeight: 1,
            minWidth: tiny ? 18 : 24,
            height: tiny ? 18 : 24,
            padding: '0 4px',
            boxSizing: 'border-box',
            borderRadius: 999,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            // Days gone by step back a little; today is the accent circle.
            color: isToday ? 'var(--ink-on-bright)' : dayYMD < today ? 'var(--ink-3)' : 'var(--ink)',
            background: isToday ? 'var(--acid)' : 'transparent',
          }}
        >
          {dayNum}
        </span>
        </span>
      </>
    );
  }
  /** What was recorded on a day (its own piece of a span over midnight); nothing when there is none. */
  function renderDayTracked(dayYMD: string) {
    if (!layers.recorded) return null;
    const min = Math.round((realityByDay.get(dayYMD) ?? []).filter((s) => s.kind === 'work').reduce((a, s) => a + (s.endMin - s.startMin), 0));
    if (min <= 0) return null;
    return <span data-testid={`week-col-tracked-${dayYMD}`} title="Tracked this day" style={{ letterSpacing: 0, textTransform: 'none', fontWeight: 500, fontSize: 10.5, color: 'var(--ink-4)', fontVariantNumeric: 'tabular-nums' }}>{fmtDur(min)}</span>;
  }
  /** KRNL0's own all-day events on a day: in the week one bar over its days, elsewhere a chip with its name. */
  function renderOwnAllDay(dayYMD: string, chips = axis.rows || singleDay) {
    let top = -1;
    allDayLanes.forEach((l, i) => { if (l.some((h) => allDayEventOn(h, dayYMD))) top = i; });
    return allDayLanes.slice(0, top + 1).map((lane, i) => {
      const h = lane.find((x) => allDayEventOn(x, dayYMD));
      if (!h) return chips ? null : <div key={`ad-${i}`} aria-hidden style={{ height: 20, flexShrink: 0 }} />;
      const from = !chips && h.startsOn! < dayYMD;
      const to = !chips && h.endsOn! > dayYMD;
      const named = !from || dayYMD === weekDays[0];
      // The name runs over the bar's other days, so it is never cut at one column.
      const span = chips ? 1 : weekDays.filter((d) => d >= dayYMD && d <= h.endsOn!).length;
      const tone = `var(--pick-${h.color})`;
      return (
        <button
          key={`ad-${i}`}
          type="button"
          data-testid={`calendar-allday-${h.id}`}
          data-date={dayYMD}
          className="nodrag"
          title={`${h.name} · all day · ${dayRangeWords(h.startsOn!, h.endsOn!)}`}
          onClick={(e) => { e.stopPropagation(); setCtxMenu(null); setInfoPopup({ taskId: `habit-${h.id}`, x: e.clientX, y: e.clientY, routine: { h, date: h.startsOn!, startMin: 540, endMin: 600 } }); }}
          onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setInfoPopup(null); setCtxMenu({ x: e.clientX, y: e.clientY, items: allDayMenu(h, e.clientX, e.clientY) }); }}
          style={{
            position: 'relative', flexShrink: 0, boxSizing: 'border-box', border: 'none', cursor: 'pointer', textAlign: 'left', color: 'var(--ink)',
            fontFamily: 'var(--font-sans)', fontSize: 11, fontWeight: 600, lineHeight: chips ? '14px' : '20px',
            ...(chips ? { minHeight: 18, padding: '2px 6px', whiteSpace: 'normal', overflowWrap: 'anywhere' } : { height: 20, padding: '0 6px', whiteSpace: 'nowrap' }),
            background: `color-mix(in srgb, ${tone} 30%, var(--paper-2))`,
            borderRadius: `${from ? 0 : 5}px ${to ? 0 : 5}px ${to ? 0 : 5}px ${from ? 0 : 5}px`,
            // Its days touch: the columns' own padding is bridged.
            marginLeft: from ? -3 : 0, marginRight: to ? -3 : 0,
          }}
        >
          {named && <span style={chips ? undefined : { position: 'relative', zIndex: 1, display: 'block', width: `calc(${span * 100}% + ${(span - 1) * 18}px)`, overflow: 'hidden', textOverflow: 'ellipsis', pointerEvents: 'none' }}>{h.name}</span>}
        </button>
      );
    });
  }
  function allDayMenu(h: Habit, x: number, y: number): ContextMenuItem[] {
    return [
      { header: true, label: `${h.name} · ${dayRangeWords(h.startsOn!, h.endsOn!)}`, onSelect: () => {} },
      { label: 'Edit event…', icon: <MenuIcon name="rename" />, onSelect: () => editEventCard(h, h.startsOn!, x, y, '09:00') },
      colourMenuItem({
        value: h.color ?? null, shown: `var(--pick-${h.color ?? 'acid'})`, icon: <MenuIcon name="color" />, testId: 'menu-event-colour',
        onPick: (c) => { if (c) void habitMotherCommand('habit.setColor', { id: h.id, color: c }); },
      }),
      { label: 'Delete event', icon: <MenuIcon name="delete" />, danger: true, divider: true, onSelect: () => { void deleteRoutine(h.id); } },
    ];
  }
  /** A day's things with no hour: all-day events, deadlines, plans for any time, all-day events of other calendars. */
  function renderAnyTime(dayYMD: string) {
    return (
      <>
        {renderOwnAllDay(dayYMD)}
        {(dueByDay.get(dayYMD) ?? []).map((d) => d.kind === 'deadline' ? (
          <div
            key={`dl-${d.id}`}
            data-testid={`calendar-deadline-${d.id}`}
            className="nodrag"
            lang="en"
            title={`Deadline: ${d.text}${d.plannedOn ? ` · planned ${new Date(`${d.plannedOn}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}`}
            style={{
              minHeight: 18, lineHeight: '14px', padding: '1px 4px', borderRadius: 4, boxSizing: 'border-box', cursor: 'default',
              fontFamily: 'var(--font-sans)', fontSize: 11, fontWeight: 500, whiteSpace: 'normal', overflowWrap: 'anywhere', hyphens: 'auto',
              border: `1px dashed ${d.overdue ? 'var(--rust)' : dayYMD === todayYMD() ? 'var(--acid-ink, var(--acid))' : 'var(--ink-4)'}`,
              background: 'transparent', color: d.overdue ? 'var(--rust)' : dayYMD === todayYMD() ? 'var(--acid-ink, var(--acid))' : 'var(--ink-2)',
            }}
          >
            <DueFlag />
            {d.text}
          </div>
        ) : (
          <div
            key={`p-${d.id}`}
            data-testid={`calendar-day-only-${d.id}`}
            className="nodrag"
            lang="en"
            title={`${d.text} — this day, any time. Drag it into the hours to give it a time, or to another day.`}
            // Decision 63 — the one engine.
            onPointerDown={(e) => beginCalendarDrag(e, { item: { kind: 'task', id: d.taskId ?? d.id, ...(d.taskId ? {} : { itemOnly: true }), name: d.text, tone: d.taskId ? toneVarForTask(d.taskId) : 'var(--acid)', lenMin: d.plannedMin ?? 30, plannedMin: d.plannedMin ?? 30 } })}
            style={{
              minHeight: 18, lineHeight: '14px', padding: '1px 5px', borderRadius: 4, boxSizing: 'border-box', cursor: 'grab',
              fontFamily: 'var(--font-sans)', fontSize: 11, fontWeight: 600, whiteSpace: 'normal', overflowWrap: 'anywhere', hyphens: 'auto',
              border: `1px solid ${d.overdue ? 'color-mix(in srgb, var(--rust) 60%, transparent)' : 'var(--paper-3)'}`,
              background: 'var(--paper-2)', color: d.overdue ? 'var(--rust)' : 'var(--ink)',
            }}
          >
            {d.taskId && <span aria-hidden style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: toneVarForTask(d.taskId), marginRight: 4, verticalAlign: '1px' }} />}
            {d.text}
          </div>
        ))}
        {/* Decision 64: all-day events of other calendars (Look A), read-only. */}
        {(linkedByDay.allDay.get(dayYMD) ?? []).map(({ link, ev }) => {
          const look = linkedLook(link.color);
          return (
            <button
              key={`ln-${link.id}-${ev.id}`}
              type="button"
              data-testid={`calendar-linked-allday-${ev.id}`}
              className="nodrag"
              lang="en"
              title={`${ev.title} · all day · from ${link.name}`}
              onClick={(e) => { e.stopPropagation(); setLinkedInfo({ link, ev, x: e.clientX, y: e.clientY }); }}
              style={{
                minHeight: 18, lineHeight: '14px', padding: '1px 5px', borderRadius: 4, boxSizing: 'border-box', cursor: 'pointer', textAlign: 'left',
                display: 'flex', alignItems: 'flex-start', gap: 4,
                fontFamily: 'var(--font-sans)', fontSize: 11, fontWeight: 600, whiteSpace: 'normal', overflowWrap: 'anywhere', hyphens: 'auto',
                border: `1px solid ${look.border}`, background: look.bg, color: look.text,
              }}
            >
              <span style={{ flex: 1, minWidth: 0 }}>{ev.title}</span>
              <span aria-hidden style={{ flexShrink: 0, display: 'inline-flex', marginTop: 2, color: look.mark }}><KindIcon kind="linked" size={10} strokeWidth={2.4} /></span>
            </button>
          );
        })}
      </>
    );
  }
  function renderHourPager() {
    return (
      <span data-testid="calendar-hour-pager" style={{ display: 'inline-flex', gap: 0 }}>
        <button type="button" className="nodrag" aria-label={`Earlier hours (now ${String(win.startHour).padStart(2, '0')}–${String(win.endHour).padStart(2, '0')})`}
          title="Earlier hours" disabled={win.startHour === 0}
          onClick={() => flipHours(-1)} style={hourPagerBtn(win.startHour === 0)}><CalIcon name={axis.rows ? 'prev' : 'chevUp'} size={12} /></button>
        <button type="button" className="nodrag" aria-label={`Later hours (now ${String(win.startHour).padStart(2, '0')}–${String(win.endHour).padStart(2, '0')})`}
          title="Later hours" disabled={win.endHour >= rowCount}
          onClick={() => flipHours(1)} style={hourPagerBtn(win.endHour >= rowCount)}><CalIcon name={axis.rows ? 'next' : 'chevDown'} size={12} /></button>
      </span>
    );
  }
  /** A day's hours and everything on them. */
  function renderDayHours(dayYMD: string) {
    const isToday = dayYMD === today;
    return (
      <div
        key={dayYMD}
        data-testid={`week-col-${dayYMD}`}
        data-cal-day={dayYMD}
        className="nodrag"
        onContextMenu={(e) => handleColumnContextMenu(dayYMD, e)}
        onPointerDown={(e) => onColumnPointerDown(dayYMD, e)}
        onPointerMove={(e) => { peekAt(dayYMD, e); onColumnPointerMove(dayYMD, e); }}
        onPointerLeave={() => { peekAt(null); if (rtHover) setRtHover(null); }}
        onClick={(e) => handleColumnClick(dayYMD, e)}
        onDoubleClick={(e) => handleColumnDoubleClick(dayYMD, e)}
        style={{
          ...(axis.rows
            // Exactly 24 hours long; as thick as the window gives it, or as its lanes need.
            ? { flex: 'none', display: 'flex', width: rh(rowCount), margin: `0 ${ROW_PAD}px`, minHeight: dayMinPx(dayYMD) }
            : { flex: 1 }),
          position: 'relative',
          // Today: a light wash (its name in the header is the marker).
          background: isToday && !singleDay ? 'var(--k-cal-today, color-mix(in srgb, var(--ink) 3.5%, transparent))' : 'transparent',
          // borderLeft moved to the absolute overlay above so lines
          // span the full scroll content, not just clientHeight.
          // Phone week: each day is a snap point, all the same width as its name above.
          ...(phoneWeek ? { minWidth: 0, scrollSnapAlign: 'start' } : {}),
        }}
      >
        {/* Hour rows — drop targets (15-min snap computed from mouse Y at drop time) */}
        {Array.from({ length: rowCount }, (_, rowIdx) => {
          const hour = hourRange.start + rowIdx;
          return (
            <div
              key={hour}
              className="krnl-calendar-cell"
              data-testid={`week-cell-${dayYMD}-${String(hour).padStart(2, '0')}`}
              data-day={dayYMD}
              data-hour={hour}
              style={{
                ...(axis.rows ? { width: rh(1), flex: 'none', borderRight: `1px solid ${CAL_HOUR_LINE}` } : { height: rh(1), borderBottom: `1px solid ${CAL_HOUR_LINE}` }),
                boxSizing: 'border-box',
                // A faint dashed half-hour line once the hours are tall enough
                // (owner, 2026-12-09: removed, then "the lines were a good
                // idea, just less opacity"): it marks where a plan can land.
                backgroundImage: subMarks.length > 0 ? (axis.rows ? CAL_HALF_LINE_ROWS : CAL_HALF_LINE) : undefined,
                backgroundSize: subMarks.length > 0 ? (axis.rows ? '1px 6px' : '6px 1px') : undefined,
                backgroundPosition: subMarks.length > 0 ? (axis.rows ? '50% 0' : '0 50%') : undefined,
                backgroundRepeat: subMarks.length > 0 ? (axis.rows ? 'repeat-y' : 'repeat-x') : undefined,
              }}
            />
          );
        })}

        {/* Issue #166 — tracked reality as background highlights
            (zIndex 0, no pointer events — behind habits and tasks) */}
        {/* F93 — the box being drawn (and kept while its card is open). */}
        {drawBox && (() => {
          // Its part on this column (it may run on into the next day, or start the day before).
          const off = dayYMD === drawBox.day ? 0 : dayYMD === addDays(drawBox.day, 1) ? 1440 : dayYMD === addDays(drawBox.day, -1) ? -1440 : null;
          if (off === null) return null;
          const s0 = Math.min(drawBox.a, drawBox.b);
          const e0 = Math.max(drawBox.a, drawBox.b);
          const ps = Math.max(0, s0 - off);
          const pe = Math.min(1440, e0 - off);
          if (pe <= ps) return null;
          const sm = (m: number) => ((m % 1440) + 1440) % 1440;
          return (
            <div data-testid={off === 0 ? 'cal-drag-box' : 'cal-drag-box-more'} style={{ position: 'absolute', ...(axis.rows ? laneCss(dayYMD, { lane: 0, lanes: 1 }, { start: 1, end: 1 }) : axis.lane(3, 3)), ...axis.time(rh(ps / 60), rh((pe - ps) / 60)), zIndex: 6, boxSizing: 'border-box', pointerEvents: 'none',
              borderRadius: axis.corners(s0 - off >= 0 ? 7 : 0, e0 - off <= 1440 ? 7 : 0),
              background: 'color-mix(in srgb, var(--acid) 14%, transparent)', border: '1.5px solid color-mix(in srgb, var(--acid) 70%, transparent)', padding: '3px 6px', overflow: axis.rows ? 'visible' : 'hidden' }}>
              {off === 0 && <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 500, color: 'var(--acid-ink, var(--acid))', whiteSpace: 'nowrap' }}>{hmOfMin(sm(s0))} → {hmOfMin(sm(e0))}</span>}
            </div>
          );
        })()}
        {renderSleep(dayYMD)}
        {renderRoutineBands(dayYMD)}
        {renderLinkedBlocks(dayYMD)}
        {renderRealityBlocks(dayYMD)}

        {/* App open / close markers (thin dashed lines). */}
        {/* App open / close times are still recorded (time log), but no longer drawn: the user found the lines noisy. */}

        {/* Habit blocks (zIndex: 1 — behind tasks) */}
        {renderHabitBlocks(dayYMD)}

        {/* Task blocks rendered as absolute-positioned children */}
        {renderTaskBlocks(dayYMD)}

        {/* Rows: the days are not all as thick, so each carries its own part of the now line. */}
        {axis.rows && todayColIndex >= 0 && <NowTick at={rh(nowMin / 60)} nowMin={nowMin} today={isToday} dotY={layers.recorded ? trackLeft + trackW / 2 : 0} />}

      </div>
    );
  }

  /** Rows: the days under each other, the hours along the top. */
  function renderRows() {
    const labelStep = [1, 2, 3, 4, 6].find((step) => step * rowHeight >= 26) ?? 6;
    return (
      <RowsGrid
        days={weekDays}
        namesWidth={namesW}
        anyWidth={anyW}
        hoursLength={rh(rowCount)}
        corner={win.pages > 1 && !onPhone ? renderHourPager() : singleDay ? null : <span className="cal-rows__week" title={`Week ${isoWeekOf(weekDays[0]!)}`}>W{isoWeekOf(weekDays[0]!)}</span>}
        onScaleDown={gutterDrag}
        scale={(
          <>
            {Array.from({ length: rowCount }, (_, hour) => (
              hour % labelStep === 0 && !(todayColIndex >= 0 && Math.abs(((hour * 60 - nowMin) / 60) * rowHeight) < 26)
                ? <span key={hour} className="cal-rows__hour" style={{ left: rh(hour) }}>{String(hour).padStart(2, '0')}</span>
                : null
            ))}
            {todayColIndex >= 0 && <span data-testid="calendar-now-time" className="cal-rows__now" aria-label={`Now ${fmtMinOfDay(nowMin)}`} style={{ left: rh(nowMin / 60) }}>{fmtMinOfDay(nowMin)}</span>}
          </>
        )}
        name={singleDay ? null : (dayYMD) => (
          <div data-testid={`week-col-header-${dayYMD}`} data-today-col={dayYMD === today ? 'true' : undefined} className="cal-rows__title" style={dayTitleStyle(dayYMD)}>
            {renderDayTitle(dayYMD, onPhone, true)}
            {renderDayTracked(dayYMD)}
          </div>
        )}
        anyTime={(dayYMD) => (
          <div data-testid={`calendar-anytime-${dayYMD}`} data-cal-anytime={dayYMD} className={`cal-anytime${anyHot === dayYMD ? ' is-hot' : ''}`} title="Any time that day: drop a plan here to put it on a day with no hour; drag it into the hours to give it a time"
            style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, padding: anyInRows ? '3px 4px' : 0 }}>
            {renderAnyTime(dayYMD)}
          </div>
        )}
        hours={renderDayHours}
        overlay={<CalendarGhostLayer axis={axis} rowHeight={rowHeight} rowCount={rowCount} planLeft={railPxFor} />}
      />
    );
  }

  // Anything with no hour this week (plans for any time, deadlines): the any-time band shows it.
  const anyItems = weekDays.some((d) => ownAllDayOn(d).length > 0 || (dueByDay.get(d) ?? []).length > 0);
  return (
    <div
      ref={rootRef}
      data-cal-surface="week"
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        overflow: 'hidden',
        userSelect: 'none',
        position: 'relative',
      }}
    >
      {/* Sub-header: [←] Week of {Month D} [→] — parts give way to its width (cal-subhead in CSS). */}
      {/* window-frame.md — the standard time row. */}
      {phoneSwitch ? <>
      <div className="cal-subhead kw-range">
        <button type="button" className="kw-btn" data-testid="week-prev" onClick={handlePrev} aria-label="Previous">
          <CalIcon name="prev" size={13} />
        </button>
        {phoneSwitch ?? <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, minWidth: 0, flex: 1 }}>
          <span
            data-testid="week-label"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              color: 'var(--ink-1)',
              letterSpacing: '0.04em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              minWidth: 0,
            }}
          >
            {/* Narrow: "Nov 2", never a cut "Nove…" (new-user review 1.6). */}
            {singleDay ? weekLabel : <><span className="cal-weekof">Week of </span><span className="cal-wl-long">{weekLabel}</span><span className="cal-wl-short">{parseYMD(baseYMD).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span></>}
            {singleDay && layers.recorded && (() => {
              const day = weekDays[0]!;
              const min = Math.round((realityByDay.get(day) ?? []).filter((x) => x.kind === 'work').reduce((acc, x) => acc + (x.endMin - x.startMin), 0));
              return min > 0 ? <span data-testid={`week-col-tracked-${day}`} title="Recorded this day" style={{ marginLeft: 8, color: 'var(--ink-3)' }}>{fmtDur(min)}</span> : null;
            })()}
          </span>



          {/* #9 — jump to the current week (like the clock's "now"). */}
          <button
            type="button"
            data-testid="week-today"
            onClick={setToday}
            title="Jump to this week"
            className="kw-btn kw-btn--word"
          >
            Today
          </button>

        </div>}
        {singleDay && !useAgenda && win.pages > 1 && !axis.rows && (
          <span data-testid="calendar-hour-pager" style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
            <button type="button" className="kw-btn nodrag" aria-label={`Earlier hours (now ${String(win.startHour).padStart(2, '0')}–${String(win.endHour).padStart(2, '0')})`}
              title="Earlier hours" disabled={win.startHour === 0}
              onClick={() => flipHours(-1)}><CalIcon name="chevUp" size={12} /></button>
            <button type="button" className="kw-btn nodrag" aria-label={`Later hours (now ${String(win.startHour).padStart(2, '0')}–${String(win.endHour).padStart(2, '0')})`}
              title="Later hours" disabled={win.endHour >= rowCount}
              onClick={() => flipHours(1)}><CalIcon name="chevDown" size={12} /></button>
          </span>
        )}
        <button type="button" className="kw-btn" data-testid="week-next" onClick={handleNext} aria-label="Next">
          <CalIcon name="next" size={13} />
        </button>
      </div>
      </> : <>
      {/* Day view: the arrows, the day and its recorded total sit in the Calendar's
          header (owner, 2026-12-10: two lines at most); the hour pager is in the
          any-time row's corner, as in the week. */}
      {(() => {
        const nav = (
        <DateNav
          onPrev={handlePrev}
          onNext={handleNext}
          prevLabel={singleDay ? 'Previous day' : 'Previous week'}
          nextLabel={singleDay ? 'Next day' : 'Next week'}
          testIds={{ prev: 'week-prev', next: 'week-next', label: 'week-label' }}
          minLabel={singleDay ? (navCompact ? '3.4em' : '7.4em') : (navCompact ? '3.6em' : '7.2em')}
          {...(navToday ? { onLabel: navToday } : {})}
          label={singleDay ? (
            <>
              {navCompact
                ? `${parseYMD(weekDays[0]!).toLocaleDateString('en-GB', { weekday: 'short' })} ${parseYMD(weekDays[0]!).getDate()}`
                : parseYMD(weekDays[0]!).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
              {layers.recorded && !navCompact && (() => {
                const day = weekDays[0]!;
                const min = Math.round((realityByDay.get(day) ?? []).filter((x) => x.kind === 'work').reduce((acc, x) => acc + (x.endMin - x.startMin), 0));
                return min > 0 ? <span data-testid={`week-col-tracked-${day}`} title="Recorded this day" style={{ marginLeft: 8, color: 'var(--ink-3)', fontWeight: 500 }}>{fmtDur(min)}</span> : null;
              })()}
            </>
          ) : weekRangeLabel(weekDays[0]!, weekDays[weekDays.length - 1]!, navCompact)}
        />
        );
        // In the Calendar's header; a row of its own where there is no header (an embedded week).
        // A week wide enough shows only its name there: its arrows are at the two ends of the day row.
        if (navSlot && !singleDay && !tinyDays && !navToday && !axis.rows) {
          return createPortal(<DateNav bare label={weekRangeLabel(weekDays[0]!, weekDays[weekDays.length - 1]!, navCompact)} onPrev={handlePrev} onNext={handleNext} prevLabel="Previous week" nextLabel="Next week" minLabel={navCompact ? '3.6em' : '7.2em'} testIds={{ label: 'week-label' }} />, navSlot);
        }
        return navSlot ? createPortal(nav, navSlot) : <div className="cal-subhead kw-range" style={{ justifyContent: 'center' }}>{nav}</div>;
      })()}
      </>}

      {/* Day names (Mon–Sun), with the hour pager in the corner above the time
          gutter. In the day view the time row already names the day, so this row
          is not drawn there (window-frame.md: no repeated rows). */}
      {!singleDay && !axis.rows && <div
        className="cal-dayrow"
        style={{
          display: 'flex',
          flexShrink: 0,
          paddingRight: sbW,
          position: 'relative',
        }}
      >
        {/* The week's arrows at the two ends of the day row (owner, 2026-12-10). */}
        {navSlot && !tinyDays && <button type="button" className="cal-rowarrow nodrag" style={{ left: GUTTER_WIDTH + 4 }} data-testid="week-prev" aria-label="Previous week" title="Previous week" onClick={handlePrev}><CalIcon name="prev" size={12} /></button>}
        {navSlot && !tinyDays && <button type="button" className="cal-rowarrow nodrag" style={{ right: sbW + 4 }} data-testid="week-next" aria-label="Next week" title="Next week" onClick={handleNext}><CalIcon name="next" size={12} /></button>}
        {/* The corner over the hours: the week's number, set like the hours below it. */}
        <div style={{ width: GUTTER_WIDTH, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', paddingRight: 8, boxSizing: 'border-box', fontFamily: 'var(--font-read, var(--font-sans))', fontSize: 11, fontWeight: 500, color: 'var(--ink-4)', fontVariantNumeric: 'tabular-nums' }} title={`Week ${isoWeekOf(weekDays[0]!)}`}>
          W{isoWeekOf(weekDays[0]!)}
        </div>
        <PhoneDayStrip on={phoneWeek} stripRef={dayStripRef}>
        {weekDays.map((dayYMD, dayIdx) => {
          const isToday = dayYMD === today;
          return (
            <div
              key={dayYMD}
              data-testid={`week-col-header-${dayYMD}`}
              data-today-col={isToday ? 'true' : undefined}
              style={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                // The first and last day make room for the week's arrows.
                padding: `5px ${navSlot && !tinyDays && dayIdx === weekDays.length - 1 ? 28 : 0}px 5px ${navSlot && !tinyDays && dayIdx === 0 ? 28 : 0}px`,
                // One line per day: MON 7, then the tracked time small and quiet
                // beside it (owner, 2026-12-11: a second line under the day "takes
                // two layers" and touched today's circle).
                ...dayTitleStyle(dayYMD),
                overflow: 'hidden',
              }}
            >
              {/* The weekday small, the date large (owner, 2026-11-21: "MON 16" in
                  one small grey line was hard to read). Today's date sits in an
                  accent circle. A narrow day (the Station week) shows "S 7". */}
              {renderDayTitle(dayYMD, tinyDays)}
              {/* The day's tracked total, beside its name (F29) — when it fits. */}
              {colPxNow >= 110 && renderDayTracked(dayYMD)}
            </div>
          );
        })}
        </PhoneDayStrip>
      </div>}

      {/* Decision 40 — the ANY TIME strip, always under the day names. A plan
          dropped here (a Todo row or a block from the hours) is on that day
          with no time; a chip dragged into the hours gets that time. Plans
          are solid chips, deadlines dashed flags. It grows with its content. */}
      {!useAgenda && !axis.rows && (
        <div data-testid="calendar-day-only-row" style={{ position: 'relative', display: 'flex', flexShrink: 0, borderBottom: '1px solid var(--paper-3)', minHeight: anyItems ? 26 : 8, paddingRight: sbW }}>
          <div title="Any time that day: drop a plan here to put it on a day with no hour; drag it into the hours to give it a time" style={{ width: GUTTER_WIDTH, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', paddingRight: win.pages > 1 ? 4 : 7, boxSizing: 'border-box', color: 'var(--ink-3)' }} aria-label="Any time">{win.pages > 1 ? (
            // Zoomed week: the hour pager sits here (the day row's corner holds the week's arrows).
            renderHourPager()
          ) : (
            /* Owner, 2026-12-09: an icon instead of the words ANY TIME, in every theme: a clock with an open, dotted rim (no set hour).
               2026-12-10: only when the week has something with no hour (an empty band is just a slim drop strip). */
            // Owner, 2026-12-11: no icon here; the band explains itself by its chips (title on hover).
            null
          )}</div>
          <PhoneDayStrip on={phoneWeek} stripRef={anyStripRef} anyTime>
          {weekDays.map((dayYMD) => (
            <div
              key={dayYMD}
              data-testid={`calendar-anytime-${dayYMD}`}
              data-cal-anytime={dayYMD}
              className={`cal-anytime${anyHot === dayYMD ? ' is-hot' : ''}`}
              // One band with the day names above: no column lines, the chips sit under their day.
              style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, padding: anyItems ? '3px 3px 5px' : 0 }}
            >
              {renderAnyTime(dayYMD)}
            </div>
          ))}
          </PhoneDayStrip>
          {/* The note about the other calendars lives in this strip when it is empty: no row of its own. */}
          {layers.linked && layers.linkedNote && weekDays.length > 0 && weekDays.every((d) => !ownAllDayOn(d).length && !(dueByDay.get(d) ?? []).length && !(linkedByDay.allDay.get(d) ?? []).length) && (
            <div style={{ position: 'absolute', top: 0, bottom: 0, left: GUTTER_WIDTH, right: sbW, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 8px', pointerEvents: 'none', minWidth: 0 }}>
              <LinkedEmptyHint inline links={shownLinks} fromYMD={weekDays[0]!} toYMD={weekDays[weekDays.length - 1]!} period={singleDay ? 'this day' : 'this week'} onJump={(d) => onCommand('calendar.setAnchor', { date: d })} onHide={() => onCommand('calendar.setLayers', { linkedNote: false })} />
            </div>
          )}
        </div>
      )}


      {/* Decision 64 — nothing from the other calendars in the days shown: say where the next is.
          In the hours view the note sits inside the empty ANY TIME strip (above); only the list has it as a line. */}
      {(useAgenda || (axis.rows && !anyInRows)) && layers.linked && layers.linkedNote && weekDays.length > 0 && (
        <LinkedEmptyHint links={shownLinks} fromYMD={weekDays[0]!} toYMD={weekDays[weekDays.length - 1]!} period={singleDay ? 'this day' : 'this week'} onJump={(d) => onCommand('calendar.setAnchor', { date: d })} onHide={() => onCommand('calendar.setLayers', { linkedNote: false })} />
      )}
      {useAgenda && renderAgenda(weekDays[0]!)}
      {!useAgenda && singleDay && narrowDay && (
        <button
          type="button"
          data-testid="calendar-show-list"
          onClick={() => setLayoutPref('list')}
          style={{ position: 'absolute', right: 8, bottom: 40, zIndex: 5, display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: 'var(--font-mono)', fontSize: 11, padding: '4px 8px', borderRadius: 4, border: '1px solid var(--paper-3)', background: 'var(--paper)', color: 'var(--ink-2)', cursor: 'pointer' }}
        >
          <CalIcon name="list" /> list
        </button>
      )}

      {/* Grid body: gutter + 7 columns — flex-fills the calendar card and
          scrolls smoothly (Decision 58). */}
      <div
        ref={gridBodyRef}
        className={`krnl-week-grid${wheelToCanvas ? '' : ' nowheel'}${phoneWeek ? ' cal-pweek' : ''}`}
        data-css-rows={cssRows ? 'true' : undefined}
        data-cal-dir={axis.direction}
        data-testid="calendar-grid-body"
        data-phone-week={phoneWeek ? 'true' : undefined}
        data-wheel={wheelToCanvas ? 'canvas' : 'calendar'}
        onWheel={(e) => { if (!wheelToCanvas && !e.ctrlKey && !e.metaKey) e.stopPropagation(); }}
        onScroll={(e) => {
          const t = axis.scrollPos(e.currentTarget);
          // Phone week: the day names and the any-time strip follow the days sideways (written straight to the DOM, in the same frame).
          if (phoneWeek) syncPhoneStrips(e.currentTarget.scrollLeft);
          window.requestAnimationFrame(() => setGridTop(t));
        }}
        onDragOver={(e) => {
          // Held near the hours' first or last edge while dragging: they glide on.
          const way = atHoursEdge(e, e.currentTarget.getBoundingClientRect());
          if (way) axis.setScrollPos(e.currentTarget, axis.scrollPos(e.currentTarget) + way * 10);
        }}
        style={{
          display: useAgenda ? 'none' : 'flex',
          flex: 1,
          minHeight: 0,
          overflowX: phoneWeek || axis.rows ? 'auto' : 'hidden',
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          position: 'relative',
          // (Rows have their room inside, beside the names that stay put.)
          padding: axis.rows ? 0 : `${GRID_PAD}px 0`,
          // Phone week: one day per snap, its left edge just right of the fixed hours.
          ...(phoneWeek ? { scrollSnapType: 'x mandatory', scrollPaddingLeft: GUTTER_WIDTH, overscrollBehaviorX: 'contain' } : {}),
          ...(cssRows ? { containerType: 'size', ['--rh' as string]: hourCss(zoomK) } : {}),
        }}
      >
        {axis.rows ? renderRows() : (
        <PhoneWeekRow on={phoneWeek}>
        {/* Time gutter — drag it up or down to zoom the hours (Decision 58). */}
        <div
          data-testid="calendar-gutter"
          onPointerDown={gutterDrag}
          title="Drag up or down to zoom the hours (or pinch, or Ctrl + scroll)"
          className="cal-gutter nodrag"
          style={{
            width: GUTTER_WIDTH,
            flexShrink: 0,
            position: 'relative',
            cursor: 'ns-resize',
            touchAction: 'none',
            alignSelf: 'flex-start',
            height: rh(rowCount),
            // Phone week: the hours stay put while the days pass under them
            // (above the blocks, below the drop line and its time).
            ...(phoneWeek ? { position: 'sticky', left: 0, zIndex: 7, background: 'var(--paper)' } : {}),
          }}
        >
          {Array.from({ length: rowCount }, (_, i) => {
            const hour = hourRange.start + i;
            // Decision 61 — readable hours at any size: labels stay at least
            // 22 px apart (every 1, 2, 3, 4 or 6 hours, on whole steps from
            // midnight), each on its own hour's line; the time now hides only
            // a label it really covers (it hid four hours on small rows).
            const labelStep = [1, 2, 3, 4, 6].find((step) => step * rowHeight >= 22) ?? 6;
            const labelled = hour % labelStep === 0;
            const underNow = todayColIndex >= 0 && Math.abs(((hour * 60 - nowMin) / 60) * rowHeight) < 15;
            return (
              <div
                key={hour}
                style={{
                  height: rh(1),
                  position: 'relative',
                  boxSizing: 'border-box',
                }}
              >
                {/* Top-of-hour label, e.g. "13". Only whole hours in the window
                    are labelled: the leftover slice under the last whole hour
                    keeps its lines but no half-cut label. */}
                <span
                  style={{
                    // On its hour's line (Decision 58), the right of the gutter.
                    position: 'absolute',
                    top: -6,
                    right: 8,
                    // The "now" time takes this label's place when it would sit on it.
                    visibility: underNow ? 'hidden' : undefined,
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    fontVariantNumeric: 'tabular-nums',
                    color: 'var(--ink-3)',
                    lineHeight: '12px',
                    pointerEvents: 'none',
                  }}
                >
                  {labelled ? String(hour).padStart(2, '0') : ''}
                </span>
                {/* Only the hours are labelled (owner, 2026-11-21: the ":30" under
                    every hour was clutter). Half hours are a faint line in the grid. */}
              </div>
            );
          })}
          {/* Decision 55 — the time now, in the gutter on the now-line. */}
          {todayColIndex >= 0 && (
            <span
              data-testid="calendar-now-time"
              aria-label={`Now ${fmtMinOfDay(nowMin)}`}
              style={{
                position: 'absolute', right: 5, top: rh(nowMin / 60, -8), height: 16, padding: '0 4px', boxSizing: 'border-box',
                display: 'inline-flex', alignItems: 'center', borderRadius: 4, zIndex: 2,
                fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 600, fontVariantNumeric: 'tabular-nums', lineHeight: 1,
                // Its text colour comes from the theme: white on a light now-line was unreadable (owner, 2026-12-09).
                color: 'var(--k-now-ink, #fff)', background: 'color-mix(in srgb, var(--k-now, #ef4444) 84%, #000)', pointerEvents: 'none',
              }}
            >
              {fmtMinOfDay(nowMin)}
            </span>
          )}
        </div>

        {/* 7 day columns */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            position: 'relative',
            // Force the cols container to the natural content height (24 *
            // rowHeight) instead of stretching to gridBodyRef's clientHeight.
            // Without this, the cols container is a flex child of an overflow-
            // scroll container and align-items:stretch (default) sizes it to
            // the visible viewport — so day-separator borders only span the
            // visible portion, terminating at the scrollbar bottom. Hour cells
            // inside still overflow below (they have explicit rowHeight each),
            // but separator lines are tied to col height. Setting minHeight
            // matches scrollHeight and lets the overlay span the full grid.
            // Plus the part of an hour the panel shows past the last whole
            // hour, so every page (the last too) starts on a whole hour.
            minHeight: rh(rowCount),
            height: rh(rowCount),
          }}
        >
          {/* Day-separator lines overlay — absolute layer sized to the full
              content height so the lines never truncate at the scrollbar
              edge. pointer-events:none so drop handlers underneath still fire.
              Bug fix 2026-05-15. */}
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              pointerEvents: 'none',
              zIndex: 0,
            }}
          >
            {Array.from({ length: dayCount }, (_, i) => (
              <div
                key={i}
                style={{
                  flex: 1,
                  borderLeft: i > 0 ? `1px solid ${CAL_DAY_LINE}` : undefined,
                }}
              />
            ))}
          </div>
          {/* Decision 61 — the one ghost of this grid (every drag and resize). */}
          <CalendarGhostLayer rowHeight={rowHeight} rowCount={rowCount} planLeft={railPxFor} />
          {weekDays.map(renderDayHours)}

          {/* NowLine overlay */}
          {todayColIndex >= 0 && (
            <NowLine
              weekStartDate={baseYMD}
              days={dayCount}
              hourRange={hourRange}
              rowHeight={rowHeight}
              {...(cssRows ? { rowUnit: 'var(--rh)' } : {})}
              columnWidth={NOMINAL_COLUMN_WIDTH}
              gutterWidth={0}
              // Decision 59 — the dot sits on today's recorded-time line.
              showDot
              dotX={layers.recorded ? trackLeft + trackW / 2 : 0}
            />
          )}
        </div>
        </PhoneWeekRow>
        )}
      </div>


      <SleepCardHost ref={sleepCard} usualMin={sleep.usualMin} />
      {calMenu && (
        <ContextMenu
          x={calMenu.x}
          y={calMenu.y}
          anchor={calMenu.anchor ?? null}
          align="end"
          onDismiss={() => setCalMenu(null)}
          items={[
            // Decision 64 (owner, 2026-11-22: "highlighted so people actually use it"): first, tinted.
            ...(onOtherCalendars ? [{
              label: shownLinks.length ? 'Your other calendars' : 'Add your calendars',
              icon: <MenuIcon name={shownLinks.length ? 'link' : 'plus'} />,
              hint: shownLinks.length ? `${shownLinks.length} shown` : 'Google · iPhone',
              accent: true, testId: 'calendar-menu-othercals',
              onSelect: () => onOtherCalendars(calMenu.x, calMenu.y),
            } as ContextMenuItem] : []),
            // F95 — which way the days lie (Easy too).
            {
              label: 'Days under each other',
              icon: axis.rows ? <MenuIcon name="check" /> : <span />,
              testId: 'calendar-menu-direction',
              divider: true,
              onSelect: () => onCommand('calendar.setDirection', { direction: axis.rows ? 'columns' : 'rows' }),
            },
            // easy-mode D22 — the layer switches and zoom are Advanced.
            ...(easy ? [] : ([
              ['recorded', 'Recorded time'],
              ['habits', 'Habits'],
              ['routines', 'Repeating events'],
              ['sleep', 'Sleep and naps'],
              ...(sleep.any && layers.sleep ? [['sleepStages', 'Sleep stages'] as const] : []),
              ...(sleep.any && layers.sleep && layers.sleepStages ? [['sleepStagesWeek', 'Stages on every night'] as const] : []),
            ] as const).map(([k, label], i): ContextMenuItem => ({
              label,
              ...(i === 0 ? { divider: true } : {}),
              icon: layers[k] ? <MenuIcon name="check" /> : <span />,
              hint: k === 'sleep' && !sleep.any ? 'needs your Fitbit' : k === 'sleepStages' && layers.sleepStages && !layers.sleepStagesWeek ? 'day, or point at a night' : layers[k] ? 'shown' : 'hidden',
              testId: `calendar-menu-layer-${k}`,
              onSelect: () => toggleLayer(k),
            }))),
            { label: 'Repeating events…', icon: <MenuIcon name="repeat" />, divider: true, onSelect: () => setEventsOpen({ x: calMenu.x, y: calMenu.y }) },
            // Decision 59 — zoom is a gesture (pinch, Ctrl + scroll, drag the
            // hours), and here too for anyone who doesn't know the gesture.
            { label: 'Bigger hours', icon: <MenuIcon name="plus" />, hint: 'Ctrl + scroll', divider: true, keepOpen: true, disabled: shownZoom >= CAL_ZOOM_MAX, onSelect: () => zoomTo(shownZoom + CAL_ZOOM_STEP, null) },
            { label: 'Smaller hours', icon: <MenuIcon name="minus" />, hint: 'or pinch', keepOpen: true, disabled: shownZoom <= zoomFloor, onSelect: () => zoomTo(shownZoom - CAL_ZOOM_STEP, null) },
            { label: 'Fit the day', icon: <MenuIcon name="list" />, hint: axis.rows && fillRow <= minHour ? 'as small as it reads' : 'no scroll', disabled: shownZoom <= zoomFloor, onSelect: () => zoomTo(zoomFloor, null) },
          ]}
        />
      )}
      {/* Decision 62 — the Calendar adds only events (once or repeating); tasks
          come from the Todo node. You type in the header field (owner,
          2026-12-10: search or add at the top, no footer): a time in the words
          ("Dentist fri 15:00 1h") shows its ghost where it goes, and its card
          opens under the field; Enter adds it; "every …" opens it on Repeats. */}
      {phoneAdd ? <>
      <div className={`kw-foot ${calAdding ? 'kw-foot--sheet' : 'kw-foot--away'}`} ref={calFootRef}>
        {calAdding ? (
          <>
            <input
              ref={calAddInputRef}
              data-testid="calendar-add-input"
              aria-label="Add an event to the Calendar"
              autoFocus
              value={calAddText}
              placeholder="Add an event — try: Dentist fri 15:00 1h"
              onChange={(e) => { setCalAddText(e.target.value); setCalCardHidden(false); if (!e.target.value.trim()) setCalEvOv({}); }}
              onFocus={() => setCalCardHidden(false)}
              onClick={() => setCalCardHidden(false)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Escape') { setCalAdding(false); setCalAddText(''); setCalOv({}); setCalEvOv({}); return; }
                if (e.key !== 'Enter') return;
                // Decision 62 — Enter adds what the card above shows (as in Todo).
                const ev = calEventDraft();
                if (ev) submitCalEvent(ev.draft, ev.day);
              }}
              onBlur={() => { if (!calAddText.trim()) setCalAdding(false); }}
              style={{ flex: 1, minWidth: 0, background: 'transparent', border: 'none', outline: 'none', fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink)', caretColor: 'var(--acid)' }}
            />
            {calAddText.trim() !== '' && !calCardHidden && (() => {
              // Decision 62 — the event card, live while you type (the same
              // standard as Todo's card): filled from the words, changed with
              // the mouse, added with Enter or its button.
              const ev = calEventDraft();
              if (!ev) return null;
              const r = calAddRowRef.current?.getBoundingClientRect();
              return (
                <EventCard
                  x={0}
                  y={0}
                  day={ev.day}
            dayLabel={new Date(`${ev.day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}
                  initial={ev.draft}
                  allowOnce
                  attached={{
                    value: ev.draft,
                    onChange: (next) => {
                      const words = ev.words;
                      const ov: Partial<EventDraft> = {};
                      if (next.mode !== words.mode) ov.mode = next.mode;
                      if (next.days.join() !== words.days.join()) ov.days = next.days;
                      if (next.time !== words.time) ov.time = next.time;
                      if (next.lengthMin !== words.lengthMin) ov.lengthMin = next.lengthMin;
                if (next.allDay) { ov.allDay = true; if (next.until) ov.until = next.until; }
                      setCalEvOv(ov);
                    },
                    anchorAbove: r ? { left: r.left + 8, top: r.top } : { left: 8, top: window.innerHeight - 60 },
                    anchorEl: () => calAddRowRef.current,
                  }}
                  onSubmit={(d) => submitCalEvent(d, ev.day)}
                  onClose={() => setCalCardHidden(true)}
                />
              );
            })()}
          </>
        ) : (
          <AddFab label="Add an event to the Calendar" testId="phone-add-event" onOpen={() => setCalAdding(true)} />
        )}
        <span className="kw-kbd" aria-hidden>↵</span>
      </div>
      </> : <>
      {calAdding && !calCardHidden && (() => {
        const ev = calEventDraft();
        if (!ev) return null;
        const r = calAddRowRef.current?.getBoundingClientRect();
        return (
          <EventCard
            x={0}
            y={0}
            day={ev.day}
            dayLabel={new Date(`${ev.day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}
            initial={ev.draft}
            allowOnce
            attached={{
              value: ev.draft,
              onChange: (next) => {
                const words = ev.words;
                const ov: Partial<EventDraft> = {};
                if (next.mode !== words.mode) ov.mode = next.mode;
                if (next.days.join() !== words.days.join()) ov.days = next.days;
                if (next.time !== words.time) ov.time = next.time;
                if (next.lengthMin !== words.lengthMin) ov.lengthMin = next.lengthMin;
                if (next.allDay) { ov.allDay = true; if (next.until) ov.until = next.until; }
                setCalEvOv(ov);
              },
              anchorBelow: r ? { left: r.left, top: r.bottom } : { left: 8, top: 60 },
              anchorEl: () => calAddRowRef.current,
            }}
            onSubmit={(d) => submitCalEvent(d, ev.day)}
            onClose={() => setCalCardHidden(true)}
          />
        );
      })()}
      </>}

      {/* F28 — while a plan from this calendar is dragged: drop it here to
          take it off the calendar (it goes back to Todo). */}
      {/* Decision 60 — no "Drop here to unschedule" bar while dragging (the
          owner found it loud); a plan comes off the Calendar from its card
          (Unplan) or its right-click menu. */}

      {/* Decision 40 — a left-click on a plan opens the same plan card as its
          Todo row (When, Deadline, length, reminder, and what to do with it).
          A canvas-only task (no Todo row) keeps the small time popup. */}
      {taskPopup && (() => {
        const plan = planWhenOf({ taskId: taskPopup.task.id });
        if (!plan) return null;
        const observe = (useBoardStore.getState().board?.nodes.find((n) => n.kind === 'pomo')?.config as { mode?: string } | undefined)?.mode === 'observe';
        const close = () => setTaskPopup(null);
        return (
          <WhenPopover
            x={taskPopup.x}
            y={taskPopup.y}
            today={todayYMD()}
            value={plan.value}
            title={{ text: plan.text, tone: toneVarForTask(taskPopup.task.id) }}
            // Decision 60 — double-click the name to rename the plan (its Todo row and task follow).
            onRename={(text) => {
              const todo = useBoardStore.getState().board?.nodes.find((n) => n.kind === 'todo' && n.isMother);
              if (!todo) return;
              void import('../../Canvas/commandDispatch').then(({ makeCommandHandler }) => makeCommandHandler(todo.id)('todo.edit', { id: plan.itemId, text }));
            }}
            actions={[
              // Easy (D9/D10): no timer action on a plan, as on the Todo card.
              ...(easy ? [] : [{ key: 'timer', label: observe ? 'Track it now' : 'Focus on it', icon: (observe ? 'observe' : 'play') as 'observe' | 'play', onClick: () => { onCommand('calendar.activateTask', { taskId: taskPopup.task.id }); close(); } }]),
              // task-node F21 — a plan whose block is over counts on that day.
              { key: 'done', label: taskPopup.task.done ? 'Not done yet' : doneLabel(plannedEndMs(taskPopup.task.id)), icon: taskPopup.task.done ? 'undo' : 'check', onClick: () => { const t = taskPopup.task.id; if (taskPopup.task.done) void toggleTaskDone(t); else void markDoneAsPlanned(t); close(); } },
              ...(!taskPopup.task.done && todoRowOf(taskPopup.task.id) ? [{ key: 'wontdo', label: "Won't do", icon: 'drop' as const, onClick: () => { wontDoTask(taskPopup.task.id); close(); } }] : []),
              { key: 'show', label: 'Show', icon: 'show', onClick: () => { const t = taskPopup.task.id; close(); void showTask(t); } },
              { key: 'delete', label: 'Delete', icon: 'delete', danger: true, onClick: () => { void deletePlanOfTask(taskPopup.task.id); close(); } },
            ]}
            onApply={(next) => { void applyPlanWhen(plan, next); close(); }}
            onClose={close}
          />
        );
      })()}
      {linkedInfo && (
        <LinkedInfoCard link={linkedInfo.link} ev={linkedInfo.ev} x={linkedInfo.x} y={linkedInfo.y} onClose={() => setLinkedInfo(null)} />
      )}
      {infoPopup && (
        <TaskInfoPopup
          taskId={infoPopup.taskId}
          x={infoPopup.x}
          y={infoPopup.y}
          {...(infoPopup.startMs !== undefined ? { startMs: infoPopup.startMs } : {})}
          {...(infoPopup.endMs !== undefined ? { endMs: infoPopup.endMs } : {})}
          onClose={() => setInfoPopup(null)}
          onDetails={() => {
            const p = infoPopup;
            setInfoPopup(null);
            if (p.task) { setTaskPopup({ task: p.task, x: p.x, y: p.y }); return; }
            if (p.routine) {
              const { h } = p.routine;
              const hmOf = (m: number) => { const mm = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`; };
              editEventCard(h, p.routine.date, p.x, p.y, hmOf(p.routine.startMin));
            }
          }}
        />
      )}
      {/* Only while the task exists: an undo or a delete elsewhere closes it. */}
      {taskPopup && !planWhenOf({ taskId: taskPopup.task.id }) && useBoardStore.getState().board?.nodes.some((n) => n.id === taskPopup.task.id) && (
        <TaskPopup
          task={taskPopup.task}
          x={taskPopup.x}
          y={taskPopup.y}
          time={exactTime}
          duration={exactDur}
          onTime={setExactTime}
          onDuration={setExactDur}
          onApply={(t) => { applyExactTime(taskPopup.task, t); setTaskPopup(null); }}
          {...(easy ? {} : { onActivate: () => { onCommand('calendar.activateTask', { taskId: taskPopup.task.id }); setTaskPopup(null); } })}
          onJump={() => { jumpToTaskNode(taskPopup.task.id); setTaskPopup(null); }}
          onUnschedule={() => { void putPlanOnDay({ taskId: taskPopup.task.id }, taskPopup.task.startISO.slice(0, 10)); setTaskPopup(null); }}
          timerLabel={(useBoardStore.getState().board?.nodes.find((n) => n.kind === 'pomo')?.config as { mode?: string } | undefined)?.mode === 'observe' ? 'Track it now' : 'Focus on it'}
          onDelete={() => { void deletePlanOfTask(taskPopup.task.id); setTaskPopup(null); }}
          onClose={() => setTaskPopup(null)}
        />
      )}

      {eventsOpen && createPortal(
        <>
          <div onMouseDown={() => setEventsOpen(null)} style={{ position: 'fixed', inset: 0, zIndex: Z.popoverBackdrop }} />
          <div
            ref={eventsRef}
            data-testid="calendar-events-popover"
            role="dialog"
            aria-label="Events"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed', left: Math.max(8, Math.min(eventsOpen.x - 150, window.innerWidth - 308)), top: Math.min(eventsOpen.y + 12, window.innerHeight - 260),
              width: 300, zIndex: Z.popover, padding: '10px 12px', ...floatingSurface(popRadiusSm(12)), display: 'flex', flexDirection: 'column', gap: 4, fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink)',
            }}
          >
            <span style={{ fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 4 }}>Events</span>
            {listedEvents.length === 0 && <span style={{ color: 'var(--ink-3)', fontSize: 11.5, lineHeight: 1.5 }}>None yet. Type one at the bottom of the Calendar, or double-click empty hours.</span>}
            {listedEvents.map((h) => {
              // Decision 62 — a one-time event: its date and time, edit or delete.
              if (isOneTimeEvent(h)) {
                const t1 = h.schedule?.timeOfDay ?? '';
                const e1 = t1 ? Number(t1.slice(0, 2)) * 60 + Number(t1.slice(3)) + (h.schedule?.durationMin ?? 60) : 0;
                return (
                  <div key={h.id} data-testid={`calendar-event-row-${h.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 26 }}>
                    <span aria-hidden style={{ width: 8, height: 8, borderRadius: 2, background: `var(--pick-${h.color})`, flexShrink: 0 }} />
                    <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 96 }}>{h.name}</span>
                    <span style={{ fontSize: 11, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>
                      {isAllDayEvent(h) ? dayRangeWords(h.startsOn, h.endsOn) : `${new Date(`${h.startsOn}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · ${t1}–${String(Math.floor(e1 / 60) % 24).padStart(2, '0')}:${String(e1 % 60).padStart(2, '0')}`}
                    </span>
                    <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 2 }}>
                      <button type="button" title="Edit" aria-label={`Edit ${h.name}`} onClick={(e) => { setEventsOpen(null); editEventCard(h, h.startsOn!, e.clientX - 140, e.clientY, t1 || '09:00'); }} style={iconBtn}><MenuIcon name="rename" size={13} /></button>
                      <button type="button" title="Delete" aria-label={`Delete ${h.name}`} onClick={() => { void deleteRoutine(h.id); }} style={{ ...iconBtn, color: 'var(--rust)' }}><MenuIcon name="delete" size={13} /></button>
                    </span>
                  </div>
                );
              }
              const ended = !!(h.endsOn && h.endsOn < todayYMD());
              // Ended from today on: it still happens today, so say so (the row
              // looked unchanged after End, as if the button did nothing).
              const ending = !ended && !!h.endsOn;
              const endWord = h.endsOn === todayYMD() ? 'today' : new Date(`${h.endsOn}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
              const days = daysOf(h);
              const t = h.schedule?.timeOfDay ?? '';
              const endMin = t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + (h.schedule?.durationMin ?? 60) : 0;
              const end = `${String(Math.floor(endMin / 60) % 24).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
              return (
                <div key={h.id} data-testid={`calendar-event-row-${h.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 26, opacity: ended ? 0.62 : 1 }}>
                  <span aria-hidden style={{ width: 8, height: 8, borderRadius: 2, background: `var(--pick-${h.color})`, flexShrink: 0 }} />
                  <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 96 }}>{h.name}</span>
                  <span style={{ fontSize: 11, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>
                    {ended ? `ended ${new Date(`${h.endsOn}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ending ? `ends after ${endWord}` : `${days.length === 7 ? 'every day' : days.map((n) => DAY_LETTER[n - 1]).join(' ')} · ${t}–${end}`}
                  </span>
                  <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 2 }}>
                    {ended
                      ? <button type="button" title="Restart" aria-label={`Restart ${h.name}`} onClick={() => { void habitMotherCommand('routine.restart', { id: h.id }); }} style={iconBtn}><MenuIcon name="restart" size={13} /></button>
                      : <button type="button" title="Edit" aria-label={`Edit ${h.name}`} onClick={(e) => { setEventsOpen(null); editEventCard(h, todayYMD(), e.clientX - 140, e.clientY, t || '09:00'); }} style={iconBtn}><MenuIcon name="rename" size={13} /></button>}
                    {ending
                      ? <button type="button" title="Keep it (don't end it)" aria-label={`Keep ${h.name}`} onClick={() => { void habitMotherCommand('routine.restart', { id: h.id }); }} style={iconBtn}><MenuIcon name="restart" size={13} /></button>
                      : !ended && <button type="button" title="End after today (keeps past)" aria-label={`End ${h.name}`} onClick={() => { void habitMotherCommand('routine.end', { id: h.id, date: todayYMD() }); }} style={iconBtn}><MenuIcon name="end" size={13} /></button>}
                    <button type="button" title="Delete" aria-label={`Delete ${h.name}`} onClick={() => { void deleteRoutine(h.id); }} style={{ ...iconBtn, color: 'var(--rust)' }}><MenuIcon name="delete" size={13} /></button>
                  </span>
                </div>
              );
            })}
            <button
              type="button"
              data-testid="calendar-event-new"
              onClick={(e) => {
                setEventsOpen(null);
                const day = todayYMD();
                const isoDow = ((new Date(`${day}T00:00:00`).getDay() + 6) % 7) + 1;
                setEventCard({ x: e.clientX - 140, y: e.clientY - 200, day, allowOnce: true, initial: { name: '', mode: 'once', days: [isoDow], time: '09:00', lengthMin: 60 } });
              }}
              style={{ marginTop: 4, alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, height: 26, padding: '0 8px', borderRadius: 6, border: '1px dashed var(--paper-3)', background: 'transparent', color: 'var(--ink-2)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 11.5 }}
            >
              <MenuIcon name="plus" size={12} />New event
            </button>
          </div>
        </>,
        document.body,
      )}
      {drawBox?.card && (() => {
        const s0 = Math.min(drawBox.a, drawBox.b);
        const e0 = Math.max(drawBox.a, drawBox.b);
        const [yy, mm, dd] = drawBox.day.split('-').map(Number) as [number, number, number];
        const startMs = new Date(yy, mm - 1, dd, 0, s0).getTime();
        const endMs = new Date(yy, mm - 1, dd, 0, e0).getTime();
        // The day it starts on (a box drawn up into the day before starts there).
        const sd = new Date(startMs);
        const day = `${sd.getFullYear()}-${String(sd.getMonth() + 1).padStart(2, '0')}-${String(sd.getDate()).padStart(2, '0')}`;
        const sMin = sd.getHours() * 60 + sd.getMinutes();
        const len = e0 - s0;
        return (
          <DragAddCard
            x={drawBox.card.x}
            y={drawBox.card.y}
            day={day}
            startMin={sMin}
            endMin={sMin + len}
            past={endMs <= Date.now()}
            onClose={() => setDrawBox(null)}
            onAddEvent={(d) => {
              setDrawBox(null);
              submitEvent({ x: 0, y: 0, day, allowOnce: true, initial: { name: d.name, mode: d.mode, days: d.days, time: hmOfMin(sMin), lengthMin: len } }, { name: d.name, mode: d.mode, days: d.days, time: hmOfMin(sMin), lengthMin: len });
            }}
            onAddTask={(name) => {
              setDrawBox(null);
              void addPlanAt(name, day, hmOfMin(sMin), len);
            }}
            onLog={(c) => {
              const err = c.taskId ? addPastSegment(startMs, endMs, c.taskId) : addPastSegment(startMs, endMs, null, c.label, c.tag);
              if (!err) setDrawBox(null);
              return err;
            }}
          />
        );
      })()}
      {eventCard && (
        <EventCard
          x={eventCard.x}
          y={eventCard.y}
          day={eventCard.day}
          dayLabel={new Date(`${eventCard.day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}
          initial={eventCard.initial}
          allowOnce={eventCard.allowOnce}
          {...(eventCard.editId ? { submitLabel: 'Save' } : {})}
          onSubmit={(d) => submitEvent(eventCard, d)}
          onClose={() => setEventCard(null)}
        />
      )}
      {eventRemind && (
        <RemindPicker
          x={eventRemind.x}
          y={eventRemind.y}
          value={eventRemind.value}
          onPick={(min) => { void habitMotherCommand('habit.setRemind', { id: eventRemind.id, min }); setEventRemind(null); }}
          onClose={() => setEventRemind(null)}
        />
      )}
      {routineMove && createPortal(
        <>
        {/* A click elsewhere closes it, like the other cards. */}
        <div onMouseDown={(e) => { e.stopPropagation(); setRoutineMove(null); }} style={{ position: 'fixed', inset: 0, zIndex: Z.popoverBackdrop }} />
        <div
          ref={routineMoveRef}
          data-testid="routine-move"
          data-owns-keys="true"
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: 'fixed', left: Math.min(routineMove.x, window.innerWidth - 240), top: Math.min(routineMove.y, window.innerHeight - 140),
            width: 220, zIndex: Z.popover, padding: 12, ...floatingSurface(popRadiusSm(10)), display: 'flex', flexDirection: 'column', gap: 10, fontFamily: 'var(--font-sans)',
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 650, color: 'var(--ink)' }}>Move “{routineMove.name}” this time</span>
          <TimeField
            value={routineMove.value}
            onChange={(v) => setRoutineMove((m) => (m ? { ...m, value: v } : m))}
            testId="routine-move-time"
            onEnter={(v) => { void habitMotherCommand('routine.move', { id: routineMove.id, date: routineMove.date, at: v }); setRoutineMove(null); }}
            onEscape={() => setRoutineMove(null)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" onClick={() => setRoutineMove(null)} style={{ height: 28, padding: '0 10px', borderRadius: 'var(--k-ctl-radius, 7px)', border: 'none', background: 'var(--k-pop-fill)', color: 'var(--ink-2)', cursor: 'pointer', fontSize: 12 }}>Cancel</button>
            <button type="button" data-testid="routine-move-save" onClick={() => { void habitMotherCommand('routine.move', { id: routineMove.id, date: routineMove.date, at: routineMove.value }); setRoutineMove(null); }}
              style={{ height: 28, padding: '0 12px', borderRadius: 7, border: 'none', background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)', cursor: 'pointer', fontSize: 12, fontWeight: 650 }}>Move</button>
          </div>
        </div>
        </>,
        document.body,
      )}
      {ctxMenu && (
        <ContextMenu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenu.items} onDismiss={() => setCtxMenu(null)} />
      )}

      {/* #7 — overlap layer picker. Right-click enumerates every block under the
          cursor; the user picks which to inspect. */}
      {layerMenu && createPortal(
        <>
          <div onClick={() => setLayerMenu(null)} onContextMenu={(e) => passRightClick(e, () => setLayerMenu(null))} style={{ position: 'fixed', inset: 0, zIndex: Z.layerMenuBackdrop, pointerEvents: layerDragging ? 'none' : undefined }} />
          <div
            ref={layerMenuRef}
            data-testid="calendar-layer-menu"
            style={{
              pointerEvents: layerDragging ? 'none' : undefined,
              opacity: layerDragging ? 0.35 : 1,
              position: 'fixed',
              left: Math.min(layerMenu.x + 4, window.innerWidth - 230),
              top: layerMenu.y + 4,
              zIndex: Z.layerMenu,
              ...menuSurface(),
              minWidth: 200,
              fontFamily: 'var(--font-mono)',
            }}
          >
            <div style={{ fontSize: 11, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.1em', padding: '3px 6px 5px' }}>
              {layerMenu.items.length} items here
            </div>
            {layerMenu.items.map((item, i) => {
              const isTask = item.kind === 'task';
              const tone = isTask ? toneVarForTask(item.task.id) : spanTone(tagLibrary, item.seg, easy);
              const label = isTask
                ? item.task.text || 'Untitled task'
                : `Tracked · ${item.seg.kind === 'work' ? spanTitle(item.seg, 'focus') : 'break'} ${fmtHM(item.seg.startMs)}–${fmtHM(item.seg.endMs)}`;
              return (
                <button
                  key={i}
                  type="button"
                  data-testid={`calendar-layer-item-${item.kind}`}
                  onPointerDown={isTask ? (e) => {
                    const t = item.task;
                    beginCalendarDrag(e, {
                      item: { kind: 'task', id: t.id, name: t.text, tone: toneVarForTask(t.id), lenMin: Math.max(1, t.scheduledDurationMin), plannedMin: t.plannedMin },
                      home: surface,
                      show: 'offCalendar',
                      onStart: () => setLayerDragging(true),
                      onEnd: () => { setLayerDragging(false); setLayerMenu(null); },
                    });
                  } : undefined}
                  onClick={() => {
                    if (layerMenu.open === 'details') openItemDetails(item, layerMenu.x, layerMenu.y);
                    else openItemMenu(item, layerMenu.x, layerMenu.y);
                    setLayerMenu(null);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    width: '100%',
                    textAlign: 'left',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: 'var(--k-pop-row-radius, 6px)',
                    padding: '7px 8px',
                    cursor: 'pointer',
                    color: 'var(--ink)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--k-pop-sel)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <span aria-hidden style={{ width: 9, height: 9, borderRadius: isTask ? 2 : 999, background: tone, flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                  <span style={{ flex: 1 }} />
                  <span style={{ fontSize: 7.5, color: 'var(--ink-4)', textTransform: 'uppercase' }}>{isTask ? 'plan' : 'real'}</span>
                </button>
              );
            })}
          </div>
        </>,
        document.body,
      )}

      {/* #168/#172 — tell the user when a drop was pushed later by its chain. */}

      {/* #6 — tracked-reality (pomo) segment info popup. */}
      {realityPopup && createPortal(
        <>
          <div onClick={() => setRealityPopup(null)} style={{ position: 'fixed', inset: 0, zIndex: Z.popupBackdrop }} />
          <div
            ref={realityRef}
            data-testid="calendar-reality-popup"
            style={{
              position: 'fixed',
              left: Math.min(realityPopup.x + 4, window.innerWidth - 250),
              top: realityPopup.y + 6,
              zIndex: Z.popup,
              ...floatingSurface(popRadiusSm(12)),
              padding: 14,
              ...popupColumn,
              fontFamily: 'var(--font-mono)',
              minWidth: 220,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                aria-hidden
                style={{
                  width: 10, height: 10, borderRadius: 999, flexShrink: 0,
                  background: spanTone(tagLibrary, realityPopup.seg, easy),
                }}
              />
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.04em' }}>
                {spanTitle(realityPopup.seg, 'Focus session')}
              </span>
              {realityPopup.seg.live && (
                <span style={{ fontSize: 11, color: 'var(--acid-ink, var(--acid))', letterSpacing: '0.08em', display: 'inline-flex', alignItems: 'center', gap: 3 }}><span aria-hidden style={{ width: 5, height: 5, borderRadius: 999, background: 'currentColor' }} />LIVE</span>
              )}
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: 11, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>recorded</span>
            </div>
            {/* #207 — click a time to change it (where I really stopped); a
                running session's "now" becomes "Stop at". */}
            <SpanTimeEditor
              testIdPrefix="calendar-reality-time"
              seg={realityPopup.seg}
              onSaved={(startMs, endMs) => {
                if (realityPopup.seg.live) setRealityPopup(null);
                else setRealityPopup({ ...realityPopup, seg: { ...realityPopup.seg, startMs, endMs } });
              }}
            />
            <div style={{ color: 'var(--ink-3)', fontSize: 11, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              {realityPopup.seg.live ? 'So far · ' : 'Duration · '}
              {Math.max(1, Math.round((realityPopup.seg.endMs - realityPopup.seg.startMs) / 60_000))} min
            </div>
            {/* Plan vs reality — which task this time counts toward. Only work
                spans carry a tag; the live span is retagged from the Pomo. */}
            {!easy && realityPopup.seg.kind === 'work' && !realityPopup.seg.live && (
              <CountsToward
                testId="calendar-reality-retag"
                segId={realityPopup.seg.id}
                taskId={realityPopup.seg.taskId ?? null}
                taskName={spanTaskName(realityPopup.seg)}
                categoryTag={realityPopup.seg.tag ?? null}
                label={realityPopup.seg.label}
                onChanged={(what) => setRealityPopup({ ...realityPopup, seg: { ...realityPopup.seg, ...what } })}
              />
            )}
            {/* #12 — delete a recorded segment (removes it from analytics too).
                The live in-flight span can't be deleted; stop it first. */}
            {!realityPopup.seg.live && (
              <button
                type="button"
                data-testid="calendar-reality-delete"
                onClick={() => { deleteRealitySegment(realityPopup.seg.id); setRealityPopup(null); }}
                style={{
                  width: '100%',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  fontWeight: 600,
                  color: 'var(--rust)',
                  background: 'transparent',
                  border: '1px solid var(--rust)',
                  borderRadius: 4,
                  padding: '5px 8px',
                  cursor: 'pointer',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                Delete segment
              </button>
            )}
          </div>
        </>,
        document.body,
      )}

      {/* HabitSwapModal — shown after a habit is dropped on a cell.
          Collects kind, time, and duration in one step. */}
      {swapModal && (() => {
        const { habitRecord, habitIndex } = resolveHabitMeta(
          swapModal.habit.habitId,
          swapModal.habit.habitMotherId,
        );
        const todayStr = todayYMD();
        const defaultTimeOfDay = `${String(swapModal.hour).padStart(2, '0')}:${String(swapModal.minute ?? 0).padStart(2, '0')}`;
        return (
          <HabitSwapModal
            habitName={habitRecord?.name ?? swapModal.habit.name}
            habitIcon={habitRecord ? iconOfHabit(habitRecord) : undefined}
            habitNumber={habitIndex + 1}
            streakDays={habitRecord && habitStreak(habitRecord, todayStr).unit === 'day' ? habitStreak(habitRecord, todayStr).current : 0}
            dropDayYMD={swapModal.dayYMD}
            isoDow={swapModal.isoDow}
            defaultTimeOfDay={defaultTimeOfDay}
            defaultDurationMin={25}
            initialKind={habitRecord && isRoutine(habitRecord) ? 'routine' : 'habit'}
            onConfirm={(schedule, kind) => {
              const snap = swapModal;
              setSwapModal(null);
              onCommand('calendar.scheduleHabit', {
                habitId: snap.habit.habitId,
                habitMotherId: snap.habit.habitMotherId,
                schedule,
              });
              // Decision 39 — the switch decides habit or routine (schedule first: a routine needs its time).
              if ((kind === 'routine') !== (!!habitRecord && isRoutine(habitRecord))) {
                void habitMotherCommand('habit.setKind', { id: snap.habit.habitId, kind });
              }
            }}
            onCancel={() => setSwapModal(null)}
          />
        );
      })()}
    </div>
  );
}

// Compact zoom button (− / +). Disabled state dims and blocks the cursor.
function hourPagerBtn(disabled: boolean): React.CSSProperties {
  return {
    background: 'transparent', border: 'none', padding: 0, width: 18, height: 18, borderRadius: 4, lineHeight: 0,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    color: disabled ? 'var(--ink-4)' : 'var(--ink-2)', opacity: disabled ? 0.4 : 1,
    cursor: disabled ? 'default' : 'pointer', fontFamily: 'var(--font-mono)',
  };
}

function zoomBtnStyle(disabled: boolean): React.CSSProperties {
  return {
    width: 18,
    height: 18,
    display: 'grid',
    placeItems: 'center',
    background: 'var(--paper-2)',
    border: '1px solid var(--paper-3)',
    borderRadius: 3,
    color: disabled ? 'var(--ink-4)' : 'var(--ink-2)',
    fontFamily: 'var(--font-mono)',
    fontSize: 11,
    lineHeight: 1,
    cursor: disabled ? 'not-allowed' : 'pointer',
    padding: 0,
    opacity: disabled ? 0.5 : 1,
  };
}

// Shared nav button style — mirrors MonthView.
const navBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: 'var(--ink-3)',
  fontFamily: 'var(--font-mono)',
  fontSize: 11,
  cursor: 'pointer',
  padding: '2px 6px',
  borderRadius: 3,
  lineHeight: 1,
};

const iconBtn: React.CSSProperties = { width: 24, height: 24, borderRadius: 5, border: 'none', background: 'transparent', color: 'var(--ink-2)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0 };

/** ISO week number of a YYYY-MM-DD day. */
function isoWeekOf(ymd: string): number {
  const d = new Date(`${ymd}T00:00:00`);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const jan4 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d.getTime() - jan4.getTime()) / 864e5 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
}

/** "Dec 7 – 13", "Dec 28 – Jan 3"; short: "7 – 13". */
function weekRangeLabel(from: string, to: string, short: boolean): string {
  const a = new Date(`${from}T00:00:00`);
  const b = new Date(`${to}T00:00:00`);
  if (short) return `${a.getDate()}–${b.getDate()}`;
  const m = (d: Date) => d.toLocaleDateString('en-US', { month: 'short' });
  return a.getMonth() === b.getMonth() ? `${m(a)} ${a.getDate()} – ${b.getDate()}` : `${m(a)} ${a.getDate()} – ${m(b)} ${b.getDate()}`;
}
