/**
 * Links audit (2026-12-12), kept as tests: the coach and Health against the
 * rest of the app (boards, the timer, tasks, calendars, tags), on temp boards
 * through the real modules. study-coach F3 F4 F28 F31, health-biometrics F84.
 */
import { describe, it, expect, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { seedBoard } from '../../../src/main/persistence/board';
import { appendTimeLog } from '../../../src/main/persistence/timelog';
import { createBoard, readBoardsIndex, switchBoard } from '../../../src/main/persistence/boards';
import { timeLogEntriesFromBoards } from '../../../src/shared/timelog/diff';
import { CoachStore, coachDirOf } from '../../../src/main/coach/store';
import { loadCoachInput } from '../../../src/main/coach/load';
import { coachDueNow, coachForWindow } from '../../../src/main/coach/service';
import { buildBlocks } from '../../../src/shared/coach/days';
import { buildCtx } from '../../../src/shared/coach/context';
import { healthWindowData } from '../../../src/main/health/report';
import { buildHealthReport } from '../../../src/shared/health/engine';
import { recentBreakRule } from '../../../src/shared/health/meaning';
import { makeTagResolver } from '../../../src/sys/insight/data';
import * as P from '../../../src/renderer/components/nodes/PomoNode/commands';
import { addDaysYMD, localYMD } from '../../../src/shared/ymd';
import type { CoachSpan } from '../../../src/shared/coach/types';

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), isPackaged: false }, ipcMain: { handle: vi.fn(), on: vi.fn() } }));

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const at = (ymd: string, hm: string): number => { const [y, m, d] = ymd.split('-').map(Number); const [h, mi] = hm.split(':').map(Number); return new Date(y!, m! - 1, d!, h!, mi!).getTime(); };
const iso = (ms: number): string => new Date(ms).toISOString();
const today = localYMD(new Date());

function newDir(sessionMin = 25): { dir: string; bp: string } {
  const dir = mkdtempSync(join(tmpdir(), 'krnl-links-'));
  const board = seedBoard() as unknown as Json;
  const pomo = board['nodes'].find((n: Json) => n['kind'] === 'pomo');
  pomo.config = { ...pomo.config, mode: 'pomodoro', sessionMin };
  const bp = join(dir, 'board.json');
  writeFileSync(bp, JSON.stringify(board));
  return { dir, bp };
}
const readBoard = (bp: string): Json => JSON.parse(readFileSync(bp, 'utf8')) as Json;
const pomoOf = (b: Json): Json => b['nodes'].find((n: Json) => n['kind'] === 'pomo' && n['isMother']);
const withPomo = (b: Json, state: Json): Json => ({ ...b, nodes: b['nodes'].map((n: Json) => (n['kind'] === 'pomo' && n['isMother'] ? { ...n, state } : n)) });
let seq = 0;
const env = (ms: number) => ({ now: () => ms, uuid: () => `rec-${++seq}` });
function commit(dir: string, prev: Json, next: Json, now: number): Json {
  const ps = timeLogEntriesFromBoards(prev as never, next as never);
  if (ps.length) appendTimeLog(dir, ps.map((p) => ({ ...p, at: iso(now) })) as never, now);
  writeFileSync(join(dir, 'board.json'), JSON.stringify(next));
  return next;
}
/** A timer script on one day: each step is a pomo command at a time. */
function timer(dir: string, bp: string, d: string, steps: Array<[(s: never, a: never, e: never) => unknown, string, Json?]>): Json {
  let b = readBoard(bp);
  for (const [fn, hm, args] of steps) {
    const s = fn(pomoOf(b)['state'] as never, (args ?? {}) as never, env(at(d, hm)) as never) as Json;
    b = commit(dir, b, withPomo(b, s), at(d, hm));
  }
  return b;
}

