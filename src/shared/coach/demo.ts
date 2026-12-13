// Example data for the coach (the dev preview and render checks): six weeks of
// blocks that finish more often before noon, tasks that run a third over plan,
// a habit given a time nine days ago, a block-length experiment in its second
// week, and a few past ideas with what came of them. Seeded: the same every run. Pure.

import { addDaysYMD, localYMD } from '../ymd';
import { makeCoachEvent } from './log';
import { seeded } from './stats';
import type { CoachHabit, CoachInput, CoachLogEvent, CoachMoment, CoachNight, CoachSpan, CoachTaskDone } from './types';

const MIN = 60_000;

export function demoCoachInput(o: { now: number; moment: CoachMoment; running: CoachInput['running']; withNights: boolean }): CoachInput {
  const r = seeded('coach-demo');
  const today = localYMD(new Date(o.now));
  const at = (daysAgo: number, h: number, m = 0): number => { const d = new Date(o.now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo, h, m).getTime(); };
  const spans: CoachSpan[] = [];
  let n = 0;
  for (let d = 42; d >= 1; d--) {
    if (new Date(at(d, 12)).getDay() === 0) continue; // Sundays off
    const len = d <= 9 && d > 2 ? 35 : 25; // the experiment's B week sets 35
    for (const [h, m, pFinish] of [[9, 0, 0.9], [9, 35, 0.85], [10, 20, 0.8], [14, 0, 0.55], [15, 0, 0.5]] as const) {
      const finished = r() < pFinish;
      const worked = finished ? len + (r() < 0.55 ? 6 : 0) : Math.round(len * (0.4 + r() * 0.3));
      const s = at(d, h, m);
      spans.push({ id: `d${n++}`, kind: 'work', start: s, end: s + worked * MIN, tag: h < 12 ? 'writing' : 'study', taskId: null, label: h < 12 ? 'Thesis chapter' : 'Exam practice', manual: false, targetMin: len, completed: finished });
    }
  }
  const tasksDone: CoachTaskDone[] = Array.from({ length: 14 }, (_, i) => ({ taskId: `t${i}`, tag: 'writing', plannedMin: 30, actualMin: 36 + Math.round(r() * 10), completedAt: at(i * 2 + 1, 17) }));
  const dates = Array.from({ length: 42 }, (_, i) => addDaysYMD(today, -i - 1));
  const habit: CoachHabit = {
    id: 'read', name: 'Read 20 pages', createdAt: new Date(at(60, 8)).toISOString(), hasTime: true, perWeek: null, archived: false, daysArg: '--daily',
    scheduled: dates, log: dates.filter((d, i) => (i < 9 ? i % 7 !== 2 && i % 7 !== 5 : i % 7 === 1 || i % 7 === 4)),
  };
  const stretch: CoachHabit = {
    id: 'stretch', name: 'Stretch for 10 minutes', createdAt: new Date(at(50, 8)).toISOString(), hasTime: false, perWeek: null, archived: false, daysArg: '--daily',
    scheduled: dates, log: dates.filter((_, i) => i % 9 === 3),
  };
  const nights: CoachNight[] | null = o.withNights ? Array.from({ length: 30 }, (_, i) => {
    const end = at(i, 7, 10); const m = i % 4 === 1 ? 375 + Math.round(r() * 20) : 445 + Math.round(r() * 30);
    return { date: localYMD(new Date(end)), start: end - (m + 25) * MIN, end, minutesAsleep: m, minutesInBed: m + 25 };
  }) : null;

  const ev = (p: Parameters<typeof makeCoachEvent>[0], t: number): CoachLogEvent => makeCoachEvent(p, t);
  const startDay = addDaysYMD(today, -9);
  const log: CoachLogEvent[] = [
    ev({ type: 'config.seen', sessionMin: 25, shortBreakMin: 5, mode: 'pomodoro' }, at(60, 8)),
    ev({ type: 'shown', suggestionId: `SC-10:morning:${addDaysYMD(today, -37)}`, kind: 'SC-10', subject: 'morning', usesHealth: false, text: 'Hardest task before noon', proactive: true }, at(37, 8)),
    ev({ type: 'acted', suggestionId: `SC-10:morning:${addDaysYMD(today, -37)}`, kind: 'SC-10', subject: 'morning', action: 'tried', usesHealth: false }, at(37, 8, 1)),
    ev({ type: 'verdict', checkId: `ba:SC-10:morning:${addDaysYMD(today, -37)}`, kind: 'SC-10', subject: 'morning', result: 'unclear', words: 'Blocks finished: +4 points after you tried it. No clear difference yet.', effect: 0.04, interval: [-0.05, 0.12], unit: 'share', usesHealth: false }, at(16, 8)),
    ev({ type: 'shown', suggestionId: `SC-03:nudge:${addDaysYMD(today, -30)}`, kind: 'SC-03', subject: 'nudge', usesHealth: false, text: 'A break nudge after long stretches', proactive: true }, at(30, 11)),
    ev({ type: 'acted', suggestionId: `SC-03:nudge:${addDaysYMD(today, -30)}`, kind: 'SC-03', subject: 'nudge', action: 'tried', usesHealth: false }, at(30, 11, 1)),
    ev({ type: 'verdict', checkId: 'hb:SC-03', kind: 'SC-03', subject: 'nudge', result: 'helped', words: 'After a nudge you took a break about 20 minutes sooner than when it was held back (12 and 12 times).', effect: -20, interval: [-31, -8], unit: 'min', usesHealth: false }, at(6, 9)),
    ev({ type: 'shown', suggestionId: `SC-12:writing:${addDaysYMD(today, -24)}`, kind: 'SC-12', subject: 'writing', usesHealth: false, text: 'Plan 40 minutes for writing tasks', proactive: true }, at(24, 9)),
    ev({ type: 'acted', suggestionId: `SC-12:writing:${addDaysYMD(today, -24)}`, kind: 'SC-12', subject: 'writing', action: 'tried', usesHealth: false }, at(24, 9, 1)),
    ev({ type: 'verdict', checkId: `ba:SC-12:writing:${addDaysYMD(today, -24)}`, kind: 'SC-12', subject: 'writing', result: 'helped', words: 'Plan error: −18 % after you tried it (12 against 14 before). Looks like it helped.', effect: -0.18, interval: [-0.3, -0.06], unit: 'ratio', usesHealth: false }, at(3, 9)),
    ev({ type: 'shown', suggestionId: `SC-41:rest:${addDaysYMD(today, -18)}`, kind: 'SC-41', subject: 'rest', usesHealth: false, text: 'A day off after 14 days of work', proactive: true }, at(18, 8)),
    ev({ type: 'acted', suggestionId: `SC-41:rest:${addDaysYMD(today, -18)}`, kind: 'SC-41', subject: 'rest', action: 'notNow', usesHealth: false }, at(18, 8, 2)),
    ev({ type: 'shown', suggestionId: `SC-02:longer:25:${addDaysYMD(today, -10)}`, kind: 'SC-02', subject: 'longer:25', usesHealth: false, text: '35-minute blocks for four weeks', proactive: true }, at(10, 10)),
    ev({ type: 'acted', suggestionId: `SC-02:longer:25:${addDaysYMD(today, -10)}`, kind: 'SC-02', subject: 'longer:25', action: 'tried', usesHealth: false }, at(10, 10, 1)),
    ev({ type: 'experiment.started', experimentId: 'xdemo', kind: 'SC-02', a: 25, b: 35, startDay, order: ['b', 'a', 'b', 'a'], weekDays: 7 }, at(9, 7)),
    ev({ type: 'experiment.switch', experimentId: 'xdemo', arm: 'b', value: 35 }, at(9, 7, 1)),
    ev({ type: 'experiment.switch', experimentId: 'xdemo', arm: 'a', value: 25 }, at(2, 7, 1)),
    ev({ type: 'shown', suggestionId: `SC-50:read:${addDaysYMD(today, -9)}`, kind: 'SC-50', subject: 'read', usesHealth: false, text: 'A time for "Read 20 pages"', proactive: true }, at(9, 8)),
    ev({ type: 'acted', suggestionId: `SC-50:read:${addDaysYMD(today, -9)}`, kind: 'SC-50', subject: 'read', action: 'tried', usesHealth: false }, at(9, 8, 1)),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return {
    now: o.now, spans, tasksDone, openTasks: [{ id: 'i1', taskRef: 'k1', text: 'Thesis chapter 3', tag: 'writing', plannedMin: 40, scheduledFor: null, dueOn: null }], planDays: [], habits: [habit, stretch], events: [],
    nights, effort: null, liveEffort: null, watchDataAt: o.withNights ? o.now - 4 * MIN : null,
    timer: { mode: 'pomodoro', sessionMin: 25, shortBreakMin: 5 }, running: o.running, log, health: o.withNights ? 'user' : 'absent', demo: true, moment: o.moment,
  };
}
