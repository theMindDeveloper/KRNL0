/**
 * The storage of separate boards (Decision 49). Decision 74 merges them into
 * one plan on start (boardsMerge.test.ts); these primitives still make the
 * fixtures for that, and keep older folders readable.
 * Storage: the open board keeps board.json and timelog/ where they always
 * were; every other board is parked in boards/<id>/ and swapped in on switch.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { seedBoard } from '../../../src/main/persistence/board';
import {
  ackBoardsNotice, createBoard, deleteBoard, listBoards, parkedBoardDirs, readBoardsIndex, renameBoard, switchBoard,
} from '../../../src/main/persistence/boards';

type Raw = { nodes: Array<Record<string, unknown>>; edges: Array<Record<string, unknown>>; [k: string]: unknown };

let dir = '';
const boardPath = () => join(dir, 'board.json');
const read = (p = boardPath()): Raw => JSON.parse(readFileSync(p, 'utf8')) as Raw;
const write = (b: unknown, p = boardPath()) => writeFileSync(p, JSON.stringify(b, null, 2));
const mother = (b: Raw, kind: string) => b.nodes.find((n) => n.kind === kind && n.isMother === true)!;

/** A board with three todo items (one done), two habits and a note. */
function seeded(): Raw {
  const b = seedBoard() as unknown as Raw;
  (mother(b, 'todo').state as Record<string, unknown>).items = [
    { id: 'i1', text: 'Read', done: false }, { id: 'i2', text: 'Write', done: false }, { id: 'i3', text: 'Old', done: true },
  ];
  (mother(b, 'habit').state as Record<string, unknown>).habits = [
    { id: 'h1', name: 'Run', log: ['2026-11-01', '2026-11-02'] }, { id: 'h2', name: 'Read', log: ['2026-11-02'] },
  ];
  b.nodes.push({ id: 'note-main', kind: 'text', position: { x: 0, y: 0 }, canvasId: 'canvas-main', state: { text: 'main note' } });
  return b;
}

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'krnl-boards-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe('F1 — the list of boards', () => {
  it('a board with one canvas becomes one board, with no notice and no change to board.json', () => {
    const before = seeded();
    write(before);
    const index = readBoardsIndex(dir);
    expect(index.boards).toEqual([{ id: 'canvas-main', name: 'Main' }]);
    expect(index.activeId).toBe('canvas-main');
    expect(index.notice ?? null).toBeNull();
    expect(read()).toEqual(before);
  });

  it('lists each board with its open plans and habits', () => {
    write(seeded());
    createBoard(dir, 'Uni');
    const list = listBoards(dir);
    expect(list.boards.map((b) => [b.name, b.active, b.plans, b.habits])).toEqual([['Main', true, 2, 2], ['Uni', false, 0, 0]]);
  });
});

describe('F2 — a new board', () => {
  it('starts empty: its own lists, nothing from the open board', () => {
    write(seeded());
    const res = createBoard(dir, 'Uni');
    expect(typeof res).toBe('object');
    const id = (res as { id: string }).id;
    const parked = read(join(dir, 'boards', id, 'board.json'));
    expect((mother(parked, 'todo').state as { items?: unknown[] }).items ?? []).toHaveLength(0);
    expect((mother(parked, 'habit').state as { habits?: unknown[] }).habits ?? []).toHaveLength(0);
    expect(parked.nodes.some((n) => n.id === 'note-main')).toBe(false);
  });

  it('"copy my habits" brings the habits with their history at zero; plans are not copied', () => {
    write(seeded());
    const id = (createBoard(dir, 'Uni', { copyHabits: true }) as { id: string }).id;
    const parked = read(join(dir, 'boards', id, 'board.json'));
    const habits = (mother(parked, 'habit').state as { habits: Array<{ name: string; log: string[] }> }).habits;
    expect(habits.map((h) => h.name)).toEqual(['Run', 'Read']);
    expect(habits.every((h) => h.log.length === 0)).toBe(true);
    expect((mother(parked, 'todo').state as { items?: unknown[] }).items ?? []).toHaveLength(0);
  });

  it('needs a name, and a name that is not taken', () => {
    write(seeded());
    expect(createBoard(dir, '  ')).toBe('a board needs a name');
    createBoard(dir, 'Uni');
    expect(createBoard(dir, 'uni')).toContain('already a board called');
  });
});

