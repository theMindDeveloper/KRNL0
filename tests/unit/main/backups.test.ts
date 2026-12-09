// Settings › Backups and `krnl backup` (owner, 2026-12-08): see how many
// copies there are, make one, load one (the board as it is now is kept first).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saveBoardTo, seedBoard } from '../../../src/main/persistence/board';
import { resetCopyClock } from '../../../src/main/persistence/recovery';
import { backupNow, listBoardBackups, restoreBoardBackup } from '../../../src/main/persistence/backups';
import { SysFacade } from '../../../src/sys/SysFacade';
import { SysParser } from '../../../src/sys/parser';

vi.mock('electron', () => ({
  app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), on: vi.fn() },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

type B = { nodes: Array<{ kind: string; isMother?: boolean; state?: Record<string, unknown> }> };
function boardWith(...plans: string[]): B {
  const b = seedBoard() as B;
  const todo = b.nodes.find((n) => n.kind === 'todo' && n.isMother)!;
  todo.state = { ...(todo.state ?? {}), items: plans.map((text, i) => ({ id: `p${i}`, text, done: false })) };
  return b;
}
const plansIn = (b: unknown): string[] => (((b as B).nodes.find((n) => n.kind === 'todo' && n.isMother)?.state?.items ?? []) as Array<{ text: string }>).map((i) => i.text);

let root = '';
let boardPath = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'krnl-backups-'));
  boardPath = join(root, 'board.json');
  writeFileSync(join(root, 'boards.json'), JSON.stringify({ version: 1, boards: [{ id: 'b1', name: 'Board' }], activeId: 'b1' }));
  resetCopyClock();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('backups', () => {
  it('lists every kind of copy, newest first, with what is in it', () => {
    saveBoardTo(boardPath, boardWith('a'));
    saveBoardTo(boardPath, boardWith('a', 'b')); // keeps "a" as last good + daily
    mkdirSync(join(root, 'backups'), { recursive: true });
    writeFileSync(join(root, 'backups', 'board-v0.18.0-before-v0.19.0.json'), JSON.stringify(boardWith('old')));
    const made = backupNow(boardPath, 'manual', Date.now() + 1000);
    expect(typeof made).not.toBe('string');
    const list = listBoardBackups(boardPath);
    expect(list.map((b) => b.kind).sort()).toEqual(['daily', 'last', 'manual', 'update']);
    expect(list.find((b) => b.kind === 'update')!.label).toBe('Before update 0.19.0');
    expect(list.find((b) => b.kind === 'manual')!.items).toBeGreaterThanOrEqual(2);
  });

  it('loading a copy keeps the board as it is now first', () => {
    saveBoardTo(boardPath, boardWith('first'));
    const first = backupNow(boardPath);
    if (typeof first === 'string') throw new Error(first);
    saveBoardTo(boardPath, boardWith('first', 'second'));
    const r = restoreBoardBackup(boardPath, first.id, Date.now() + 5000);
    expect(r.ok).toBe(true);
    expect(plansIn(JSON.parse(readFileSync(boardPath, 'utf-8')))).toEqual(['first']);
    if (!r.ok || !r.kept) throw new Error('nothing kept');
    expect(r.kept.kind).toBe('restore');
    expect(listBoardBackups(boardPath).some((b) => b.id === r.kept!.id)).toBe(true);
  });

  it('refuses an id that is not one of this board\'s copies (no paths from outside)', () => {
    saveBoardTo(boardPath, boardWith('x'));
    expect(restoreBoardBackup(boardPath, '../../etc/passwd')).toMatchObject({ ok: false });
    expect(restoreBoardBackup(boardPath, 'boards.json')).toMatchObject({ ok: false });
  });

  it('a damaged board is not copied', () => {
    writeFileSync(boardPath, '\0'.repeat(100));
    expect(backupNow(boardPath)).toMatch(/damaged/);
  });
});

describe('krnl backup', () => {
  it('parses list, now and restore', () => {
    expect(SysParser.parse(['backup'])).toEqual({ kind: 'backup', sub: 'list', json: false });
    expect(SysParser.parse(['backup', 'list', '--json'])).toEqual({ kind: 'backup', sub: 'list', json: true });
    expect(SysParser.parse(['backup', 'now'])).toEqual({ kind: 'backup', sub: 'now' });
    expect(SysParser.parse(['backup', 'restore', 'backups/boards/b1/last.json'])).toEqual({ kind: 'backup', sub: 'restore', id: 'backups/boards/b1/last.json' });
  });

  it('makes, lists and loads copies from the terminal', async () => {
    saveBoardTo(boardPath, boardWith('Call Ana'));
    const f = new SysFacade({ boardPath, hasOpenRenderer: () => false, onBoardChanged: () => {} });
    const now = await f.run(['backup', 'now']);
    expect(now.ok).toBe(true);
    saveBoardTo(boardPath, boardWith('Call Ana', 'later'));
    const list = await f.run(['backup', 'list', '--json']);
    const copies = list.data as Array<{ id: string; kind: string }>;
    const manual = copies.find((c) => c.kind === 'manual')!;
    const res = await f.run(['backup', 'restore', manual.id]);
    expect(res.ok).toBe(true);
    expect(plansIn(JSON.parse(readFileSync(boardPath, 'utf-8')))).toEqual(['Call Ana']);
  });
});
