// health-biometrics F88: nights and naps on the Calendar, and naps in the sync.
import { describe, expect, it } from 'vitest';
import { answerSleep, sleepAt, sleepOnCalendar, sleepPiecesOn } from '../../../../src/shared/health/sleepSpans';
import { parseAnySleep } from '../../../../src/shared/health/google';
import { mergeDailyHealth } from '../../../../src/shared/health/mirror';
import { runSyncCore, type SyncStorePort } from '../../../../src/shared/health/syncCore';
import type { GoogleHealthClient } from '../../../../src/shared/health/google';
import type { DailyFile, DailyHealth, HealthState } from '../../../../src/shared/health/types';

const at = (d: number, h: number, m = 0): string => new Date(2026, 11, d, h, m).toISOString();
const night = (start: string, end: string, asleep = 400) => ({ start, end, minutesAsleep: asleep, minutesAwake: 20, minutesInBed: asleep + 20, efficiency: 0.95 });

describe('sleep on the Calendar', () => {
  const days: Record<string, DailyHealth> = {
    '2026-12-15': { sleep: night(at(14, 23), at(15, 7)), naps: [{ start: at(15, 14), end: at(15, 14, 35), minutesAsleep: 30 }] },
    '2026-12-16': { restingHr: 58 },
    '2026-12-17': { sleep: night(at(17, 0, 30), at(17, 8)) },
  };
  it('finds the nights and naps that touch the days asked for', () => {
    const r = sleepOnCalendar(days, '2026-12-15', '2026-12-15');
    expect(r.any).toBe(true);
    expect(r.spans.map((s) => s.nap)).toEqual([false, true]);
    expect(sleepOnCalendar({}, '2026-12-15', '2026-12-15')).toMatchObject({ spans: [], any: false, usualMin: null });
  });
  it('finds the sleep under a click (a nap before the night it lies in), and the usual night', () => {
    const all = sleepOnCalendar(days, '2026-12-15', '2026-12-17');
    expect(sleepAt(all.spans, '2026-12-15', 845)).toMatchObject({ nap: true });
    expect(sleepAt(all.spans, '2026-12-15', 100)).toMatchObject({ nap: false });
    expect(sleepAt(all.spans, '2026-12-15', 600)).toBeNull();
    const week = Object.fromEntries([400, 420, 440, 300, 500].map((m, i) => [`2026-12-1${i}`, { sleep: night(at(10 + i, 0), at(10 + i, 8), m) }]));
    expect(sleepOnCalendar(week, '2026-12-14', '2026-12-14').usualMin).toBe(420);
  });
  it('cuts a night at midnight, its words on the longer part', () => {
    const { spans } = sleepOnCalendar(days, '2026-12-14', '2026-12-15');
    const eve = sleepPiecesOn(spans, '2026-12-14');
    const morning = sleepPiecesOn(spans, '2026-12-15');
    expect(eve).toMatchObject([{ startMin: 1380, endMin: 1440, main: false }]);
    expect(morning).toMatchObject([{ startMin: 0, endMin: 420, main: true, nap: false }, { startMin: 840, endMin: 875, nap: true, main: true }]);
  });
  it('answers only real dates', () => {
    expect(answerSleep(() => days, 'x', '2026-12-15')).toEqual({ spans: [], any: false });
    expect(answerSleep(() => days, '2026-12-16', '2026-12-15').spans).toEqual([]);
  });
});

describe('naps from Google', () => {
  const dp = (start: string, end: string, meta: object, asleep?: number) => ({ sleep: { interval: { startTime: start, endTime: end }, metadata: meta, summary: asleep === undefined ? {} : { minutesAsleep: String(asleep) } } });
  const ymd = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

  it('reads a nap, also one without a summary', () => {
    expect(parseAnySleep(dp('2026-12-15T13:00:00Z', '2026-12-15T13:30:00Z', { main: false }), ymd)).toMatchObject({ date: '2026-12-15', main: false, night: { minutesAsleep: 30 } });
    expect(parseAnySleep(dp('2026-12-15T13:00:00Z', '2026-12-15T13:30:00Z', { nap: true }, 25), ymd)).toMatchObject({ main: false, night: { minutesAsleep: 25 } });
  });

  class Store implements SyncStorePort {
    state: HealthState;
    daily: DailyFile;
    constructor(state: Partial<HealthState>, days: Record<string, DailyHealth>) { this.state = { v: 1, connected: true, ...state }; this.daily = { v: 1, days }; }
    readState() { return { ...this.state }; }
    patchState(p: Record<string, unknown>) { this.state = { ...this.state, ...p } as HealthState; }
    readDay() { return null; }
    writeDay() { /* none */ }
    readDaily() { return JSON.parse(JSON.stringify(this.daily)) as DailyFile; }
    mergeDaily(d: Record<string, DailyHealth>) { for (const [k, v] of Object.entries(d)) this.daily.days[k] = { ...this.daily.days[k], ...v }; }
  }
  const run = async (store: Store, points: unknown[]): Promise<string[]> => {
    const asked: string[] = [];
    const api = { minuteData: async () => [], dailyData: async () => [], devices: async () => [], sleepData: async (from: string) => { asked.push(from); return points; } } as unknown as GoogleHealthClient;
    const r = await runSyncCore({ store, api, scopes: ['sleep'], now: Date.parse('2026-12-16T12:00:00Z'), ymdOf: ymd, signedIn: () => true });
    expect(r.ok).toBe(true);
    return asked;
  };

  it('keeps naps beside the night; a second long sleep counts as a nap, the longer one is the night', async () => {
    const s = new Store({}, {});
    await run(s, [
      dp('2026-12-15T14:00:00Z', '2026-12-15T14:40:00Z', { main: false }, 35),
      dp('2026-12-15T04:00:00Z', '2026-12-15T06:00:00Z', { main: true }, 110),
      dp('2026-12-14T22:00:00Z', '2026-12-15T03:30:00Z', { main: true }, 300),
    ]);
    const d = s.daily.days['2026-12-15']!;
    expect(d.sleep!.minutesAsleep).toBe(300);
    expect(d.naps!.map((n) => n.minutesAsleep)).toEqual([110, 35]);
  });
  it('a board from before naps reads 90 days once, then only the last days again', async () => {
    const s = new Store({ minutesThrough: '2026-12-16', dailyThrough: '2026-12-16' }, { '2026-12-15': { restingHr: 60 } });
    const [first] = await run(s, []);
    expect(first! < '2026-09-20').toBe(true);
    expect(s.state.sleepDetailRead).toBe(true);
    const [second] = await run(s, []);
    expect(second! >= '2026-12-01').toBe(true);
  });
  it('a nap deleted at Google goes here too', async () => {
    const s = new Store({ sleepDetailRead: true, dailyThrough: '2026-12-16' }, { '2026-12-15': { naps: [{ start: '2026-12-15T14:00:00Z', end: '2026-12-15T14:30:00Z', minutesAsleep: 25 }] } });
    await run(s, []);
    expect(s.daily.days['2026-12-15']!.naps).toEqual([]);
  });
  it('two devices merge to the list from the newer read, in either order', () => {
    const a: DailyHealth = { naps: [{ start: 'a', end: 'b', minutesAsleep: 20 }], read: { naps: '2026-12-15T10:00:00Z' } };
    const b: DailyHealth = { naps: [], read: { naps: '2026-12-15T12:00:00Z' } };
    expect(mergeDailyHealth(a, b).naps).toEqual([]);
    expect(mergeDailyHealth(b, a).naps).toEqual([]);
  });
});
