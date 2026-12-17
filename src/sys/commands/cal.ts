// ADR 0003/0005 — `krnl cal show` CLI command.
// Reads the cascade schedule SSOT (selectSchedule) and prints a human-readable
// or JSON list of all scheduled task placements.

import { loadBoardFrom, saveBoardTo } from '../../main/persistence/board';
import type { SysResult } from '../SysFacade';
import { selectSchedule } from '../../renderer/store/scheduleSelector';
import type { ScheduledTaskPlacement } from '../../renderer/store/scheduleSelector';
import type { Board } from '../../shared/types';
import { allDayEventOn, isOneTimeEvent, routineOccurrence, type Habit } from '../../renderer/components/nodes/HabitNode/types';
import type { TaskState } from '../../renderer/components/nodes/TaskNode/types';
import type { AnyNode as SharedAnyNode } from '../../shared/dispatch/types';
import { isValidYMD, localYMD } from '../../shared/ymd';
import { searchCalendar, hitWhen } from '../../renderer/components/nodes/CalendarNode/calendarSearch';
import { resolveNodeRef } from '../../shared/dispatch/resolveRef';
import { lineUp } from '../../renderer/components/nodes/CalendarNode/lineUp';
import { taskSchedule } from './task';
import { calendarSetDirection, calendarSetLayers, calendarSetZoom } from '../../renderer/components/nodes/CalendarNode/commands';
import { calendarLayersOf } from '../../renderer/components/nodes/CalendarNode/types';
import { CAL_ZOOM_MAX, CAL_ZOOM_MIN, granularityFor, type CalendarState } from '../../renderer/components/nodes/CalendarNode/types';

export interface CalCtx {
  boardPath: string;
}

function loadBoard(ctx: CalCtx): Board | null {
  const raw = loadBoardFrom(ctx.boardPath);
  if (typeof raw !== 'object' || raw === null) return null;
  const b = raw as Record<string, unknown>;
  if (!Array.isArray(b['nodes'])) b['nodes'] = [];
  if (!Array.isArray(b['edges'])) b['edges'] = [];
  // selectSchedule only reads .nodes and .edges; cast is safe.
  return b as unknown as Board;
}

function hhmm(iso: string): string {
  // Extract HH:MM from "YYYY-MM-DDTHH:MM" or "YYYY-MM-DDTHH:MM:SS".
  const t = iso.split('T')[1];
  if (!t) return iso;
  return t.slice(0, 5);
}

/**
 * `krnl cal show [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--json]`
 * Prints all cascade-scheduled task placements, sorted by startISO.
 *
 * Both --from and --to are INCLUSIVE date bounds (compared against the
 * YYYY-MM-DD prefix of startISO). `--from 2026-05-18 --to 2026-05-18`
 * returns every task whose start date is 2026-05-18. The earlier
 * exclusive-upper-bound behaviour was a footgun: same-day --from/--to
 * pairs returned [], which was the exact filter shape the AI assistant
 * reaches for when asked "show me tomorrow's calendar" (user report
 * 2026-05-17 r2).
 */
/** `krnl cal search <words>` — plans and events whose name matches, best first. */
export async function calSearch(ctx: CalCtx, query: string, json = false): Promise<SysResult> {
  if (!query.trim()) return { ok: false, message: 'cal search needs some words, e.g. cal search dentist' };
  const board = loadBoard(ctx);
  if (!board) return { ok: false, message: 'Board not found or empty.' };
  const today = localYMD(new Date());
  const hits = searchCalendar(board as unknown as Parameters<typeof searchCalendar>[0], query, today, 20);
  if (json) return { ok: true, message: JSON.stringify(hits, null, 2), data: { hits } };
  if (hits.length === 0) return { ok: true, message: `Nothing on the calendar called "${query.trim()}".`, data: { hits } };
  const lines = hits.map((h) => `${h.kind === 'plan' ? 'plan ' : 'event'}  ${h.name}  —  ${hitWhen(h, today)}`);
  return { ok: true, message: lines.join('\n'), data: { hits } };
}

/** `krnl cal goto <words>` — move the Calendar to the day of the best match (its view stays). */
export function calGoto(ctx: CalCtx & { onBoardChanged?: () => void }, query: string): SysResult {
  if (!query.trim()) return { ok: false, message: 'cal goto needs some words, e.g. cal goto dentist' };
  const board = loadBoard(ctx);
  if (!board) return { ok: false, message: 'Board not found or empty.' };
  const cal = board.nodes.find((n) => n.kind === 'calendar' && n.isMother);
  if (!cal) return { ok: false, message: 'No calendar on the board' };
  const today = localYMD(new Date());
  const hit = searchCalendar(board as unknown as Parameters<typeof searchCalendar>[0], query, today, 20).find((h) => h.date !== null);
  if (!hit?.date) return { ok: false, message: `Nothing with a day is called "${query.trim()}".` };
  cal.state = { ...(cal.state as Record<string, unknown>), anchorDate: hit.date };
  saveBoardTo(ctx.boardPath, { ...board, savedAt: new Date().toISOString() });
  ctx.onBoardChanged?.();
  return { ok: true, message: `calendar → ${hit.name} · ${hitWhen(hit, today)}`, data: { hit } };
}

