// One new card (or a few) on a board that is already in order: the next fitting
// place, around what is there.
//
// Nothing inside a frame changes its place (rule 8: only a tidy does that). A
// frame that has to grow grows, and what stands below it goes down, whole, by
// as much as that takes (room.ts). Only when a window or something beside it is
// in the way does the card stand outside, at the nearest free place; it still
// belongs to the frame, `check` says so, and a tidy of that frame brings it in.

import { BAR_FREE, BAR_MIN_W, CARD_GAP, CARD_H, CARD_W, CLEAR, FAN_MAX, FRAME_HEAD, FRAME_PAD, GROUP_GAP, HABIT_GAP, ROW_GAP, STEP_GAP } from './constants';
import { boundsOf, near, wireEnds, wireHits, type Box } from './geometry';
import { clearBelow, isClear, type Draft } from './draft';
import { groupsOf, isTall, type Group } from './flow';
import { areaFor, cardsIn, inside, placeHabits, setFrame, shareWidth, stackOf } from './bars';
import { grownBy, makeWay } from './room';
import { rolesOf } from './steps';

/** A step down or up in a column. */
const ROW = CARD_H + ROW_GAP;

/**
 * Does a drawn wire go behind `box`? Wires that end at `id` do not count. In a
 * frame only its own wires do: what is below it makes way, wires and all.
 */
function onAWire(d: Draft, id: string, box: Box, frame?: string): boolean {
  return d.wires.some(([a, b]) => {
    if (a === id || b === id || !d.boxes.has(a) || !d.boxes.has(b)) return false;
    if (frame && (d.parent.get(a) !== frame || d.parent.get(b) !== frame)) return false;
    const { p, q } = wireEnds(d.box(a), d.box(b));
    return wireHits(p, q, box, 4);
  });
}

/** How many cards the wires to and from `id` would run behind if it stood at `box`. */
function coveredBy(d: Draft, id: string, box: Box, ignore: ReadonlySet<string>, frame?: string): number {
  let n = 0;
  for (const [a, b] of d.wires) {
    if (a !== id && b !== id) continue;
    const other = a === id ? b : a;
    if (ignore.has(other) || !d.boxes.has(other)) continue;
    const { p, q } = a === id ? wireEnds(box, d.box(other)) : wireEnds(d.box(other), box);
    for (const i of d.items.values()) {
      if (i.kind === 'card' && (!frame || d.parent.get(i.id) === frame) && i.id !== a && i.id !== b && !ignore.has(i.id) && wireHits(p, q, d.box(i.id), 4)) n++;
    }
  }
  return n;
}

const holdsWith = (d: Draft, frame: string, add: Box): Box | null => grownBy(d, frame, add, FRAME_PAD);

/** Takes `ids`, already in their places, into the frame, which grows around them. */
function takeIn(d: Draft, frame: string, ids: readonly string[]): void {
  const stack = stackOf(d);
  const was = d.box(frame);
  const to = holdsWith(d, frame, boundsOf(ids.map((id) => d.box(id)))!);
  for (const id of ids) d.setParent(id, frame);
  if (!to || to === was) return;
  d.size(frame, to.w, to.h);
  d.grew.add(frame);
  makeWay(d, to, was.y + was.h, new Set([frame]));
  if (to.w > was.w && stack?.frames.includes(frame)) shareWidth(d, stack.frames);
}

/**
 * A card in the column at `x`, level with `y` when that is free, else the
 * nearest row under or above, else the next column. In `frame` when given.
 */
function inColumn(d: Draft, id: string, x: number, y: number, frame: string | undefined, ignore: ReadonlySet<string>): void {
  const skip = new Set([...ignore, id]);
  const within = frame ? columnSpot(d, id, x, y, frame, skip) : null;
  const at = within ?? columnSpot(d, id, x, y, undefined, skip)
    ?? { ...d.box(id), x, y: clearBelow({ ...d.box(id), x, y }, d.obstacles(skip)) };
  d.place(id, at.x, at.y);
  if (within) takeIn(d, frame!, [id]);
  else if (frame) d.setParent(id, frame);
}

