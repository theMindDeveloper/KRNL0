// A plan made real: the tasks, wires, frames and cards it names, each once,
// and all of them in their places. Works on a copy of the board; when anything
// in the plan cannot be done, nothing is.

import { taskSetDuration, taskSetSchedule } from '../../renderer/components/nodes/TaskNode/commands';
import type { TaskState } from '../../renderer/components/nodes/TaskNode/types';
import { todoSetItemSchedule, todoSetItemTag } from '../../renderer/components/nodes/TodoNode/commands';
import type { TodoState } from '../../renderer/components/nodes/TodoNode/types';
import { isRoutine, type Habit } from '../../renderer/components/nodes/HabitNode/types';
import { isOnCanvas, normalizeCanvases, showCardOn } from '../canvas';
import { resolveHabitRef, resolveNodeRef } from '../dispatch/resolveRef';
import { createTodoTaskPair } from '../dispatch/todo';
import type { BoardShape } from '../dispatch/types';
import { droppedTaskIds } from '../droppedPlans';
import { areaFor, byDate, placeBars, shareWidth, stackOf } from './bars';
import { BAR_GAP, BAR_MIN_W, BAR_ROW_H, CLEAR, FAR, FRAME_HEAD, FRAME_PAD, NOTE_W } from './constants';
import { Draft, labelOfFrame, type ABoard, type AEdge, type ANode, type SceneOpts } from './draft';
import { Facts } from './facts';
import { near } from './geometry';
import { placeHabit, putIn } from './place';
import type { Plan, PlanTask } from './planFormat';
import { roomOf, type Room } from './roomWords';
import type { Wire } from './steps';

export interface PlanOpts extends SceneOpts { uuid?: () => string; now?: () => Date }

export interface PlanReport {
  frames: Array<{ id: string; title: string; made: boolean; color: string | null }>;
  /** Tasks made, and the ones that were there already. */
  tasks: Array<{ id: string; text: string; made: boolean; topic: string }>;
  wires: number;
  events: Array<{ id: string; name: string; made: boolean }>;
  habits: Array<{ id: string; name: string; made: boolean }>;
  notes: number;
  /** What grew and what went down for it. */
  room: Room;
  /** Did the board change at all? */
  changed: boolean;
}

export type PlanResult = { ok: true; board: ABoard; report: PlanReport } | { ok: false; errors: string[] };

const textOf = (n: ANode | undefined): string => String((n?.state as { text?: unknown } | null | undefined)?.text ?? '').trim();
const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** `eventId`: the step is an event that exists, not a task. */
interface Step { task: PlanTask; topic: number; id: string | null; name: string; eventId?: string }

