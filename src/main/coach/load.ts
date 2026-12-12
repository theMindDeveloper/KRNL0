// Builds the coach's input from the files beside the board (study-coach NF1):
// the board, its time log, the health folder and the coach log. Shared by the
// sys CLI (`krnl coach …`) and, later, the main process's coach service.

import { linksOf } from '../../shared/calsync/types';
import { makeTagOrNull, tagCompletionsOf } from '../../shared/tags/resolver';
import { existsSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { loadBoardFrom } from '../persistence/board';
import { asBackfillBoard, ensureTimeLogBackfilled, queryTimeLog } from '../persistence/timelog';
import { foldTimeLog } from '../../shared/timelog';
import { addDaysYMD, localYMD } from '../../shared/ymd';
import { HealthStore, healthDirOf } from '../health/store';
import { isDayScheduled, isRoutine, routineSpansOn, type Habit } from '../../renderer/components/nodes/HabitNode/types';
import type { CoachEffort, CoachHabit, CoachInput, CoachMoment, CoachNight, CoachOpenTask, CoachPlanDay, CoachSpan, CoachTaskDone, CoachTimer } from '../../shared/coach';
import { CoachStore, coachDirOf } from './store';

const HISTORY_DAYS = 120;

interface NodeLike { id: string; kind: string; state: unknown; config?: unknown; isMother?: boolean }
interface PomoRec { id?: string; startedAt?: string; endedAt?: string; completed?: boolean; kind?: string; targetMin?: number }

const localStart = (ymd: string): number => { const [y, m, d] = ymd.split('-').map(Number) as [number, number, number]; return new Date(y, m - 1, d).getTime(); };
const asObj = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {});

export interface CoachLoadOpts {
  now?: number;
  moment?: CoachMoment;
  byAssistant?: boolean;
  all?: boolean;
  taskLength?: CoachInput['taskLength'];
}

export interface LoadedCoach { input: CoachInput; store: CoachStore; coverage: Record<string, number | string> }

