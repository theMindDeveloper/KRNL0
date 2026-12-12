// The ten suggestion kinds (study-coach F7 to F16), each a research catalogue
// entry (R §4): what it looks at, its threshold, its history and when it is
// silent. A kind returns an eligible suggestion or why it is silent. Pure.

import { addDaysYMD } from '../ymd';
import type { Ctx } from './context';
import { eveningMinute } from './context';
import { dayStartOf, minuteOfDay, runningStretchStart, ymdOf } from './days';
import { P } from './params';
import { meanOf, medianOf, permutationP } from './stats';
import type { CheckDesign, CoachKind, CoachMoment, Confidence, SilentReason } from './types';
import { aboutMore, hhmm, hm, inTen } from './words';

export interface Draft {
  kind: CoachKind;
  name: string;
  /** The offer in a few words: "Try 35-minute blocks for four weeks". */
  headline: string;
  subject: string;
  text: string;
  why: string;
  confidence: Confidence;
  usesHealth: boolean;
  grades: { science: 'A' | 'B' | 'C'; signal: 'direct' | 'proxy' };
  moment: CoachMoment;
  check: { design: CheckDesign; outcome: string; threshold: number; unit: string };
  evidence: Array<{ metric: string; value: number | string; unit: string; n: number; range: { from: string; to: string }; command: string }>;
  details: Record<string, unknown>;
  actions: Array<{ label: string; command: string }>;
  /** ms */
  expiresAt: number;
  /** Not counted against the day's one (F18 exceptions). */
  exempt: boolean;
  /** Overload kinds are silent in a crunch period. */
  overload: boolean;
  /** Its design decides by lot whether to show (held-back / random days). */
  lotShare?: number;
  revertsAt?: number;
}

export type KindResult = { kind: CoachKind; ok: true; draft: Draft } | { kind: CoachKind; ok: false; reason: SilentReason; detail: string };

const MIN = 60_000;
const silent = (kind: CoachKind, reason: SilentReason, detail: string): KindResult => ({ kind, ok: false, reason, detail });
const endOfDay = (c: Ctx): number => dayStartOf(addDaysYMD(c.today, 1));
const range = (c: Ctx, days: number): { from: string; to: string } => ({ from: addDaysYMD(c.today, -days), to: c.today });
const pct = (x: number): number => Math.round(x * 100);
const isMorningMoment = (m: CoachMoment): boolean => m === 'open';

// ── SC-03 A break after a long stretch ──────────────────────────────────────
function sc03(c: Ctx): KindResult {
  const k = 'SC-03';
  const run = c.input.running;
  if (c.state.nudgesOff) return silent(k, 'muted', 'break nudges are turned off');
  if (!run || c.input.moment !== 'in-block') return silent(k, 'moment', 'only while a block runs');
  // the running stretch: back over gaps under 5 minutes (the Health window's rule, short blocks and midnight included)
  const start = runningStretchStart(c.work, run.start);
  const minutes = (c.now - start) / MIN;
  // F75: a block past the forgotten-timer limit is a timer left running: Now asks about it, no break nudge
  if ((c.now - run.start) / MIN > P('forgottenTimerMin')) return silent(k, 'not-applicable', 'the timer looks left running');
  const usual = c.usual.stretchMin;
  const threshold = c.usual.breakAfter;
  if (minutes < threshold) return silent(k, 'threshold', `stretch ${Math.round(minutes)} of ${threshold} min`);
  if (c.input.events.some((e) => e.start <= c.now && e.end > c.now)) return silent(k, 'not-applicable', 'an event is on now');
  const stretchId = `${Math.round(start / MIN)}`;
  if (c.state.acted.some((a) => a.kind === k && a.subject === stretchId)) return silent(k, 'cooldown', 'answered in this stretch');
  const effortHigh = c.liveEffort !== null && c.liveEffort.ageMin <= P('sc03EffortFreshMin') && c.liveEffort.load >= P('sc03EffortHigh');
  const observe = c.input.timer.mode === 'observe';
  return {
    kind: k, ok: true, draft: {
      kind: k, name: 'A break after a long stretch', headline: 'Take a real break now', subject: stretchId,
      text: `You have been working for ${hm(minutes)} without a real break. A 10-minute break away from the screen can make the next block easier.${effortHigh ? ' Your effort has been high too.' : ''}`,
      why: `${usual !== null ? `Your usual stretch is about ${hm(usual)}. ` : ''}Research: people tire on long stretches without a real break, and a real break helps.`,
      confidence: 'high', usesHealth: effortHigh, grades: { science: 'B', signal: 'direct' }, moment: 'in-block',
      check: { design: 'held-back', outcome: 'minutes worked on after the moment', threshold: 15, unit: 'min' },
      evidence: [{ metric: 'stretchMin', value: Math.round(minutes), unit: 'min', n: 1, range: { from: c.today, to: c.today }, command: 'krnl pomo status' },
        ...(usual !== null ? [{ metric: 'usualStretchMin', value: Math.round(usual), unit: 'min', n: c.usual.stretchN, range: range(c, 28), command: 'krnl coach baselines' }] : [])],
      details: { stretchStart: new Date(start).toISOString(), minutes: Math.round(minutes), threshold, usualStretchMin: usual, effortClause: effortHigh },
      actions: [observe ? { label: 'Stop for a break', command: 'krnl pomo stop' } : { label: 'Take a break', command: 'krnl pomo break' }],
      expiresAt: c.now + 30 * MIN, exempt: true, overload: false, lotShare: P('sc03HoldBack'),
    },
  };
}