describe('F28 the coach\'s memory moves with its board', () => {
  it('a new board does not inherit the old board\'s experiment', () => {
    const { dir, bp } = newDir();
    new CoachStore(coachDirOf(bp)).append([{ type: 'experiment.started', experimentId: 'x1', kind: 'SC-02', a: 25, b: 35, startDay: today, order: ['a', 'b', 'a', 'b'], weekDays: 7 }]);
    const aId = readBoardsIndex(dir).activeId;
    createBoard(dir, 'Work');
    switchBoard(dir, 'Work');
    expect(existsSync(join(dir, 'boards', aId, 'coach', 'log.jsonl'))).toBe(true);
    expect(new CoachStore(coachDirOf(bp)).read()).toEqual([]);
    switchBoard(dir, aId);
    expect(new CoachStore(coachDirOf(bp)).read().some((e) => e.type === 'experiment.started')).toBe(true);
  });
});

describe('the coach\'s own timer changes', () => {
  const yesterday = addDaysYMD(today, -1);
  const setLen = (bp: string, n: number): void => { const b = readBoard(bp); pomoOf(b)['config'].sessionMin = n; writeFileSync(bp, JSON.stringify(b)); };
  const runSys = (bp: string, fail = { n: 0 }) => async (argv: string[]): Promise<{ ok: boolean; message: string }> => {
    if (fail.n > 0) { fail.n--; return { ok: false, message: 'busy' }; }
    const i = argv.indexOf('--session'); if (i >= 0) setLen(bp, Number(argv[i + 1]));
    return { ok: true, message: '' };
  };

  it('a revert never overwrites a length the user set since', async () => {
    const { bp } = newDir(25);
    new CoachStore(coachDirOf(bp)).append([{ type: 'revertDue', suggestionId: 's', on: today, command: 'krnl pomo config --session 25', set: 15 }], at(yesterday, '08:00'));
    setLen(bp, 30);
    await coachDueNow({ boardPath: () => bp, now: () => at(today, '09:00'), runSys: runSys(bp) });
    expect(pomoOf(readBoard(bp))['config'].sessionMin).toBe(30);
    expect(new CoachStore(coachDirOf(bp)).read().some((e) => e.type === 'reverted')).toBe(true);
  });

  it('runs without any window, logs "reverted" only once it worked, and tries again after a failure', async () => {
    const { bp } = newDir(25);
    new CoachStore(coachDirOf(bp)).append([{ type: 'revertDue', suggestionId: 's', on: today, command: 'krnl pomo config --session 25', set: 15 }], at(yesterday, '08:00'));
    setLen(bp, 15);
    const fail = { n: 1 };
    await coachDueNow({ boardPath: () => bp, now: () => at(today, '09:00'), runSys: runSys(bp, fail) });
    expect(pomoOf(readBoard(bp))['config'].sessionMin).toBe(15);
    expect(new CoachStore(coachDirOf(bp)).read().some((e) => e.type === 'reverted')).toBe(false);
    await coachDueNow({ boardPath: () => bp, now: () => at(today, '09:10'), runSys: runSys(bp, fail) });
    expect(pomoOf(readBoard(bp))['config'].sessionMin).toBe(25);
    expect(new CoachStore(coachDirOf(bp)).read().some((e) => e.type === 'reverted')).toBe(true);
  });
});

describe('F3 Extend continues its block', () => {
  it('the finished piece and the next with no gap are one block: finished, not stopped early, break not skipped', () => {
    const s = (id: string, a: number, b: number, completed?: boolean): CoachSpan => ({ id, kind: 'work', start: a, end: b, tag: null, taskId: 't', label: 'Thesis', manual: false, targetMin: 25, ...(completed !== undefined ? { completed } : {}) });
    const t = at(addDaysYMD(today, -1), '09:00'), M = 60_000;
    const blocks = buildBlocks([s('a', t, t + 25 * M, true), s('b', t + 25 * M, t + 40 * M, false)], [], []);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ workedMin: 40, finished: true, stoppedEarly: false });
    // a new block after a real gap stays its own
    expect(buildBlocks([s('a', t, t + 25 * M, true), s('b', t + 26 * M, t + 40 * M, false)], [], [])).toHaveLength(2);
  });
});

