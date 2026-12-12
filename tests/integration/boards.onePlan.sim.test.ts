/**
 * Decision 80 (one plan, many boards) x Decision 77 (health and the coach's
 * log through the server), against the real server: two laptops that had
 * separate boards (Decision 49), each with its own coach log, are upgraded one
 * after the other. The first merges and syncs while the second still runs the
 * old layout; then the second merges too. Nothing is lost or doubled, no old
 * board comes back, and the coach's memory is one log on both.
 *
 * Needs the krnl0-server checkout (KRNL0_SERVER_DIR) with `npm run build`; skipped otherwise.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, spawnSync, type ChildProcess } from 'child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createServer } from 'net';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { SyncService, type SecretBox } from '../../src/main/sync/service';
import { seedBoard, saveBoardTo } from '../../src/main/persistence/board';
import { createBoard, mergeSeparateBoards, readBoardsIndex, switchBoard } from '../../src/main/persistence/boards';
import { CoachStore } from '../../src/main/coach/store';

const SERVER_DIR = process.env.KRNL0_SERVER_DIR ?? resolve(__dirname, '..', '..', '..', 'krnl0-server');
const SERVER_BIN = join(SERVER_DIR, 'bin', 'krnl0.js');
// A server that knows data documents (S16): the one whose backups can purge a document.
const dataServer = (): boolean => {
  try { return readdirSync(join(SERVER_DIR, 'dist', 'store')).includes('backup.js') && spawnSync(process.execPath, ['-e', `import('file:///${join(SERVER_DIR, 'dist', 'store', 'backup.js').replace(/\\/g, '/')}').then(m=>process.exit(m.purgeDocFromBackups?0:1))`]).status === 0; } catch { return false; }
};
const available = existsSync(join(SERVER_DIR, 'dist', 'cli', 'main.js')) && dataServer();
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

interface Dev { name: string; dir: string; svc: SyncService }
const devs: Dev[] = [];
function service(name: string, dir: string): SyncService {
  return new SyncService({
    boardDir: dir, userDataDir: dir, appVersion: '0.21.0-sim', secrets,
    notifyBoardChanged: () => {},
    switchToBoard: (id) => typeof switchBoard(dir, id) !== 'string',
    onStatus: () => {},
    ...(process.env.SIM_LOG ? { log: (m: string, f?: Record<string, unknown>) => console.log('LOG', name, m, JSON.stringify(f)) } : {}),
  });
}
function device(name: string, dir: string): Dev {
  const d = { name, dir, svc: service(name, dir) };
  devs.push(d);
  return d;
}
/** Restart a device's sync after its folder changed under it (an app update and restart). */
function restart(d: Dev): void {
  d.svc.stop();
  d.svc = service(d.name, d.dir);
  d.svc.start();
}

type Raw = { nodes: Array<Record<string, unknown>>; canvases?: Array<{ id: string; name: string }> };
const board = (dir: string): Raw => JSON.parse(readFileSync(join(dir, 'board.json'), 'utf8')) as Raw;
const todoTexts = (dir: string): string[] => {
  const m = board(dir).nodes.find((n) => n.kind === 'todo' && n.isMother === true)!;
  return ((m.state as { items: Array<{ text: string }> }).items).map((i) => i.text).sort();
};
const coachIds = (dir: string): string[] => new CoachStore(join(dir, 'coach')).read().map((e) => e.id).sort();
const listed = (dir: string): string[] => readBoardsIndex(dir).boards.map((b) => b.name).sort();
const parkedHere = (dir: string): string[] => (existsSync(join(dir, 'boards')) ? readdirSync(join(dir, 'boards')).filter((n) => !n.startsWith('.') && existsSync(join(dir, 'boards', n, 'board.json'))) : []);

function boardWithPlan(text: string): Record<string, unknown> {
  const b = seedBoard() as unknown as Raw;
  const todo = b.nodes.find((n) => n.kind === 'todo' && n.isMother === true)!;
  (todo.state as Record<string, unknown>).items = [{ id: `item-${text}`, text, done: false }];
  return b as unknown as Record<string, unknown>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: string, ok: () => boolean, ms = 40_000): Promise<void> {
  const end = Date.now() + ms;
  for (;;) {
    let good = false;
    try { good = ok(); } catch { good = false; }
    if (good) return;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await sleep(200);
  }
}

