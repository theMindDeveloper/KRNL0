// One glossary for every number the reads give (Decision 74, analytics-cli.md
// §2.5, F4, F5). `explain`, the envelope's `units` and the prompt's table come
// from here. Thresholds are imported from the constants the algorithms use, so
// they cannot drift. Pure.

import { LOAD_SCALE_BPM, MIN_COVERAGE, MIN_SESSION_MIN, MIN_STILL_MIN, BIN_MIN } from '../health/session';
import { STILL_MAX_STEPS, WALK_STEPS, SETTLE_MIN, MIN_BASELINE_MINUTES, MIN_BLOCK_MINUTES } from '../health/baseline';
import { BASELINE_NIGHTS, MIN_NIGHTS } from '../health/readiness';
import { MAX_FINDINGS } from '../health/insights';
import { BASELINE_DAYS } from '../health/engine';
import { COACH_PARAMS } from '../coach/params';

export type GlossaryArea = 'analytics' | 'health' | 'shared';

export interface GlossaryEntry {
  id: string;
  area: GlossaryArea;
  label: string;
  /** Unit as printed in `units` ("min", "count", "bpm", "share 0-1", …). */
  unit: string;
  /** What it means, one or two plain sentences. */
  means: string;
  /** How it is computed, in words. */
  how: string;
  /** Thresholds with their values (from the constants). */
  thresholds?: Record<string, number | string>;
  /** Where the data comes from. */
  store: string;
  caveats?: string;
  /** Other field names that carry this metric (same unit). */
  fields?: string[];
}

/** Load bands, the same words everywhere (owner, 2026-12-11: calm / steady / high / very high). */
export const LOAD_BANDS = { calm: 0, steady: 25, high: 50, veryHigh: 75 } as const;

const TIMELOG = 'time log (<board folder>/timelog/, folded with edits, retags and deletes)';
const BOARD = 'board.json';
const HEALTH = '<board folder>/health/ (stored on this computer only)';

