// Did it help? (study-coach F24 to F27, R §7). Every check has one outcome
// fixed in advance, two arms, adherence, and a verdict from a seeded bootstrap
// interval (or an exact permutation for small n) plus a practical threshold.
// The engine stays pure: verdicts that are ready come back as `due` events for
// the coach service to write once. Pure.

import { addDaysYMD } from '../ymd';
import type { Ctx } from './context';
import { dayStartOf, isWorkingDay, ymdOf } from './days';
import type { Experiment } from './log';
import { P } from './params';
import { bootstrapDiff, exactPermutation, meanOf } from './stats';
import type { CoachCheckView, CoachDue, CoachKind, CoachVerdict } from './types';
import { hm } from './words';

const DAY = 86_400_000;

interface Arms { a: number[]; b: number[]; better: 'higher' | 'lower'; threshold: number; unit: string; words: (v: CoachVerdict) => string }

export function verdictOf(arms: Arms, seed: string): CoachVerdict {
  const { a, b } = arms;
  const boot = bootstrapDiff(a, b, seed, P('bootstrap'));
  const interval: [number, number] = [Number.isFinite(boot.interval[0]) ? boot.interval[0] : boot.effect, Number.isFinite(boot.interval[1]) ? boot.interval[1] : boot.effect];
  const small = a.length + b.length <= P('exactMaxUnits');
  const pExact = small ? exactPermutation(a, b).p : null;
  const effect = boot.effect;
  const good = arms.better === 'higher' ? effect : -effect;
  const lo = arms.better === 'higher' ? interval[0] : -interval[1];
  const hi = arms.better === 'higher' ? interval[1] : -interval[0];
  const clear = (x: number) => (pExact === null ? x : pExact < 0.05 ? x : 0);
  let result: CoachVerdict['result'] = 'unclear';
  if (a.length >= P('minPerArm') && b.length >= P('minPerArm')) {
    if (clear(lo) > 0 && good >= arms.threshold) result = 'helped';
    else if (clear(hi) < 0 && -good >= arms.threshold) result = 'worse';
  }
  const v: CoachVerdict = { result, words: '', effect: round2(effect), interval: [round2(interval[0]), round2(interval[1])], unit: arms.unit, n: { a: a.length, b: b.length } };
  v.words = arms.words(v);
  return v;
}

const round2 = (x: number): number => Math.round(x * 100) / 100;
const tail = (v: CoachVerdict): string => (v.result === 'helped' ? 'Looks like it helped.' : v.result === 'worse' ? 'It seemed worse.' : 'No clear difference yet.');

// ── SC-02: alternating weeks ─────────────────────────────────────────────────
export function experimentDays(x: Experiment): number { return x.order.length * x.weekDays; }
export function armOn(x: Experiment, day: string): 'a' | 'b' | null {
  const i = Math.floor((dayStartOf(day) - dayStartOf(x.startDay)) / DAY / x.weekDays);
  return i >= 0 && i < x.order.length ? x.order[i]! : null;
}

function experimentArms(c: Ctx, x: Experiment): { arms: Arms; adherence: number | null; have: number; weeks: NonNullable<CoachCheckView['weeks']> } {
  const a: number[] = [], b: number[] = [];
  const perWeek: number[][] = x.order.map(() => []);
  let followed = 0, total = 0;
  const end = Math.min(c.now, x.stoppedAt ?? Infinity, dayStartOf(x.startDay) + experimentDays(x) * DAY);
  for (let d = x.startDay; dayStartOf(d) < end && d < c.today; d = addDaysYMD(d, 1)) {
    const row = c.days.get(d);
    const arm = armOn(x, d);
    if (!arm || !isWorkingDay(row)) continue;
    const len = arm === 'a' ? x.a : x.b;
    const v = row!.blocks.filter((bl) => bl.finished).reduce((s, bl) => s + bl.workedMin, 0);
    (arm === 'a' ? a : b).push(v);
    const wi = Math.floor((dayStartOf(d) - dayStartOf(x.startDay)) / DAY / x.weekDays);
    perWeek[wi]?.push(v);
    for (const bl of row!.blocks) { if (bl.targetMin === null) continue; total++; if (bl.targetMin === len) followed++; }
  }
  return {
    arms: {
      a, b, better: 'higher', threshold: P('practicalFocusMin'), unit: 'min/day',
      words: (v) => `With ${x.b}-minute blocks you got ${hm(Math.abs(v.effect))} ${v.effect >= 0 ? 'more' : 'less'} focus a day than with ${x.a}-minute blocks (${v.n.a + v.n.b} working days). ${v.result === 'helped' ? `Keep ${x.b}?` : v.result === 'worse' ? `Go back to ${x.a}?` : 'No clear difference: keep the one you like.'}`,
    },
    adherence: total ? followed / total : null,
    have: a.length + b.length,
    weeks: x.order.map((arm, i) => {
      const start = dayStartOf(x.startDay) + i * x.weekDays * DAY;
      const state: 'done' | 'now' | 'next' = c.now >= start + x.weekDays * DAY || x.stoppedAt !== null ? 'done' : c.now >= start ? 'now' : 'next';
      const vals = perWeek[i]!;
      return { arm, value: arm === 'a' ? x.a : x.b, focusPerDay: vals.length ? Math.round(meanOf(vals)) : null, state };
    }),
  };
}