// ── SC-12 Your tasks take longer than you plan ───────────────────────────────
function sc12(c: Ctx): KindResult {
  const k = 'SC-12';
  const timed = [...c.input.tasksDone].filter((t) => t.plannedMin > 0 && t.actualMin >= P('sc12Untimed') * t.plannedMin).sort((a, b) => b.completedAt - a.completedAt);
  const last = timed.slice(0, P('sc12Tasks'));
  if (last.length < P('sc12Tasks')) return silent(k, 'history', `${last.length} of ${P('sc12Tasks')} planned and completed tasks`);
  const tl = c.input.taskLength;
  const tag = tl?.tag ?? null;
  const ofTag = tag ? timed.filter((t) => t.tag === tag).slice(0, P('sc12Tasks')) : [];
  const use = ofTag.length >= P('sc12PerTag') ? ofTag : last;
  const ratio = medianOf(use.map((t) => t.actualMin / t.plannedMin));
  const over = ratio >= P('sc12Over'), under = ratio <= P('sc12Under');
  if (!over && !under) return silent(k, 'threshold', `median ratio ${ratio.toFixed(2)}`);
  if (c.input.moment !== 'task-length' || !tl) return silent(k, 'moment', `ratio ${ratio.toFixed(2)}: offered when you set a task's length`);
  const suggested = Math.max(5, Math.round((tl.plannedMin * ratio) / 5) * 5);
  if (suggested === tl.plannedMin) return silent(k, 'threshold', 'the length already fits');
  const which = use === ofTag && tag ? `Your ${tag} tasks` : 'Your tasks';
  return {
    kind: k, ok: true, draft: {
      kind: k, name: 'Your tasks take longer than you plan', headline: `Plan ${suggested} minutes for this one`, subject: use === ofTag && tag ? tag : 'all',
      text: over ? `${which} usually take ${aboutMore(ratio)} you plan. Plan ${suggested} minutes for this one instead of ${tl.plannedMin}?` : `${which} usually take less time than you plan. Plan ${suggested} minutes for this one instead of ${tl.plannedMin}?`,
      why: `Based on your last ${use.length} planned and finished tasks. Research: people underestimate how long their own tasks take.`,
      confidence: 'high', usesHealth: false, grades: { science: 'B', signal: 'direct' }, moment: 'task-length',
      check: { design: 'before-after', outcome: 'plan error (actual / planned away from 1)', threshold: P('practicalRatio'), unit: 'ratio' },
      evidence: [{ metric: 'planRatio', value: Math.round(ratio * 100) / 100, unit: '×', n: use.length, range: range(c, 90), command: 'krnl coach baselines' }],
      details: { ratio, tasks: use.length, perTag: use === ofTag, tag, planned: tl.plannedMin, suggested },
      actions: tl.taskRef ? [{ label: `Plan ${suggested} min`, command: `krnl task duration ${tl.taskRef} ${suggested}` }] : [],
      expiresAt: endOfDay(c), exempt: true, overload: false,
    },
  };
}

// ── SC-14 Too much planned today ─────────────────────────────────────────────
function busyMin(c: Ctx, day: string): number {
  const a = dayStartOf(day), b = dayStartOf(addDaysYMD(day, 1));
  return c.input.events.reduce((s, e) => s + Math.max(0, Math.min(b, e.end) - Math.max(a, e.start)) / MIN, 0);
}
const busyBand = (m: number): number => (m < 60 ? 0 : m < 180 ? 1 : 2);