export function applyPlan(input: ABoard, plan: Plan, opts: PlanOpts = {}): PlanResult {
  const uuid = opts.uuid ?? ((): string => globalThis.crypto.randomUUID());
  const now = opts.now?.() ?? new Date();
  const env = { uuid, now: (): string => now.toISOString() };
  const errors: string[] = [];
  let board: ABoard = normalizeCanvases(input as never) as ABoard;
  board = { ...board, nodes: [...board.nodes], edges: [...board.edges] };
  const canvasId = opts.canvasId ?? board.activeCanvasId!;
  const loose = (): BoardShape => board as unknown as BoardShape;
  const nodeOf = (id: string): ANode | undefined => board.nodes.find((n) => n.id === id);

  if (plan.topics.some((t) => t.tasks.some((x) => x.text)) && !board.nodes.some((n) => n.kind === 'todo' && n.isMother)) {
    return { ok: false, errors: ['No todo mother node found in board.'] };
  }

  // ── Frames that are there ────────────────────────────────────────────────
  const first = new Draft(board, { ...opts, canvasId });
  const frameCalled = (title: string): ANode | undefined => {
    const hits = first.frames().map((f) => first.node(f)!).filter((n) => same(labelOfFrame(n), title));
    if (hits.length > 1) errors.push(`${hits.length} frames are called "${title}": rename one first (krnl frame label <id> "<text>")`);
    return hits[0];
  };
  const topicFrames = plan.topics.map((t) => frameCalled(t.title));
  const eventFrame = plan.events ? frameCalled(plan.events.title) : undefined;

  // ── Tasks: which are there already ───────────────────────────────────────
  const steps: Step[] = plan.topics.flatMap((t, i) => t.tasks.map((task) => ({ task, topic: i, id: null, name: task.text ?? task.ref! })));
  const dropped = droppedTaskIds(board.nodes);
  const isDone = (n: ANode): boolean => (n.state as { done?: unknown } | null)?.done === true;
  const frameOf = (id: string): string | undefined => first.parent.get(id)
    ?? board.nodes.find((f) => f.kind === 'frame' && ((f.state as { childIds?: string[] }).childIds ?? []).includes(id))?.id;
  const taken = new Map<string, Step>();
  const claim = (s: Step, id: string): void => {
    const other = taken.get(id);
    if (other) { errors.push(`"${textOf(nodeOf(id))}" is in the plan twice (in "${plan.topics[other.topic]!.title}" and "${plan.topics[s.topic]!.title}")`); return; }
    s.id = id;
    taken.set(id, s);
  };
  // An event can be a step of a topic too (the exam after its registration).
  const habits = new Facts(board, now).habits;
  const cardOfHabit = (habitId: string): ANode | undefined => board.nodes.find((n) => n.kind === 'habit.lane' && (n.state as { habitId?: unknown } | null)?.habitId === habitId);
  const eventCalled = (ref: string): Habit | undefined => {
    const h = resolveHabitRef(loose(), ref);
    const habit = h.ok ? habits.find((x) => x.id === h.id.habitId) : undefined;
    return habit && isRoutine(habit) && !habit.archived ? habit : undefined;
  };
  const asEvent = (s: Step, h: Habit): void => {
    if (steps.some((o) => o !== s && o.eventId === h.id)) { errors.push(`the event "${h.name}" is in the plan twice`); return; }
    s.eventId = h.id;
    s.name = h.name;
    const card = cardOfHabit(h.id);
    if (card) claim(s, card.id);
  };
  for (const s of steps) {
    // The name of an event is that event, not a new task called the same.
    const named = s.task.text ? habits.find((h) => isRoutine(h) && !h.archived && same(h.name, s.task.text!)) : undefined;
    if (named) { asEvent(s, named); continue; }
    if (!s.task.ref) continue;
    const r = resolveNodeRef(loose(), s.task.ref, 'todo.task');
    const ev = r.ok ? undefined : eventCalled(s.task.ref);
    if (ev) { asEvent(s, ev); continue; }
    if (r.ok) { claim(s, r.id); s.name = textOf(nodeOf(r.id)) || s.name; }
    else errors.push(r.reason === 'ambiguous' ? `ref "${s.task.ref}" matches several tasks: ${(r.matches ?? []).slice(0, 5).join(', ')}` : `no task matches the ref "${s.task.ref}"`);
  }
  plan.topics.forEach((t, i) => {
    const seen = new Set<string>();
    for (const s of steps) {
      if (s.topic !== i || !s.task.text) continue;
      const key = s.task.text.toLowerCase();
      if (seen.has(key)) errors.push(`"${t.title}" has two tasks called "${s.task.text}": give each its own name`);
      seen.add(key);
    }
  });
  // A name used again means the same task: first one in the topic's own frame,
  // then one in no frame, then one that stands elsewhere.
  const named = board.nodes.filter((n) => n.kind === 'todo.task' && !dropped.has(n.id));
  const passes: Array<(n: ANode, s: Step) => boolean> = [
    (n, s) => !!topicFrames[s.topic] && frameOf(n.id) === topicFrames[s.topic]!.id,
    (n) => !isDone(n) && frameOf(n.id) === undefined && isOnCanvas(n, canvasId),
    (n) => !isDone(n),
  ];
  for (const [pass, fits] of passes.entries()) {
    for (const s of steps) {
      if (s.id || s.eventId || !s.task.text) continue;
      const hits = named.filter((n) => !taken.has(n.id) && same(textOf(n), s.task.text!) && fits(n, s));
      // In another topic's frame: only when that topic is not in this plan, or
      // "Read chapter 1" of one module would be taken for that of the next.
      const free = pass < 2 ? hits : hits.filter((n) => !topicFrames.some((f) => f && f.id === frameOf(n.id)));
      if (free[0]) claim(s, free[0].id);
    }
  }

  // ── What comes after what ────────────────────────────────────────────────
  const links: Array<{ from: Step | string; to: Step }> = [];
  for (const s of steps) {
    for (const ref of s.task.after) {
      const is = (o: Step): boolean => same(o.name, ref) || (!!o.task.ref && same(o.task.ref, ref)) || (!!o.id && ref.length >= 4 && o.id.startsWith(ref));
      const own = steps.filter((o) => o.topic === s.topic && is(o));
      const all = own.length ? own : steps.filter(is);
      if (all.length > 1) { errors.push(`"${s.name}" comes after "${ref}", and ${all.length} tasks in the plan have that name: give each its own name`); continue; }
      if (all[0]) { links.push({ from: all[0], to: s }); continue; }
      const r = resolveNodeRef(loose(), ref, 'todo.task');
      const ev = r.ok ? undefined : eventCalled(ref);
      const evCard = ev ? cardOfHabit(ev.id) : undefined;
      if (r.ok) links.push({ from: r.id, to: s });
      else if (evCard) links.push({ from: evCard.id, to: s });
      else errors.push(r.reason === 'ambiguous' ? `"${s.name}" comes after "${ref}", which matches several tasks: ${(r.matches ?? []).slice(0, 5).join(', ')}` : `"${s.name}" comes after "${ref}", but no task has that name`);
    }
  }
  const keyOf = (x: Step | string): string => (typeof x === 'string' ? x : x.id ?? `new:${steps.indexOf(x)}`);
  const nameOf = new Map<string, string>(steps.map((s) => [keyOf(s), s.name]));
  const isEventCard = (id: string): boolean => nodeOf(id)?.kind === 'habit.lane';
  const isWire = (e: AEdge): boolean => (e.from.event === 'task.next' && e.to.command === 'task.activate') || isEventCard(e.from.nodeId) || isEventCard(e.to.nodeId);
  const there: Wire[] = board.edges.filter(isWire).map((e) => [e.from.nodeId, e.to.nodeId]);
  const wanted: Wire[] = links.map((l) => [keyOf(l.from), keyOf(l.to)]);
  const circle = circleIn(wanted, there);
  if (circle) errors.push(`these wait for each other in a circle: ${circle.map((k) => `"${nameOf.get(k) ?? textOf(nodeOf(k))}"`).join(' → ')}`);

  // ── Events and habits ────────────────────────────────────────────────────
  interface Card { name: string; nodeId: string | null; habitId: string | null }
  const eventCards: Card[] = [];
  for (const ref of plan.events?.refs ?? []) {
    const h = resolveHabitRef(loose(), ref);
    const habit = h.ok ? habits.find((x) => x.id === h.id.habitId) : undefined;
    if (habit && isRoutine(habit)) {
      if (habit.archived) { errors.push(`the event "${habit.name}" is archived`); continue; }
      if (steps.some((s) => s.eventId === habit.id)) { errors.push(`the event "${habit.name}" is in a topic and in the events: keep one`); continue; }
      eventCards.push({ name: habit.name, nodeId: cardOfHabit(habit.id)?.id ?? null, habitId: habit.id });
      continue;
    }
    const t = resolveNodeRef(loose(), ref, 'todo.task');
    if (t.ok) {
      const at = (nodeOf(t.id)!.state as { scheduledFor?: unknown }).scheduledFor;
      if (typeof at !== 'string' || !at) errors.push(`"${textOf(nodeOf(t.id))}" has no day and time, so it is not an event (krnl task schedule <ref> --at <YYYY-MM-DDTHH:MM>)`);
      else if (taken.has(t.id)) errors.push(`"${textOf(nodeOf(t.id))}" is in a topic and in the events: keep one`);
      else eventCards.push({ name: textOf(nodeOf(t.id)), nodeId: t.id, habitId: null });
      continue;
    }
    if (habit) errors.push(`"${habit.name}" is a habit: name it under "habits"`);
    else errors.push(!h.ok && h.reason === 'ambiguous' ? `several events match "${ref}"` : `no event or planned task is called "${ref}"`);
  }
  const habitCards: Card[] = [];
  for (const ref of plan.habits) {
    const h = resolveHabitRef(loose(), ref);
    const habit = h.ok ? habits.find((x) => x.id === h.id.habitId) : undefined;
    if (!habit) errors.push(!h.ok && h.reason === 'ambiguous' ? `several habits match "${ref}"` : `no habit is called "${ref}" (krnl habit add "<name>")`);
    else if (habit.archived) errors.push(`the habit "${habit.name}" is archived`);
    else if (isRoutine(habit)) errors.push(`"${habit.name}" is an event: name it under "events"`);
    else habitCards.push({ name: habit.name, nodeId: cardOfHabit(habit.id)?.id ?? null, habitId: habit.id });
  }
  if (errors.length) return { ok: false, errors: [...new Set(errors)] };

  // ── Make what is missing ─────────────────────────────────────────────────
  let changed = false;
  const setNode = (id: string, next: ANode): void => { board.nodes = board.nodes.map((n) => (n.id === id ? next : n)); changed = true; };
  const here = (id: string): void => {
    // A card of another board: shown on this one too (the plan is one, Decision 80).
    const n = nodeOf(id)!;
    // A finished one that has left is drawn nowhere, so it gets no place either.
    if (isOnCanvas(n, canvasId) || opts.hidden?.has(id)) return;
    board = showCardOn(board as never, id, canvasId, { x: FAR, y: FAR }) as ABoard;
    changed = true;
  };
  const made = new Set<string>();
  const makeNode = (n: Omit<ANode, 'isMother' | 'canvasId'>): string => {
    board.nodes = [...board.nodes, { ...n, isMother: false, canvasId } as ANode];
    made.add(n.id);
    changed = true;
    return n.id;
  };
  const laneFor = (c: Card): string => {
    if (c.nodeId) { here(c.nodeId); return c.nodeId; }
    return makeNode({ id: `habit-lane-${uuid()}`, kind: 'habit.lane', position: { x: FAR, y: FAR }, state: { habitId: c.habitId }, config: { days: 28 } });
  };
  for (const s of steps) {
    if (s.eventId) { s.id = laneFor({ name: s.name, nodeId: s.id, habitId: s.eventId }); continue; }
    if (!s.id) {
      const pair = createTodoTaskPair(board as unknown as BoardShape, { text: s.task.text!, ...(s.task.min ? { plannedMin: s.task.min } : {}) }, env)!;
      s.id = pair.taskNodeId;
      made.add(s.id);
      const n = nodeOf(s.id)!;
      setNode(s.id, { ...n, canvasId, position: { x: FAR, y: FAR }, state: { ...(n.state as TaskState), ...(s.task.min ? {} : { timeOpen: true }) } });
    } else here(s.id);
    const n = nodeOf(s.id)!;
    let st = n.state as TaskState;
    if (s.task.min && !made.has(s.id) && (st.plannedMin !== s.task.min || st.timeOpen)) st = taskSetDuration(st, { durationMin: s.task.min });
    if (s.task.when && st.scheduledFor !== s.task.when) st = taskSetSchedule(st, { scheduledFor: s.task.when });
    if (st !== n.state) setNode(s.id, { ...n, state: st });
    const todo = board.nodes.find((x) => x.id === st.parentTodoId && x.kind === 'todo');
    if (todo && st.todoItemId) {
      let ts = todo.state as TodoState;
      if (s.task.kind) ts = withKind(ts, st.todoItemId, s.task.kind);
      const item = ts.items.find((i) => i.id === st.todoItemId);
      if (item && st.scheduledFor && item.scheduledFor !== st.scheduledFor) ts = todoSetItemSchedule(ts, { itemId: item.id, scheduledFor: st.scheduledFor });
      if (ts !== todo.state) setNode(todo.id, { ...todo, state: ts });
    }
  }
  const tasks = steps.map((s) => ({ id: s.id!, text: textOf(nodeOf(s.id!)) || s.name, made: made.has(s.id!), topic: plan.topics[s.topic]!.title }));

  let wires = 0;
  for (const l of links) {
    const from = typeof l.from === 'string' ? l.from : l.from.id!;
    const to = l.to.id!;
    if (board.edges.some((e) => isWire(e) && e.from.nodeId === from && e.to.nodeId === to && (e.canvasId === undefined || e.canvasId === canvasId))) continue;
    board.edges = [...board.edges, isEventCard(from) || isEventCard(to)
      // To an event a line is only drawn: it starts nothing.
      ? { id: `edge-${uuid()}`, from: { nodeId: from, event: 'link' }, to: { nodeId: to, command: 'link' }, enabled: true, canvasId }
      : { id: `edge-${uuid()}`, from: { nodeId: from, event: 'task.next' }, to: { nodeId: to, command: 'task.activate' }, enabled: true, canvasId }];
    wires++;
    changed = true;
  }

  const eventIds = eventCards.map(laneFor);
  const habitIds = habitCards.map(laneFor);

  const makeFrame = (title: string, color: string | undefined): string => makeNode({
    id: `frame-${uuid()}`, kind: 'frame', position: { x: FAR, y: 2 * FAR },
    state: { label: title, width: BAR_MIN_W, height: BAR_ROW_H, childIds: [] }, config: { tint: color ?? 'neutral' },
  });
  let notes = 0;
  const frames: PlanReport['frames'] = [];
  const jobs: Array<{ frame: string; isNew: boolean; events: boolean; ids: string[]; note: string | null }> = [];
  const job = (title: string, existing: ANode | undefined, color: string | undefined, ids: string[], note: string | undefined, events = false): void => {
    const frame = existing?.id ?? makeFrame(title, color);
    if (existing && color && (existing.config as { tint?: unknown } | null)?.tint !== color) setNode(frame, { ...existing, config: { ...(existing.config as object), tint: color } });
    let noteId: string | null = null;
    const has = note && existing && first.members(frame).some((m) => first.node(m)?.kind === 'text' && same(textOf(first.node(m)), note));
    if (note && !has) {
      const h = Math.max(60, 25 * note.split('\n').reduce((s, l) => s + Math.max(1, Math.ceil((l.length * 9.5) / NOTE_W)), 0) + 12);
      noteId = makeNode({ id: `node-${uuid()}`, kind: 'text', position: { x: FAR, y: FAR }, state: { text: note, width: NOTE_W, height: h }, config: {} });
      notes++;
    }
    frames.push({ id: frame, title, made: !existing, color: color ?? null });
    jobs.push({ frame, isNew: !existing, events, ids, note: noteId });
  };
  plan.topics.forEach((t, i) => job(t.title, topicFrames[i], t.color, steps.filter((s) => s.topic === i).map((s) => s.id!), t.note));
  if (plan.events) job(plan.events.title, eventFrame, undefined, eventIds, undefined, true);

  // ── Places ───────────────────────────────────────────────────────────────
  const d = new Draft(board, { ...opts, canvasId });
  const facts = new Facts(board, now);
  // Finished cards that have left are not drawn, so there is nothing to place.
  for (const j of jobs) j.ids = j.ids.filter((id) => d.boxes.has(id));
  const pending = new Set<string>([...made].filter((id) => d.boxes.has(id)));
  for (const id of d.items.keys()) if (d.box(id).x >= FAR) pending.add(id);
  for (const id of pending) d.setParent(id, null);

  for (const id of habitIds) {
    if (!pending.delete(id)) continue;
    placeHabit(d, id, facts.habitCards([...d.items.keys()].filter((x) => !pending.has(x))));
  }
  const noteAt = (j: { frame: string; note: string | null }): void => {
    if (!j.note) return;
    const f = d.box(j.frame);
    d.place(j.note, f.x + f.w - FRAME_PAD - NOTE_W, f.y + FRAME_HEAD);
    d.setParent(j.note, j.frame);
  };
  // Frames that are there already take their new cards first: a bar that grows
  // moves the end of the list the new ones are put under.
  for (const j of jobs) {
    if (j.isNew) continue;
    // Its note in the corner, as in a new frame, where nothing is there yet; else the next free place.
    if (j.note) {
      const f = d.box(j.frame);
      const spot = { ...d.box(j.note), x: f.x + f.w - FRAME_PAD - NOTE_W, y: f.y + FRAME_HEAD };
      if (spot.y + spot.h <= f.y + f.h && d.members(j.frame).every((m) => !near(d.box(m), spot, CLEAR))) noteAt(j); else putIn(d, j.frame, [j.note]);
    }
    putIn(d, j.frame, j.events ? byDate(j.ids, facts.dateOf) : j.ids, j.note);
  }
  const fresh = jobs.filter((j) => j.isNew);
  if (fresh.length) {
    const ids = new Map(fresh.map((j) => [j.frame, j.events ? byDate(j.ids, facts.dateOf) : j.ids]));
    const moving = new Set([...pending, ...fresh.flatMap((j) => j.ids)]);
    for (const j of fresh) for (const id of j.ids) d.setParent(id, null);
    const stack = stackOf(d);
    const end = stack ? Math.max(...stack.frames.map((f) => d.box(f).y + d.box(f).h)) + BAR_GAP : 0;
    const where = stack ? { x: stack.x, y: end, w: Math.max(BAR_MIN_W, stack.w) } : { ...areaFor(d, BAR_MIN_W, BAR_ROW_H, d.obstacles(moving)), w: BAR_MIN_W };
    for (const j of fresh) {
      for (const id of j.ids) d.setParent(id, j.frame);
      noteAt(j);
    }
    placeBars(d, fresh.map((j) => j.frame), where, (f) => ids.get(f)!);
    if (stack) shareWidth(d, [...stack.frames, ...fresh.map((j) => j.frame)]);
  }
  const room = roomOf(d, facts, [...steps.map((s) => s.id!), ...eventIds]);
  const before = board;
  board = d.commit();
  if (board !== before) changed = true;

  return {
    ok: true,
    board: changed ? board : input,
    report: {
      frames, tasks, wires, notes, changed, room,
      events: eventCards.map((c, i) => ({ id: eventIds[i]!, name: c.name, made: !c.nodeId })),
      habits: habitCards.map((c, i) => ({ id: habitIds[i]!, name: c.name, made: !c.nodeId })),
    },
  };
}

