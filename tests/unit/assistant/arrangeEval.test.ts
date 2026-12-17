/** tests/fixtures/arrange: what the assistant should make of a request, and what the canvas must look like then. Runs the engine as soon as it is there. */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { resolve } from 'path';
import { migrateBoard, seedBoard } from '../../../src/shared/boardMigrate';
import type { Box } from '../../../src/shared/spawnPlace';
import { habitAdd } from '../../../src/renderer/components/nodes/HabitNode/commands';
import type { HabitState } from '../../../src/renderer/components/nodes/HabitNode/types';
import { nameOf, outsideRefs, tasksOf, validatePlan, type Plan } from './arrangeContract';
import { ROOT, commandsIn, subsOf } from './docCommands';
import { engineIsThere, loadEngine, loadPlaces, type Engine, type EvalBoard, type EvalNode } from './arrangeEngine';

const { boxOf, drawnMotherBoxes } = await loadPlaces();

type Spot = [number, number];
interface StartTask { text: string; at: Spot; after?: string[]; when?: string; min?: number }
interface Case {
  id: string; says: string; thinking: string; reply: string;
  run: 'plan' | 'tidy' | 'none';
  commands: string[];
  start: {
    frames?: { title: string; at: Spot; size: Spot; tasks: StartTask[] }[];
    tasks?: StartTask[];
    notes?: { text: string; at: Spot }[];
    events?: { name: string; on: string; time: string; min: number }[];
    habits?: string[];
  };
  plan?: Plan;
  tidy?: { frames?: string[]; topics?: boolean };
  expect: {
    frames: string[]; notFrames?: string[]; inFrame?: Record<string, string[]>; loose?: string[]; bars?: string[];
    sameColumn?: string[][]; leftToRight?: [string, string][]; centredOn?: Record<string, string[]>; row?: string[];
    wired?: [string, string][]; notWired?: [string, string][]; underHabits?: string[];
    notes?: Record<string, string>; unmoved?: string[]; newTasks?: number;
  };
}

const DIR = resolve(ROOT, 'tests/fixtures/arrange');
const CASES = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()
  .map((f) => ({ file: f, c: JSON.parse(readFileSync(resolve(DIR, f), 'utf8')) as Case }));

const startTasks = (c: Case): StartTask[] => [...(c.start.frames ?? []).flatMap((f) => f.tasks), ...(c.start.tasks ?? [])];
/** Everything a case may speak of, by name. */
const known = (c: Case): string[] => [
  ...startTasks(c).map((t) => t.text), ...(c.start.notes ?? []).map((n) => n.text), ...(c.start.events ?? []).map((e) => e.name), ...(c.start.habits ?? []),
  ...tasksOf(c.plan ?? {}).flatMap((t) => (t.text ? [t.text] : [])),
];