describe('F4 "no set time" is no plan', () => {
  it('an open task on today counts as planned 0 for the coach', () => {
    const { bp } = newDir();
    const b = readBoard(bp);
    const todo = b['nodes'].find((n: Json) => n['kind'] === 'todo');
    todo.state = { ...todo.state, items: [{ id: 'i1', text: 'Read', done: false, taskNodeId: 't1' }] };
    b['nodes'].push({ id: 't1', kind: 'todo.task', position: { x: 0, y: 0 }, state: { text: 'Read', done: false, timeOpen: true, plannedMin: 25, durationMin: 25, parentTodoId: todo.id, todoItemId: 'i1', kind: 'focus' } });
    writeFileSync(bp, JSON.stringify(b));
    const { input } = loadCoachInput(bp, { now: at(today, '09:00') });
    expect(input.openTasks.find((t) => t.id === 'i1')?.plannedMin).toBe(0);
  });
});

describe('linked calendars are events for the coach, timing only', () => {
  it('a lecture in a linked calendar stops the break nudge, and its title is never read', () => {
    const { bp } = newDir();
    const b = readBoard(bp);
    b['calendarLinks'] = [{ id: 'l1', kind: 'ics', name: 'Uni', color: 'teal', on: true, events: [{ id: 'e1', title: 'Statistics lecture', start: `${today}T10:30`, end: `${today}T12:00` }] }];
    writeFileSync(bp, JSON.stringify(b));
    const { input } = loadCoachInput(bp, { now: at(today, '11:00') });
    const on = input.events.filter((e) => e.start <= at(today, '11:00') && e.end > at(today, '11:00'));
    expect(on).toHaveLength(1);
    expect(JSON.stringify(input.events)).not.toContain('Statistics lecture');
  });
});

describe('F31 the coach sees effort', () => {
  it('Health writes the session summaries; the live effort is passed in', async () => {
    const { dir, bp } = newDir();
    const { HealthStore } = await import('../../../src/main/health/store');
    const { makeDemo } = await import('../../../src/shared/health/synthetic');
    const store = new HealthStore(join(dir, 'health'));
    const demo = makeDemo({ from: addDaysYMD(today, -30), to: today, spans: [], now: at(today, '23:59') });
    for (const d of demo.days) { const x = { ...d }; delete x.demo; store.writeDay(x); }
    store.patchState({ v: 1, connected: true });
    appendTimeLog(dir, demo.spans.filter((s) => s.start < at(today, '00:00')).map((s, i) => ({ type: 'span.closed', spanId: `s${i}`, taskId: null, taskText: s.label || 'Study', tag: s.tag ?? 'study', kind: 'work', startedAt: iso(s.start), endedAt: iso(s.end), at: iso(s.end) })) as never);
    healthWindowData(bp, { date: today, rangeDays: 30, live: null }, at(today, '09:00'));
    expect(existsSync(join(dir, 'health', 'summaries.json'))).toBe(true);
    expect(loadCoachInput(bp, { now: at(today, '09:00') }).input.effort?.length).toBeGreaterThan(0);
    // the running session's effort reaches the engine through the service
    let seen: unknown = 'not asked';
    await coachForWindow({ boardPath: () => bp, now: () => at(today, '09:00'), runSys: async () => ({ ok: true, message: '' }), liveEffort: () => { seen = 'asked'; return { load: 70, ageMin: 1 }; } }, 'in-block', { start: at(today, '08:30'), label: 'Study', tag: 'study' });
    expect(seen).toBe('asked');
  });
});

