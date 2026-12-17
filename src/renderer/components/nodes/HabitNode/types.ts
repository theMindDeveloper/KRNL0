// Decision #11 + Decision #14 — HabitNode state contract (v2).
// Persistence rule: store a sparse log of YYYY-MM-DD strings (local time).
// Week grid, month grid, year grid, and streak are always derived at render
// time — never stored. View selection lives in config.view; per-habit color
// lives on each Habit. Past-day backfill is bounded by [habit.createdAt,
// today]; future dates remain non-interactive.

export type HabitColor =
  | 'acid' | 'rust' | 'cyan' | 'plum' | 'spine' | 'ink'
  | 'amber' | 'rose' | 'teal' | 'lilac' | 'sand' | 'moss';

export const HABIT_COLORS: readonly HabitColor[] = [
  'acid',
  'rust',
  'cyan',
  'plum',
  'spine',
  'ink',
  'amber',
  'rose',
  'teal',
  'lilac',
  'sand',
  'moss',
] as const;

export function isHabitColor(value: unknown): value is HabitColor {
  return typeof value === 'string' && (HABIT_COLORS as readonly string[]).includes(value);
}

export type HabitView = 'week' | 'month' | 'year';

export const HABIT_VIEWS: readonly HabitView[] = ['week', 'month', 'year'] as const;

export function isHabitView(value: unknown): value is HabitView {
  return typeof value === 'string' && (HABIT_VIEWS as readonly string[]).includes(value);
}

// ADR 0002 — HabitSchedule discriminated union.
// ISO day-of-week, 1 = Monday … 7 = Sunday. Matches ISO-8601.
export type IsoDow = 1 | 2 | 3 | 4 | 5 | 6 | 7;

// Decision 39 — `timeOfDay` is optional for a habit ("Any time"); a routine
// always has one (enforced by the editor, the commands and the CLI).
export type HabitSchedule =
  | { kind: 'daily'; timeOfDay?: string; durationMin?: number }
  | { kind: 'weekly'; timeOfDay?: string; days: IsoDow[]; durationMin?: number }
  | { kind: 'weekdays'; timeOfDay?: string; durationMin?: number };

export const TIME_OF_DAY_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeOfDay(t: string): boolean {
  return TIME_OF_DAY_RE.test(t);
}

// ISO day-of-week (1=Mon..7=Sun) for a YYYY-MM-DD local-date string.
export function isoDowOf(dateStr: string): IsoDow {
  const d = new Date(dateStr + 'T00:00:00');
  const js = d.getDay(); // 0=Sun..6=Sat
  return (js === 0 ? 7 : js) as IsoDow;
}

// Whether a given local date is a scheduled occurrence under `schedule`.
// Absent schedule → every day is scheduled (legacy / unscheduled habits).
export function isDayScheduled(
  schedule: HabitSchedule | undefined,
  dateStr: string,
): boolean {
  if (!schedule) return true;
  if (schedule.kind === 'daily') return true;
  const dow = isoDowOf(dateStr);
  if (schedule.kind === 'weekdays') return dow >= 1 && dow <= 5;
  // weekly
  return schedule.days.includes(dow);
}