export const GLOSSARY: readonly GlossaryEntry[] = [
  // ── time and dates ─────────────────────────────────────────────────────────
  { id: 'date', area: 'shared', label: 'Date', unit: 'YYYY-MM-DD local', means: 'A local calendar day in the system time zone.', how: 'The envelope range says which time zone.', store: '-' },
  { id: 'dow', area: 'shared', label: 'Weekday', unit: '0=Mon … 6=Sun', means: 'Day of the week, Monday first.', how: 'From the local date.', store: '-' },
  { id: 'hour', area: 'shared', label: 'Hour', unit: '0-23 local', means: 'Hour of the local day.', how: 'From the local time.', store: '-' },
  { id: 'month', area: 'shared', label: 'Month', unit: '1-12', means: 'Month of the year.', how: 'From the local date.', store: '-' },
  { id: 'days', area: 'shared', label: 'Days', unit: 'days', means: 'Number of days.', how: 'Counted inclusive.', store: '-', fields: ['activeDays', 'daysWithLog', 'emptyLogDays', 'daysWithHeartRate'] },
  { id: 'n', area: 'shared', label: 'n', unit: 'count', means: 'How many items (sessions, days) a number rests on.', how: 'Counted.', store: '-', caveats: 'Under about 8 per group a difference can be chance.' },
  { id: 'items', area: 'shared', label: 'Count of items', unit: 'count', means: 'How many of the things the field names: spans added by hand (manualSpans), tasks planned on a day (plannedTasks), tasks over their plan (overPlan).', how: 'Counted in range.', store: '-', fields: ['manualSpans', 'plannedTasks', 'overPlan', 'breaks'] },
  { id: 'share', area: 'shared', label: 'Share', unit: 'share 0-1', means: 'A part of a whole, 0 to 1.', how: 'Part divided by total.', store: '-', fields: ['plannedDoneShare', 'rate', 'coverage', 'efficiency'] },
  { id: 'deltaPct', area: 'shared', label: 'Change', unit: 'percent', means: 'Change against the period just before, in percent.', how: '(now − before) ÷ before × 100.', store: '-' },
  { id: 'offset', area: 'shared', label: 'Offset', unit: 'rows', means: 'Rows skipped before this page.', how: 'From --offset.', store: '-', fields: ['shown', 'total'] },

  // ── analytics ──────────────────────────────────────────────────────────────
  { id: 'focusMin', area: 'analytics', label: 'Focus', unit: 'min', means: 'Minutes of recorded work: timer work spans, tagged with a task or not.', how: 'Sum of work-span minutes; a span over midnight is split by the minutes on each day.', store: TIMELOG, caveats: 'Plans are what you meant to do; focus is what the timer recorded. Breaks are not focus.', fields: ['focusMinBefore', 'workMin', 'trackedMin', 'minutes', 'totalMin', 'longestSpanMin', 'medianSpanMin', 'focusMinToday'] },
  { id: 'breakMin', area: 'analytics', label: 'Breaks', unit: 'min', means: 'Minutes of recorded breaks.', how: 'Sum of break-span minutes, split at midnight.', store: TIMELOG },
  { id: 'sessions', area: 'analytics', label: 'Sessions', unit: 'count', means: 'Work spans that reached the timer\'s session length (a finished pomodoro or timer run).', how: 'Counted on the day the span ended.', store: TIMELOG, caveats: 'A span stopped early is focus but not a session.', fields: ['spans', 'sessionsToday', 'indexInDay'] },
  { id: 'tasksDone', area: 'analytics', label: 'Tasks done', unit: 'count', means: 'Tasks marked done, counted on the day they were done, deleted ones included.', how: 'From the completion ledger (one entry per finish).', store: `${BOARD} (completion ledger)`, fields: ['done', 'count', 'tasksOpen', 'tasksTotal', 'open', 'tasks', 'taskCount'] },
  { id: 'habitsDone', area: 'analytics', label: 'Habit ticks', unit: 'count', means: 'Habit check-ins (days a habit was ticked).', how: 'One per habit per day ticked; archived habits keep their history; routines are never ticked.', store: `${BOARD} (habit logs)`, caveats: 'A tick has a date and no time.', fields: ['habitCheckins', 'habitCount', 'habits'] },
  { id: 'habitsDue', area: 'analytics', label: 'Habits due', unit: 'count', means: 'Habit days due by the habit\'s schedule, rest days left out.', how: 'A daily habit is due every day, a weekday habit Monday to Friday, a weekly one on its days; a weekly target (N times a week) is counted per week, not per day.', store: BOARD, fields: ['due', 'missedCount'] },
  { id: 'habitDoneOnDue', area: 'analytics', label: 'Done on due days', unit: 'count', means: 'Check-ins on a day the habit was due; the completion rate is this over the days due.', how: 'A check-in on a day the schedule did not ask for counts in done but not here; for a weekly target (N times a week) every check-in counts.', store: BOARD, fields: ['doneOnDue'] },
  { id: 'streak', area: 'analytics', label: 'Streak', unit: 'days or weeks', means: 'Scheduled days (or weeks for a weekly target) in a row that were done, up to today.', how: 'The same rule as the Habit window: rest days and unscheduled days are stepped over; today counts once ticked.', store: BOARD, fields: ['best', 'current', 'longestHabitStreak'] },
  { id: 'plannedMin', area: 'analytics', label: 'Planned', unit: 'min', means: 'Minutes planned: a task\'s planned length, or plan blocks on the Calendar on that day.', how: 'Latest plan of each task; for finished tasks the length recorded when they were done.', store: `${TIMELOG} and ${BOARD}`, fields: ['plannedDoneMin'] },
  { id: 'ratio', area: 'analytics', label: 'Spent ÷ planned', unit: 'ratio', means: 'Tracked minutes divided by planned minutes for one task: 1.5 = it took half as long again as planned.', how: 'trackedMin ÷ plannedMin; 0 when nothing was planned.', store: TIMELOG },
  { id: 'accuracy', area: 'analytics', label: 'Estimate accuracy', unit: 'ratio', means: 'The median spent ÷ planned over the tasks with both a plan and tracked time.', how: 'Median of ratio; 0.9-1.1 counts as on target.', thresholds: { onTargetLow: 0.9, onTargetHigh: 1.1 }, store: TIMELOG, fields: ['medianRatio'] },
  { id: 'eventsMin', area: 'analytics', label: 'Event time', unit: 'min', means: 'Minutes of calendar events (routines and one-time events of this board; linked calendars only when asked).', how: 'Sum of event lengths on the day; skipped occurrences left out, moved ones at their new time.', store: BOARD, fields: ['eventsMinBefore', 'durationMin', 'lengthMin'] },
  { id: 'eventCount', area: 'analytics', label: 'Events', unit: 'count', means: 'Calendar events on the day.', how: 'Counted.', store: BOARD },
  { id: 'minSinceLastBreak', area: 'analytics', label: 'Since the last break', unit: 'min', means: 'Minutes of work since the last break or since the day\'s first span.', how: 'Work-span minutes between the last break (or a gap of 30 minutes or more) and this span\'s start.', thresholds: { gapCountsAsBreakMin: 30 }, store: TIMELOG },
  { id: 'tagShare', area: 'analytics', label: 'Tag share', unit: 'share 0-1', means: 'Share of focus minutes on this tag.', how: 'Tag minutes ÷ all focus minutes in range.', store: TIMELOG },
  { id: 'tag', area: 'analytics', label: 'Tag', unit: 'tag id', means: 'What kind of work: one rule for every read.', how: 'The todo item\'s tag, else the span\'s stored tag, else the finished task\'s, else the classifier on the task text, else "untagged".', store: `${BOARD} and ${TIMELOG}`, caveats: 'Auto tags come from the task text and can be wrong.' },

  // ── health ─────────────────────────────────────────────────────────────────
  { id: 'still', area: 'health', label: 'Still minute', unit: 'flag', means: 'A minute that counts for heart-rate load: measured, sitting still, settled after walking.', how: `Heart rate measured, at most ${STILL_MAX_STEPS} steps that minute, and no minute over ${WALK_STEPS} steps in the ${SETTLE_MIN} minutes before.`, thresholds: { stillMaxSteps: STILL_MAX_STEPS, walkSteps: WALK_STEPS, settleMin: SETTLE_MIN }, store: HEALTH, fields: ['stillMin', 'stillMinutes'] },
  { id: 'baseline', area: 'health', label: 'Calm baseline', unit: 'bpm', means: 'Your own heart rate sitting calmly, awake, not working.', how: `Median (spread = MAD × 1.4826) of still minutes outside work and sleep over the last ${BASELINE_DAYS} days, per 4-hour block when a block has ${MIN_BLOCK_MINUTES}+ minutes.`, thresholds: { baselineDays: BASELINE_DAYS, minBlockMinutes: MIN_BLOCK_MINUTES, minBaselineMinutes: MIN_BASELINE_MINUTES }, store: HEALTH, fields: ['baselineHr', 'centerHr', 'calmMinutes', 'spread'] },
  { id: 'elevation', area: 'health', label: 'Over calm', unit: 'bpm', means: 'How far a session\'s heart rate sat above your calm baseline.', how: 'Median still heart rate of the session minus the baseline for that time of day.', store: HEALTH, fields: ['peak', 'warmup', 'meanElevation', 'rise'] },
  { id: 'load', area: 'health', label: 'Load', unit: 'score 0-100', means: 'Physiological load: heart rate over your calm, on a 0-100 curve. Not stress, not a feeling.', how: `100 × (1 − e^(−bpm over calm ÷ ${LOAD_SCALE_BPM})): +5 bpm = 34, +10 = 57, +20 = 81.`, thresholds: { scaleBpm: LOAD_SCALE_BPM, steadyFrom: LOAD_BANDS.steady, highFrom: LOAD_BANDS.high, veryHighFrom: LOAD_BANDS.veryHigh }, store: HEALTH, caveats: 'Caffeine, heat, illness, posture and excitement raise heart rate too.', fields: ['meanLoad', 'readinessScore', 'score'] },
  { id: 'band', area: 'health', label: 'Load band', unit: 'word', means: 'The load in a word: calm, steady, high or very high.', how: `calm < ${LOAD_BANDS.steady} ≤ steady < ${LOAD_BANDS.high} ≤ high < ${LOAD_BANDS.veryHigh} ≤ very high.`, thresholds: { steadyFrom: LOAD_BANDS.steady, highFrom: LOAD_BANDS.high, veryHighFrom: LOAD_BANDS.veryHigh }, store: HEALTH },
  { id: 'drift', area: 'health', label: 'Drift', unit: 'bpm per 10 min', means: 'How fast heart rate climbs during a session.', how: 'Theil–Sen slope of still minutes, sessions of 20 minutes or more.', store: HEALTH, fields: ['meanDrift'] },
  { id: 'recovery', area: 'health', label: 'Recovery', unit: 'bpm', means: 'How far heart rate came down after you stopped.', how: 'Last 5 work minutes minus minutes 3-8 after, still minutes only.', store: HEALTH, fields: ['medianRecovery'] },
  { id: 'sessionCoverage', area: 'health', label: 'Coverage', unit: 'share 0-1', means: 'Share of a session\'s minutes with a still, measured heart rate.', how: `Still minutes ÷ minutes. Scored only from ${MIN_COVERAGE} and ${MIN_STILL_MIN} still minutes, sessions of ${MIN_SESSION_MIN}+ minutes, ${BIN_MIN}-minute bins.`, thresholds: { minCoverage: MIN_COVERAGE, minStillMin: MIN_STILL_MIN, minSessionMin: MIN_SESSION_MIN, binMin: BIN_MIN }, store: HEALTH, fields: ['workCoverage', 'abovePct', 'z'] },
  { id: 'readiness', area: 'health', label: 'Readiness', unit: 'word + score 0-100', means: 'How last night compares with your usual: recovered, normal, strained or unknown.', how: `Nightly HRV (log) 7-night mean against its band (mean ± 0.5 SD of the ${BASELINE_NIGHTS} nights before), resting heart rate against its median, sleep against your median. Unknown with fewer than ${MIN_NIGHTS} nights.`, thresholds: { baselineNights: BASELINE_NIGHTS, minNights: MIN_NIGHTS }, store: HEALTH },
  { id: 'napMinutes', area: 'health', label: 'Naps', unit: 'min', means: 'Minutes asleep in naps that ended on this day, beside the night.', how: 'Every sleep Google Health does not call the main one. Readiness does not use it.', store: HEALTH },
  { id: 'sleepMin', area: 'health', label: 'Sleep', unit: 'min', means: 'Minutes asleep in the night that ended on this day (the sleep before it).', how: 'Main sleep from Google Health.', store: HEALTH, fields: ['sleepMinBefore', 'minutesAsleep'] },
  { id: 'restingHrBpm', area: 'health', label: 'Resting heart rate', unit: 'bpm', means: 'Resting heart rate Google gives for the day.', how: 'From Google Health.', store: HEALTH, fields: ['restingHr', 'medianHr', 'medianHrBpm', 'hr'] },
  { id: 'hrvMs', area: 'health', label: 'HRV', unit: 'ms', means: 'Nightly heart-rate variability (RMSSD).', how: 'From Google Health; read only as part of readiness.', store: HEALTH, fields: ['hrv'] },
  { id: 'steps', area: 'health', label: 'Steps', unit: 'count', means: 'Steps counted.', how: 'Summed per minute from Google Health.', store: HEALTH },
  { id: 'scoredSessions', area: 'health', label: 'Scored sessions', unit: 'count', means: 'Sessions with enough still heart-rate minutes to get a load.', how: 'See coverage.', store: HEALTH, fields: ['scored', 'insufficient'] },
  { id: 'workMinutes', area: 'health', label: 'Minutes (health answers)', unit: 'min', means: 'Minutes in the health answers: heart-rate minutes stored, minutes worked, in your calmest hours, the longest stretch, slept and usual sleep, your usual stretch without a real break, the break rule, and the minute into a session where effort usually rises (at, climbAt).', how: 'Counted or taken as a median over the range.', store: HEALTH, fields: ['heartRateMinutes', 'workedMin', 'inBestMin', 'longestMin', 'sleptMin', 'usualMin', 'stretchMin', 'breakAfter', 'climbAt', 'at', 'meanFocusMin'] },
  { id: 'calmestHours', area: 'health', label: 'Calmest hours', unit: 'minutes of the day (0-1439)', means: 'The part of the day (from, to, in minutes after midnight) when your effort while working is usually lowest. Calm is not proof of good work: easy tasks are calm too.', how: 'Hours with the lowest median session load, from enough sessions.', store: HEALTH, fields: ['from', 'to'] },
  { id: 'sleepNeedH', area: 'health', label: 'Sleep you need', unit: 'hours', means: 'Hours of sleep from which the next day\'s work is no harder; never under 7.', how: 'Next-day load by sleep length, 5 days in each of 3 groups at least.', store: HEALTH },
  { id: 'hrvBand', area: 'health', label: 'HRV band', unit: 'ms', means: 'Nightly HRV: its 7-night average (avg7) and your usual band (bandLow to bandHigh).', how: 'Band = mean ± 0.5 SD of the log HRV of the nights before.', store: HEALTH, fields: ['avg7', 'bandLow', 'bandHigh'] },
  { id: 'readinessParts', area: 'health', label: 'Readiness parts', unit: 'hrv: ms · restingHr: bpm · sleep: min', means: 'The parts of a night\'s readiness: tonight\'s value, your median and the difference.', how: 'Each against its own last 28 nights.', store: HEALTH, fields: ['tonight', 'median', 'delta'] },
  { id: 'correlation', area: 'health', label: 'Correlation', unit: 'r -1..1, p 0-1', means: 'How two things move together in a finding (Spearman r) and how likely that is by chance (p).', how: 'Spearman rank correlation over the days with both values; p from the t-approximation.', store: HEALTH, fields: ['r', 'p'] },
  { id: 'medianSleepMin', area: 'health', label: 'Median night', unit: 'min', means: 'The median night that splits short from long nights in the sleep finding.', how: 'Median minutes asleep over the days compared.', store: HEALTH },
  { id: 'findingMean', area: 'health', label: 'Average after', unit: 'load 0-100 or min', means: 'In the sleep finding: the average next-day load (or focus minutes) after the short or the long nights.', how: 'Mean over those days.', store: HEALTH, fields: ['mean'] },
  // ── the study coach (Decision 75) ──
  { id: 'value', area: 'shared', label: 'Evidence value', unit: 'the unit beside it', means: 'A number a coach suggestion rests on; its own unit, n, range and the command that prints it again are beside it.', how: 'From the coach engine (src/shared/coach), on the same data as the reads.', store: `${TIMELOG}, ${BOARD}, ${HEALTH}` },
  { id: 'coachThresholds', area: 'shared', label: 'Coach thresholds', unit: 'see each (krnl coach explain)', means: 'Every threshold the study coach uses, each from the research or marked as a product default.', how: 'From COACH_PARAMS in src/shared/coach/params.ts; `krnl coach explain` prints each with its unit and source.', thresholds: Object.fromEntries(Object.entries(COACH_PARAMS).map(([k, p]) => [k, p.value])), store: 'docs/research/study-coach-science.md' },
  { id: 'findings', area: 'health', label: 'Findings', unit: 'list', means: 'Patterns between work and body, each with n, effect and confidence; never a cause.', how: `At most ${MAX_FINDINGS}, strongest first; each needs a minimum amount of data.`, thresholds: { maxFindings: MAX_FINDINGS }, store: HEALTH, fields: ['effect'] },
];