describe('one number for the same work', () => {
  it('a paused block counts its pieces in Health\'s day focus (44, not 53)', () => {
    const { dir, bp } = newDir(25);
    const d = addDaysYMD(today, -1);
    timer(dir, bp, d, [[P.pomoStart as never, '09:00', { label: 'Thesis' }], [P.pomoPause as never, '09:20'], [P.pomoResume as never, '09:29'], [P.pomoStop as never, '09:53']]);
    const data = healthWindowData(bp, { date: d, rangeDays: 14, live: null }, at(today, '08:00'));
    expect(data.report.days.find((x) => x.date === d)?.focusMin).toBe(44);
    expect(data.meaning.rows.length === 0 || data.meaning.rows.every((r) => r.worked <= 44)).toBe(true);
  });

  it('Health and the coach answer the break question with one rule', () => {
    const work: Array<{ id: string; start: number; end: number }> = [];
    for (let i = 12; i >= 1; i--) { const d = addDaysYMD(today, -i); work.push({ id: `a${i}`, start: at(d, '09:00'), end: at(d, '09:30') }, { id: `b${i}`, start: at(d, '09:40'), end: at(d, '10:10') }); }
    work.push({ id: 'old', start: at(addDaysYMD(today, -40), '08:00'), end: at(addDaysYMD(today, -40), '11:00') });
    const health = recentBreakRule(work, today);
    const spans: CoachSpan[] = work.map((w) => ({ ...w, kind: 'work', tag: null, taskId: null, label: 'x', manual: false }));
    const { input } = loadCoachInput(newDir().bp, { now: at(today, '11:00') });
    const ctx = buildCtx({ ...input, spans });
    expect(ctx.usual.breakAfter).toBe(health.breakAfter);
    expect(ctx.usual.stretchMin).toBe(health.stretchMin);
  });

  it('a logged span, Health and the coach all carry the task\'s own tag', () => {
    const { dir, bp } = newDir();
    let b = readBoard(bp);
    const todo = b['nodes'].find((n: Json) => n['kind'] === 'todo');
    todo.state = { ...todo.state, items: [{ id: 'i1', text: 'Email the professor about the exam', done: false, taskNodeId: 't1', tag: 'work' }] };
    b['nodes'].push({ id: 't1', kind: 'todo.task', position: { x: 0, y: 0 }, state: { text: 'Email the professor about the exam', done: false, plannedMin: 25, parentTodoId: todo.id, todoItemId: 'i1', kind: 'focus' } });
    writeFileSync(bp, JSON.stringify(b));
    const d = addDaysYMD(today, -1);
    b = timer(dir, bp, d, [[P.pomoStart as never, '09:00', { label: 'Email the professor about the exam', activeTaskId: 't1' }], [P.pomoStop as never, '09:30']]);
    const rule = makeTagResolver(b['nodes'], [])('t1', 'Email the professor about the exam', null);
    expect(rule).toBe('work');
    expect(loadCoachInput(bp, { now: at(today, '09:00') }).input.spans.find((s) => s.kind === 'work')?.tag).toBe(rule);
    const data = healthWindowData(bp, { date: d, rangeDays: 14, live: null }, at(today, '08:00'));
    expect(data.meaning.rows.every((r) => r.tag === rule)).toBe(true);
  });

  it('a task switch in a pause: one coach block (a retag, F3), one Health row per task (F70), the same minutes', () => {
    const { dir, bp } = newDir(25);
    const d = addDaysYMD(today, -1);
    timer(dir, bp, d, [[P.pomoStart as never, '09:00', { label: 'A', activeTaskId: 'ta' }], [P.pomoPause as never, '09:20'], [P.pomoSetTag as never, '09:21', { taskId: 'tb', label: 'B' }], [P.pomoResume as never, '09:22'], [P.pomoStop as never, '09:45']]);
    const { input } = loadCoachInput(bp, { now: at(today, '09:00') });
    const ctx = buildCtx(input);
    const blocks = ctx.blocks.filter((x) => x.day === d);
    const data = healthWindowData(bp, { date: d, rangeDays: 14, live: null }, at(today, '08:00'));
    expect(blocks).toHaveLength(1);
    expect(data.report.days.find((x) => x.date === d)?.focusMin).toBe(Math.round(blocks[0]!.workedMin));
  });
});

describe('the same health engine on its own', () => {
  it('two logs of the same hour count once in the day focus', () => {
    const d = addDaysYMD(today, -1);
    const spans = [{ id: 'a', taskId: null, label: 'x', tag: null, kind: 'work' as const, start: at(d, '09:00'), end: at(d, '10:00') }, { id: 'b', taskId: null, label: 'y', tag: null, kind: 'work' as const, start: at(d, '09:30'), end: at(d, '10:00') }];
    const r = buildHealthReport({ days: [], daily: { v: 1, days: {} }, spans, from: d, to: d, now: at(today, '08:00') });
    expect(r.days[0]?.focusMin).toBe(60);
  });
});
