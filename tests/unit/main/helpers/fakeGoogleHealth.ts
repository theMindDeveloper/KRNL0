/**
 * A fake Google Health for sync tests: heart rate and steps by time, paging,
 * every request recorded, and a hook before each answer (delays, actions in
 * between). From the data audit (2026-12-12); the audit's own harness.
 */
import { mkdtempSync, mkdirSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { HealthService } from '../../../../src/main/health/service';
import { HealthStore, healthDirOf } from '../../../../src/main/health/store';

export const MIN = 60_000, DAY = 86_400_000;
export const utcStart = (d: string): number => Date.parse(`${d}T00:00:00Z`);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

export class Cloud {
  hr = new Map<number, number>();
  steps: Array<{ start: number; end: number; count: number }> = [];
  calls: Array<{ type: string; from?: string; to?: string; page?: string }> = [];
  pageCap = Infinity;
  before?: (url: string) => Promise<void> | void;
  addHrDay(date: string, fromMin = 0, toMin = 1440, bpm = 70, everySec = 60): void {
    const s = utcStart(date);
    for (let t = s + fromMin * MIN; t < s + toMin * MIN; t += everySec * 1000) this.hr.set(t, bpm);
  }
  fetch = async (input: unknown): Promise<Response> => {
    const url = String(input);
    if (this.before) await this.before(url);
    if (url.includes('oauth2.googleapis.com/token')) return json({ access_token: 'at', expires_in: 3600 });
    if (url.includes('oauth2.googleapis.com/revoke')) return json({});
    const u = new URL(url);
    if (u.pathname.endsWith('/identity')) return json({ healthUserId: 'u1' });
    if (u.pathname.endsWith('/pairedDevices')) return json({ pairedDevices: [] });
    const m = /dataTypes\/([^/]+)\/dataPoints/.exec(u.pathname);
    if (!m) return json({}, 404);
    const type = m[1]!;
    const q = [...(u.searchParams.get('filter') ?? '').matchAll(/"([^"]+)"/g)].map((x) => x[1]!);
    const page = u.searchParams.get('pageToken') ?? '0';
    this.calls.push({ type, from: q[0], to: q[1], page });
    let pts: unknown[] = [];
    if (type === 'heart-rate') {
      const a = Date.parse(q[0]!), b = Date.parse(q[1]!);
      pts = [...this.hr].filter(([t]) => t >= a && t < b).sort((x, y) => x[0] - y[0])
        .map(([t, bpm]) => ({ heartRate: { sampleTime: { physicalTime: new Date(t).toISOString() }, beatsPerMinute: bpm } }));
    } else if (type === 'steps') {
      const a = Date.parse(q[0]!), b = Date.parse(q[1]!);
      pts = this.steps.filter((s) => s.start >= a && s.start < b)
        .map((s) => ({ steps: { interval: { startTime: new Date(s.start).toISOString(), endTime: new Date(s.end).toISOString() }, count: String(s.count) } }));
    }
    const size = Math.min(this.pageCap, Number(u.searchParams.get('pageSize') ?? 1000));
    const off = Number(page);
    return json({ dataPoints: pts.slice(off, off + size), ...(off + size < pts.length ? { nextPageToken: String(off + size) } : {}) });
  };
}

export function makeBoard(): { dir: string; bp: string; store: HealthStore; userData: string } {
  const dir = mkdtempSync(join(tmpdir(), 'krnl-audit-'));
  const bp = join(dir, 'board.json');
  writeFileSync(bp, JSON.stringify({ nodes: [] }));
  return { dir, bp, store: new HealthStore(healthDirOf(bp)), userData: join(dir, 'userData') };
}

export function makeService(b: { bp: string; userData: string }, fetchFn: (input: unknown) => Promise<Response>, now: () => number): HealthService {
  mkdirSync(b.userData, { recursive: true });
  const client = { id: 'cid', secret: 'sec', kind: 'installed' };
  const auth = { mode: 'own', refreshToken: 'rt', scopes: ['metrics', 'activity', 'sleep', 'settings'] };
  writeFileSync(join(b.userData, 'health-auth.json'), JSON.stringify({ own: JSON.stringify(client), auth: JSON.stringify(auth) }));
  return new HealthService({
    boardPath: () => b.bp,
    userDataDir: b.userData,
    secrets: { available: () => true, seal: (s: string) => s, open: (s: string) => s },
    openBrowser: async () => undefined,
    fetchFn: fetchFn as unknown as typeof fetch,
    now,
    sleep: async () => undefined,
  });
}

export const hrCount = (store: HealthStore, d: string): number | null => store.readDay(d)?.hr.filter((x) => x !== null).length ?? null;
