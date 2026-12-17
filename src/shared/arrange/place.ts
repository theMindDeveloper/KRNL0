// One new card (or a few) on a board that is already in order: the next fitting
// place, around what is there. Nothing that is there moves, except that a frame
// may grow (bars.ts settleFrame).

import { BAR_MIN_W, CARD_GAP, CARD_H, CARD_W, CLEAR, FRAME_HEAD, FRAME_PAD, GROUP_GAP, ROW_GAP, STEP_GAP } from './constants';
import { boundsOf, near, wireEnds, wireHits, type Box } from './geometry';
import { clearBelow, isClear, type Draft } from './draft';
import { groupsOf, isTall, type Group } from './flow';
import { areaFor, cardsIn, inside, placeHabits, setFrame, settleFrame, shareWidth, stackOf } from './bars';

/** A step down or up in a column. */
const ROW = CARD_H + ROW_GAP;

/** Does a drawn wire go behind `box`? Wires that end at `id` do not count. */
function onAWire(d: Draft, id: string, box: Box): boolean {
  return d.wires.some(([a, b]) => {
    if (a === id || b === id || !d.boxes.has(a) || !d.boxes.has(b)) return false;
    const { p, q } = wireEnds(d.box(a), d.box(b));
    return wireHits(p, q, box, 4);
  });
}

/** How many cards the wires to and from `id` would run behind if it stood at `box`. */
function coveredBy(d: Draft, id: string, box: Box, ignore: ReadonlySet<string>): number {
  let n = 0;
  for (const [a, b] of d.wires) {
    if (a !== id && b !== id) continue;
    const other = a === id ? b : a;
    if (ignore.has(other) || !d.boxes.has(other)) continue;
    const { p, q } = a === id ? wireEnds(box, d.box(other)) : wireEnds(d.box(other), box);
    for (const i of d.items.values()) {
      if (i.kind === 'card' && i.id !== a && i.id !== b && !ignore.has(i.id) && wireHits(p, q, d.box(i.id), 4)) n++;
    }
  }
  return n;
}

/**
 * A card in the column at `x`, level with `y` when that is free, else the
 * nearest row under or above. It joins `frame` when given, which grows if it has to.
 */
function inColumn(d: Draft, id: string, x: number, y: number, frame: string | undefined, ignore: ReadonlySet<string>): void {
  const b = d.box(id);
  const skip = new Set([...ignore, id]);
  const f = frame ? d.box(frame) : null;
  const others = f
    ? d.members(frame!).filter((m) => !skip.has(m)).map((m) => ({ box: d.box(m), gapX: CLEAR, gapY: 8 }))
    : d.obstacles(skip);
  let best: { box: Box; cost: number } | null = null;
  for (let col = 0; col < 4 && !best; col++) {
    for (let k = 0; k <= 16; k++) {
      for (const dir of k ? [1, -1] : [1]) {
        const box = { ...b, x: x + col * (CARD_W + STEP_GAP), y: y + dir * k * ROW };
        if (f && box.y < f.y + FRAME_HEAD) continue;
        if (!isClear(box, others)) continue;
        // Down before up at the same distance; off the wires where it can be.
        const cost = k * ROW + (dir < 0 ? 1 : 0) + (onAWire(d, id, box) ? 500 : 0) + 300 * coveredBy(d, id, box, skip);
        if (!best || cost < best.cost) best = { box, cost };
      }
    }
  }
  const at = best?.box ?? { ...b, x, y: clearBelow({ ...b, x, y }, others) };
  d.place(id, at.x, at.y);
  if (frame) fit(d, frame, id);
}

/** Takes `id` into the frame and lets the frame grow around it. */
function fit(d: Draft, frame: string, id: string): void {
  const before = stackOf(d);
  d.setParent(id, frame);
  grow(d, frame, before);
}

function grow(d: Draft, frame: string, before: ReturnType<typeof stackOf>): void {
  const f = d.box(frame);
  const all = boundsOf(d.members(frame).map((m) => d.box(m)))!;
  const w = Math.max(f.w, all.x + all.w + FRAME_PAD - f.x);
  const h = Math.max(f.h, all.y + all.h + FRAME_PAD - f.y);
  if (w === f.w && h === f.h) return;
  d.size(frame, w, h);
  settleFrame(d, frame, before);
  if (w > f.w && before?.frames.includes(frame)) shareWidth(d, before.frames);
}