/** Topics that are not a single metric. */
export const TOPICS: Record<string, { title: string; lines: readonly string[] }> = {
  join: {
    title: 'How sources are joined',
    lines: [
      'A day is a local calendar day in the system time zone; weeks start on Monday.',
      'Spans come from one store, the time log, folded with edits, retags and deletes. Its span id is the same in the timer history and in Health (#id), so it is the join key.',
      'A span over midnight splits its minutes between the two days; it counts as one session on the day it ends.',
      'Health minutes are stored per UTC day and turned into local minutes before any join.',
      'A night belongs to the local date it ends on: the sleep before that day.',
      'Habit ticks have a date and no time: they join on the day only.',
      'A finished task joins at its completion time; a plan on the day and hours it was planned for (its latest plan).',
      'One tag rule for every read (see: explain tag).',
      'Every read covers the open board (its board.json and timelog/). Health belongs to the person and is the same whichever board is open.',
    ],
  },
  sources: {
    title: 'Which store each read uses',
    lines: [
      'Spans (focus, breaks, sessions, time per task and tag, hour and weekday patterns): the time log.',
      'Finished tasks: the completion ledger in board.json. Plans and deadlines: board.json and the time log\'s plan history.',
      'Habits and events (routines, one-time events): board.json. Linked calendars: only when a read names them.',
      'Health: <board folder>/health/, read only with the user\'s OK when an assistant asks.',
      'The older reads (analytics show, totals, streaks, summary) and the Analytics window use the timer history in board.json.',
    ],
  },
  hypotheses: {
    title: 'Patterns you find yourself',
    lines: [
      'A pattern you find in these rows is a hypothesis, not a fact.',
      'Give n (how many days or sessions it rests on). Under about 8 per group, or after looking at many columns, it can be chance: say so.',
      'Never claim a cause. Offer a small test instead ("try X for two weeks, then we look again").',
      'If the user\'s experience disagrees, believe the user.',
    ],
  },
};

