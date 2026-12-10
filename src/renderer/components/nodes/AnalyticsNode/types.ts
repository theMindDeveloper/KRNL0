// Issue #134 — AnalyticsNode state contract.
//
// The node is a free-floating child (not a mother). It owns view-state only
// — the underlying numbers come from the analytics engine, which reads from
// the board store. Persisting state.rangeDays / state.view lets a saved
// board reopen the dashboard at the user's last setting.

export type AnalyticsView =
  | 'overview'   // totals + activity strip + dow + hour
  | 'calendar'   // year heatmap
  | 'patterns'   // dow + hour + month
  | 'insights'   // multivariate (scatter, donut, correlations) — added 2026-05-18
  | 'estimates'  // plan vs actual: estimate vs tracked per task / day
  | 'time'       // ADR 0016 — where the time went, by tag
  | 'sources';   // raw event stream by source

export const ANALYTICS_VIEWS: readonly AnalyticsView[] = [
  'overview',
  'calendar',
  'patterns',
  'insights',
  'estimates',
  'time',
  'sources',
] as const;

export type AnalyticsMetric = 'taskCount' | 'habitCount' | 'focusMin' | 'sessions';

// Decision 73 — five chapters, each one question with one picture.
export type ChapterId = 'overview' | 'rhythm' | 'time' | 'plans' | 'habits';
export const CHAPTER_IDS: readonly ChapterId[] = ['overview', 'rhythm', 'time', 'plans', 'habits'] as const;
/** Each chapter's own views (the switch in its title row). */
export const CHAPTER_VIEWS = {
  rhythm: ['week', 'year', 'spread'],
  time: ['river', 'log'],
  plans: ['tasks', 'days'],
} as const;
export type RhythmView = (typeof CHAPTER_VIEWS.rhythm)[number];
export type TimeView = (typeof CHAPTER_VIEWS.time)[number];
export type PlansView = (typeof CHAPTER_VIEWS.plans)[number];
/** The measure brought forward on the Overview (the others step back). */
export type AnalyticsEmphasis = 'focus' | 'tasks';

// Stable IDs for every chart card the node may render. Persisted in
// state.hiddenCards (per-card visibility) and state.pinnedCards (ordering /
// emphasis), so the dashboard remembers the user's curation across reloads.
// Renaming an ID is a migration — keep them stable.
export type AnalyticsCardId =
  // overview
  | 'overview.kpis'
  | 'overview.totals'
  | 'overview.activity'
  | 'overview.dowHour'
  | 'overview.dow'
  | 'overview.hour'
  // calendar
  | 'calendar.heatmap'
  // patterns
  | 'patterns.dow'
  | 'patterns.hour'
  | 'patterns.month'
  | 'patterns.cumulative'
  // insights (multivariate)
  | 'insights.radar'
  | 'insights.donutSessionsByDay'
  | 'insights.donutSources'
  | 'insights.scatterTasksFocus'
  | 'insights.scatterHabitFocus'
  | 'insights.stacked'
  | 'insights.histogramFocus'
  | 'insights.histogramTasks'
  // estimates (plan vs actual)
  | 'estimates.kpis'
  | 'estimates.perTask'
  | 'estimates.daily'
  | 'estimates.mix'
  // time (ADR 0016 — by tag)
  | 'time.donut'
  | 'time.list'
  | 'time.daily'
  // #207 — durable time log: tasks × days
  | 'time.log'
  // sources
  | 'sources.list'
  | 'sources.streaks';

export const ANALYTICS_CARD_LABELS: Record<AnalyticsCardId, string> = {
  // Decision 72 — the names the charts carry on their pages.
  'overview.kpis':                'KPI tiles',
  'overview.totals':              'Best day, hour and streak',
  'overview.activity':            'Your days',
  'overview.dowHour':             'Each weekday, hour by hour',
  'overview.dow':                 'Tasks done by weekday',
  'overview.hour':                'Tasks done by hour',
  'calendar.heatmap':             'Your year, day by day',
  'patterns.dow':                 'Weekday pattern',
  'patterns.hour':                'Hour pattern',
  'patterns.month':               'Each month',
  'patterns.cumulative':          'Your best days',
  'insights.radar':               'Now and the period before',
  'insights.donutSessionsByDay':  'Focus by weekday',
  'insights.donutSources':        'Where your activity came from',
  'insights.scatterTasksFocus':   'Focus a day, by tasks done',
  'insights.scatterHabitFocus':   'Habits × focus',
  'insights.stacked':             'Focus at a time',
  'insights.histogramFocus':      'How your days spread',
  'insights.histogramTasks':      'How many tasks you finish in a day',
  'estimates.kpis':               'Planned vs spent: the figures',
  'estimates.perTask':            'Each task, planned and spent',
  'estimates.daily':              'Each day, planned and worked',
  'estimates.mix':                'Where the time went',
  'time.donut':                   'Your top tag',
  'time.list':                    'Where your time flows',
  'time.log':                     'Each task, day by day',
  'time.daily':                   'Each day, by tag',
  'sources.list':                 'Every day of each habit',
  'sources.streaks':              'Habits by weekday',
};

export interface AnalyticsState {
  view: AnalyticsView;
  /** Lookback window for day-bucket charts. */
  rangeDays: number;
  /** Metric for ActivityStrip + CalendarHeatmap. */
  metric: AnalyticsMetric;
  /** Year for the byMonth chart. Defaults to the current year on render. */
  year?: number;
  /** Persisted size (NodeResizer). */
  width?: number;
  height?: number;
  /** Cards the user has hidden via the settings gear. Stable IDs. */
  hiddenCards?: readonly AnalyticsCardId[];
  /** Cards the user has pinned (sorted to top of their view). Order matters. */
  pinnedCards?: readonly AnalyticsCardId[];
  /** When true, every ChartCard reveals its hide/pin toggles in-place so the
   *  user can curate without a separate modal. */
  settingsOpen?: boolean;
  /** Decision 73 — the chapter shown. Absent: the one `view` maps to. */
  chapter?: ChapterId;
  rhythmView?: RhythmView;
  timeView?: TimeView;
  plansView?: PlansView;
  /** Draw the period before as outlines behind the day columns. */
  compare?: boolean;
  /** Whole periods back from now (0 = the latest). */
  offset?: number;
  emphasis?: AnalyticsEmphasis | null;
}

export interface AnalyticsConfig {
  /** Reserved — sources opt-out lives here in v1.1 once we add per-source
   *  toggles. v1 has no config. */
  enabledSources?: readonly string[];
}

export const defaultAnalyticsState = (): AnalyticsState => ({
  view: 'overview',
  rangeDays: 30,
  metric: 'taskCount',
  // 2026-05-18 (rev 3): node is fixed-size (matches the mother box) and
  // scrolls internally — width/height are no longer mutated, but kept in the
  // type for backwards compat with previously persisted boards.
  width: 540,
  height: 540,
  hiddenCards: [],
  pinnedCards: [],
  settingsOpen: false,
});

export const defaultAnalyticsConfig = (): AnalyticsConfig => ({});