/** After the steps it waits for: the next column, centred on them. */
export function placeAfter(d: Draft, id: string, after: readonly string[], ignore: ReadonlySet<string> = new Set()): void {
  const from = after.filter((a) => d.boxes.has(a));
  if (!from.length) { placeLoose(d, id, ignore); return; }
  const frames = new Set(from.map((a) => d.parent.get(a)));
  const frame = frames.size === 1 ? [...frames][0] : undefined;
  const boxes = from.map((a) => d.box(a));
  const x = Math.max(...boxes.map((b) => b.x + b.w)) + STEP_GAP;
  const mid = boxes.reduce((s, b) => s + b.y + b.h / 2, 0) / boxes.length;
  inColumn(d, id, x, Math.round(mid - d.box(id).h / 2), frame, ignore);
}

/** At the same time as `beside`: under it, in its column. */
export function placeBeside(d: Draft, id: string, beside: string): void {
  if (!d.boxes.has(beside)) { placeLoose(d, id); return; }
  const b = d.box(beside);
  // Its own place is taken by `beside`, so the search starts one row down.
  inColumn(d, id, b.x, b.y, d.parent.get(beside), new Set());
}

/**
 * A card that belongs to nothing yet: the first free place in the rows under
 * the windows and under the bars, four to a row.
 */
export function placeLoose(d: Draft, id: string, ignore: ReadonlySet<string> = new Set()): void {
  const b = d.box(id);
  const skip = new Set([...ignore, id]);
  const obstacles = d.obstacles(skip);
  const stack = stackOf(d);
  const start = stack
    ? { x: stack.x, y: d.box(stack.frames[0]!).y }
    : areaFor(d, BAR_MIN_W, b.h, d.obstacles(skip, new Set(['frame'])));
  const ys = [start.y, ...obstacles.filter((o) => near({ x: start.x, y: o.box.y, w: BAR_MIN_W, h: o.box.h }, o.box)).map((o) => o.box.y + o.box.h + (o.gapY > ROW_GAP ? o.gapY : ROW_GAP))]
    .filter((y) => y >= start.y).sort((p, q) => p - q);
  const step = CARD_W + CARD_GAP;
  const cols = Math.max(1, Math.floor((BAR_MIN_W + CARD_GAP) / step));
  for (const y of new Set(ys)) {
    for (let c = 0; c < cols; c++) {
      const box = { ...b, x: start.x + c * step, y };
      if (isClear(box, obstacles) && !onAWire(d, id, box)) { d.place(id, box.x, box.y); return; }
    }
  }
  d.place(id, start.x, clearBelow({ ...b, x: start.x, y: start.y }, obstacles));
}

/** A habit's card: next in the column under the Habits window. */
export function placeHabit(d: Draft, id: string): void {
  if (placeHabits(d, [id], new Set()).length) placeLoose(d, id);
}

/**
 * Cards into a frame: steps that follow something there stand after it, the
 * rest takes the next free place. The frame grows when it must. `named`: steps
 * already there that the same request speaks of; only these may move, to stay
 * centred on what they now wait for.
 */
