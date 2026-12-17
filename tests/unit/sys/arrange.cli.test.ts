/** krnl arrange (docs/06-requirements/canvas-arrange.md F4 to F9), as it is typed: through the facade. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { SysFacade, type SysResult } from '../../../src/sys/SysFacade';
import { boxOf } from '../../../src/shared/spawnPlace';
import { checkBoard, type ABoard, type ANode } from '../../../src/shared/arrange';
import { emptyBoard, event, habit } from '../shared/arrange/boards';

vi.mock('electron', () => ({
  app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), getPath: vi.fn(() => tmpdir()), on: vi.fn() },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

let dir = '';
let path = '';
let saves = 0;
const read = (): ABoard => JSON.parse(readFileSync(path, 'utf8')) as ABoard;
const write = (b: unknown): void => writeFileSync(path, JSON.stringify({ version: 1, schemaVersion: 2, viewport: { x: 0, y: 0, zoom: 1 }, ...(b as object) }));
const krnl = (...argv: string[]): Promise<SysResult> => new SysFacade({ boardPath: path, onBoardChanged: () => { saves++; } }).run(argv);
const text = (n: ANode): string => String((n.state as { text?: string }).text ?? (n.state as { label?: string }).label);
const called = (t: string): ANode => read().nodes.find((n) => !n.isMother && text(n) === t)!;
const kids = (label: string): string[] => (called(label).state as { childIds: string[] }).childIds;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'krnl0-arrange-'));
  path = join(dir, 'board.json');
  write(emptyBoard([habit({ id: 'h1', name: 'Gym' }), habit({ id: 'h2', name: 'Reading' }), event('e1', 'Kickoff', '2099-12-28'), event('e2', 'Deadline', '2099-12-20')]));
  saves = 0;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const PLAN = JSON.stringify({
  topics: [
    { title: 'Math', color: 'cyan', tasks: [{ text: 'Read 1', min: 45, kind: 'Study' }, { text: 'Read 2' }, { text: 'Sum up', after: ['Read 1', 'Read 2'], when: '2099-12-19T14:00' }] },
    { title: 'GenAI', tasks: ['Watch lecture'] },
  ],
  events: { refs: ['Kickoff', 'Deadline'] },
  habits: ['Gym'],
});

describe('arrange plan', () => {
  it('--dry says what it would make and writes nothing', async () => {
    const before = readFileSync(path, 'utf8');
    const r = await krnl('arrange', 'plan', PLAN, '--dry');
    expect(r.ok).toBe(true);
    expect(r.message).toContain('Would make: 3 frames, 4 tasks, 2 wires, 2 event cards and 1 habit card. Nothing has changed yet.');
    expect(r.message).toMatch(/2\. "Sum up", .*\[new\]/);
    expect(readFileSync(path, 'utf8')).toBe(before);
    expect(saves).toBe(0);
  });
  it('makes it in one write, with frames that know their cards', async () => {
    expect((await krnl('arrange', 'plan', PLAN)).ok).toBe(true);
    expect(saves).toBe(1);
    expect(kids('Math')).toHaveLength(3);
    expect(checkBoard(read())).toEqual([]);
    expect((await krnl('arrange', 'check')).ok).toBe(true);
    const again = await krnl('arrange', 'plan', PLAN);
    expect(again.message).toBe('Everything in the plan is there already. Nothing changed.');
    expect(saves).toBe(1);
  });
  it('takes a file, with a byte order mark too', async () => {
    const file = join(dir, 'plan.json');
    writeFileSync(file, `﻿${PLAN}`);
    expect((await krnl('arrange', 'plan', '--file', file, '--dry')).ok).toBe(true);
  });
  it('a plan with mistakes makes nothing and names them', async () => {
    const r = await krnl('arrange', 'plan', '{"topics":[{"title":"A","tasks":[{"text":"x","after":["y"]},{"text":"y","after":["x"]}]}]}');
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/circle: .*"x".*"y"/);
    expect((await krnl('arrange', 'plan', '{oops')).message).toContain('not valid JSON');
    expect(saves).toBe(0);
  });
  it('the time log hears of the tasks a plan makes', async () => {
    await krnl('arrange', 'plan', PLAN);
    const { readdirSync } = await import('fs');
    const logged = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.jsonl')).map((f) => readFileSync(join(dir, f), 'utf8')).join('');
    expect(logged).toContain('task.created');
    expect(logged).toContain('plan.set');
  });
});

describe('arrange show, check, tidy, put', () => {
  it('reads the board in words: frames, steps by column, what waits for what', async () => {
    await krnl('arrange', 'plan', PLAN);
    const m = (await krnl('arrange', 'show')).message!;
    expect(m).toContain('Frames, top to bottom:');
    expect(m).toMatch(/1\. "Read 1", Study {2}\[task-.*\(one of 2 at the same time\)/);
    expect(m).toMatch(/2\. "Sum up", .*Sat 19 Dec 14:00, after "Read 1" and "Read 2"/);
    expect(m).toContain('Habit cards, under the Habits window:');
    const j = JSON.parse((await krnl('arrange', 'show', '--json')).message!) as { frames: Array<{ label: string }>; problems: unknown[] };
    expect(j.frames.map((f) => f.label)).toEqual(['Math', 'GenAI', 'Events']);
    expect(j.problems).toEqual([]);
  });
  it('check names the problem and the command that fixes it, and that command does', async () => {
    await krnl('arrange', 'plan', PLAN);
    await krnl('node', 'set-position', called('Sum up').id, '--x', String(called('Read 1').position.x), '--y', String(called('Read 1').position.y));
    const r = await krnl('arrange', 'check');
    expect(r.ok).toBe(false);
    expect((r.data as { answer: boolean }).answer).toBe(true);
    expect(r.message).toContain('lie on top of each other. Fix: krnl arrange tidy "Math"');
    saves = 0;
    const dry = await krnl('arrange', 'tidy', '--dry', 'Math');
    expect(dry.message).toContain('Nothing has changed yet.');
    expect(saves).toBe(0);
    expect((await krnl('arrange', 'tidy', 'Math')).ok).toBe(true);
    expect((await krnl('arrange', 'check')).ok).toBe(true);
    expect((await krnl('arrange', 'tidy', '--all')).message).toContain('Nothing changed.');
  });
  it('put moves existing cards in, and a frame with no such name is said', async () => {
    await krnl('arrange', 'plan', PLAN);
    await krnl('task', 'add', 'Buy paper');
    expect((await krnl('arrange', 'put', 'Buy paper', '--frame', 'genai')).ok).toBe(true);
    expect(kids('GenAI')).toContain(called('Buy paper').id);
    expect(checkBoard(read())).toEqual([]);
    expect((await krnl('arrange', 'put', 'Buy paper', '--frame', 'Nope')).message).toContain('no frame called "Nope"');
  });
  it('--board arranges a board that is not open', async () => {
    await krnl('board', 'new', 'Second');
    await krnl('board', 'switch', 'Main');
    expect((await krnl('arrange', 'plan', PLAN, '--board', 'Second')).ok).toBe(true);
    const b = read();
    const second = b.canvases!.find((c) => c.name === 'Second')!.id;
    expect(called('Math').canvasId).toBe(second);
    expect(b.activeCanvasId).not.toBe(second);
    expect((await krnl('arrange', 'show')).message).toContain('Frames: none yet');
    expect((await krnl('arrange', 'check', '--board', 'Second')).ok).toBe(true);
  });
  it('has help with a plan to copy', async () => {
    const h = (await krnl('help', 'arrange')).message!;
    expect(h).toContain("krnl arrange plan - <<'END'");
    const example = h.slice(h.indexOf("<<'END'") + 7, h.indexOf('\n      END'));
    expect(Object.keys(JSON.parse(example) as object)).toEqual(['topics', 'events', 'habits']);
    expect((await krnl('help', 'task', 'add')).message).toContain('--frame');
  });
});

describe('privacy (Decision 73)', () => {
  it('an event from Google Calendar never shows, and takes no other card with it', async () => {
    write({ ...emptyBoard([event('e1', 'Doctor appointment', '2099-12-28'), event('e2', 'My own talk', '2099-12-20')]),
      calendarLinks: [{ id: 'L', kind: 'google', role: 'mirror', name: 'KRNL0', on: true, color: 'cyan', events: [], map: [{ key: 'e:e1', id: 'abc@google.com' }] }] });
    for (const argv of [['arrange', 'plan', '{"events":["e1","My own talk"]}', '--dry'], ['arrange', 'plan', '{"events":["e1","My own talk"]}'], ['arrange', 'show'], ['arrange', 'show', '--json'], ['arrange', 'check', '--json']]) {
      const r = await krnl(...argv);
      const all = `${r.message} ${JSON.stringify(r.data)}`;
      // "e1" itself is not longer than three letters: the plan names it by id.
      expect(all).not.toContain('Doctor');
      if (argv[1] === 'show') expect(all).toContain('My own talk');
    }
  });
});

describe('every new card goes where it belongs (F8, F9)', () => {
  it('task add --frame, addNext, subtask, parallel: in the frame, no problems, and the answer says what made room', async () => {
    await krnl('arrange', 'plan', PLAN);
    expect((await krnl('task', 'add', 'Another', '--frame', 'GenAI')).ok).toBe(true);
    await krnl('task', 'addNext', 'Sum up', 'Hand in');
    await krnl('task', 'subtask', 'Watch lecture', 'Take notes');
    const r = await krnl('task', 'parallel', 'Read 2');
    expect(r.message).toMatch(/"Math" grew; "GenAI" and "Events" moved down to make room\./);
    expect(kids('Math')).toHaveLength(5);
    expect(kids('GenAI')).toHaveLength(3);
    const sum = called('Sum up'); const hand = called('Hand in');
    expect(hand.position).toEqual({ x: sum.position.x + 300, y: sum.position.y });
    expect(checkBoard(read())).toEqual([]);
  });
  it('task chain lays loose tasks out as steps', async () => {
    for (const t of ['c', 'a', 'b', 'd', 'e']) await krnl('task', 'add', `Step ${t}`);
    const r = await krnl('task', 'chain', 'Step a', 'Step b', 'Step c', 'Step d', 'Step e');
    expect(r.message).toContain('Laid out as steps');
    const xs = ['a', 'b', 'c', 'd', 'e'].map((t) => called(`Step ${t}`).position.x);
    expect(xs).toEqual([0, 1, 2, 3, 4].map((i) => xs[0]! + i * 300));
    expect(checkBoard(read())).toEqual([]);
  });
  it('todo add with a tag whose frame is there goes into it', async () => {
    await krnl('arrange', 'plan', '{"topics":[{"title":"Study"}]}');
    await krnl('todo', 'add', 'Zzz', '--tag', 'study');
    expect(kids('Study')).toEqual([called('Zzz').id]);
    const f = boxOf(called('Study'));
    expect(boxOf(called('Zzz')).x).toBe(f.x + 24);
  });
});
