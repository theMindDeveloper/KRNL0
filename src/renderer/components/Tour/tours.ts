// Guided tours (#207 follow-up) — short tutorials, one per part of the app.
// Each step says one thing, rings where it is (`target`, a CSS selector;
// falls back to the step's window), brings the window into view (`node`),
// labels the ring (`badge`), and waits for the user: Next, or the real
// action (`waitFor`). Steps that only exist in one mode (`onlyIn`) are
// skipped in the other, so a tour never points at something that isn't there.
// `**word**` in a step's text is shown highlighted (what to look at / press);
// `{mode}` becomes the user's own mode; `{pomo}` the timer's name ("Timer" in every mode).
//
// Started from the Orb ("Tutorials") or `krnl tour start <id>`.

import type { Board } from '../../../shared/types';
import { IS_WEB } from '../../platform';

/** Examples a tour can add to an empty board (store/tourExamples.ts). */
export type ExampleKind = 'plan' | 'recorded' | 'habit' | 'event' | 'missed';

export type TourWait =
  | { click: string }
  | { board: (now: Board, atStart: Board) => boolean };

export interface TourStep {
  /** What the guide says (plain words, one idea). */
  text: string;
  /** The recorded voice's script (tourVoice.ts): the same idea written to be
   *  heard, in plain words — button names as words ("Escape", not "Esc"). No
   *  mood tags, no "[Brief pause]", no trailing "...": they make the voice
   *  drop at the end of a line (owner, 2026-11-09). Absent = the text, cleaned up. */
  say?: string;
  /** Spotlight this element (CSS selector). */
  target?: string;
  /** Bring this mother window into view first (canvas: move the camera; Station: show its panel). */
  node?: string;
  /** Of the elements matching `target`, the one whose text contains this
   *  (e.g. the task the step names). Rule: when the words name an item, the
   *  spotlight is on that item. */
  targetText?: string;
  /** Other windows the step needs on screen, e.g. the Calendar when the step
   *  says to drag a Todo row onto it. They are un-hidden too. */
  also?: string[];
  /** Wait for the user to do it (else a Next button). */
  waitFor?: TourWait;
  /** Shown under the text while waiting. */
  hint?: string;
  /** Show the app in this mode for the step (live demo; the tour puts the
   *  user's own mode back when it ends, unless they pick one in `choices`). */
  mode?: 'easy' | 'advanced';
  /** Only shown when the user is in this mode (the thing exists only there). */
  onlyIn?: 'easy' | 'advanced';
  /** Only shown when the timer works this way: the stopwatch (Easy's Record,
   *  Advanced's OBSERVE) or Pomodoro sessions (Advanced's POMO) — their
   *  buttons differ (Back to work vs End break). */
  timer?: 'stopwatch' | 'pomo';
  /** Only shown when the Calendar's days lie this way: side by side, or under
   *  each other (calendar-clock-visuals F95): its edges and strips are elsewhere.
   *  The lines for rows have no recording yet: shown, not spoken. */
  days?: 'columns' | 'rows';
  /** A short tag on the spotlight ring, e.g. "PRESS" or "NEW IN ADVANCED". */
  badge?: string;
  /** The guide presses this for the user on entering the step (e.g. opens
   *  Settings to show where something lives); closed again on the next step. */
  press?: string;
  /** A window event fired on entering the step (e.g. `krnl:recap-show`). */
  event?: string;
  /** Buttons that end the tour by choosing a mode (replace Next). */
  choices?: ReadonlyArray<{ label: string; mode: 'easy' | 'advanced' }>;
  /** A second ring, e.g. where to drag FROM when `target` is where to drop. */
  from?: string;
  /** The second ring's tag ("FROM HERE"). */
  fromBadge?: string;
  /** Open the Calendar on today and scroll it to now (a drag step that must land today). */
  today?: boolean;
  /** Said under the text when the user did it, but not the way the step needs
   *  (dropped on another day). Null = nothing to say. */
  nudge?: (now: Board, atStart: Board) => string | null;
  /** A second button that ends this tour and starts another ("Show me Advanced"). */
  then?: { label: string; tour: string };
  /** Show the app in this layout for the step (My layout is 'station'); the
   *  tour's `restoreLayout` puts the user's own layout back at the end. */
  layout?: 'station' | 'canvas';
}

export interface Tour {
  id: string;
  title: string;
  summary: string;
  /** Easy's line, when the summary names things Easy hides (reminders, deadlines, pages). */
  summaryEasy?: string;
  steps: TourStep[];
  /** A tour about something only one mode has (the Terminal: Advanced). */
  onlyIn?: 'easy' | 'advanced';
  /** About the desktop app only (the Terminal, the AI orb): not listed on the web (Decision 51). */
  desktopOnly?: boolean;
  /** Puts back the layout the user started in when the tour ends (the layout tour). */
  restoreLayout?: boolean;
  /** What it shows that a new board doesn't have yet: added as examples
   *  when missing, removed when the tour ends (tourExamples.ts). */
  examples?: ExampleKind[];
  /** Its lines wait for the owner's check before the voice is recorded: the
   *  tour runs with text only until then (no clip plays). Remove the flag
   *  when the clips are in voice/. */
  voicePending?: true;
}

/** The tours listed in a mode (menus); `krnl tour start` can still run any. */
export function toursIn(mode: 'easy' | 'advanced'): Tour[] {
  return TOURS.filter((t) => (!t.onlyIn || t.onlyIn === mode) && !(IS_WEB && t.desktopOnly))
    .map((t) => (mode === 'easy' && t.summaryEasy ? { ...t, summary: t.summaryEasy } : t));
}

/** The steps a user in `mode` sees (drops steps for the other mode, and for
 *  the other way the timer works and the Calendar's days lie). */
export function stepsFor(tour: Tour, mode: 'easy' | 'advanced', timer: 'stopwatch' | 'pomo' = 'stopwatch', days: 'columns' | 'rows' = 'columns'): TourStep[] {
  return tour.steps.filter((s) => (!s.onlyIn || s.onlyIn === mode) && (!s.timer || s.timer === timer) && (!s.days || s.days === days) && !(IS_WEB && needsDesktop(s)));
}

// ── board predicates ───────────────────────────────────────────────────────
type Item = { done?: boolean };
type HabitLite = { log?: string[]; kind?: string; exceptions?: unknown[]; endsOn?: string; perWeek?: number; rest?: string[]; amount?: { target: number } };
const tasks = (b: Board) => b.nodes.filter((n) => n.kind === 'todo.task');
const pomoState = (b: Board) => b.nodes.find((n) => n.kind === 'pomo')?.state as { status?: string; history?: unknown[] } | undefined;
const habits = (b: Board) => ((b.nodes.find((n) => n.kind === 'habit' && n.isMother)?.state as { habits?: HabitLite[] } | undefined)?.habits ?? []);
const doneCount = (b: Board) => ((b.nodes.find((n) => n.kind === 'todo' && n.isMother)?.state as { items?: Item[] } | undefined)?.items ?? []).filter((i) => i.done).length;
const ticks = (b: Board) => habits(b).reduce((n, h) => n + (h.log?.length ?? 0), 0);
const scheduledCount = (b: Board) => tasks(b).filter((n) => !!(n.state as { scheduledFor?: string }).scheduledFor).length;
const newTask = (now: Board, start: Board) => tasks(now).length > tasks(start).length;
const pomoRunning = (now: Board) => pomoState(now)?.status === 'running';
const pomoOnBreak = (now: Board) => pomoState(now)?.status === 'break';
// Stopped = back to idle (a break is not a stop). Works in both Pomo modes.
const pomoStopped = (now: Board) => {
  const st = pomoState(now)?.status;
  return st === 'idle' || st === 'done';
};
const habitAdded = (now: Board, start: Board) => habits(now).length > habits(start).length;
const noteAdded = (now: Board, start: Board) => now.nodes.filter((n) => n.kind === 'text').length > start.nodes.filter((n) => n.kind === 'text').length;
const habitTicked = (now: Board, start: Board) => ticks(now) !== ticks(start);
// Decision 39 — routines tour.
const routineCount = (b: Board) => habits(b).filter((h) => h.kind === 'routine').length;
const exceptionCount = (b: Board) => habits(b).reduce((n, h) => n + (h.exceptions?.length ?? 0), 0);
const endedCount = (b: Board) => habits(b).filter((h) => h.kind === 'routine' && h.endsOn).length;
const routineAdded = (now: Board, start: Board) => routineCount(now) > routineCount(start);
const routineSkipped = (now: Board, start: Board) => exceptionCount(now) > exceptionCount(start);
const routineEnded = (now: Board, start: Board) => endedCount(now) > endedCount(start);
// Decision 62 — an event that happens once (its first and last day the same) or every week.
type HabitDates = HabitLite & { startsOn?: string };
const onceCount = (b: Board) => (habits(b) as HabitDates[]).filter((h) => h.kind === 'routine' && !!h.startsOn && h.startsOn === h.endsOn).length;
const oneTimeAdded = (now: Board, start: Board) => onceCount(now) > onceCount(start);
const repeatingAdded = (now: Board, start: Board) => routineCount(now) - onceCount(now) > routineCount(start) - onceCount(start);
// The layout tour: windows swapped (or resized) in My layout; the Free canvas picked.
const arrangementKey = (b: Board) => JSON.stringify([
  (b as { layoutGeometry?: { station?: unknown } }).layoutGeometry?.station ?? null,
  b.nodes.filter((n) => n.isMother).map((n) => [n.id, n.position?.x ?? 0, n.position?.y ?? 0, (n.config as { stationSlot?: unknown } | undefined)?.stationSlot ?? null]),
]);
const arrangementChanged = (now: Board, start: Board) => arrangementKey(now) !== arrangementKey(start);
const onFreeCanvas = (now: Board) => now.layoutMode === 'canvas';
const taskDone = (now: Board, start: Board) => doneCount(now) > doneCount(start);
// "When plans change" tour (task-node F21/F22): a missed plan is settled
// (Done on its day, or Won't do), a done card is archived.
const droppedCount = (b: Board) => ((b.nodes.find((n) => n.kind === 'todo' && n.isMother)?.state as { items?: Array<{ droppedAt?: string | null }> } | undefined)?.items ?? []).filter((i) => !!i.droppedAt).length;
const archivedCount = (b: Board) => tasks(b).filter((n) => typeof (n.state as { archivedAt?: unknown }).archivedAt === 'string').length;
const settled = (now: Board, start: Board) => taskDone(now, start) || droppedCount(now) > droppedCount(start);
const archived = (now: Board, start: Board) => archivedCount(now) > archivedCount(start);
// "Staying on track" tour: weekly targets, rest days, due dates, reminders.
const targetsKey = (b: Board) => habits(b).map((h) => h.perWeek ?? 0).join(',');
const restCount = (b: Board) => habits(b).reduce((n, h) => n + (h.rest?.length ?? 0), 0);
const todoItems = (b: Board) => ((b.nodes.find((n) => n.kind === 'todo' && n.isMother)?.state as { items?: Array<{ dueOn?: string }> } | undefined)?.items ?? []);
const dueKey = (b: Board) => todoItems(b).map((i) => i.dueOn ?? '').join(',');
const remindCount = (b: Board) => tasks(b).filter((n) => typeof (n.state as { remindMin?: unknown }).remindMin === 'number').length;
const targetSet = (now: Board, start: Board) => targetsKey(now) !== targetsKey(start) && habits(now).some((h) => !!h.perWeek);
const restAdded = (now: Board, start: Board) => restCount(now) > restCount(start);
const amountsKey = (b: Board) => habits(b).map((h) => h.amount?.target ?? 0).join(',');
const amountSet = (now: Board, start: Board) => amountsKey(now) !== amountsKey(start) && habits(now).some((h) => !!h.amount);
const dueSet = (now: Board, start: Board) => dueKey(now) !== dueKey(start) && todoItems(now).some((i) => !!i.dueOn);
const remindSet = (now: Board, start: Board) => remindCount(now) > remindCount(start);
const taskScheduled = (now: Board, start: Board) => scheduledCount(now) > scheduledCount(start);
// Quick add ("Gym 18:00 1h") can put the new task on the Calendar before the
// "plan it" step starts: then the newest task already being planned counts.
const newestScheduled = (now: Board) => {
  const newest = [...tasks(now)].sort((a, b) => String((b.state as { createdAt?: string }).createdAt ?? '').localeCompare(String((a.state as { createdAt?: string }).createdAt ?? '')))[0];
  return !!newest && !!(newest.state as { scheduledFor?: string }).scheduledFor;
};
const planned = (now: Board, start: Board) => taskScheduled(now, start) || newestScheduled(now);
// The first-day plan must land TODAY, so the Clock (today only) shows it next.
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sched = (n: { state: unknown }) => String((n.state as { scheduledFor?: string }).scheduledFor ?? '');
/** Tasks planned (or moved) since the step began. */
const replanned = (now: Board, start: Board) => {
  const was = new Map(tasks(start).map((n) => [n.id, sched(n)]));
  return tasks(now).filter((n) => sched(n) && was.get(n.id) !== sched(n));
};
const plannedToday = (now: Board, start: Board) => {
  const today = ymd(new Date());
  if (replanned(now, start).some((n) => sched(n).startsWith(today))) return true;
  // Quick add ("Essay 16:00") already put the newest one on today.
  const newest = [...tasks(now)].sort((a, b) => String((b.state as { createdAt?: string }).createdAt ?? '').localeCompare(String((a.state as { createdAt?: string }).createdAt ?? '')))[0];
  return !!newest && sched(newest).startsWith(today) && tasks(start).some((n) => n.id === newest.id);
};
const notToday = (now: Board, start: Board): string | null => {
  const today = ymd(new Date());
  const off = replanned(now, start).find((n) => !sched(n).startsWith(today));
  if (!off) return null;
  const d = new Date(sched(off));
  const day = Number.isNaN(d.getTime()) ? 'another day' : d.toLocaleDateString('en-GB', { weekday: 'long' });
  return `That landed on ${day}. The Clock only shows today, so drag it onto today (the highlighted column), later than now.`;
};