const byField = new Map<string, GlossaryEntry>();
for (const e of GLOSSARY) {
  byField.set(e.id, e);
  for (const f of e.fields ?? []) if (!byField.has(f)) byField.set(f, e);
}

/** Unit of a field name, or undefined when the glossary does not know it. */
export function unitOf(field: string): string | undefined {
  return byField.get(field)?.unit;
}

export function entryOf(idOrField: string): GlossaryEntry | undefined {
  return byField.get(idOrField) ?? GLOSSARY.find((e) => e.id.toLowerCase() === idOrField.toLowerCase() || e.label.toLowerCase() === idOrField.toLowerCase());
}

/** Text lines for one entry (≤ 40 lines). */
export function entryLines(e: GlossaryEntry): string[] {
  const out = [`${e.label} (${e.id}) · unit: ${e.unit}`, `means: ${e.means}`, `how: ${e.how}`];
  if (e.thresholds) out.push(`thresholds: ${Object.entries(e.thresholds).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  out.push(`store: ${e.store}`);
  if (e.caveats) out.push(`careful: ${e.caveats}`);
  if (e.fields?.length) out.push(`also in fields: ${e.fields.join(', ')}`);
  return out;
}

/** Topic ids for an area (metrics of the area, shared ones, and the topics). */
export function topicsOf(area: 'analytics' | 'health'): { metrics: string[]; topics: string[] } {
  return {
    metrics: GLOSSARY.filter((e) => e.area === area || (e.area === 'shared' && area === 'analytics')).map((e) => e.id),
    topics: Object.keys(TOPICS),
  };
}
