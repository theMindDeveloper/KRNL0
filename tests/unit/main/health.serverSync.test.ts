// health-server-sync F21-F24: the computer and its KRNL0 server's Google Health sync.
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { HealthService } from '../../../src/main/health/service';
import type { HealthHandOver, HealthServerLink, ServerHealthStatus } from '../../../src/shared/health/serverLink';
import { Cloud, makeBoard, utcStart } from './helpers/fakeGoogleHealth';

function serverFake(init: Partial<ServerHealthStatus> | null) {
  let status: ServerHealthStatus | null = init === null ? null : { on: true, engineProblem: null, signedIn: false, mode: null, needsSignIn: false, lastRunAt: null, ok: null, message: null, sessionUntil: null, nextRunAt: null, running: false, ...init };
  const calls: string[] = [];
  const handed: HealthHandOver[] = [];
  const link: HealthServerLink = {
    status: async () => { calls.push('status'); return status ? { ...status } : null; },
    handOver: async (s) => { calls.push('handOver'); handed.push(s); status = { ...status!, signedIn: true, mode: s.mode }; return { ok: true, message: 'ok', status }; },
    takeBack: async () => { calls.push('takeBack'); if (status) status = { ...status, signedIn: false }; return { ok: true, message: 'back' }; },
    hint: async (r) => { calls.push(`hint:${String(r)}`); },
  };
  return { link, calls, handed, set: (p: Partial<ServerHealthStatus>) => { status = { ...status!, ...p }; } };
}

function service(link: HealthServerLink | null, cloud: Cloud, now: () => number): { svc: HealthService; b: ReturnType<typeof makeBoard> } {
  const b = makeBoard();
  mkdirSync(b.userData, { recursive: true });
  writeFileSync(join(b.userData, 'health-auth.json'), JSON.stringify({ own: JSON.stringify({ id: 'cid', secret: 'sec', kind: 'installed' }), auth: JSON.stringify({ mode: 'own', refreshToken: 'rt-1', scopes: ['metrics', 'activity', 'sleep', 'settings'] }) }));
  const svc = new HealthService({
    boardPath: () => b.bp, userDataDir: b.userData,
    secrets: { available: () => true, seal: (s: string) => s, open: (s: string) => s },
    openBrowser: async () => undefined, fetchFn: cloud.fetch as unknown as typeof fetch, now, sleep: async () => undefined,
    server: () => link,
  });
  return { svc, b };
}
const tick = (svc: HealthService): Promise<void> => (svc as unknown as { tick(): Promise<void> }).tick();

describe('the server syncs Google Health (Decision 77 phase C)', () => {
  const now = utcStart('2026-12-12') + 9 * 3600_000;

  it('F21: on hands over this computer\'s sign-in; status says where it stands', async () => {
    const f = serverFake({});
    const { svc } = service(f.link, new Cloud(), () => now);
    expect((await svc.server('status')).message).toMatch(/can sync health: turn it on/);
    const r = await svc.server('on');
    expect(r.ok).toBe(true);
    expect(f.handed).toEqual([{ mode: 'own', clientId: 'cid', clientSecret: 'sec', refreshToken: 'rt-1', scopes: ['metrics', 'activity', 'sleep', 'settings'] }]);
    expect((await svc.server('off')).ok).toBe(true);
    expect(f.calls).toContain('takeBack');
  });

  it('F21: no server, or one that cannot sync health, says so and sends nothing', async () => {
    const none = service(null, new Cloud(), () => now).svc;
    expect((await none.server('on')).ok).toBe(false);
    const old = serverFake(null);
    const s2 = service(old.link, new Cloud(), () => now).svc;
    expect((await s2.server('on')).message).toMatch(/cannot sync health/);
    expect(old.handed).toEqual([]);
    const broken = serverFake({ engineProblem: 'The KRNL0 web bundle has no health engine: update the server.' });
    expect((await service(broken.link, new Cloud(), () => now).svc.server('on')).ok).toBe(false);
  });

  it('F22: the computer skips its timed sync while the server synced lately, and syncs again when it is stale', async () => {
    const f = serverFake({ signedIn: true, mode: 'own', ok: true, lastRunAt: new Date(now - 5 * 60_000).toISOString() });
    const cloud = new Cloud();
    cloud.addHrDay('2026-12-12', 0, 500);
    const { svc } = service(f.link, cloud, () => now);
    await tick(svc);
    expect(cloud.calls.length).toBe(0);
    f.set({ lastRunAt: new Date(now - 45 * 60_000).toISOString() });
    await tick(svc);
    expect(cloud.calls.length).toBeGreaterThan(0);
  });

  it('F22: a server that failed, or needs a sign-in, does not stop the computer', async () => {
    for (const p of [{ ok: false }, { needsSignIn: true, signedIn: false }] as Array<Partial<ServerHealthStatus>>) {
      const f = serverFake({ signedIn: true, ok: true, lastRunAt: new Date(now - 60_000).toISOString(), ...p });
      const cloud = new Cloud();
      const { svc } = service(f.link, cloud, () => now);
      await tick(svc);
      expect(cloud.calls.length).toBeGreaterThan(0);
    }
  });

  it('F23: a session start and end tell the server once each, only when it holds the sign-in', async () => {
    const f = serverFake({ signedIn: true });
    const { svc } = service(f.link, new Cloud(), () => now);
    await svc.serverHint(true); await svc.serverHint(true); await svc.serverHint(false);
    expect(f.calls.filter((c) => c.startsWith('hint'))).toEqual(['hint:true', 'hint:false']);
    const g = serverFake({ signedIn: false });
    const s2 = service(g.link, new Cloud(), () => now).svc;
    await s2.serverHint(true);
    expect(g.calls.filter((c) => c.startsWith('hint'))).toEqual([]);
  });

  it('F23: a long session renews its hint every 30 minutes; a switch turned on mid-session sends it', async () => {
    let t = now;
    const f = serverFake({ signedIn: true });
    const { svc } = service(f.link, new Cloud(), () => t);
    await svc.serverHint(true);
    t += 10 * 60_000; await svc.renewServerHint();
    t += 25 * 60_000; await svc.renewServerHint();
    expect(f.calls.filter((c) => c === 'hint:true').length).toBe(2);
    const g = serverFake({ signedIn: false });
    const s2 = service(g.link, new Cloud(), () => t).svc;
    await s2.serverHint(true);
    await s2.server('on');
    expect(g.calls.filter((c) => c === 'hint:true').length).toBe(1);
  });

  it('F24: disconnect takes the sign-in back from the server too', async () => {
    const f = serverFake({ signedIn: true });
    const { svc } = service(f.link, new Cloud(), () => now);
    await svc.disconnect();
    expect(f.calls).toContain('takeBack');
  });
});