describe('the cases themselves', () => {
  it('there are at least ten, with a plan, a tidy and one that leaves the canvas alone', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(CASES.map(({ c }) => c.run))).toEqual(new Set(['plan', 'tidy', 'none']));
  });

  it.each(CASES)('$file', ({ file, c }) => {
    expect(`${c.id}.json`).toBe(file);
    for (const t of [c.says, c.thinking, c.reply]) expect(t.trim()).not.toBe('');
    expect(c.run === 'plan').toBe(c.plan !== undefined);
    expect(c.run === 'tidy').toBe(c.tidy !== undefined);
    if (c.run === 'none') expect(c.commands.join(' ')).not.toContain('arrange');
    else expect(c.commands[c.commands.length - 1]).toBe('krnl arrange check');

    const names = known(c);
    expect(new Set(names).size, 'two things with one name').toBe(names.length);
    if (c.plan) {
      expect(validatePlan(c.plan)).toEqual([]);
      const here = new Set(startTasks(c).map((t) => t.text));
      // What the plan points at is on the board.
      for (const r of [...outsideRefs(c.plan), ...tasksOf(c.plan).flatMap((t) => (t.ref ? [t.ref] : []))]) expect(here.has(r), `${r} is not on the board`).toBe(true);
      const dated = new Set([...(c.start.events ?? []).map((e) => e.name), ...startTasks(c).filter((t) => t.when).map((t) => t.text)]);
      for (const r of c.plan.events?.refs ?? []) expect(dated.has(r), `${r} is no event here`).toBe(true);
      for (const h of c.plan.habits ?? []) expect(c.start.habits ?? [], h).toContain(h);
      // Each step stands after what it waits for: the case says so, or is silent, never the opposite.
      for (const t of tasksOf(c.plan)) for (const a of t.after ?? []) {
        expect((c.expect.leftToRight ?? []).some(([x, y]) => x === nameOf(t) && y === a), `${nameOf(t)} before ${a}`).toBe(false);
        expect((c.expect.notWired ?? []).some((p) => p.includes(a) && p.includes(nameOf(t)))).toBe(false);
      }
      expect(c.expect.newTasks).toBe(tasksOf(c.plan).filter((t) => t.text).length);
    }

    const e = c.expect;
    const spoken = [...Object.values(e.inFrame ?? {}).flat(), ...(e.loose ?? []), ...(e.sameColumn ?? []).flat(), ...(e.leftToRight ?? []).flat(),
      ...Object.entries(e.centredOn ?? {}).flatMap(([k, v]) => [k, ...v]), ...(e.row ?? []), ...(e.wired ?? []).flat(), ...(e.notWired ?? []).flat(), ...(e.underHabits ?? []), ...(e.unmoved ?? [])];
    for (const n of spoken) expect(names, `expect names ${n}`).toContain(n);
    for (const f of [...Object.keys(e.inFrame ?? {}), ...(e.bars ?? []), ...Object.keys(e.notes ?? {})]) expect(e.frames, `expect names the frame ${f}`).toContain(f);
    for (const f of e.notFrames ?? []) expect(e.frames).not.toContain(f);

    const groups = commandsIn(file, ['```', ...c.commands, '```'].join('\n'));
    expect(groups).toHaveLength(c.commands.length);
    for (const g of groups) if (g.group !== 'arrange') for (const s of g.subs) expect(subsOf(g.group).has(s), `${g.group} ${s}`).toBe(true);
  });
});

// ── The picture ─────────────────────────────────────────────────────────────

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The board of a case: the app's own new board (real windows), with what the case puts on it. */
function boardOf(c: Case): EvalBoard {
  const b = JSON.parse(JSON.stringify(migrateBoard({ ...seedBoard(), layoutMode: 'canvas' }))) as EvalBoard;
  // Every window is open, so the engine and this test mean the same ones.
  for (const n of b.nodes) if (n.isMother) n.config = { ...n.config, stationHidden: false };
  const canvasId = str(b['activeCanvasId']);
  const windows = drawnMotherBoxes(b.nodes);
  const left = Math.min(...windows.map((w) => w.x));
  const top = Math.max(...windows.map((w) => w.y + w.h)) + 80;
  const at = ([x, y]: Spot): { x: number; y: number } => ({ x: left + x, y: top + y });
  const todo = b.nodes.find((n) => n.isMother && n.kind === 'todo')!;
  const items = (todo.state['items'] as Record<string, unknown>[] | undefined) ?? [];
  const idOf = new Map<string, string>();

  startTasks(c).forEach((t, i) => {
    const id = `task-start${i}-0000-4000-8000-000000000000`;
    const when = t.when ? { scheduledFor: t.when } : {};
    idOf.set(t.text, id);
    items.push({ id: `item-start${i}`, text: t.text, done: false, createdAt: '2026-12-17T08:00:00.000Z', completedAt: null, taskNodeId: id, ...when });
    b.nodes.push({
      id, kind: 'todo.task', isMother: false, position: at(t.at), canvasId, config: { showDuration: true },
      state: {
        text: t.text, done: false, durationMin: t.min ?? 30, plannedMin: t.min ?? 30, eta: '~30 min', sequenceNumber: i + 1, layer: 0, createdAt: '2026-12-17T08:00:00.000Z',
        parentTodoId: todo.id, parentTaskId: null, todoItemId: `item-start${i}`, pomoSessionsCompleted: 0, secondsAccumulated: 0, currentSessionElapsedSec: 0, kind: 'event', ...when,
      },
    });
  });
  todo.state['items'] = items;
  for (const t of startTasks(c)) for (const a of t.after ?? []) {
    b.edges.push({ id: `edge-${b.edges.length}`, from: { nodeId: idOf.get(a)!, event: 'task.next' }, to: { nodeId: idOf.get(t.text)!, command: 'task.activate' }, enabled: true } as EvalBoard['edges'][number]);
  }
  (c.start.frames ?? []).forEach((f, i) => b.nodes.push({
    id: `frame-start${i}`, kind: 'frame', isMother: false, position: at(f.at), canvasId, config: { tint: 'neutral' },
    state: { label: f.title, width: f.size[0], height: f.size[1], childIds: f.tasks.map((t) => idOf.get(t.text)!) },
  }));
  (c.start.notes ?? []).forEach((n, i) => b.nodes.push({ id: `note-start${i}`, kind: 'text', isMother: false, position: at(n.at), canvasId, config: {}, state: { text: n.text, width: 280, height: 140 } }));

  const habits = b.nodes.find((n) => n.isMother && n.kind === 'habit')!;
  let hs = habits.state as unknown as HabitState;
  for (const name of c.start.habits ?? []) hs = habitAdd(hs, { name });
  for (const e of c.start.events ?? []) hs = habitAdd(hs, { name: e.name, kind: 'routine', on: e.on, schedule: { kind: 'weekly', days: [1], timeOfDay: e.time, durationMin: e.min } });
  habits.state = hs as unknown as EvalNode['state'];
  return b;
}