// ── SC-03: held-back nudges · SC-20: days by lot ─────────────────────────────
function heldBackArms(c: Ctx): Arms {
  const cont = (at: number): number | null => {
    const s = c.stretches.find((x) => x.start <= at && x.end >= at);
    return s ? (s.end - at) / 60_000 : null;
  };
  const shown = c.state.shown.filter((s) => s.kind === 'SC-03').map((s) => cont(s.at)).filter((x): x is number => x !== null);
  const held = c.state.heldBack.filter((s) => s.kind === 'SC-03').map((s) => cont(s.at)).filter((x): x is number => x !== null);
  return { a: held, b: shown, better: 'lower', threshold: 15, unit: 'min', words: (v) => `After a nudge you worked on for ${hm(meanOf(v.n.b ? shown : [0]))} on average, without one ${hm(meanOf(v.n.a ? held : [0]))}. ${tail(v)}` };
}

function randomDayArms(c: Ctx): Arms {
  const share = (day: string): number | null => {
    const bl = c.days.get(day)?.blocks.filter((b) => b.finished !== null) ?? [];
    return bl.length ? bl.filter((b) => b.finished).length / bl.length : null;
  };
  const days = (marks: Array<{ kind: CoachKind; at: number }>) => [...new Set(marks.filter((m) => m.kind === 'SC-20').map((m) => ymdOf(m.at)))].filter((d) => d < c.today).map(share).filter((x): x is number => x !== null);
  const b = days(c.state.shown), a = days(c.state.heldBack);
  return { a, b, better: 'higher', threshold: P('practicalShare'), unit: 'share', words: (v) => `On short-night days with the suggestion you finished ${Math.round(meanOf(b) * 100)} % of your blocks, without it ${Math.round(meanOf(a) * 100)} %. ${tail(v)}` };
}

