/**
 * The server syncs Google Health (Decision 77 phase C, krnl0-server S17): the
 * real server (in this process, so its Google can be a fake), the app's own
 * engine from dist-web/engine/health.mjs, two desktops with the real
 * SyncService and HealthService. A hands its sign-in over; B never talks to
 * Google and still gets the days; disconnect takes the sign-in back.
 *
 * Needs a krnl0-server checkout with S17 built (KRNL0_SERVER_DIR or next to
 * this repo) and `npm run build:web` here; skipped otherwise.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { pathToFileURL } from 'url';
import { SyncService, type SecretBox } from '../../src/main/sync/service';
import { seedBoard, saveBoardTo } from '../../src/main/persistence/board';
import { HealthService } from '../../src/main/health/service';
import { HealthStore, healthDirOf } from '../../src/main/health/store';

const SERVER_DIR = process.env.KRNL0_SERVER_DIR ?? resolve(__dirname, '..', '..', '..', 'krnl0-server');
const WEB_DIR = resolve(__dirname, '..', '..', 'dist-web');
const available = existsSync(join(SERVER_DIR, 'dist', 'health', 'syncer.js')) && existsSync(join(WEB_DIR, 'engine', 'health.mjs'));
const PASSWORD = 'correct horse battery staple';
const secrets: SecretBox = { available: () => true, seal: (s) => `sealed:${s}`, open: (s) => s.replace(/^sealed:/, '') };
const MIN = 60_000;

/** Google, faked: heart rate every minute of the last three hours; the token answer can be switched to "ended". */
const google = { ended: false, asked: 0 };
const fakeGoogle = (async (input: Parameters<typeof fetch>[0]) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  google.asked++;
  const json = (b: unknown, status = 200): Response => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  if (url.hostname === 'oauth2.googleapis.com') return google.ended ? json({ error: 'invalid_grant' }, 400) : json({ access_token: 'at', expires_in: 3600 });
  if (url.pathname.endsWith('/pairedDevices')) return json({ pairedDevices: [{ name: 'users/me/pairedDevices/d1', model: 'Fitbit Air', battery: { level: 61 } }] });
  const m = /dataTypes\/([^/]+)\/dataPoints/.exec(url.pathname);
  if (m?.[1] === 'heart-rate') {
    const q = [...(url.searchParams.get('filter') ?? '').matchAll(/"([^"]+)"/g)].map((x) => x[1]!);
    const a = Date.parse(q[0]!), b = Math.min(Date.parse(q[1]!), Date.now());
    const pts = [];
    for (let t = Math.max(a, Date.now() - 180 * MIN); t < b; t += MIN) pts.push({ heartRate: { sampleTime: { physicalTime: new Date(Math.floor(t / MIN) * MIN).toISOString() }, beatsPerMinute: 64 } });
    return json({ dataPoints: pts });
  }
  return json({ dataPoints: [] });
}) as typeof fetch;

interface Server { port: number; close: () => Promise<void> }
let server: Server | null = null;
let dataDir = '';
interface Desk { dir: string; sync: SyncService; health: HealthService; store: HealthStore }
const desks: Desk[] = [];

function makeDesk(name: string, withSignIn: boolean): Desk {
  const dir = mkdtempSync(join(tmpdir(), `krnl0-hss-${name}-`));
  writeFileSync(join(dir, 'boards.json'), JSON.stringify({ version: 1, activeId: 'main', boards: [{ id: 'main', name: 'Main' }] }));
  saveBoardTo(join(dir, 'board.json'), seedBoard());
  const sync = new SyncService({ boardDir: dir, userDataDir: dir, appVersion: '0.21.0-sim', secrets, notifyBoardChanged: () => {}, switchToBoard: () => false, onStatus: () => {} });
  const userData = join(dir, 'userData');
  mkdirSync(userData, { recursive: true });
  if (withSignIn) writeFileSync(join(userData, 'health-auth.json'), JSON.stringify({ own: secrets.seal(JSON.stringify({ id: 'cid', secret: 'sec', kind: 'installed' })), auth: secrets.seal(JSON.stringify({ mode: 'own', refreshToken: 'rt-owner', scopes: ['metrics', 'activity', 'sleep', 'settings'] })) }));
  const health = new HealthService({ boardPath: () => join(dir, 'board.json'), userDataDir: userData, secrets, openBrowser: async () => undefined, fetchFn: fakeGoogle, sleep: async () => undefined, server: () => sync.healthServer });
  const d = { dir, sync, health, store: new HealthStore(healthDirOf(join(dir, 'board.json'))) };
  desks.push(d);
  return d;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: string, ok: () => boolean | Promise<boolean>, ms = 30_000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await ok())) { if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(200); }
}
const today = (): string => new Date().toISOString().slice(0, 10);

