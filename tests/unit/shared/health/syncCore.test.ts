// health-server-sync F20, F25: the one sync core, over an in-memory store, with a fake Google.
import { describe, expect, it } from 'vitest';
import { runSyncCore, type SyncStorePort } from '../../../../src/shared/health/syncCore';
import { GoogleHealthClient } from '../../../../src/shared/health/google';
import { TokenSource } from '../../../../src/shared/health/token';
import type { DailyFile, DailyHealth, HealthState, MinuteDay } from '../../../../src/shared/health/types';
import { FakeGoogle, MIN, utcStart } from './fakeGoogle';

class MemStore implements SyncStorePort {
  state: HealthState = { v: 1, connected: true };
  days = new Map<string, MinuteDay>();
  daily: DailyFile = { v: 1, days: {} };
  readState() { return { ...this.state }; }
  patchState(p: Record<string, unknown>) { const m: Record<string, unknown> = { ...this.state, ...p }; for (const k of Object.keys(m)) if (m[k] === undefined) delete m[k]; this.state = m as unknown as HealthState; }
  readDay(d: string) { return this.days.get(d) ?? null; }
  writeDay(day: MinuteDay) { this.days.set(day.date, JSON.parse(JSON.stringify(day)) as MinuteDay); }
  readDaily() { return JSON.parse(JSON.stringify(this.daily)) as DailyFile; }
  mergeDaily(days: Record<string, DailyHealth>) { for (const [k, v] of Object.entries(days)) this.daily.days[k] = { ...this.daily.days[k], ...v }; }
}

const api = (g: FakeGoogle): GoogleHealthClient => {
  const tokens = new TokenSource({ id: 'c', secret: 's' }, 'rt', undefined, g.fetch as typeof fetch);
  return new GoogleHealthClient({ fetchFn: g.fetch as typeof fetch, token: (f) => tokens.token(f), sleep: async () => {} });
};
const ymdBerlin = (ms: number): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));

describe('runSyncCore', () => {
  it('reads the routine days and stores minutes, devices and the sync time', async () => {
    const g = new FakeGoogle();
    g.addHr('2026-12-11', 600, 660, 72);
    g.addHr('2026-12-12', 480, 540, 75);
    const s = new MemStore();
    const now = utcStart('2026-12-12') + 10 * 60 * MIN;
    const r = await runSyncCore({ store: s, api: api(g), scopes: ['metrics', 'activity', 'sleep', 'settings'], now, ymdOf: ymdBerlin, signedIn: () => true, days: 3 });
    expect(r.ok).toBe(true);
    expect(s.days.get('2026-12-11')?.hr[600]).toBe(72);
    expect(s.days.get('2026-12-12')?.hr[480]).toBe(75);
    expect(s.state.lastSyncAt).toBe(new Date(now).toISOString());
    expect(s.state.minutesThrough).toBe('2026-12-12');
    expect(s.state.devices?.[0]?.model).toBe('Fitbit Air');
  });

  it('F25: after a forget nothing from before it is read, the forget day only from its moment', async () => {
    const g = new FakeGoogle();
    g.addHr('2026-12-10', 600, 620, 61);
    g.addHr('2026-12-12', 300, 360, 62); // 05:00-06:00, before the forget
    g.addHr('2026-12-12', 420, 480, 63); // 07:00-08:00, after it
    const s = new MemStore();
    const now = utcStart('2026-12-12') + 10 * 60 * MIN;
    const forget = utcStart('2026-12-12') + 6 * 60 * MIN + 30 * MIN; // 06:30
    const r = await runSyncCore({ store: s, api: api(g), scopes: ['metrics', 'activity', 'sleep', 'settings'], now, ymdOf: ymdBerlin, signedIn: () => true, days: 14, notBefore: forget });
    expect(r.ok).toBe(true);
    expect(s.days.has('2026-12-10')).toBe(false);
    const today = s.days.get('2026-12-12');
    expect(today?.hr[330]).toBeNull();
    expect(today?.hr[450]).toBe(63);
    // Google was never asked for anything before the forget
    expect(g.calls.filter((c) => c.type === 'heart-rate').every((c) => Date.parse(c.from!) >= forget)).toBe(true);
    // nights up to the forget's day are not asked for
    expect(g.calls.filter((c) => c.type === 'daily-resting-heart-rate').every((c) => (c.from ?? '') > '2026-12-12')).toBe(true);
  });

  it('F25: a forget that arrives while the sync runs wins over what it already read', async () => {
    const g = new FakeGoogle();
    g.addHr('2026-12-11', 600, 620, 61);
    g.addHr('2026-12-12', 300, 360, 62);
    g.addHr('2026-12-12', 420, 480, 63);
    const s = new MemStore();
    const now = utcStart('2026-12-12') + 10 * 60 * MIN;
    let floor: number | null = null;
    g.before = () => { floor = utcStart('2026-12-12') + 6 * 60 * MIN + 30 * MIN; }; // the forget lands with the first answer
    const r = await runSyncCore({ store: s, api: api(g), scopes: ['metrics', 'activity', 'sleep', 'settings'], now, ymdOf: ymdBerlin, signedIn: () => true, days: 3, floorNow: () => floor });
    expect(r.ok).toBe(true);
    expect(s.days.has('2026-12-11')).toBe(false);
    expect(s.days.get('2026-12-12')?.hr[330]).toBeNull();
    expect(s.days.get('2026-12-12')?.hr[450]).toBe(63);
  });

  it('nights carry when each value was read', async () => {
    const s = new MemStore();
    const g = new FakeGoogle();
    const now = utcStart('2026-12-12') + 10 * 60 * MIN;
    await runSyncCore({ store: s, api: api(g), scopes: ['metrics'], now, ymdOf: ymdBerlin, signedIn: () => true });
    expect(Object.values(s.daily.days).every((d) => !d.read || Object.values(d.read).every((t) => t === new Date(now).toISOString()))).toBe(true);
  });

  it('an expired sign-in is said as such', async () => {
    const g = new FakeGoogle();
    g.tokenError = 'invalid_grant';
    const s = new MemStore();
    const r = await runSyncCore({ store: s, api: api(g), scopes: ['metrics'], now: utcStart('2026-12-12') + 10 * 60 * MIN, ymdOf: ymdBerlin, signedIn: () => true });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('signIn');
    expect(s.state.connected).toBe(false);
  });
});
