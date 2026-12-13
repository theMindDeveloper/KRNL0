/**
 * Decision 80, boards.md F10 — the separate boards of the Decision 49 version
 * become one plan on first start. Fixtures are real separate-board folders
 * made with the old storage functions (createBoard / switchBoard).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { seedBoard } from '../../../src/main/persistence/board';
import { createBoard, mergeSeparateBoards, readBoardsIndex, switchBoard } from '../../../src/main/persistence/boards';
import { isOnCanvas } from '../../../src/shared/canvas';

type Raw = { nodes: Array<Record<string, unknown>>; edges: Array<Record<string, unknown>>; canvases?: Array<{ id: string; name: string }>; [k: string]: unknown };

let dir = '';
const boardPath = () => join(dir, 'board.json');
const read = (): Raw => JSON.parse(readFileSync(boardPath(), 'utf8')) as Raw;
const write = (b: unknown) => writeFileSync(boardPath(), JSON.stringify(b, null, 2));
const mother = (b: Raw, kind: string) => b.nodes.find((n) => n.kind === kind && n.isMother === true)!;
const st = (b: Raw, kind: string) => mother(b, kind).state as Record<string, unknown>;

/** A board with plans (items + task cards), habits, a timer record and maybe a note. */
function boardWith(prefix: string, opts: { habit?: string; habitLog?: string[]; note?: boolean } = {}): Raw {
  const b = seedBoard() as unknown as Raw;
  const tasks = [1, 2].map((k) => ({
    id: `${prefix}-task-${k}`, kind: 'todo.task', isMother: false, position: { x: 100 * k, y: 50 },
    state: { text: `${prefix} task ${k}`, done: false, parentTodoId: 'mother-todo', parentTaskId: null, todoItemId: `${prefix}-item-${k}` },
    config: {},
  }));
  st(b, 'todo').items = tasks.map((t, k) => ({ id: `${prefix}-item-${k + 1}`, text: (t.state as { text: string }).text, done: false, taskNodeId: t.id }));
  b.nodes.push(...tasks);
  st(b, 'habit').habits = [{ id: `${prefix}-habit`, name: opts.habit ?? `${prefix} habit`, log: opts.habitLog ?? ['2026-12-01'], archived: false }];
  b.nodes.push({ id: `${prefix}-lane`, kind: 'habit.lane', isMother: false, position: { x: 0, y: 300 }, state: { habitId: `${prefix}-habit` }, config: {} });
  st(b, 'pomo').history = [{ id: `${prefix}-span`, startedAt: '2026-12-01T09:00:00Z', endedAt: '2026-12-01T09:25:00Z', durationMin: 25, label: '', completed: true }];
  if (opts.note) b.nodes.push({ id: `${prefix}-note`, kind: 'text', isMother: false, position: { x: 9, y: 9 }, state: { text: 'proof sketch' }, config: {} });
  b.edges.push({ id: `${prefix}-wire`, from: { nodeId: `${prefix}-task-1`, event: 'task.next' }, to: { nodeId: `${prefix}-task-2`, command: 'task.activate' }, enabled: true });
  return b;
}

