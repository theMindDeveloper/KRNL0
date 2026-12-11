// Everything the kinds read, built once per run, and your usual values
// (study-coach F6). Pure.

import { addDaysYMD } from '../ymd';
import { breakRuleOf } from '../health/meaning';
import { buildBlocks, buildDays, buildStretches, cleanWork, isWorkingDay, minuteOfDay, ymdOf, type Block, type DayRow, type Stretch } from './days';
import { foldCoachLog, type CoachState } from './log';
import { P } from './params';
import { medianOf } from './stats';
import type { CoachBaseline, CoachEffort, CoachInput, CoachNight, CoachSpan } from './types';

export interface Usual {
  stretchMin: number | null; stretchN: number;
  /** Time on task before a real break is due (health breakRuleOf, research SC-03). */
  breakAfter: number;
  blocksPerDay: number | null; blocksN: number;
  weeklyHours: number | null;
  lastWorkEndMin: number | null;
  sleepMin: number | null; sleepN: number;
  /** Minutes after midnight of the evening (may pass 1440). */
  sleepStartMin: number | null;
  planRatio: number | null; planN: number;
  finishedShare: number | null; finishedN: number;
}

export interface Ctx {
  input: CoachInput;
  now: number;
  today: string;
  work: CoachSpan[];
  blocks: Block[];
  stretches: Stretch[];
  days: Map<string, DayRow>;
  state: CoachState;
  /** Null when there is no watch, or health is withheld from this reader. */
  nights: CoachNight[] | null;
  effort: readonly CoachEffort[] | null;
  liveEffort: { load: number; ageMin: number } | null;
  watchStale: boolean;
  usual: Usual;
  /** Past working days (before today), newest first. */
  workingDays: string[];
}

/** Evening minute for a sleep start (an 00:30 start is 1470). */
export const eveningMinute = (ms: number): number => { const m = minuteOfDay(ms); return m < 12 * 60 ? m + 1440 : m; };

export function buildCtx(input: CoachInput): Ctx {
  const now = input.now;
  const today = ymdOf(now);
  const withheld = input.health === 'withheld';
  const state = foldCoachLog(input.log);
  const work = cleanWork(input.spans);
  const blocks = buildBlocks(work, input.events, input.log);
  const stretches = buildStretches(work);
  const days = buildDays(work, blocks, stretches);
  const nights = withheld || !input.nights ? null : [...input.nights].sort((a, b) => a.date.localeCompare(b.date));
  const workingDays = [...days.values()].filter((r) => r.day < today && isWorkingDay(r)).map((r) => r.day).sort().reverse();

  const lastN = (n: number): DayRow[] => workingDays.slice(0, n).map((d) => days.get(d)!);
  // Your usual stretch and when a break is due: the Health window's rule, on the last 10 working days (one rule, one answer).
  const recentDays = new Set(workingDays.slice(0, P('sc03UsualDays')));
  const recentSpans = work.filter((s) => recentDays.has(ymdOf(s.start))).map((s) => ({ id: s.id, start: new Date(s.start).toISOString(), end: new Date(s.end).toISOString() }));
  const rule = breakRuleOf(recentSpans);
  const stretchN = lastN(P('sc03UsualDays')).reduce((a, r) => a + r.stretches.filter((s) => s.minutes >= 10).length, 0);
  const since28 = addDaysYMD(today, -28);
  const recent = workingDays.filter((d) => d >= since28).map((d) => days.get(d)!);
  const weekly: number[] = [];
  for (let w = 0; w < 8; w++) {
    let sum = 0;
    for (let i = 1 + w * 7; i <= 7 + w * 7; i++) sum += days.get(addDaysYMD(today, -i))?.workMin ?? 0;
    weekly.push(sum / 60);
  }
  const ends = lastN(14).map((r) => (r.lastWorkEnd! - new Date(r.day + 'T00:00:00').getTime()) / 60_000);
  const lastNights = nights ? nights.filter((n) => n.date < today || n.date === today).slice(-14) : [];
  const timed = [...input.tasksDone].filter((t) => t.plannedMin > 0 && t.actualMin >= P('sc12Untimed') * t.plannedMin).sort((a, b) => b.completedAt - a.completedAt).slice(0, P('sc12Tasks'));
  const fin = blocks.filter((b) => b.day >= since28 && b.finished !== null);
  const usual: Usual = {
    stretchMin: rule.stretchMin, stretchN, breakAfter: Math.min(P('sc03CapMin'), rule.breakAfter),
    blocksPerDay: recent.length ? medianOf(recent.map((r) => r.blocks.length)) : null, blocksN: recent.length,
    weeklyHours: workingDays.length ? medianOf(weekly) : null,
    lastWorkEndMin: ends.length ? medianOf(ends) : null,
    sleepMin: lastNights.length ? medianOf(lastNights.map((n) => n.minutesAsleep)) : null, sleepN: lastNights.length,
    sleepStartMin: lastNights.length ? medianOf(lastNights.map((n) => eveningMinute(n.start))) : null,
    planRatio: timed.length ? medianOf(timed.map((t) => t.actualMin / t.plannedMin)) : null, planN: timed.length,
    finishedShare: fin.length ? fin.filter((b) => b.finished).length / fin.length : null, finishedN: fin.length,
  };
  const live = withheld ? null : input.liveEffort;
  return {
    input, now, today, work, blocks, stretches, days, state, nights,
    effort: withheld ? null : input.effort,
    liveEffort: live,
    watchStale: input.watchDataAt === null || (now - input.watchDataAt) / 3_600_000 > P('watchStaleH'),
    usual, workingDays,
  };
}

export function baselinesOf(c: Ctx): CoachBaseline[] {
  const u = c.usual;
  const out: CoachBaseline[] = [];
  const add = (id: string, label: string, value: number | null, unit: string, n: number, window: string, usesHealth = false, round = 0): void => {
    if (value === null || !Number.isFinite(value)) return;
    const f = 10 ** round;
    out.push({ id, label, value: Math.round(value * f) / f, unit, n, window, usesHealth });
  };
  add('usualStretchMin', 'Usual stretch without a break', u.stretchMin, 'min', u.stretchN, `${P('sc03UsualDays')} working days`);
  add('blocksPerDay', 'Blocks on a working day', u.blocksPerDay, 'blocks', u.blocksN, '4 weeks', false, 1);
  add('weeklyHours', 'Hours of work a week', u.weeklyHours, 'h', 8, '8 weeks', false, 1);
  add('lastWorkEnd', 'Usual end of work', u.lastWorkEndMin, 'min after midnight', Math.min(14, c.workingDays.length), '14 working days');
  add('finishedShare', 'Blocks that ran their course', u.finishedShare, 'share', u.finishedN, '4 weeks', false, 2);
  add('planRatio', 'Time taken against time planned', u.planRatio, '×', u.planN, `last ${P('sc12Tasks')} planned tasks`, false, 2);
  add('sleepMin', 'Usual sleep', u.sleepMin, 'min', u.sleepN, '14 nights', true);
  add('sleepStart', 'Usual sleep start', u.sleepStartMin, 'min after midnight', u.sleepN, '14 nights', true);
  return out;
}
