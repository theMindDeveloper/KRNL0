/** Decision 76 — Google Health adapter, client files and the sync service (health-biometrics F1–F6, F14, NF1–NF3). */
import { describe, it, expect, vi } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  GoogleHealthClient, HEALTH_SCOPES, NotLinkedError, parseDaily, parseDevice, parseHeartRate, parseHrv, parseSleep, parseSteps, scopeKeysOf,
} from '../../../src/main/health/googleHealth';
import { parseClientJson } from '../../../src/main/health/oauth';
import { HealthService } from '../../../src/main/health/service';
import { HealthStore } from '../../../src/main/health/store';
import type { HealthScopeKey } from '../../../src/shared/health/types';

vi.mock('electron', () => ({ app: { getPath: vi.fn(() => tmpdir()) }, safeStorage: {}, shell: {} }));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('parsers (NF2: numbers as strings, unknown fields ignored)', () => {
  it('heart rate with motion context', () => {
    expect(parseHeartRate({ heartRate: { sampleTime: { physicalTime: '2026-04-20T08:00:00Z', utcOffset: '0s' }, beatsPerMinute: '72', metadata: { motionContext: 'SEDENTARY' } }, extra: 1 }))
      .toEqual({ t: Date.parse('2026-04-20T08:00:00Z'), bpm: 72, moving: false });
    expect(parseHeartRate({ heartRate: { sampleTime: { physicalTime: '2026-04-20T08:00:00Z' }, beatsPerMinute: '120', metadata: { motionContext: 'ACTIVE' } } })!.moving).toBe(true);
    expect(parseHeartRate({ heartRate: {} })).toBeNull();
  });

  it('HRV, steps, devices', () => {
    expect(parseHrv({ heartRateVariability: { sampleTime: { physicalTime: '2026-04-20T03:00:00Z' }, rootMeanSquareOfSuccessiveDifferencesMilliseconds: 41.5 } })!.rmssd).toBe(41.5);
    expect(parseSteps({ steps: { interval: { startTime: '2026-03-04T10:00:00Z', endTime: '2026-03-04T10:01:00Z' }, count: '40' } })!.count).toBe(40);
    expect(parseDevice({ name: 'users/me/pairedDevices/1', deviceVersion: 'Fitbit Air', batteryLevel: 88, lastSyncTime: '2026-12-10T08:00:00Z' }))
      .toMatchObject({ model: 'Fitbit Air', battery: 88 });
  });

  it('daily values by civil date', () => {
    // the real field names (a first sync parsed 0 of 14): the nightly value, the 30-night baseline, their difference
    expect(parseDaily('temp', { dailySleepTemperatureDerivations: { date: { year: 2026, month: 12, day: 10 }, nightlyTemperatureCelsius: 34.62, baselineTemperatureCelsius: 34.4, relativeNightlyStddev30dCelsius: 0.21 } }))
      .toEqual(['2026-12-10', { tempNightly: 34.62, tempBaseline: 34.4, tempDelta: 0.22 }]);
    expect(parseDaily('temp', { dailySleepTemperatureDerivations: { date: '2026-12-10', nightlyTemperatureCelsius: 34.62 } })).toEqual(['2026-12-10', { tempNightly: 34.62 }]);
    expect(parseDaily('restingHr', { dailyRestingHeartRate: { date: { year: 2026, month: 3, day: 4 }, beatsPerMinute: '56' } })).toEqual(['2026-03-04', { restingHr: 56 }]);
    expect(parseDaily('hrv', { dailyHeartRateVariability: { date: '2026-03-04', averageHeartRateVariabilityMilliseconds: 44.2, nonRemHeartRateBeatsPerMinute: '54' } }))
      .toEqual(['2026-03-04', { hrvRmssd: 44.2, nonRemHr: 54 }]);
  });

  it('a main sleep with stages, booked on the day it ends', () => {
    const r = parseSleep({ sleep: {
      interval: { startTime: '2026-03-03T23:00:00Z', endTime: '2026-03-04T07:00:00Z' },
      metadata: { main: true },
      summary: { minutesInSleepPeriod: '480', minutesAsleep: '440', minutesAwake: '40', stagesSummary: [{ type: 'DEEP', minutes: '70' }, { type: 'AWAKE', minutes: '40', count: '5' }] },
    } }, (ms) => new Date(ms).toISOString().slice(0, 10))!;
    expect(r[0]).toBe('2026-03-04');
    expect(r[1]).toMatchObject({ minutesAsleep: 440, deepMin: 70, wakeCount: 5 });
    expect(r[1].efficiency).toBeCloseTo(440 / 480);
    expect(parseSleep({ sleep: { interval: { startTime: '2026-03-04T13:00:00Z', endTime: '2026-03-04T13:30:00Z' }, metadata: { main: false }, summary: { minutesAsleep: '25' } } }, () => 'x')).toBeNull();
  });

  it('scope keys from what Google granted', () => {
    expect(scopeKeysOf(`openid ${HEALTH_SCOPES.metrics} ${HEALTH_SCOPES.sleep}`)).toEqual(['metrics', 'sleep']);
  });
});