function sc14(c: Ctx): KindResult {
  const k = 'SC-14';
  if (!isMorningMoment(c.input.moment)) return silent(k, 'moment', 'the first look at the day');
  if (minuteOfDay(c.now) >= P('sc14LatestHour') * 60) return silent(k, 'moment', 'too late in the day to replan');
  const since = addDaysYMD(c.today, -P('sc14HistoryDays'));
  const hist = c.workingDays.filter((d) => d >= since);
  if (!c.workingDays.some((d) => d <= since)) return silent(k, 'history', 'needs 3 weeks of history');
  const band = busyBand(busyMin(c, c.today));
  const similar = hist.filter((d) => busyBand(busyMin(c, d)) === band);
  if (similar.length < P('sc14MinSimilarDays')) return silent(k, 'history', `${similar.length} days with a similar calendar`);
  const usual = medianOf(similar.map((d) => c.days.get(d)!.workMin));
  const todays = c.input.openTasks.filter((t) => t.scheduledFor?.slice(0, 10) === c.today);
  const planned = todays.reduce((s, t) => s + t.plannedMin, 0);
  if (planned <= P('sc14Factor') * usual) return silent(k, 'threshold', `${Math.round(planned)} planned against ${Math.round(usual)} usual`);
  const busy = busyMin(c, c.today);
  return {
    kind: k, ok: true, draft: {
      kind: k, name: 'Too much planned today', headline: 'Move what does not fit to tomorrow', subject: c.today,
      text: `You have planned ${hm(planned)} of work today${busy >= 30 ? ` besides ${hm(busy)} of events` : ''}. On days like this you usually get about ${hm(usual)} done. Pick what can move to tomorrow?`,
      why: `Based on ${similar.length} of your working days with a similar calendar. Research: people plan more than fits (the planning fallacy).`,
      confidence: 'high', usesHealth: false, grades: { science: 'B', signal: 'direct' }, moment: 'open',
      check: { design: 'before-after', outcome: 'share of planned tasks done the same day', threshold: P('practicalShare'), unit: 'share' },
      evidence: [{ metric: 'plannedMin', value: Math.round(planned), unit: 'min', n: todays.length, range: { from: c.today, to: c.today }, command: 'krnl todo list' },
        { metric: 'focusMin', value: Math.round(usual), unit: 'min', n: similar.length, range: range(c, 21), command: 'krnl analytics show --range 21' }],
      details: { planned, usual, similarDays: similar.length, busyMin: busy, band },
      actions: todays.slice(0, 3).map((t) => ({ label: `Move "${t.text.slice(0, 24)}"`, command: `krnl todo when ${t.id} tomorrow` })),
      expiresAt: endOfDay(c), exempt: false, overload: false,
    },
  };
}

// ── SC-50 Give a habit a cue ─────────────────────────────────────────────────
function sc50(c: Ctx): KindResult {
  const k = 'SC-50';
  if (!isMorningMoment(c.input.moment)) return silent(k, 'moment', 'the first look at the day');
  const since = addDaysYMD(c.today, -P('sc50Days'));
  const cands = c.input.habits.filter((h) => !h.archived && !h.hasTime && h.createdAt.slice(0, 10) <= since).map((h) => {
    const sched = h.scheduled.filter((d) => d >= since && d < c.today);
    const done = sched.filter((d) => h.log.includes(d)).length;
    const weeksMet = h.perWeek !== null && h.log.filter((d) => d >= since && d < c.today).length >= h.perWeek * 3;
    return { h, sched: sched.length, done, share: sched.length ? done / sched.length : 1, weeksMet };
  }).filter((x) => x.sched >= 3 && x.share < P('sc50Share') && !x.weeksMet).sort((a, b) => a.share - b.share);
  const x = cands[0];
  if (!x) return silent(k, 'threshold', 'no habit without a time is missed often');
  return {
    kind: k, ok: true, draft: {
      kind: k, name: 'Give a habit a cue', headline: `Give "${x.h.name}" a time of day`, subject: x.h.id,
      text: `"${x.h.name}" gets done on ${x.done} of ${x.sched} days. Tie it to something you already do: "After lunch, I ${x.h.name.charAt(0).toLowerCase()}${x.h.name.slice(1)}." Set a time for it?`,
      why: `Based on the last 3 weeks. Research: an if-then plan ("when X, I do Y") helps people do what they intend.`,
      confidence: 'high', usesHealth: false, grades: { science: 'A', signal: 'direct' }, moment: 'open',
      check: { design: 'before-after', outcome: 'share of scheduled days done', threshold: P('practicalShare'), unit: 'share' },
      evidence: [{ metric: 'habitDoneShare', value: Math.round(x.share * 100) / 100, unit: 'share', n: x.sched, range: range(c, P('sc50Days')), command: `krnl habit show "${x.h.name}"` }],
      details: { habitId: x.h.id, done: x.done, scheduled: x.sched },
      actions: [{ label: 'Set a time', command: `krnl habit schedule "${x.h.name}" ${x.h.daysArg} --at <HH:MM>` }],
      expiresAt: endOfDay(c), exempt: false, overload: false,
    },
  };
}

