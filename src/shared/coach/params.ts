// Every threshold of the study coach in one place (study-coach NF6), each with
// where it comes from. "R" = docs/research/study-coach-science.md. The
// research calls its own numbers cautious starting values (R §4.1 rule 9).
// `krnl coach explain` prints this table; the analytics glossary registers it.

export interface Param {
  value: number;
  unit: string;
  source: string;
  what: string;
}

import { FORGOTTEN_MIN } from '../health/session';

const p = (value: number, unit: string, source: string, what: string): Param => ({ value, unit, source, what });

export const COACH_PARAMS = {
  // Clean history and blocks (F2, F3, F5)
  blockGapMin: p(3, 'min', 'product default', 'A pause shorter than this does not split a block'),
  stretchGapMin: p(5, 'min', 'R SC-03', 'A gap shorter than this does not end a stretch (no real break)'),
  forgottenTimerMin: p(FORGOTTEN_MIN, 'min', 'product default', 'A work span longer than this is a timer left running and is left out'),
  workingDayMin: p(30, 'min', 'product default', 'A working day has at least this much work'),
  stoppedEarlyShare: p(0.8, 'share', 'R SC-02', 'A block ending before this share of its length stopped early'),
  skippedBreakMin: p(2, 'min', 'R SC-02', 'A break shorter than this after a finished block was skipped'),
  watchStaleH: p(36, 'h', 'R §4.1 rule 7', 'Watch data older than this silences watch kinds'),
  brokenNightInBedMin: p(180, 'min', 'R SC-20', 'A night with less time in bed is a broken record'),
  // Quiet rules (F17 to F20)
  learningDays: p(14, 'days', 'R §4.1 rule 1', 'Working days before any proactive suggestion'),
  learningNights: p(14, 'nights', 'R §4.1 rule 1', 'Recorded nights before any watch suggestion'),
  cooldownDays: p(7, 'days', 'R §4.1 rule 3', 'The same suggestion rests this long after it was shown'),
  dismissLimit: p(3, 'times', 'R §4.1 rule 3', 'Dismissed this often, a suggestion is off for a month'),
  dismissOffDays: p(30, 'days', 'R §4.1 rule 3', 'How long three dismissals turn a suggestion off'),
  fadeIgnored: p(5, 'suggestions', 'R §5.6', 'Ignored in a row, the budget drops'),
  fadeEveryDays: p(3, 'days', 'R §5.6', 'While faded: one suggestion every this many days'),
  fadeForDays: p(14, 'days', 'R §5.6', 'How long the fade lasts'),
  quietBeforeSleepMin: p(30, 'min', 'R §5.6', 'Quiet from this long before your usual sleep start'),
  quietAfterWorkMin: p(30, 'min', 'R §5.6', 'Without a watch: quiet from this long after your usual last work'),
  quietUntilHour: p(5, 'h', 'product default', 'Quiet hours end at this hour if the app was not opened before'),
  // Confidence (F18a)
  permutations: p(2000, 'shuffles', 'R §6.3', 'Shuffles of a permutation test'),
  highP: p(0.01, 'p', 'product default (R §5.7: only high is proactive)', 'A comparison is high confidence below this p'),
  mediumP: p(0.05, 'p', 'product default', 'A comparison is medium confidence below this p'),
  // SC-03 a break after a long stretch
  sc03StretchMin: p(90, 'min', 'R SC-03 (computed by health breakRuleOf)', 'Continuous work before the nudge'),
  sc03ShortStretchMin: p(60, 'min', 'R SC-03 (computed by health breakRuleOf)', 'The nudge for people whose usual stretch is short'),
  sc03ShortUsualMin: p(40, 'min', 'R SC-03', 'A usual stretch under this is short'),
  sc03CapMin: p(120, 'min', 'R SC-03', 'Never later than this'),
  sc03UsualDays: p(10, 'working days', 'R SC-03', 'History for your usual stretch'),
  sc03EffortHigh: p(50, 'load', 'R SC-03 (effort clause)', 'Effort at or above this adds the effort clause'),
  sc03EffortFreshMin: p(10, 'min', 'product default', 'Live effort older than this is not used'),
  sc03HoldBack: p(1 / 3, 'share', 'R §7.2.3', 'Share of eligible moments held back to check the nudge helps'),
  // SC-12 tasks take longer than you plan
  sc12Tasks: p(10, 'tasks', 'R SC-12', 'Planned and completed tasks needed'),
  sc12PerTag: p(6, 'tasks', 'R SC-12', 'Tasks of one tag for a ratio of its own'),
  sc12Over: p(1.3, '×', 'R SC-12', 'Median actual / planned at or above this'),
  sc12Under: p(0.7, '×', 'R SC-12', 'Median actual / planned at or below this'),
  sc12Untimed: p(0.3, 'share', 'R SC-12', 'A task with less recorded time than this share of its plan was not timed'),
  // SC-14 too much planned today
  sc14Factor: p(1.3, '×', 'R SC-14', 'Planned work above this times your usual'),
  sc14HistoryDays: p(21, 'days', 'R SC-14', 'History of working days'),
  sc14LatestHour: p(15, 'h', 'R SC-14', 'Too late to replan after this hour'),
  sc14MinSimilarDays: p(5, 'days', 'product default', 'Days with similar calendar load needed'),
  // SC-50 a habit without a cue
  sc50Days: p(21, 'days', 'R SC-50', 'Days since the habit was made, and the window looked at'),
  sc50Share: p(0.5, 'share', 'R SC-50', 'Done on fewer scheduled days than this'),
  // SC-41 / SC-40 rest
  sc41Days: p(14, 'days', 'R SC-41', 'Days in a row with work'),
  sc41DayMin: p(120, 'min', 'R SC-41', 'Work that makes a day count'),
  sc41HistoryDays: p(21, 'days', 'R SC-41', 'History'),
  sc40Factor: p(1.4, '×', 'R SC-40', 'Last 7 days against your 8-week median'),
  sc40MinHours: p(45, 'h', 'R SC-40', 'And at least this many hours'),
  sc40LongDayH: p(10, 'h', 'R SC-40', 'A long day'),
  sc40LongDays: p(3, 'days', 'R SC-40', 'Long days in a week'),
  sc40HistoryDays: p(28, 'days', 'R SC-40', 'History'),
  // SC-23 late-night work
  sc23Nights: p(3, 'nights', 'R SC-23', 'Late nights in the last 7 days'),
  sc23BeforeSleepMin: p(45, 'min', 'R SC-23', 'Work ending this close to your usual sleep start is late'),
  sc23HistoryDays: p(14, 'days', 'R SC-23', 'History'),
  sc23ClauseNights: p(6, 'nights', 'R SC-23', 'Late and other nights needed for the sleep clause'),
  sc23ClauseMin: p(30, 'min', 'R SC-23', 'Sleep difference the clause needs'),
  sc23LateSleepStartH: p(2, 'h', 'R SC-23', 'A usual sleep start after this hour makes lateness not the issue'),
  // SC-20 a short night
  sc20ShortMin: p(360, 'min', 'R SC-20', 'A night under this is short'),
  sc20UnderMedianMin: p(75, 'min', 'R SC-20', 'Or this far under your median'),
  sc20AndUnderMin: p(420, 'min', 'R SC-20', 'And under 7 h'),
  sc20HoldBack: p(0.5, 'share', 'R §7.2.2', 'Share of eligible days held back to check it helps'),
  sc20ShorterShare: p(2 / 3, 'share', 'product default', 'Shorter blocks for the day: this share of your setting'),
  sc20ShorterMin: p(20, 'min', 'product default', 'But never shorter than this'),
  // SC-21 a short week
  sc21Under: p(420, 'min', 'R SC-21', 'A night under 7 h'),
  sc21Nights: p(5, 'nights', 'R SC-21', 'Short nights in the last 7'),
  sc21MeanMin: p(405, 'min', 'R SC-21', '7-night mean under 6 h 45'),
  sc21Recorded: p(5, 'nights', 'R SC-21', 'Recorded nights of the last 7 needed'),
  // SC-10 hard work in your good hours
  sc10Blocks: p(20, 'blocks', 'R SC-10', 'Blocks in each compared window'),
  sc10Points: p(15, 'points', 'R SC-10', 'Finished share difference'),
  sc10HistoryDays: p(28, 'days', 'R SC-10', 'History'),
  // SC-02 another block length
  sc02Blocks: p(20, 'blocks', 'R SC-02', 'Blocks at the current length'),
  sc02StoppedShare: p(0.4, 'share', 'R SC-02', 'Stopped early this often: try shorter'),
  sc02FinishedShare: p(0.85, 'share', 'R SC-02', 'Finished this often: try longer'),
  sc02SkippedShare: p(0.5, 'share', 'R SC-02', '…and the break skipped this often'),
  sc02ChangedDays: p(14, 'days', 'R SC-02', 'Silent this long after the length changed'),
  sc02StepMin: p(10, 'min', 'product default', 'The step tried'),
  sc02WeekDays: p(7, 'days', 'R §7.2.1', 'Length of one week of an ABAB experiment'),
  // Checks (F24 to F27)
  bootstrap: p(2000, 'resamples', 'R §7.4', 'Bootstrap resamples'),
  exactMaxUnits: p(20, 'units', 'product default', 'At or below this many units, an exact permutation'),
  beforeAfterDays: p(21, 'days', 'R §7.2.4', 'Each side of a before / after check'),
  minPerArm: p(10, 'units', 'R §7.2.2', 'Units per arm before a verdict'),
  quietAfterUnclearDays: p(90, 'days', 'R §7.4', 'A suggestion that made no clear difference rests this long'),
  practicalFocusMin: p(15, 'min/day', 'product default', 'Focus minutes a day worth calling a difference'),
  practicalShare: p(0.1, 'share', 'R §6.3', 'Finished share worth calling a difference'),
  practicalSleepMin: p(30, 'min', 'R §6.3', 'Sleep worth calling a difference'),
  practicalRatio: p(0.15, 'ratio', 'product default', 'Plan error worth calling a difference'),
} as const satisfies Record<string, Param>;

export type CoachParamId = keyof typeof COACH_PARAMS;
export const P = <K extends CoachParamId>(k: K): number => COACH_PARAMS[k].value;