// ── Before / after (the other kinds, after Try it) ───────────────────────────
function beforeAfterArms(c: Ctx, kind: CoachKind, subject: string, at: number): Arms | null {
  const n = P('beforeAfterDays');
  const d0 = ymdOf(at);
  const before = Array.from({ length: n }, (_, i) => addDaysYMD(d0, -1 - i));
  const after = Array.from({ length: n }, (_, i) => addDaysYMD(d0, i + 1)).filter((d) => d < c.today);
  const perDay = (f: (d: string) => number | null) => ({ a: before.map(f).filter((x): x is number => x !== null), b: after.map(f).filter((x): x is number => x !== null) });
  const words = (what: string, fmt: (x: number) => string) => (v: CoachVerdict) => `${what}: ${fmt(v.effect)} after you tried it (${v.n.b} against ${v.n.a} before). ${tail(v)}`;
  switch (kind) {
    case 'SC-12': {
      const err = (lo: number, hi: number) => c.input.tasksDone.filter((t) => t.completedAt >= lo && t.completedAt < hi && t.plannedMin > 0).map((t) => Math.abs(t.actualMin / t.plannedMin - 1));
      return { a: err(at - n * DAY, at), b: err(at, at + n * DAY), better: 'lower', threshold: P('practicalRatio'), unit: 'ratio', words: words('Plan error', (x) => `${x >= 0 ? '+' : ''}${Math.round(x * 100)} %`) };
    }
    case 'SC-14': {
      const { a, b } = perDay((d) => { const ps = c.input.planDays.filter((p) => p.day === d); return ps.length ? ps.filter((p) => p.doneSameDay).length / ps.length : null; });
      return { a, b, better: 'higher', threshold: P('practicalShare'), unit: 'share', words: words('Planned tasks done the same day', (x) => `${x >= 0 ? '+' : ''}${Math.round(x * 100)} points`) };
    }
    case 'SC-50': {
      const h = c.input.habits.find((x) => x.id === subject);
      if (!h) return null;
      const { a, b } = perDay((d) => (h.scheduled.includes(d) ? (h.log.includes(d) ? 1 : 0) : null));
      return { a, b, better: 'higher', threshold: P('practicalShare'), unit: 'share', words: words(`"${h.name}" done`, (x) => `${x >= 0 ? '+' : ''}${Math.round(x * 100)} points`) };
    }
    case 'SC-41': { const { a, b } = perDay((d) => ((c.days.get(d)?.workMin ?? 0) < P('workingDayMin') ? 1 : 0)); return { a, b, better: 'higher', threshold: 0.1, unit: 'share', words: words('Days off', (x) => `${x >= 0 ? '+' : ''}${Math.round(x * 7 * 10) / 10} a week`) }; }
    case 'SC-40': { const { a, b } = perDay((d) => (c.days.get(d)?.workMin ?? 0) / 60); return { a, b, better: 'lower', threshold: 0.7, unit: 'h/day', words: words('Work a day', (x) => `${x >= 0 ? '+' : ''}${Math.round(x * 10) / 10} h`) }; }
    case 'SC-23': {
      const late = (d: string) => { const a0 = dayStartOf(addDaysYMD(d, 1)); return c.work.some((s) => s.end > a0 && s.end <= a0 + 5 * 3_600_000) ? 1 : 0; };
      const { a, b } = perDay(late);
      return { a, b, better: 'lower', threshold: 0.1, unit: 'share', words: words('Late nights', (x) => `${x >= 0 ? '+' : ''}${Math.round(x * 7 * 10) / 10} a week`) };
    }
    case 'SC-21': {
      if (!c.nights) return null;
      const { a, b } = perDay((d) => c.nights!.find((x) => x.date === d)?.minutesAsleep ?? null);
      return { a, b, better: 'higher', threshold: P('practicalSleepMin'), unit: 'min', words: words('Sleep a night', (x) => `${x >= 0 ? '+' : '−'}${hm(Math.abs(x))}`) };
    }
    case 'SC-10': {
      const share = (d: string) => { const bl = c.days.get(d)?.blocks.filter((x) => x.finished !== null) ?? []; return bl.length ? bl.filter((x) => x.finished).length / bl.length : null; };
      const { a, b } = perDay(share);
      return { a, b, better: 'higher', threshold: P('practicalShare'), unit: 'share', words: words('Blocks finished', (x) => `${x >= 0 ? '+' : ''}${Math.round(x * 100)} points`) };
    }
    default: return null;
  }
}

/** A check's plain name. */
function checkTitle(kind: CoachKind, c: Ctx, subject: string): string {
  switch (kind) {
    case 'SC-12': return 'Planning closer to how long tasks take';
    case 'SC-14': return 'Moving what does not fit to tomorrow';
    case 'SC-50': { const h = c.input.habits.find((x) => x.id === subject); return h ? `A time for "${h.name}"` : 'A time for a habit'; }
    case 'SC-41': return 'A day off';
    case 'SC-40': return 'A lighter week';
    case 'SC-23': return 'Stopping before late at night';
    case 'SC-21': return 'Earlier nights';
    case 'SC-10': return 'Hard work in your good hours';
    default: return 'A change you tried';
  }
}

const USES_HEALTH: ReadonlySet<CoachKind> = new Set(['SC-20', 'SC-21']);