export interface Habit {
  id: string;           // crypto.randomUUID()
  name: string;
  createdAt: string;    // ISO 8601
  log: string[];        // ['2026-05-10', ...] — sorted desc, unique, local YYYY-MM-DD
  archived: boolean;    // default false; archived habits hidden from grid
  color: HabitColor;    // v2 — default 'acid'
  icon?: string;        // v2.1 — optional glyph/emoji; falls back to round-robin glyph
  schedule?: HabitSchedule; // ADR 0002 — absence = unscheduled
  note?: string;        // free-form text shown under the habit row
  /** Decision 39 — 'routine': repeats at a time and just happens; never
   *  ticked, counted or flagged. Absent = a habit. */
  kind?: 'routine';
  /** Routine only: last day it happens (YYYY-MM-DD). Absent = no end. */
  endsOn?: string;
  /** Routine only (Decision 62): first day it happens (YYYY-MM-DD). With
   *  `endsOn` on the same day it is a one-time event: it happens once. */
  startsOn?: string;
  /** Routine only (Decision 64, F5): the UID of the .ics event it was
   *  imported from, so importing the same file again adds nothing. */
  icsUid?: string;
  /** Routine only (Decision 64): where it happens, as a calendar's LOCATION.
   *  '' = no place on purpose (the note's first line is not used as one).
   *  Absent = the old rule: from the name or the note's first line. */
  place?: string;
  /** Routine only: stretches it was ended and later restarted (inclusive
   *  YYYY-MM-DD). Nothing happened then, so nothing is drawn there. */
  pauses?: Array<{ from: string; to: string }>;
  /** Routine only: one occurrence skipped or moved to another time. */
  exceptions?: RoutineException[];
  /** Habit only: a weekly target ("3 times a week, any days"), 1–6. Ticked
   *  any day; its streak counts weeks that reach the target, so a rest day
   *  never breaks it. Absent = every scheduled day counts. */
  perWeek?: number;
  /** Rest days (YYYY-MM-DD): sick, travelling, a planned break. A rest day
   *  never breaks a streak and never asks "did it yesterday?". */
  rest?: string[];
  /** Routine only: remind this many minutes before each time it happens
   *  (0 = at the start). Absent = no reminder. */
  remindMin?: number;
  /** Habit only (review 3.2): "8 glasses a day". A day is done (in `log`)
   *  once its count reaches the target. Absent = a plain yes/no tick. */
  amount?: { target: number; unit: string };
  /** Per-day counts toward `amount` (YYYY-MM-DD → count). */
  counts?: Record<string, number>;
}

/** Today's count toward the amount (a ticked day without a count counts as full). */
export function countOn(h: Pick<Habit, 'amount' | 'counts' | 'log'>, date: string): number {
  if (!h.amount) return h.log.includes(date) ? 1 : 0;
  const c = h.counts?.[date];
  if (typeof c === 'number') return c;
  return h.log.includes(date) ? h.amount.target : 0;
}

/** The habit's weekly target, or null (routines never have one). */
export function weeklyTarget(h: Pick<Habit, 'perWeek' | 'kind'>): number | null {
  if (h.kind === 'routine') return null;
  const n = h.perWeek;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 6 ? n : null;
}

export interface RoutineException {
  date: string;   // YYYY-MM-DD of the occurrence
  skip?: true;
  at?: string;    // HH:MM — this date only
}

/** Decision 39 — the one guard every tick / count / flag consumer checks. */
export function isRoutine(h: { kind?: string } | null | undefined): boolean {
  return h?.kind === 'routine';
}

/**
 * Decision 87 — an event without a clock time: a holiday, an exam period, the
 * end of lectures. It has a first and a last day (the same one for a single
 * day) and no schedule, so nothing that counts hours ever sees it.
 */
export function isAllDayEvent(h: { kind?: string; startsOn?: string; endsOn?: string; schedule?: HabitSchedule } | null | undefined): h is { kind: 'routine'; startsOn: string; endsOn: string } {
  return !!h && h.kind === 'routine' && !!h.startsOn && !!h.endsOn && !h.schedule?.timeOfDay;
}

/** Is an all-day event on this day? */
export function allDayEventOn(h: Habit, date: string): boolean {
  return isAllDayEvent(h) && !h.archived && h.startsOn <= date && date <= h.endsOn;
}

/** "Wed 23 Dec", or "Wed 23 Dec to Sat 2 Jan". */
export function dayRangeWords(from: string, to: string): string {
  const w = (d: string): string => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  return from === to ? w(from) : `${w(from)} to ${w(to)}`;
}

/** Decision 62 — an event that happens once: on one day, or all day over some days. */
export function isOneTimeEvent(h: { kind?: string; startsOn?: string; endsOn?: string; schedule?: HabitSchedule } | null | undefined): boolean {
  return !!h && h.kind === 'routine' && !!h.startsOn && (h.startsOn === h.endsOn || isAllDayEvent(h));
}

