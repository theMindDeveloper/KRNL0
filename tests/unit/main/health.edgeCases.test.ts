/**
 * Edge cases from the QA pass (2026-12-12), on real temp files and the same
 * healthWindowData the app uses. health-biometrics F73-F77.
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { healthWindowData, liveSpanOf } from '../../../src/main/health/report';
import { HealthStore } from '../../../src/main/health/store';
import { makeDemo } from '../../../src/shared/health/synthetic';
import { buildHealthReport } from '../../../src/shared/health/engine';
import { FORGOTTEN_MIN } from '../../../src/shared/health/session';
import { runningStretchStart, stretchesOf } from '../../../src/shared/health/meaning';
import { joinBlocks, workMinutesIn } from '../../../src/shared/health/spans';
import { addDaysYMD, localYMD } from '../../../src/shared/ymd';
import { breakOf } from '../../../src/renderer/components/nodes/HealthNode/useLiveSession';
import { sessionEdge } from '../../../src/renderer/store/healthAutoSync';
import { P } from '../../../src/shared/coach/params';
import type { WorkSpan } from '../../../src/shared/health/types';

const today = '2026-12-10';
const at = (ymd: string, hm: string): number => { const [y, m, d] = ymd.split('-').map(Number); const [h, mi, s] = hm.split(':').map(Number); return new Date(y!, m! - 1, d!, h!, mi!, s ?? 0).getTime(); };
const T = (hm: string) => at(today, hm);
const iso = (ms: number) => new Date(ms).toISOString();
const MIN = 60_000;

function board(spans: Array<[number, number, string?]>): { bp: string; dir: string; store: HealthStore } {
  const dir = mkdtempSync(join(tmpdir(), 'krnl-edge-'));
  writeFileSync(join(dir, 'board.json'), JSON.stringify({ nodes: [] }));
  const store = new HealthStore(join(dir, 'health'));
  const demo = makeDemo({ from: addDaysYMD(today, -30), to: today, spans: [], now: at(today, '23:59') });
  for (const d of demo.days) { const x = { ...d }; delete x.demo; store.writeDay(x); }
  store.mergeDaily(Object.fromEntries(Object.entries(demo.daily).map(([k, v]) => { const c = { ...v }; delete c.demo; return [k, c]; })), {});
  store.patchState({ connected: true });
  const all: Array<[number, number, string?]> = [...demo.spans.filter((s) => s.start < T('00:00')).map((s) => [s.start, s.end] as [number, number]), ...spans];
  mkdirSync(join(dir, 'timelog'), { recursive: true });
  const byMonth: Record<string, string[]> = {};
  for (const [a, b, label] of all) (byMonth[localYMD(new Date(a)).slice(0, 7)] ??= []).push(JSON.stringify({ type: 'span.closed', spanId: randomUUID(), taskId: 't1', taskText: label ?? 'Study', tag: 'study', kind: 'work', startedAt: iso(a), endedAt: iso(b), v: 1, id: randomUUID(), at: iso(b) }));
  for (const [mo, lines] of Object.entries(byMonth)) writeFileSync(join(dir, 'timelog', `${mo}.jsonl`), lines.join('\n') + '\n');
  return { bp: join(dir, 'board.json'), dir, store };
}
const read = (bp: string, now: number, liveStart: number | null = null) =>
  healthWindowData(bp, { date: localYMD(new Date(now)), rangeDays: 30, live: liveStart === null ? null : { start: liveStart, label: 'Study', tag: 'study', taskId: 't1' } }, now).meaning;

describe('F73 a half-written daily.json never costs the nights', () => {
  it('it is moved aside and the last good copy comes back; the next merge keeps every night', () => {
    const { dir, store } = board([]);
    const before = Object.keys(store.readDaily().days).length;
    expect(before).toBeGreaterThan(20);
    writeFileSync(join(dir, 'health', 'daily.json'), '{"v":1,"days":{"2026-1');
    expect(Object.keys(store.readDaily().days)).toHaveLength(before);
    store.mergeDaily({ [today]: { restingHr: 60 } });
    expect(Object.keys(store.readDaily().days).length).toBeGreaterThanOrEqual(before);
    expect(readdirSync(join(dir, 'health')).some((f) => /^daily\.corrupt-\d+\.json$/.test(f))).toBe(true);
  });

  it('a garbage state.json comes back from its good copy (live heart rate settings kept)', () => {
    const { dir, store } = board([]);
    store.patchState({ live: { on: true, device: { id: 'a', name: 'Google Fitbit Air' } } });
    writeFileSync(join(dir, 'health', 'state.json'), 'garbage');
    expect(store.readState()).toMatchObject({ connected: true, live: { on: true } });
  });
});

describe('F74 Focused is the union of work time; odd spans make no odd rows', () => {
  it('a timer hour and the same half hour logged by hand count 90, not 120; a duplicate counts once', () => {
    expect(read(board([[T('10:00'), T('11:00')], [T('10:30'), T('11:30'), 'Logged by hand']]).bp, T('15:00')).soFar.workedMin).toBe(90);
    expect(read(board([[T('10:00'), T('11:00')], [T('10:00'), T('11:00')]]).bp, T('15:00')).soFar.workedMin).toBe(60);
    const w = (a: number, b: number): WorkSpan => ({ id: String(a), taskId: null, label: '', tag: null, kind: 'work', start: a, end: b });
    expect(workMinutesIn([w(0, 60 * MIN), w(30 * MIN, 90 * MIN), w(120 * MIN, 130 * MIN)], 0, 200 * MIN)).toBe(100);
  });

  it('a 5-second Start and Stop is no row; a span ending in the future ends now; one starting after now is no row', () => {
    const m = read(board([[T('14:00:00'), T('14:00:05')]]).bp, T('15:00'));
    expect(m.rows).toEqual([]);
    const f = read(board([[T('14:00'), T('17:00')], [T('16:00'), T('17:00')]]).bp, T('15:00'));
    expect(f.rows.map((r) => `${r.from}-${r.to}`)).toEqual(['840-900']);
    for (const r of f.rows) expect(r.to).toBeGreaterThanOrEqual(r.from);
  });
});

describe('F75 a timer left running', () => {
  it('one rule: the coach\'s limit is the health limit (4 h)', () => {
    expect(FORGOTTEN_MIN).toBe(240);
    expect(P('forgottenTimerMin')).toBe(FORGOTTEN_MIN);
  });

  it('a logged 10 h span counts in Focused but is not scored, not a stretch, and does not carry a stretch', () => {
    const { bp } = board([[T('05:00'), T('15:00')]]);
    const m = read(bp, T('16:00'));
    expect(m.soFar.workedMin).toBe(600);
    const demo = makeDemo({ from: addDaysYMD(today, -30), to: today, spans: [], now: T('23:59') });
    const long = { id: 'long', taskId: null, label: 'Study', tag: 'study', kind: 'work' as const, start: T('05:00'), end: T('15:00') };
    const r = buildHealthReport({ days: demo.days, daily: { v: 1, days: demo.daily }, spans: [long], from: addDaysYMD(today, -13), to: today, now: T('16:00') });
    expect(r.sessions.find((s) => s.id === 'long')).toMatchObject({ status: 'insufficient', forgotten: true });
    expect(stretchesOf([{ id: 'long', start: iso(T('05:00')), end: iso(T('15:00')) }]).stretches).toEqual([]);
    expect(runningStretchStart([{ start: T('05:00'), end: T('15:00') }], T('15:02'))).toBe(T('15:02'));
  });

  it('a timer running 10 h, or 13 h since last night, stays a running session marked "timer left running?"', () => {
    const ten = read(board([]).bp, T('23:00'), T('13:00'));
    expect(ten.live).not.toBeNull();
    expect(ten.live!.forgotten).toBe(true);
    expect(ten.soFar.workedMin).toBe(600);
    const thirteen = read(board([]).bp, T('23:30'), at(addDaysYMD(today, -1), '22:30'));
    expect(thirteen.live).not.toBeNull();
    expect(thirteen.live!.forgotten).toBe(true);
    expect(liveSpanOf({ start: T('00:00'), label: '', tag: null, taskId: null }, [], T('00:00') + 13 * 3_600_000)).not.toBeNull();
    expect(read(board([]).bp, T('15:00'), T('14:00')).live!.forgotten).toBeUndefined();
  });
});

describe('F76 a pomodoro break is not "no session"', () => {
  it('minutes left of the break, never below 0', () => {
    const start = T('10:00');
    expect(breakOf({ status: 'break', startedAt: iso(start), breakMin: 5 }, start + 2 * MIN)).toEqual({ leftMin: 3 });
    expect(breakOf({ status: 'break', startedAt: iso(start), breakMin: 5 }, start + 9 * MIN)).toEqual({ leftMin: 0 });
    expect(breakOf({ status: 'running', startedAt: iso(start) }, start)).toBeNull();
  });
});

describe('F77 stopwatch (observe) mode behaves like pomodoro mode', () => {
  it('a start and a stop are a session start and end (the syncs and live heart rate follow the timer\'s status)', () => {
    expect(sessionEdge('idle', 'running')).toBe('start');
    expect(sessionEdge('running', 'idle')).toBe('end');
    expect(sessionEdge('running', 'paused')).toBeNull();
  });

  it('switching task mid-run (a new span seconds later) keeps the stretch going; the rows stay apart by task', () => {
    const a: WorkSpan = { id: 'a', taskId: 't1', label: 'Maths', tag: 'study', kind: 'work', start: T('10:00'), end: T('10:40') };
    const b: WorkSpan = { id: 'b', taskId: 't2', label: 'Essay', tag: 'writing', kind: 'work', start: T('10:40') + 3000, end: T('11:10') };
    expect(runningStretchStart([a], b.start)).toBe(T('10:00'));
    expect(joinBlocks([a, b]).map((s) => s.id)).toEqual(['a', 'b']);
  });
});