/** Every check, running or finished, and the verdict events that are due. */
export function checksOf(c: Ctx): { checks: CoachCheckView[]; due: CoachDue[] } {
  const checks: CoachCheckView[] = [];
  const due: CoachDue[] = [];
  const stored = new Map(c.state.verdicts.map((v) => [v.checkId, v]));
  const push = (view: CoachCheckView, ready: boolean, kind: CoachKind, subject: string): void => {
    const s = stored.get(view.id);
    if (s) { view.status = 'done'; view.verdict = { result: s.result, words: s.words, effect: s.effect, interval: s.interval, unit: s.unit, n: { a: 0, b: 0 } }; }
    else if (ready && view.verdict) {
      view.status = 'done';
      due.push({ type: 'log', event: { type: 'verdict', checkId: view.id, kind, subject, result: view.verdict.result, words: view.verdict.words, effect: view.verdict.effect, interval: view.verdict.interval, unit: view.verdict.unit, usesHealth: USES_HEALTH.has(kind) } });
    }
    checks.push(view);
  };

  for (const x of c.state.experiments) {
    const total = experimentDays(x);
    const endMs = dayStartOf(x.startDay) + total * DAY;
    const { arms, adherence, weeks } = experimentArms(c, x);
    const over = c.now >= endMs;
    const view: CoachCheckView = {
      id: x.id, kind: x.kind, design: 'abab', arms: { a: `${x.a}-minute blocks`, b: `${x.b}-minute blocks` },
      today: x.stoppedAt === null && !over ? armOn(x, c.today) : null,
      progress: { have: Math.min(total, Math.max(0, Math.floor((c.now - dayStartOf(x.startDay)) / DAY))), need: total, unit: 'days' }, adherence, status: x.stoppedAt !== null ? 'stopped' : over ? 'done' : 'running',
      title: `Block length: ${x.b} against ${x.a} minutes`, weeks,
    };
    if (over && x.stoppedAt === null) view.verdict = verdictOf(arms, x.id);
    push(view, over && x.stoppedAt === null, x.kind, `exp:${x.id}`);
    // the week's arm sets the timer once (F16)
    const arm = view.today;
    if (arm) {
      const value = arm === 'a' ? x.a : x.b;
      const weekStart = dayStartOf(x.startDay) + Math.floor((dayStartOf(c.today) - dayStartOf(x.startDay)) / DAY / x.weekDays) * x.weekDays * DAY;
      const switched = x.switches.some((s) => s.at >= weekStart);
      if (!switched) {
        // the week's switch is logged once the timer took it (a failure is tried again, audit)
        due.push({ type: 'run', command: `krnl pomo config --session ${value}`, reason: `experiment ${x.id}: this week is ${value}-minute blocks`, onDone: { type: 'experiment.switch', experimentId: x.id, arm, value } });
      }
    }
  }

  const hb = heldBackArms(c);
  if (hb.a.length || hb.b.length) {
    const ready = hb.a.length >= P('minPerArm') && hb.b.length >= P('minPerArm');
    const view: CoachCheckView = { id: 'hb:SC-03', kind: 'SC-03', design: 'held-back', arms: { a: 'held back', b: 'shown' }, today: null, progress: { have: Math.min(hb.a.length, hb.b.length), need: P('minPerArm'), unit: 'moments' }, adherence: null, status: 'running', title: 'A nudge after long stretches', means: { a: hb.a.length ? Math.round(meanOf(hb.a)) : null, b: hb.b.length ? Math.round(meanOf(hb.b)) : null, unit: 'min' } };
    if (ready) view.verdict = verdictOf(hb, 'hb:SC-03');
    push(view, ready, 'SC-03', 'nudge');
  }
  const rd = randomDayArms(c);
  if (rd.a.length || rd.b.length) {
    const ready = rd.a.length >= P('minPerArm') && rd.b.length >= P('minPerArm');
    const view: CoachCheckView = { id: 'rd:SC-20', kind: 'SC-20', design: 'random-days', arms: { a: 'held back', b: 'shown' }, today: null, progress: { have: Math.min(rd.a.length, rd.b.length), need: P('minPerArm'), unit: 'days' }, adherence: null, status: 'running', title: 'A lighter plan after a short night', means: { a: rd.a.length ? meanOf(rd.a) : null, b: rd.b.length ? meanOf(rd.b) : null, unit: 'share' } };
    if (ready) view.verdict = verdictOf(rd, 'rd:SC-20');
    push(view, ready, 'SC-20', 'day');
  }

  for (const t of c.state.acted.filter((a) => a.action === 'tried' && !['SC-02', 'SC-03', 'SC-20'].includes(a.kind))) {
    const arms = beforeAfterArms(c, t.kind, t.subject, t.at);
    if (!arms) continue;
    const id = `ba:${t.suggestionId}`;
    const ready = c.now >= t.at + P('beforeAfterDays') * DAY;
    const view: CoachCheckView = { id, kind: t.kind, design: 'before-after', arms: { a: 'before', b: 'after' }, today: null, progress: { have: Math.min(P('beforeAfterDays'), Math.floor((c.now - t.at) / DAY)), need: P('beforeAfterDays'), unit: 'days' }, adherence: null, status: 'running', title: checkTitle(t.kind, c, t.subject), means: { a: arms.a.length ? meanOf(arms.a) : null, b: arms.b.length ? meanOf(arms.b) : null, unit: arms.unit } };
    if (ready) view.verdict = verdictOf(arms, id);
    push(view, ready, t.kind, t.subject);
  }
  const running = checks.filter((x) => x.status === 'running');
  const done = checks.filter((x) => x.status !== 'running').slice(-5);
  return { checks: [...running, ...done], due };
}