// ── SC-41 No day off / SC-40 A heavy week ────────────────────────────────────
function deadlineSoon(c: Ctx): boolean {
  const t1 = addDaysYMD(c.today, 1);
  return c.input.openTasks.some((t) => t.dueOn === c.today || t.dueOn === t1);
}
const firstWorkDay = (c: Ctx): string | null => c.workingDays[c.workingDays.length - 1] ?? null;

function sc41(c: Ctx): KindResult {
  const k = 'SC-41';
  if (!isMorningMoment(c.input.moment)) return silent(k, 'moment', 'the first look at the day');
  const first = firstWorkDay(c);
  if (!first || first > addDaysYMD(c.today, -P('sc41HistoryDays'))) return silent(k, 'history', 'needs 3 weeks of history');
  let run = 0;
  for (let i = 1; i <= 60; i++) { if ((c.days.get(addDaysYMD(c.today, -i))?.workMin ?? 0) >= P('sc41DayMin')) run++; else break; }
  if (run < P('sc41Days')) return silent(k, 'threshold', `${run} days in a row`);
  if (deadlineSoon(c)) return silent(k, 'not-applicable', 'a deadline is due today or tomorrow');
  const tomorrow = addDaysYMD(c.today, 1);
  return {
    kind: k, ok: true, draft: {
      kind: k, name: 'No day off', headline: 'Take a full day off soon', subject: 'rest',
      text: `You have worked every day for ${run >= 21 ? `${Math.floor(run / 7)} weeks` : `${run} days`}. A full day off often makes the next week go better.`,
      why: `Based on your time log. Research: real rest helps you keep going.`,
      confidence: 'high', usesHealth: false, grades: { science: 'B', signal: 'direct' }, moment: 'open',
      check: { design: 'before-after', outcome: 'days off a week', threshold: 1, unit: 'days' },
      evidence: [{ metric: 'daysInARow', value: run, unit: 'days', n: run, range: range(c, run), command: 'krnl analytics show --range 21' }],
      details: { run }, actions: [{ label: 'Take tomorrow off', command: `krnl coach dayoff ${tomorrow}` }],
      expiresAt: endOfDay(c), exempt: false, overload: true,
    },
  };
}

function sc40(c: Ctx): KindResult {
  const k = 'SC-40';
  if (!isMorningMoment(c.input.moment)) return silent(k, 'moment', 'the first look at the day');
  const first = firstWorkDay(c);
  if (!first || first > addDaysYMD(c.today, -P('sc40HistoryDays'))) return silent(k, 'history', 'needs 4 weeks of history');
  let week = 0, longDays = 0;
  for (let i = 1; i <= 7; i++) { const m = c.days.get(addDaysYMD(c.today, -i))?.workMin ?? 0; week += m; if (m >= P('sc40LongDayH') * 60) longDays++; }
  const h = week / 60, usual = c.usual.weeklyHours ?? 0;
  const heavy = (h >= P('sc40Factor') * usual && h >= P('sc40MinHours')) || longDays >= P('sc40LongDays');
  if (!heavy) return silent(k, 'threshold', `${Math.round(h)} h this week, usual ${Math.round(usual)} h`);
  if (deadlineSoon(c)) return silent(k, 'not-applicable', 'a deadline is due today or tomorrow');
  return {
    kind: k, ok: true, draft: {
      kind: k, name: 'A heavy week', headline: 'Plan a lighter day soon', subject: 'rest',
      text: `This was a heavy week: ${Math.round(h)} hours of work, more than your usual ${Math.round(usual)}. A lighter day soon would help you keep going.`,
      why: `Based on your last 8 weeks. Research: very long weeks go with worse work later.`,
      confidence: 'high', usesHealth: false, grades: { science: 'B', signal: 'direct' }, moment: 'open',
      check: { design: 'before-after', outcome: 'work hours the next week', threshold: 5, unit: 'h' },
      evidence: [{ metric: 'weekHours', value: Math.round(h), unit: 'h', n: 7, range: range(c, 7), command: 'krnl analytics show --range 7' },
        { metric: 'weeklyHours', value: Math.round(usual), unit: 'h', n: 8, range: range(c, 56), command: 'krnl coach baselines' }],
      details: { hours: h, usual, longDays }, actions: [{ label: 'Take tomorrow off', command: `krnl coach dayoff ${addDaysYMD(c.today, 1)}` }],
      expiresAt: endOfDay(c), exempt: false, overload: true,
    },
  };
}

// ── SC-23 Late-night work ────────────────────────────────────────────────────
function lateNightOf(c: Ctx, day: string): boolean {
  // a work span ending after 00:00 (before 05:00) of the next day, or within 45 min of the usual sleep start
  const next = addDaysYMD(day, 1);
  const a = dayStartOf(next), b = a + 5 * 60 * MIN;
  const sleep = c.usual.sleepStartMin;
  return c.work.some((s) => (s.end > a && s.end <= b && s.start < b) || (sleep !== null && ymdOf(s.start) === day && eveningMinute(s.end) >= sleep - P('sc23BeforeSleepMin') && eveningMinute(s.end) < sleep + 6 * 60));
}