describe.skipIf(!available)('separate boards become one plan on two synced laptops (Decision 80 x Decision 77)', () => {
  let uniId = '';
  let mainCoach: string[] = [];
  let uniCoach: string[] = [];

  beforeAll(async () => {
    serverData = mkdtempSync(join(tmpdir(), 'krnl0-osim-server-'));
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

  it('the old layout: laptop A has Main and Uni, each with plans and a coach log; laptop B takes both', async () => {
    const dirA = mkdtempSync(join(tmpdir(), 'krnl0-osim-A-'));
    saveBoardTo(join(dirA, 'board.json'), boardWithPlan('Main plan'));
    readBoardsIndex(dirA);
    const uni = createBoard(dirA, 'Uni');
    if (typeof uni === 'string') throw new Error(uni);
    uniId = uni.id;
    switchBoard(dirA, 'Uni');
    saveBoardTo(join(dirA, 'board.json'), boardWithPlan('Uni plan'));
    uniCoach = new CoachStore(join(dirA, 'coach')).append([{ type: 'coach', on: true }], Date.parse('2026-12-02T08:00:00Z')).map((e) => e.id);
    switchBoard(dirA, 'Main');
    mainCoach = new CoachStore(join(dirA, 'coach')).append([{ type: 'coach', on: false }], Date.parse('2026-12-01T08:00:00Z')).map((e) => e.id);

    const a = device('A', dirA);
    await a.svc.begin(`https://localhost:${port}`);
    await a.svc.finish(PASSWORD);

    const dirB = mkdtempSync(join(tmpdir(), 'krnl0-osim-B-'));
    saveBoardTo(join(dirB, 'board.json'), seedBoard());
    readBoardsIndex(dirB);
    const b = device('B', dirB);
    await sleep(1500); // A's first upload
    await b.svc.begin(`https://localhost:${port}`);
    await b.svc.finish(PASSWORD);

    await until('B lists both boards', () => listed(dirB).join() === 'Main,Uni');
    await until('B has Uni\'s board and coach log parked', () => existsSync(join(dirB, 'boards', uniId, 'board.json')) && coachIds(join(dirB, 'boards', uniId)).join() === uniCoach.join());
    await until('B has Main\'s coach log', () => coachIds(dirB).join() === mainCoach.join());
  }, 120_000);

  it('A is upgraded: one plan with both boards; B, still on the old layout, follows without losing anything', async () => {
    const [a, b] = devs as [Dev, Dev];
    a.svc.stop();
    expect(mergeSeparateBoards(a.dir).merged).toEqual(['Uni']);
    restart(a);

    const both = [...mainCoach, ...uniCoach].sort().join();
    expect(todoTexts(a.dir)).toEqual(['Main plan', 'Uni plan']);
    expect(coachIds(a.dir).join()).toBe(both);
    await until('B gets the one plan', () => todoTexts(b.dir).join() === 'Main plan,Uni plan' && (board(b.dir).canvases ?? []).length === 2);
    await until('B lists one board', () => listed(b.dir).join() === 'Main');
    await until('B has the whole coach memory in the open log', () => coachIds(b.dir).join() === both);
    // On B, still on the old layout, Uni's old folder may stay on disk (kept, as every
    // removed board is), but it is no board any more: not listed, not opened, not merged.
    expect(readBoardsIndex(b.dir).boards.map((x) => x.id)).not.toContain(uniId);

    // A few more rounds: no old board comes back on A, nothing doubles.
    await sleep(4000);
    expect(listed(a.dir)).toEqual(['Main']);
    expect({ a: parkedHere(a.dir) }).toEqual({ a: [] });
    expect(todoTexts(a.dir)).toEqual(['Main plan', 'Uni plan']);
    expect(coachIds(a.dir).join()).toBe(both);
  }, 120_000);

  it('B is upgraded too: the merge finds nothing left to do, and both laptops agree', async () => {
    const [a, b] = devs as [Dev, Dev];
    b.svc.stop();
    expect(mergeSeparateBoards(b.dir).merged).toEqual([]);
    restart(b);
    await sleep(4000);
    const both = [...mainCoach, ...uniCoach].sort().join();
    for (const d of [a, b]) {
      expect(listed(d.dir)).toEqual(['Main']);
      expect(readBoardsIndex(d.dir).boards.map((x) => x.id)).not.toContain(uniId);
      expect(todoTexts(d.dir)).toEqual(['Main plan', 'Uni plan']);
      expect((board(d.dir).canvases ?? []).map((c) => c.name).sort()).toEqual(['Main', 'Uni']);
      expect(coachIds(d.dir).join()).toBe(both);
    }
    expect(parkedHere(a.dir)).toEqual([]);
  }, 60_000);

  it('a laptop paired after the merge gets one board with both, and no old board comes back to anyone', async () => {
    const [a, b] = devs as [Dev, Dev];
    const dirC = mkdtempSync(join(tmpdir(), 'krnl0-osim-C-'));
    saveBoardTo(join(dirC, 'board.json'), seedBoard());
    readBoardsIndex(dirC);
    const c = device('C', dirC);
    await c.svc.begin(`https://localhost:${port}`);
    await c.svc.finish(PASSWORD);
    await until('C gets the one plan', () => todoTexts(dirC).join() === 'Main plan,Uni plan');
    await sleep(5000);
    const both = [...mainCoach, ...uniCoach].sort().join();
    expect(listed(dirC)).toEqual(['Main']);
    expect(parkedHere(dirC)).toEqual([]);
    expect(coachIds(dirC).join()).toBe(both);
    for (const d of [a, b]) {
      expect(listed(d.dir)).toEqual(['Main']);
      expect(readBoardsIndex(d.dir).boards.map((x) => x.id)).not.toContain(uniId);
    }
    expect(parkedHere(a.dir)).toEqual([]);
  }, 90_000);
});
