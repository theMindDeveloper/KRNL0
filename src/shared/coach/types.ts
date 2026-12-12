// Study coach (Decision 75, docs/06-requirements/study-coach.md). Types the
// engine reads and gives back. Pure: no fs, no Electron, no React.

/** Research catalogue ids (docs/research/study-coach-science.md §4). */
export const COACH_KINDS = ['SC-03', 'SC-12', 'SC-14', 'SC-50', 'SC-41', 'SC-40', 'SC-23', 'SC-20', 'SC-21', 'SC-10', 'SC-02'] as const;
export type CoachKind = (typeof COACH_KINDS)[number];
export const isCoachKind = (s: string): s is CoachKind => (COACH_KINDS as readonly string[]).includes(s);

export type Confidence = 'low' | 'medium' | 'high';

/**
 * The shared suggestion slot of the analytics CLI standard (analytics-cli.md §2.8,
 * branch analytics-cli-standard). `krnl analytics brief` and `krnl health brief`
 * carry `data.suggestions: Suggestion[]`. Mirrored here until `src/shared/insight/`
 * lands; then this re-exports from there.
 */
export interface Suggestion {
  id: string;
  source: 'coach';
  kind: string;
  text: string;
  why: string;
  evidence: Array<{ metric: string; value: number | string; unit: string; n: number; range: { from: string; to: string }; command: string }>;
  confidence: Confidence;
  usesHealth: boolean;
  createdAt: string;
  status?: 'new' | 'accepted' | 'dismissed' | 'expired';
  actions?: Array<{ label: string; command: string }>;
}

export type CoachMoment = 'open' | 'block-end' | 'idle' | 'in-block' | 'task-length';
export type CheckDesign = 'abab' | 'random-days' | 'held-back' | 'before-after';

export interface CoachSuggestion extends Suggestion {
  kind: CoachKind;
  /** "A break after a long stretch". */
  name: string;
  /** The offer in a few words: "Try 35-minute blocks for four weeks". */
  headline: string;
  /** What it is about (a habit id, a tag, a direction); cooldowns are kept per kind and subject. */
  subject: string;
  grades: { science: 'A' | 'B' | 'C'; signal: 'direct' | 'proxy' };
  moment: CoachMoment;
  check: { design: CheckDesign; outcome: string; threshold: number; unit: string };
  /** Every input of the decision (NF7). */
  details: Record<string, unknown>;
  expiresAt: string;
  revertsAt?: string;
  offeredBack?: boolean;
}

export type SilentReason =
  | 'off' | 'learning' | 'history' | 'threshold' | 'cooldown' | 'muted' | 'quiet-hours' | 'budget' | 'stale'
  | 'day-off' | 'crunch' | 'experiment' | 'retired' | 'moment' | 'held-back' | 'confidence' | 'not-applicable';

export interface CoachCheckView {
  id: string;
  kind: CoachKind;
  design: CheckDesign;
  arms: { a: string; b: string };
  today: 'a' | 'b' | null;
  progress: { have: number; need: number; unit: 'days' | 'tasks' | 'moments' };
  adherence: number | null;
  status: 'running' | 'done' | 'stopped';
  verdict?: CoachVerdict;
  /** ABAB: each week, its length and the focus in finished blocks a working day (null = not yet). */
  weeks?: Array<{ arm: 'a' | 'b'; value: number; focusPerDay: number | null; state: 'done' | 'now' | 'next' }>;
  /** Before / after and lots: each arm's mean so far, in the check's unit. */
  means?: { a: number | null; b: number | null; unit: string };
  /** Plain name: "Block length: 35 against 25 minutes". */
  title: string;
}

export interface CoachVerdict {
  result: 'helped' | 'unclear' | 'worse';
  words: string;
  effect: number;
  interval: [number, number];
  unit: string;
  n: { a: number; b: number };
}

export interface CoachBaseline {
  id: string;
  label: string;
  value: number | string;
  unit: string;
  n: number;
  window: string;
  usesHealth: boolean;
}

/** Something the coach service should do or write (the engine stays pure). */
export type CoachDue =
  | { type: 'log'; event: CoachLogPayload }
  /** A `krnl` command to run; `onDone` is logged only when it succeeded (a failure is tried again next time). */
  | { type: 'run'; command: string; reason: string; onDone?: CoachLogPayload };

/** Something the coach has learned about you (the Coach view's Learned list). */
export interface CoachRule {
  id: string;
  icon: 'sun' | 'coffee' | 'target' | 'moon' | 'drop';
  text: string;
  basedOn: string;
  sure: 'sure' | 'fairly' | 'checking';
  /** Two bars: the comparison it rests on (share 0-1 of the longer bar's scale). */
  bars: [{ label: string; share: number; text: string }, { label: string; share: number; text: string }];
  usesHealth: boolean;
}

/** One idea it offered and what came of it (the Coach view's History). */
export interface CoachHistoryItem {
  suggestionId: string;
  kind: CoachKind;
  day: string;
  text: string;
  did: 'tried' | 'notNow' | 'off' | null;
  outcome: 'helped' | 'unclear' | 'worse' | 'checking' | null;
  usesHealth: boolean;
}