export async function calShow(
  ctx: CalCtx,
  from: string | undefined,
  to: string | undefined,
  json = false,
): Promise<SysResult> {
  // Dates compare as strings: '2026-11-2' would silently drop every result.
  for (const [flagName, v] of [['--from', from], ['--to', to]] as const) {
    if (v !== undefined && !isValidYMD(v)) return { ok: false, message: `bad ${flagName} "${v}" (want a real YYYY-MM-DD date)` };
  }
  const board = loadBoard(ctx);
  if (!board) return { ok: false, message: 'Board not found or empty.' };

  const { placements } = selectSchedule(board);

  // Build taskId → {text, parentTodoId} lookup.
  const taskMeta = new Map<string, { text: string; parentTodoId: string }>();
  for (const n of board.nodes) {
    const node = n as SharedAnyNode;
    if (node.kind !== 'todo.task') continue;
    const ts = node.state as TaskState;
    if (ts.parentTaskId !== null) continue; // subtasks excluded
    taskMeta.set(node.id, { text: ts.text, parentTodoId: ts.parentTodoId });
  }

  // Filter by date range if provided. Both bounds are inclusive on the
  // YYYY-MM-DD date prefix of startISO. --from matches `startISO >= from`
  // (already inclusive because "2026-05-18" <= "2026-05-18T07:00"). --to
  // must use `<=` on the date prefix so same-day windows like
  // `--from 2026-05-18 --to 2026-05-18` actually return that day.
  let filtered: ScheduledTaskPlacement[] = [...placements.values()];
  if (from) filtered = filtered.filter((p) => p.startISO >= from);
  if (to) filtered = filtered.filter((p) => p.startISO.slice(0, 10) <= to);
  filtered.sort((a, b) => a.startISO.localeCompare(b.startISO));

  if (json) {
    const payload = filtered.map((p) => ({
      ...p,
      text: taskMeta.get(p.taskId)?.text ?? '(unknown)',
    }));
    return { ok: true, message: JSON.stringify(payload), data: payload };
  }

  // Repeating events (a class, a shift) are on the Calendar too: listed for
  // the dates asked, or this week (an event repeats for ever).
  const events = eventLines(board, from, to);

  if (filtered.length === 0 && events.length === 0) {
    return { ok: true, message: 'No scheduled tasks.', data: [] };
  }

  const taskLines = filtered.map((p) => {
    const meta = taskMeta.get(p.taskId);
    const text = meta?.text ?? '(unknown)';
    const prefix = p.isAnchor ? '[A]' : ' -> ';
    const dateTag = p.startISO.slice(0, 10);
    const timeRange = `${hhmm(p.startISO)}-${hhmm(p.endISO)}`;
    const parallel = p.parallelGroupId !== null ? ` [p${p.parallelBranchIndex ?? 0}]` : '';
    return { key: p.startISO, line: `${dateTag}  ${timeRange}${parallel}  ${prefix}  ${p.taskId.slice(0, 8)}  ${text}` };
  });
  const lines = [...taskLines, ...events].sort((a, b) => a.key.localeCompare(b.key)).map((l) => l.line);

  return {
    ok: true,
    message: lines.join('\n'),
    data: filtered.map((p) => ({ ...p, text: taskMeta.get(p.taskId)?.text ?? '(unknown)' })),
  };
}

