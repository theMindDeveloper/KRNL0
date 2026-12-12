/**
 * QA scenarios (2026-12-12), kept as a test: a temp board with a real time log
 * and heart-rate minutes, read through the same healthWindowData the app uses.
 * health-biometrics F70 (blocks, Focused, the live span) and F71 (triggers).
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { healthWindowData, liveSpanOf } from '../../../src/main/health/report';
import { HealthStore } from '../../../src/main/health/store';
import { AutoSync, SESSION_SYNC_MS, type AutoSyncReason } from '../../../src/main/health/autoSync';
import { TICK_MIN_GAP_MS, tickDue } from '../../../src/main/health/service';
import { makeDemo } from '../../../src/shared/health/synthetic';
import { joinBlocks, workMinutesIn } from '../../../src/shared/health/spans';
import { addDaysYMD, localYMD } from '../../../src/shared/ymd';
import { pausedOf } from '../../../src/renderer/components/nodes/HealthNode/useLiveSession';
import type { WorkSpan } from '../../../src/shared/health/types';

const today = '2026-12-10';
const at = (ymd: string, hm: string): number => { const [y, m, d] = ymd.split('-').map(Number); const [h, mi, s] = hm.split(':').map(Number); return new Date(y!, m! - 1, d!, h!, mi!, s ?? 0).getTime(); };
const T = (hm: string) => at(today, hm);
const iso = (ms: number) => new Date(ms).toISOString();

function board(spans: Array<[number, number]>): string {
  const dir = mkdtempSync(join(tmpdir(), 'krnl-qa-'));
  writeFileSync(join(dir, 'board.json'), JSON.stringify({ nodes: [] }));
  const store = new HealthStore(join(dir, 'health'));
  const demo = makeDemo({ from: addDaysYMD(today, -40), to: today, spans: [], now: at(today, '23:59') });
  for (const d of demo.days) { const x = { ...d }; delete x.demo; store.writeDay(x); }
  store.mergeDaily(Object.fromEntries(Object.entries(demo.daily).map(([k, v]) => { const c = { ...v }; delete c.demo; return [k, c]; })), {});
  store.patchState({ connected: true });
  const all: Array<[number, number]> = [...demo.spans.filter((s) => s.start < at(today, '00:00')).map((s) => [s.start, s.end] as [number, number]), ...spans];
  mkdirSync(join(dir, 'timelog'), { recursive: true });
  const byMonth: Record<string, string[]> = {};
  for (const [a, b] of all) {
    const e = { type: 'span.closed', spanId: randomUUID(), taskId: 't1', taskText: 'Study', tag: 'study', kind: 'work', startedAt: iso(a), endedAt: iso(b), v: 1, id: randomUUID(), at: iso(b) };
    (byMonth[localYMD(new Date(a)).slice(0, 7)] ??= []).push(JSON.stringify(e));
  }
  for (const [mo, lines] of Object.entries(byMonth)) writeFileSync(join(dir, 'timelog', `${mo}.jsonl`), lines.join('\n') + '\n');
  return join(dir, 'board.json');
}

const read = (bp: string, now: number, liveStart: number | null) =>
  healthWindowData(bp, { date: localYMD(new Date(now)), rangeDays: 30, live: liveStart === null ? null : { start: liveStart, label: 'Study', tag: 'study', taskId: 't1' } }, now).meaning;

describe('QA scenarios: Focused is the time log, blocks are what you worked', () => {
  it('A: a block paused at 14:20 for 2 minutes and resumed: Focused 58, one row', () => {
    const m = read(board([[T('14:00'), T('14:20')]]), T('15:00'), T('14:22'));
    expect(m.soFar.workedMin).toBe(58);
    expect(m.rows.map((r) => `${r.from}-${r.to}`)).toEqual(['840-900']);
  });

  it('A (an older window sending the whole block\'s start): the logged piece is not counted twice', () => {
    expect(read(board([[T('14:00'), T('14:20')]]), T('15:00'), T('14:00')).soFar.workedMin).toBe(60);
  });

  it('C: an 8-minute session counts in Focused and shows as a row, too short to score', () => {
    const m = read(board([[T('14:00'), T('14:08')]]), T('15:00'), null);
    expect(m.soFar.workedMin).toBe(8);
    expect(m.rows).toHaveLength(1);
    expect(m.rows[0]!.story).toBe('too short to score');
  });

  it('D: stopped and restarted 4 s later: Focused 30, one stretch; 6 minutes later the stretch starts again', () => {
    const d = read(board([[T('13:00'), T('13:08:30')]]), T('13:30'), T('13:08:34'));
    expect(d.soFar.workedMin).toBe(30);
    expect(d.live!.stretch).toBe(30);
    const d2 = read(board([[T('13:00'), T('13:08:30')]]), T('13:30'), T('13:14:30'));
    expect(d2.live!.stretch).toBe(15); // 15.5 minutes since 13:14:30: whole minutes
  });

  it('G: a block split by two short pauses is one row of 57 minutes', () => {
    const m = read(board([[T('10:00'), T('10:20')], [T('10:22'), T('10:30')], [T('10:31'), T('11:00')]]), T('15:00'), null);
    expect(m.soFar.workedMin).toBe(57);
    expect(m.rows.map((r) => `${r.from}-${r.to}`)).toEqual(['600-660']);
  });

  it('E: a session from 23:50 yesterday, now 00:20: today counts 20 minutes', () => {
    const m = read(board([]), at(today, '00:20'), at(addDaysYMD(today, -1), '23:50'));
    expect(m.soFar.workedMin).toBe(20);
    expect(m.rows.map((r) => `${r.from}-${r.to}`)).toEqual(['0-20']);
    expect(m.live!.stretch).toBe(30);
  });
});

describe('F70 the pieces', () => {
  const w = (id: string, a: number, b: number, taskId: string | null = 't1'): WorkSpan => ({ id, taskId, label: 'Study', tag: 'study', kind: 'work', start: a, end: b });

  it('joins same-task work under 3 minutes apart; another task or a longer gap stays apart; the live piece keeps its id', () => {
    const j = joinBlocks([w('a', T('10:00'), T('10:20')), w('b', T('10:22'), T('10:30')), w('c', T('10:40'), T('10:50')), w('d', T('10:51'), T('11:00'), 't2'), w('live', T('11:01'), T('11:10'), 't2')]);
    expect(j.map((s) => `${s.id}:${(s.end - s.start) / 60_000}`)).toEqual(['a:30', 'c:10', 'live:19']);
  });

  it('counts only the part of a span inside the day', () => {
    expect(workMinutesIn([w('x', T('00:00') - 10 * 60_000, T('00:20'))], T('00:00'), T('00:00') + 86_400_000)).toBe(20);
  });

  it('the live span starts after logged work it would overlap', () => {
    const logged = [w('a', T('14:00'), T('14:20'))];
    expect(liveSpanOf({ start: T('14:00'), label: 'Study', tag: 'study', taskId: 't1' }, logged, T('15:00'))!.start).toBe(T('14:20'));
    expect(liveSpanOf({ start: T('14:22'), label: 'Study', tag: 'study', taskId: 't1' }, logged, T('15:00'))!.start).toBe(T('14:22'));
    expect(liveSpanOf(null, logged, T('15:00'))).toBeNull();
  });

  it('a paused timer is shown with its block minutes, not as idle', () => {
    expect(pausedOf({ status: 'paused', label: 'Frontend VL', sessionWorkSec: 600, pausedElapsedMs: 12 * 60_000 })).toEqual({ label: 'Frontend VL', minutes: 22 });
    expect(pausedOf({ status: 'running' })).toBeNull();
    expect(pausedOf(undefined)).toBeNull();
  });
});

describe('F71 sync triggers', () => {
  it('while the timer runs, AutoSync syncs every 5 minutes, window open or not, and stops with the timer', () => {
    const t = { now: 1_000_000_000 };
    let lastStart: number | null = null;
    const runs: AutoSyncReason[] = [];
    const timers: Array<{ at: number; fn: () => void; on: boolean }> = [];
    const auto = new AutoSync({
      now: () => t.now, canSync: () => true, lastStart: () => lastStart, lastDone: () => null,
      run: (r) => { runs.push(r); lastStart = t.now; },
      setTimer: (fn, ms) => { const h = { at: t.now + ms, fn, on: true }; timers.push(h); return h; },
      clearTimer: (h) => { (h as { on: boolean }).on = false; },
    });
    const advance = (ms: number) => { t.now += ms; for (const h of [...timers]) if (h.on && h.at <= t.now) { h.on = false; h.fn(); } };
    auto.setRunning(true);
    advance(SESSION_SYNC_MS); advance(SESSION_SYNC_MS);
    expect(runs).toEqual(['session', 'session']);
    auto.setRunning(false);
    advance(SESSION_SYNC_MS * 3);
    expect(runs).toHaveLength(2);
  });

  it('the 15-minute tick skips when a sync started under 2 minutes ago', () => {
    expect(tickDue(null, 5_000_000)).toBe(true);
    expect(tickDue(5_000_000 - TICK_MIN_GAP_MS + 1000, 5_000_000)).toBe(false);
    expect(tickDue(5_000_000 - TICK_MIN_GAP_MS, 5_000_000)).toBe(true);
  });
});