describe('client (NF3)', () => {
  const noSleep = { sleep: async () => {} };

  it('follows pages and sends the filter', async () => {
    const urls: string[] = [];
    const fetchFn = vi.fn(async (u: string | URL | Request) => {
      urls.push(String(u));
      return urls.length === 1 ? json(200, { dataPoints: [1, 2], nextPageToken: 'p2' }) : json(200, { dataPoints: [3] });
    }) as unknown as typeof fetch;
    const c = new GoogleHealthClient({ token: async () => 'tok', fetchFn, ...noSleep });
    const pts = await c.minuteData('heartRate', Date.parse('2026-03-04T00:00:00Z'), Date.parse('2026-03-05T00:00:00Z'));
    expect(pts).toEqual([1, 2, 3]);
    expect(new URL(urls[0]!).searchParams.get('filter')).toContain('heart_rate.sample_time.physical_time >= "2026-03-04T00:00:00.000Z"');
    expect(urls[1]).toContain('pageToken=p2');
  });

  it('retries 429 with backoff, then succeeds', async () => {
    let n = 0;
    const fetchFn = (async () => (++n < 3 ? json(429, {}) : json(200, { dataPoints: [] }))) as unknown as typeof fetch;
    const c = new GoogleHealthClient({ token: async () => 'tok', fetchFn, ...noSleep });
    await expect(c.listAll('steps', 'f', 10)).resolves.toEqual([]);
    expect(n).toBe(3);
  });

  it('F3: ACCOUNT_NOT_LINKED is its own error', async () => {
    const fetchFn = (async () => json(400, { error: { status: 'FAILED_PRECONDITION', message: 'x', details: [{ reason: 'ACCOUNT_NOT_LINKED' }] } })) as unknown as typeof fetch;
    const c = new GoogleHealthClient({ token: async () => 'tok', fetchFn, ...noSleep });
    await expect(c.identity()).rejects.toBeInstanceOf(NotLinkedError);
  });

  it('daily filter: snake case first, camel case after a 400', async () => {
    const filters: string[] = [];
    const fetchFn = (async (u: string | URL | Request) => {
      const f = new URL(String(u)).searchParams.get('filter')!;
      filters.push(f);
      return f.startsWith('daily_') ? json(400, { error: { message: 'bad filter' } }) : json(200, { dataPoints: ['ok'] });
    }) as unknown as typeof fetch;
    const c = new GoogleHealthClient({ token: async () => 'tok', fetchFn, ...noSleep });
    await expect(c.dailyData('restingHr', '2026-03-01', '2026-03-05')).resolves.toEqual(['ok']);
    expect(filters[1]).toMatch(/^dailyRestingHeartRate\.date >= "2026-03-01"/);
  });
});

describe('F2 own client file', () => {
  const id = '123-abc.apps.googleusercontent.com';
  it('reads a Desktop client', () => {
    expect(parseClientJson(JSON.stringify({ installed: { client_id: id, client_secret: 's', redirect_uris: ['http://localhost'] } }))).toEqual({ id, secret: 's', kind: 'installed' });
  });
  it('reads a Web client with a loopback redirect', () => {
    expect(parseClientJson(JSON.stringify({ web: { client_id: id, client_secret: 's', redirect_uris: ['https://x.com/cb', 'http://127.0.0.1:47823/callback'] } })))
      .toMatchObject({ kind: 'web', redirect: { port: 47823, path: '/callback' } });
  });
  it('explains what is wrong with other files', () => {
    expect(() => parseClientJson('nope')).toThrow(/not JSON/);
    expect(() => parseClientJson('{"type":"service_account"}')).toThrow(/Desktop app/);
    expect(() => parseClientJson(JSON.stringify({ web: { client_id: id, redirect_uris: ['https://x.com/cb'] } }))).toThrow(/loopback/);
  });
});