const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Box, f: Box): boolean => a.x >= f.x && a.y >= f.y && a.x + a.w <= f.x + f.w && a.y + a.h <= f.y + f.h;
/** A card and the room around it: what a bar keeps free at its right end. */
const ONE_CARD = 220;

/** Where one window is drawn (drawnMotherBoxes answers in the order of the saved x; here every window is shown). */
function windowOf(b: EvalBoard, kind: string): Box | undefined {
  const row = b.nodes.filter((n) => n.isMother).sort((p, q) => p.position.x - q.position.x);
  return drawnMotherBoxes(b.nodes)[row.findIndex((n) => n.kind === kind)];
}

/** Everything that is wrong with the picture, in words: one run shows all of it. */
function look(c: Case, before: EvalBoard, b: EvalBoard): string[] {
  const bad: string[] = [];
  const say = (ok: boolean, what: string): void => { if (!ok) bad.push(what); };
  const habitState = b.nodes.find((n) => n.isMother && n.kind === 'habit')!.state as unknown as HabitState;
  const nameOfNode = (n: EvalNode): string =>
    n.kind === 'habit.lane' ? (habitState.habits.find((h) => h.id === n.state['habitId'])?.name ?? '?') : n.kind === 'frame' ? str(n.state['label']) : str(n.state['text']);
  const free = b.nodes.filter((n) => !n.isMother);
  const frames = free.filter((n) => n.kind === 'frame');
  const cards = free.filter((n) => n.kind !== 'frame');
  const frame = (t: string): EvalNode | undefined => frames.find((f) => nameOfNode(f) === t);
  const missing = new Set<string>();
  const card = (name: string): Box => {
    const hits = cards.filter((n) => nameOfNode(n) === name);
    if (hits.length !== 1 && !missing.has(name)) { missing.add(name); bad.push(`"${name}" is on the canvas ${hits.length} times`); }
    return hits[0] ? boxOf(hits[0]) : { x: NaN, y: NaN, w: NaN, h: NaN };
  };
  const near = (a: number, z: number, by = 2): boolean => Math.abs(a - z) <= by;
  const e = c.expect;

  // Frames, and what is in them
  say(JSON.stringify(frames.map(nameOfNode).sort()) === JSON.stringify([...e.frames].sort()), `frames: ${frames.map(nameOfNode).join(', ') || 'none'}; wanted ${e.frames.join(', ') || 'none'}`);
  for (const [title, names] of Object.entries(e.inFrame ?? {})) {
    const f = frame(title);
    if (!f) { bad.push(`no frame "${title}"`); continue; }
    const kids = new Set((f.state['childIds'] as string[] | undefined) ?? []);
    const held = cards.filter((n) => kids.has(n.id) && n.kind !== 'text').map(nameOfNode);
    say(JSON.stringify(held.sort()) === JSON.stringify([...names].sort()), `"${title}" holds ${held.join(', ') || 'nothing'}; wanted ${names.join(', ') || 'nothing'}`);
    for (const n of names) say(inside(card(n), boxOf(f)), `"${n}" is not wholly inside "${title}"`);
  }
  for (const n of e.loose ?? []) for (const f of frames) say(!overlap(card(n), boxOf(f)), `"${n}" is in "${nameOfNode(f)}"`);
  const windows = drawnMotherBoxes(b.nodes);
  const bars = (e.bars ?? []).flatMap((t) => { const f = frame(t); return f ? [{ t, f, box: boxOf(f) }] : []; });
  for (const { t, f, box } of bars) {
    say(near(box.x, bars[0]!.box.x) && near(box.w, bars[0]!.box.w), `"${t}" has another left edge or width than "${bars[0]!.t}"`);
    const kids = new Set((f.state['childIds'] as string[] | undefined) ?? []);
    const end = Math.max(box.x, ...cards.filter((n) => kids.has(n.id) && n.kind !== 'text').map((n) => boxOf(n).x + boxOf(n).w));
    say(box.x + box.w - end >= ONE_CARD, `"${t}" has no room at its right end`);
    say(windows.every((w) => box.y >= w.y + w.h || box.x >= w.x + w.w || box.x + box.w <= w.x), `"${t}" is not below the windows it passes under`);
  }

  // Order
  for (const set of e.sameColumn ?? []) {
    const col = set.map(card).sort((p, q) => p.y - q.y);
    say(col.every((p) => near(p.x, col[0]!.x)), `not in one column: ${set.join(', ')}`);
    const gaps = col.slice(1).map((p, i) => p.y - (col[i]!.y + col[i]!.h));
    say(gaps.every((g) => g > 0 && near(g, gaps[0]!)), `uneven gaps (${gaps.join(', ')}): ${set.join(', ')}`);
  }
  for (const [a, z] of e.leftToRight ?? []) say(card(a).x + card(a).w <= card(z).x, `"${z}" is not to the right of "${a}"`);
  for (const [n, on] of Object.entries(e.centredOn ?? {})) {
    const s = on.map(card);
    const mid = (Math.min(...s.map((p) => p.y)) + Math.max(...s.map((p) => p.y + p.h))) / 2;
    say(near(card(n).y + card(n).h / 2, mid, 24), `"${n}" is not centred on what it waits for`);
  }
  const row = (e.row ?? []).map(card);
  row.forEach((p, i) => { if (i > 0) say(near(p.y, row[0]!.y) && row[i - 1]!.x + row[i - 1]!.w <= p.x, `"${e.row![i]}" is out of the row`); });

  // Lines
  const id = (name: string): string | undefined => cards.find((n) => nameOfNode(n) === name)?.id;
  const line = (a: string, z: string): boolean => b.edges.some((x) => x.from.event === 'task.next' && x.from.nodeId === id(a) && x.to.nodeId === id(z));
  for (const [a, z] of e.wired ?? []) say(line(a, z), `no line from "${a}" to "${z}"`);
  for (const [a, z] of e.notWired ?? []) say(!line(a, z) && !line(z, a), `a line between "${a}" and "${z}" nobody asked for`);
  for (const x of b.edges) {
    const [a, z] = [cards.find((n) => n.id === x.from.nodeId), cards.find((n) => n.id === x.to.nodeId)];
    // Bars stand under each other, so a line between two of them may run back.
    const home = (n: EvalNode | undefined): string | undefined => frames.find((f) => ((f.state['childIds'] as string[] | undefined) ?? []).includes(n?.id ?? ''))?.id;
    if (a && z && x.from.event === 'task.next' && home(a) === home(z)) say(boxOf(a).x + boxOf(a).w <= boxOf(z).x, `the line "${nameOfNode(a)}" → "${nameOfNode(z)}" runs backwards`);
  }

  // Habits, notes, what stays
  const under = (e.underHabits ?? []).map(card);
  const habitBox = windowOf(b, 'habit');
  under.forEach((p, i) => {
    say(!!habitBox && p.y >= habitBox.y + habitBox.h && p.x < habitBox.x + habitBox.w && habitBox.x < p.x + p.w, `"${e.underHabits![i]}" is not under the Habits window`);
    if (i > 0) say(near(p.x, under[0]!.x) && p.y >= under[i - 1]!.y + under[i - 1]!.h, `the habit cards are not in one column, in order`);
  });
  for (const [t, words] of Object.entries(e.notes ?? {})) {
    const f = frame(t);
    say(!!f && cards.some((n) => n.kind === 'text' && str(n.state['text']).includes(words) && inside(boxOf(n), boxOf(f))), `the note "${words}" is not in "${t}"`);
  }
  for (const n of e.unmoved ?? []) {
    const was = before.nodes.find((x) => !x.isMother && str(x.state['text']) === n)!;
    const is = b.nodes.find((x) => x.id === was.id);
    say(!!is && near(is.position.x, was.position.x) && near(is.position.y, was.position.y), `"${n}" was moved`);
  }
  const tasks = (x: EvalBoard): number => x.nodes.filter((n) => n.kind === 'todo.task').length;
  if (e.newTasks !== undefined) say(tasks(b) - tasks(before) === e.newTasks, `${tasks(b) - tasks(before)} new tasks; wanted ${e.newTasks}`);

  // Always
  cards.forEach((p, i) => {
    for (const q of cards.slice(i + 1)) say(!overlap(boxOf(p), boxOf(q)), `"${nameOfNode(p)}" lies on "${nameOfNode(q)}"`);
    for (const w of windows) say(!overlap(boxOf(p), w), `"${nameOfNode(p)}" lies on a window`);
    for (const f of frames) say(!overlap(boxOf(p), boxOf(f)) || inside(boxOf(p), boxOf(f)), `"${nameOfNode(p)}" is half out of "${nameOfNode(f)}"`);
  });
  frames.forEach((p, i) => {
    for (const q of frames.slice(i + 1)) say(!overlap(boxOf(p), boxOf(q)), `the frames "${nameOfNode(p)}" and "${nameOfNode(q)}" cross`);
    for (const w of windows) say(!overlap(boxOf(p), w), `the frame "${nameOfNode(p)}" is under a window`);
  });
  return bad;
}