function sc23(c: Ctx): KindResult {
  const k = 'SC-23';
  if (!isMorningMoment(c.input.moment)) return silent(k, 'moment', 'the first look at the day');
  const first = firstWorkDay(c);
  if (!first || first > addDaysYMD(c.today, -P('sc23HistoryDays'))) return silent(k, 'history', 'needs 2 weeks of history');
  const week = Array.from({ length: 7 }, (_, i) => addDaysYMD(c.today, -1 - i));
  const late = week.filter((d) => lateNightOf(c, d));
  if (late.length < P('sc23Nights')) return silent(k, 'threshold', `${late.length} late nights this week`);
  const u = c.usual;
  if (u.sleepStartMin !== null && u.sleepStartMin > 1440 + P('sc23LateSleepStartH') * 60 && u.sleepMin !== null && u.sleepMin >= 420) return silent(k, 'not-applicable', 'you sleep late but long enough');
  // The sleep clause (watch): late nights against other nights over 4 weeks, high confidence only.
  let clause = '';
  let usesHealth = false;
  const details: Record<string, unknown> = { lateNights: late.length };
  if (c.nights && !c.watchStale) {
    const days28 = Array.from({ length: 28 }, (_, i) => addDaysYMD(c.today, -1 - i));
    const sleepAfter = (d: string): number | null => c.nights!.find((n) => n.date === addDaysYMD(d, 1))?.minutesAsleep ?? null;
    const lateS = days28.filter((d) => lateNightOf(c, d)).map(sleepAfter).filter((x): x is number => x !== null);
    const otherS = days28.filter((d) => !lateNightOf(c, d)).map(sleepAfter).filter((x): x is number => x !== null);
    if (lateS.length >= P('sc23ClauseNights') && otherS.length >= P('sc23ClauseNights')) {
      const diff = meanOf(otherS) - meanOf(lateS);
      const p = permutationP(lateS, otherS, `sc23:${c.today}`, P('permutations'));
      details['clause'] = { diff, p, late: lateS.length, other: otherS.length };
      if (diff >= P('sc23ClauseMin') && p < P('highP')) { clause = ` On those nights you slept about ${hm(diff)} less.`; usesHealth = true; }
    }
  }
  return {
    kind: k, ok: true, draft: {
      kind: k, name: 'Late-night work', headline: 'Stop an hour before bed', subject: 'late',
      text: `You worked late on ${late.length} nights this week.${clause} Stopping an hour before bed can make it easier to wind down and fall asleep.`,
      why: `Based on your time log${usesHealth ? ' and your watch' : ''}. Research: switching off from work in the evening helps you rest.`,
      confidence: 'high', usesHealth, grades: { science: 'B', signal: 'direct' }, moment: 'open',
      check: { design: 'before-after', outcome: 'late nights a week', threshold: 1, unit: 'nights' },
      evidence: [{ metric: 'lateNights', value: late.length, unit: 'nights', n: 7, range: range(c, 7), command: 'krnl coach why SC-23' }],
      details, actions: [], expiresAt: endOfDay(c), exempt: false, overload: true,
    },
  };
}

// ── SC-20 After a short night / SC-21 A short week ───────────────────────────
function watchGate(c: Ctx, k: CoachKind): KindResult | null {
  if (!c.nights) return silent(k, 'history', c.input.health === 'withheld' ? 'health data is held back from this reader' : 'needs a watch');
  if (c.watchStale) return silent(k, 'stale', 'watch data is older than 36 h');
  if (c.nights.filter((n) => n.date < c.today).length < P('learningNights')) return silent(k, 'history', `${c.nights.length} of ${P('learningNights')} nights`);
  return null;
}

