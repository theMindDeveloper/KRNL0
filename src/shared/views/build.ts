// The views other services read (Decision 69, krnl0-server S14): ready to
// show, version 1. Every moment comes twice, as ISO 8601 with the zone's
// offset and as display text in that zone, because templates (Liquid) cannot
// do time-zone arithmetic. Lists stop at LIST_CAP with their full count
// beside them. A view holds no "current time", so it stays the same until
// something real changes (the server's ETag depends on that).

import type { Board } from '../types';
import { readDay, type AgendaItem, type DayData, type HabitRow, type PlanRow, type TimerInfo } from './day';
import { addDays, dayName, hhmm, isoDow, wallAt, wallToMs } from './time';

export const VIEWS_API = 1;
export const VIEW_NAMES = ['today', 'week', 'timer'] as const;
export type ViewName = (typeof VIEW_NAMES)[number];
export const LIST_CAP = 100;

export const isViewName = (v: unknown): v is ViewName => typeof v === 'string' && (VIEW_NAMES as readonly string[]).includes(v);

export interface BoardRef { id: string; name: string }

interface Head {
  version: 1;
  view: ViewName;
  board: BoardRef;
  timeZone: string;
  generatedAt: string;
  nextChangeAt: string;
}

export interface DateOut { ymd: string; label: string; weekday: string }
export interface PlanOut { id: string; text: string; time: string | null; flag: 'overdue' | 'due' | null }
export interface DoneOut { id: string; text: string }
export interface AgendaOut { id: string; title: string; place: string | null; start: string; end: string; startLabel: string; endLabel: string; kind: 'event' | 'plan' }
export interface TimerOut {
  status: TimerInfo['status'];
  observe: boolean;
  label: string;
  startedAt: string | null;
  endsAt: string | null;
  endsLabel: string | null;
  leftMin: number | null;
  sessionMin: number;
  breakMin: number;
  sessionsToday: number;
  focusMinToday: number;
}
export interface HabitOut {
  id: string;
  name: string;
  done: boolean;
  count: { n: number; target: number; unit: string } | null;
  countLabel: string | null;
  streak: number;
  streakUnit: 'day' | 'week';
  /** This week, Monday first: ticked. */
  week: boolean[];
  /** This week, Monday first: the day counts for the habit. */
  weekDue: boolean[];
}
export interface Totals { plansDone: number; plansOpen: number; habitsDone: number; habitsDue: number; focusMin: number; sessions: number }

export interface TodayView extends Head {
  view: 'today';
  date: DateOut;
  plans: PlanOut[];
  plansCount: number;
  plansDone: DoneOut[];
  plansDoneCount: number;
  agenda: AgendaOut[];
  agendaCount: number;
  tomorrow: AgendaOut[];
  tomorrowCount: number;
  timer: TimerOut;
  habits: HabitOut[];
  habitsCount: number;
  totals: Totals;
}

export interface WeekDayOut extends DateOut { today: boolean; items: Array<{ title: string; time: string | null }>; itemsCount: number }
export interface WeekView extends Head { view: 'week'; date: DateOut; days: WeekDayOut[] }
export interface TimerView extends Head { view: 'timer'; date: DateOut; timer: TimerOut }

export type View = TodayView | WeekView | TimerView;