/**
 * The next day an event happens, from `today` on (skipped ones too when asked),
 * or null when it is over. A far one-time event is found at its own date: cards
 * that only looked eight weeks ahead said "Ended" about an event in February.
 */
export function nextEventDay(h: Habit, today: string, skipped = false): string | null {
  if (isAllDayEvent(h)) return h.archived || h.endsOn < today ? null : h.startsOn > today ? h.startsOn : today;
  const d = new Date(`${h.startsOn && h.startsOn > today ? h.startsOn : today}T00:00:00`);
  for (let i = 0; i < 370; i++) {
    const ymd = toYMD(d);
    if (h.endsOn && ymd > h.endsOn) return null;
    const occ = routineOccurrence(h, ymd);
    if (occ && (skipped || !occ.skipped)) return ymd;
    d.setDate(d.getDate() + 1);
  }
  return null;
}

/** A habit (or routine) that repeats at a set time of day. */
export function hasTimeOfDay(h: { schedule?: HabitSchedule }): h is { schedule: HabitSchedule & { timeOfDay: string } } {
  return typeof h.schedule?.timeOfDay === 'string' && isValidTimeOfDay(h.schedule.timeOfDay);
}

export interface RoutineOccurrence {
  date: string;        // YYYY-MM-DD
  startMin: number;    // minutes from midnight (after a move)
  endMin: number;
  skipped: boolean;
  moved: boolean;
}

/** What a routine draws on one day: its own time, and the part of last
 *  night's that runs past midnight (a 22:00–06:00 shift). `date` is always the
 *  day the occurrence started, so skip / move / end act on the right one. */
export interface RoutineSpan extends RoutineOccurrence {
  /** True for the after-midnight part of the previous day's occurrence. */
  spill: boolean;
  /** The whole occurrence, in minutes from its own day's midnight (end may pass 1440). */
  fullStart: number;
  fullEnd: number;
}

export function routineSpansOn(h: Habit, date: string): RoutineSpan[] {
  const out: RoutineSpan[] = [];
  // Its full length (the occurrence's end is cut at midnight): 60 min when unset.
  const len = (_o: RoutineOccurrence) => Math.max(5, h.schedule?.durationMin ?? 60);
  const own = routineOccurrence(h, date);
  if (own) out.push({ ...own, spill: false, fullStart: own.startMin, fullEnd: own.startMin + len(own) });
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() - 1);
  const prev = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const p = routineOccurrence(h, prev);
  if (p) {
    const over = p.startMin + len(p) - 24 * 60;
    if (over > 0) out.push({ ...p, startMin: 0, endMin: Math.min(24 * 60, over), spill: true, fullStart: p.startMin, fullEnd: p.startMin + len(p) });
  }
  return out;
}

/**
 * Where a routine happens on `date`, or null when it does not (not one of its
 * days, before it was created, after it ended, or it has no time).
 */
export function routineOccurrence(h: Habit, date: string): RoutineOccurrence | null {
  if (!isRoutine(h) || h.archived || !hasTimeOfDay(h)) return null;
  if (!isDayScheduled(h.schedule, date)) return null;
  // From its first day (Decision 62), else from the start of the week it was
  // added: a routine added on a Sunday still shows across that week.
  if (h.startsOn) { if (date < h.startsOn) return null; }
  else if (date < toYMD(getMondayOf(new Date(h.createdAt)))) return null;
  if (h.endsOn && date > h.endsOn) return null;
  if (h.pauses?.some((p) => date >= p.from && date <= p.to)) return null;
  const ex = h.exceptions?.find((e) => e.date === date);
  const at = ex?.at && isValidTimeOfDay(ex.at) ? ex.at : h.schedule.timeOfDay;
  const [hh, mm] = at.split(':').map(Number) as [number, number];
  const startMin = hh * 60 + mm;
  const len = Math.max(5, h.schedule.durationMin ?? 60);
  return { date, startMin, endMin: Math.min(24 * 60, startMin + len), skipped: ex?.skip === true, moved: !!ex?.at };
}

