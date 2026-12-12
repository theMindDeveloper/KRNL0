// Pure FSM commands for the AnalyticsNode. Mutations route through onCommand
// like every other node so undo/redo, board persistence, and replay work.

import type { AnalyticsCardId, AnalyticsConfig, AnalyticsEmphasis, AnalyticsMetric, AnalyticsState, AnalyticsView, ChapterId } from './types';
import { ANALYTICS_VIEWS, CHAPTER_IDS, CHAPTER_VIEWS } from './types';
import { VIEW_CHAPTER } from './guide';

export const analyticsSetView = (
  state: AnalyticsState,
  args: { view: AnalyticsView },
): AnalyticsState => {
  if (!ANALYTICS_VIEWS.includes(args.view)) return state;
  if (state.view === args.view) return state;
  // An older view name opens its chapter (Decision 78); the calendar view opens Rhythm on its year.
  return { ...state, view: args.view, chapter: VIEW_CHAPTER[args.view], ...(args.view === 'calendar' ? { rhythmView: 'year' as const } : {}) };
};

// ── Decision 78 — chapters, their views, Compare, the period, emphasis ──────

export const analyticsSetChapter = (state: AnalyticsState, args: { chapter: ChapterId }): AnalyticsState => {
  if (!CHAPTER_IDS.includes(args.chapter) || state.chapter === args.chapter) return state;
  return { ...state, chapter: args.chapter };
};

export const analyticsSetChapterView = (state: AnalyticsState, args: { chapter: ChapterId; view: string }): AnalyticsState => {
  if (args.chapter === 'rhythm' && (CHAPTER_VIEWS.rhythm as readonly string[]).includes(args.view)) return state.rhythmView === args.view ? state : { ...state, rhythmView: args.view as NonNullable<AnalyticsState['rhythmView']> };
  if (args.chapter === 'time' && (CHAPTER_VIEWS.time as readonly string[]).includes(args.view)) return state.timeView === args.view ? state : { ...state, timeView: args.view as NonNullable<AnalyticsState['timeView']> };
  if (args.chapter === 'plans' && (CHAPTER_VIEWS.plans as readonly string[]).includes(args.view)) return state.plansView === args.view ? state : { ...state, plansView: args.view as NonNullable<AnalyticsState['plansView']> };
  return state;
};

export const analyticsSetCompare = (state: AnalyticsState, args: { on: boolean }): AnalyticsState =>
  (state.compare ?? false) === args.on ? state : { ...state, compare: args.on };

/** Whole periods back from now; never into the future, at most five years back. */
export const analyticsSetOffset = (state: AnalyticsState, args: { offset: number }): AnalyticsState => {
  if (!Number.isFinite(args.offset)) return state;
  const offset = Math.max(0, Math.min(Math.floor(1825 / Math.max(1, state.rangeDays)), Math.round(args.offset)));
  return (state.offset ?? 0) === offset ? state : { ...state, offset };
};

export const analyticsSetEmphasis = (state: AnalyticsState, args: { emphasis: AnalyticsEmphasis | null }): AnalyticsState => {
  const next = args.emphasis === 'focus' || args.emphasis === 'tasks' ? args.emphasis : null;
  return (state.emphasis ?? null) === next ? state : { ...state, emphasis: next };
};

export const analyticsSetRangeDays = (
  state: AnalyticsState,
  args: { days: number },
): AnalyticsState => {
  if (!Number.isFinite(args.days)) return state;
  const days = Math.max(1, Math.min(365, Math.round(args.days)));
  if (days === state.rangeDays) return state;
  // A new range starts at now: an offset counted in the old range's periods means nothing in the new one.
  return { ...state, rangeDays: days, offset: 0 };
};

export const analyticsSetMetric = (
  state: AnalyticsState,
  args: { metric: AnalyticsMetric },
): AnalyticsState => {
  if (state.metric === args.metric) return state;
  return { ...state, metric: args.metric };
};

