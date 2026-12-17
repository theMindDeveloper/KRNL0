// health-server-sync F20 / krnl0-server S17: the server's sync, over documents.
import { describe, expect, it } from 'vitest';
import { beforeWrite, HEALTH_ENGINE, serverSync } from '../../../../src/shared/health/engine.server';
import { FakeGoogle, MIN, utcStart } from './fakeGoogle';

const base = { client: { id: 'c', secret: 's' }, refreshToken: 'rt', scopes: ['metrics', 'activity', 'sleep', 'settings'], timeZone: 'Europe/Berlin', sleep: async () => {} };

describe('serverSync', () => {
  it('reads Google into day documents, merges the status, keeps no account', async () => {
    const g = new FakeGoogle();
    g.addHr('2026-12-12', 420, 480, 66);
    const docs = new Map<string, unknown>([['health:status', { v: 1, lastSyncAt: '2026-12-12T01:00:00.000Z', devices: [{ id: 'x', model: 'Old' }] }]]);
    const now = utcStart('2026-12-12') + 9 * 60 * MIN;
    const r = await serverSync({ ...base, readDoc: (n) => docs.get(n) ?? null, state: null, fetch: g.fetch as typeof fetch, now });
    expect(HEALTH_ENGINE).toBe(1);
    expect(r.ok).toBe(true);
    const day = r.writes.find((w) => w.name === 'health:day:2026-12-12')?.body as { hr: Array<number | null> };
    expect(day.hr[450]).toBe(66);
    const status = r.writes.find((w) => w.name === 'health:status')?.body as { devices: Array<{ model: string }>; lastSyncAt: string };
    expect(status.devices[0]?.model).toBe('Fitbit Air');
    expect(status.lastSyncAt).toBe(new Date(now).toISOString());
    expect(Object.keys(r.state as object).sort()).toEqual(['dailyThrough', 'devices', 'lastSyncAt', 'minutesThrough', 'sleepDetailRead']);
  });

  it('keeps Bluetooth minutes a computer wrote; Google beats them once it has the minute', async () => {
    const g = new FakeGoogle();
    g.addHr('2026-12-12', 450, 451, 64);
    const blank = (): Array<number | null> => new Array<number | null>(1440).fill(null);
    const day = { v: 1, date: '2026-12-12', hr: blank(), hrMin: blank(), hrMax: blank(), hrN: blank(), steps: blank(), hrv: blank(), ble: blank() };
    day.hr[450] = 90; day.hrN[450] = 40; day.ble[450] = 1;
    day.hr[500] = 91; day.hrN[500] = 40; day.ble[500] = 1;
    const docs = new Map<string, unknown>([['health:day:2026-12-12', day]]);
    const r = await serverSync({ ...base, readDoc: (n) => docs.get(n) ?? null, state: { minutesThrough: '2026-12-11' }, fetch: g.fetch as typeof fetch, now: utcStart('2026-12-12') + 9 * 60 * MIN });
    const out = r.writes.find((w) => w.name === 'health:day:2026-12-12')?.body as { hr: Array<number | null>; ble?: Array<number | null> };
    expect(out.hr[450]).toBe(64);
    expect(out.hr[500]).toBe(91);
    expect(out.ble?.[500]).toBe(1);
  });

  it('an ended sign-in asks for a new one and writes nothing', async () => {
    const g = new FakeGoogle();
    g.tokenError = 'invalid_grant';
    const r = await serverSync({ ...base, readDoc: () => null, state: null, fetch: g.fetch as typeof fetch, now: utcStart('2026-12-12') + 9 * 60 * MIN });
    expect(r.ok).toBe(false);
    expect(r.needsSignIn).toBe(true);
    expect(r.writes).toEqual([]);
  });

  it('beforeWrite: a forget that landed after the read trims or drops what is about to be written (F25)', () => {
    const blank = (): Array<number | null> => new Array<number | null>(1440).fill(null);
    const day = { v: 1, date: '2026-12-12', hr: blank(), hrMin: blank(), hrMax: blank(), hrN: blank(), steps: blank(), hrv: blank() };
    day.hr[300] = 60; day.hr[500] = 70;
    const marker = (floor?: boolean) => (n: string): unknown => (n === 'health:forgotten' ? { v: 1, at: '2026-12-12T06:00:00.000Z', ...(floor === false ? { floor: false } : {}) } : null);
    const out = beforeWrite('health:day:2026-12-12', day, marker()) as { hr: Array<number | null> };
    expect(out.hr[300]).toBeNull();
    expect(out.hr[500]).toBe(70);
    expect(beforeWrite('health:day:2026-12-11', { ...day, date: '2026-12-11' }, marker())).toBeNull();
    expect(beforeWrite('health:daily', { v: 1, days: { '2026-12-12': { restingHr: 55 } } }, marker())).toBeNull();
    // an account switch is no floor
    expect(beforeWrite('health:day:2026-12-11', { ...day, date: '2026-12-11' }, marker(false))).not.toBeNull();
  });

  it('reads nothing from before the owner forgot (F25)', async () => {
    const g = new FakeGoogle();
    g.addHr('2026-12-11', 600, 620, 61);
    g.addHr('2026-12-12', 420, 480, 66);
    const docs = new Map<string, unknown>([['health:forgotten', { v: 1, at: '2026-12-12T06:00:00.000Z' }]]);
    const r = await serverSync({ ...base, readDoc: (n) => docs.get(n) ?? null, state: null, fetch: g.fetch as typeof fetch, now: utcStart('2026-12-12') + 9 * 60 * MIN });
    expect(r.writes.map((w) => w.name).filter((n) => n.startsWith('health:day:'))).toEqual(['health:day:2026-12-12']);
  });
});