export function putIn(d: Draft, frame: string, ids: readonly string[], named: ReadonlySet<string> = new Set()): void {
  const fresh = ids.filter((id) => d.boxes.has(id) && d.parent.get(id) !== frame);
  if (!fresh.length) { d.touch(frame); return; }
  const waiting = new Set(fresh);
  for (const id of fresh) d.setParent(id, null);
  const there = new Set(cardsIn(d, frame));
  if (!there.size) {
    // Empty: the whole thing is laid out at once.
    for (const id of fresh) d.setParent(id, frame);
    const before = stackOf(d);
    const plan = inside(d, frame, fresh, d.box(frame).w, 0);
    setFrame(d, frame, fresh, Math.max(d.box(frame).w, plan.needW), plan);
    settleFrame(d, frame, before);
    if (before?.frames.includes(frame)) shareWidth(d, before.frames);
    return;
  }
  const groups = groupsOf(fresh.map((id) => ({ id, w: d.box(id).w, h: d.box(id).h })), d.wires, d.rank);
  for (const g of groups) {
    const order = [...g.ids].sort((a, b) => g.column.get(a)! - g.column.get(b)! || g.at.get(a)!.y - g.at.get(b)!.y);
    const touches = d.wires.some(([a, b]) => (g.at.has(a) && there.has(b)) || (g.at.has(b) && there.has(a)));
    if (!touches) { putGroup(d, frame, g, waiting); for (const id of order) { waiting.delete(id); there.add(id); } continue; }
    if (d.wires.some(([a, b]) => g.at.has(a) && there.has(b))) {
      if (beforeWhatWaits(d, frame, g, there, waiting, named)) { for (const id of order) { waiting.delete(id); there.add(id); } continue; }
      // No room on the left of the step that waits for them: the frame's steps
      // are laid out again.
      for (const id of g.ids) { d.setParent(id, frame); waiting.delete(id); there.add(id); }
      relay(d, frame, [...cardsIn(d, frame).filter((id) => !g.at.has(id)), ...order]);
      continue;
    }
    for (const id of order) {
      const after = d.wires.filter(([, b]) => b === id).map(([a]) => a).filter((a) => there.has(a));
      if (after.length) placeAfter(d, id, after, waiting);
      else putGroup(d, frame, { ids: [id], at: new Map([[id, { x: 0, y: 0 }]]), column: new Map([[id, 0]]), w: d.box(id).w, h: d.box(id).h, wired: false }, waiting);
      if (d.parent.get(id) !== frame) fit(d, frame, id);
      waiting.delete(id);
      there.add(id);
    }
  }
}

/**
 * One new step that something in the frame already waits for: it joins the
 * column of the other things that step waits for, or stands left of it.
 * False when there is no room for that (or it is more than one step).
 */
function beforeWhatWaits(d: Draft, frame: string, g: Group, there: ReadonlySet<string>, waiting: ReadonlySet<string>, named: ReadonlySet<string>): boolean {
  if (g.ids.length !== 1) return false;
  const id = g.ids[0]!;
  const next = d.wires.filter(([a, b]) => a === id && there.has(b)).map(([, b]) => b);
  const mine = d.wires.filter(([a, b]) => b === id && there.has(a)).map(([a]) => d.box(a));
  const beside = d.wires.filter(([a, b]) => next.includes(b) && a !== id && there.has(a)).map(([a]) => d.box(a));
  const limit = Math.min(...next.map((t) => d.box(t).x)) - STEP_GAP - d.box(id).w;
  const column = beside.filter((b) => b.x <= limit);
  const x = column.length ? Math.max(...column.map((b) => b.x)) : limit;
  if (x < d.box(frame).x + FRAME_PAD || mine.some((b) => b.x + b.w + STEP_GAP > x)) return false;
  const level = column.length ? Math.max(...column.filter((b) => b.x === x).map((b) => b.y)) + ROW : d.box(next[0]!).y;
  inColumn(d, id, x, level, frame, waiting);
  if (d.box(id).x !== x) return false;
  for (const t of next) {
    if (!named.has(t)) continue;
    const from = d.wires.filter(([, b]) => b === t).map(([a]) => a).filter((a) => d.parent.get(a) === frame).map((a) => d.box(a));
    const b = d.box(t);
    const to = { ...b, y: Math.round(from.reduce((s, f) => s + f.y + f.h / 2, 0) / from.length - b.h / 2) };
    const others = d.members(frame).filter((m) => m !== t && !waiting.has(m)).map((m) => ({ box: d.box(m), gapX: CLEAR, gapY: CLEAR }));
    if (isClear(to, others) && !onAWire(d, t, to)) d.place(t, to.x, to.y);
  }
  return true;
}

/** A frame's cards set again in the given order; its width only grows. */
export function relay(d: Draft, frame: string, order: readonly string[], width = d.box(frame).w, free = 0): void {
  const before = stackOf(d);
  const plan = inside(d, frame, order, width, free);
  setFrame(d, frame, order, Math.max(width, plan.needW), plan);
  settleFrame(d, frame, before);
  if (before?.frames.includes(frame)) shareWidth(d, before.frames);
}