/**
 * The last date a routine happened on or before `day` (not skipped), or null
 * (looks back a year). An event that has ended is shown there: its card's
 * page and its "Show" (owner, 2026-11-22: Show on an ended event lit up today).
 */
export function lastRoutineDate(h: Habit, day: string): string | null {
  if (isAllDayEvent(h)) return h.startsOn > day ? null : h.endsOn < day ? h.endsOn : day;
  let d = h.endsOn && h.endsOn < day ? h.endsOn : day;
  for (let i = 0; i < 400; i++) {
    const occ = routineOccurrence(h, d);
    if (occ && !occ.skipped) return d;
    if (h.startsOn && d <= h.startsOn) return null;
    const x = new Date(`${d}T00:00:00`);
    x.setDate(x.getDate() - 1);
    d = toYMD(x);
  }
  return null;
}

export interface HabitState {
  habits: Habit[];
}

export interface HabitConfig {
  weekStartsOn: 'monday';   // locked for v1
  view: HabitView;          // v2 — default 'week'
  maxHabits?: number;       // tolerated legacy seed field; no enforcement
}

export const defaultHabitState = (): HabitState => ({ habits: [] });

export const defaultHabitConfig = (): HabitConfig => ({
  weekStartsOn: 'monday',
  view: 'week',
});

// Returns YYYY-MM-DD in local time for the given Date.
export function toYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Returns today's date as YYYY-MM-DD in local time.
export function todayLocal(): string {
  return toYMD(new Date());
}

// Returns a new Date set to the Monday of the week containing `date` (local time).
export function getMondayOf(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

// Returns YYYY-MM-DD for each of Mon–Sun of the week that contains `date`.
export function getWeekDays(date: Date): string[] {
  const monday = getMondayOf(date);
  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    days.push(toYMD(d));
  }
  return days;
}

// Returns the YYYY-MM-DD for the day before `dateStr`.
export function prevDay(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() - 1);
  return toYMD(d);
}

// Returns the YMD anchor of an ISO timestamp interpreted in local time.
// Used to derive a habit's "earliest interactive day" from createdAt.
export function isoToLocalYMD(iso: string): string {
  return toYMD(new Date(iso));
}

// Returns the YYYY-MM-DD list of every day in the calendar month containing
// `date`, from day 1 to last day, in ascending order.
export function getMonthDays(date: Date): string[] {
  const year = date.getFullYear();
  const month = date.getMonth();
  const last = new Date(year, month + 1, 0).getDate();
  const out: string[] = [];
  for (let day = 1; day <= last; day++) {
    out.push(toYMD(new Date(year, month, day)));
  }
  return out;
}

// Builds a 53-column × 7-row grid (GitHub contribution style) of YMDs anchored
// so that `today` lands on the last column's row matching today's weekday
// (Mon=0..Sun=6). Cells before the rolling 1-year window are returned as null.
// Result layout: 7 rows × 53 cols => cells[row][col].
export function getYearGridCells(today: Date): (string | null)[][] {
  const grid: (string | null)[][] = [];
  for (let r = 0; r < 7; r++) grid.push(new Array(53).fill(null));

  // Today's column = 52 (rightmost). Today's row = weekday with Mon=0.
  const todayDow = (today.getDay() + 6) % 7; // shift Sun=0 to Sun=6
  const startDate = new Date(today);
  startDate.setHours(0, 0, 0, 0);
  startDate.setDate(startDate.getDate() - (52 * 7 + todayDow));

  for (let col = 0; col < 53; col++) {
    for (let row = 0; row < 7; row++) {
      const dayOffset = col * 7 + row;
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + dayOffset);
      // Stop after today's cell — anything past is null (future suppressed).
      if (d > today) {
        grid[row]![col] = null;
      } else {
        grid[row]![col] = toYMD(d);
      }
    }
  }
  return grid;
}