function sc20(c: Ctx): KindResult {
  const k = 'SC-20';
  const g = watchGate(c, k); if (g) return g;
  if (!isMorningMoment(c.input.moment)) return silent(k, 'moment', 'the first open of the day');
  const n = c.nights!.find((x) => x.date === c.today);
  if (!n) return silent(k, 'history', 'no record of last night yet');
  if (n.minutesInBed < P('brokenNightInBedMin')) return silent(k, 'stale', 'last night\'s record looks broken');
  const med = medianOf(c.nights!.filter((x) => x.date < c.today).slice(-14).map((x) => x.minutesAsleep));
  const short = n.minutesAsleep < P('sc20ShortMin') || (n.minutesAsleep < med - P('sc20UnderMedianMin') && n.minutesAsleep < P('sc20AndUnderMin'));
  if (!short) return silent(k, 'threshold', `slept ${hm(n.minutesAsleep)}`);
  const yesterday = addDaysYMD(c.today, -1);
  if (c.state.shown.some((s) => s.kind === k && ymdOf(s.at) === yesterday)) return silent(k, 'cooldown', 'it spoke yesterday');
  const set = c.input.timer.sessionMin;
  const shorter = Math.max(P('sc20ShorterMin'), Math.round((set * P('sc20ShorterShare')) / 5) * 5);
  const reverts = dayStartOf(addDaysYMD(c.today, 1));
  return {
    kind: k, ok: true, draft: {
      kind: k, name: 'After a short night, plan a lighter day', headline: 'Keep blocks shorter today', subject: c.today,
      text: `You slept ${hm(n.minutesAsleep)}. After a shorter night focus can slip even when you don't feel it. Put your hardest task early and keep blocks shorter today.`,
      why: `Based on your watch and your usual ${hm(med)}. Research: short sleep lowers attention, often without people noticing.`,
      confidence: 'high', usesHealth: true, grades: { science: 'A', signal: 'direct' }, moment: 'open',
      check: { design: 'random-days', outcome: 'share of blocks finished that day', threshold: P('practicalShare'), unit: 'share' },
      evidence: [{ metric: 'sleepMin', value: n.minutesAsleep, unit: 'min', n: 1, range: { from: c.today, to: c.today }, command: 'krnl health nights' }],
      details: { slept: n.minutesAsleep, median: med, shorter, setting: set },
      actions: c.input.timer.mode === 'pomodoro' && shorter < set ? [{ label: `${shorter}-minute blocks today`, command: `krnl pomo config --session ${shorter}` }] : [],
      expiresAt: reverts, exempt: false, overload: false, lotShare: P('sc20HoldBack'), revertsAt: reverts,
    },
  };
}

function sc21(c: Ctx): KindResult {
  const k = 'SC-21';
  const g = watchGate(c, k); if (g) return g;
  if (!isMorningMoment(c.input.moment)) return silent(k, 'moment', 'the first look at the day');
  const week = c.nights!.filter((x) => x.date > addDaysYMD(c.today, -7) && x.date <= c.today);
  if (week.length < P('sc21Recorded')) return silent(k, 'history', `${week.length} of the last 7 nights recorded`);
  const short = week.filter((x) => x.minutesAsleep < P('sc21Under')).length;
  const mean = meanOf(week.map((x) => x.minutesAsleep));
  if (short < P('sc21Nights') || mean >= P('sc21MeanMin')) return silent(k, 'threshold', `${short} short nights, mean ${hm(mean)}`);
  return {
    kind: k, ok: true, draft: {
      kind: k, name: 'A short week of sleep', headline: 'An earlier night or two', subject: 'week',
      text: `You averaged ${hm(mean)} of sleep this week. Short nights add up, and most adults need 7 hours or more. An earlier night or two could help.`,
      why: 'Based on your watch. Research: a week of short nights lowers focus, even when it does not feel that way.',
      confidence: 'high', usesHealth: true, grades: { science: 'A', signal: 'direct' }, moment: 'open',
      check: { design: 'before-after', outcome: 'mean sleep', threshold: P('practicalSleepMin'), unit: 'min' },
      evidence: [{ metric: 'sleepMin', value: Math.round(mean), unit: 'min', n: week.length, range: range(c, 7), command: 'krnl health nights' }],
      details: { mean, short, recorded: week.length }, actions: [], expiresAt: endOfDay(c), exempt: false, overload: false,
    },
  };
}

// ── SC-10 Hard work in your good hours ───────────────────────────────────────
const WINDOWS: Array<{ id: string; from: number; to: number; words: string }> = [
  { id: 'morning', from: 7, to: 12, words: 'between 7 and 12' },
  { id: 'afternoon', from: 12, to: 17, words: 'between 12 and 5' },
  { id: 'evening', from: 17, to: 22, words: 'between 5 and 10' },
];
const windowOf = (ms: number): string | null => { const h = new Date(ms).getHours(); return WINDOWS.find((w) => h >= w.from && h < w.to)?.id ?? null; };

