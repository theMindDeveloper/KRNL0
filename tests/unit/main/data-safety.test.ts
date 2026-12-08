/**
 * Decision 71 — a power cut, a damaged file or a switched board never turns
 * into an empty board. data-safety.md F1–F3, F6, F8.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { durability, loadBoardFrom, saveBoardTo, seedBoard, writeFileAtomic } from '../../../src/main/persistence/board';
import { DAILY_KEEP, keepLastGood, locateBoard, readRecovered, recoverBoard, resetCopyClock } from '../../../src/main/persistence/recovery';
import { appendTimeLog, readTimeLog } from '../../../src/main/persistence/timelog';
import { DesktopHost } from '../../../src/main/sync/host';
import { DocUnreadableError } from '../../../src/shared/sync/types';
import { SysFacade } from '../../../src/sys/SysFacade';

vi.mock('electron', () => ({
  app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), on: vi.fn() },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

let root = '';
let boardPath = '';
const ZEROS = '\0'.repeat(52155);

type B = { nodes: Array<{ id: string; kind: string; isMother?: boolean; state?: Record<string, unknown> }>; [k: string]: unknown };
/** The seed with plans in the Todo window. */
function boardWith(...plans: string[]): B {
  const b = seedBoard() as B;
  const todo = b.nodes.find((n) => n.kind === 'todo' && n.isMother)!;
  todo.state = { ...(todo.state ?? {}), items: plans.map((text, i) => ({ id: `p${i}`, text, done: false })) };
  return b;
}
const plansIn = (b: unknown): string[] =>
  (((b as B).nodes.find((n) => n.kind === 'todo' && n.isMother)?.state?.items ?? []) as Array<{ text: string }>).map((i) => i.text);
const onDisk = (): unknown => JSON.parse(readFileSync(boardPath, 'utf-8'));
const index = (activeId: string, ids: string[] = [activeId]) =>
  writeFileSync(join(root, 'boards.json'), JSON.stringify({ version: 1, boards: ids.map((id) => ({ id, name: id })), activeId }));