const POMO = '[data-tour="mother-pomo"]';
const TODO = '[data-tour="mother-todo"]';
const CAL = '[data-tour="mother-calendar"]';
const CLOCK = '[data-tour="mother-clock"]';
const HABIT = '[data-tour="mother-habit"]';
const ANALYTICS = '[data-tour="mother-analytics"]';
const TERM = '[data-tour="mother-term"]';
const HEALTH = '[data-tour="mother-health"]';
const ORB = '[aria-label^="AI assistant"]';
const GEAR = '[data-testid="topbar-settings"]';
const BOARDS = '[data-testid="topbar-canvas-switcher"]';
const CARD = '[data-testid="task-node-root"]';
// Decision 51 — the saved badge (it also tells how sync is doing) and its sheet.
const SAVED = '[data-testid="topbar-live-badge"]';
const SYNC_SHEET = '[data-testid="sync-status"]';
const SERVICES = '[data-testid="settings-tab-services"]';
const SERVICE_NEW = '[data-testid="services-new"]';
const BACKUPS = '[data-testid="settings-tab-backups"]';
const BACKUP_NOW = '[data-testid="backups-now"]';
// The names of the examples a tour adds (store/tourExamples.ts), so a step can ring that card.
const EXAMPLE_MISSED_TEXT = 'Example: Read chapter 2';
const EXAMPLE_PLAN_TEXT = 'Example: Read chapter 3';
const MODE = '[role="radiogroup"][aria-label="Easy or Advanced"]';
const LAYOUT_MENU = '[data-testid="layout-menu"]';
// The Calendar's field in its header (it searches and adds).
const EVENT_FIELD = '[data-testid="calendar-add-input"]';