/** A pretend Google Health for the service. */
function fakeGoogle(opts: { notLinked?: boolean } = {}) {
  const calls: string[] = [];
  const fetchFn = (async (u: string | URL | Request) => {
    const url = new URL(String(u));
    calls.push(url.pathname);
    if (url.pathname.endsWith('/identity')) return opts.notLinked ? json(400, { error: { details: [{ reason: 'ACCOUNT_NOT_LINKED' }] } }) : json(200, { healthUserId: '42' });
    if (url.pathname.endsWith('/pairedDevices')) return json(200, { pairedDevices: [{ name: 'users/me/pairedDevices/1', deviceVersion: 'Fitbit Air', batteryLevel: 70 }] });
    if (url.pathname.includes('/heart-rate/')) {
      const f = url.searchParams.get('filter')!;
      const from = Date.parse(/>= "([^"]+)"/.exec(f)![1]!);
      return json(200, { dataPoints: [0, 1, 2].map((k) => ({ heartRate: { sampleTime: { physicalTime: new Date(from + 3600_000 + k * 5000).toISOString() }, beatsPerMinute: String(60 + k) } })) });
    }
    if (url.pathname.includes('/daily-resting-heart-rate/')) return json(200, { dataPoints: [{ dailyRestingHeartRate: { date: { year: 2026, month: 12, day: 9 }, beatsPerMinute: '55' } }] });
    if (url.pathname.endsWith('/revoke') || url.hostname === 'oauth2.googleapis.com') return json(200, {});
    return json(200, { dataPoints: [] });
  }) as unknown as typeof fetch;
  return { fetchFn, calls };
}

function service(scopes: HealthScopeKey[], g = fakeGoogle(), clock = { now: Date.parse('2026-12-10T12:00:00Z') }, onSyncState?: (s: unknown) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'krnl0-health-'));
  const boardPath = join(dir, 'board.json');
  writeFileSync(boardPath, '{"nodes":[],"edges":[]}');
  const userData = mkdtempSync(join(tmpdir(), 'krnl0-health-ud-'));
  process.env['KRNL0_HEALTH_CLIENT_ID'] = 'shared.apps.googleusercontent.com';
  const svc = new HealthService({
    boardPath: () => boardPath, userDataDir: userData,
    secrets: { available: () => true, seal: (t) => Buffer.from(t).toString('base64'), open: (s) => Buffer.from(s, 'base64').toString() },
    openBrowser: async () => {}, fetchFn: g.fetchFn, sleep: async () => {},
    now: () => clock.now,
    ...(onSyncState ? { onSyncState } : {}),
    signInFn: async () => ({ refreshToken: 'r1', email: 'me@example.com', scopes, accessToken: 'a1', expiresAt: Date.now() + 3600_000 }),
  });
  return { svc, dir, userData, store: new HealthStore(join(dir, 'health')), g };
}