const pad = (n: number): string => String(n).padStart(2, '0');
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** An instant as "2026-12-03T14:00:00+01:00" in `tz`. */
export function isoAt(ms: number, tz: string): string {
  const w = wallAt(ms, tz);
  const [y, mo, d] = w.ymd.split('-').map(Number) as [number, number, number];
  const minuteStart = Math.floor(ms / 60_000) * 60_000;
  const offset = Math.round((Date.UTC(y, mo - 1, d, 0, w.min) - minuteStart) / 60_000);
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  const sec = Math.floor((ms - minuteStart) / 1000);
  return `${w.iso}:${pad(sec)}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function dateOut(ymd: string): DateOut {
  const dow = isoDow(ymd);
  const name = dayName(dow);
  return { ymd, label: `${name.slice(0, 3)} ${Number(ymd.slice(8, 10))} ${SHORT_MONTHS[Number(ymd.slice(5, 7)) - 1] ?? ''}`, weekday: name };
}

const cap = <T>(xs: readonly T[]): T[] => xs.slice(0, LIST_CAP);

const planOut = (p: PlanRow): PlanOut => ({ id: p.id, text: p.text, time: p.at === null ? null : hhmm(p.at), flag: p.flag });

function agendaOut(a: AgendaItem, ymd: string, tz: string): AgendaOut {
  return {
    id: a.id,
    title: a.title,
    place: a.place,
    start: isoAt(wallToMs(ymd, a.start, tz), tz),
    end: isoAt(wallToMs(ymd, a.end, tz), tz),
    startLabel: hhmm(a.start),
    endLabel: a.end >= 1440 ? '24:00' : hhmm(a.end),
    kind: a.kind,
  };
}

function timerOut(t: TimerInfo, tz: string): TimerOut {
  return {
    status: t.status,
    observe: t.observe,
    label: t.label,
    startedAt: t.startedAt === null ? null : isoAt(t.startedAt, tz),
    endsAt: t.endsAt === null ? null : isoAt(t.endsAt, tz),
    endsLabel: t.endsAt === null ? null : hhmm(wallAt(t.endsAt, tz).min),
    leftMin: t.leftMin,
    sessionMin: t.sessionMin,
    breakMin: t.breakMin,
    sessionsToday: t.sessionsToday,
    focusMinToday: Math.round(t.focusMinToday),
  };
}

function habitOut(h: HabitRow): HabitOut {
  return {
    id: h.id,
    name: h.name,
    done: h.done,
    count: h.count,
    countLabel: h.count ? `${h.count.n}/${h.count.target}${h.count.unit ? ` ${h.count.unit}` : ''}` : null,
    streak: h.streak,
    streakUnit: h.streakUnit,
    week: h.week.map((d) => d.done),
    weekDue: h.week.map((d) => d.due),
  };
}

export interface BuildOptions {
  nowMs: number;
  timeZone: string;
  board: BoardRef;
}

/** The next local midnight after `nowMs`. */
const nextMidnight = (nowMs: number, tz: string): number => wallToMs(wallAt(nowMs, tz).ymd, 1440, tz);

/** Builds one view of `board`. Pure: the same board, moment and zone give the same view. */
export function buildView(view: ViewName, board: Board, opts: BuildOptions): View {
  const tz = opts.timeZone;
  const day: DayData = readDay(board, opts.nowMs, tz);
  const ymd = day.now.ymd;
  const head = (next: number) => ({
    version: 1 as const,
    board: { id: opts.board.id, name: opts.board.name },
    timeZone: tz,
    generatedAt: isoAt(opts.nowMs, tz),
    nextChangeAt: isoAt(next, tz),
  });
  const date = dateOut(ymd);

  if (view === 'week') {
    return {
      ...head(nextMidnight(opts.nowMs, tz)),
      view: 'week',
      date,
      days: day.week.map((d) => ({
        ...dateOut(d.ymd),
        today: d.today,
        items: cap(d.items).map((i) => ({ title: i.title, time: i.at === null ? null : hhmm(i.at) })),
        itemsCount: d.items.length,
      })),
    };
  }

  const timer = timerOut(day.timer, tz);
  if (view === 'timer') {
    const candidates = [nextMidnight(opts.nowMs, tz)];
    if (day.timer.endsAt !== null && day.timer.endsAt > opts.nowMs) candidates.push(day.timer.endsAt);
    return { ...head(Math.min(...candidates)), view: 'timer', date, timer };
  }

  const tomorrowYmd = addDays(ymd, 1);
  return {
    ...head(day.nextChangeAt),
    view: 'today',
    date,
    plans: cap(day.plans.open).map(planOut),
    plansCount: day.plans.open.length,
    plansDone: cap(day.plans.done).map((p) => ({ id: p.id, text: p.text })),
    plansDoneCount: day.plans.done.length,
    agenda: cap(day.agenda).map((a) => agendaOut(a, ymd, tz)),
    agendaCount: day.agenda.length,
    tomorrow: cap(day.agendaTomorrow).map((a) => agendaOut(a, tomorrowYmd, tz)),
    tomorrowCount: day.agendaTomorrow.length,
    timer,
    habits: cap(day.habits).map(habitOut),
    habitsCount: day.habits.length,
    totals: { ...day.stats, focusMin: Math.round(day.stats.focusMin) },
  };
}