/** `krnl cal view <day|week|month|year> [--date YYYY-MM-DD]` — switch the Calendar view. */
/** `krnl cal zoom <1-6>` — the week / day view's hour height (and snap grid). */
export function calZoom(ctx: CalCtx & { onBoardChanged?: () => void }, zoom: number | undefined): SysResult {
  if (zoom === undefined || zoom < CAL_ZOOM_MIN || zoom > CAL_ZOOM_MAX) {
    return { ok: false, message: `cal zoom requires a number from ${CAL_ZOOM_MIN} to ${CAL_ZOOM_MAX}` };
  }
  const board = loadBoard(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const cal = board.nodes.find((n) => n.kind === 'calendar' && n.isMother);
  if (!cal) return { ok: false, message: 'No calendar on the board' };
  cal.state = calendarSetZoom(cal.state as CalendarState, { zoom });
  saveBoardTo(ctx.boardPath, { ...board, savedAt: new Date().toISOString() });
  ctx.onBoardChanged?.();
  return { ok: true, message: `calendar zoom ${zoom} (${granularityFor(zoom)}-minute grid)`, data: { zoom } };
}

/** `krnl cal direction [columns|rows]` — days side by side, or under each other (day and week views); alone, says which. */
export function calDirection(ctx: CalCtx & { onBoardChanged?: () => void }, direction: string | undefined, json = false): SysResult {
  if (direction !== undefined && direction !== 'columns' && direction !== 'rows') {
    return { ok: false, message: 'cal direction <columns|rows> (columns: days side by side · rows: days under each other)' };
  }
  const board = loadBoard(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const cal = board.nodes.find((n) => n.kind === 'calendar' && n.isMother);
  if (!cal) return { ok: false, message: 'No calendar on the board' };
  const say = (d: 'columns' | 'rows'): SysResult => {
    const data = { direction: d };
    return { ok: true, message: json ? JSON.stringify(data) : `calendar direction ${d} (${d === 'rows' ? 'days under each other' : 'days side by side'})`, data };
  };
  if (direction === undefined) return say((cal.state as CalendarState).direction === 'rows' ? 'rows' : 'columns');
  cal.state = calendarSetDirection(cal.state as CalendarState, { direction });
  saveBoardTo(ctx.boardPath, { ...board, savedAt: new Date().toISOString() });
  ctx.onBoardChanged?.();
  return say(direction);
}

/**
 * krnl cal layers                     → show both layers' state
 * krnl cal layers recorded|habits|routines|linked|note|sleep|stages|week-stages on|off
 * (`week-stages`: the sleep stages on every night of a week, not only on the day you look at. `note`: the "Nothing from Google Calendar this week" line.)
 * The recorded rail and the habit pills over the plan (calendar F-layers).
 */
export function calLayers(
  ctx: CalCtx & { onBoardChanged?: () => void },
  layer: string | undefined,
  on: string | undefined,
  json = false,
): SysResult {
  const board = loadBoard(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const cal = board.nodes.find((n) => n.kind === 'calendar' && n.isMother);
  if (!cal) return { ok: false, message: 'No calendar on the board' };
  const cur = calendarLayersOf(cal.state as CalendarState);
  const show = (l: typeof cur): string => `recorded ${l.recorded ? 'on' : 'off'} · habits ${l.habits ? 'on' : 'off'} · routines ${l.routines ? 'on' : 'off'} · linked ${l.linked ? 'on' : 'off'} · note ${l.linkedNote ? 'on' : 'off'} · sleep ${l.sleep ? 'on' : 'off'} · stages ${l.sleepStages ? 'on' : 'off'} · week-stages ${l.sleepStagesWeek ? 'on' : 'off'}`;
  if (layer === undefined) return { ok: true, message: json ? JSON.stringify(cur) : show(cur), data: cur };
  if (layer !== 'recorded' && layer !== 'habits' && layer !== 'routines' && layer !== 'linked' && layer !== 'note' && layer !== 'sleep' && layer !== 'stages' && layer !== 'week-stages') return { ok: false, message: 'cal layers <recorded|habits|routines|linked|note|sleep|stages|week-stages> <on|off>' };
  if (on !== 'on' && on !== 'off') return { ok: false, message: `cal layers ${layer} needs on or off` };
  cal.state = calendarSetLayers(cal.state as CalendarState, { [layer === 'note' ? 'linkedNote' : layer === 'stages' ? 'sleepStages' : layer === 'week-stages' ? 'sleepStagesWeek' : layer]: on === 'on' });
  saveBoardTo(ctx.boardPath, { ...board, savedAt: new Date().toISOString() });
  ctx.onBoardChanged?.();
  const next = calendarLayersOf(cal.state as CalendarState);
  return { ok: true, message: show(next), data: next };
}

export function calView(
  ctx: CalCtx & { onBoardChanged?: () => void },
  view: string | undefined,
  date: string | undefined,
): SysResult {
  const views = ['day', 'week', 'month', 'year'];
  if (!view || !views.includes(view)) return { ok: false, message: 'cal view requires <day|week|month|year>' };
  if (date !== undefined && !isValidYMD(date)) return { ok: false, message: `bad --date "${date}" (want a real YYYY-MM-DD date)` };
  const board = loadBoard(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const cal = board.nodes.find((n) => n.kind === 'calendar' && n.isMother);
  if (!cal) return { ok: false, message: 'No calendar on the board' };
  cal.config = { ...(cal.config as Record<string, unknown>), view };
  if (date) cal.state = { ...(cal.state as Record<string, unknown>), anchorDate: date };
  saveBoardTo(ctx.boardPath, { ...board, savedAt: new Date().toISOString() });
  ctx.onBoardChanged?.();
  return { ok: true, message: `calendar → ${view}${date ? ` (${date})` : ''}` };
}

/**
 * `krnl cal lineup <task> <task> [...] [--json]` (calendar-clock-visuals F28)
 * Puts the plans one after another, in start order, from the first of them
 * (never before now), as the Calendar shelf's "Line up" button. A chain moves
 * as one (its anchor carries the time); a done plan stays where it is.
 */
export async function calLineup(
  ctx: CalCtx & { onBoardChanged?: () => void },
  refs: string[],
  json = false,
  nowMs: number = Date.now(),
): Promise<SysResult> {
  if (refs.length < 2) return { ok: false, message: 'cal lineup needs at least two tasks: cal lineup <task> <task> [...]' };
  const board = loadBoard(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const placements = selectSchedule(board).placements;
  const items: Array<{ taskId: string; startMs: number; lengthMin: number }> = [];
  for (const ref of refs) {
    const r = resolveNodeRef(board as never, ref, 'todo.task');
    if (!r.ok) return { ok: false, message: `cal lineup: no single task matches "${ref}"` };
    const node = board.nodes.find((n) => n.id === r.id);
    const p = placements.get(r.id);
    if (!node || !p) return { ok: false, message: `cal lineup: "${ref}" is not on the calendar` };
    if ((node.state as TaskState).done) continue;
    // A chain moves as one: its anchor carries the time, its followers come along.
    const anchor = p.anchorTaskId;
    if (items.some((it) => it.taskId === anchor)) continue;
    const members = [...placements.values()].filter((q) => q.anchorTaskId === anchor);
    const startMs = Math.min(...members.map((q) => new Date(q.startISO).getTime()));
    const endMs = Math.max(...members.map((q) => new Date(q.endISO).getTime()));
    items.push({ taskId: anchor, startMs, lengthMin: Math.round((endMs - startMs) / 60_000) });
  }
  const moves = lineUp(items, nowMs);
  for (const [i, mv] of moves.entries()) {
    const res = await taskSchedule({ boardPath: ctx.boardPath }, mv.taskId, mv.scheduledFor);
    if (!res.ok) {
      // Moves before this one are already saved: show them, and say so.
      if (i > 0) ctx.onBoardChanged?.();
      const why = res.message ?? 'cal lineup: a move failed';
      return { ok: false, message: i > 0 ? `${why} (${i} of ${moves.length} moved before this)` : why };
    }
  }
  if (moves.length) ctx.onBoardChanged?.();
  const text = moves.length === 0 ? 'Already lined up.' : moves.map((m) => `${m.taskId.slice(0, 8)} -> ${m.scheduledFor.replace('T', ' ')}`).join('\n');
  return { ok: true, message: json ? JSON.stringify(moves) : text, data: moves };
}

/** Repeating events between `from` and `to` (inclusive; default: this Monday to Sunday). */
function eventLines(board: Board, from: string | undefined, to: string | undefined): Array<{ key: string; line: string }> {
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const start = from ?? ymd(monday);
  const [sy, sm, sd] = start.split('-').map(Number) as [number, number, number];
  const end = to ?? ymd(new Date(sy, sm - 1, sd + 6));
  const habits = board.nodes.filter((n) => n.kind === 'habit').flatMap((n) => ((n.state as { habits?: Habit[] } | null)?.habits ?? []));
  const out: Array<{ key: string; line: string }> = [];
  const hm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  for (let i = 0; i < 400; i++) {
    const day = ymd(new Date(sy, sm - 1, sd + i));
    if (day > end) break;
    for (const h of habits) {
      if (allDayEventOn(h, day)) { out.push({ key: `${day}T00:00`, line: `${day}  all day      [E]  ${h.id.slice(0, 8)}  ${h.name} (event${h.endsOn !== h.startsOn ? `, ${h.startsOn} to ${h.endsOn}` : ''})` }); continue; }
      const occ = routineOccurrence(h, day);
      if (!occ || occ.skipped) continue;
      const len = h.schedule?.durationMin ?? 60;
      out.push({ key: `${day}T${hm(occ.startMin)}`, line: `${day}  ${hm(occ.startMin)}-${hm(occ.startMin + len)}  [E]  ${h.id.slice(0, 8)}  ${h.name} (${isOneTimeEvent(h) ? 'event' : `repeating event${occ.moved ? ', moved this time' : ''}`})` });
    }
  }
  return out;
}