describe('the start boards', () => {
  it.each(CASES)('$c.id can be built', ({ c }) => {
    const b = boardOf(c);
    expect(b.nodes.filter((n) => n.kind === 'todo.task')).toHaveLength(startTasks(c).length);
    expect((b.nodes.find((n) => n.isMother && n.kind === 'habit')!.state as unknown as HabitState).habits).toHaveLength((c.start.habits ?? []).length + (c.start.events ?? []).length);
    expect(windowOf(b, 'habit')).toBeDefined();
  });

  it('the eye works: the messy board of the clean-up case is seen as messy', () => {
    const { c } = CASES.find((x) => x.c.run === 'tidy')!;
    const b = boardOf(c);
    expect(look(c, b, b).length).toBeGreaterThan(4);
  });
});

describe.skipIf(!engineIsThere)('what the engine draws', () => {
  let engine: Engine;
  beforeAll(async () => { engine = await loadEngine(); });

  it.each(CASES.filter(({ c }) => c.run !== 'none'))('$c.id', ({ c }) => {
    const before = boardOf(c);
    const kept = JSON.stringify(before);
    const after = c.plan ? engine.plan(before, c.plan) : engine.tidy(before, c.tidy!);
    expect(JSON.stringify(before), 'the engine changed the board it was given').toBe(kept);
    expect(look(c, before, after)).toEqual([]);
    expect(engine.check(after)).toEqual([]);
  });
});