function columnSpot(d: Draft, id: string, x: number, y: number, frame: string | undefined, skip: ReadonlySet<string>): Box | null {
  const b = d.box(id);
  const others = frame
    ? d.members(frame).filter((m) => !skip.has(m)).map((m) => ({ box: d.box(m), gapX: CLEAR, gapY: 8 }))
    : d.obstacles(skip);
  const top = frame ? d.box(frame).y + FRAME_HEAD : -Infinity;
  for (let col = 0; col < 4; col++) {
    let best: { box: Box; cost: number } | null = null;
    for (let k = 0; k <= 16; k++) {
      for (const dir of k ? [1, -1] : [1]) {
        const box = { ...b, x: x + col * (CARD_W + STEP_GAP), y: y + dir * k * ROW };
        if (box.y < top || !isClear(box, others) || (frame && !holdsWith(d, frame, box))) continue;
        // Down before up at the same distance; off the wires where it can be.
        const cost = k * ROW + (dir < 0 ? 1 : 0) + (onAWire(d, id, box, frame) ? 500 : 0) + 300 * coveredBy(d, id, box, skip, frame);
        if (!best || cost < best.cost) best = { box, cost };
      }
    }
    if (best) return best.box;
  }
  return null;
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

/** A habit's card: next in the column under the Habits window, which grows like a frame does. */
export function placeHabit(d: Draft, id: string, others: readonly string[]): void {
  const win = d.windows.find((w) => w.kind === 'habit')?.box;
  const x = win ? win.x + (win.w - CARD_W) / 2 : 0;
  const column = others.filter((o) => o !== id && win && !d.parent.has(o) && Math.abs(d.box(o).x - x) <= 2 && d.box(o).y >= win.y + win.h).map((o) => d.box(o));
  if (column.length) {
    const bottom = Math.max(...column.map((b) => b.y + b.h));
    const box = { ...d.box(id), x, y: bottom + HABIT_GAP };
    const beside = [...d.items.values()].some((i) => i.id !== id && !d.parent.has(i.id) && d.box(i.id).y < bottom && near(d.box(i.id), box));
    if (!beside && !d.windows.some((w) => near(w.box, box))) {
      d.place(id, box.x, box.y);
      makeWay(d, box, bottom, new Set([id]));
      return;
    }
  }
  if (placeHabits(d, [id], new Set()).length) placeLoose(d, id);
}

/**
 * Cards into a frame: steps that follow something there stand after it, steps
 * that something there waits for stand before it, the rest takes the next free
 * place.
 */
export function putIn(d: Draft, frame: string, ids: readonly string[], corner?: string | null): void {
  const fresh = ids.filter((id) => d.boxes.has(id) && d.parent.get(id) !== frame);
  if (!fresh.length) { d.touch(frame); return; }
  const waiting = new Set(fresh);
  for (const id of fresh) d.setParent(id, null);
  const there = new Set(cardsIn(d, frame));
  // (`corner`: the note a plan has just put in the corner of an empty frame.)
  if (d.members(frame).every((m) => m === corner)) { fill(d, frame, fresh); return; }
  const done = (id: string): void => { waiting.delete(id); there.add(id); };
  for (const g of groupsOf(fresh.map((id) => ({ id, w: d.box(id).w, h: d.box(id).h })), d.wires, d.rank)) {
    const order = [...g.ids].sort((a, b) => g.column.get(a)! - g.column.get(b)! || g.at.get(a)!.y - g.at.get(b)!.y);
    const follows = d.wires.some(([a, b]) => there.has(a) && g.at.has(b));
    const leads = d.wires.some(([a, b]) => g.at.has(a) && there.has(b));
    if (!follows && !leads) { putGroup(d, frame, g, waiting); order.forEach(done); continue; }
    // What only leads to something there is set from that end backwards.
    for (const id of follows ? order : order.reverse()) {
      const after = d.wires.filter(([a, b]) => b === id && there.has(a)).map(([a]) => a);
      if (after.length) placeAfter(d, id, after, waiting);
      else if (!beforeWhatWaits(d, frame, id, there, waiting)) putGroup(d, frame, single(d, id), waiting);
      done(id);
    }
  }
}

const single = (d: Draft, id: string): Group => ({ ids: [id], at: new Map([[id, { x: 0, y: 0 }]]), column: new Map([[id, 0]]), w: d.box(id).w, h: d.box(id).h, wired: d.wires.some((w) => w.includes(id)) });

/** The first cards of an empty frame: laid out at once. */
function fill(d: Draft, frame: string, ids: readonly string[]): void {
  const f = d.box(frame);
  const before = stackOf(d);
  const plan = inside(d, frame, ids, f.w, 0);
  const to = { ...f, w: Math.max(f.w, plan.needW), h: Math.max(f.h, plan.top + plan.cards.h + FRAME_PAD) };
  if (d.parent.has(frame) || holdsWith(d, frame, to)) {
    setFrame(d, frame, ids, to.w, plan);
    const now = d.box(frame);
    if (now.w > f.w || now.h > f.h) d.grew.add(frame);
    if (!d.parent.has(frame)) makeWay(d, now, f.y + f.h, new Set([frame]));
    if (before?.frames.includes(frame)) shareWidth(d, before.frames);
    return;
  }
  standOutside(d, frame, plan.cards, new Set(ids));
}

/** No room in the frame: at the nearest free place, and still this frame's. */
function standOutside(d: Draft, frame: string, block: { at: ReadonlyMap<string, { x: number; y: number }>; w: number; h: number }, ignore: ReadonlySet<string>): void {
  const f = d.box(frame);
  const y = clearBelow({ x: f.x, y: f.y, w: block.w, h: block.h }, d.obstacles(new Set([...ignore, ...block.at.keys()])));
  for (const [id, p] of block.at) { d.place(id, f.x + p.x, y + p.y); d.setParent(id, frame); }
}

/**
 * A new step that something in the frame already waits for: under the other
 * things that step waits for, or left of it. False when there is no room for
 * that in the frame.
 */
function beforeWhatWaits(d: Draft, frame: string, id: string, there: ReadonlySet<string>, waiting: ReadonlySet<string>): boolean {
  const next = d.wires.filter(([a, b]) => a === id && there.has(b)).map(([, b]) => b);
  if (!next.length) return false;
  const b = d.box(id);
  const left = d.box(frame).x + FRAME_PAD;
  if (nextInBlock(d, frame, id, next, there, waiting)) return true;
  const limit = Math.min(...next.map((t) => d.box(t).x)) - STEP_GAP - b.w;
  const beside = d.wires.filter(([a, t]) => next.includes(t) && a !== id && there.has(a)).map(([a]) => d.box(a)).filter((q) => q.x <= limit);
  const skip = new Set([...waiting, id]);
  const others = d.members(frame).filter((m) => !skip.has(m)).map((m) => ({ box: d.box(m), gapX: CLEAR, gapY: 8 }));
  const column = beside.length ? Math.max(...beside.map((q) => q.x)) : limit;
  const level = beside.length ? Math.max(...beside.filter((q) => q.x === column).map((q) => q.y)) + ROW : d.box(next[0]!).y;
  for (let x = column; x >= left; x -= CARD_W + STEP_GAP) {
    for (let k = 0; k <= 16; k++) {
      for (const dir of k ? [1, -1] : [1]) {
        const box = { ...b, x, y: level + dir * k * ROW };
        if (box.y < d.box(frame).y + FRAME_HEAD || !isClear(box, others) || !holdsWith(d, frame, box)) continue;
        if (onAWire(d, id, box, frame) || coveredBy(d, id, box, skip, frame)) continue;
        d.place(id, box.x, box.y);
        takeIn(d, frame, [id]);
        return true;
      }
    }
  }
  return false;
}

/** One more of many steps with the same job, which stand as a block of rows: the next place in reading order. */
function nextInBlock(d: Draft, frame: string, id: string, next: readonly string[], there: ReadonlySet<string>, waiting: ReadonlySet<string>): boolean {
  if (d.wires.some(([, b]) => b === id)) return false;
  const role = rolesOf([...there, id], d.wires.filter(([a, b]) => (there.has(a) || a === id) && (there.has(b) || b === id)));
  const twins = [...there].filter((t) => role.get(t) === role.get(id)).map((t) => d.box(t));
  const xs = [...new Set(twins.map((t) => t.x))].sort((a, b) => a - b);
  if (twins.length < FAN_MAX || xs.length < 2) return false;
  const last = Math.max(...twins.map((t) => t.y));
  const inLast = new Set(twins.filter((t) => t.y === last).map((t) => t.x));
  const gap = xs.find((x) => !inLast.has(x) && x > Math.max(...inLast));
  const box = { ...d.box(id), x: gap ?? xs[0]!, y: gap === undefined ? last + ROW : last };
  const others = d.members(frame).filter((m) => m !== id && !waiting.has(m)).map((m) => ({ box: d.box(m), gapX: CLEAR, gapY: 8 }));
  if (box.x + box.w >= Math.min(...next.map((t) => d.box(t).x)) || !isClear(box, others) || !holdsWith(d, frame, box)) return false;
  d.place(id, box.x, box.y);
  takeIn(d, frame, [id]);
  return true;
}

/**
 * A group nothing in the frame is wired to. In this order: at the end of a row,
 * with the free room at the right kept; in a new row under the others; in the
 * free room; at the right, where the frame grows; outside, when all else is taken.
 */
function putGroup(d: Draft, frame: string, g: Group, waiting: ReadonlySet<string>): void {
  const f = d.box(frame);
  const members = d.members(frame).filter((m) => !waiting.has(m));
  const cards = members.filter((m) => d.items.get(m)!.kind === 'card');
  const left = f.x + FRAME_PAD;
  const top = f.y + FRAME_HEAD;
  const right = f.x + f.w - FRAME_PAD;
  // Steps that stand under each other keep their rows to themselves.
  const tall = groupBoxes(d, cards).filter((b) => isTall(b.h));
  const taken = members.map((m) => ({ box: d.box(m), gap: g.wired || d.wires.some((w) => w.includes(m)) ? GROUP_GAP : CARD_GAP }));
  const free = (x: number, y: number): boolean => !taken.some((t) => near({ x, y, w: g.w, h: g.h }, t.box, t.gap, 8));
  const inRow = (edge: number): { x: number; y: number } | null => {
    const ys = [top, ...cards.map((m) => d.box(m).y), ...taken.map((t) => t.box.y + t.box.h + ROW_GAP)].filter((y) => y >= top && y + g.h <= f.y + f.h - FRAME_PAD + 1);
    for (const y of isTall(g.h) ? [] : [...new Set(ys)].sort((a, b) => a - b)) {
      const row = taken.filter((t) => near({ x: t.box.x, w: t.box.w, y, h: g.h }, t.box, 0, 1));
      if (row.some((t) => tall.some((b) => near(t.box, b)))) continue;
      for (const x of [left, ...row.map((t) => t.box.x + t.box.w + t.gap)].sort((a, b) => a - b)) {
        if (x + g.w <= edge && free(x, y)) return { x, y };
      }
    }
    return null;
  };
  const newRow = { x: left, y: Math.max(top, ...taken.map((t) => t.box.y + t.box.h + ROW_GAP)) };
  const atRight = { x: Math.max(left, ...taken.map((t) => t.box.x + t.box.w + t.gap)), y: top };
  const holdsIt = (p: { x: number; y: number }): boolean => !!holdsWith(d, frame, { ...p, w: g.w, h: g.h });
  const at = inRow(right - (f.w >= BAR_MIN_W ? BAR_FREE : 0)) ?? (holdsIt(newRow) ? newRow : null) ?? inRow(right) ?? (holdsIt(atRight) ? atRight : null);
  if (at) {
    for (const id of g.ids) { const p = g.at.get(id)!; d.place(id, at.x + p.x, at.y + p.y); }
    takeIn(d, frame, g.ids);
    return;
  }
  standOutside(d, frame, g, waiting);
}

/** The boxes around each wired group, as the cards stand now. */
function groupBoxes(d: Draft, cards: readonly string[]): Box[] {
  return groupsOf(cards.map((id) => ({ id, w: d.box(id).w, h: d.box(id).h })), d.wires, d.rank)
    .filter((g) => g.wired).map((g) => boundsOf(g.ids.map((id) => d.box(id)))!);
}

/**
 * Steps a person has just joined (`task chain`). When they do not already read
 * left to right, the group they are in is laid out as steps: where its first
 * one stands when there is room, else in the next free place. Nothing outside
 * the group moves; in a frame that holds other cards too, or has no room, the
 * steps stay as they are and `check` says what to do.
 */
export function layChain(d: Draft, ids: readonly string[]): void {
  const named = new Set(ids);
  const reads = d.wires.every(([a, b]) => !named.has(a) || !named.has(b)
    || (d.box(b).x >= d.box(a).x + d.box(a).w + STEP_GAP / 2 && coveredBy(d, a, d.box(a), new Set()) === 0));
  if (reads) return;
  const frames = new Set(ids.map((id) => d.parent.get(id)));
  if (frames.size !== 1) return;
  const frame = [...frames][0];
  const cards = frame ? cardsIn(d, frame) : d.loose('card').filter((id) => d.isTask(id));
  const groups = groupsOf(cards.map((id) => ({ id, w: d.box(id).w, h: d.box(id).h })), d.wires, d.rank).filter((g) => g.ids.some((id) => named.has(id)));
  if (frame) {
    if (groups.length !== 1 || groups[0]!.ids.length !== cards.length) return;
    const g = groups[0]!;
    const f = d.box(frame);
    const to = { x: f.x + FRAME_PAD, y: f.y + FRAME_HEAD, w: g.w, h: g.h };
    const things = d.members(frame).filter((m) => !g.at.has(m)).map((m) => ({ box: d.box(m), gapX: CLEAR, gapY: 8 }));
    if (!isClear(to, things) || !holdsWith(d, frame, to)) return;
    for (const [id, p] of g.at) d.place(id, to.x + p.x, to.y + p.y);
    takeIn(d, frame, g.ids);
    return;
  }
  for (const g of groups) {
    const first = d.box(ids.find((id) => g.at.has(id))!);
    const at = g.at.get(ids.find((id) => g.at.has(id))!)!;
    const want = { x: first.x - at.x, y: first.y - at.y, w: g.w, h: g.h };
    const obstacles = d.obstacles(new Set(g.ids));
    let to: { x: number; y: number } = want;
    if (!isClear(want, obstacles)) {
      const stack = stackOf(d);
      to = stack ? { x: stack.x, y: clearBelow({ ...want, x: stack.x, y: d.box(stack.frames[0]!).y }, obstacles) }
        : areaFor(d, Math.max(BAR_MIN_W, g.w), g.h, obstacles);
    }
    for (const [id, p] of g.at) d.place(id, to.x + p.x, to.y + p.y);
  }
}