export const analyticsSetYear = (
  state: AnalyticsState,
  args: { year: number },
): AnalyticsState => {
  if (!Number.isFinite(args.year)) return state;
  const y = Math.round(args.year);
  if (y === state.year) return state;
  return { ...state, year: y };
};

export const analyticsSetSize = (
  state: AnalyticsState,
  _args: { width: number; height: number },
): AnalyticsState => {
  // 2026-05-18 (rev 3): AnalyticsNode is fixed at 540×540 in both canvas and
  // station mode now — resizing is a no-op. Kept registered so old keyboard
  // bindings / replay logs don't blow up, but the state is untouched.
  return state;
};

// ── Card curation (2026-05-18 overhaul) ────────────────────────────────────
// The user can hide cards they don't care about and pin the ones they want
// at the top of every view. State preserves insertion order on pin so the
// user's layout matches their selection sequence.

export const analyticsToggleCardHidden = (
  state: AnalyticsState,
  args: { cardId: AnalyticsCardId },
): AnalyticsState => {
  const hidden = state.hiddenCards ?? [];
  const isHidden = hidden.includes(args.cardId);
  const next = isHidden
    ? hidden.filter((id) => id !== args.cardId)
    : [...hidden, args.cardId];
  // Pinning + hiding are mutually exclusive — hiding a pinned card unpins it
  // so re-showing later doesn't surprise the user with a sticky-top reveal.
  const pinned = state.pinnedCards ?? [];
  const pinnedAfter = !isHidden
    ? pinned.filter((id) => id !== args.cardId)
    : pinned;
  return { ...state, hiddenCards: next, pinnedCards: pinnedAfter };
};

export const analyticsTogglePinCard = (
  state: AnalyticsState,
  args: { cardId: AnalyticsCardId },
): AnalyticsState => {
  const pinned = state.pinnedCards ?? [];
  const isPinned = pinned.includes(args.cardId);
  const next = isPinned
    ? pinned.filter((id) => id !== args.cardId)
    : [...pinned, args.cardId];
  // Pinning a hidden card un-hides it (you can't pin something you can't see).
  const hidden = state.hiddenCards ?? [];
  const hiddenAfter = !isPinned
    ? hidden.filter((id) => id !== args.cardId)
    : hidden;
  return { ...state, pinnedCards: next, hiddenCards: hiddenAfter };
};

export const analyticsSetSettingsOpen = (
  state: AnalyticsState,
  args: { open: boolean },
): AnalyticsState => {
  if (state.settingsOpen === args.open) return state;
  return { ...state, settingsOpen: args.open };
};

export const analyticsResetCardLayout = (
  state: AnalyticsState,
): AnalyticsState => ({
  ...state,
  hiddenCards: [],
  pinnedCards: [],
});

export type AnalyticsCommand =
  | 'analytics.setView'
  | 'analytics.setRangeDays'
  | 'analytics.setMetric'
  | 'analytics.setYear'
  | 'analytics.setSize'
  | 'analytics.toggleCardHidden'
  | 'analytics.togglePinCard'
  | 'analytics.setSettingsOpen'
  | 'analytics.resetCardLayout'
  | 'analytics.setChapter'
  | 'analytics.setChapterView'
  | 'analytics.setCompare'
  | 'analytics.setOffset'
  | 'analytics.setEmphasis';

export const ANALYTICS_COMMANDS: readonly AnalyticsCommand[] = [
  'analytics.setView',
  'analytics.setRangeDays',
  'analytics.setMetric',
  'analytics.setYear',
  'analytics.setSize',
  'analytics.toggleCardHidden',
  'analytics.togglePinCard',
  'analytics.setSettingsOpen',
  'analytics.resetCardLayout',
  'analytics.setChapter',
  'analytics.setChapterView',
  'analytics.setCompare',
  'analytics.setOffset',
  'analytics.setEmphasis',
] as const;

// Re-export configs for parity with other node modules.
export type { AnalyticsConfig };