describe('F3 — switching', () => {
  it('parks the open board with its time log and brings the other back; switching again restores it exactly', () => {
    const main = seeded();
    write(main);
    mkdirSync(join(dir, 'timelog'));
    writeFileSync(join(dir, 'timelog', '2026-11.jsonl'), '{"type":"main"}\n');
    const uni = (createBoard(dir, 'Uni') as { id: string }).id;

    expect(switchBoard(dir, 'Uni')).toMatchObject({ id: uni });
    expect(readBoardsIndex(dir).activeId).toBe(uni);
    expect(read().nodes.some((n) => n.id === 'note-main')).toBe(false);
    expect(existsSync(join(dir, 'timelog'))).toBe(false);
    expect(readFileSync(join(dir, 'boards', 'canvas-main', 'timelog', '2026-11.jsonl'), 'utf8')).toContain('main');

    // Work in Uni: a plan and a line of time log.
    const u = read();
    (mother(u, 'todo').state as Record<string, unknown>).items = [{ id: 'u1', text: 'Lecture', done: false }];
    write(u);
    mkdirSync(join(dir, 'timelog'));
    writeFileSync(join(dir, 'timelog', '2026-11.jsonl'), '{"type":"uni"}\n');

    expect(switchBoard(dir, 'Main')).toMatchObject({ id: 'canvas-main' });
    expect(read()).toEqual(main);
    expect(readFileSync(join(dir, 'timelog', '2026-11.jsonl'), 'utf8')).toContain('main');
    expect(listBoards(dir).boards.find((b) => b.id === uni)?.plans).toBe(1);
    expect(readFileSync(join(dir, 'boards', uni, 'timelog', '2026-11.jsonl'), 'utf8')).toContain('uni');
  });

  it('finds a board by id, name or the start of either; says so when there is none', () => {
    write(seeded());
    createBoard(dir, 'Side project');
    expect(switchBoard(dir, 'side')).toMatchObject({ name: 'Side project' });
    expect(switchBoard(dir, 'nope')).toBe('no board "nope"');
    expect(existsSync(boardPath())).toBe(true);
  });

  it('switching to the open board changes nothing', () => {
    const main = seeded();
    write(main);
    expect(switchBoard(dir, 'Main')).toMatchObject({ id: 'canvas-main' });
    expect(read()).toEqual(main);
  });
});

describe('F4 — one timer at a time', () => {
  it('leaving a board whose timer is running records where it runs; coming back clears it', () => {
    const main = seeded();
    Object.assign(mother(main, 'pomo').state as Record<string, unknown>, { status: 'running', startedAt: '2026-11-20T09:00:00.000Z', label: 'Essay' });
    write(main);
    createBoard(dir, 'Uni');
    switchBoard(dir, 'Uni');
    expect(listBoards(dir).recording).toEqual({ boardId: 'canvas-main', startedAt: '2026-11-20T09:00:00.000Z', label: 'Essay' });
    switchBoard(dir, 'Main');
    expect(listBoards(dir).recording).toBeNull();
  });

  it('a board whose timer is idle leaves no recording note', () => {
    write(seeded());
    createBoard(dir, 'Uni');
    switchBoard(dir, 'Uni');
    expect(listBoards(dir).recording).toBeNull();
  });
});