const setTime = (path: string, ms: number) => utimesSync(path, new Date(ms), new Date(ms));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'krnl-safety-'));
  boardPath = join(root, 'board.json');
  resetCopyClock();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('F1 durable saves', () => {
  it('every atomic write is flushed to disk before it replaces the file', () => {
    const before = durability.flushes;
    writeFileAtomic(boardPath, '{"nodes":[]}');
    saveBoardTo(boardPath, boardWith('a'));
    expect(durability.flushes - before).toBeGreaterThanOrEqual(2);
    expect(plansIn(onDisk())).toEqual(['a']);
    expect(readdirSync(root).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });
});

describe('F2 last good copies', () => {
  it('keeps the previous good board, filed by board id, and a daily copy', () => {
    index('b1');
    saveBoardTo(boardPath, boardWith('first'));
    saveBoardTo(boardPath, boardWith('second')); // copies "first" before replacing it
    const dir = join(root, 'backups', 'boards', 'b1');
    expect(plansIn(JSON.parse(readFileSync(join(dir, 'last.json'), 'utf-8')))).toEqual(['first']);
    expect(readdirSync(dir).filter((f) => f.startsWith('daily-'))).toHaveLength(1);
  });

  it('never replaces a good copy with a damaged file', () => {
    index('b1');
    saveBoardTo(boardPath, boardWith('good'));
    keepLastGood(boardPath, Date.now());
    writeFileSync(boardPath, ZEROS);
    keepLastGood(boardPath, Date.now() + 60 * 60 * 1000);
    expect(plansIn(JSON.parse(readFileSync(join(root, 'backups', 'boards', 'b1', 'last.json'), 'utf-8')))).toEqual(['good']);
  });

  it(`keeps the last ${DAILY_KEEP} daily copies`, () => {
    index('b1');
    writeFileSync(boardPath, JSON.stringify(boardWith('x')));
    const day = 24 * 60 * 60 * 1000;
    const t0 = new Date(2026, 0, 1, 12).getTime();
    for (let i = 0; i < 20; i++) keepLastGood(boardPath, t0 + i * day);
    const dailies = readdirSync(join(root, 'backups', 'boards', 'b1')).filter((f) => f.startsWith('daily-')).sort();
    expect(dailies).toHaveLength(DAILY_KEEP);
    expect(dailies.at(-1)).toBe('daily-2026-01-20.json');
  });

  it('a parked board is filed under its own id', () => {
    index('b1', ['b1', 'b2']);
    const parked = join(root, 'boards', 'b2', 'board.json');
    mkdirSync(join(root, 'boards', 'b2'), { recursive: true });
    expect(locateBoard(parked)).toEqual({ root, id: 'b2' });
    saveBoardTo(parked, boardWith('parked one'));
    saveBoardTo(parked, boardWith('parked two'));
    expect(existsSync(join(root, 'backups', 'boards', 'b2', 'last.json'))).toBe(true);
  });
});

describe('F3 recovery, not a fresh start', () => {
  it('the incident: a zeroed board.json comes back from its last good copy, no seed', () => {
    index('b1');
    saveBoardTo(boardPath, boardWith('Call Ana', 'Pay rent'));
    saveBoardTo(boardPath, boardWith('Call Ana', 'Pay rent', 'Book dentist'));
    writeFileSync(boardPath, ZEROS);
    const loaded = loadBoardFrom(boardPath);
    expect(plansIn(loaded)).toEqual(['Call Ana', 'Pay rent']);
    expect(plansIn(onDisk())).toEqual(['Call Ana', 'Pay rent']); // written back: the next start is normal
    expect(readdirSync(root).some((f) => f.startsWith('board.json.corrupt-'))).toBe(true); // the damaged file is kept
  });

  it('takes the newest good copy across kinds (the sync base can be newer than last.json)', () => {
    index('b1');
    const dir = join(root, 'backups', 'boards', 'b1');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'last.json'), JSON.stringify(boardWith('old')));
    setTime(join(dir, 'last.json'), Date.now() - 60 * 60 * 1000);
    mkdirSync(join(root, 'sync', 'base'), { recursive: true });
    const base = join(root, 'sync', 'base', `${encodeURIComponent('board:b1')}.json`);
    writeFileSync(base, JSON.stringify({ rev: 841, body: boardWith('newest') }));
    writeFileSync(boardPath, '{"nodes": [ {"id"');
    expect(recoverBoard(boardPath).source).toBe('sync base');
    expect(plansIn(loadBoardFrom(boardPath))).toEqual(['newest']);
  });

  it('skips damaged copies and falls back to the next good one', () => {
    index('b1');
    const dir = join(root, 'backups', 'boards', 'b1');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'last.json'), ZEROS);
    writeFileSync(join(dir, 'daily-2026-12-01.json'), JSON.stringify(boardWith('daily')));
    setTime(join(dir, 'daily-2026-12-01.json'), Date.now() - 1000 * 60 * 60 * 48);
    writeFileSync(boardPath, ZEROS);
    expect(plansIn(loadBoardFrom(boardPath))).toEqual(['daily']);
  });

  it('never uses another board\'s copies after a board switch', () => {
    index('b1', ['b1', 'b2']);
    saveBoardTo(boardPath, boardWith('board one'));
    saveBoardTo(boardPath, boardWith('board one again'));
    index('b2', ['b1', 'b2']); // b2 is open now; its board.json breaks
    writeFileSync(boardPath, ZEROS);
    expect(plansIn(loadBoardFrom(boardPath))).toEqual([]); // nothing of b2's: the first layout, never b1's plans
  });

  it('with nothing to recover from, starts from the first layout and marks it for sync', () => {
    index('b1');
    mkdirSync(join(root, 'sync'), { recursive: true });
    writeFileSync(boardPath, ZEROS);
    const loaded = loadBoardFrom(boardPath);
    expect(plansIn(loaded)).toEqual([]);
    expect(readRecovered(root, 'board:b1')).not.toBeNull();
  });

  it('a recovered board is marked for sync only where sync has been used', () => {
    index('b1');
    saveBoardTo(boardPath, boardWith('x'));
    saveBoardTo(boardPath, boardWith('y'));
    writeFileSync(boardPath, ZEROS);
    loadBoardFrom(boardPath);
    expect(existsSync(join(root, 'sync'))).toBe(false);
  });

  it('an update backup is used only when there is a single board', () => {
    index('b1');
    mkdirSync(join(root, 'backups'), { recursive: true });
    writeFileSync(join(root, 'backups', 'board-v0.18.0-before-v0.19.0.json'), JSON.stringify(boardWith('from the update copy')));
    writeFileSync(boardPath, ZEROS);
    expect(plansIn(loadBoardFrom(boardPath))).toEqual(['from the update copy']);
    index('b1', ['b1', 'b2']);
    writeFileSync(boardPath, ZEROS);
    rmSync(join(root, 'backups', 'boards'), { recursive: true, force: true });
    expect(plansIn(loadBoardFrom(boardPath))).toEqual([]);
  });
});

