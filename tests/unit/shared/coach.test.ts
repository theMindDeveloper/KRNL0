// Study coach (Decision 75, docs/06-requirements/study-coach.md). One test per
// F# / Gherkin scenario where the engine owns it.
import { describe, expect, it } from 'vitest';
import { mkdtempSync, existsSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  coachOf, foldCoachLog, makeCoachEvent, neverWordsIn, parseCoachLog,
  type CoachInput, type CoachLogEvent, type CoachLogPayload, type CoachOutput, type CoachSpan, type CoachKind,
} from '../../../src/shared/coach';
import { buildBlocks, cleanWork } from '../../../src/shared/coach/days';
import { verdictOf } from '../../../src/shared/coach/checks';
import { timeLogEntriesFromBoards } from '../../../src/shared/timelog/diff';
import { runCoach } from '../../../src/sys/commands/coach';

const at = (daysAgo: number, h: number, mi = 0): number => new Date(2026, 11, 11 - daysAgo, h, mi).getTime();
const NOW = at(0, 9, 0);
const ymd = (daysAgo: number): string => { const d = new Date(2026, 11, 11 - daysAgo); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let n = 0;
function work(daysAgo: number, h: number, mi: number, len: number, o: Partial<CoachSpan> = {}): CoachSpan {
  const s = at(daysAgo, h, mi);
  return { id: `s${n++}`, kind: 'work', start: s, end: s + len * 60_000, tag: 'study', taskId: null, label: 'x', manual: false, targetMin: 25, completed: len >= 25, ...o };
}
const usualDay = (d: number): CoachSpan[] => [work(d, 9, 0, 25), work(d, 9, 30, 25), work(d, 14, 0, 25)];
function history(days = 30, perDay: (d: number) => CoachSpan[] = usualDay): CoachSpan[] {
  const out: CoachSpan[] = [];
  for (let d = days; d >= 1; d--) out.push(...perDay(d));
  return out;
}
function input(o: Partial<CoachInput> = {}): CoachInput {
  return {
    now: NOW, spans: history(), tasksDone: [], openTasks: [], planDays: [], habits: [], events: [], nights: null, effort: null,
    liveEffort: null, watchDataAt: null, timer: { mode: 'pomodoro', sessionMin: 25, shortBreakMin: 5 }, running: null, log: [],
    health: 'absent', demo: false, moment: 'open', all: true, ...o,
  };
}
const ev = (p: CoachLogPayload, t: number): CoachLogEvent => makeCoachEvent(p, t);
const kinds = (o: CoachOutput): CoachKind[] => o.suggestions.map((s) => s.kind);
const silentOf = (o: CoachOutput, k: CoachKind) => o.silent?.find((s) => s.kind === k);
/** Forces a lot-checked kind to show: its check already said it helps (no more lots). */
const helped = (kind: 'SC-03' | 'SC-20'): CoachLogEvent => ev({ type: 'verdict', checkId: kind === 'SC-03' ? 'hb:SC-03' : 'rd:SC-20', kind, subject: 'x', result: 'helped', words: '', effect: 1, interval: [0.5, 2], unit: 'x', usesHealth: false }, at(40, 12));
function nights(count: number, minutes: (d: number) => number): NonNullable<CoachInput['nights']> {
  return Array.from({ length: count }, (_, i) => { const d = count - 1 - i; const end = at(d, 7, 0); const m = minutes(d); return { date: ymd(d), start: end - (m + 20) * 60_000, end, minutesAsleep: m, minutesInBed: m + 20 }; });
}

describe('F2–F5 clean history, blocks and stretches', () => {
  it('F3 a pause does not split a block; F5 stopped early and skipped breaks', () => {
    const w = cleanWork([work(1, 9, 0, 20, { completed: false }), work(1, 9, 22, 23, { completed: false }), work(1, 10, 0, 19, { completed: false }), work(1, 11, 0, 25), work(1, 11, 26, 25)]);
    const b = buildBlocks(w, [], []);
    expect(b[0]!.workedMin).toBe(43);
    expect(b[1]!.stoppedEarly).toBe(true);
    expect(b[2]!.finished).toBe(true);
    expect(b[2]!.skippedBreakAfter).toBe(true);
  });
  it('F2 manual spans are never stopped early; a block ended by an event is not either; forgotten timers are left out', () => {
    const w = cleanWork([work(1, 9, 0, 10, { manual: true, completed: false }), work(1, 12, 0, 10, { completed: false }), work(1, 15, 0, 300)]);
    const b = buildBlocks(w, [{ start: at(1, 12, 10), end: at(1, 13, 0), title: 'Class' }], []);
    expect(b).toHaveLength(2);
    expect(b[0]!.stoppedEarly).toBeNull();
    expect(b[1]!.stoppedEarly).toBe(false);
  });
  it('F4 the length comes from the span, else the setting the coach saw then', () => {
    const w = cleanWork([work(1, 9, 0, 40, { targetMin: 40 }), work(1, 11, 0, 20, { targetMin: undefined as unknown as number })].map((s) => { if (s.targetMin === undefined) { const { targetMin: _t, ...r } = s; return r as CoachSpan; } return s; }));
    const log = [ev({ type: 'config.seen', sessionMin: 30, shortBreakMin: 5, mode: 'pomodoro' }, at(5, 8))];
    const b = buildBlocks(w, [], log);
    expect(b[0]!.targetMin).toBe(40);
    expect(b[1]!.targetMin).toBe(30);
  });
  it('O7 the time log writes the timer length on a pomodoro work span', () => {
    const pomo = (history: unknown[]) => ({ id: 'p', kind: 'pomo', state: { durationMin: 35, history }, config: { mode: 'pomodoro' } });
    const rec = { id: 'r1', startedAt: '2026-12-10T09:00:00.000Z', endedAt: '2026-12-10T09:35:00.000Z', label: 'x', kind: 'work', completed: true };
    const out = timeLogEntriesFromBoards({ nodes: [pomo([])] }, { nodes: [pomo([rec])] });
    expect(out.find((e) => e.type === 'span.closed')).toMatchObject({ targetMin: 35 });
  });
});

describe('F17 learning period and F6 baselines', () => {
  it('9 working days: still learning, nothing proactive', () => {
    const o = coachOf(input({ spans: history(9) }));
    expect(o.status).toBe('learning');
    expect(o.learning).toMatchObject({ days: 9, needDays: 14 });
    expect(o.suggestions).toEqual([]);
  });
  it('months of history count from the first day', () => {
    expect(coachOf(input({ spans: history(60) })).status).toBe('ready');
  });
  it('baselines say their n and window', () => {
    const b = coachOf(input()).baselines.find((x) => x.id === 'usualStretchMin')!;
    expect(b.value).toBe(25);
    expect(b.window).toBe('10 working days');
  });
});

describe('the kinds', () => {
  it('F7 SC-03 a break after 95 minutes in observe mode stops the timer', () => {
    const o = coachOf(input({ moment: 'in-block', timer: { mode: 'observe', sessionMin: 25, shortBreakMin: 5 }, running: { start: at(0, 7, 25), label: 'Thesis', tag: 'study' }, log: [helped('SC-03')] }));
    const s = o.suggestions.find((x) => x.kind === 'SC-03')!;
    expect(s.actions?.[0]?.command).toBe('krnl pomo stop');
    expect(s.text).toContain('1 h 35');
  });
  it('F7 the coach and the Health window agree on when a break is due (breakRuleOf)', () => {
    // usual stretches of 25 minutes (under 40): due at 60, not 90
    const at65 = coachOf(input({ moment: 'in-block', running: { start: at(0, 7, 55), label: 'x', tag: null }, log: [helped('SC-03')] }));
    expect(at65.suggestions.find((x) => x.kind === 'SC-03')?.details).toMatchObject({ threshold: 60, usualStretchMin: 25 });
    const spans = history(30, (d) => [work(d, 9, 0, 50, { targetMin: 50 }), work(d, 14, 0, 50, { targetMin: 50 })]);
    const at65long = coachOf(input({ spans, moment: 'in-block', running: { start: at(0, 7, 55), label: 'x', tag: null }, log: [helped('SC-03')] }));
    expect(at65long.silent?.find((x) => x.kind === 'SC-03')?.detail).toBe('stretch 65 of 90 min');
  });
  it('F7 silent while an event is on; effort is never the reason alone', () => {
    const run = { start: at(0, 7, 25), label: 'x', tag: null };
    const busy = coachOf(input({ moment: 'in-block', running: run, log: [helped('SC-03')], events: [{ start: at(0, 8, 30), end: at(0, 10), title: 'Exam' }] }));
    expect(silentOf(busy, 'SC-03')?.reason).toBe('not-applicable');
    const early = coachOf(input({ moment: 'in-block', running: { start: at(0, 8, 20), label: 'x', tag: null }, liveEffort: { load: 90, ageMin: 2 }, health: 'user', log: [helped('SC-03')] }));
    expect(silentOf(early, 'SC-03')?.reason).toBe('threshold');
  });
  it('F24 the break nudge is held back by lot before any Try it, and logged', () => {
    let held = 0;
    for (let i = 0; i < 12; i++) {
      const o = coachOf(input({ moment: 'in-block', running: { start: at(0, 7, 0 + i), label: 'x', tag: null } }));
      if (silentOf(o, 'SC-03')?.reason === 'held-back') { held++; expect(o.due.some((d) => d.type === 'log' && d.event.type === 'heldBack')).toBe(true); }
    }
    expect(held).toBeGreaterThan(0);
    expect(held).toBeLessThan(12);
  });
  it('F8 SC-12 offers a longer plan inline when tasks run long', () => {
    const tasksDone = Array.from({ length: 12 }, (_, i) => ({ taskId: `t${i}`, tag: 'writing', plannedMin: 30, actualMin: 40.5, completedAt: at(i + 1, 17) }));
    const o = coachOf(input({ tasksDone, moment: 'task-length', taskLength: { taskRef: 'abcd', tag: 'writing', plannedMin: 30 } }));
    const s = o.suggestions.find((x) => x.kind === 'SC-12')!;
    expect(s.actions?.[0]?.command).toBe('krnl task duration abcd 40');
    expect(s.text).toContain('about a third longer than');
  });
  it('F9 SC-14 too much planned, but not after 15:00', () => {
    const openTasks = [{ id: 'i1', taskRef: 'k1', text: 'Big essay', tag: 'writing', plannedMin: 200, scheduledFor: `${ymd(0)}T10:00`, dueOn: null }];
    expect(kinds(coachOf(input({ openTasks })))).toContain('SC-14');
    expect(silentOf(coachOf(input({ openTasks, now: at(0, 15, 30) })), 'SC-14')?.reason).toBe('moment');
  });
  it('F10 SC-50 a habit without a time; F18 SC-14 wins the day over it', () => {
    const habit = { id: 'h1', name: 'Read 20 pages', createdAt: new Date(at(50, 8)).toISOString(), log: [ymd(3), ymd(10), ymd(15)], scheduled: Array.from({ length: 42 }, (_, i) => ymd(i + 1)), hasTime: false, perWeek: null, archived: false, daysArg: '--daily' };
    const alone = coachOf(input({ habits: [habit] }));
    expect(alone.suggestions[0]?.kind).toBe('SC-50');
    const openTasks = [{ id: 'i1', taskRef: 'k1', text: 'Big essay', tag: 'writing', plannedMin: 200, scheduledFor: `${ymd(0)}T10:00`, dueOn: null }];
    const both = coachOf(input({ habits: [habit], openTasks }));
    expect(kinds(both)).toEqual(['SC-14']);
    expect(silentOf(both, 'SC-50')?.reason).toBe('budget');
  });
  it('F11 SC-41 no day off, silent in a crunch', () => {
    const spans = history(30, (d) => [work(d, 9, 0, 70, { targetMin: 70 }), work(d, 11, 0, 70, { targetMin: 70 })]);
    expect(kinds(coachOf(input({ spans })))).toContain('SC-41');
    const crunch = coachOf(input({ spans, log: [ev({ type: 'crunch', until: ymd(-5) }, at(1, 9))] }));
    expect(silentOf(crunch, 'SC-41')?.reason).toBe('crunch');
  });
  it('F12 SC-23 late-night work', () => {
    const spans = history(30, (d) => [...usualDay(d), ...(d <= 4 ? [work(d, 23, 30, 60, { targetMin: 60 })] : [])]);
    const o = coachOf(input({ spans }));
    const s = [...o.suggestions, ...o.watch].find((x) => x.kind === 'SC-23') ?? null;
    expect(s?.text ?? silentOf(o, 'SC-23')?.detail).toMatch(/late on \d nights|budget|one a day/);
  });
  it('F13 SC-20 after a short night: words lead with the plan, a broken night is silent', () => {
    const base = { health: 'user' as const, watchDataAt: NOW - 3_600_000, log: [helped('SC-20')] };
    const o = coachOf(input({ ...base, nights: nights(20, (d) => (d === 0 ? 340 : 450)) }));
    const s = o.suggestions.find((x) => x.kind === 'SC-20')!;
    expect(s.text).toMatch(/Put your hardest task early/);
    expect(neverWordsIn(s.text)).toEqual([]);
    expect(s.actions?.[0]?.command).toBe('krnl pomo config --session 20');
    const broken = nights(20, (d) => (d === 0 ? 120 : 450)).map((x) => (x.date === ymd(0) ? { ...x, minutesInBed: 150 } : x));
    expect(silentOf(coachOf(input({ ...base, nights: broken })), 'SC-20')?.reason).toBe('stale');
  });
  it('F14 SC-21 a short week', () => {
    const o = coachOf(input({ health: 'user', watchDataAt: NOW - 3_600_000, nights: nights(20, (d) => (d < 7 ? (d === 3 ? 450 : 380) : 450)) }));
    expect(o.suggestions.find((x) => x.kind === 'SC-21')?.text).toMatch(/averaged 6 h 30/);
  });
  it('F16 SC-02 longer blocks as an experiment, never a claim of a best length', () => {
    const spans = history(30, (d) => [work(d, 9, 0, 25), work(d, 9, 26, 25), work(d, 9, 52, 25), work(d, 10, 18, 25)]);
    const o = coachOf(input({ spans, moment: 'block-end' }));
    const s = o.suggestions.find((x) => x.kind === 'SC-02')!;
    expect(s.actions?.[0]?.command).toBe('krnl coach experiment start SC-02 --a 25 --b 35');
    expect(s.text).not.toMatch(/best/i);
  });
});

describe('quiet rules', () => {
  const spans = history(30, (d) => [work(d, 9, 0, 25), work(d, 9, 26, 25), work(d, 9, 52, 25), work(d, 10, 18, 25)]);
  it('F20 quiet hours', () => {
    expect(silentOf(coachOf(input({ spans, moment: 'block-end', now: at(0, 23) })), 'SC-02')?.reason).toBe('quiet-hours');
  });
  it('F19 cooldown after it was shown', () => {
    const log = [ev({ type: 'shown', suggestionId: `SC-02:longer:25:${ymd(3)}`, kind: 'SC-02', subject: 'longer:25', usesHealth: false, proactive: true }, at(3, 10))];
    expect(silentOf(coachOf(input({ spans, moment: 'block-end', log })), 'SC-02')?.reason).toBe('cooldown');
  });
  it('F21 a day off', () => {
    expect(silentOf(coachOf(input({ spans, moment: 'block-end', log: [ev({ type: 'dayOff', day: ymd(0) }, at(0, 7))] })), 'SC-02')?.reason).toBe('day-off');
  });
  it('F19 fade: five ignored in a row', () => {
    const log = [5, 4, 3, 2, 1].map((d) => ev({ type: 'shown', suggestionId: `SC-50:h${d}:${ymd(d)}`, kind: 'SC-50', subject: `h${d}`, usesHealth: false, proactive: true }, at(d, 10)));
    expect(silentOf(coachOf(input({ spans, moment: 'block-end', log })), 'SC-02')?.reason).toBe('budget');
  });
  it('F18 the day\'s one stays the day\'s one', () => {
    const id = `SC-02:longer:25:${ymd(0)}`;
    const log = [ev({ type: 'shown', suggestionId: id, kind: 'SC-02', subject: 'longer:25', usesHealth: false, proactive: true }, at(0, 8))];
    expect(coachOf(input({ spans, moment: 'block-end', log })).suggestions.map((s) => s.id)).toEqual([id]);
  });
  it('F27 no clear difference rests 90 days', () => {
    const log = [ev({ type: 'verdict', checkId: 'x1', kind: 'SC-02', subject: 'longer:25', result: 'unclear', words: '', effect: 0, interval: [-1, 1], unit: 'min/day', usesHealth: false }, at(20, 9))];
    expect(silentOf(coachOf(input({ spans, moment: 'block-end', log })), 'SC-02')?.reason).toBe('retired');
  });
  it('F26 Don\'t suggest this mutes the kind until unmuted', () => {
    const mute = ev({ type: 'acted', suggestionId: 'SC-02:longer:25:x', kind: 'SC-02', subject: 'longer:25', action: 'dontSuggest', usesHealth: false }, at(2, 9));
    expect(silentOf(coachOf(input({ spans, moment: 'block-end', log: [mute] })), 'SC-02')?.reason).toBe('muted');
    expect(kinds(coachOf(input({ spans, moment: 'block-end', log: [mute, ev({ type: 'unmuted', kind: 'SC-02' }, at(1, 9))] })))).toContain('SC-02');
  });
});

describe('F23 words', () => {
  it('the never-list catches what the coach may never say', () => {
    expect(neverWordsIn('You slept badly and look stressed; HRV was low.')).toHaveLength(3);
    expect(neverWordsIn('You have worked 1 h 45 without a real break.')).toEqual([]);
  });
});

describe('F24–F27 checks', () => {
  it('helped needs the interval to exclude zero and the practical threshold', () => {
    const words = () => '';
    const unclear = verdictOf({ a: [0, 30, 10, 20, 5, 25, 15, 0, 30, 10], b: [10, 25, 20, 40, 0, 30, 15, 10, 35, 25], better: 'higher', threshold: 15, unit: 'min/day', words }, 's');
    expect(unclear.result).toBe('unclear');
    const clear = verdictOf({ a: [60, 62, 58, 61, 59, 60, 63, 57, 60, 61], b: [90, 92, 88, 91, 89, 90, 93, 87, 90, 91], better: 'higher', threshold: 15, unit: 'min/day', words }, 's');
    expect(clear.result).toBe('helped');
    expect(clear.interval[0]).toBeGreaterThan(0);
  });
  it('an ABAB experiment sets this week\'s timer once and says which arm today is', () => {
    const log = [ev({ type: 'experiment.started', experimentId: 'x1', kind: 'SC-02', a: 25, b: 35, startDay: ymd(8), order: ['a', 'b', 'a', 'b'], weekDays: 7 }, at(8, 8))];
    const o = coachOf(input({ log }));
    const x = o.checks.find((c) => c.id === 'x1')!;
    expect(x.today).toBe('b');
    // the week's switch is logged only once the timer took it (audit: a failure is tried again)
    expect(o.due).toContainEqual({ type: 'run', command: 'krnl pomo config --session 35', reason: expect.any(String), onDone: { type: 'experiment.switch', experimentId: 'x1', arm: 'b', value: 35 } });
  });
});

describe('F28 memory, F33 health withheld, NF4 determinism, NF2 speed', () => {
  it('bad and unknown lines are skipped; forget blanks health-fed verdicts', () => {
    const good = makeCoachEvent({ type: 'verdict', checkId: 'rd:SC-20', kind: 'SC-20', subject: 'day', result: 'helped', words: 'On short-night days…', effect: 0.2, interval: [0.1, 0.3], unit: 'share', usesHealth: true }, at(3, 9));
    const forgot = makeCoachEvent({ type: 'healthForgotten' }, at(1, 9));
    const text = ['not json', JSON.stringify({ v: 1, id: 'z', at: new Date().toISOString(), type: 'future.thing' }), JSON.stringify(good), JSON.stringify(forgot)].join('\n');
    const log = parseCoachLog(text);
    expect(log).toHaveLength(2);
    expect(foldCoachLog(log).verdicts[0]!.words).toBe('Based on health data that was deleted.');
  });
  it('without the user\'s OK an assistant gets the timer tier and is told why', () => {
    const o = coachOf(input({ health: 'withheld', watchDataAt: NOW, nights: nights(20, (d) => (d === 0 ? 300 : 450)) }));
    expect(o.tier).toBe('timer');
    expect(o.withheld).toEqual(['health']);
    expect(o.suggestions.some((s) => s.usesHealth)).toBe(false);
    expect(o.baselines.some((b) => b.usesHealth)).toBe(false);
  });
  it('the same input gives the same output', () => {
    const i = input({ moment: 'in-block', running: { start: at(0, 7, 0), label: 'x', tag: null } });
    expect(JSON.stringify(coachOf(i))).toBe(JSON.stringify(coachOf(i)));
  });
  it('a year of history runs well inside the budget', () => {
    const spans = history(365, (d) => Array.from({ length: 12 }, (_, k) => work(d, 7 + k, 0, 25 + (k % 3) * 10, { tag: ['study', 'code', 'writing'][k % 3]! })));
    const i = input({ spans, health: 'user', watchDataAt: NOW, nights: nights(365, (d) => 380 + (d % 5) * 20), moment: 'open' });
    coachOf(i);
    const t0 = performance.now();
    coachOf(i);
    expect(performance.now() - t0).toBeLessThan(100); // 50 ms budget, ×2 for CI
  });
});

describe('F32 krnl coach', () => {
  it('a read writes nothing; an answer does; --json is the krnl.read/1 envelope', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'coach-'));
    const boardPath = join(dir, 'board.json');
    writeFileSync(boardPath, JSON.stringify({ version: 1, schemaVersion: 2, savedAt: new Date().toISOString(), viewport: { x: 0, y: 0, zoom: 1 }, nodes: [], edges: [], layoutMode: 'canvas' }));
    const ctx = { boardPath, now: () => NOW };
    const r = await runCoach(ctx, 'list', ['--all', '--json']);
    expect(JSON.parse(r.message!)).toMatchObject({ schema: 'krnl.read/1', command: 'coach list' });
    expect(existsSync(join(dir, 'coach', 'log.jsonl'))).toBe(false);
    await runCoach(ctx, 'dayoff', []);
    expect(readFileSync(join(dir, 'coach', 'log.jsonl'), 'utf8')).toContain('"type":"dayOff"');
    const e = await runCoach(ctx, 'explain', ['sc03']);
    expect(e.message).toContain('source: R SC-03');
  });
});