export const TOURS: readonly Tour[] = [
  // engagement.md F12 — one story through the whole loop. The orb's first
  // click on a fresh board starts it; the menu lists it first ("Start here").
  {
    id: 'first-day',
    title: 'Your first day',
    summary: 'Plan one real thing and do it — about 4 minutes',
    steps: [
      { say: "Hi! Let's plan one real thing and actually do it, together. It takes about four minutes. Press Next or Enter to go on, and Escape whenever you want to stop.", text: "Let's plan **one real thing** and do it together. It takes about 4 minutes. **Next** (or Enter) goes on, **Esc** stops." },
      { say: "First, add something you'll do today. Click \"add a plan\" and type it. A small card shows its day, its time and how long it takes. Pick any of them if you like, then press Enter to add it.", node: 'mother-todo', target: '.todo-add', badge: 'TYPE', text: "Add something you'll do today: click **add a plan** and type it. A card shows its **day, time and length** — pick any if you like, then press **Enter** to add it.", waitFor: { board: newTask }, hint: 'Waiting for a new task…' },
      { onlyIn: 'advanced', say: "See the little calendar icon on the row? It opens the plan card, with the day, the time and how long it takes. Once it has a time, you can add a reminder too. You can also right-click the row and choose \"When\".", target: '[data-testid^="todo-plan-"]', node: 'mother-todo', badge: 'ITS CARD', text: 'The **calendar icon** on a row opens its **plan card**: a day (or any time), a time and how long. Once it has a time, you can add a **reminder**. Right-click → **When…** opens it too.' },
      { onlyIn: 'easy', say: "See the little calendar icon on the row? It opens the plan card, with the day, the time and how long it takes. You can also right-click the row and choose \"When\".", target: '[data-testid^="todo-plan-"]', node: 'mother-todo', badge: 'ITS CARD', text: 'The **calendar icon** on a row opens its **plan card**: a day (or any time), a time and how long. Right-click → **When…** opens it too.' },
      { say: "And that card on the board is the very same task! Tick it here or in the list, and they always stay in step.", target: '[data-testid="task-node-root"]', badge: 'SAME TASK', text: 'That card on the board is **the same task**. Tick it here or in the list — both stay in step.' },
      { say: "Now let's plan it! Drag the task from your To-do list onto today in the Calendar, at a time later than now. Or open its card and pick a time today.", node: 'mother-calendar', also: ['mother-todo'], today: true, target: '[data-testid="week-col-{today}"]', badge: 'TO TODAY', from: TODO, fromBadge: 'FROM HERE', text: 'Now **plan it**: drag the task from the **Todo** onto **today** in the Calendar, at a time later than now. Or open its card and pick a time today.', waitFor: { board: plannedToday }, nudge: notToday, hint: 'Waiting for the task to land on today…' },
      { say: "There it is, on the Clock too, around the edge. Every window shows the same day.", node: 'mother-clock', target: CLOCK, badge: 'CLOCK', text: 'Your plan is on the **Clock** too, around the edge. Every window shows the same day.' },
      { say: "When you start working, press \"Start\". The timer records what you really do.", node: 'mother-pomo', target: '[data-testid="pomo-primary"]', badge: 'PRESS', text: 'When you start working, press **Start**. The timer records what you really do.', waitFor: { board: (now) => pomoRunning(now) }, hint: 'Waiting for Start…' },
      { timer: 'stopwatch', say: "Need a pause? Press \"Break\". Your work so far is saved, and the break is timed on its own.", target: '[data-testid="pomo-break"]', badge: 'PRESS', text: 'Need a pause? **Break**. Your work so far is saved, and the break is timed on its own.', waitFor: { board: (now) => pomoOnBreak(now) }, hint: 'Waiting for Break…' },
      { timer: 'stopwatch', say: "Back already? Press \"Back to work\"!", target: '[data-testid="pomo-resume"]', node: 'mother-pomo', badge: 'PRESS', text: 'Back? **Back to work**.', waitFor: { board: (now) => !pomoOnBreak(now) }, hint: 'Waiting for Back to work…' },
      { timer: 'stopwatch', say: "Finished for now? Press \"Stop\". Break means you pause and come back. Stop means you're done for now, and it's saved.", target: '[data-testid="pomo-primary"]', badge: 'PRESS', text: 'Finished for now? **Stop**. Break = pause and come back; Stop = done for now, saved.', waitFor: { board: (now) => pomoStopped(now) }, hint: 'Waiting for Stop…' },
      { timer: 'pomo', say: "Need a pause? Press the break button, the cup next to Pause. Your work so far is saved, and the break is timed on its own.", target: '[data-testid="pomo-break"]', node: 'mother-pomo', badge: 'PRESS', text: 'Need a pause? Press the **break** button (the cup next to Pause). Your work so far is saved, and the break is timed on its own.', waitFor: { board: (now) => pomoOnBreak(now) }, hint: 'Waiting for the break…' },
      { timer: 'pomo', say: "Back already? Press \"End break\". The break is saved, and the timer waits for your next session.", target: '[data-testid="pomo-primary"]', node: 'mother-pomo', badge: 'PRESS', text: 'Back? **End break** saves the break; the timer waits for your next session. The **■** button stops a session any time.', waitFor: { board: (now) => !pomoOnBreak(now) }, hint: 'Waiting for End break…' },
      { days: 'columns', say: "Look at the Calendar. Your recorded time sits right next to the plan, in the thin strip at the left of today. That's how you see how the day really went.", node: 'mother-calendar', target: CAL, badge: 'PLAN VS REAL', text: "Your recorded time sits **next to the plan**, in the thin strip at the left of today. That's how you see how the day really went." },
      { days: 'rows', say: "Look at the Calendar. Your recorded time sits right next to the plan, in the thin strip along the top of today. That's how you see how the day really went.", node: 'mother-calendar', target: CAL, badge: 'PLAN VS REAL', text: "Your recorded time sits **next to the plan**, in the thin strip along the top of today. That's how you see how the day really went." },
      { say: "Done with it? Then tick it off, right there in the list!", node: 'mother-todo', target: `${TODO} .todo-check`, badge: 'TICK', text: 'Done with it? **Tick it.**', waitFor: { board: taskDone }, hint: 'Waiting for a tick…' },
      { say: "One last thing! Add a habit you want to keep, like reading or a walk. A card opens with every day, at any time. Press Enter to add it.", node: 'mother-habit', target: '[data-testid="habit-add-input"]', badge: 'TYPE', text: 'One last thing: add a **habit** you want to keep (reading, a walk…). A card opens with **every day, any time** — press **Enter** to add it.', waitFor: { board: habitAdded }, hint: 'Waiting for a new habit…' },
      { say: "Did it today? Then click today's square!", target: `${HABIT} .habit-cell--today`, node: 'mother-habit', badge: 'TICK TODAY', text: "Did it today? Click **today's square**.", waitFor: { board: habitTicked }, hint: "Waiting for today's square…" },
      { say: "Every evening ends like this: what you did today, in one card. Close it whenever you're ready.", event: 'krnl:recap-show', target: '[data-testid="day-recap"]', badge: 'YOUR DAY', text: "Every evening ends like this: **what you did today**, in one card. Close it when you're ready." },
      // Easy first; Advanced once Easy feels easy (easy-mode.md, first run).
      { event: 'krnl:day-moment-close', say: "You're in Easy mode: plan it, do it, see how it went. Give it a few days. When it feels easy, try Advanced! It adds tags and time by tag, focus sessions, naming what you recorded, planned versus spent, deadlines and reminders, weekly goals, and the terminal and AI. You can switch here any time: Settings, then Mode.", onlyIn: 'easy', press: GEAR, target: MODE, badge: 'LATER: ADVANCED', text: "You're in **Easy** mode: plan it, do it, see how it went. Give it a few days. When it feels easy, try **Advanced**: tags and time by tag, focus sessions, naming what you recorded, planned vs spent, deadlines and reminders, weekly goals, the terminal and AI. Switch here any time: **Settings → Mode**.", then: { label: 'See Advanced', tour: 'modes' } },
      { event: 'krnl:day-moment-close', say: "And that's the whole loop! Every window has its own short tour. You'll find them all in my menu.", target: ORB, badge: 'MORE', text: "That's the whole loop. Each window has a **short tour** in my menu." },
    ],
  },
  {
    id: 'welcome',
    examples: ['plan', 'recorded', 'habit'],
    title: 'Welcome tour',
    summary: 'What each window is for, in one minute',
    steps: [
      { say: "Hi, I'm your guide! This app is one board, with a window for each part of your day. Press Next or Enter to go on, and Escape to stop at any time.", text: "Hi — I'm your guide. KRNL0 is **one board** with a window for each part of your day. Press **Next** (or Enter) to go on, **Esc** to stop any time." },
      { say: "The timer records what you actually do. Start it when you begin, and stop it when you finish. Only recorded time counts as time spent.", node: 'mother-pomo', target: POMO, badge: '{pomo}', text: 'The **Timer** records what you actually do. Start it when you begin, stop it when you finish — **only recorded time counts** as time spent.' },
      { say: "To-do is your list of plans. Each one can have a when, a day and a time or just a day. It can have a deadline, and it shows the time you really spent on it.", onlyIn: 'advanced', node: 'mother-todo', target: TODO, badge: 'TODO · PLANS', text: '**Todo** is your list of plans. Each one can have a **when** (a day and a time, or just a day), a **deadline**, and shows the time you really spent on it.' },
      { say: "To-do is your list of plans. Each one can have a when: a day and a time, or just a day.", onlyIn: 'easy', node: 'mother-todo', target: TODO, badge: 'TODO · PLANS', text: '**Todo** is your list of plans. Each one can have a **when**: a day and a time, or just a day.' },
      { say: "The Calendar is your plan. Drag plans onto it, or double-click empty hours to add one. Classes and shifts live here as repeating events, and your recorded time sits right next to the plan.", node: 'mother-calendar', target: CAL, badge: 'CALENDAR · PLAN', text: '**Calendar** is your plan: **drag plans onto it**, or **double-click empty hours** to add one. Classes and shifts are **repeating events** here. Recorded time sits next to the plan.' },
      { say: "The Clock shows today on a dial: the plan around the edge, and what you did as coloured wedges.", node: 'mother-clock', target: CLOCK, badge: 'CLOCK · TODAY', text: '**Clock** shows today on a dial — the **plan around the edge**, what you did as **coloured wedges**.' },
      { say: "Habits are the things you want to do regularly. Tick them off each day!", node: 'mother-habit', target: HABIT, badge: 'HABITS', text: '**Habits** are the things you want to do regularly. **Tick them off** each day.' },
      { say: "Analytics answers one question: where did my time go? Per day, and per task.", onlyIn: 'advanced', node: 'mother-analytics', target: ANALYTICS, badge: 'ANALYTICS', text: '**Analytics** answers "where did my time go" — **per day** and **per task**.' },
      { say: "Analytics answers one question: where did my time go? Per day, and per hour.", onlyIn: 'easy', node: 'mother-analytics', target: ANALYTICS, badge: 'ANALYTICS', text: '**Analytics** answers "where did my time go" — **per day** and **per hour**.' },
      { say: "The Terminal runs a real shell. Every part of the app has a kernel command, and Claude Code can work on your board from here.", onlyIn: 'advanced', node: 'mother-term', target: TERM, badge: 'TERMINAL', text: 'The **Terminal** runs a real shell. Every part of KRNL0 has a **krnl** command, and **Claude Code** can work on your board from here.' },
      // Easy is retired (Decision 66): there is no Mode card to point at, so this step never shows.
      { onlyIn: 'easy', say: "You're in {mode} mode. You can switch here: Settings, then Mode. Advanced connects tasks, categories and focus, and the Easy and Advanced tour shows you the difference.", press: GEAR, target: MODE, badge: 'EASY / ADVANCED', text: "You're in **{mode}** mode. Switch here in **Settings → Mode** — Advanced connects tasks, categories and focus. The **Easy and Advanced** tour shows the difference." },
      { say: "And this is me! Ask me anything. I answer with Claude Code, and I can change your board for you. My menu also has a short tour of each window.", target: ORB, badge: 'ASK ME', text: 'And this is me. **Ask me anything**: I answer with Claude Code and can change your board for you. My menu also has **a short tour of each window**.' },
    ],
  },
  {
    id: 'pomo',
    title: 'Timer — record what you do',
    summary: 'Start, take a break, stop — try it for real',
    steps: [
      { say: "The timer records what you really do. Let's record a short session together. It only takes a few seconds!", node: 'mother-pomo', target: POMO, badge: 'TIMER', text: "The timer records **what you really do**. Let's record a short session together — it takes a few seconds." },
      { say: "Here you say what you're doing. Pick a task, or a category like Code, and the time counts toward it.", onlyIn: 'advanced', target: '[data-testid="pomo-now"]', badge: 'WHAT AM I DOING', text: 'Here you say **what you are doing**: pick a task, or a category like "Code" — the time then counts toward it.' },
      // 0.17 — any name (time-log F22).
      { say: "Any name works, not only a task: a game, a call, a walk. Names you used come back as you type, even from their first letters. The kind button files the time under Play, Study, or a kind you make.", onlyIn: 'advanced', target: '[data-testid="pomo-now"]', badge: 'ANY NAME', text: 'Any name works, not only a task: a game, a call, a walk. **Names you used come back** as you type, even from their first letters. The **kind** button files the time under Play, Study or a kind you make.' },
      { say: "Press \"Start\"!", target: '[data-testid="pomo-primary"]', badge: 'PRESS', text: 'Press **Start**.', waitFor: { board: (now) => pomoRunning(now) }, hint: 'Waiting for Start…' },
      { say: "It's running! Started it by mistake? Hold the trash icon, and nothing is saved. Don't do it now, though.", timer: 'stopwatch', target: '[data-testid="pomo-discard"]', badge: 'HOLD', text: "It's running. Started by mistake? **Hold the trash icon** and nothing is saved. Don't do it now." },
      { say: "Need a pause? Press \"Break\". The work so far is saved, and the break is timed on its own.", timer: 'stopwatch', target: '[data-testid="pomo-break"]', badge: 'PRESS', text: 'Need a pause? Press **Break** — the work so far is saved, and the break is timed on its own.', waitFor: { board: (now) => pomoOnBreak(now) }, hint: 'Waiting for Break…' },
      { say: "Back from the break? Press \"Back to work\"!", timer: 'stopwatch', target: '[data-testid="pomo-resume"]', node: 'mother-pomo', badge: 'PRESS', text: 'Back from the break? Press **Back to work**.', waitFor: { board: (now) => !pomoOnBreak(now) }, hint: 'Waiting for Back to work…' },
      { say: "Now press \"Stop\". Your work and your break are saved, and they show on the Calendar and the Clock.", timer: 'stopwatch', target: '[data-testid="pomo-primary"]', badge: 'PRESS', text: 'Now press **Stop**. Your work and your break are saved and show on the **Calendar** and the **Clock**.', waitFor: { board: (now) => pomoStopped(now) }, hint: 'Waiting for Stop…' },
      { say: "Need a pause? Press the break button, the cup next to Pause. The work so far is saved, and the break is timed on its own.", timer: 'pomo', target: '[data-testid="pomo-break"]', node: 'mother-pomo', badge: 'PRESS', text: 'Need a pause? Press the **break** button (the cup next to Pause) — the work so far is saved, and the break is timed on its own.', waitFor: { board: (now) => pomoOnBreak(now) }, hint: 'Waiting for the break…' },
      { say: "Back? Press \"End break\". Work and break are saved, and show on the Calendar and the Clock. The square button stops a session at any time, and Pause holds it.", timer: 'pomo', target: '[data-testid="pomo-primary"]', node: 'mother-pomo', badge: 'PRESS', text: 'Back? Press **End break**. Work and break are saved and show on the **Calendar** and the **Clock**. **■** stops a session any time; **Pause** holds it.', waitFor: { board: (now) => !pomoOnBreak(now) }, hint: 'Waiting for End break…' },
      { say: "Forgot to press Start earlier? No problem! Right-click an empty time on the Calendar, and choose \"Log time here\".", node: 'mother-calendar', target: '[data-testid="calendar-grid-body"]', badge: 'FORGOT?', text: 'Forgot to press Start earlier? **Right-click** an empty time on the **Calendar** and choose **Log time here…** to add work you did but didn\'t record.' },
      { say: "Every recorded session is listed here. Open it to check one, or to delete a misclick.", target: '[data-testid="pomo-log-toggle"]', badge: 'YOUR SESSIONS', text: 'Every recorded session is listed here — open it to **check one** or **delete a misclick**.' },
    ],
  },
  {
    id: 'todo',
    title: 'Todo — your tasks',
    summary: 'Add a plan with its day and time, tick it off',
    steps: [
      { say: "This is your list. Let's add a task!", node: 'mother-todo', target: TODO, badge: 'TODO', text: "This is your list. Let's **add a task**." },
      { say: "Click \"add a plan\" at the bottom, and type a name. A card shows its day, time and length. Pick any if you like, then press Enter to add it.", target: '[data-testid="add-task-placeholder"]', badge: 'CLICK', text: 'Click **add a plan** at the bottom and type a name. A card shows its **day, time and length** — pick any if you like, then press **Enter** to add it.', waitFor: { board: newTask }, hint: 'Waiting for a new task…' },
      { say: "Faster: say when as you type. \"Gym tomorrow at six in the evening, one hour\" goes straight onto the Calendar. \"Pay rent Friday\" lands on Friday, at any time. And \"by Saturday\" gives it a deadline. The card above the field shows what Enter will do.", onlyIn: 'advanced', target: '[data-testid="add-task-placeholder"]', badge: 'SAY WHEN', text: 'Faster: say when as you type. **Gym tomorrow 18:00 1h** goes straight onto the Calendar; **Pay rent fri** is on Friday at any time; **by sat** gives it a deadline. The card above the field shows what Enter will do.' },
      { say: "Faster: say when as you type. \"Gym tomorrow at six in the evening, one hour\" goes straight onto the Calendar, and \"Pay rent Friday\" lands on Friday, at any time. The card above the field shows what Enter will do.", onlyIn: 'easy', target: '[data-testid="add-task-placeholder"]', badge: 'SAY WHEN', text: 'Faster: say when as you type. **Gym tomorrow 18:00 1h** goes straight onto the Calendar; **Pay rent fri** is on Friday at any time. The card above the field shows what Enter will do.' },
      { say: "Change it later from its plan card: click the calendar icon on the row, or right-click, then \"When\". The same card opens when you click its block on the Calendar.", target: '[data-testid^="todo-plan-"]', badge: 'ITS CARD', text: 'Change it later from its **plan card**: click the **calendar icon** on the row (or right-click → **When…**). The same card opens when you click its block on the Calendar.' },
      { say: "The tag, like Code or Study, groups your time in Analytics. Click it to change it.", onlyIn: 'advanced', target: '[data-testid^="todo-tag-"]', badge: 'TAG', text: 'The **tag** (Code, Study…) groups time in Analytics. Click it to change it.' },
      { say: "Done? Then tick the little box on its row!", target: `${TODO} .todo-check`, badge: 'TICK', text: 'Done? **Tick the box.**', waitFor: { board: taskDone }, hint: 'Waiting for a tick…' },
      { say: "Done tasks fold into \"Done today\". The next day they leave the list, and their recorded time stays in Analytics. Untick one to reopen it.", node: 'mother-todo', target: TODO, text: 'Done tasks fold into **Done today**. The next day they leave the list — their recorded time stays in Analytics. **Untick** to reopen.' },
    ],
  },
  {
    id: 'calendar',
    examples: ['plan', 'recorded'],
    title: 'Calendar — your week',
    summary: 'Plan from your Todo, click for its card, zoom, what you recorded',
    steps: [
      { days: 'columns', say: "The Calendar holds your plans, your events, and what really happened: the thin line at the left of each day.", node: 'mother-calendar', target: CAL, badge: 'CALENDAR', text: 'The Calendar holds your **plans**, your **events** and **what really happened** (the thin line at the left of each day).' },
      { days: 'rows', say: "The Calendar holds your plans, your events, and what really happened: the thin line along the top of each day.", node: 'mother-calendar', target: CAL, badge: 'CALENDAR', text: 'The Calendar holds your **plans**, your **events** and **what really happened** (the thin line along the top of each day).' },
      { say: "Drag a plan from the To-do onto a time. A line shows the exact time while you carry it.", target: '[data-testid="calendar-grid-body"]', node: 'mother-calendar', also: ['mother-todo'], from: TODO, fromBadge: 'FROM HERE', badge: 'DROP HERE', text: '**Drag a plan** from the **Todo** onto a time. A line shows the **exact time** while you carry it.', waitFor: { board: taskScheduled }, hint: 'Waiting for you to drop a task on the grid…' },
      // 0.17 — drag to add (calendar-clock-visuals F93).
      { say: "Or drag across empty hours. Time that has passed asks what it was, and logs it. Time ahead asks: a task, an event, or something that repeats. It lands on the edge of the block next to it. Hold Alt to place it freely.", target: '[data-testid="calendar-grid-body"]', node: 'mother-calendar', badge: 'DRAG TO ADD', text: 'Or **drag across empty hours**. Time that has passed asks **what it was** and logs it. Time ahead asks: a **task**, an **event** or something that **repeats**. It lands on the **edge** of the block next to it; hold **Alt** to place it freely. On a phone: **hold** a finger still, then drag.' },
      { days: 'columns', say: "On a day, but no set time? Drop it in the \"any time\" strip under the day names, and drag it into the hours later to give it a time. A dashed flag there is a deadline.", onlyIn: 'advanced', target: '[data-testid="calendar-day-only-row"]', node: 'mother-calendar', badge: 'ANY TIME', text: 'On a day but **no set time**? Drop it in the **any time** strip (the dotted clock) under the day names. Drag it into the hours later to give it a time. A dashed **flag** there is a deadline.' },
      { days: 'rows', say: "On a day, but no set time? Drop it in the \"any time\" strip beside the day's name, and drag it into the hours later to give it a time. A dashed flag there is a deadline.", onlyIn: 'advanced', target: '[data-cal-anytime]', node: 'mother-calendar', badge: 'ANY TIME', text: 'On a day but **no set time**? Drop it in the **any time** strip beside the day\'s name. Drag it into the hours later to give it a time. A dashed **flag** there is a deadline.' },
      { days: 'columns', say: "On a day, but no set time? Drop it in the \"any time\" strip under the day names, and drag it into the hours later to give it a time.", onlyIn: 'easy', target: '[data-testid="calendar-day-only-row"]', node: 'mother-calendar', badge: 'ANY TIME', text: 'On a day but **no set time**? Drop it in the **any time** strip (the dotted clock) under the day names. Drag it into the hours later to give it a time.' },
      { days: 'rows', say: "On a day, but no set time? Drop it in the \"any time\" strip beside the day's name, and drag it into the hours later to give it a time.", onlyIn: 'easy', target: '[data-cal-anytime]', node: 'mother-calendar', badge: 'ANY TIME', text: 'On a day but **no set time**? Drop it in the **any time** strip beside the day\'s name. Drag it into the hours later to give it a time.' },
      { onlyIn: 'advanced', say: "Click a plan to see its card, with Start and Done. Right-click it to change it: another day or any time, its length, a reminder, or delete it.", target: '[data-testid="calendar-grid-body"]', node: 'mother-calendar', badge: 'ITS CARD', text: '**Click a plan** to see its card: when, how long, **Start** and **Done**. **Right-click** it to change it: another day or **any time**, its length, a reminder, or delete it.' },
      { onlyIn: 'easy', say: "Click a plan to see its card, with Done. Right-click it to change it: another day or any time, its length, or delete it.", target: '[data-testid="calendar-grid-body"]', node: 'mother-calendar', badge: 'ITS CARD', text: '**Click a plan** to see its card: when, how long, and **Done**. **Right-click** it to change it: another day or **any time**, its length, or delete it.' },
      { days: 'columns', say: "Pull a block's bottom edge to make it longer or shorter. Its times change as you pull.", target: '[data-testid="calendar-grid-body"]', node: 'mother-calendar', badge: 'LONGER', text: 'Pull a block\'s **bottom edge** to make it longer or shorter. Its times change as you pull.' },
      { days: 'rows', say: "Pull a block's right edge to make it longer or shorter. Its times change as you pull.", target: '[data-testid="calendar-grid-body"]', node: 'mother-calendar', badge: 'LONGER', text: 'Pull a block\'s **right edge** to make it longer or shorter. Its times change as you pull.' },
      { say: "Zoom the hours with a pinch, with Control and the mouse wheel, or by dragging the hour numbers.", target: '[data-testid="calendar-gutter"]', node: 'mother-calendar', badge: 'ZOOM', text: 'Zoom the hours with a **pinch**, **Ctrl + wheel**, or by dragging the **hour numbers**.' },
      { say: "Once you work on it, the planned block tells you how it went: \"started twenty minutes late\", or \"thirty minutes over\".", onlyIn: 'advanced', target: '[data-testid="calendar-grid-body"]', badge: 'HOW IT WENT', text: 'Once you work on it, the planned block says how it went: **"started 20m late"**, **"+30m over"**.' },
      { days: 'columns', say: "The thin line at the left of each day fills with recorded time. Click it to see that session, and double-click its start or end time to fix it.", target: '[data-testid="calendar-reality-block"]', node: 'mother-calendar', badge: 'RECORDED', text: 'The thin line at the left of each day fills with **recorded time**. Click it to see that session; **double-click** its start or end time to fix it.' },
      { days: 'rows', say: "The thin line along the top of each day fills with recorded time. Click it to see that session, and double-click its start or end time to fix it.", target: '[data-testid="calendar-reality-block"]', node: 'mother-calendar', badge: 'RECORDED', text: 'The thin line along the top of each day fills with **recorded time**. Click it to see that session; **double-click** its start or end time to fix it.' },
      { say: "Forgot to record something? Right-click an empty time, and choose \"Log time here\".", target: '[data-testid="calendar-grid-body"]', badge: 'RIGHT-CLICK', text: 'Forgot to record something? **Right-click** an empty time and choose **Log time here…**' },
      { onlyIn: 'advanced', say: "The menu button in the Calendar's header has the rest, in every view: your events, what to show, and zoom.", target: '[data-testid="week-legend"]', node: 'mother-calendar', badge: 'MENU', text: 'The **menu** button in the Calendar\'s header has the rest, in every view: your **events**, what to show, and zoom.' },
      { onlyIn: 'easy', say: "The menu button in the Calendar's header lists all your events, in every view.", target: '[data-testid="week-legend"]', node: 'mother-calendar', badge: 'MENU', text: 'The **menu** button in the Calendar\'s header lists all your **events**, in every view.' },
    ],
  },
  {
    id: 'clock',
    examples: ['plan', 'recorded'],
    title: 'Clock — today at a glance',
    summary: 'The dial, a session, the week',
    steps: [
      { say: "The Clock shows today. Planned tasks run around the edge, and recorded work fills the face.", node: 'mother-clock', target: CLOCK, badge: 'CLOCK', text: 'The Clock shows today. **Planned tasks** run around the edge; **recorded work** fills the face.' },
      { say: "Click a coloured wedge to see that session, or right-click empty time to log time there.", target: '[data-testid="clock-dial"]', badge: 'CLICK · RIGHT-CLICK', text: '**Click** a coloured wedge to see that session — or **right-click** empty time to log time there.' },
      // 0.17 — drag round the dial (calendar-clock-visuals F94).
      { say: "Or drag round the dial over empty time. The past asks what it was, the future adds a task or an event. Keep going past twelve, and the dial turns to the other half of the day.", target: '[data-testid="clock-dial"]', badge: 'DRAG TO ADD', text: 'Or **drag round the dial** over empty time: the past asks **what it was**, the future adds a **task** or an **event**. Keep going past 12 and the dial turns to the **other half of the day**. On a phone: **hold**, then drag round.' },
      { say: "Press \"Week\" to see your last seven days as clocks!", target: '[data-testid="clock-week-toggle"]', badge: 'PRESS', text: 'Press **Week** to see your last 7 days as clocks.', waitFor: { click: '[data-testid="clock-week-toggle"]' }, hint: 'Waiting for WEEK…' },
      { say: "Each clock is a day: the morning inside, the afternoon in the outer ring. Only today moves. Click a day to open it.", target: '[data-testid="clock-week"]', badge: 'YOUR WEEK', text: 'Each clock is a day: **morning inside**, **afternoon in the outer ring**. Only today moves. Click a day to open it.' },
    ],
  },
  {
    id: 'habits',
    title: 'Habits',
    summary: 'Add a habit, tick it off',
    steps: [
      { say: "Habits are the things you want to do regularly, like reading, exercise or a weekly review.", node: 'mother-habit', target: HABIT, badge: 'HABITS', text: 'Habits are things you want to do **regularly** — reading, exercise, a weekly review.' },
      { say: "Click \"add a habit\" and type one. A card opens: every day, at any time, unless you pick days or a time. Press Enter to add it.", onlyIn: 'easy', target: '[data-testid="habit-add-input"]', badge: 'TYPE', text: 'Click **add a habit**, type one. A card opens: **every day, any time** unless you pick days or a time. Press **Enter** to add it.', waitFor: { board: habitAdded }, hint: 'Waiting for a new habit…' },
      { say: "Click \"add a habit\" and type one. A card opens: every day, at any time, unless you pick days, times a week, a time, or a goal, like eight glasses. Press Enter to add it.", onlyIn: 'advanced', target: '[data-testid="habit-add-input"]', badge: 'TYPE', text: 'Click **add a habit**, type one. A card opens: **every day, any time** unless you pick days, **times a week**, a time or a **goal** (8 glasses). Press **Enter** to add it.', waitFor: { board: habitAdded }, hint: 'Waiting for a new habit…' },
      { say: "Did it today? Then click today's square!", target: `${HABIT} .habit-cell--today`, node: 'mother-habit', badge: 'TICK TODAY', text: "Did it today? Click **today's square**.", waitFor: { board: habitTicked }, hint: "Waiting for today's square…" },
      { say: "Your habit also has a card on the board. It shows the week, and today's square is the button. Click it to tick today!", target: '[data-card="habit"]', badge: 'ON THE BOARD', text: 'Your habit also has a **card on the board**: its week, and **today’s square is the button**. Click it to tick today.' },
      { say: "Right-click a habit. \"Days and time\" changes when it happens, and \"Rest today\" keeps your streak on a sick day. Below, you can rename or archive it. Its colour and icon are under \"More\".", node: 'mother-habit', target: HABIT, badge: 'CHANGE IT LATER', text: '**Right-click** a habit: **Days & time…** changes its days and time; **Rest today** keeps a streak on a sick day; rename or archive it below. Its colour and icon are under **More**.' },
    ],
  },
  {
    id: 'routines',
    title: 'Events — once or every week',
    summary: 'An appointment once, a class every week; never ticked',
    // The "type it" step moved to the header field (2026-12-10): its clip is to record.
    voicePending: true,
    steps: [
      { say: "An appointment, an exam, a class, a shift: those are events. They happen, and they're never ticked or missed. Habits are the things you tick.", node: 'mother-calendar', target: CAL, badge: 'JUST HAPPENS', text: 'An appointment, an exam, a class, a shift: those are **events**. They happen; they are never ticked or "missed". **Habits** are the things you tick.' },
      { say: "Click the field at the top of the Calendar, and type Dentist, Friday, and a time. Press Enter, and it's on your Calendar.", node: 'mother-calendar', target: EVENT_FIELD, badge: 'TYPE IT', text: 'Click the **field at the top** of the Calendar and type **Dentist fri 15:00**. Press **Enter**: it is on Friday at 15:00.', waitFor: { board: oneTimeAdded }, hint: 'Waiting for a new event…' },
      { say: "Now type Class, with no time. Its card opens. Pick Repeats, its days and its time, and press Enter.", node: 'mother-calendar', target: EVENT_FIELD, badge: 'EVERY WEEK', text: 'Now type **Class** with no time. Its card opens: pick **Repeats**, its days and time, and press **Enter**.', waitFor: { board: repeatingAdded }, hint: 'Waiting for a repeating event…' },
      { say: "Each event has a card on the board too. Its page shows the next date, with Skip this one, and Show, which takes you straight to it.", target: '[data-card="event"]', badge: 'ON THE BOARD', text: 'Each event has a **card on the board** too: its page shows the **next date**, with **Skip this one** and **Show**, which takes you straight to it on the Calendar.' },
      { say: "On the Calendar, an event is a calm card with its time and room, and your plans sit beside it. The menu button in the header lists them all, and can hide them.", onlyIn: 'advanced', node: 'mother-calendar', target: CAL, event: 'krnl:calendar-show-routines', badge: 'ON YOUR WEEK', text: 'On the Calendar an event is a calm card with its time and room; your plans sit beside it. The **menu** button in the Calendar\'s header lists them all and can hide them.' },
      { say: "On the Calendar, an event is a calm card with its time and room, and your plans sit beside it. The menu button in the header lists them all.", onlyIn: 'easy', node: 'mother-calendar', target: CAL, event: 'krnl:calendar-show-routines', badge: 'ON YOUR WEEK', text: 'On the Calendar an event is a calm card with its time and room; your plans sit beside it. The **menu** button in the Calendar\'s header lists them all.' },
      { say: "No class next time? Right-click it, and choose Skip this one. Only that day changes.", node: 'mother-calendar', target: CAL, event: 'krnl:calendar-show-routines', badge: 'SKIP ONE', text: 'No class next time? **Right-click** it and choose **Skip this one**. Only that day changes.', waitFor: { board: routineSkipped }, hint: 'Waiting for a skipped event…' },
      { say: "Semester over? Right-click it, and choose End after this day. The days before it stay, and Restart is in the events list.", node: 'mother-calendar', target: CAL, event: 'krnl:calendar-show-routines', badge: 'END, DON’T DELETE', text: 'Semester over? **Right-click** it and choose **End after this day**: the days before stay. **Restart** is in the events list.', waitFor: { board: routineEnded }, hint: 'Waiting for an ended event… (or Skip)' },
    ],
  },
  // Decision 64 (calendar-sync F22) — other calendars on your Calendar.
  {
    id: 'calendars',
    desktopOnly: true,
    title: 'Your other calendars',
    summary: 'Your Google, iCloud or school calendar beside your plans; .ics files in and out',
    steps: [
      { say: "Your iPhone, Google, work or school calendar can sit on this Calendar too, beside your plans. And your plans can go to your phone.", node: 'mother-calendar', target: CAL, badge: 'OTHER CALENDARS', text: 'Your **iPhone, Google, work or school calendar** can sit on this Calendar too, beside your plans. And your plans can go to your **phone**.' },
      { say: "The Calendar's menu has Other calendars. Here is its card: each calendar with a switch to show or hide it.", node: 'mother-calendar', event: 'krnl:open-other-calendars', target: '[data-testid="othercal-card"]', badge: 'ITS CARD', text: 'The Calendar\'s **menu** has **Other calendars…**. Here is its card: each calendar with a **switch** to show or hide it.' },
      { say: "Press Add a calendar.", event: 'krnl:open-other-calendars', target: '[data-testid="othercal-add"]', badge: 'PRESS', text: 'Press **Add a calendar**.', waitFor: { click: '[data-testid="othercal-add"]' }, hint: 'Waiting for Add a calendar…' },
      { say: "Pick where your calendar is. For your iPhone, choose Apple and sign in with your Apple ID and an app password: the card shows how to make one in a minute. Google opens its own sign-in. Then tick the calendars to show, and your plans go to your phone too.", target: '[data-testid="othercal-add-card"]', badge: 'SIGN IN', text: 'Pick where your calendar is. For your iPhone, choose **Apple** and sign in with your Apple ID and an **app password** (the card shows how to make one, in a minute). **Google** opens its own sign-in. Then tick the calendars to show, and your plans go to your phone too.' },
      { say: "Once a calendar is added, its events sit on your week as outlined cards with a little link mark, next to your own. Click one to see where it comes from, or copy it in to make it yours.", event: 'krnl:close-other-calendars', node: 'mother-calendar', target: CAL, badge: 'ON YOUR WEEK', text: 'Once a calendar is added, its events sit on your week as **outlined cards** with a **link mark**, next to your own. **Click** one to see where it comes from, or **Copy to KRNL0** to make it yours.' },
      { say: "Export saves your events and planned tasks as one file, for any calendar app. Import brings a file's events in as your own events, never as tasks.", event: 'krnl:open-other-calendars', target: '[data-testid="othercal-export"]', badge: 'FILES', text: '**Export .ics** saves your events and planned tasks as one file, for any calendar app. **Import .ics** brings a file\'s events in as **your own events**, never as tasks.' },
    ],
  },
  // Decisions 54-60 — the layout menu: My layout and the Free canvas. The tour
  // shows My layout where it needs it, and puts the user's own layout back.
  {
    id: 'layout',
    title: 'Your layout',
    summary: 'My layout or the Free canvas, arranged your way',
    restoreLayout: true,
    steps: [
      { say: "This menu picks how your windows are arranged: My layout, or the Free canvas.", target: LAYOUT_MENU, badge: 'LAYOUT', text: 'This menu picks how your windows are arranged: **My layout** or the **Free canvas**.' },
      { say: "In My layout, drag a window by its grip onto another window to swap them.", layout: 'station', target: '.station-drag-handle', badge: 'SWAP', text: 'In My layout, drag a window by its **grip** onto another window to **swap** them.', waitFor: { board: arrangementChanged }, hint: 'Waiting for two windows to swap… (or Skip)' },
      { say: "Drag the line between two windows to give one more room. It stays as you leave it.", layout: 'station', target: '.station-splitter', badge: 'RESIZE', text: 'Drag the **line between two windows** to give one more room. It stays as you leave it.' },
      { say: "The window buttons in the top bar show or hide a window.", layout: 'station', target: '[data-testid="station-toolbar"]', badge: 'SHOW & HIDE', text: 'The **window buttons** in the top bar show or hide a window.' },
      { say: "Pick Free canvas. Every window becomes a card on the canvas, and you can put anything anywhere.", press: LAYOUT_MENU, target: '[data-testid="layout-option-free"]', badge: 'FREE CANVAS', text: 'Pick **Free canvas**: every window becomes a card on the canvas, and you can put anything anywhere.', waitFor: { board: onFreeCanvas }, hint: 'Waiting for the Free canvas…' },
      { say: "Drag the Calendar's edge to make it bigger. The windows beside it make room.", node: 'mother-calendar', target: '[data-testid="mother-resize-x-mother-calendar"]', badge: 'BIGGER', text: 'Drag the Calendar\'s **edge** to make it bigger. The windows beside it make room.' },
      { say: "Each computer keeps its own layout, and your plans are the same everywhere. Switch back here any time, or press Control, Shift and L.", target: LAYOUT_MENU, badge: 'YOURS HERE', text: 'Each computer keeps its **own layout**; your plans are the same everywhere. Switch back here any time, or press **Ctrl + Shift + L**.' },
    ],
  },
  {
    id: 'on-track',
    examples: ['plan', 'habit'],
    title: 'Staying on track',
    summary: 'Weekly targets, amounts, rest days, deadlines, reminders',
    summaryEasy: 'Rest days and Won’t do',
    steps: [
      { say: "Not every week goes to plan, and that's fine! Four things keep you on track without lying to the app: weekly targets, rest days, deadlines and reminders.", onlyIn: 'advanced', node: 'mother-habit', target: HABIT, badge: 'REAL LIFE', text: 'Not every week goes to plan. Four things keep you on track without lying to the app: **weekly targets**, **rest days**, **deadlines** and **reminders**.' },
      { say: "Not every week goes to plan, and that's fine! Two things keep you on track without lying to the app: rest days, and \"Won't do\".", onlyIn: 'easy', node: 'mother-habit', target: HABIT, badge: 'REAL LIFE', text: 'Not every week goes to plan. Two things keep you on track without lying to the app: **rest days** and **Won\u2019t do**.' },
      { say: "Right-click a habit, choose \"Days and time\", then \"Times a week\", say three. Any days count, and the streak counts the weeks that reach it.", onlyIn: 'advanced', node: 'mother-habit', target: HABIT, badge: 'TIMES A WEEK', text: '**Right-click** a habit, choose **Days & time…**, then **Times a week** — say **3**. Any days count, and the streak counts weeks that reach it.', waitFor: { board: targetSet }, hint: 'Waiting for a weekly target… (or Skip)' },
      { say: "Some habits are an amount, like eight glasses or twenty pages. In \"Days and time\", set a goal. Each click on the day adds one, and the day counts once the goal is reached.", onlyIn: 'advanced', node: 'mother-habit', target: HABIT, badge: 'HOW MUCH', text: 'Some habits are an amount — **8 glasses**, **20 pages**. In **Days & time…** set a **Goal**: each click on the day adds one, and the day counts once the goal is reached.', waitFor: { board: amountSet }, hint: 'Waiting for an amount… (or Skip)' },
      { say: "Sick or away? Right-click a habit you haven't done today, and choose \"Rest today\". A rest day never breaks a streak. It shows as a quiet hatch.", node: 'mother-habit', target: HABIT, badge: 'REST DAY', text: 'Sick or away? **Right-click** a habit you have not done today and choose **Rest today**. A rest day never breaks a streak — it shows as a quiet hatch.', waitFor: { board: restAdded }, hint: 'Waiting for a rest day… (or Skip)' },
      { say: "When you do something and when it must be done can differ. Right-click a To-do row, choose \"More\", then \"Deadline\". The row shows a flag, the Calendar a dashed flag on that day, and the Clock lists it.", onlyIn: 'advanced', node: 'mother-todo', target: TODO, badge: 'DEADLINE', text: 'When you do it and when it must be done can differ. **Right-click** a Todo row, choose **More**, then **Deadline…** — the row shows a flag, the Calendar a dashed flag on that day in its **any time** strip, and the Clock lists it.', waitFor: { board: dueSet }, hint: 'Waiting for a deadline… (or Skip)' },
      { onlyIn: 'advanced', say: "Want a nudge? Right-click a row, choose \"When\", give it a time, and set a reminder. A notification comes before it starts, even with the window closed!", node: 'mother-todo', target: TODO, badge: 'REMIND ME', text: 'Want a nudge? **Right-click** a row, choose **When…**, give it a time and set a **Reminder**. A notification comes before it starts, even with the window closed.', waitFor: { board: remindSet }, hint: 'Waiting for a reminder… (or Skip)' },
      { say: "Not doing something any more? \"Won't do\" takes it off your list, the Calendar and the board: not done, and not missed. Unlike Delete, the app remembers you chose to skip it. \"Undo\", in the notice, brings it back.", node: 'mother-todo', target: TODO, badge: "WON'T DO", text: "Not doing something any more? **Won't do** takes it off your list, the Calendar and the board — not done and not missed. Unlike **Delete**, the app remembers you chose to skip it. **UNDO** in the notice brings it back." },
    ],
  },
  // UX review 2026-11-18 (task-node F21/F22, engagement F20, launch F14c,
  // canvases F9): what to do with a plan whose time has passed, and with done
  // cards. A missed example is added on a board that has none.
  {
    id: 'plans-change',
    examples: ['missed', 'plan'],
    title: 'When plans change',
    summary: 'Missed plans, Won’t do, done cards',
    summaryEasy: 'Missed plans, Won’t do, done cards',
    steps: [
      { say: "Plans change. Some you did, but forgot to tick, and some you won't do at all. Here's how to tell the app what really happened, so your days stay true.", text: "Plans change. Some you did but forgot to tick, some you won't do at all. Here's how to tell the app **what really happened**, so your days stay true." },
      { say: "This plan's time has passed, and it was never ticked. Right-click its card, or its row in the To-do list, and pick one. \"Done on\", if you did it: it counts on that day, and the card leaves the board. Or \"Won't do\", if you skipped it: it leaves the board and the Calendar, and it isn't counted as missed.", target: `${CARD}[data-missed="true"]`, targetText: EXAMPLE_MISSED_TEXT, badge: 'RIGHT-CLICK', text: "This plan's time has passed and it was never ticked. **Right-click** its card (or its Todo row) and pick one: **Done on …** if you did it (it counts on that day, and the card leaves the board), or **Won't do** if you skipped it (off the board and the Calendar, not missed).", waitFor: { board: settled }, hint: "Waiting for Done on… or Won't do (or Skip)" },
      { say: "The Calendar has the same two. Click a block whose time has passed, and choose \"Done on\", or \"Won't do\", on its card.", node: 'mother-calendar', target: '[data-testid="calendar-grid-body"]', badge: 'SAME CHOICES', text: "The Calendar has the same two: **click a block** whose time has passed, and pick **Done on …** or **Won't do** on its card." },
      { say: "Now a plan for today. Tick it, right on its card.", target: CARD, targetText: EXAMPLE_PLAN_TEXT, badge: 'TICK', text: 'Now a plan for today: **tick it** on its card.', waitFor: { board: taskDone }, hint: 'Waiting for a tick… (or Skip)' },
      { say: "A done card stays on the board until tomorrow morning, so you can see your day. Want it gone now? Press \"Archive\". It leaves the board and the done list, and Analytics keeps it.", target: '[data-testid="done-card-archive"]', badge: 'PRESS', text: 'A done card stays on the board **until tomorrow morning**, so you see your day. Want it gone now? Press **Archive**: it leaves the board and **Done today**, and Analytics keeps it.', waitFor: { board: archived }, hint: 'Waiting for Archive… (or Skip)' },
      { onlyIn: 'advanced', say: "When done cards leave is up to you. Settings, then Finished cards: overnight, after an hour, or keep them.", press: GEAR, target: '[data-testid="settings-finished"]', badge: 'WHEN THEY GO', text: 'When done cards leave is up to you: **Settings → Finished cards** — overnight, after an hour, or keep them.' },
      { say: "Away for a day or more? \"Welcome back\" opens with the plans you missed. Tick what you did, and it counts on its own day. Then move the rest, or choose \"Won't do\". Close moves nothing.", text: "Away for a day or more? **Welcome back** opens with the plans you missed. **Tick** what you did (it counts on its own day), then **Move** or **Won't do** the rest. **Close** moves nothing." },
      { say: "That's how your days stay true. Done on its day, won't do, and archive. Every tour is in my menu.", target: ORB, badge: 'ASK ME', text: "That's how your days stay true: **done on its day**, **won't do**, **archive**. Every tour is in my menu." },
    ],
  },
  {
    id: 'analytics',
    // Decision 78 — five chapters; the new lines wait for the owner's check
    // before their voice is recorded.
    voicePending: true,
    examples: ['plan', 'recorded'],
    title: 'Analytics — where the time went',
    summary: 'Five chapters: your days, your rhythm, your time, your plans, your habits',
    summaryEasy: 'Your days, your rhythm and your habits',
    steps: [
      { say: "Analytics turns your recorded time into answers!", node: 'mother-analytics', target: ANALYTICS, badge: 'ANALYTICS', text: 'Analytics turns your **recorded time** into answers.' },
      { say: "Open the Overview.", node: 'mother-analytics', target: '[data-testid="analytics-chapter-overview"]', badge: 'CLICK', text: 'Open the **Overview**.', waitFor: { click: '[data-testid="analytics-chapter-overview"]' }, hint: 'Waiting for the Overview tab…' },
      { say: "Every chapter opens with four colourful cards: here your focus, the tasks you finished, your habit check-ins and your sessions, each with how it changed from the period before.", node: 'mother-analytics', target: '[data-testid="analytics-cards"]', badge: 'KEY NUMBERS', text: 'Every chapter opens with **four cards**: here your **focus**, tasks done, check-ins and sessions, each with **how it changed** from the period before.' },
      { say: "Each column is one of your days, morning at the top. The slim bars are when you focused, the dots are tasks you finished, and the bars on top are each day's total.", node: 'mother-analytics', target: '[data-testid="analytics-day-columns"]', badge: 'YOUR DAYS', text: '**Each column is a day**, morning at the top: **slim bars** when you focused, **dots** for tasks you finished, and each day\u2019s **total** on top.' },
      { say: "Point at a day to see its numbers, and click it to open the day: every session, its task, and your habits.", node: 'mother-analytics', target: '[data-testid="analytics-day-columns"]', badge: 'CLICK A DAY', text: '**Point** at a day for its numbers; **click** it to open the day: every session, its task, your habits.' },
      { say: "Open Rhythm.", node: 'mother-analytics', target: '[data-testid="analytics-chapter-rhythm"]', badge: 'CLICK', text: 'Open **Rhythm**.', waitFor: { click: '[data-testid="analytics-chapter-rhythm"]' }, hint: 'Waiting for the Rhythm tab…' },
      { say: "Your week as a board of lights: a row for each weekday, a light for each hour. The bigger the light, the more you focused then. Your best hour is ringed.", node: 'mother-analytics', target: '[data-testid="analytics-light-board"]', badge: 'WHEN', text: 'Your week as **a board of lights**: a row per weekday, a light per hour. **Bigger means more focus**; your best hour is ringed.' },
      { say: "Switch to your year, a dot for every day, or to how your days spread.", node: 'mother-analytics', target: '[data-testid="analytics-rhythm-view"]', badge: 'MORE VIEWS', text: 'Switch to **your year** (a dot a day) or to **how your days spread**.' },
      { say: "Open Time.", onlyIn: 'advanced', node: 'mother-analytics', target: '[data-testid="analytics-chapter-time"]', badge: 'CLICK', text: 'Open **Time**.', waitFor: { click: '[data-testid="analytics-chapter-time"]' }, hint: 'Waiting for the Time tab…' },
      { say: "Your time flows from each tag into its tasks. The wider the stream, the more time. Log shows each task, day by day.", onlyIn: 'advanced', node: 'mother-analytics', target: '[data-testid="analytics-chapter-time"]', badge: 'WHERE IT WENT', text: 'Your time **flows from each tag into its tasks**: the wider, the more time. **Log** shows each task, day by day.' },
      { say: "Plans puts each task's estimate next to the time you really spent: a ring where you planned it, a dot where you ended up.", onlyIn: 'advanced', node: 'mother-analytics', target: '[data-testid="analytics-chapter-plans"]', badge: 'PLANNED VS SPENT', text: '**Plans**: a **ring** where you planned each task, a **dot** where you ended up. Red means it took longer.' },
      { say: "Open Habits.", node: 'mother-analytics', target: '[data-testid="analytics-chapter-habits"]', badge: 'CLICK', text: 'Open **Habits**.', waitFor: { click: '[data-testid="analytics-chapter-habits"]' }, hint: 'Waiting for the Habits tab…' },
      { say: "Every habit is a string of beads, one bead a day. A streak melts into one bar, so you see at once how long it held.", node: 'mother-analytics', target: '[data-testid="analytics-chapter-habits"]', badge: 'HABITS', text: 'Every habit is **a string of beads**, one a day. **A streak melts into one bar**, so you see how long it held.' },
      { say: "In the settings you can compare with the period before, and choose which charts to show.", node: 'mother-analytics', target: '[data-testid="analytics-gear"]', badge: 'SETTINGS', text: 'In the **settings**: **compare with the period before**, and choose which charts to show.' },
      { say: "Advanced mode adds two chapters: Time, where your hours went by tag and task, and Plans, planned against spent. You can switch here: Settings, then Mode.", onlyIn: 'easy', press: GEAR, target: MODE, badge: 'IN ADVANCED', text: '**Advanced** mode adds two chapters: **Time** (your hours by tag and task) and **Plans** (planned vs spent). Switch here, in **Settings → Mode**.' },
    ],
  },
  {
    id: 'modes',
    // Easy is retired (2026-11-25): no board is Easy, so this tour is never listed.
    // Decision 78 rewrote its three Analytics lines (chapters, not pages): voice pending.
    voicePending: true,
    onlyIn: 'easy',
    examples: ['plan', 'recorded'],
    title: 'Easy and Advanced',
    summary: 'Where to switch, and what Advanced adds — live',
    // A live demo: it shows where the switch is, then switches the app to the
    // mode each step talks about and rings what changed. The user's own mode
    // comes back at the end unless they pick one.
    steps: [
      { say: "The app has two modes, on the same board, with the same data. Only what you see changes. You're in {mode} mode right now.", text: "KRNL0 has **two modes** on the same board and the same data — only what you see changes. You're in **{mode}** mode right now." },
      { say: "This is where you switch: Settings, then Mode. Easy keeps it simple. Advanced connects tasks, categories and focus. Let me show you both!", press: GEAR, target: MODE, badge: 'SWITCH HERE', text: 'This is where you switch: **Settings → Mode**. **Easy** keeps it simple. **Advanced** connects tasks, categories and focus. Let me show you both.' },
      { say: "In Easy, the Timer is a plain stopwatch, with Start, Break and Stop. Nothing to set up, nothing to name.", mode: 'easy', node: 'mother-pomo', target: POMO, badge: 'EASY', text: 'In **Easy**, the **Timer** is a plain **stopwatch** with Start, Break, Stop. Nothing to set up, nothing to name.' },
      { say: "I've switched to Advanced, and this switch appeared! \"Sessions\" gives you classic twenty-five minute rounds with breaks. \"Stopwatch\" runs until you stop.", mode: 'advanced', node: 'mother-pomo', target: '[aria-label="Timer mode"]', badge: 'NEW IN ADVANCED', text: "I've switched to **Advanced** — this switch appeared. **Sessions** gives classic 25-minute rounds with breaks; **Stopwatch** runs until you stop." },
      { say: "Recorded sessions can be named. Give each one a task or a category, so you know what the time was for.", mode: 'advanced', node: 'mother-pomo', target: '[data-testid="pomo-log-toggle"]', badge: 'MORE IN ADVANCED', text: 'Recorded sessions can be **named**: give each one a task or a category, so you know what the time was for.' },
      { say: "Tasks get tags, like Code or Study. And right-click a plan, then \"More\", for \"Focus on it\".", mode: 'advanced', node: 'mother-todo', target: '[data-testid^="todo-tag-"]', badge: 'NEW IN ADVANCED', text: 'Tasks get **tags** (Code, Study…). **Right-click** a plan, then **More**, for **Focus on it**.' },
      { say: "Plans get deadlines, like \"by Friday\", and reminders. A card's \"Add next\" plans what comes right after it, and a line shows the order.", mode: 'advanced', target: '[data-testid="task-node-root"]', badge: 'NEW IN ADVANCED', text: 'Plans get **deadlines** ("by Friday") and **reminders**. A card\'s **Add next** plans what comes right after it, and a line shows the order.' },
      { say: "The Calendar gets layers: show or hide recorded time, habits and events, and a zoom for the hours.", mode: 'advanced', node: 'mother-calendar', target: '[data-testid="week-legend"]', badge: 'NEW IN ADVANCED', text: 'The Calendar gets **layers** — show or hide recorded time, habits and events — and a zoom for the hours.' },
      { say: "And there is more: separate boards, frames to group cards, the Terminal with Claude Code, and weekly targets and goals for your habits!", mode: 'advanced', target: '[data-testid="topbar-canvas-switcher"]', badge: 'NEW IN ADVANCED', text: 'And there is more: **separate boards**, **frames** to group cards, the **Terminal** with Claude Code, and weekly targets and goals for habits.' },
      { say: "Analytics gets Plans: each task's estimate, next to the time you really spent on it.", mode: 'advanced', node: 'mother-analytics', target: '[data-testid="analytics-chapter-plans"]', badge: 'NEW CHAPTER', text: '**Plans**: each task\u2019s estimate next to the time you really spent on it.' },
      { say: "And Time: where your hours went, from each tag into its tasks.", mode: 'advanced', node: 'mother-analytics', target: '[data-testid="analytics-chapter-time"]', badge: 'NEW CHAPTER', text: '**Time**: where your hours went, from each tag into its tasks.' },
      { say: "Back in Easy, those two chapters are gone. Your days, your rhythm and your habits stay.", mode: 'easy', node: 'mother-analytics', target: '[data-testid="analytics-chapters"]', badge: 'EASY', text: 'Back in **Easy** — those two chapters are gone. **Your days, your rhythm and your habits** stay.' },
      { say: "So, which one do you want? You can come back here any time: Settings, then Mode.", press: GEAR, target: MODE, badge: 'PICK ONE', text: 'Which one do you want? You can **come back here any time** — Settings → Mode.', choices: [{ label: 'Keep Easy', mode: 'easy' }, { label: 'Use Advanced', mode: 'advanced' }] },
    ],
  },
  {
    id: 'board',
    examples: ['plan', 'habit', 'event'],
    title: 'The board',
    summary: 'Cards, notes, Show, and lining things up',
    steps: [
      { say: "This is your board. Every plan, habit and event has a card here, and you can put your own notes and pictures around them.", target: '.react-flow', badge: 'YOUR BOARD', text: 'This is your **board**. Every plan, habit and event has a **card** here, and you can put your own notes and pictures around them.' },
      { say: "The toolbar adds things: a text note, a sticky note, a shape, an image, and the pen.", onlyIn: 'easy', target: '[data-testid="dock"]', badge: 'TOOLBAR', text: 'The **toolbar** adds things: a **text** note, a **sticky note**, a shape, an **image** and the **pen**.' },
      { say: "The toolbar adds things: a text note, a sticky note, a shape, an image, the pen, and a frame to group cards.", onlyIn: 'advanced', target: '[data-testid="dock"]', badge: 'TOOLBAR', text: 'The **toolbar** adds things: a **text** note, a **sticky note**, a shape, an **image**, the **pen** and a **frame** to group cards.' },
      { say: "Add a sticky note: press this, or the S key, then type on it.", target: '[data-testid="dock-btn-sticky"]', badge: 'PRESS', text: 'Add a **sticky note**: press this (or the key **S**), then type on it.', waitFor: { board: noteAdded }, hint: 'Waiting for a sticky note…' },
      { say: "Right-click a plan's card, choose \"More\", then \"Show\". It lights up here and on the Calendar, so you always find it. Plans with a day have it.", target: '[data-testid="task-node-root"]', badge: 'SHOW', text: '**Right-click** a plan’s card, choose **More**, then **Show** (plans with a day have it): it lights up here and on the Calendar, so you always find it.' },
      { say: "Habits and events have cards too. On a habit, today's square ticks it. An event shows its next date, or once it's over, the last one, with \"Skip this one\" and \"Show\".", target: '[data-card="habit"], [data-card="event"]', badge: 'HABITS & EVENTS', text: 'Habits and events have cards too. On a habit, **today’s square** ticks it; an event shows its **next date** (once it is over, the last one), with **Skip this one** and **Show**.' },
      { say: "Want things to line up? Settings, Canvas, \"Align to grid\". What you move settles into a neat spot, never on top of something. Cards only, or everything.", press: GEAR, target: '[data-testid="settings-align-grid"]', badge: 'LINE UP', text: 'Want things to line up? **Settings → Canvas → Align to grid**: what you move settles into a neat spot, never on top of something. **Cards only**, or **Everything**.' },
      { say: "Need a separate space? Make another board here, one per project. Each board has its own plans, habits and calendar.", onlyIn: 'advanced', target: '[data-testid="topbar-canvas-switcher"]', badge: 'BOARDS', text: 'Need a separate space? Make **another board** here, one per project. Each board has its own plans, habits and calendar.' },
      { say: "Drag from the dot on a card's side to another card, to show an order. The line shows what comes next. It never moves their times.", onlyIn: 'advanced', target: '[data-testid="task-node-root"]', badge: 'IN ORDER', text: '**Drag from the dot** on a card’s side to another card to show an **order**: the line shows what comes next. It never moves their times.' },
      { say: "That's the board! Ask me to show something, add a note, or tidy up. I can change it for you.", target: ORB, badge: 'ASK ME', text: 'That’s the board. **Ask me** to show something, add a note or tidy up: I can change it for you.' },
    ],
  },
  // boards.md (Decision 80) — one plan, many boards: the menu, New board, and
  // a card on several boards. New lines: the voice waits for the owner's check.
  {
    id: 'boards',
    onlyIn: 'advanced',
    voicePending: true,
    title: 'Boards',
    summary: 'One plan for your day, a board for each course or project',
    steps: [
      { say: "Up here is the name of your board. Your plan is the same on every board: to-dos, habits, calendar, timer and analytics. A board holds what you put on it: cards, notes and drawings.", target: BOARDS, badge: 'YOUR BOARD', text: 'Up here is the name of your **board**. Your **plan** is the same on every board: todos, habits, calendar, timer and analytics. A board holds **what you put on it**: cards, notes and drawings.' },
      { say: "Press the name to open your boards.", target: BOARDS, badge: 'PRESS', text: 'Press the **name** to open your boards.', waitFor: { click: BOARDS }, hint: 'Waiting for a press on the name…' },
      { say: "Every line is one board, with what's on it. The tick marks the one you're in. Press another one, and you're there at once.", target: '[data-testid="board-menu"]', badge: 'YOUR BOARDS', text: 'Every line is one board, with **what is on it**. The **tick** marks the one you are in. Press another and you are there at once.' },
      { say: "The two small buttons on a line rename a board, or delete it. Deleting a board takes its notes and drawings with it. Your tasks stay.", target: '[data-testid="board-menu"]', badge: 'RENAME · DELETE', text: 'The two small buttons on a line **rename** a board or **delete** it. Deleting takes its **notes and drawings**; your **tasks stay**.' },
      { say: "Now press \"New board\".", target: '[data-testid="board-new"]', badge: 'PRESS', text: 'Now press **New board**.', waitFor: { click: '[data-testid="board-new"]' }, hint: 'Waiting for New board…' },
      { say: "Give it a name. It starts with no cards or notes, and your plan is already there. Creating it takes you straight there, so this tour ends. Or press Next to keep looking.", target: '[data-testid="board-new-form"]', badge: 'NAME IT', text: 'Give it a **name**. It starts with no cards or notes, and your **plan is already there**. Creating it takes you straight there and ends this tour. Or press **Next** to keep looking.' },
      { say: "A card can be on more than one board. Right-click a task card, then Boards, to show it on another board too. Each board has its own spot for it, and its own wires.", target: BOARDS, badge: 'ONE CARD, MORE BOARDS', text: 'A card can be on **more than one board**. Right-click a task card, then **Boards**, to show it on another board too. Each board has **its own spot** for it, and its own wires.' },
      { say: "That's boards! One per course or project, and one plan for your whole day. You can also ask me to make one.", target: ORB, badge: 'ASK ME', text: 'That’s boards: one per **course or project**, and **one plan** for your whole day. You can also **ask me** to make one.' },
    ],
  },
  // Decision 51 — your own KRNL0 server: saved here, synced, on your phone.
  {
    id: 'sync',
    title: 'Saved and synced',
    summary: 'Your board on your other computers and your phone, through your own server',
    steps: [
      { say: "This badge says your board is saved. It saves itself as you go, so there is nothing to save by hand.", target: SAVED, badge: 'SAVED', text: 'This badge says your board is **saved**. It saves itself as you go: nothing to save by hand.' },
      { say: "Press the badge.", target: SAVED, badge: 'PRESS', text: 'Press the **badge**.', waitFor: { click: SAVED }, hint: 'Waiting for a press on the badge…' },
      { say: "With a server of your own, your boards follow you: to your other computers, and to your phone's browser. On a computer without a server yet, Connect server sets it up: its address, the fingerprint the server shows, and your password, once.", target: SYNC_SHEET, badge: 'YOUR SERVER', text: 'With your own **KRNL0 server**, your boards follow you: to your **other computers** and your **phone**. Without one yet, **Connect server** sets it up: its address, the **fingerprint** the server shows, your password, once.' },
      { say: "Connected, the badge says saved and synced. Offline, it keeps your changes here and sends them when the server is back. Edit on two devices at once, and both edits are kept.", target: SAVED, badge: 'SAVED · SYNCED', text: 'Connected, it says **saved · synced**. **Offline**, your changes are kept here and sent when the server is back. **Two devices at once**: both edits are kept.' },
      // server-updates F11: where server updates show up.
      { say: "When your server has a new version, a small dot appears on this badge. Its menu updates the server in one click, with your password: a backup first, and back by itself if anything fails. Settings, Updates, shows your server too.", target: SAVED, badge: 'SERVER UPDATES', text: 'When your server has a **new version**, a small dot appears on this badge. Its menu updates it in **one click**, with your password: a backup first, and back by itself if anything fails. **Settings › Updates** shows your server too.' },
      { say: "On your phone, open your server's address and log in. Today, the timer, your calendar, habits and the canvas, laid out for the phone. The terminal and the AI stay in this app.", target: SAVED, badge: 'ON YOUR PHONE', text: 'On your phone, open your server\'s address and **log in**: Today, the timer, calendar, habits and the canvas, laid out for the phone. The **terminal and AI** stay in this app.' },
    ],
  },
  // Owner, 2026-12-08 — Settings › Backups: see, make and load copies of the board.
  {
    id: 'backups',
    voicePending: true,
    desktopOnly: true,
    title: 'Backups',
    summary: 'See your copies, make one now, and load one',
    steps: [
      { say: "Settings, Backups, shows every copy of this board: one while you work, one a day for two weeks, one before every update, and the ones you make.", press: GEAR, target: BACKUPS, badge: 'BACKUPS', text: '**Settings › Backups** shows every copy of this board: one **while you work**, one **a day** for two weeks, one **before every update**, and the ones **you make**.' },
      { say: "Press Back up now: a copy of the board as it is right now.", press: GEAR, target: BACKUP_NOW, badge: 'PRESS', text: 'Press **Back up now**: a copy of the board as it is right now.', waitFor: { click: BACKUP_NOW }, hint: 'Waiting for Back up now…' },
      { say: "To go back, hold Load on a copy. The board as it is now is kept as a copy first, so you can always undo it. With your own server, its last fifty versions are listed too.", press: BACKUP_NOW, target: '[data-testid="settings-backups"]', badge: 'HOLD TO LOAD', text: 'To go back, **hold to load** a copy. The board as it is now is **kept as a copy first**, so you can always undo it. With your own server, its **last 50 versions** are listed too.' },
    ],
  },
  // Decision 69 — Connected services: other apps and screens read views of the board.
  // Settings stays open through the last steps: a press on something already
  // inside the open Settings never closes it.
  {
    id: 'services',
    voicePending: true,
    title: 'Connected services',
    summary: 'Let another app or an e-ink screen show your day, read-only',
    steps: [
      { say: "Settings, Connected services, lets other apps and screens show your day: an e-ink screen in the hall, Home Assistant, or a friend's own screen backend. They can only read, never change anything.", press: GEAR, target: SERVICES, badge: 'CONNECTED SERVICES', text: '**Settings › Connected services** lets other apps and screens show your day: an **e-ink screen** in the hall, **Home Assistant**, a friend’s own screen backend. They can **only read**, never change anything.' },
      { say: "Each app or screen gets its own key, one per row: what it reads, and when it last read. If it says off, your server needs one command first: copy it, run it on the server, and restart it.", press: GEAR, target: '[data-testid="settings-services"], [data-testid="services-off"]', badge: 'YOUR KEYS', text: 'Each app or screen gets its own **key**, one per row: **what it reads** and **when it last read**. If it says **OFF**, your server needs one command first: copy it, run it there, restart.' },
      { say: "Press New key.", press: GEAR, target: SERVICE_NEW, badge: 'PRESS', text: 'Press **New key**.', waitFor: { click: SERVICE_NEW }, hint: 'Waiting for New key…' },
      { say: "Name it after the screen, and tick what it may read: today, the week, or only the timer. It never reads notes, links, files or other boards.", press: SERVICE_NEW, target: '[data-testid="services-new-form"]', badge: 'NAME · WHAT IT READS', text: 'Name it after the screen and tick what it may read: **Today**, **Week** or only the **Timer**. It never reads notes, links, files or other boards.' },
      { say: "Make the key shows it once, with the address. Paste both into Terminus or your own backend. When it reads for the first time, the box says it works. Hold to delete a key any time, and it stops at once.", press: SERVICE_NEW, target: '[data-testid="services-make"]', badge: 'SHOWN ONCE', text: '**Make the key** shows it **once**, with the address: paste both into Terminus or your own backend. When it reads for the first time, the box says **it works**. **Hold to delete** a key any time and it stops at once.' },
    ],
  },
  {
    // Decision 76 — the Health window. Works connected or not: a step whose
    // part is missing (no views before connecting) rings the window instead;
    // the watch step rings the setup button before connecting (F45-F46).
    id: 'health',
    desktopOnly: true,
    voicePending: true,
    title: 'Health — your body while you work',
    summary: 'Your watch, your sessions, your nights',
    steps: [
      { say: "Health reads your Fitbit Air, or any watch on Google Health, and puts your heart rate next to your work sessions.", node: 'mother-health', target: HEALTH, badge: 'HEALTH', text: 'Health reads your **Fitbit Air** (or any watch on Google Health) and puts your **heart rate next to your work sessions**.' },
      { say: "Before you connect, this button walks you through it: every step on one list first, then one at a time, with a picture of each Google page and what to click. About five minutes, once. Your health data stays with you: on this computer, and on your own kernel zero server if you have one. Once connected, your watch and its settings live here.", node: 'mother-health', target: '[data-testid="health-connect"], [data-testid="health-device"]', badge: 'YOUR WATCH', text: 'Before you connect, this button **walks you through it**: every step first, then **one at a time with a picture** of each Google page. About **five minutes, once**. Your data **stays with you**: this computer, and your own KRNL0 server if you have one. Once connected, your watch lives here.' },
      { say: "Once connected, four views. Now follows the session you are in: the light on the watch shows your effort right now. Today shows how hard the day was on you. Patterns shows your calmest hours, your usual stretch without a break, and how sleep shows up in your work.", node: 'mother-health', target: '[data-testid="health-views"]', badge: 'FOUR VIEWS', text: 'Once connected, four views. **Now** follows the session you are in: the **light on the watch** shows your effort right now. **Today**: how hard the day was on you. **Patterns**: your calmest hours, your usual stretch without a break, how sleep shows up in your work.' },
      { say: "Each card answers one question. Click one and it opens over the window with the details.", node: 'mother-health', target: '[data-testid="health-stats"]', badge: 'CLICK A CARD', text: '**Each card answers one question.** Click one and it opens over the window with the details.' },
      { say: "The Coach view: what kernel zero has learned about your days, what it is trying now, and what came of each idea. It offers at most one idea a day, and checks on your own days whether it helped.", node: 'mother-health', target: '[data-testid="health-views"]', event: 'krnl:health-view-coach', badge: 'COACH', text: '**Coach**: what KRNL0 has **learned about your days**, what it is **trying**, and **what came of each idea**. At most **one idea a day**, checked on your own days.' },
      { say: "In Now, the ring beside the watch counts the time since your last real break. The box below says one thing: a break is due, an idea to try, or how did that block go, in one tap.", node: 'mother-health', target: '[data-testid="health-coachbox"]', event: 'krnl:health-view-now', badge: 'ONE THING', text: 'In **Now**, the **ring** beside the watch counts the time since your **last real break**. The box says **one thing**: a break is due, an idea to try, or **how did that block go**, in one tap.' },
      { say: "Live heart rate: in the same place, turn it on once, and while a session runs, kernel zero reads your watch every second over Bluetooth, straight from this computer. It lets go when you pause or stop.", node: 'mother-health', target: '[data-testid="health-device"]', badge: 'LIVE', text: '**Live heart rate**: set it up once here, and while a session runs KRNL0 reads your watch **every second over Bluetooth**, straight from this computer. It **lets go** when you pause or stop.' },
      { say: "The assistant can read a short summary of this, but it asks you once first. Once you're connected, you can change your answer here.", node: 'mother-health', target: '[data-testid="health-device"]', badge: 'ASSISTANT', text: 'The assistant can read **a short summary** of this, but **asks you once** first. Once connected, change your answer here.' },
      // health-server-sync F1-F27 (Decision 77): Health through the owner's own server.
      { say: "With your own kernel zero server, Health follows you: your other computers and your phone's browser show the same days, and it all works offline too. When your server can, this card also offers to let it keep reading your watch while this computer is off.", node: 'mother-health', target: '[data-testid="health-device"]', badge: 'YOUR SERVER', text: 'With your own **KRNL0 server**, Health **follows you**: your other computers and your **phone** show the same days, and it all **works offline**. When your server can, this card also offers to let it keep reading your watch **while this computer is off**.' },
    ],
  },
  {
    id: 'terminal',
    onlyIn: 'advanced',
    desktopOnly: true,
    title: 'Terminal & AI',
    summary: 'The krnl commands and Claude Code',
    steps: [
      { say: "The Terminal runs a real shell. Everything in the app can also be done with kernel commands. Try \"kernel help\"!", node: 'mother-term', target: TERM, badge: 'TERMINAL', text: 'The Terminal runs a real shell. **Everything in KRNL0** can also be done with **krnl** commands — try **krnl help**.' },
      { say: "Click me, the orb, to open my menu.", target: ORB, badge: 'CLICK', text: 'Click me — **the orb** — to open my menu.', waitFor: { click: ORB }, hint: 'Waiting for you to click the orb…' },
      { say: "\"Claude code\" starts Claude Code in the terminal, ready to work on your board. It runs without asking permission for each step.", target: '[data-testid="orb-claude-bypass"]', badge: 'CLAUDE CODE', text: '**claude code** starts Claude Code in the terminal, ready to work on your board. It runs **without asking permission** for each step.' },
    ],
  },
];

/** A step about the Terminal or the AI orb, which only the desktop app has. */
function needsDesktop(s: TourStep): boolean {
  const t = s.target ?? '';
  return s.node === 'mother-term' || t === TERM || t === ORB || t.includes('orb-') || JSON.stringify(s.waitFor ?? null).includes(ORB);
}

export function tourById(id: string): Tour | undefined {
  return TOURS.find((t) => t.id === id);
}