/** Old separate boards: "Main" open, "Uni" parked, each with its own lists and time log. */
function separateBoards(): void {
  write(boardWith('main', { habit: 'Run', habitLog: ['2026-12-01'] }));
  readBoardsIndex(dir);
  const uni = createBoard(dir, 'Uni');
  if (typeof uni === 'string') throw new Error(uni);
  switchBoard(dir, 'Uni');
  write(boardWith('uni', { habit: 'run', habitLog: ['2026-12-02'], note: true }));
  mkdirSync(join(dir, 'timelog'), { recursive: true });
  writeFileSync(join(dir, 'timelog', '2026-12.jsonl'), JSON.stringify({ v: 1, id: 'uni-log-1', at: '2026-12-02T10:00:00.000Z', type: 'app.opened' }) + '\n');
  switchBoard(dir, 'Main');
  mkdirSync(join(dir, 'timelog'), { recursive: true });
  writeFileSync(join(dir, 'timelog', '2026-12.jsonl'), JSON.stringify({ v: 1, id: 'main-log-1', at: '2026-12-01T10:00:00.000Z', type: 'app.opened' }) + '\n');
}

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'krnl-merge-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe('F10 — separate boards become one plan', () => {
  it('both boards remain as boards, and the Todo list holds the plans of both', () => {
    separateBoards();
    const { merged } = mergeSeparateBoards(dir);
    expect(merged).toEqual(['Uni']);
    const b = read();
    expect(b.canvases!.map((c) => c.name)).toEqual(['Main', 'Uni']);
    const items = (st(b, 'todo').items as Array<{ id: string }>).map((i) => i.id);
    expect(items).toEqual(['main-item-1', 'main-item-2', 'uni-item-1', 'uni-item-2']);
    expect(b.nodes.filter((n) => n.kind === 'todo.task')).toHaveLength(4);
  });

  it("each board's cards, note and wires are on that board", () => {
    separateBoards();
    mergeSeparateBoards(dir);
    const b = read();
    const uniId = b.canvases!.find((c) => c.name === 'Uni')!.id;
    const mainId = b.canvases!.find((c) => c.name === 'Main')!.id;
    const node = (id: string) => b.nodes.find((n) => n.id === id) as { id: string; kind: string; canvasId?: string };
    expect(isOnCanvas(node('uni-task-1'), uniId)).toBe(true);
    expect(isOnCanvas(node('uni-task-1'), mainId)).toBe(false);
    expect(isOnCanvas(node('uni-note'), uniId)).toBe(true);
    expect(isOnCanvas(node('main-task-1'), mainId)).toBe(true);
    expect(b.edges.find((e) => e.id === 'uni-wire')!.canvasId).toBe(uniId);
  });

  it('a habit with the same name joins the existing one, ticks combined; its card is shown on the other board', () => {
    separateBoards();
    mergeSeparateBoards(dir);
    const b = read();
    const habits = st(b, 'habit').habits as Array<{ id: string; name: string; log: string[] }>;
    expect(habits).toHaveLength(1);
    expect(habits[0]!.log).toEqual(['2026-12-02', '2026-12-01']);
    const lanes = b.nodes.filter((n) => n.kind === 'habit.lane');
    expect(lanes).toHaveLength(1);
    const uniId = b.canvases!.find((c) => c.name === 'Uni')!.id;
    expect((lanes[0]!.shownOn as Record<string, unknown>)[uniId]).toEqual({ x: 0, y: 300 });
  });

  it('timer history and the time log of both are kept', () => {
    separateBoards();
    mergeSeparateBoards(dir);
    const b = read();
    expect((st(b, 'pomo').history as Array<{ id: string }>).map((h) => h.id).sort()).toEqual(['main-span', 'uni-span']);
    const log = readFileSync(join(dir, 'timelog', '2026-12.jsonl'), 'utf8').trim().split('\n').map((l) => (JSON.parse(l) as { id: string }).id);
    expect(log).toEqual(['main-log-1', 'uni-log-1']);
  });

  it('keeps copies of everything as it was, and starting again changes nothing', () => {
    separateBoards();
    mergeSeparateBoards(dir);
    expect(readdirSync(dir).some((f) => f.startsWith('board.json.before-one-plan-'))).toBe(true);
    const bin = readdirSync(join(dir, 'boards')).find((f) => f.startsWith('.merged-'))!;
    expect(readdirSync(join(dir, 'boards', bin))).toHaveLength(1);
    const once = read();
    expect(mergeSeparateBoards(dir).merged).toEqual([]);
    expect(read().nodes).toEqual(once.nodes);
    expect(readBoardsIndex(dir).boards).toHaveLength(1);
  });

  it('says so once: the notice names the boards until it is acknowledged', () => {
    separateBoards();
    mergeSeparateBoards(dir);
    expect(readBoardsIndex(dir).notice).toEqual({ kept: 'Main', others: ['Uni'] });
  });

  it('with the original board parked (Uni open, Main parked) the two stay two boards, under their own names', () => {
    separateBoards();
    switchBoard(dir, 'Uni');
    const { merged } = mergeSeparateBoards(dir);
    expect(merged).toEqual(['Main']);
    const b = read();
    expect(b.canvases!.map((c) => c.name)).toEqual(['Uni', 'Main']);
    const [uniId, mainId] = b.canvases!.map((c) => c.id);
    expect(uniId).not.toBe(mainId);
    const node = (id: string) => b.nodes.find((n) => n.id === id) as { id: string; kind: string; canvasId?: string };
    expect(isOnCanvas(node('main-task-1'), mainId!)).toBe(true);
    expect(isOnCanvas(node('main-task-1'), uniId!)).toBe(false);
    expect(isOnCanvas(node('uni-note'), uniId!)).toBe(true);
    expect(isOnCanvas(node('uni-note'), mainId!)).toBe(false);
    expect(mergeSeparateBoards(dir).merged).toEqual([]);
  });

  it('a single board is left exactly as it is', () => {
    const before = boardWith('solo');
    write(before);
    readBoardsIndex(dir);
    expect(mergeSeparateBoards(dir).merged).toEqual([]);
    expect(read()).toEqual(before);
  });
});

describe('F10 × study-coach F28 — the coach memory joins the one plan', () => {
  const coachLine = (id: string, at: string) => JSON.stringify({ v: 1, id, at, type: 'coach', on: false });
  const coachLog = (d: string) => join(d, 'coach', 'log.jsonl');
  const ids = (): string[] => readFileSync(coachLog(dir), 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { id: string }).id).sort();

  it('a parked board\'s coach log joins the open one, once, and its archive stays reachable for health forget', async () => {
    separateBoards();
    // Main is open: its coach log beside board.json; Uni's sits in its parked folder.
    mkdirSync(join(dir, 'coach'), { recursive: true });
    writeFileSync(coachLog(dir), coachLine('main-c1', '2026-12-01T08:00:00.000Z') + '\n');
    const uniId = readBoardsIndex(dir).boards.find((b) => b.name === 'Uni')!.id;
    mkdirSync(join(dir, 'boards', uniId, 'coach'), { recursive: true });
    writeFileSync(coachLog(join(dir, 'boards', uniId)), coachLine('uni-c1', '2026-12-02T08:00:00.000Z') + '\n' + coachLine('main-c1', '2026-12-01T08:00:00.000Z') + '\n');

    mergeSeparateBoards(dir);
    expect(ids()).toEqual(['main-c1', 'uni-c1']);
    // A second run adds nothing.
    mergeSeparateBoards(dir);
    expect(ids()).toEqual(['main-c1', 'uni-c1']);

    // The merged folder is set aside, not deleted, and `health forget` still reaches its log.
    const { allCoachStores } = await import('../../../src/main/coach/store');
    const dirs = allCoachStores(boardPath()).map((s) => s.dir.replace(/\\/g, '/'));
    expect(dirs.some((d) => /\/boards\/\.merged-[^/]+\/[^/]+\/coach$/.test(d))).toBe(true);
    expect(readdirSync(join(dir, 'boards')).some((n) => n.startsWith('.merged-'))).toBe(true);
  });
});