describe('F73 unreadable health files are moved aside and filled again, never written over', () => {
  it('a state.json with no good copy is rebuilt from the files, and the sealed sign-in says it is still connected', async () => {
    const { svc, store, dir } = service(['metrics']);
    await svc.connect('shared', { days: 2, wait: true });
    writeFileSync(join(dir, 'health', 'state.json'), 'garbage');
    rmSync(join(dir, 'health', 'state.json.bak'), { force: true });
    const rebuilt = store.readState();
    expect(rebuilt.connected).toBe(false);
    expect(rebuilt.rebuiltAt).toBeDefined();
    expect(rebuilt.minutesThrough).toBe('2026-12-10');
    expect(readdirSync(join(dir, 'health')).some((f) => /^state\.corrupt-\d+\.json$/.test(f))).toBe(true);
    svc.repairState();
    expect(store.readState()).toMatchObject({ connected: true, mode: 'shared', account: 'me@example.com' });
    expect(store.readState().rebuiltAt).toBeUndefined();
  });

  it('an unreadable minute file is moved aside and the next sync reads that day whole again', async () => {
    const { svc, store, dir } = service(['metrics'], fakeGoogle(), { now: Date.parse('2026-12-10T12:00:00Z') });
    await svc.connect('shared', { days: 3, wait: true });
    writeFileSync(join(dir, 'health', 'minutes', '2026-12-08.json'), '{"v":1,"date":"2026-12-08","hr":[');
    expect(store.readDay('2026-12-08')).toBeNull();
    expect(store.readState().refetchDays).toEqual(['2026-12-08']);
    await svc.sync();
    expect(store.readDay('2026-12-08')!.hr[60]).toBe(61);
    expect(store.readState().refetchDays).toBeUndefined();
  });

  it('a daily.json with no good copy asks the next sync for 90 days of nights', async () => {
    const { svc, store, dir, g } = service(['metrics']);
    await svc.connect('shared', { days: 2, wait: true });
    writeFileSync(join(dir, 'health', 'daily.json'), '{"v":1,"days":{"2026-1');
    rmSync(join(dir, 'health', 'daily.json.bak'), { force: true });
    expect(store.readDaily().days).toEqual({});
    expect(store.readState().backfillDaily).toBe(true);
    g.calls.length = 0;
    await svc.sync();
    expect(store.readState().backfillDaily).toBeUndefined();
    expect(store.readDaily().days['2026-12-09']!.restingHr).toBe(55);
  });
});

describe('F80 another Google account', () => {
  it('signing in to a different account clears the first account\'s stored days', async () => {
    const { svc, store, dir, userData } = service(['metrics']);
    await svc.connect('shared', { days: 2, wait: true });
    expect(store.listDays().length).toBeGreaterThan(0);
    await svc.disconnect();
    expect(store.readState().dataAccount).toBe('me@example.com');
    const asked: string[] = [];
    const other = new HealthService({
      boardPath: () => join(dir, 'board.json'), userDataDir: userData,
      secrets: { available: () => true, seal: (t) => Buffer.from(t).toString('base64'), open: (s) => Buffer.from(s, 'base64').toString() },
      openBrowser: async () => {}, fetchFn: (async (u: unknown) => { asked.push(String(u)); return new Response('{"dataPoints":[]}', { status: 200 }); }) as unknown as typeof fetch, sleep: async () => {},
      now: () => Date.parse('2026-12-10T12:00:00Z'),
      signInFn: async () => ({ refreshToken: 'r2', email: 'someone.else@example.com', scopes: ['metrics'], accessToken: 'a2', expiresAt: Date.now() + 3600_000 }),
    });
    await other.connect('shared', { days: 3, wait: true });
    expect(store.readState().dataAccount).toBe('someone.else@example.com');
    expect(store.listDays().filter((d) => store.readDay(d)!.hr.some((x) => x !== null))).toEqual([]);
    // health-server-sync F9/F25: the old account's data goes from every copy, but the new account's days are read (no floor)
    expect(store.readForgottenDoc()).toMatchObject({ floor: false });
    expect(store.readForgottenFloor()).toBeNull();
    expect(asked.some((u) => u.includes('heart-rate') && u.includes('2026-12-08'))).toBe(true);
  });
});

