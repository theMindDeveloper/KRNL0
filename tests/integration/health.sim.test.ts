/**
 * Health through the owner's server (Decision 77, health-server-sync F2–F9):
 * the real KRNL0 server in its own process, desktop devices in their own
 * folders running the real SyncService, health written through the real
 * HealthStore and CoachStore. Faults: the server killed mid-session and
 * restarted, a device offline during a forget, a backup holding the data.
 *
 * Needs a krnl0-server checkout with Decision S16 built (`npm run build`),
 * next to this repo or at KRNL0_SERVER_DIR; skipped otherwise.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, spawnSync, type ChildProcess } from 'child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { createServer } from 'net';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { SyncService, type SecretBox } from '../../src/main/sync/service';
import { seedBoard, saveBoardTo } from '../../src/main/persistence/board';
import { HealthStore, healthDirOf } from '../../src/main/health/store';
import { CoachStore, coachDirOf, forgetHealthInCoach } from '../../src/main/coach/store';
import { MINUTES_PER_DAY, type MinuteDay } from '../../src/shared/health/types';
import { REDACTED_WORDS } from '../../src/shared/health/mirror';

const SERVER_DIR = process.env.KRNL0_SERVER_DIR ?? resolve(__dirname, '..', '..', '..', 'krnl0-server');
const SERVER_BIN = join(SERVER_DIR, 'bin', 'krnl0.js');
const purgeBuilt = (): boolean => {
  try { return readdirSync(join(SERVER_DIR, 'dist', 'store')).includes('backup.js') && spawnSync(process.execPath, ['-e', `import('file:///${join(SERVER_DIR, 'dist', 'store', 'backup.js').replace(/\\/g, '/')}').then(m=>process.exit(m.purgeDocFromBackups?0:1))`]).status === 0; } catch { return false; }
};
const available = existsSync(join(SERVER_DIR, 'dist', 'cli', 'main.js')) && purgeBuilt();
const PASSWORD = 'correct horse battery staple';
const secrets: SecretBox = { available: () => true, seal: (s) => `sealed:${s}`, open: (s) => s.replace(/^sealed:/, '') };

function freePort(): Promise<number> {
  return new Promise((res) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => res(p)); }); });
}

let serverData = '';
let port = 0;
let server: ChildProcess | null = null;
const serverEnv = (): NodeJS.ProcessEnv => ({ ...process.env, KRNL0_DATA_DIR: serverData, KRNL0_PORT: String(port), KRNL0_UPDATE_CHECK: 'off', KRNL0_BIND: '127.0.0.1', KRNL0_HOSTS: 'localhost', TZ: 'Europe/Berlin' });

async function startServer(): Promise<void> {
  server = spawn(process.execPath, [SERVER_BIN, 'start'], { env: serverEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error('server did not start')), 20_000);
    server!.stdout!.on('data', (d: Buffer) => { if (d.toString().includes('KRNL0 server')) { clearTimeout(t); res(); } });
    server!.on('exit', (code) => { clearTimeout(t); rej(new Error(`server exited ${code}`)); });
  });
}
function killServer(): Promise<void> {
  return new Promise((res) => {
    if (!server || server.exitCode !== null) { res(); return; }
    server.once('exit', () => res());
    server.kill('SIGKILL');
  });
}

interface Dev { name: string; dir: string; svc: SyncService; health: HealthStore; coach: CoachStore; arrived: number }
const devs: Dev[] = [];
function makeDevice(name: string): Dev {
  const dir = mkdtempSync(join(tmpdir(), `krnl0-hsim-${name}-`));
  writeFileSync(join(dir, 'boards.json'), JSON.stringify({ version: 1, activeId: 'main', boards: [{ id: 'main', name: 'Main' }] }, null, 2));
  saveBoardTo(join(dir, 'board.json'), seedBoard());
  const d: Dev = { name, dir, svc: null as unknown as SyncService, health: new HealthStore(healthDirOf(join(dir, 'board.json'))), coach: new CoachStore(coachDirOf(join(dir, 'board.json'))), arrived: 0 };
  d.svc = new SyncService({
    boardDir: dir, userDataDir: dir, appVersion: '0.21.0-sim', secrets,
    notifyBoardChanged: () => {}, switchToBoard: () => false, onStatus: () => {},
    notifyHealthChanged: () => { d.arrived++; },
    ...(process.env.SIM_LOG ? { log: (m: string, f?: Record<string, unknown>) => console.log('LOG', name, m, JSON.stringify(f)) } : {}),
  });
  devs.push(d);
  return d;
}
async function pairDevice(d: Dev): Promise<void> {
  await d.svc.begin(`https://localhost:${port}`);
  await d.svc.finish(PASSWORD);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: string, ok: () => boolean, ms = 30_000): Promise<void> {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await sleep(150);
  }
}

const blank = (): Array<number | null> => new Array<number | null>(MINUTES_PER_DAY).fill(null);
function writeMinutes(d: Dev, date: string, minutes: Record<number, number>, opts: { ble?: boolean; n?: number } = {}): void {
  const day: MinuteDay = d.health.readDay(date) ?? { v: 1, date, hr: blank(), hrMin: blank(), hrMax: blank(), hrN: blank(), steps: blank(), hrv: blank() };
  for (const [i, hr] of Object.entries(minutes)) {
    const k = Number(i);
    day.hr[k] = hr; day.hrMin[k] = hr; day.hrMax[k] = hr; day.hrN[k] = opts.n ?? 1;
    if (opts.ble) { day.ble = day.ble ?? blank(); day.ble[k] = 1; }
  }
  d.health.writeDay(day); // the app's own write path: the sync observer sees it
}
const hrOf = (d: Dev, date: string, i: number): number | null => d.health.readDay(date)?.hr[i] ?? null;
const serverDocFiles = (prefix: string): string[] => readdirSync(join(serverData, 'users', 'owner', 'docs')).filter((f) => f.startsWith(prefix) && !f.endsWith('.meta.json'));

describe.skipIf(!available)('health through the real server (Decision 77)', () => {
  beforeAll(async () => {
    serverData = mkdtempSync(join(tmpdir(), 'krnl0-hsim-server-'));
    port = await freePort();
    const setup = spawnSync(process.execPath, [SERVER_BIN, 'setup', '--yes', '--password-stdin', '--website', 'on', '--app-sync', 'on', '--tls', 'self-signed', '--hosts', 'localhost', '--tz', 'Europe/Berlin'], { env: serverEnv(), input: PASSWORD, encoding: 'utf-8' });
    if (setup.status !== 0) throw new Error(`setup failed: ${setup.stderr}`);
    await startServer();
  }, 60_000);

  afterAll(async () => {
    for (const d of devs) d.svc.stop();
    await killServer();
    for (const d of devs) rmSync(d.dir, { recursive: true, force: true });
    if (serverData) rmSync(serverData, { recursive: true, force: true });
  });

  it('F5 F7 a year on one laptop reaches a new one; the Health window is told', async () => {
    const a = makeDevice('A');
    for (let i = 0; i < 40; i++) {
      const date = new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
      writeMinutes(a, date, { 600: 60 + (i % 7), 601: 61 });
    }
    a.health.mergeDaily({ '2026-12-01': { restingHr: 57 } });
    a.coach.append([{ type: 'coach', on: true }], Date.parse('2026-12-05T09:00:00Z'));
    await pairDevice(a);
    const b = makeDevice('B');
    await pairDevice(b);
    await until('B has 40 days', () => b.health.listDays().length === 40);
    await until('B has the night', () => b.health.readDaily().days['2026-12-01']?.restingHr === 57);
    await until('B has the coach event', () => b.coach.read().some((e) => e.type === 'coach'));
    expect(hrOf(b, '2026-11-03', 600)).toBe(62);
    expect(b.arrived).toBeGreaterThan(0);
    // No history for health documents (S16): one body each on the server.
    expect(serverDocFiles('health%3Aday%3A2026-11-01.').length).toBe(1);
  }, 90_000);

  it('F2 F4 a session on both laptops while the server crashes and comes back: one merged day everywhere', async () => {
    const [a, b] = devs as [Dev, Dev];
    const date = '2026-12-11';
    for (let m = 0; m < 6; m++) {
      writeMinutes(a, date, { [600 + m]: 80 + m }, { ble: true, n: 50 });
      writeMinutes(b, date, { [300 + m]: 58 }, { n: 3 });
      if (m === 2) await killServer();
      if (m === 4) await startServer();
      await sleep(400);
    }
    // Google's reading of minute 601 arrives on B later and beats A's Bluetooth one.
    writeMinutes(b, date, { 601: 77 }, { n: 4 });
    await until('the day agrees', () => {
      const x = a.health.readDay(date);
      const y = b.health.readDay(date);
      return !!x && !!y && JSON.stringify(x) === JSON.stringify(y) && x.hr[601] === 77 && x.hr[305] === 58 && x.hr[605] === 85;
    }, 45_000);
    expect(a.health.readDay(date)?.ble?.[601] ?? null).toBeNull();
    expect(a.health.readDay(date)?.ble?.[602]).toBe(1);
  }, 90_000);

  it('F9 forget on A, with B offline: server, history, backups and B all lose the data; B keeps what came after', async () => {
    const [a, b] = devs as [Dev, Dev];
    a.coach.append([{ type: 'shown', suggestionId: 's', kind: 'SC-03', subject: 'x', usesHealth: true, text: 'Your heart rate ran high', proactive: true }], Date.parse('2026-12-11T09:00:00Z'));
    await until('B has the health headline', () => b.coach.read().some((e) => e.type === 'shown' && e.text === 'Your heart rate ran high'));
    // A backup on the server holds the health data.
    const bk = spawnSync(process.execPath, [SERVER_BIN, 'backup'], { env: serverEnv(), encoding: 'utf-8' });
    expect(bk.status).toBe(0);
    const backups = readdirSync(join(serverData, 'backups')).filter((n) => !n.startsWith('.'));
    const backupDocs = join(serverData, 'backups', backups[backups.length - 1]!, 'users', 'owner', 'docs');
    expect(readdirSync(backupDocs).some((f) => f.startsWith('health%3Aday%3A') && !f.endsWith('.meta.json'))).toBe(true);

    b.svc.stop(); // B is away (offline)
    await sleep(1200); // B's old files are older than the forget
    a.health.forget({ byOwner: true });
    forgetHealthInCoach(join(a.dir, 'board.json'));
    await until('the server lost every day', () => serverDocFiles('health%3Aday%3A').length === 0, 30_000);
    expect(readdirSync(backupDocs).some((f) => f.startsWith('health%3Aday%3A') && !f.endsWith('.meta.json'))).toBe(false);

    // B, offline, writes a new session after the forget, then comes back.
    writeMinutes(b, '2026-12-13', { 500: 71 }, { ble: true, n: 30 });
    b.svc.start();
    await until('B dropped the old days', () => b.health.listDays().join() === '2026-12-13', 30_000);
    await until('A got the new day', () => hrOf(a, '2026-12-13', 500) === 71, 30_000);
    await until('B redacted the headline', () => b.coach.read().every((e) => e.type !== 'shown' || e.text === ''), 30_000);
    expect(b.coach.read().some((e) => e.type === 'healthForgotten')).toBe(true);
    void REDACTED_WORDS;
  }, 120_000);
});