/** A group nothing in the frame is wired to: at the end of a row that has room, else in a row of its own. */
function putGroup(d: Draft, frame: string, g: Group, waiting: ReadonlySet<string>): void {
  const f = d.box(frame);
  const members = d.members(frame).filter((m) => !waiting.has(m));
  const cards = members.filter((m) => d.items.get(m)!.kind === 'card');
  const left = f.x + FRAME_PAD;
  const right = f.x + f.w - FRAME_PAD;
  // Steps that stand under each other keep their rows to themselves.
  const tall = groupsIn(d, cards).filter((b) => isTall(b.h));
  const taken = members.map((m) => ({ box: d.box(m), wired: d.wires.some(([a, b]) => a === m || b === m) }));
  const ys = [f.y + FRAME_HEAD, ...cards.map((m) => d.box(m).y), ...taken.map((t) => t.box.y + t.box.h + ROW_GAP)]
    .filter((y) => y >= f.y + FRAME_HEAD).sort((a, b) => a - b);
  let at: { x: number; y: number } | null = null;
  for (const y of isTall(g.h) ? [] : new Set(ys)) {
    const row = taken.filter((t) => near({ x: t.box.x, w: t.box.w, y, h: g.h }, t.box, 0, 1));
    if (row.some((t) => tall.some((b) => near(t.box, b)))) continue;
    const xs = [left, ...row.map((t) => t.box.x + t.box.w + (t.wired || g.wired ? GROUP_GAP : CARD_GAP))].sort((a, b) => a - b);
    for (const x of xs) {
      if (x + g.w > right) continue;
      if (taken.some((t) => near({ x, y, w: g.w, h: g.h }, t.box, t.wired || g.wired ? GROUP_GAP : CARD_GAP, 8))) continue;
      at = { x, y };
      break;
    }
    if (at) break;
  }
  at ??= { x: left, y: Math.max(f.y + FRAME_HEAD, ...taken.map((t) => t.box.y + t.box.h + ROW_GAP)) };
  const before = stackOf(d);
  for (const id of g.ids) {
    const p = g.at.get(id)!;
    d.place(id, at.x + p.x, at.y + p.y);
    d.setParent(id, frame);
  }
  grow(d, frame, before);
}

/** The boxes around each wired group, as the cards stand now. */
function groupsIn(d: Draft, cards: readonly string[]): Box[] {
  return groupsOf(cards.map((id) => ({ id, w: d.box(id).w, h: d.box(id).h })), d.wires, d.rank)
    .filter((g) => g.wired).map((g) => boundsOf(g.ids.map((id) => d.box(id)))!);
}

/**
 * Steps a person has just joined (`task chain`). When they do not already read
 * left to right they are laid out as steps: where the first one stands when
 * there is room, else in the next free place. In a frame, the frame's cards
 * are set again.
 */
export function layChain(d: Draft, ids: readonly string[]): void {
  const named = new Set(ids);
  const reads = d.wires.every(([a, b]) => !named.has(a) || !named.has(b)
    || (d.box(b).x >= d.box(a).x + d.box(a).w + STEP_GAP / 2 && coveredBy(d, a, d.box(a), new Set()) === 0));
  if (reads) return;
  const frames = new Set(ids.map((id) => d.parent.get(id)));
  const frame = [...frames][0];
  if (frames.size === 1 && frame) { relay(d, frame, inOrder(cardsIn(d, frame), ids)); return; }
  const free = ids.filter((id) => !d.parent.has(id));
  if (free.length < 2) return;
  const g = groupsOf(free.map((id) => ({ id, w: d.box(id).w, h: d.box(id).h })), d.wires, d.rank);
  for (const one of g) {
    if (!one.wired) continue;
    const ignore = new Set(one.ids);
    const first = d.box(one.ids[0]!);
    const at = one.at.get(one.ids[0]!)!;
    const want = { x: first.x - at.x, y: first.y - at.y, w: one.w, h: one.h };
    const obstacles = d.obstacles(ignore);
    let to: { x: number; y: number } = want;
    if (!isClear(want, obstacles)) {
      const stack = stackOf(d);
      const area = areaFor(d, Math.max(BAR_MIN_W, one.w), one.h, obstacles);
      to = stack ? { x: stack.x, y: clearBelow({ ...want, x: stack.x, y: d.box(stack.frames[0]!).y }, obstacles) } : area;
    }
    for (const id of one.ids) { const p = one.at.get(id)!; d.place(id, to.x + p.x, to.y + p.y); }
  }
}

/** The cards as they are read, with the named ones in the order they were named. */
function inOrder(read: readonly string[], named: readonly string[]): string[] {
  const set = new Set(named);
  const queue = named.filter((id) => read.includes(id));
  return read.map((id) => (set.has(id) ? queue.shift()! : id));
}