describe('F5 / F6 — rename and delete', () => {
  it('renames, and refuses a taken name', () => {
    write(seeded());
    createBoard(dir, 'Uni');
    expect(renameBoard(dir, 'Uni', 'University')).toMatchObject({ name: 'University' });
    expect(renameBoard(dir, 'University', 'main')).toContain('already a board called');
    expect(listBoards(dir).boards.map((b) => b.name)).toEqual(['Main', 'University']);
  });

  it('never deletes the open board or the last one; a deleted board is kept in boards/.deleted', () => {
    write(seeded());
    expect(deleteBoard(dir, 'Main')).toBe('cannot delete the last board');
    const id = (createBoard(dir, 'Uni') as { id: string }).id;
    expect(deleteBoard(dir, 'Main')).toContain('cannot be deleted');
    expect(deleteBoard(dir, 'Uni')).toMatchObject({ id });
    expect(listBoards(dir).boards.map((b) => b.name)).toEqual(['Main']);
    expect(existsSync(join(dir, 'boards', id))).toBe(false);
    expect(readdirSync(join(dir, 'boards', '.deleted')).some((n) => n.startsWith(id))).toBe(true);
  });
});

// Decision 74 supersedes F8: boards are the canvases of the one board.json,
// so a file with several canvases is never split into separate boards again.
describe('Decision 74 — several canvases stay one plan', () => {
  function threeCanvases(): Raw {
    const b = seeded();
    b.canvases = [{ id: 'canvas-main', name: 'Main' }, { id: 'c-research', name: 'Research' }, { id: 'c-ideas', name: 'Ideas' }];
    b.activeCanvasId = 'c-research';
    b.nodes.push(
      { id: 'note-r1', kind: 'text', position: { x: 0, y: 0 }, canvasId: 'c-research', state: { text: 'r1' } },
      { id: 'note-r2', kind: 'text', position: { x: 9, y: 9 }, canvasId: 'c-research', state: { text: 'r2' } },
      { id: 'note-i1', kind: 'text', position: { x: 0, y: 0 }, canvasId: 'c-ideas', state: { text: 'i1' } },
    );
    b.edges.push(
      { id: 'e-rr', from: { nodeId: 'note-r1', event: 'x' }, to: { nodeId: 'note-r2', command: 'y' } },
      { id: 'e-mr', from: { nodeId: 'note-main', event: 'x' }, to: { nodeId: 'note-r1', command: 'y' } },
    );
    b.drawings = [{ id: 's-main', canvasId: 'canvas-main' }, { id: 's-r', canvasId: 'c-research' }];
    return b;
  }

  it('the list has the one entry, and board.json is left as it is', () => {
    const before = threeCanvases();
    write(before);
    const index = readBoardsIndex(dir);
    expect(index.boards).toEqual([{ id: 'canvas-main', name: 'Main' }]);
    expect(index.notice ?? null).toBeNull();
    expect(existsSync(join(dir, 'boards'))).toBe(false);
    expect(read()).toEqual(before);
  });
});

describe('NF2 — a switch that fails changes nothing', () => {
  it('a failure before anything moved leaves the open board where it is', () => {
    write(seeded());
    createBoard(dir, 'Uni');
    // The open board cannot be parked: a file sits where its folder must go.
    mkdirSync(join(dir, 'boards'), { recursive: true });
    writeFileSync(join(dir, 'boards', 'canvas-main'), 'in the way');
    const res = switchBoard(dir, 'Uni');
    expect(typeof res).toBe('string');
    expect(readBoardsIndex(dir).activeId).toBe('canvas-main');
    expect(read().nodes.map((n) => n.id)).toContain('note-main');
  });

  it('after a switch the list and the files always agree on which board is open', () => {
    write(seeded());
    mkdirSync(join(dir, 'timelog'), { recursive: true });
    writeFileSync(join(dir, 'timelog', '2026-11.jsonl'), 'main log');
    const uni = (createBoard(dir, 'Uni') as { id: string }).id;
    mkdirSync(join(dir, 'boards', uni, 'timelog'), { recursive: true });
    writeFileSync(join(dir, 'boards', uni, 'timelog', '2026-11.jsonl'), 'uni log');
    const res = switchBoard(dir, 'Uni');
    // Whatever the platform allowed, the folder is consistent: the list and
    // the files agree on which board is open.
    const open = readBoardsIndex(dir).activeId;
    const log = readFileSync(join(dir, 'timelog', '2026-11.jsonl'), 'utf8');
    if (typeof res === 'string') {
      expect(open).toBe('canvas-main');
      expect(log).toBe('main log');
      expect(read().nodes.map((n) => n.id)).toContain('note-main');
    } else {
      expect(open).toBe(uni);
      expect(log).toBe('uni log');
      expect(readFileSync(join(dir, 'boards', 'canvas-main', 'timelog', '2026-11.jsonl'), 'utf8')).toBe('main log');
    }
  });
});