export interface CoachOutput {
  v: 1;
  generatedAt: string;
  status: 'learning' | 'ready' | 'off';
  tier: 'timer' | 'watch';
  demo: boolean;
  withheld: Array<'health'>;
  learning: { days: number; needDays: number; nights: number | null; needNights: number } | null;
  /** The day's one, plus the break nudge or the inline planning offer when they apply. */
  suggestions: CoachSuggestion[];
  /** Medium confidence: Patterns may show these as "something to watch", with no offer. */
  watch: CoachSuggestion[];
  silent?: Array<{ kind: CoachKind; reason: SilentReason; detail: string }>;
  checks: CoachCheckView[];
  baselines: CoachBaseline[];
  muted: CoachKind[];
  learned: CoachRule[];
  history: CoachHistoryItem[];
  summary: { learned: number; trying: number; helped: number; checked: number; nextResultDays: number | null };
  /** A block that just ended and is not rated yet (the one-tap rating), or null. */
  rateBlock: { end: string; minutes: number } | null;
  /** For the coach service (main process): events and commands that are due now. */
  due: CoachDue[];
}

// ── Input ────────────────────────────────────────────────────────────────────

export interface CoachSpan {
  id: string;
  kind: 'work' | 'break';
  /** ms epoch */
  start: number;
  end: number;
  tag: string | null;
  taskId: string | null;
  label: string;
  manual: boolean;
  /** The timer's length when the span ran (O7), when known. */
  targetMin?: number;
  /** The Pomo history record reached its threshold. */
  completed?: boolean;
}

export interface CoachTaskDone {
  taskId: string;
  tag: string | null;
  plannedMin: number;
  /** Minutes of work recorded on the task. */
  actualMin: number;
  completedAt: number;
}

export interface CoachOpenTask {
  /** The Todo item id (`krnl todo …`). */
  id: string;
  /** Its task card id (`krnl task …`), when it has one. */
  taskRef: string | null;
  text: string;
  tag: string | null;
  plannedMin: number;
  /** Local "YYYY-MM-DDTHH:MM" or null. */
  scheduledFor: string | null;
  dueOn: string | null;
}

/** A plan that was made for a day, and whether the task was done that day (SC-14's outcome). */
export interface CoachPlanDay {
  taskId: string;
  day: string;
  doneSameDay: boolean;
}

export interface CoachHabit {
  id: string;
  name: string;
  createdAt: string;
  /** Local days it was done. */
  log: string[];
  /** Local days it was scheduled over the last 42 days, rest days left out. */
  scheduled: string[];
  hasTime: boolean;
  perWeek: number | null;
  archived: boolean;
  /** `krnl habit schedule` flags that keep its days (e.g. "--daily"). */
  daysArg: string;
}

export interface CoachEvent { start: number; end: number; title: string }

export interface CoachNight {
  /** The local day the night ends on. */
  date: string;
  start: number;
  end: number;
  minutesAsleep: number;
  minutesInBed: number;
}

export interface CoachEffort { start: number; end: number; tag: string | null; load: number }

export interface CoachTimer {
  mode: 'pomodoro' | 'observe';
  sessionMin: number;
  shortBreakMin: number;
}

export interface CoachInput {
  now: number;
  spans: readonly CoachSpan[];
  tasksDone: readonly CoachTaskDone[];
  openTasks: readonly CoachOpenTask[];
  planDays: readonly CoachPlanDay[];
  habits: readonly CoachHabit[];
  events: readonly CoachEvent[];
  /** Null = no watch. */
  nights: readonly CoachNight[] | null;
  effort: readonly CoachEffort[] | null;
  liveEffort: { load: number; ageMin: number } | null;
  /** When the newest watch data arrived (ms), for staleness. */
  watchDataAt: number | null;
  timer: CoachTimer;
  running: { start: number; label: string; tag: string | null } | null;
  log: readonly CoachLogEvent[];
  /** user = the user runs it; allowed / withheld = an assistant runs it; absent = no health data. */
  health: 'user' | 'allowed' | 'withheld' | 'absent';
  demo: boolean;
  moment: CoachMoment;
  /** For the inline planning offer (SC-12). */
  taskLength?: { taskRef: string | null; tag: string | null; plannedMin: number };
  /** `coach list --all`: also say why every kind is silent. */
  all?: boolean;
}

// ── The coach's memory (F28) ─────────────────────────────────────────────────

export type CoachLogPayload =
  | { type: 'shown'; suggestionId: string; kind: CoachKind; subject: string; usesHealth: boolean; text?: string; proactive: boolean }
  | { type: 'heldBack'; suggestionId: string; kind: CoachKind; subject: string; usesHealth: boolean }
  | { type: 'acted'; suggestionId: string; kind: CoachKind; subject: string; action: 'tried' | 'notNow' | 'dontSuggest'; usesHealth: boolean }
  | { type: 'unmuted'; kind: CoachKind }
  | { type: 'experiment.started'; experimentId: string; kind: CoachKind; a: number; b: number; startDay: string; order: Array<'a' | 'b'>; weekDays: number }
  | { type: 'experiment.switch'; experimentId: string; arm: 'a' | 'b'; value: number }
  | { type: 'experiment.stopped'; experimentId: string }
  | { type: 'verdict'; checkId: string; kind: CoachKind; subject: string; result: 'helped' | 'unclear' | 'worse'; words: string; effect: number; interval: [number, number]; unit: string; usesHealth: boolean }
  | { type: 'config.seen'; sessionMin: number; shortBreakMin: number; mode: 'pomodoro' | 'observe' }
  /** `set`: the block length the coach set (the revert runs only while the timer still has it). */
  | { type: 'revertDue'; suggestionId: string; on: string; command: string; set?: number }
  | { type: 'reverted'; suggestionId: string }
  | { type: 'dayOff'; day: string }
  | { type: 'crunch'; until: string | null }
  | { type: 'nudges'; on: boolean }
  | { type: 'coach'; on: boolean }
  | { type: 'healthForgotten' }
  | { type: 'rated'; rating: 'hard' | 'ok' | 'good'; blockEnd: string }
  | { type: 'reset' };

export type CoachLogEvent = CoachLogPayload & { v: 1; id: string; at: string };
