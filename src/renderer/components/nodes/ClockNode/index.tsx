import { useElementSize } from '../../../analytics/useElementSize';
import { WindowName } from '../WindowName';
import { nowReachMin } from '../CalendarNode/calendarDrag';
import { SweepSecondHand, TickingSecondHand } from './SecondHand';
import { useState, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { calendarGhost, subscribeCalendarGhost } from '../CalendarNode/DropGhost';
import { checkCalendarDragLanded, registerCalendarSurface, type CalendarSurface } from '../CalendarNode/calendarDrag';
import { dropOnTime } from '../../../store/dropOnTime';
import { SettingsIcon } from '../../ui/SettingsIcons';
import { createPortal } from 'react-dom';
import type { NodeProps } from '../types';
import { pomoDeleteSegment, pomoRetagSegment } from '../PomoNode/commands';
import { packLanes } from '../../../store/laneLayout';
import { toneVarForTask } from '../../../utils/taskColor';
import { boardTagLibrary, spanTone } from '../../../store/spanTags';
import { TaskInfoPopup } from '../../ui/TaskInfoPopup';
import { useEasyMode } from '../../../store/uiMode';
import type { PomoState } from '../PomoNode/types';
import { saveBoard } from '../../../store/eventLog';
import type { ClockState, ClockConfig } from './types';
import { todayLocalYMD } from './types';
import { dayProgress, progressRatio } from '../../../store/dayProgress';
import { MotherFrame, MOTHER_WIDTH, MOTHER_TOTAL } from '../MotherFrame';
import { useBoardStore } from '../../../store/boardStore';
import { dueOnDay } from '../../../../shared/dueOn';
import { MenuIcon } from '../../ui/menuIcons';
import { selectSchedule } from '../../../store/scheduleSelector';
import { selectPomoReality, pomoIsLive, type RealitySegment } from '../../../store/pomoReality';
import type { TaskState } from '../TaskNode/types';
import { Z } from '../../ui/layers';

import { useFrameTheme } from '../../../themes/useFrameTheme';
import { ClockBezel } from './ClockBezel';
import { ClockWeek, buildWeek } from './ClockWeek';
import { ContextMenu, type ContextMenuItem } from '../../ContextMenu';
import { segmentMenuItems, taskMenuItems } from '../../ContextMenu/scheduleMenus';
import { spanTaskName, spanTaskTargets } from '../PomoNode/taskTargets';
import { AppSelect } from '../../ui/AppSelect';
import { SpanTimeEditor, CountsToward, openLogTime, logTimeDefaults } from '../../ui/SpanEditor';
import { SPACE, popupColumn } from '../../ui/spacing';
import { msAtWallHours } from './wallHours';
import { localYMD } from '../../../../shared/ymd';
import { CX, CY, R_FACE, pt, arcPath, sectorPath } from './dialGeometry';
import { DragAddCard, hmOfMin } from '../CalendarNode/DragAddCard';
import { holdToDraw } from '../CalendarNode/holdToDraw';

/** F94 — the Clock's drag steps (minutes) and how close an end must come to now to land on it. */
export const DIAL_STEP_MIN = 5;
export const DIAL_SNAP_NOW_MIN = 8;
/** Local midnight of a YYYY-MM-DD day, in ms. */
function ymdStartMs(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getTime();
}
function addDaysYMD(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
import { addPastSegment, addPlanAt, habitMotherCommand } from '../../../store/scheduleActions';
import { ClockCarriedArc } from './ClockCarriedArc';
import {
  planForDay, realityForDay, collectTaskInfo, collectScheduledHabits, carriedClockId, type TaskEntry,
} from './dayModel';
import { halfOf, startupFollow, rolloverFollow, claimStartup, type ClockNowMark } from './follow';
import { LineGlyph } from '../../ui/LineGlyph';
import { PlanCard, PlanRail, RingLabels, type PlanViewProps } from './ClockPlanViews';
import { CLOCK_PLAN_VIEWS, type ClockPlanView } from './types';

// ── Geometry constants ─────────────────────────────────────────────────────────
// CX / CY / R_FACE and the arc helpers live in dialGeometry.ts (shared with
// the Week view's small dials).
const R_TICK_OUT = 84;
const R_TICK_IN = 76;
const R_TICK_IN_MAJ = 72;
const R_NUM = 60;

/** Format hour-float as "9:30am". */
function fmtTime(h: number): string {
  // Whole minutes, wrapped into one day: a task that began yesterday
  // (h < 0) or ends tomorrow (h > 24) shows its wall-clock time, and
  // 9.9999 h reads 10:00, not 9:60.
  const total = ((Math.round(h * 60) % 1440) + 1440) % 1440;
  const hr = Math.floor(total / 60);
  const m = total % 60;
  const ampm = hr >= 12 ? 'pm' : 'am';
  const hr12 = ((hr + 11) % 12) + 1;
  return `${hr12}:${String(m).padStart(2, '0')}${ampm}`;
}

/** Format hour-float duration as "1h30" / "45m". */
function fmtDur(h: number): string {
  const total = Math.round(h * 60);
  if (total >= 60) {
    const hr = Math.floor(total / 60);
    const mn = total % 60;
    return mn ? `${hr}h${mn}` : `${hr}h`;
  }
  return `${total}m`;
}

// Numerals 1–12. 12 at index 0 so hourToRad(12)=top.
const NUMERALS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;

/**
 * Hour/minute hand, drawn pointing along +x (the parent <g> rotates it).
 * 'line' (most styles): a rounded bar on a thin neck near the centre, like a
 * phone clock (owner pick "B · Rounded", 2026-12-08, KRNL0 Clock redesign
 * drafts); 'sword' and 'block' are frame-style variants (ADR 0009 F6).
 */
const HAND_NECK = 11;
function Hand({ kind, back, len, width }: { kind: 'line' | 'sword' | 'block'; back: number; len: number; width: number }) {
  const color = 'var(--k-clock-hand, var(--ink))';
  if (kind === 'line') {
    return (
      <g data-hand="rounded">
        <line x1={CX} y1={CY} x2={CX + HAND_NECK} y2={CY} stroke={color} strokeWidth={1.5} />
        <line x1={CX + HAND_NECK} y1={CY} x2={CX + len} y2={CY} stroke={color} strokeWidth={width} strokeLinecap="round" />
      </g>
    );
  }
  if (kind === 'sword') {
    const w = width * 1.4;
    return <path d={`M ${CX - back} ${CY} L ${CX} ${CY - w} L ${CX + len} ${CY} L ${CX} ${CY + w} Z`} fill={color} />;
  }
  return (
    <line
      x1={CX - back} y1={CY} x2={CX + len} y2={CY}
      stroke={color}
      strokeWidth={kind === 'block' ? width * 2 : width}
      strokeLinecap={kind === 'block' ? 'butt' : 'round'}
    />
  );
}

/** Which item is carried on the Calendar, as the Clock names it (a string: the Clock redraws only when it changes). */
const carriedIdNow = (): string | null => carriedClockId(calendarGhost());

export function ClockNode({
  node,
  onCommand,
  slotIndex = 6,
  slotTotal = MOTHER_TOTAL,
}: NodeProps<ClockState, ClockConfig>) {
  // `linkedTodoId` is preserved on state for backward-compat with persisted
  // boards (and any in-flight FSM logic) but is no longer consulted at render
  // time. The clock now shows ALL scheduled tasks + ALL scheduled habits for
  // the selected day — there's effectively one user todo list per board, and
  // the manual link picker was redundant.
  //
  // ADR 0004 §3 — `selectedDate` (YYYY-MM-DD, local) drives task/habit
  // filtering. Defaults to today; the day-selector UI below lets the user
  // page through other days without touching the wall-clock hands.
  const { viewWindow, selectedDate } = node.state;
  const dialOnly = node.state.dialOnly === true;
  const weekView = node.state.weekView === true;
  const planView: ClockPlanView = node.state.planView ?? 'list';
  // ADR 0009 F6 — the frame style only restyles the dial; every feature stays.
  const clockSkin = useFrameTheme().manifest.components.clock;

  // PERF (Wave C+): the previous 1-second setInterval re-rendered this
  // entire SVG (60 ticks + 12 numerals + arcs + 3 hands + meridiem + task
  // list) every second via React reconciliation — a once-per-second frame
  // hitch that contributed to the canvas stutter. Replaced with:
  //   1. A 30-second state tick that drives hour/minute hands, meridiem,
  //      active-task highlight, and the "now notch" position. Minute
  //      precision is unaffected (still updates twice per minute).
  //   2. A pure CSS rotation animation on the second hand (60s linear
  //      infinite) with `animation-delay: -${initialSeconds}s` so the
  //      starting position is correct without any per-frame React work.
  //      The hand sweeps continuously, GPU-composited, zero JS cost.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  // Issue #166 — while a pomo session is live, the tracked arc must GROW in
  // real time. The 30-second hand tick is too coarse; add a 1-second cursor
  // that only runs when there is an in-flight segment (zero idle cost).
  const board0 = useBoardStore((s) => s.board);
  // Easy mode: recorded time in one colour, no retag / focus links.
  const easy = useEasyMode();
  const tagLibrary = boardTagLibrary(board0);
  const isLive = pomoIsLive(board0);
  const [liveMs, setLiveMs] = useState(() => Date.now());

  // #6/#12 — right-click a tracked-reality arc → info popup with delete.
  const [realityPopup, setRealityPopup] = useState<{ seg: RealitySegment; x: number; y: number } | null>(null);
  // Hover feedback: the task (arc or list row) or pomo wedge under the pointer
  // gets a soft highlight, so you can see which one a click will act on.
  const [hoverTaskId, setHoverTaskId] = useState<string | null>(null);
  const [hoverSegId, setHoverSegId] = useState<string | null>(null);
  const deleteClockSegment = (segId: string) => {
    const st = useBoardStore.getState();
    const pomo = st.board?.nodes.find((n) => n.kind === 'pomo');
    if (!pomo) return;
    st.updateNode(pomo.id, { state: pomoDeleteSegment(pomo.state as PomoState, { id: segId }) });
    const b = useBoardStore.getState().board;
    if (b) void saveBoard(b);
  };
  // Plan vs reality — change which task a recorded span counts toward.
  const retagClockSegment = (segId: string, taskId: string | null) => {
    const st = useBoardStore.getState();
    const pomo = st.board?.nodes.find((n) => n.kind === 'pomo');
    if (!pomo) return;
    const task = taskId ? st.board?.nodes.find((n) => n.id === taskId) : undefined;
    st.updateNode(pomo.id, {
      state: pomoRetagSegment(pomo.state as PomoState, {
        id: segId,
        taskId,
        ...(task ? { label: (task.state as { text: string }).text } : {}),
      }),
    });
    const b = useBoardStore.getState().board;
    if (b) void saveBoard(b);
  };
  // Right-click menus — the same builders as the Calendar, so a task or a
  // pomo segment offers the same actions on both surfaces.
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  // calendar-clock-visuals F94: drag round the dial to add time (owner pick,
  // canvas "KRNL0 Drag to add time"). Minutes from the shown day's 00:00
  // (past 24:00 = the next morning); the card opens on release.
  // `day0`: the day shown when the drag began; m0 / m are minutes from its 00:00
  // (below 0 = the day before, past 1440 = the next day).
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  const viewWindowRef = useRef(viewWindow);
  viewWindowRef.current = viewWindow;
  const [dialDraw, setDialDraw] = useState<{ day0: string; m0: number; m: number; card: null | { x: number; y: number } } | null>(null);
  // The half and day shown when the drag began: a cancelled drag (Esc, a click
  // away, the browser taking the pointer) turns the dial back to them.
  const dialStartRef = useRef<{ date: string; window: 0 | 1 } | null>(null);
  const cancelDialDraw = (): void => {
    setDialDraw(null);
    const s = dialStartRef.current;
    dialStartRef.current = null;
    if (!s) return;
    if (s.date !== selectedDateRef.current) onCommand('clock.setSelectedDate', { date: s.date });
    if (s.window !== viewWindowRef.current) onCommand('clock.setViewWindow', { window: s.window });
  };
  // Recorded time: right-click opens the same popup as left-click (one place).
  const openSegmentMenu = (seg: RealitySegment, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setRealityPopup({ seg, x: e.clientX, y: e.clientY });
  };
  const openTaskMenu = (taskId: string, startH: number, endH: number, e: React.MouseEvent) => {
    const node = useBoardStore.getState().board?.nodes.find((n) => n.id === taskId);
    // Habits ride the dial too but aren't tasks — no task menu for them.
    if (!node || node.kind !== 'todo.task') return;
    e.preventDefault();
    e.stopPropagation();
    const ts = node.state as TaskState;
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      items: taskMenuItems(
        {
          id: taskId,
          text: ts.text,
          done: ts.done,
          startMs: msAtWallHours(selectedDate, startH),
          endMs: msAtWallHours(selectedDate, endH),
        },
        // Same menu as the Calendar: Easy mode has no focus linking.
        { easy, onDetails: () => setTaskPopup({ taskId, x: e.clientX, y: e.clientY, startMs: msAtWallHours(selectedDate, startH), endMs: msAtWallHours(selectedDate, endH) }) },
      ),
    });
  };
  // Left-click a task (arc or list row) → what it is: name, plan, tracked time.
  const [taskPopup, setTaskPopup] = useState<{ taskId: string; x: number; y: number; startMs: number; endMs: number } | null>(null);
  const openTaskInfo = (taskId: string, startH: number, endH: number, e: React.MouseEvent) => {
    // Habits ride the dial as `habit-<id>`; the popup shows them too.
    const node = useBoardStore.getState().board?.nodes.find((n) => n.id === taskId);
    if (!taskId.startsWith('habit-') && (!node || node.kind !== 'todo.task')) return;
    e.stopPropagation();
    setTaskPopup({ taskId, x: e.clientX, y: e.clientY, startMs: msAtWallHours(selectedDate, startH), endMs: msAtWallHours(selectedDate, endH) });
  };
  const fmtClockHM = (ms: number) => {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  useEffect(() => {
    if (!isLive) return;
    setLiveMs(Date.now());
    const id = setInterval(() => setLiveMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isLive]);


  const hours = now.getHours();
  const mins  = now.getMinutes();
  // No `secs` here — second-hand position comes from CSS animation.
  // nowFloat uses minute granularity which is fine for activeIdx / now notch.
  const nowFloat = hours + mins / 60;

  // Hand angles (degrees from 12, CW)
  const hourAng = ((hours % 12) + mins / 60) / 12 * 360;
  const minAng  = mins / 60 * 360;

  // Board + selectors
  const board = useBoardStore((s) => s.board);

  const placementsMap = useMemo(() => {
    if (!board) return null;
    return selectSchedule(board).placements;
  }, [board]);

  // Task facts + scheduled habits for the day model (dayModel.ts).
  const taskInfo = useMemo(() => collectTaskInfo(board), [board?.nodes]);
  // Decision 60 — habits are not drawn on the Clock (owner, 2026-11-21); a
  // repeating event (a class, a shift) still is.
  const scheduledHabits = useMemo(() => collectScheduledHabits(board).filter((h) => !!h.routine), [board?.nodes]);

  // Today (real wall-clock day) — used to decide whether `now`-derived UI
  // (now-pointer, active task, now-playing strip) is meaningful for the
  // currently selected day.
  const today = todayLocalYMD();
  const isToday = selectedDate === today;
  // Review 4.3 — what is due that day (and, today, what is overdue).
  const dueItems = useMemo(() => dueOnDay(board?.nodes ?? [], selectedDate, today), [board?.nodes, selectedDate, today]);

  // #201 — follow now by default (rules in follow.ts). Runs on mount (app
  // start, once per clock) and whenever the 30-second tick crosses midnight
  // or noon; it never fires on a ‹ › browse, so a browsed day is left alone.
  // Day and half both come from the same `now` sample so they flip together.
  const nowDay = localYMD(now);
  const nowHalf = halfOf(now);
  const nowMarkRef = useRef<ClockNowMark | null>(null);
  useEffect(() => {
    const next: ClockNowMark = { today: nowDay, half: nowHalf };
    const prev = nowMarkRef.current;
    nowMarkRef.current = next;
    const view = { selectedDate, viewWindow };
    const cmd = prev === null
      ? (claimStartup(node.id) ? startupFollow(view, next) : null)
      : rolloverFollow(prev, next, view);
    if (cmd) onCommand(cmd.command, cmd.args);
    // Deliberately keyed on the real time only — a browse must not trigger it.
  }, [nowDay, nowHalf]);

  // Parse the selected date once. Used both for the ISO DoW (habit matching)
  // and for the day-selector header label.
  const selectedDateObj = useMemo(() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(selectedDate);
    if (!m) return new Date();
    return new Date(
      Number.parseInt(m[1]!, 10),
      Number.parseInt(m[2]!, 10) - 1,
      Number.parseInt(m[3]!, 10),
    );
  }, [selectedDate]);

  // Flatten placements + scheduled habits → TaskEntry[].
  // Filter by selected day and 12-hour viewWindow.
  const planned: TaskEntry[] = useMemo(
    () => (placementsMap ? planForDay(placementsMap.values(), taskInfo, scheduledHabits, selectedDate, viewWindow) : []),
    [placementsMap, taskInfo, viewWindow, scheduledHabits, selectedDate],
  );
  // Decision 61 — what is being moved on the Calendar moves here too, live.
  // Decision 63 (owner, 2026-11-22: "too slow and too stuttery") — the Clock
  // window is drawn again only when a drag starts and ends (which item is
  // carried: its original steps back); the carried item itself is one small
  // arc of its own that follows every step and glides (ClockCarriedArc). It
  // used to redraw the whole window on every step, at low priority, so it
  // fell behind and jumped.
  const carriedId = useSyncExternalStore(subscribeCalendarGhost, carriedIdNow, carriedIdNow);

  // #315 — the dial takes drops too: a plan (Todo row, card, Calendar block) or
  // an event let go on the face lands at the time under the pointer, on the
  // day and half shown. The same drag engine as the Calendar (its ghost is
  // drawn here by ClockCarriedArc), the same commands (dropOnTime).
  const dialRef = useRef<HTMLDivElement | null>(null);
  const dialGeom = useRef<{ cx: number; cy: number; r: number } | null>(null);
  const readDialGeom = (): { cx: number; cy: number; r: number } | null => {
    const svg = dialRef.current?.querySelector('svg');
    if (!svg) return null;
    const b = svg.getBoundingClientRect();
    return { cx: b.left + b.width / 2, cy: b.top + b.height / 2, r: Math.min(b.width, b.height) / 2 };
  };
  const dialSurface = useMemo<CalendarSurface>(() => ({
    get el() { return dialRef.current; },
    slotAt: (x, y) => {
      const g = dialGeom.current ?? readDialGeom();
      if (!g || Math.hypot(x - g.cx, y - g.cy) > g.r) return null;
      const a = Math.atan2(y - g.cy, x - g.cx);
      const h12 = ((((a + Math.PI / 2) / (Math.PI * 2)) * 12) % 12 + 12) % 12;
      return { day: selectedDateRef.current, min: Math.max(0, Math.min(1439, (viewWindowRef.current * 12 + h12) * 60)) };
    },
    gran: () => DIAL_STEP_MIN,
    commit: (item, result) => ('day' in result && 'startMin' in result ? dropOnTime(item, result.day, result.startMin, result.endMin) : null),
    measure: () => { dialGeom.current = readDialGeom(); },
    release: () => { dialGeom.current = null; },
  }), []); // reads the shown day and half through refs
  useEffect(() => registerCalendarSurface(dialSurface), [dialSurface]);
  // The board has what was let go: the held ghost is handed over before this frame is drawn.
  useLayoutEffect(() => { checkCalendarDragLanded(); }, [board0]);
  const tasks: TaskEntry[] = planned;

  // Issue #166 — tracked REALITY segments for the selected day, clipped to the
  // 12-hour window. These are the filled "what actually happened" arcs (work +
  // break), distinct from the hollow scheduled-event plan arcs above.
  const realitySegments = useMemo(
    () => realityForDay(selectPomoReality(board0, liveMs), selectedDate, viewWindow),
    [board0, liveMs, selectedDate, viewWindow],
  );

  // #207 follow-up — app open / close markers for the shown day.

  // #207 — Week view model (built only while the week is shown).
  const week = useMemo(
    () => (weekView
      ? buildWeek(todayLocalYMD(), selectPomoReality(board0, liveMs), placementsMap ? placementsMap.values() : null, taskInfo, scheduledHabits, tagLibrary, easy)
      : []),
    // `now` re-buckets the days after midnight.
    [weekView, board0, liveMs, placementsMap, taskInfo, scheduledHabits, tagLibrary, easy, now],
  );

  // Active-task / now-pointer concepts only apply when the user is viewing
  // today. On any other day, `now` has no meaning relative to the day being
  // shown — silently lighting up a task as "active" would be a lie.
  // "Now" is only on this dial when the shown 12-hour half contains it —
  // in the AM half at 17:14 the pointer used to sit at 5 o'clock (05:14).
  const nowInWindow = isToday && (viewWindow === 1 ? nowFloat >= 12 : nowFloat < 12);
  const activeIdx = nowInWindow
    ? tasks.findIndex((t) => nowFloat >= t.start && nowFloat < t.end)
    : -1;

  // Ring geometry (outward from the dial):
  //   face (R_FACE) → reality ring (what the pomo observed) → plan lanes
  //   (one concentric lane per parallel task, from the shared lane packer so
  //   Clock and Calendar agree on which tasks run in parallel).
  // Pomo is drawn as colour INSIDE the face (wedges); task arcs ("worms")
  // ride lanes just outside it.
  const REALITY_R = R_FACE;
  const REALITY_SW = 0;
  const trackBaseR = R_FACE + 9; // center radius of plan lane 0
  const laneByTaskId = useMemo(() => {
    const lanes = packLanes(tasks.map((t) => ({ id: t.id, start: t.start, end: t.end })));
    const m = new Map<string, number>();
    for (const [id, pl] of lanes) m.set(id, pl.lane);
    return m;
  }, [tasks]);
  const trackTotalLanes = Math.max(1, ...[...laneByTaskId.values()].map((l) => l + 1));
  // Thinner lanes when many run in parallel, so the dial doesn't shrink to
  // make room for them (the viewBox grows with the outermost lane).
  const TRACK_STROKE = trackTotalLanes <= 2 ? 7 : trackTotalLanes <= 4 ? 5 : 4;
  const TRACK_LANE_GAP = trackTotalLanes <= 2 ? 2 : 1.5;
  const trackInnerEdge = REALITY_R - REALITY_SW / 2;
  const trackOuterEdge = trackBaseR + (trackTotalLanes - 1) * (TRACK_STROKE + TRACK_LANE_GAP) + TRACK_STROKE / 2;

  // engagement.md F18 — the outer ring closes as the day's planned blocks are ticked.
  const dayDone = useMemo(() => dayProgress(board0, selectedDate), [board0, selectedDate]);
  const ringR = trackOuterEdge + 6;
  // Grow the drawing area with the plan lanes so many parallel tasks are never
  // clipped by the panel (240 = the base dial). The second-hand layer uses it too.
  // It hugs what is drawn (owner, 2026-12-09: "the clock looks really small, there are a lot of
  // gaps"): a fixed 120 left a sixth of the box empty around a dial with no outer lanes.
  const [stageRef, stage] = useElementSize<HTMLDivElement>();
  const listShown = !dialOnly && tasks.length > 0 && planView !== 'ring';
  const stageWide = listShown && stage.width >= 380 && stage.width > stage.height * 1.45;
  const dialHalf = Math.max(R_FACE + 12, Math.ceil(trackOuterEdge + (dayDone.planned > 0 ? 10 : 4) + (clockSkin.bezel !== 'none' ? 8 : 0)));
  const dialViewBox = `${CX - dialHalf} ${CY - dialHalf} ${dialHalf * 2} ${dialHalf * 2}`;
  const ringC = 2 * Math.PI * ringR;
  const planProps: PlanViewProps = {
    tasks,
    activeIdx,
    isToday,
    nowFloat,
    viewWindow: viewWindow === 1 ? 1 : 0,
    dayLabel: selectedDateObj.toLocaleDateString(undefined, { weekday: 'short' }),
    hoverId: hoverTaskId,
    isDone: (id) => taskInfo.get(id)?.done === true,
    onHover: (id) => setHoverTaskId((h) => (id === null ? (h === null ? h : null) : id)),
    onOpen: (t, e) => openTaskInfo(t.id, t.realStart, t.realEnd, e),
    onMenu: (t, e) => openTaskMenu(t.id, t.realStart, t.realEnd, e),
  };

  return (
    <MotherFrame
      nodeId={node.id}
      slotIndex={slotIndex}
      slotTotal={slotTotal}
      width={MOTHER_WIDTH}
      position={node.position}
    >
      <div
        style={{
          padding: '10px 14px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          height: '100%',
          boxSizing: 'border-box',
          // No scrolling: the dial flexes to the free space and the task
          // list pages (PagedView).
          overflow: 'hidden',
        }}
      >
        {/* window-frame.md — the standard header: name, then one view switch. */}
        <div className="krnl-node-header kw-head" style={{ margin: '-10px -14px 0' }}>
          <span aria-hidden className="kw-dot" style={{ background: isToday ? 'var(--cyan)' : 'var(--ink-4)', boxShadow: isToday ? '0 0 0 2px color-mix(in srgb, var(--cyan) 25%, transparent)' : 'none' }} />
          <WindowName>Clock</WindowName>
          <span className="kw-sp" />
          <span className="kw-views nodrag" role="group" aria-label="Clock view" data-testid="clock-view-switch">
            <button
              type="button"
              data-testid="clock-view-day"
              aria-pressed={!weekView}
              title="The day, with its schedule"
              onClick={(e) => { e.stopPropagation(); if (weekView) onCommand('clock.setWeekView', { on: false }); }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              DAY
            </button>
            <button
              type="button"
              data-testid="clock-week-toggle"
              aria-pressed={weekView}
              title="Last 7 days at a glance"
              onClick={(e) => { e.stopPropagation(); onCommand('clock.setWeekView', { on: true }); }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              WEEK
            </button>
          </span>
          {/* Trial (owner, 2026-12-10): how the plans show beside the dial — the
              list, a card, names on the ring, or a 12-hour rail. */}
          {!weekView && !dialOnly && (
            <button
              type="button"
              className="kw-btn nodrag"
              data-testid="clock-plan-view-menu"
              aria-haspopup="menu"
              title="How the plans show beside the dial"
              style={{ padding: '0 8px', gap: 4, display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap', flexShrink: 0 }}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                const names: Record<ClockPlanView, string> = { list: 'List', card: 'Card', ring: 'Names on the ring', rail: '12-hour rail' };
                setCtxMenu({
                  x: r.left,
                  y: r.bottom + 4,
                  items: CLOCK_PLAN_VIEWS.map((v) => ({
                    label: names[v],
                    ...(planView === v ? { hint: 'shown' } : {}),
                    onSelect: () => { if (planView !== v) onCommand('clock.setPlanView', { view: v }); },
                  })),
                });
              }}
            >
              {planView === 'list' ? 'List' : planView === 'card' ? 'Card' : planView === 'ring' ? 'Ring' : 'Rail'}
              <LineGlyph name="caretDown" size={10} />
            </button>
          )}
          {/* Decision 58 — the big clock is a quiet icon, not a third view: the
              dial takes the whole window, and the icon brings the list back. */}
          {!weekView && (
            <button
              type="button"
              className="kw-btn nodrag clock-expand"
              data-testid="clock-dial-only"
              aria-pressed={dialOnly}
              aria-label={dialOnly ? 'Show the day\'s list again' : 'Big clock: the dial fills the window'}
              title={dialOnly ? 'Show the list' : 'Big clock'}
              onClick={(e) => { e.stopPropagation(); onCommand('clock.setDialOnly', { on: !dialOnly }); }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {dialOnly ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
              </svg>
            </button>
          )}
        </div>
        {/* #207 — Week view replaces the day view; the day view stays mounted
            (display: contents keeps its flex layout) so switching back is instant. */}
        {weekView && (
          <ClockWeek
            week={week}
            nowH={now.getHours() + now.getMinutes() / 60}
            onPick={(ymd) => { onCommand('clock.setSelectedDate', { date: ymd }); onCommand('clock.setWeekView', { on: false }); }}
          />
        )}
        <div style={{ display: weekView ? 'none' : 'contents' }}>

        {/* Day selector — ADR 0004 §3.3. Lets the user page through days
            (← / →), jump to any date via native picker (covers month/year),
            and snap back to today. Disabled when already on today.
            Buttons share a single `clock-day-btn` class so hover/focus
            polish lives in tokens.css (rather than 5 inline copies). */}
        {/* window-frame.md — the standard time row. */}
        <div
          data-testid="clock-day-bar"
          className="kw-range"
          style={{ display: dialOnly ? 'none' : 'flex', justifyContent: 'center', margin: '-10px -14px 0', userSelect: 'none' }}
        >
          <button
            type="button"
            className="kw-btn"
            data-testid="clock-day-prev"
            onClick={() => onCommand('clock.advanceDay', { delta: -1 })}
            title="Previous day"
            aria-label="Previous day"
          ><LineGlyph name="chevronLeft" /></button>
          {/* Static date label.
              The native <input type="date"> picker was removed in favour of
              the canonical day-selection path: click a day in the Calendar
              node, which mirrors to every clock via calendar.selectDate
              (commandDispatch.ts). Two date pickers competing on one screen
              was the wrong UX — the calendar IS the picker. */}
          <span
            className="kw-range__label"
            data-state={isToday ? 'today' : 'other'}
            data-testid="clock-day-label"
            title="Click a day on the calendar to change"
          >
            {selectedDateObj.toLocaleDateString(undefined, {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
            })}
          </span>
          <button
            type="button"
            className="kw-btn clock-day-today"
            data-testid="clock-day-today"
            data-state={isToday ? 'today' : 'other'}
            // One button: today, and the half of the day that holds this hour
            // (it was two, Today and Now).
            onClick={() => onCommand('clock.goNow', {})}
            disabled={isToday && viewWindow === (new Date().getHours() < 12 ? 0 : 1)}
            title="Back to today, now"
          >
            Today
          </button>
          <button
            type="button"
            className="kw-btn"
            data-testid="clock-day-next"
            onClick={() => onCommand('clock.advanceDay', { delta: 1 })}
            title="Next day"
            aria-label="Next day"
          ><LineGlyph name="chevron" /></button>
          {/* window-frame.md — the dial's half of the day, in the time row (was a row of its own). */}
          <span className="kw-views" role="group" aria-label="Half of the day" style={{ marginLeft: 6 }}>
            <button type="button" data-testid="clock-window-am" aria-pressed={viewWindow === 0} title="Midnight to noon" onClick={() => onCommand('clock.setViewWindow', { window: 0 })}>AM</button>
            <button type="button" data-testid="clock-window-pm" aria-pressed={viewWindow === 1} title="Noon to midnight" onClick={() => onCommand('clock.setViewWindow', { window: 1 })}>PM</button>
          </span>
        </div>


        {/* The stage: the dial and its plan list. A wide window puts the list beside
            the dial, so the dial takes the full height (owner, 2026-12-09: "maximize the
            clock without the node size … the list under the clock must not fight it"). */}
        <div
          ref={stageRef}
          data-testid="clock-stage"
          data-wide={stageWide ? 'true' : undefined}
          style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: stageWide ? 'row' : 'column', alignItems: stageWide ? 'center' : 'stretch', gap: stageWide ? 16 : 10 }}
        >
        {/* Clock face — container wider than SVG viewBox so outward-growing
            train tracks don't clip on the parent div edge. Station mode:
            scale up to fill the panel (capped so very-wide panels don't
            give a giant dial). Canvas mode: fixed dial diameter.
            Sizes shrunk ~10% from the prior 92%/460/244 so labels above
            and below stay visible on smaller screens. */}
        <div
          ref={dialRef}
          data-testid="clock-dial"
          style={{
            position: 'relative',
            // Flexes with the window so the whole clock always fits: the
            // dial's height comes from the free space, its width follows.
            // Decision 58 — the dial takes all the room the list does not need.
            flex: '1 1 auto',
            minHeight: 140,
            // Decision 59 — the same in Free as in the Station: the dial grows
            // with the window (a 300 px cap left a tall canvas Clock half empty).
            // Names on the ring need room around the dial for their labels.
            maxHeight: planView === 'ring' && !dialOnly ? '80%' : '100%',
            aspectRatio: '1 / 1',
            maxWidth: planView === 'ring' && !dialOnly ? '60%' : '100%',
            margin: planView === 'ring' && !dialOnly ? 'auto' : '0 auto',
            overflow: 'visible',
          }}
        >
          <svg
            // #207 F7b — right-click an empty part of the dial: log time that
            // wasn't recorded at that hour (arcs and wedges stop their own).
            onPointerDown={(ev) => {
              if (ev.button !== 0) return;
              // Only empty dial: anything drawn there keeps its own click.
              if ((ev.target as Element).closest?.('[data-testid^="clock-reality"], [data-testid^="clock-task"], [data-testid^="clock-plan"], [data-testid^="clock-event"], [data-testid^="clock-habit"], [data-testid^="clock-routine"], [data-testid^="clock-due"], [data-testid^="clock-carried"], a, button')) return;
              const svg = ev.currentTarget;
              // A finger that moves scrolls; a finger held still draws (holdToDraw).
              if (ev.pointerType === 'touch') { holdToDraw(ev, (p) => begin(p.clientX, p.clientY, true)); return; }
              begin(ev.clientX, ev.clientY, false);
              function begin(x0: number, y0: number, touch: boolean): void {
                const hOf = (cx: number, cy: number): number => {
                  const r = svg.getBoundingClientRect();
                  const a = Math.atan2(cy - (r.top + r.height / 2), cx - (r.left + r.width / 2));
                  return ((((a + Math.PI / 2) / (Math.PI * 2)) * 12) % 12 + 12) % 12;
                };
                let prev = hOf(x0, y0);
                const day0 = selectedDate;
                const S = DIAL_STEP_MIN;
                // An end within a few minutes of the time now lands exactly on it (owner, 2026-11-24).
                // The minute already begun (floor): an end snapped to now is never in the future, so it logs.
                const nowMin = Math.floor((Date.now() - ymdStartMs(day0)) / 60_000);
                // Pointing at the red now hand starts (or ends) exactly on it (owner, 2026-12-08): its reach is
                // SNAP_NOW_PX on screen where the drag started (12 h around the dial = 720 min).
                const r0 = svg.getBoundingClientRect();
                const radiusPx = Math.hypot(x0 - (r0.left + r0.width / 2), y0 - (r0.top + r0.height / 2));
                const reach = nowReachMin((2 * Math.PI * radiusPx) / 720, DIAL_SNAP_NOW_MIN);
                const toNow = (raw: number, onGrid: number): number => (Math.abs(raw - nowMin) <= reach ? nowMin : onGrid);
                const raw0 = (viewWindow * 12 + prev) * 60;
                const m0 = toNow(raw0, Math.round(raw0 / S) * S);
                // A drag that starts in the past stops at the now line: it is always logged time (owner, 2026-11-25).
                const fromPast = m0 < nowMin;
                let cum = 0;
                let moved = touch;
                let dragged = false;
                // The half (and day) the dial shows follows the moving end: past 12 it
                // turns to the other half, past midnight to the next day (no second ring).
                let shownHalf = Math.floor(raw0 / 720);
                dialStartRef.current = { date: day0, window: viewWindow === 1 ? 1 : 0 };
                const move = (e: PointerEvent): void => {
                  const h = hOf(e.clientX, e.clientY);
                  let d = h - prev;
                  if (d > 6) d -= 12;
                  if (d <= -6) d += 12;
                  cum += d;
                  prev = h;
                  if (!dragged && Math.abs(cum) * 60 < 10) return;
                  moved = true;
                  dragged = true;
                  const raw = raw0 + cum * 60;
                  // At least 5 minutes, at most 12 hours.
                  let m = toNow(raw, Math.round(raw / S) * S);
                  if (m >= m0) m = Math.max(m0 + S, Math.min(m, m0 + 720, fromPast ? nowMin : Infinity)); else m = Math.min(m0 - S, Math.max(m, m0 - 720));
                  // The half holding the moving end (an end exactly on 12:00 still belongs to the half it closes).
                  const half = Math.floor((m > m0 ? m - 1 : m) / 720);
                  if (half !== shownHalf) {
                    shownHalf = half;
                    const dayOff = Math.floor(half / 2);
                    const date = addDaysYMD(day0, dayOff);
                    if (date !== selectedDateRef.current) onCommand('clock.setSelectedDate', { date });
                    onCommand('clock.setViewWindow', { window: ((half % 2) + 2) % 2 === 1 ? 1 : 0 });
                  }
                  setDialDraw({ day0, m0, m, card: null });
                };
                const stop = (): void => {
                  window.removeEventListener('pointermove', move);
                  window.removeEventListener('pointerup', up);
                  window.removeEventListener('pointercancel', cancel);
                };
                // The browser took the pointer: no card, nothing drawn.
                const cancel = (): void => { stop(); if (moved) cancelDialDraw(); else dialStartRef.current = null; };
                const up = (e: PointerEvent): void => {
                  stop();
                  if (!moved) { dialStartRef.current = null; return; }
                  // A hold let go where it started: half an hour (to now from the past), in this half of the dial.
                  const held = touch && !dragged ? Math.min(m0 + 30, (Math.floor(m0 / 720) + 1) * 720, fromPast ? nowMin : Infinity) : null;
                  setDialDraw((cur) => (cur ? { ...cur, ...(held !== null ? { m: held } : {}), card: { x: e.clientX + 14, y: e.clientY - 20 } } : cur));
                };
                // On a touch screen the wedge shows as soon as the hold fires.
                if (touch) setDialDraw({ day0, m0, m: Math.min(m0 + S, fromPast ? nowMin : Infinity), card: null });
                window.addEventListener('pointermove', move);
                window.addEventListener('pointerup', up);
                window.addEventListener('pointercancel', cancel);
              }
            }}
            onContextMenu={(ev) => {
              ev.preventDefault();
              const r = ev.currentTarget.getBoundingClientRect();
              const a = Math.atan2(ev.clientY - (r.top + r.height / 2), ev.clientX - (r.left + r.width / 2));
              const h12 = ((((a + Math.PI / 2) / (Math.PI * 2)) * 12) % 12 + 12) % 12;
              const [yy, mm, dd] = selectedDate.split('-').map(Number) as [number, number, number];
              const clickMs = new Date(yy, mm - 1, dd, 0, Math.floor((viewWindow * 12 + h12) * 60)).getTime();
              const x = ev.clientX;
              const y = ev.clientY;
              const future = clickMs > Date.now();
              setCtxMenu({
                x, y,
                items: [{
                  label: future ? 'Log time… (only past time)' : `Log time at ${fmtClockHM(clickMs)}…`,
                  disabled: future,
                  onSelect: () => openLogTime({ ...logTimeDefaults(clickMs), x, y }),
                }],
              });
            }}
            viewBox={dialViewBox}
            style={{ width: '100%', height: '100%', display: 'block', overflow: 'visible' }}
          >
            {/* Frame-style bezel (ADR 0009) — under everything, Classic draws none. */}
            <ClockBezel kind={clockSkin.bezel} outerR={trackOuterEdge} />

            {dayDone.planned > 0 && (
              <g data-testid="clock-done-ring" data-done={dayDone.done} data-planned={dayDone.planned} pointerEvents="none">
                <title>{`${dayDone.done} of ${dayDone.planned} planned done`}</title>
                <circle cx={CX} cy={CY} r={ringR} fill="none" stroke="var(--paper-3)" strokeWidth={2.5} />
                {/* Decision 60 — the fill only once something is done: a zero-length
                    round cap drew a lone dot at 12. */}
                {dayDone.done > 0 && <circle
                  cx={CX} cy={CY} r={ringR} fill="none" stroke="var(--acid)" strokeWidth={2.5} strokeLinecap="round"
                  strokeDasharray={`${(progressRatio(dayDone) * ringC).toFixed(2)} ${ringC.toFixed(2)}`}
                  transform={`rotate(-90 ${CX} ${CY})`}
                  style={{ transition: 'stroke-dasharray 400ms cubic-bezier(0.32, 0.72, 0, 1)' }}
                />}
              </g>
            )}

            <defs>
              <pattern id="clock-break-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="1.2" height="4" fill="var(--ink-3)" />
              </pattern>
            </defs>
            {/* Train-track concentric lanes.
                One gray "track" circle per overlapping-task lane.
                Tasks ride their assigned lane's track.
                Stroke width auto-shrinks as lanes are added so all rings
                fit within the outer band without crossing the numerals. */}
            {(() => {
              const totalLanes = trackTotalLanes;

              // ── Geometry: tracks grow OUTWARD from the clock edge ──
              // Lane 0 = innermost, sits just outside the clock face.
              // Each new lane stacks further outward (larger radius).
              // Thin uniform stroke — no shrinking; the clock has free space
              // around it for many tracks before overflowing the node bounds.
              // Track geometry comes from the hoisted constants so the
              // now-pointer (rendered after this IIFE) can use the same span.
              const STROKE = TRACK_STROKE;
              const LANE_GAP = TRACK_LANE_GAP;
              const radiusForLane = (lane: number): number =>
                trackBaseR + lane * (STROKE + LANE_GAP);
              const radiusFor = (t: TaskEntry): number =>
                radiusForLane(laneByTaskId.get(t.id) ?? 0);
              const stroke = STROKE;

              // ── Gray train tracks, one per lane in use ──
              const tracks: React.ReactElement[] = [];
              for (let lane = 0; lane < totalLanes; lane++) {
                tracks.push(
                  <circle
                    key={`track-${lane}`}
                    cx={CX} cy={CY} r={radiusForLane(lane)}
                    fill="none"
                    stroke="var(--k-clock-track, var(--paper-3))"
                    strokeWidth={stroke}
                    // Faint guide only — empty lanes were heavy grey rings.
                    opacity={0.18}
                  />,
                );
              }

              // ── Task arcs riding their lane's track ──
              const arcOf = (t: TaskEntry, i: number): React.ReactElement[] => {
                // `ended` (faded arc) only makes sense for today — a 9am task
                // on tomorrow is not "ended" at 3pm today.
                const ended = isToday && nowFloat >= t.realEnd;
                const active = i === activeIdx;
                const opacity = ended ? 0.4 : 1;
                const sw = stroke;
                const r = radiusFor(t);
                const activeStyle: React.CSSProperties = active
                  ? { filter: 'drop-shadow(0 0 6px currentColor)', color: t.colorVar }
                  : {};
                const breakdown = t.breakdown;

                // Single-stroke ring — same visual language as calendar.
                // Calendar uses task-tone background + tone-color border;
                // we render the analog equivalent as one solid arc in tone.
                const hovered = hoverTaskId === t.id;
                const hoverOn = () => setHoverTaskId(t.id);
                const hoverOff = () => setHoverTaskId((h) => (h === t.id ? null : h));
                const baseArc = (
                  key: string,
                  s: number,
                  e: number,
                  cap: 'round' | 'butt',
                ): React.ReactElement => (
                  <g key={`${key}-base`} onPointerEnter={hoverOn} onPointerLeave={hoverOff}>
                    {/* Wide invisible hit area: the drawn arc is thin, this
                        makes it easy to hover, click and right-click. */}
                    <path
                      data-testid="clock-plan-arc-hit"
                      d={arcPath(s, e, r)}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={Math.max(12, sw + 8)}
                      strokeLinecap={cap}
                      pointerEvents="stroke"
                      style={{ cursor: 'pointer' }}
                      onClick={(ev) => openTaskInfo(t.id, t.realStart, t.realEnd, ev)}
                      onContextMenu={(ev) => openTaskMenu(t.id, t.realStart, t.realEnd, ev)}
                    >
                      <title>{`${t.name} · ${fmtTime(t.realStart)}–${fmtTime(t.realEnd)} · click for details, right-click for actions`}</title>
                    </path>
                    <path
                      data-testid="clock-plan-arc"
                      data-task-id={t.id}
                      onClick={(ev) => openTaskInfo(t.id, t.realStart, t.realEnd, ev)}
                      onContextMenu={(ev) => openTaskMenu(t.id, t.realStart, t.realEnd, ev)}
                      d={arcPath(s, e, r)}
                      fill="none"
                      stroke={t.colorVar}
                      strokeWidth={sw}
                      strokeLinecap={cap}
                      opacity={hovered ? 1 : opacity * (active ? 0.95 : 0.7)}
                      data-hovered={hovered ? 'true' : undefined}
                      style={{ ...activeStyle, cursor: 'context-menu', transition: 'opacity 120ms, filter 120ms', filter: hovered ? 'brightness(1.35)' : undefined }}
                    >
                      <title>{`${t.name} · ${fmtTime(t.realStart)}–${fmtTime(t.realEnd)}`}</title>
                    </path>
                  </g>
                );

                // No set time: one arc whose colour fades smoothly to nothing
                // toward its end (a gradient laid along the arc's chord).
                if (t.timeOpen) {
                  const p0 = pt(t.start, r);
                  const p1 = pt(t.end, r);
                  const gid = `clock-open-${t.id}`;
                  const hit = baseArc(t.id, t.start, t.end, 'round');
                  return [
                    <defs key={`${t.id}-open-defs`}>
                      <linearGradient id={gid} gradientUnits="userSpaceOnUse" x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y}>
                        <stop offset="0%" stopColor={t.colorVar} stopOpacity={opacity * (active ? 0.95 : 0.8)} />
                        <stop offset="55%" stopColor={t.colorVar} stopOpacity={opacity * 0.35} />
                        <stop offset="100%" stopColor={t.colorVar} stopOpacity={0} />
                      </linearGradient>
                    </defs>,
                    <g key={`${t.id}-open`} data-time-open="true" opacity={0}>{hit}</g>,
                    <path
                      key={`${t.id}-open-arc`}
                      d={arcPath(t.start, t.end, r)}
                      fill="none"
                      stroke={`url(#${gid})`}
                      strokeWidth={sw}
                      style={{ transition: 'filter 120ms', filter: hovered ? 'brightness(1.35)' : undefined }}
                      strokeLinecap="round"
                      pointerEvents="none"
                    />,
                  ];
                }
                // Decision 39 — a routine: an outline in its colour (no fill,
                // never ticked); the hit area still gives hover and details.
                if (t.routine) {
                  return [
                    <g key={`${t.id}-routine-hit`} opacity={0}>{baseArc(t.id, t.start, t.end, 'round')}</g>,
                    <path key={`${t.id}-routine-o`} data-testid="clock-routine-arc" d={arcPath(t.start, t.end, r)} fill="none" stroke={t.colorVar} strokeWidth={sw} strokeLinecap="round" opacity={hovered ? 1 : 0.85} pointerEvents="none" />,
                    <path key={`${t.id}-routine-i`} d={arcPath(t.start, t.end, r)} fill="none" stroke="var(--k-clock-face, var(--node-bg))" strokeWidth={Math.max(1, sw - 3)} strokeLinecap="round" pointerEvents="none" />,
                  ];
                }
                if (breakdown === null || breakdown.segments.length <= 1) {
                  return [baseArc(t.id, t.start, t.end, 'round')];
                }

                const out: React.ReactElement[] = [];
                out.push(baseArc(t.id, t.start, t.end, 'round'));

                // Break overlays — track-color stroke cuts through the task
                // arc cleanly (matches the calendar's dashed-border + stripe
                // language — neutral panel break in the timeline).
                //
                // Break overlay stroke matches the task arc exactly.
                // (Earlier polish bumped this to +2 and then +1 to kill an
                // AA halo, but the user judged both visibly too thick — a
                // faint edge of tone is the acceptable trade.)
                const breakStroke = sw;
                let segCursor = t.start;
                for (let sIdx = 0; sIdx < breakdown.segments.length; sIdx++) {
                  const seg = breakdown.segments[sIdx]!;
                  const segEnd = Math.min(segCursor + seg.min / 60, t.end);
                  if (seg.kind !== 'work' && segEnd > segCursor) {
                    out.push(
                      <path
                        key={`${t.id}-seg-${sIdx}`}
                        data-testid="clock-task-break-arc"
                        data-break-kind={seg.kind}
                        d={arcPath(segCursor, segEnd, r)}
                        fill="none"
                        stroke="var(--k-clock-track, var(--paper-3))"
                        strokeWidth={breakStroke}
                        strokeLinecap="butt"
                        opacity={opacity}
                      />,
                    );
                  }
                  segCursor = segEnd;
                }
                return out;
              };
              // What is carried on the Calendar steps back here, as it does
              // there; its new place is the carried arc drawn below.
              const arcs = tasks.flatMap((t, i) => (t.id === carriedId
                ? [<g key={`${t.id}-carried-from`} data-testid="clock-carried-from" opacity={0.35}>{arcOf(t, i)}</g>]
                : arcOf(t, i)));

              return [...tracks, ...arcs];
            })()}
            <ClockCarriedArc planned={planned} ymd={selectedDate} half={viewWindow} baseR={trackBaseR} laneStep={TRACK_STROKE + TRACK_LANE_GAP} stroke={TRACK_STROKE} />

            {/* #180 — tracked reality moved to a dial-face wash (drawn above,
                under the ticks). The old lane-ring stroke is gone so reality
                and event arcs no longer share the track lanes. */}

            {/* Now-pointer — spans exactly the train-track band.
                Only rendered when viewing today.

                Contrast trick — the pointer paints in --rust, the same
                family as user's rust-toned task arcs, so without help
                it vanishes over them. We use a thin near-white core
                running through a slightly wider rust stroke (double-
                stroke, no extra DOM cost) and a tiny dot with a small
                pulse. No SVG filter halos: previous version's glow
                overflowed the node's clip box. */}
            {nowInWindow && (() => {
              const pIn  = pt(nowFloat, trackInnerEdge);
              const pOut = pt(nowFloat, trackOuterEdge);
              const pDot = pt(nowFloat, trackBaseR);
              return (
                <>
                  <line
                    x1={pIn.x} y1={pIn.y}
                    x2={pOut.x} y2={pOut.y}
                    stroke="var(--rust)"
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    opacity={0.95}
                  />
                  <line
                    x1={pIn.x} y1={pIn.y}
                    x2={pOut.x} y2={pOut.y}
                    stroke="var(--k-pointer-core, #fff5ec)"
                    strokeWidth={0.8}
                    strokeLinecap="round"
                    opacity={0.9}
                  />
                  <circle
                    cx={pDot.x} cy={pDot.y} r={3}
                    fill="var(--rust)"
                    stroke="var(--k-pointer-core, #fff5ec)"
                    strokeWidth={0.8}
                  />
                </>
              );
            })()}

            {/* Inner face */}
            <circle
              cx={CX} cy={CY} r={R_FACE}
              fill="var(--k-clock-face, var(--node-bg))"
              stroke="var(--k-clock-face-edge, var(--paper-3))"
              strokeWidth={1}
            />

            {/* Pomo = colour inside the clock: each recorded span fills its
                wedge of the face, in the colour of the task it is tagged with
                (acid when untagged); breaks are a faint hatched wedge; a pause
                is empty face. Drawn under the ticks, numerals and hands.
                Click a wedge for times, retag and delete. */}
            {realitySegments.map((seg) => {
              const isWork = seg.kind === 'work';
              const tone = spanTone(tagLibrary, seg, easy);
              const open = (e: React.MouseEvent) => {
                e.preventDefault();
                e.stopPropagation();
                setRealityPopup({ seg, x: e.clientX, y: e.clientY });
              };
              const menu = (e: React.MouseEvent) => openSegmentMenu(seg, e);
              return (
                <path
                  key={`reality-${seg.id}`}
                  data-testid="clock-reality-arc"
                  data-reality-kind={seg.kind}
                  data-reality-live={seg.live ? 'true' : undefined}
                  onClick={open}
                  onContextMenu={menu}
                  onPointerEnter={() => setHoverSegId(seg.id)}
                  onPointerLeave={() => setHoverSegId((h) => (h === seg.id ? null : h))}
                  d={sectorPath(seg.startH, seg.endH, R_FACE - 1)}
                  fill={isWork ? tone : 'url(#clock-break-hatch)'}
                  stroke="none"
                  opacity={(isWork ? (seg.live ? 0.42 : 0.3) : 0.5) + (hoverSegId === seg.id ? 0.2 : 0)}
                  style={
                    seg.live
                      ? { filter: 'drop-shadow(0 0 6px currentColor)', color: tone, cursor: 'pointer' }
                      : { cursor: 'pointer' }
                  }
                >
                  <title>{`${isWork ? 'Focus' : 'Break'} · ${fmtClockHM(seg.startMs)}${seg.live ? ' → now' : `–${fmtClockHM(seg.endMs)}`}`}</title>
                </path>
              );
            })}

            {/* #202 — everything painted over the wedges (ticks, numerals,
                readout, hands, sweeping second hand, hub) is decoration: it
                must never take the pointer, or hovering a numeral (or the
                second hand passing under a still cursor) "leaves" the wedge
                and the hover flickers / the click misses. */}
            {/* F94: the time being dragged, as a wedge in the 12 hours the dial shows (the
                dial turns to the other half, or day, as the end goes past 12; no second ring).
                Drawn over the face and the arcs (under it, the face hid it), under the numbers. */}
            {dialDraw && (() => {
              const s0 = Math.min(dialDraw.m0, dialDraw.m);
              const e0 = Math.max(dialDraw.m0, dialDraw.m);
              const off = Math.round((ymdStartMs(selectedDate) - ymdStartMs(dialDraw.day0)) / 86_400_000) * 1440;
              const h0 = off + viewWindow * 720;
              const h1 = h0 + 720;
              const inS = Math.max(s0, h0);
              const inE = Math.min(e0, h1);
              const nextDay = Math.floor((e0 - 1) / 1440) > Math.floor(s0 / 1440);
              return (
                <g data-testid="clock-drag-span" pointerEvents="none">
                  {inE > inS && <path d={sectorPath((inS - off) / 60, (inE - off) / 60, R_FACE)} fill="color-mix(in srgb, var(--acid) 22%, transparent)" stroke="var(--acid)" strokeWidth={1.2} />}
                  <text x={CX} y={CY + 30} textAnchor="middle" style={{ fontFamily: 'var(--font-mono)', fontSize: 9, fill: 'var(--acid-ink, var(--acid))' }}>{hmOfMin(((s0 % 1440) + 1440) % 1440)} → {hmOfMin(((e0 % 1440) + 1440) % 1440)}{nextDay ? ' +1 day' : ''}</text>
                </g>
              );
            })()}
            <g data-testid="clock-face-overlay" pointerEvents="none">
            {/* 60 tick marks */}
            {Array.from({ length: 60 }).map((_, i) => {
              const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
              const isHour = i % 5 === 0;
              const r1 = isHour ? R_TICK_IN_MAJ : R_TICK_IN;
              return (
                <line
                  key={i}
                  x1={CX + r1 * Math.cos(a)}
                  y1={CY + r1 * Math.sin(a)}
                  x2={CX + R_TICK_OUT * Math.cos(a)}
                  y2={CY + R_TICK_OUT * Math.sin(a)}
                  stroke={isHour ? 'var(--k-clock-tick-major, var(--ink-2))' : 'var(--k-clock-tick-minor, var(--ink-3))'}
                  strokeWidth={isHour ? 1.5 : 0.8}
                />
              );
            })}

            {/* Numerals 1–12 */}
            {NUMERALS.map((n) => {
              const p = pt(n, R_NUM);
              return (
                <text
                  key={n}
                  x={p.x}
                  y={p.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontFamily="var(--k-clock-font, var(--font-mono))"
                  fontSize={11}
                  fontWeight={n === 12 ? 700 : 600}
                  fill={n === 12 ? 'var(--rust)' : 'var(--k-clock-num, var(--ink-2))'}
                  letterSpacing="0.02em"
                >
                  {n}
                </text>
              );
            })}

            {/* Digital HH:MM readout — drawn here (between numerals and
                hands) so SVG paint order places it BEHIND the hour /
                minute / second hands. Previously rendered as an HTML
                overlay sibling of the SVG, which floated above
                everything and crossed the minute hand. */}
            {clockSkin.readoutWindow && (
              <rect
                data-testid="clock-readout-window"
                x={CX - 19} y={CY - 34} width={38} height={12} rx={2}
                fill="var(--k-clock-face, var(--node-bg))"
                stroke="var(--k-clock-tick-minor, var(--paper-3))"
                strokeWidth={0.8}
              />
            )}
            <text
              x={CX}
              y={CY - 28}
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily="var(--k-clock-font, var(--font-mono))"
              fontSize={9}
              letterSpacing="1"
              fill="var(--k-clock-readout, var(--ink-4))"
              style={{ pointerEvents: 'none', textTransform: 'uppercase' }}
            >
              {String(hours).padStart(2, '0')}:{String(mins).padStart(2, '0')}
            </text>

            {/* Hour hand: short and broad, stops before the numerals. */}
            <g transform={`rotate(${hourAng - 90} ${CX} ${CY})`}>
              <Hand kind={clockSkin.hand} back={8} len={clockSkin.hand === 'line' ? 46 : 38} width={clockSkin.hand === 'line' ? 4.6 : 3.2} />
            </g>

            {/* Minute hand: long and slim, reaches the minute ticks. */}
            <g transform={`rotate(${minAng - 90} ${CX} ${CY})`}>
              <Hand kind={clockSkin.hand} back={10} len={clockSkin.hand === 'line' ? 74 : 56} width={clockSkin.hand === 'line' ? 2.9 : 2} />
            </g>

            {/* Hub under the seconds hand, as on a watch. */}
            <circle cx={CX} cy={CY} r={3.2} fill="var(--k-clock-hand, var(--ink))" />

            {/* Second hand: ticks once a second, or sweeps (Settings › Clock). */}
            <TickingSecondHand cx={CX} cy={CY} overlay />

            {/* Its own small red hub on top. */}
            <circle cx={CX} cy={CY} r={1.9} fill="var(--rust)" />
            <circle cx={CX} cy={CY} r={0.75} fill="var(--k-clock-face, var(--node-bg))" />
            </g>
          </svg>
          {/* Sweep: the seconds hand turned by the GPU over the dial (SecondHand.tsx). */}
          <SweepSecondHand viewBox={dialViewBox} cx={CX} cy={CY} />
          {planView === 'ring' && !dialOnly && <RingLabels {...planProps} half={dialHalf} labelR={ringR + 4} />}

          {/* HH:MM digital readout moved into the SVG (above) so it
              paints behind the hour/minute/second hands. */}
        </div>

        {/* window-frame.md, no repeated rows — the week's rings and the "now" box
            that sat here are gone: the WEEK view shows the week, and the list
            below marks the plan that is running. */}
        {/* Task list — pages of whole rows, never a scrollbar. */}
        {/* Decision 58 — at the bottom, as tall as its rows (up to about four);
            more scroll in place, so no gap opens between the dial and the list. */}
        {/* The rail needs height for its names: a narrow window shows the card instead. */}
        {(planView === 'card' || (planView === 'rail' && !stageWide)) && listShown && <PlanCard {...planProps} wide={stageWide} />}
        {planView === 'rail' && stageWide && listShown && <PlanRail {...planProps} wide={stageWide} laneOf={(id) => laneByTaskId.get(id) ?? 0} lanes={trackTotalLanes} />}
        <div
          data-testid="clock-task-pages"
          ref={(el) => {
            // The plan going on now stays in view in a long list.
            if (!el || activeIdx < 0) return;
            const row = el.querySelectorAll<HTMLElement>('[data-testid="clock-task-row"]')[activeIdx];
            if (row && (row.offsetTop < el.scrollTop || row.offsetTop + row.offsetHeight > el.scrollTop + el.clientHeight)) el.scrollTop = row.offsetTop - 4;
          }}
          className="clock-list nowheel"
          style={{ width: stageWide ? 'min(46%, 280px)' : '100%', flex: '0 0 auto', maxHeight: stageWide ? '100%' : 'min(132px, 34%)', overflowY: 'auto', overscrollBehavior: 'contain', display: dialOnly || tasks.length === 0 || planView !== 'list' ? 'none' : 'flex', flexDirection: 'column', gap: 1, fontFamily: 'var(--font-mono)', marginTop: stageWide ? 0 : 'auto' }}
        >
          {tasks.map((t, i) => {
            const ended = isToday && nowFloat >= t.realEnd;
            const on    = i === activeIdx;
            // Strike through only what is actually done; a past task that is
            // still open is just dimmed (striking it read as "finished").
            const isDone = taskInfo.get(t.id)?.done === true;
            return (
              <div
                key={t.id}
                data-testid="clock-task-row"
                onClick={(ev) => openTaskInfo(t.id, t.realStart, t.realEnd, ev)}
                onContextMenu={(ev) => openTaskMenu(t.id, t.realStart, t.realEnd, ev)}
                onPointerEnter={() => setHoverTaskId(t.id)}
                onPointerLeave={() => setHoverTaskId((h) => (h === t.id ? null : h))}
                style={{
                  borderRadius: 4,
                  background: hoverTaskId === t.id ? 'color-mix(in srgb, var(--ink) 6%, transparent)' : 'transparent',
                  transition: 'background 120ms',
                  display: 'grid',
                  gridTemplateColumns: '4px 56px 1fr auto',
                  alignItems: 'center',
                  gap: 8,
                  padding: '4px 0',
                  // Over: quieter ink, never faded below readable. Carried on
                  // the Calendar: it steps back, as there.
                  opacity: t.id === carriedId ? 0.45 : 1,
                  position: 'relative',
                }}
              >
                {/* The task's colour as a dot, as in the Todo rows (no left bar). */}
                <span
                  aria-hidden
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: t.colorVar,
                    display: 'inline-block',
                    alignSelf: 'center',
                    opacity: ended ? 0.5 : 1,
                  }}
                />
                {/* Start time */}
                <span
                  style={{
                    color: on ? 'color-mix(in srgb, var(--rust) 75%, var(--ink))' : 'var(--ink-3)',
                    fontSize: 11,
                    letterSpacing: '0.02em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {fmtTime(t.realStart)}
                </span>
                {/* Name */}
                <span
                  style={{
                    color: ended ? 'var(--ink-3)' : 'var(--ink)',
                    fontSize: 12,
                    fontFamily: 'var(--font-sans)',
                    fontWeight: on ? 600 : 400,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    textDecoration: isDone ? 'line-through' : 'none',
                    textDecorationColor: 'var(--ink-4)',
                  }}
                >
                  {t.name}
                </span>
                {/* Duration */}
                <span
                  style={{
                    color: 'var(--ink-3)',
                    fontSize: 11,
                    letterSpacing: '0.02em',
                  }}
                >
                  {fmtDur(t.end - t.start)}
                </span>
              </div>
            );
          })}
        </div>
        </div>
        {!dialOnly && dueItems.length > 0 && (
          <div
            data-testid="clock-due"
            title="This day with no time: plans for any time, and deadlines (flag). From the Todo list."
            style={{ width: '100%', display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 8px', padding: '6px 0 2px', borderTop: '1px solid var(--paper-2)', fontSize: 11.5, fontFamily: 'var(--font-sans)', color: 'var(--ink-2)' }}
          >
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, letterSpacing: '0.08em', color: 'var(--ink-4)' }}>ANY TIME</span>
            {dueItems.map((d) => (
              <span key={`${d.kind}-${d.id}`} data-testid="clock-due-item" style={{ color: d.overdue ? 'var(--rust)' : 'var(--ink-2)', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                {d.kind === 'deadline' && <MenuIcon name="deadline" size={10} />}
                {d.text}{d.overdue ? ` · was ${new Date(`${d.dueOn}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short' })}` : ''}
              </span>
            ))}
          </div>
        )}
        </div>
      </div>

      {/* #6/#12 — tracked-reality info + delete popup (right-click an arc). */}
      {ctxMenu && (
        <ContextMenu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenu.items} onDismiss={() => setCtxMenu(null)} />
      )}
      {dialDraw?.card && (() => {
        const s0 = Math.min(dialDraw.m0, dialDraw.m);
        const e0 = Math.max(dialDraw.m0, dialDraw.m);
        const [yy, mm, dd] = dialDraw.day0.split('-').map(Number) as [number, number, number];
        const startMs = new Date(yy, mm - 1, dd, 0, s0).getTime();
        const endMs = new Date(yy, mm - 1, dd, 0, e0).getTime();
        // The day the time starts on (a drag back past 00:00 starts the day before).
        const startDay = new Date(startMs);
        const day = `${startDay.getFullYear()}-${String(startDay.getMonth() + 1).padStart(2, '0')}-${String(startDay.getDate()).padStart(2, '0')}`;
        const startMin = startDay.getHours() * 60 + startDay.getMinutes();
        return (
          <DragAddCard
            x={dialDraw.card.x}
            y={dialDraw.card.y}
            day={day}
            startMin={startMin}
            endMin={startMin + (e0 - s0)}
            past={endMs <= Date.now()}
            onClose={cancelDialDraw}
            onAddEvent={(d) => {
              setDialDraw(null);
              dialStartRef.current = null;
              const isoDow = ((startDay.getDay() + 6) % 7) + 1;
              const time = hmOfMin(startMin);
              const len = e0 - s0;
              if (d.mode === 'once') void habitMotherCommand('habit.add', { name: d.name, kind: 'routine', schedule: { kind: 'weekly', days: [isoDow], timeOfDay: time, durationMin: len }, on: day });
              else {
                const days = [...d.days].sort();
                void habitMotherCommand('habit.add', { name: d.name, kind: 'routine', schedule: days.length === 7 ? { kind: 'daily', timeOfDay: time, durationMin: len } : { kind: 'weekly', days, timeOfDay: time, durationMin: len } });
              }
            }}
            onAddTask={(name) => {
              setDialDraw(null);
              dialStartRef.current = null;
              void addPlanAt(name, day, hmOfMin(startMin), e0 - s0);
            }}
            onLog={(c) => {
              const err = c.taskId ? addPastSegment(startMs, endMs, c.taskId) : addPastSegment(startMs, endMs, null, c.label, c.tag);
              if (!err) { setDialDraw(null); dialStartRef.current = null; }
              return err;
            }}
          />
        );
      })()}
      {taskPopup && (
        <TaskInfoPopup {...taskPopup} onClose={() => setTaskPopup(null)} />
      )}
      {realityPopup && createPortal(
        <>
          <div onClick={() => setRealityPopup(null)} style={{ position: 'fixed', inset: 0, zIndex: Z.popupBackdrop }} />
          <div
            data-testid="clock-reality-popup"
            style={{
              position: 'fixed',
              left: Math.min(realityPopup.x + 4, window.innerWidth - 250),
              top: realityPopup.y + 6,
              zIndex: Z.popup,
              background: 'var(--paper)',
              border: '1px solid var(--paper-3)',
              borderRadius: 8,
              padding: SPACE.panelPad,
              ...popupColumn,
              fontFamily: 'var(--font-mono)',
              color: 'var(--ink)',
              minWidth: 210,
              boxShadow: 'var(--shadow-1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span aria-hidden style={{ width: 10, height: 10, borderRadius: 999, flexShrink: 0, background: spanTone(tagLibrary, realityPopup.seg, easy) }} />
              <span style={{ fontSize: 12, fontWeight: 700 }}>{realityPopup.seg.kind === 'work' ? (!easy && !realityPopup.seg.taskId && realityPopup.seg.label) || 'Focus session' : 'Break'}</span>
              {realityPopup.seg.live && <span style={{ fontSize: 11, color: 'var(--acid-ink, var(--acid))', display: 'inline-flex', alignItems: 'center', gap: 4 }}><LineGlyph name="dot" size={8} />LIVE</span>}
            </div>
            {/* #207 — click a time to change it; a running session's "now" becomes "Stop at". */}
            <SpanTimeEditor
              testIdPrefix="clock-reality-time"
              seg={realityPopup.seg}
              onSaved={(startMs, endMs) => {
                if (realityPopup.seg.live) setRealityPopup(null);
                else setRealityPopup({ ...realityPopup, seg: { ...realityPopup.seg, startMs, endMs } });
              }}
            />
            <div style={{ color: 'var(--ink-3)', fontSize: 11, letterSpacing: '0.04em' }}>
              {realityPopup.seg.live ? 'So far · ' : 'Duration · '}
              {Math.max(1, Math.round((realityPopup.seg.endMs - realityPopup.seg.startMs) / 60_000))} min
            </div>
            {!easy && realityPopup.seg.kind === 'work' && !realityPopup.seg.live && (
              <CountsToward
                testId="clock-reality-retag"
                segId={realityPopup.seg.id}
                taskId={realityPopup.seg.taskId ?? null}
                taskName={spanTaskName(useBoardStore.getState().board?.nodes, realityPopup.seg)}
                categoryTag={realityPopup.seg.tag ?? null}
                label={realityPopup.seg.label}
                onChanged={(what) => setRealityPopup({ ...realityPopup, seg: { ...realityPopup.seg, ...what } })}
              />
            )}
            {!realityPopup.seg.live && (
              <button
                type="button"
                data-testid="clock-reality-delete"
                onClick={() => { deleteClockSegment(realityPopup.seg.id); setRealityPopup(null); }}
                style={{ width: '100%', fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 600, color: 'var(--rust)', background: 'transparent', border: '1px solid var(--rust)', borderRadius: 4, padding: '5px 8px', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.06em' }}
              >
                Delete segment
              </button>
            )}
          </div>
        </>,
        document.body,
      )}
    </MotherFrame>
  );
}