describe('a lost list of boards finds the parked boards again', () => {
  it('rebuilds the list from the folders in boards/', () => {
    write(seeded());
    const uni = (createBoard(dir, 'Uni') as { id: string }).id;
    rmSync(join(dir, 'boards.json'));
    const rebuilt = readBoardsIndex(dir);
    expect(rebuilt.activeId).toBe('canvas-main');
    expect(rebuilt.boards.map((b) => b.id).sort()).toEqual(['canvas-main', uni].sort());
    // The parked board can still be opened, and the deleted bin is not a board.
    mkdirSync(join(dir, 'boards', '.deleted', 'old'), { recursive: true });
    writeFileSync(join(dir, 'boards', '.deleted', 'old', 'board.json'), '{}');
    rmSync(join(dir, 'boards.json'));
    expect(readBoardsIndex(dir).boards).toHaveLength(2);
    expect(typeof switchBoard(dir, uni)).toBe('object');
  });
});

describe('F2 — copied habits start today', () => {
  it('rest days, pauses and the old start date stay behind', () => {
    const main = seeded();
    (mother(main, 'habit').state as Record<string, unknown>).habits = [
      { id: 'h1', name: 'Run', createdAt: '2025-01-01T08:00:00.000Z', log: ['2026-11-01'], rest: ['2026-10-01'], pauses: [{ from: '2026-09-01', to: '2026-09-07' }], perWeek: 3 },
    ];
    write(main);
    const id = (createBoard(dir, 'Uni', { copyHabits: true }) as { id: string }).id;
    const h = (mother(read(join(dir, 'boards', id, 'board.json')), 'habit').state as { habits: Array<Record<string, unknown>> }).habits[0]!;
    expect(h.log).toEqual([]);
    expect(h.rest).toBeUndefined();
    expect(h.pauses).toBeUndefined();
    expect(h.perWeek).toBe(3);
    expect(String(h.createdAt).slice(0, 4)).not.toBe('2025');
  });
});

describe('second review: nothing is misplaced, nothing is left without a copy', () => {
  it('a copied habit is a new habit, with its own id', () => {
    write(seeded());
    const id = (createBoard(dir, 'Uni', { copyHabits: true }) as { id: string }).id;
    const habits = (mother(read(join(dir, 'boards', id, 'board.json')), 'habit').state as { habits: Array<{ id: string; name: string }> }).habits;
    expect(habits.map((h) => h.name)).toEqual(['Run', 'Read']);
    expect(habits.some((h) => h.id === 'h1' || h.id === 'h2')).toBe(false);
    expect(new Set(habits.map((h) => h.id)).size).toBe(2);
  });

  it('the folders of the parked boards are listed for the safety copy, without the deleted bin', () => {
    write(seeded());
    const uni = (createBoard(dir, 'Uni') as { id: string }).id;
    const gone = (createBoard(dir, 'Gone') as { id: string }).id;
    deleteBoard(dir, gone);
    expect(parkedBoardDirs(dir)).toEqual([join(dir, 'boards', uni)]);
  });
});