/** `kind` on a Todo row, as `krnl todo tag` does it; the same state when it has it already. */
function withKind(state: TodoState, itemId: string, kind: string): TodoState {
  const next = todoSetItemTag(state, { id: itemId, tag: kind });
  const was = state.items.find((i) => i.id === itemId);
  const now = next.items.find((i) => i.id === itemId);
  return was?.tag === now?.tag && was?.tagSource === now?.tagSource && next.tagLibrary === state.tagLibrary ? state : next;
}

/** The names in a circle the wanted wires would close (with the ones already drawn), or null. */
function circleIn(wanted: readonly Wire[], there: readonly Wire[]): string[] | null {
  const next = new Map<string, string[]>();
  for (const [a, b] of [...wanted, ...there]) next.set(a, [...(next.get(a) ?? []), b]);
  for (const [a, b] of wanted) {
    // Is there a way from the second back to the first?
    const from = new Map<string, string>();
    const queue = [b];
    const seen = new Set([b]);
    while (queue.length) {
      const v = queue.shift()!;
      if (v === a) {
        const path = [a];
        for (let x = a; x !== b;) { x = from.get(x)!; path.unshift(x); }
        return [a, ...path];
      }
      for (const t of next.get(v) ?? []) if (!seen.has(t)) { seen.add(t); from.set(t, v); queue.push(t); }
    }
  }
  return null;
}
