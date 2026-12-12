/**
 * Data-layer audit (2026-12-12), kept as tests: a temp board, the real
 * HealthService and a fake Google. health-biometrics F78-F81.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, readdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Cloud, DAY, MIN, hrCount, makeBoard, makeService, utcStart } from './helpers/fakeGoogleHealth';
import { mergeLiveMinutes } from '../../../src/shared/health/liveHr';
import { CoachStore } from '../../../src/main/coach/store';
import { foldCoachLog } from '../../../src/shared/coach/log';

const TODAY = '2026-12-12';
const d = (n: number): string => new Date(utcStart(TODAY) - n * DAY).toISOString().slice(0, 10);
const TZ0 = process.env.TZ;
afterEach(() => { if (TZ0 === undefined) delete process.env.TZ; else process.env.TZ = TZ0; });

describe('F78 late days and Bluetooth minutes', () => {
  it('Bluetooth minutes today do not hide the days the phone uploads late', async () => {
    const b = makeBoard(); const cloud = new Cloud();
    let now = utcStart(TODAY) + 9 * 60 * MIN;
    const svc = makeService(b, cloud.fetch, () => now);
    for (const n of [6, 5, 4, 3]) cloud.addHrDay(d(n));
    await svc.sync({ days: 7 });
    now = utcStart(TODAY) + 10.5 * 60 * MIN;
    const mins = Array.from({ length: 30 }, (_, i) => ({ start: utcStart(TODAY) + (600 + i) * MIN, mean: 72, min: 70, max: 75, n: 60 }));
    for (const day of mergeLiveMinutes(new Map([[TODAY, b.store.readDay(TODAY)]]), mins)) b.store.writeDay(day);
    for (const n of [2, 1]) cloud.addHrDay(d(n));
    now = utcStart(TODAY) + 11 * 60 * MIN;
    await svc.sync();
    expect(hrCount(b.store, d(2))).toBe(1440);
    expect(hrCount(b.store, d(1))).toBe(1440);
  });

  it('heart rate for hours the steps already covered is read: each type resumes from its own last minute', async () => {
    const b = makeBoard(); const cloud = new Cloud();
    let now = utcStart(TODAY) + 14 * 60 * MIN;
    const svc = makeService(b, cloud.fetch, () => now);
    cloud.addHrDay(TODAY, 0, 8 * 60);
    for (let m = 0; m < 14 * 60; m++) cloud.steps.push({ start: utcStart(TODAY) + m * MIN, end: utcStart(TODAY) + (m + 1) * MIN, count: 10 });
    await svc.sync({ days: 1 });
    cloud.addHrDay(TODAY, 8 * 60, 14 * 60);
    now = utcStart(TODAY) + 14.5 * 60 * MIN; await svc.sync();
    now = utcStart(TODAY) + 15 * 60 * MIN; await svc.sync();
    expect(b.store.readDay(TODAY)!.hr.slice(8 * 60, 13 * 60).filter((x) => x !== null)).toHaveLength(300);
  });
});

describe('F79 numbers that match the wearer\'s days', () => {
  it('a step interval over UTC midnight keeps both parts (500 = 200 + 300)', async () => {
    const b = makeBoard(); const cloud = new Cloud();
    const mid = utcStart('2026-12-11');
    cloud.steps.push({ start: mid - 2 * MIN, end: mid + 3 * MIN, count: 500 });
    const svc = makeService(b, cloud.fetch, () => utcStart(TODAY) + 12 * 60 * MIN);
    await svc.sync({ days: 3 });
    const sum = (a: Array<number | null> | undefined): number => (a ?? []).reduce<number>((s, x) => s + (x ?? 0), 0);
    expect(sum(b.store.readDay('2026-12-10')?.steps)).toBe(200);
    expect(sum(b.store.readDay('2026-12-11')?.steps)).toBe(300);
  });

  it('a day of per-second heart rate paged at 1000 is read whole', async () => {
    const b = makeBoard(); const cloud = new Cloud();
    cloud.pageCap = 1000;
    cloud.addHrDay('2026-12-11', 0, 1440, 70, 1);
    const svc = makeService(b, cloud.fetch, () => utcStart(TODAY) + 12 * 60 * MIN);
    const r = await svc.sync({ days: 2 });
    expect(r.ok).toBe(true);
    expect(hrCount(b.store, '2026-12-11')).toBe(1440);
  });

  it('a day cut short by the page limit is said and read again next time', async () => {
    const b = makeBoard(); const cloud = new Cloud();
    cloud.pageCap = 100;
    cloud.addHrDay('2026-12-11', 0, 1440, 70, 1); // 864 pages of 100: past the limit
    const svc = makeService(b, cloud.fetch, () => utcStart(TODAY) + 12 * 60 * MIN);
    await svc.sync({ days: 2 });
    const st = b.store.readState();
    expect(st.lastSyncError).toMatch(/read again on the next sync/);
    expect(st.refetchDays).toContain('2026-12-11');
  });

  it('after a time-zone change, nights already stored keep their dates', async () => {
    process.env.TZ = 'Europe/Berlin';
    const b = makeBoard(); const cloud = new Cloud();
    const base = cloud.fetch;
    const fetchFn = async (input: unknown): Promise<Response> => {
      const u = String(input);
      if (/dataTypes\/sleep\/dataPoints/.test(u)) {
        const f = decodeURIComponent(new URL(u).searchParams.get('filter') ?? '');
        const [lo, hi] = [...f.matchAll(/"([^"]+)"/g)].map((x) => x[1]!);
        const civil = (ms: number): string => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(ms)).replace(' ', 'T');
        const nights = [];
        for (let n = 0; n < 12; n++) {
          const end = utcStart(TODAY) - n * DAY + 6 * 60 * MIN;
          const ce = civil(end); if (ce < lo! || ce >= hi!) continue;
          nights.push({ sleep: { interval: { startTime: new Date(end - 8 * 60 * MIN).toISOString(), endTime: new Date(end).toISOString() }, metadata: { main: true }, summary: { minutesInSleepPeriod: 480, minutesAsleep: 400 + new Date(end).getUTCDate() } } });
        }
        return new Response(JSON.stringify({ dataPoints: nights }), { status: 200 });
      }
      return base(input);
    };
    const svc = makeService(b, fetchFn, () => utcStart(TODAY) + 12 * 60 * MIN);
    await svc.sync({ days: 7 });
    const before = Object.fromEntries(Object.entries(b.store.readDaily().days).map(([k, v]) => [k, v.sleep?.minutesAsleep]));
    process.env.TZ = 'America/Los_Angeles';
    await svc.sync();
    const after = Object.fromEntries(Object.entries(b.store.readDaily().days).map(([k, v]) => [k, v.sleep?.minutesAsleep]));
    expect(after).toEqual(before);
  });
});

describe('F80 sync reliability', () => {
  const NOW = utcStart(TODAY) + 12 * 60 * MIN;

  it('a 90-day request during a routine sync runs after it, not swallowed', async () => {
    const b = makeBoard(); const cloud = new Cloud();
    const svc = makeService(b, cloud.fetch, () => NOW);
    for (let n = 0; n < 90; n++) cloud.addHrDay(d(n), 0, 1440, 70, 300);
    await svc.sync({ days: 14 });
    const [r1, r2] = await Promise.all([svc.sync(), svc.sync({ days: 90 })]);
    expect(r1).not.toBe(r2);
    expect(r2.ok).toBe(true);
    expect(b.store.listDays()).toHaveLength(90);
  });

  it('forget during a sync wins: nothing is written back', async () => {
    const b = makeBoard(); const cloud = new Cloud();
    const svc = makeService(b, cloud.fetch, () => NOW);
    for (let n = 0; n < 14; n++) cloud.addHrDay(d(n));
    let forgot = false;
    cloud.before = (url) => { if (!forgot && url.includes('heart-rate') && url.includes(encodeURIComponent(d(9)))) { forgot = true; b.store.forget(); } };
    const r = await svc.sync({ days: 14 });
    expect(forgot).toBe(true);
    expect(r.ok).toBe(false);
    const dir = join(b.dir, 'health', 'minutes');
    expect(existsSync(dir) ? readdirSync(dir).length : 0).toBe(0);
    expect(b.store.readState().minutesThrough).toBeUndefined();
  });

  it('a disconnect while the last request is in flight leaves the state disconnected', async () => {
    const b = makeBoard(); const cloud = new Cloud();
    const svc = makeService(b, cloud.fetch, () => NOW);
    cloud.addHrDay(TODAY, 0, 600);
    await svc.sync({ days: 1 });
    let disc: Promise<unknown> | null = null;
    cloud.before = async (url) => { if (!disc && url.includes('pairedDevices')) { disc = svc.disconnect(); await disc; } };
    await svc.sync();
    expect(b.store.readState().connected).toBe(false);
  });

  it('an offline sync is a failure and keeps the last sync time; a flaky request is tried once more', async () => {
    const b = makeBoard(); const cloud = new Cloud();
    cloud.addHrDay(TODAY, 0, 600);
    let offline = false, flaky = 0;
    const fetchFn = async (i: unknown): Promise<Response> => {
      if (offline) throw new TypeError('fetch failed');
      if (String(i).includes('heart-rate') && flaky++ === 0) return new Response('{}', { status: 500 });
      return cloud.fetch(i);
    };
    const svc = makeService(b, fetchFn, () => NOW);
    const first = await svc.sync({ days: 1 });
    expect(first.ok).toBe(true);
    expect(hrCount(b.store, TODAY)).toBe(600); // the 500 was retried
    const before = b.store.readState().lastSyncAt;
    offline = true;
    const r = await svc.sync();
    expect(r.ok).toBe(false);
    expect(b.store.readState().lastSyncAt).toBe(before);
  });
});

describe('F81 the coach\'s log keeps every action', () => {
  const at = (h: number): number => Date.parse(`2026-12-12T${String(h).padStart(2, '0')}:00:00Z`);
  const store = (): CoachStore => new CoachStore(mkdtempSync(join(tmpdir(), 'coach-')));

  it('off, on, off the same day ends off; mute, unmute twice ends unmuted; a second reset counts', () => {
    const a = store();
    a.append([{ type: 'coach', on: false }], at(9)); a.append([{ type: 'coach', on: true }], at(10)); a.append([{ type: 'coach', on: false }], at(11));
    expect(foldCoachLog(a.read()).off).toBe(true);
    const b = store();
    const mute = (h: number, id: string): void => { b.append([{ type: 'acted', suggestionId: id, kind: 'SC-02', subject: 'x', action: 'dontSuggest', usesHealth: false }], at(h)); };
    mute(9, 's1'); b.append([{ type: 'unmuted', kind: 'SC-02' }], at(10)); mute(11, 's2'); b.append([{ type: 'unmuted', kind: 'SC-02' }], at(12));
    expect(foldCoachLog(b.read()).muted.has('SC-02')).toBe(false);
    const c = store();
    c.append([{ type: 'reset' }], at(8)); c.append([{ type: 'nudges', on: false }], at(9));
    expect(c.append([{ type: 'reset' }], at(10))).toHaveLength(1);
    expect(foldCoachLog(c.read()).nudgesOff).toBe(false);
  });

  it('a second health forget the same day still forgets; derived events stay idempotent', () => {
    const s = store();
    s.append([{ type: 'healthForgotten' }], at(8));
    s.append([{ type: 'verdict', checkId: 'k1', kind: 'SC-02', subject: 'x', result: 'helped', words: 'Your heart rate was 8 bpm calmer', effect: 8, interval: [2, 12], unit: 'bpm', usesHealth: true }], at(12));
    expect(s.append([{ type: 'healthForgotten' }], at(15))).toHaveLength(1);
    expect(foldCoachLog(s.read()).verdicts[0]?.words).not.toMatch(/bpm/);
    const t = store();
    t.append([{ type: 'config.seen', sessionMin: 25, shortBreakMin: 5, mode: 'pomodoro' }], at(9));
    expect(t.append([{ type: 'config.seen', sessionMin: 25, shortBreakMin: 5, mode: 'pomodoro' }], at(10))).toHaveLength(0);
  });

  it('a line torn by a crash does not eat the next event', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coach-'));
    const s = new CoachStore(dir);
    s.append([{ type: 'nudges', on: true }], at(8));
    appendFileSync(join(dir, 'log.jsonl'), '{"type":"dayOff","day":"2026-12-12","v":1,"id":"cx');
    s.append([{ type: 'coach', on: false }], at(9));
    expect(foldCoachLog(s.read()).off).toBe(true);
    expect(readFileSync(join(dir, 'log.jsonl'), 'utf8').trim().split('\n')).toHaveLength(3);
  });
});
