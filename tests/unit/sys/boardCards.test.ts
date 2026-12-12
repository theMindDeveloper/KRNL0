// Decision 80, boards.md F11 — `krnl board …` and `krnl card show|hide`.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { seedBoard } from '../../../src/main/persistence/board';
import { boardDelete, boardList, boardNew, boardSwitch, cardHide, cardShow } from '../../../src/sys/commands/boards';
import { SysParser } from '../../../src/sys/parser';

type Raw = { nodes: Array<Record<string, unknown>>; edges: unknown[]; canvases?: Array<{ id: string; name: string }>; activeCanvasId?: string };

let dir = '';
const ctx = () => ({ boardPath: join(dir, 'board.json') });
const read = (): Raw => JSON.parse(readFileSync(join(dir, 'board.json'), 'utf8')) as Raw;
const node = (id: string) => read().nodes.find((n) => n.id === id) as { canvasId?: string; shownOn?: Record<string, unknown> };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'krnl-cards-'));
  const b = seedBoard() as unknown as Raw;
  b.nodes.push({ id: 'task-lecture', kind: 'todo.task', isMother: false, position: { x: 10, y: 10 }, canvasId: 'canvas-main', state: { text: 'Lecture' }, config: {} });
  writeFileSync(join(dir, 'board.json'), JSON.stringify(b));
});
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe('krnl board / card (Decision 80)', () => {
  it('board new opens a new board; board list shows both, one plan', () => {
    expect(boardNew(ctx(), 'Uni').ok).toBe(true);
    const b = read();
    expect(b.canvases!.map((c) => c.name)).toEqual(['Main', 'Uni']);
    expect(b.canvases!.find((c) => c.id === b.activeCanvasId)!.name).toBe('Uni');
    const list = boardList(ctx(), false);
    expect(list.message).toContain('Uni');
    expect(list.message).toContain('the same on every board');
    expect(boardNew(ctx(), 'uni').ok).toBe(false);
  });

  it('card show puts the task on another board; card hide takes it off; the only board stays', () => {
    boardNew(ctx(), 'Uni');
    const uni = read().canvases!.find((c) => c.name === 'Uni')!.id;
    expect(cardShow(ctx(), 'Lecture', 'Uni').ok).toBe(true);
    expect(node('task-lecture').shownOn![uni]).toEqual({ x: 10, y: 10 });
    expect(cardHide(ctx(), 'Lecture', 'Uni').ok).toBe(true);
    expect(node('task-lecture').shownOn).toBeUndefined();
    const last = cardHide(ctx(), 'Lecture', 'Main');
    expect(last.ok).toBe(false);
    expect(last.message).toContain('only on');
  });

  it('board delete keeps the tasks', () => {
    boardNew(ctx(), 'Uni');
    boardSwitch(ctx(), 'Main');
    expect(boardDelete(ctx(), 'Main').ok).toBe(true);
    expect(node('task-lecture').canvasId).toBe(read().canvases![0]!.id);
    expect(boardDelete(ctx(), 'Uni').ok).toBe(false);
  });

  it('parses card show|hide with a board name of several words', () => {
    expect(SysParser.parse(['card', 'show', 'Lecture', 'Linear', 'algebra'])).toEqual({ kind: 'card', sub: 'show', ref: 'Lecture', board: 'Linear algebra' });
    expect(SysParser.parse(['card', 'hide', 'Lecture'])).toEqual({ kind: 'card', sub: 'hide', ref: 'Lecture', board: undefined });
  });
});