function sc10(c: Ctx): KindResult {
  const k = 'SC-10';
  if (!isMorningMoment(c.input.moment)) return silent(k, 'moment', 'the first look at the day');
  const since = addDaysYMD(c.today, -P('sc10HistoryDays'));
  const bl = c.blocks.filter((b) => b.day >= since && b.day < c.today && b.finished !== null);
  const byW = (w: string, tag?: string | null) => bl.filter((b) => windowOf(b.start) === w && (tag === undefined || b.tag === tag)).map((b) => (b.finished ? 1 : 0));
  const rest = (w: string, tag?: string | null) => bl.filter((b) => { const x = windowOf(b.start); return x !== null && x !== w && (tag === undefined || b.tag === tag); }).map((b) => (b.finished ? 1 : 0));
  const scored = WINDOWS.map((w) => ({ w, a: byW(w.id), r: rest(w.id) })).filter((x) => x.a.length >= P('sc10Blocks') && x.r.length >= P('sc10Blocks'))
    .map((x) => ({ ...x, diff: meanOf(x.a) - meanOf(x.r) })).sort((a, b) => b.diff - a.diff);
  const best = scored[0];
  if (!best) return silent(k, 'history', `needs ${P('sc10Blocks')} blocks in each window of the day`);
  if (best.diff * 100 < P('sc10Points')) return silent(k, 'threshold', `${pct(best.diff)} points better at best`);
  // holds within your most common tag
  const tagCount = new Map<string | null, number>();
  for (const b of bl) tagCount.set(b.tag, (tagCount.get(b.tag) ?? 0) + 1);
  const common = [...tagCount].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const ta = byW(best.w.id, common), tr = rest(best.w.id, common);
  if (ta.length < 5 || tr.length < 5 || meanOf(ta) <= meanOf(tr)) return silent(k, 'threshold', 'does not hold within your most common kind of work');
  // with a watch, never the highest-effort window
  let usesHealth = false;
  if (c.effort && c.effort.length) {
    const loads = WINDOWS.map((w) => ({ id: w.id, load: meanOf(c.effort!.filter((e) => windowOf(e.start) === w.id).map((e) => e.load)) })).filter((x) => Number.isFinite(x.load)).sort((a, b) => b.load - a.load);
    usesHealth = true;
    if (loads[0]?.id === best.w.id) return silent(k, 'threshold', 'that is also your highest-effort window');
  }
  // events taking most of the window today
  const wa = dayStartOf(c.today) + best.w.from * 60 * MIN, wb = dayStartOf(c.today) + best.w.to * 60 * MIN;
  const taken = c.input.events.reduce((s, e) => s + Math.max(0, Math.min(wb, e.end) - Math.max(wa, e.start)), 0);
  if (taken > 0.5 * (wb - wa)) return silent(k, 'not-applicable', 'events take most of that window today');
  const p = permutationP(best.r, best.a, `sc10:${c.today}`, P('permutations'));
  const confidence: Confidence = p < P('highP') ? 'high' : p < P('mediumP') ? 'medium' : 'low';
  if (confidence === 'low') return silent(k, 'confidence', `p ${p.toFixed(3)}`);
  // the hardest kind of work: lowest finished share with 5 blocks or more
  const tagShare = [...tagCount].filter(([, n]) => n >= 5).map(([t]) => ({ t, s: meanOf(bl.filter((b) => b.tag === t).map((b) => (b.finished ? 1 : 0))) })).sort((a, b) => a.s - b.s);
  const hardTag = tagShare[0]?.t ?? null;
  const task = c.input.openTasks.find((t) => t.tag === hardTag && !t.scheduledFor && t.taskRef) ?? null;
  const day = minuteOfDay(c.now) < best.w.from * 60 ? c.today : addDaysYMD(c.today, 1);
  const when = day === c.today ? 'today' : 'tomorrow';
  return {
    kind: k, ok: true, draft: {
      kind: k, name: 'Hard work in your good hours', headline: `Put your hardest task ${best.w.words} ${when}`, subject: best.w.id,
      text: `You finish more of your blocks ${best.w.words} than at other times (${inTen(meanOf(best.a))} against ${inTen(meanOf(best.r))}). Put your hardest task there ${when}?`,
      why: `Based on ${best.a.length + best.r.length} of your blocks over 4 weeks. Research: everyone's good hours differ; yours come from your own blocks.`,
      confidence, usesHealth, grades: { science: 'B', signal: 'proxy' }, moment: 'open',
      check: { design: 'before-after', outcome: 'finished share of your hardest kind of work', threshold: P('practicalShare'), unit: 'share' },
      evidence: [{ metric: 'finishedShare', value: Math.round(meanOf(best.a) * 100) / 100, unit: 'share', n: best.a.length, range: range(c, 28), command: 'krnl coach why SC-10' },
        { metric: 'finishedShare', value: Math.round(meanOf(best.r) * 100) / 100, unit: 'share', n: best.r.length, range: range(c, 28), command: 'krnl coach why SC-10' }],
      details: { window: best.w.id, inside: meanOf(best.a), outside: meanOf(best.r), p, commonTag: common, hardTag },
      actions: task ? [{ label: `Put "${task.text.slice(0, 24)}" at ${hhmm(best.w.from * 60)}`, command: `krnl task schedule ${task.taskRef} --at ${day}T${hhmm(best.w.from * 60)}` }] : [],
      expiresAt: endOfDay(c), exempt: false, overload: false,
    },
  };
}