describe('F8 the terminal recovers the same way', () => {
  it('with no window open, a command runs on the recovered board', async () => {
    index('b1');
    saveBoardTo(boardPath, boardWith('Call Ana'));
    saveBoardTo(boardPath, boardWith('Call Ana', 'later'));
    writeFileSync(boardPath, ZEROS);
    const f = new SysFacade({ boardPath, hasOpenRenderer: () => false, onBoardChanged: () => {} });
    const res = await f.run(['habit', 'add', 'Read']);
    expect(res.ok).toBe(true);
    expect(plansIn(onDisk())).toEqual(['Call Ana']);
    const habits = ((onDisk() as B).nodes.find((n) => n.kind === 'habit' && n.isMother)?.state?.habits ?? []) as Array<{ name: string }>;
    expect(habits.map((h) => h.name)).toContain('Read');
  });

  it('with the window open, it changes nothing (the window writes its newer board back)', async () => {
    writeFileSync(boardPath, ZEROS);
    const f = new SysFacade({ boardPath, hasOpenRenderer: () => true, onBoardChanged: () => {} });
    const res = await f.run(['habit', 'add', 'Read']);
    expect(res.ok).toBe(false);
    expect(readFileSync(boardPath, 'utf-8')).toBe(ZEROS);
  });
});

describe('time log after a power cut', () => {
  it('zero bytes in a month file are skipped, and new lines after them stay readable', () => {
    appendTimeLog(root, [{ type: 'app.opened' }], Date.parse('2026-12-06T00:50:00Z'));
    const month = join(root, 'timelog', readdirSync(join(root, 'timelog')).find((f) => f.endsWith('.jsonl'))!);
    writeFileSync(month, readFileSync(month, 'utf-8') + '\0'.repeat(300));
    appendTimeLog(root, [{ type: 'app.closed' }], Date.parse('2026-12-06T00:51:00Z'));
    expect(readTimeLog(root).map((e) => e.type)).toEqual(['app.opened', 'app.closed']);
  });
});

describe('F6 the sync host never reads damage as "not here"', () => {
  const host = () => new DesktopHost({ boardDir: root, notifyBoardChanged: () => {}, switchToBoard: () => true });

  it('a damaged board.json throws DocUnreadableError (not null, which would mean deleted)', () => {
    index('b1');
    writeFileSync(boardPath, ZEROS);
    expect(() => host().read('board:b1')).toThrow(DocUnreadableError);
  });

  it('a damaged boards.json throws for the list and for every board', () => {
    writeFileSync(join(root, 'boards.json'), ZEROS);
    writeFileSync(boardPath, JSON.stringify(boardWith('x')));
    expect(() => host().read('boards')).toThrow(DocUnreadableError);
    expect(() => host().read('board:b1')).toThrow(DocUnreadableError);
    expect(host().localDocs()).toEqual([]);
  });

  it('a missing board is still null (a real delete)', () => {
    index('b1');
    expect(host().read('board:b1')).toBeNull();
  });

  it('exposes and clears the recovered marker', () => {
    index('b1');
    mkdirSync(join(root, 'sync'), { recursive: true });
    writeFileSync(boardPath, ZEROS);
    loadBoardFrom(boardPath);
    const h = host();
    expect(h.recovered('board:b1')).not.toBeNull();
    h.clearRecovered('board:b1');
    expect(h.recovered('board:b1')).toBeNull();
  });
});