describe.skipIf(!available)('the server syncs Google Health (Decision 77 phase C)', () => {
  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'krnl0-hss-server-'));
    const env = { ...process.env, KRNL0_DATA_DIR: dataDir, KRNL0_UPDATE_CHECK: 'off', KRNL0_HOSTS: 'localhost', TZ: 'Europe/Berlin' };
    const setup = spawnSync(process.execPath, [join(SERVER_DIR, 'bin', 'krnl0.js'), 'setup', '--yes', '--password-stdin', '--website', 'on', '--app-sync', 'on', '--tls', 'self-signed', '--hosts', 'localhost', '--tz', 'Europe/Berlin'], { env, input: PASSWORD, encoding: 'utf-8' });
    if (setup.status !== 0) throw new Error(`setup failed: ${setup.stderr}`);
    const mod = (await import(pathToFileURL(join(SERVER_DIR, 'dist', 'server.js')).href)) as { startServer: (o: Record<string, unknown>) => Promise<Server> };
    server = await mod.startServer({ dataDir, env: { ...env, KRNL0_HEALTH_SYNC: 'on', KRNL0_WEB_DIR: WEB_DIR }, port: 0, httpPort: null, bind: '127.0.0.1', healthFetch: fakeGoogle, healthSleep: async () => {} });
  }, 60_000);

  afterAll(async () => {
    for (const d of desks) d.sync.stop();
    await server?.close();
    for (const d of desks) rmSync(d.dir, { recursive: true, force: true });
    if (dataDir) rmSync(dataDir, { recursive: true, force: true });
  });

  it('A hands its sign-in over; the server syncs; B, which never talks to Google, gets the day', async () => {
    const a = makeDesk('A', true);
    const b = makeDesk('B', false);
    for (const d of [a, b]) { await d.sync.begin(`https://localhost:${server!.port}`); await d.sync.finish(PASSWORD); }
    await until('A sees the server can sync health', async () => (await a.health.server('status')).message.includes('turn it on'));
    google.asked = 0;
    const on = await a.health.server('on');
    expect(on.ok).toBe(true);
    await until('B has today from the server', () => (b.store.readDay(today())?.hr.filter((x) => x === 64).length ?? 0) > 60, 45_000);
    expect(google.asked).toBeGreaterThan(0);
    // F22: A steps back from its timed sync now
    const s = await a.health.serverStatus(true);
    expect(s?.signedIn).toBe(true);
    expect(a.health.serverHandlesNow()).toBe(true);
    // the status the computers share says the watch
    await until('B has the watch', () => b.store.readState().devices?.[0]?.model === 'Fitbit Air');
  }, 90_000);

  it('F23: a session hint; F24: disconnect takes the sign-in back', async () => {
    const [a] = desks as [Desk, Desk];
    await a.health.serverHint(true);
    expect((await a.health.serverStatus(true))?.sessionUntil).not.toBeNull();
    await a.health.serverHint(false);
    await a.health.disconnect();
    expect((await a.health.serverStatus(true))?.signedIn).toBe(false);
  }, 60_000);

  it('F24: a sign-in Google ended is dropped by the server and said', async () => {
    const [a] = desks as [Desk, Desk];
    writeFileSync(join(a.dir, 'userData', 'health-auth.json'), JSON.stringify({ own: secrets.seal(JSON.stringify({ id: 'cid', secret: 'sec', kind: 'installed' })), auth: secrets.seal(JSON.stringify({ mode: 'own', refreshToken: 'rt-owner', scopes: ['metrics'] })) }));
    google.ended = true;
    expect((await a.health.server('on')).ok).toBe(true);
    await until('the server asks for a new sign-in', async () => (await a.health.serverStatus(true))?.needsSignIn === true);
    expect((await a.health.server('status')).message).toMatch(/needs your Google sign-in again/);
    google.ended = false;
  }, 60_000);
});