// ── SC-02 Try a different block length ──────────────────────────────────────
function sc02(c: Ctx): KindResult {
  const k = 'SC-02';
  const t = c.input.timer;
  if (t.mode !== 'pomodoro') return silent(k, 'not-applicable', 'only in pomodoro mode');
  if (!['block-end', 'idle', 'open'].includes(c.input.moment)) return silent(k, 'moment', 'when a block ends or the timer is idle');
  if (c.state.experiments.some((x) => x.stoppedAt === null && dayStartOf(x.startDay) + x.order.length * x.weekDays * 86_400_000 > c.now)) return silent(k, 'experiment', 'an experiment is running');
  const changed = c.input.log.filter((e) => e.type === 'config.seen').map((e) => ({ at: Date.parse(e.at), s: (e as { sessionMin: number }).sessionMin }));
  for (let i = changed.length - 1; i > 0; i--) if (changed[i]!.s !== changed[i - 1]!.s) { if (c.now - changed[i]!.at < P('sc02ChangedDays') * 86_400_000) return silent(k, 'not-applicable', 'the length changed in the last 2 weeks'); break; }
  const at = c.blocks.filter((b) => b.targetMin === t.sessionMin && !b.manual && b.end <= c.now).slice(-P('sc02Blocks'));
  if (at.length < P('sc02Blocks')) return silent(k, 'history', `${at.length} of ${P('sc02Blocks')} blocks at ${t.sessionMin} min`);
  const stopped = at.filter((b) => b.stoppedEarly === true).length / at.length;
  const fin = at.filter((b) => b.finished);
  const finished = fin.length / at.length;
  const skipped = fin.length ? fin.filter((b) => b.skippedBreakAfter).length / fin.length : 0;
  const shorter = stopped >= P('sc02StoppedShare');
  const longer = finished >= P('sc02FinishedShare') && skipped >= P('sc02SkippedShare');
  if (!shorter && !longer) return silent(k, 'threshold', `stopped early ${pct(stopped)} %, finished ${pct(finished)} %, break skipped ${pct(skipped)} %`);
  const step = P('sc02StepMin');
  const to = shorter ? Math.max(15, t.sessionMin - step) : Math.min(90, t.sessionMin + step);
  if (to === t.sessionMin) return silent(k, 'not-applicable', 'already at the edge');
  const dir = shorter ? 'shorter' : 'longer';
  const sid = `${dir}:${t.sessionMin}`;
  return {
    kind: k, ok: true, draft: {
      kind: k, name: 'Try a different block length', headline: `Try ${to}-minute blocks for four weeks`, subject: sid,
      text: shorter
        ? `You stop about ${pct(stopped) >= 45 ? 'half' : `${pct(stopped)} %`} of your ${t.sessionMin}-minute blocks early. Shorter blocks with a break between them might fit you better. Try ${to} minutes for four weeks, alternating with ${t.sessionMin}?`
        : `You almost always finish your ${t.sessionMin}-minute blocks and often skip the break to keep going. Try ${to}-minute blocks for four weeks, alternating with ${t.sessionMin}?`,
      why: `Based on your last ${at.length} blocks at ${t.sessionMin} minutes. Research: no block length is best for everyone, so the way to know is to try both.`,
      confidence: 'high', usesHealth: false, grades: { science: 'C', signal: 'proxy' }, moment: c.input.moment,
      check: { design: 'abab', outcome: 'focus minutes in finished blocks per working day', threshold: P('practicalFocusMin'), unit: 'min/day' },
      evidence: [{ metric: shorter ? 'stoppedEarlyShare' : 'finishedShare', value: Math.round((shorter ? stopped : finished) * 100) / 100, unit: 'share', n: at.length, range: range(c, 60), command: 'krnl coach why SC-02' }],
      details: { setting: t.sessionMin, try: to, stopped, finished, skipped, blocks: at.length },
      actions: [{ label: 'Try it', command: `krnl coach experiment start SC-02 --a ${t.sessionMin} --b ${to}` }],
      expiresAt: endOfDay(c), exempt: false, overload: false,
    },
  };
}

export const KINDS: Record<CoachKind, (c: Ctx) => KindResult> = {
  'SC-03': sc03, 'SC-12': sc12, 'SC-14': sc14, 'SC-50': sc50, 'SC-41': sc41, 'SC-40': sc40, 'SC-23': sc23,
  'SC-20': sc20, 'SC-21': sc21, 'SC-10': sc10, 'SC-02': sc02,
};

/** The research's order (R §4.10): which kind wins the day's one. */
export const RANK: readonly CoachKind[] = ['SC-03', 'SC-12', 'SC-14', 'SC-50', 'SC-41', 'SC-40', 'SC-23', 'SC-20', 'SC-21', 'SC-10', 'SC-02'];