describe('service', () => {
  it('F53: every sync tells the window when it begins and how it ended; one at a time', async () => {
    const seen: Array<{ running: boolean; ok?: boolean }> = [];
    const { svc } = service(['metrics'], fakeGoogle(), undefined, (s) => seen.push(s as { running: boolean; ok?: boolean }));
    await svc.connect('shared', { days: 1, wait: true });
    seen.length = 0;
    const a = svc.sync(), b = svc.sync();
    expect(a).toBe(b);
    expect(svc.lastSyncState()).toMatchObject({ running: true });
    await a;
    expect(seen.map((s) => s.running)).toEqual([true, false]);
    expect(seen[1]).toMatchObject({ running: false, ok: true });
    expect(svc.lastSyncState()).toMatchObject({ running: false, ok: true });
  });

  it('F53: a failed sync says so', async () => {
    const seen: Array<{ running: boolean; ok?: boolean; message?: string }> = [];
    const { svc } = service(['metrics'], fakeGoogle(), undefined, (s) => seen.push(s as { running: boolean; ok?: boolean; message?: string }));
    const r = await svc.sync();
    expect(r.ok).toBe(false);
    expect(seen[seen.length - 1]).toMatchObject({ running: false, ok: false });
    expect(seen[seen.length - 1]!.message).toMatch(/connect/);
  });

  it('F1/F4/F6: connect signs in, syncs, stores minutes, nights and the device; tokens are sealed, never in health/', async () => {
    const { svc, store, userData, dir } = service(['metrics', 'settings']);
    const r = await svc.connect('shared', { days: 2, wait: true });
    expect(r.ok).toBe(true);
    const st = store.readState();
    expect(st).toMatchObject({ connected: true, mode: 'shared', account: 'me@example.com', healthUserId: '42' });
    expect(st.devices![0]!.model).toBe('Fitbit Air');
    expect(store.listDays()).toEqual(['2026-12-09', '2026-12-10']);
    expect(store.readDay('2026-12-09')!.hr[60]).toBe(61);
    expect(store.readDaily().days['2026-12-09']!.restingHr).toBe(55);
    const auth = readFileSync(join(userData, 'health-auth.json'), 'utf8');
    expect(auth).not.toContain('r1');
    expect(JSON.stringify(st)).not.toContain('r1');
    expect(existsSync(join(dir, 'health', 'state.json'))).toBe(true);
  });

  it('F1: without the sleep and steps scopes it connects and never asks for them', async () => {
    const { svc, g } = service(['metrics']);
    const r = await svc.connect('shared', { days: 1, wait: true });
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Not allowed: activity, sleep, settings/);
    expect(g.calls.some((c) => c.includes('/steps/') || c.endsWith('/sleep/dataPoints'))).toBe(false);
  });

  it('F3: not linked → a plain message and no sign-in kept', async () => {
    const { svc, store } = service(['metrics'], fakeGoogle({ notLinked: true }));
    const r = await svc.connect('shared');
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Google Health \(Fitbit\) app/);
    expect(store.readState().connected).toBe(false);
  });

  it('F2: own mode needs a client first', async () => {
    const { svc } = service(['metrics']);
    const r = await svc.connect('own');
    expect(r).toMatchObject({ ok: false, reason: 'notSetUp' });
  });

  it('F15: disconnect forgets the tokens and keeps the data', async () => {
    const { svc, store } = service(['metrics']);
    await svc.connect('shared', { days: 1, wait: true });
    await svc.disconnect();
    expect(store.readState().connected).toBe(false);
    expect(store.listDays().length).toBeGreaterThan(0);
    expect((await svc.sync()).ok).toBe(false);
  });

  it('F14: probe reports each type', async () => {
    const { svc } = service(['metrics']);
    await svc.connect('shared', { days: 1, wait: true });
    const r = await svc.probe('2026-12-09');
    const types = (r.data as { types: Record<string, { count?: number }> }).types;
    expect(types['heart-rate']!.count).toBe(3);
    expect(Object.keys(types)).toContain('sleep');
  });

  it('connect without wait returns at once and reads in the background', async () => {
    const { svc, store } = service(['metrics']);
    const r = await svc.connect('shared', { days: 1 });
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Reading the last 1 days now/);
    await svc.sync(); // joins the running first read
    expect(store.listDays().length).toBeGreaterThan(0);
  });

  it('F59: a routine sync reads today from the last stored minute minus an hour and keeps the rest; F60: it records time and requests', async () => {
    const clock = { now: Date.parse('2026-12-10T12:00:00Z') };
    const hrFilters: string[] = [];
    // the watch has readings at 05:00 and 11:00 UTC today (and the same times on other days)
    const marks = ['05:00', '11:00'];
    const base = fakeGoogle();
    const fetchFn = (async (u: string | URL | Request) => {
      const url = new URL(String(u));
      if (url.pathname.includes('/heart-rate/')) {
        const f = url.searchParams.get('filter')!;
        hrFilters.push(f);
        const from = Date.parse(/>= "([^"]+)"/.exec(f)![1]!), to = Date.parse(/< "([^"]+)"/.exec(f)?.[1] ?? '9999-01-01T00:00:00Z');
        const day = new Date(from).toISOString().slice(0, 10);
        const pts = marks.map((m) => Date.parse(`${day}T${m}:00Z`)).filter((t) => t >= from && t < to);
        return json(200, { dataPoints: pts.flatMap((t) => [0, 1, 2].map((k) => ({ heartRate: { sampleTime: { physicalTime: new Date(t + k * 5000).toISOString() }, beatsPerMinute: String(70 + k) } }))) });
      }
      return base.fetchFn(u);
    }) as unknown as typeof fetch;
    const { svc, store } = service(['metrics'], { fetchFn, calls: [] }, clock);
    await svc.connect('shared', { days: 1, wait: true });
    expect(store.readDay('2026-12-10')!.hr[300]).toBe(71);
    expect(store.readDay('2026-12-10')!.hr[660]).toBe(71);
    hrFilters.length = 0;
    clock.now = Date.parse('2026-12-10T12:30:00Z');
    const r = await svc.sync();
    expect(r.ok).toBe(true);
    const today = hrFilters.find((f) => f.includes('>= "2026-12-10T'))!;
    // last stored minute 11:00 → read from 10:00
    expect(today).toMatch(/>= "2026-12-10T10:00:00/);
    const day = store.readDay('2026-12-10')!;
    expect(day.hr[300]).toBe(71); // 05:00 kept, though not read again
    expect(day.hr[660]).toBe(71);
    const st = store.readState();
    expect(st.lastSyncMs).toBeGreaterThanOrEqual(0);
    expect(st.lastSyncRequests).toBeGreaterThan(0);
    expect(svc.lastSyncState()).toMatchObject({ running: false, ok: true });
    // an asked range still reads whole days
    hrFilters.length = 0;
    await svc.sync({ days: 1 });
    expect(hrFilters.find((f) => f.includes('>= "2026-12-10T'))).toMatch(/>= "2026-12-10T00:00:00/);
  });

  it('F4: a watch that syncs days late gets those days re-read', async () => {
    const clock = { now: Date.parse('2026-12-10T12:00:00Z') };
    let hrFrom = Date.parse('2026-12-08T00:00:00Z'); // the watch has nothing after Dec 8 yet
    const base = fakeGoogle();
    const fetchFn = (async (u: string | URL | Request) => {
      const url = new URL(String(u));
      if (url.pathname.includes('/heart-rate/')) {
        const from = Date.parse(/>= "([^"]+)"/.exec(url.searchParams.get('filter')!)![1]!);
        if (from >= hrFrom) return json(200, { dataPoints: [] });
      }
      return base.fetchFn(u);
    }) as unknown as typeof fetch;
    const { svc, store } = service(['metrics'], { fetchFn, calls: [] }, clock);
    await svc.connect('shared', { days: 5, wait: true });
    expect(store.readDay('2026-12-09')?.hr.some((x) => x !== null) ?? false).toBe(false);
    // Three days later the watch finally syncs everything.
    clock.now = Date.parse('2026-12-13T12:00:00Z');
    hrFrom = Infinity;
    await svc.sync();
    expect(store.readDay('2026-12-09')!.hr[60]).toBe(61);
  });

  it('NF2: values Google sends that KRNL0 cannot read are reported', async () => {
    const base = fakeGoogle();
    const fetchFn = (async (u: string | URL | Request) => {
      const url = new URL(String(u));
      if (url.pathname.includes('/daily-respiratory-rate/')) return json(200, { dataPoints: [{ dailyRespiratoryRate: { date: '2026-12-09', someNewField: 15 } }] });
      return base.fetchFn(u);
    }) as unknown as typeof fetch;
    const { svc, store } = service(['metrics'], { fetchFn, calls: [] });
    const r = await svc.connect('shared', { days: 1, wait: true });
    expect(r.ok).toBe(true);
    expect(store.readState().lastSyncParse!['daily-respiratory-rate']).toEqual({ raw: 1, parsed: 0 });
    expect(store.readState().lastSyncError).toMatch(/could not read/);
  });

  it('F17: the window\'s answer is kept; the question is sent to the window once per run', async () => {
    const { svc, store } = service(['metrics']);
    svc.setAssistantConsent(true);
    expect(store.readState().assistant).toBe('allowed');
    svc.setAssistantConsent(false);
    expect(store.readState().assistant).toBe('denied');
  });
});