export function loadCoachInput(boardPath: string, opts: CoachLoadOpts = {}): LoadedCoach {
  const now = opts.now ?? Date.now();
  const today = localYMD(new Date(now));
  const from = addDaysYMD(today, -HISTORY_DAYS);
  const board = asObj(loadBoardFrom(boardPath));
  const nodes = (Array.isArray(board['nodes']) ? board['nodes'] : []) as NodeLike[];

  // ── timer ──
  const pomo = nodes.find((n) => n.kind === 'pomo');
  const pState = asObj(pomo?.state), pCfg = asObj(pomo?.config);
  const timer: CoachTimer = {
    mode: pCfg['mode'] === 'observe' ? 'observe' : 'pomodoro',
    sessionMin: typeof pCfg['sessionMin'] === 'number' ? (pCfg['sessionMin'] as number) : 25,
    shortBreakMin: typeof pCfg['shortBreakMin'] === 'number' ? (pCfg['shortBreakMin'] as number) : 5,
  };
  const history = (Array.isArray(pState['history']) ? pState['history'] : []) as PomoRec[];
  const recById = new Map(history.filter((r) => typeof r.id === 'string').map((r) => [r.id!, r]));
  const running = (pState['status'] === 'running' || pState['status'] === 'break') && typeof pState['startedAt'] === 'string' && pState['status'] === 'running'
    ? { start: Date.parse(pState['startedAt'] as string), label: String(pState['label'] ?? ''), tag: typeof pState['tag'] === 'string' ? (pState['tag'] as string) : null }
    : null;

  // ── time log ──
  let fold: ReturnType<typeof foldTimeLog> | null = null;
  // One span store (Decision 74): the folded time log, filled once from the board's timer history.
  try { ensureTimeLogBackfilled(dirname(boardPath), () => asBackfillBoard(board)); } catch { /* answer from what the log holds */ }
  try { fold = foldTimeLog(queryTimeLog(dirname(boardPath), from, today), { fromYMD: from, toYMD: today }); } catch { fold = null; }
  // one tag rule with Analytics, Health and the running timer (audit)
  const tagOf = makeTagOrNull(nodes as unknown as Array<Record<string, unknown>>, tagCompletionsOf(board));
  const spans: CoachSpan[] = (fold?.spans ?? []).map((s) => {
    const rec = recById.get(s.spanId);
    const out: CoachSpan = { id: s.spanId, kind: s.kind, start: Date.parse(s.startedAt), end: Date.parse(s.endedAt), tag: tagOf(s.taskId, s.taskText, s.tag), taskId: s.taskId, label: s.taskText, manual: s.manual };
    const t = (s as { targetMin?: number }).targetMin ?? rec?.targetMin;
    if (typeof t === 'number') out.targetMin = t;
    if (typeof rec?.completed === 'boolean') out.completed = rec.completed;
    return out;
  }).filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end));

  const tasksDone: CoachTaskDone[] = (fold?.tasks ?? []).filter((t) => t.done && t.taskId && (t.plannedMin ?? 0) > 0 && t.completions.length)
    .map((t) => ({ taskId: t.taskId!, tag: t.tag, plannedMin: t.plannedMin!, actualMin: t.totalMin, completedAt: Date.parse(t.completions[t.completions.length - 1]!) }));

  const planDays: CoachPlanDay[] = [];
  if (fold) {
    for (const [taskId, plans] of Object.entries(fold.plans)) {
      const days = new Set(plans.filter((p) => p.start).map((p) => p.start!.slice(0, 10)));
      const done = fold.completions.filter((c) => c.taskId === taskId).map((c) => localYMD(new Date(c.at)));
      for (const day of days) planDays.push({ taskId, day, doneSameDay: done.includes(day) });
    }
  }

  // ── tasks and todos ──
  const tasks = new Map(nodes.filter((n) => n.kind === 'todo.task').map((n) => [n.id, asObj(n.state)]));
  const todo = nodes.find((n) => n.kind === 'todo');
  const items = (Array.isArray(asObj(todo?.state)['items']) ? asObj(todo?.state)['items'] : []) as Array<Record<string, unknown>>;
  const openTasks: CoachOpenTask[] = items.filter((i) => i['done'] !== true && !i['droppedAt']).map((i) => {
    const t = typeof i['taskNodeId'] === 'string' ? tasks.get(i['taskNodeId'] as string) : undefined;
    const sched = (t?.['scheduledFor'] ?? i['scheduledFor']) as string | undefined;
    return {
      id: String(i['id']), taskRef: typeof i['taskNodeId'] === 'string' ? (i['taskNodeId'] as string) : null, text: String(i['text'] ?? ''),
      tag: typeof i['tag'] === 'string' ? (i['tag'] as string) : null,
      // study-coach F4 (audit): "no set time" is no plan, whatever placeholder length the card carries
      plannedMin: t?.['timeOpen'] === true || i['timeOpen'] === true ? 0 : typeof t?.['plannedMin'] === 'number' ? (t['plannedMin'] as number) : 0,
      scheduledFor: typeof sched === 'string' ? sched : null, dueOn: typeof i['dueOn'] === 'string' ? (i['dueOn'] as string) : null,
    };
  });

  // ── habits and events ──
  const habitNode = nodes.find((n) => n.kind === 'habit');
  const allHabits = (Array.isArray(asObj(habitNode?.state)['habits']) ? asObj(habitNode?.state)['habits'] : []) as Habit[];
  const last42 = Array.from({ length: 42 }, (_, i) => addDaysYMD(today, -i - 1));
  const habits: CoachHabit[] = allHabits.filter((h) => !isRoutine(h)).map((h) => {
    const sc = h.schedule;
    const daysArg = !sc || sc.kind === 'daily' ? '--daily' : sc.kind === 'weekdays' ? '--weekdays' : `--weekly --days ${sc.days.join(',')}`;
    return {
      id: h.id, name: h.name, createdAt: h.createdAt, log: h.log, archived: h.archived, perWeek: h.perWeek ?? null,
      hasTime: typeof sc?.timeOfDay === 'string', daysArg,
      scheduled: last42.filter((d) => d >= h.createdAt.slice(0, 10) && isDayScheduled(sc, d) && !(h.rest ?? []).includes(d)),
    };
  });
  const events = allHabits.filter((h) => isRoutine(h)).flatMap((h) => {
    const out: Array<{ start: number; end: number; title: string }> = [];
    for (let i = -45; i <= 2; i++) {
      const d = addDaysYMD(today, i);
      for (const sp of routineSpansOn(h, d)) if (!sp.skipped && !sp.spill) out.push({ start: localStart(d) + sp.fullStart * 60_000, end: localStart(d) + sp.fullEnd * 60_000, title: h.name });
    }
    return out;
  });
  // study-coach Inputs (audit): linked calendars (Google, iCloud, .ics) count as events, timing only. Their
  // titles are never read here, so nothing the assistant can see carries them (Decision 73).
  const evFrom = localStart(addDaysYMD(today, -45)), evTo = localStart(addDaysYMD(today, 3));
  for (const l of linksOf(board)) {
    if (!l.on) continue;
    for (const e of l.events) {
      const allDay = e.allDay === true || e.start.length <= 10;
      if (allDay) continue; // an all-day event does not fill the hours
      const s = Date.parse(e.start), en = Date.parse(e.end);
      if (!Number.isFinite(s) || !Number.isFinite(en) || en <= s || en < evFrom || s > evTo) continue;
      events.push({ start: s, end: en, title: 'Calendar event' });
    }
  }

  // ── health ──
  const hs = new HealthStore(healthDirOf(boardPath));
  const hState = hs.readState();
  const daily = hs.readDaily();
  const nightsAll: CoachNight[] = Object.entries(daily.days).filter(([, d]) => d.sleep).map(([date, d]) => ({
    date, start: Date.parse(d.sleep!.start), end: Date.parse(d.sleep!.end), minutesAsleep: d.sleep!.minutesAsleep, minutesInBed: d.sleep!.minutesInBed,
  })).filter((n) => Number.isFinite(n.start));
  const nights = nightsAll.length ? nightsAll : null;
  let effort: CoachEffort[] | null = null;
  const sumPath = join(healthDirOf(boardPath), 'summaries.json');
  if (existsSync(sumPath)) {
    try {
      const raw = JSON.parse(readFileSync(sumPath, 'utf8')) as { sessions?: Array<{ start: string; end: string; tag: string | null; load: number | null }> };
      effort = (raw.sessions ?? []).filter((s) => typeof s.load === 'number').map((s) => ({ start: Date.parse(s.start), end: Date.parse(s.end), tag: s.tag, load: s.load! }));
    } catch { effort = null; }
  }
  const health: CoachInput['health'] = !nights && !effort ? 'absent' : opts.byAssistant ? (hState.assistant === 'allowed' ? 'allowed' : 'withheld') : 'user';

  const store = new CoachStore(coachDirOf(boardPath));
  const input: CoachInput = {
    now, spans, tasksDone, openTasks, planDays, habits, events, nights, effort, liveEffort: null,
    watchDataAt: hState.lastSyncAt ? Date.parse(hState.lastSyncAt) : null,
    timer, running, log: store.read(), health, demo: hState.demo === true || nightsAll.some((n) => daily.days[n.date]?.demo === true),
    moment: opts.moment ?? (running ? 'in-block' : 'open'),
    ...(opts.taskLength ? { taskLength: opts.taskLength } : {}),
    ...(opts.all ? { all: true } : {}),
  };
  const coverage = {
    'days with work (120)': new Set(spans.filter((s) => s.kind === 'work').map((s) => localYMD(new Date(s.start)))).size,
    'planned and finished tasks': tasksDone.length,
    habits: habits.length,
    // F33 (F82): before the user allows it, an assistant does not even learn how much health data there is
    'nights with sleep': health === 'withheld' ? 'not shared' : nights ? nights.length : 'no watch',
    'scored sessions': health === 'withheld' ? 'not shared' : effort ? effort.length : 'none',
  };
  return { input, store, coverage };
}
