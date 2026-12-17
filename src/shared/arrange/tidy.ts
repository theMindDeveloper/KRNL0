// Tidy: lay out again what is there. The only thing that moves cards a person
// placed, and only what it was asked for.

import { BAR_FREE, BAR_MIN_W, ROW_GAP, WINDOW_GAP } from './constants';
import { near, readingOrder } from './geometry';
import { clearBelow, type Draft } from './draft';
import { groupsOf, shelvesOf } from './flow';
import { areaFor, besides, byDate, cardsIn, inside, placeBars, placeHabits, setFrame, settleFrame, shareWidth, stackOf } from './bars';

export interface TidyWords {
  /** The next date of an event's card; null for anything else. */
  dateOf: (id: string) => string | null;
  /** Habits in the window's order (card ids). */
  habits: readonly string[];
}

/** The named frames only. Each stays where it is, unless it no longer fits there. */
export function tidyFrames(d: Draft, frames: readonly string[], words: TidyWords): void {
  for (const f of readingOrder(frames, (id) => d.box(id))) {
    const stack = stackOf(d);
    const inStack = stack?.frames.includes(f) ? stack : null;
    const order = cardsIn(d, f, words.dateOf);
    const width = inStack ? inStack.w : BAR_MIN_W;
    const plan = inside(d, f, order, width, BAR_FREE);
    const least = Math.max(width, plan.needW);
    const roomy = Math.max(width, plan.needW + BAR_FREE);
    const was = d.box(f);
    const obstacles = besides(d, f, was);
    const h = plan.top + plan.cards.h;
    const w = clearBelow({ ...was, w: roomy, h }, obstacles) <= clearBelow({ ...was, w: least, h }, obstacles) ? roomy : least;
    setFrame(d, f, order, w, plan);
    settleFrame(d, f, was);
    if (inStack) shareWidth(d, inStack.frames);
  }
}

/** The whole board: the bars under the windows, habits under theirs, what is loose under the bars. */
export function tidyAll(d: Draft, words: TidyWords): void {
  const frames = readingOrder(d.topFrames(), (id) => d.box(id));
  const cards = readingOrder(d.loose('card'), (id) => d.box(id));
  const moving = new Set<string>([...frames, ...cards]);

  // Notes and pictures keep their place, unless a window covers it.
  for (const id of d.loose()) {
    if (moving.has(id)) continue;
    const b = d.box(id);
    if (!d.windows.some((w) => near(b, w.box))) continue;
    d.shift(id, 0, clearBelow(b, d.obstacles(new Set([...moving, id]))) - b.y);
  }

  // Frames inside a frame: their own cards first, then they move as one piece.
  const inner = d.frames().filter((f) => d.parent.has(f));
  for (const f of inner.sort((a, b) => d.box(a).w * d.box(a).h - d.box(b).w * d.box(b).h)) {
    const order = cardsIn(d, f, words.dateOf);
    if (!order.length) continue;
    const plan = inside(d, f, order, d.box(f).w, 0);
    setFrame(d, f, order, Math.max(d.box(f).w, plan.needW), plan);
  }

  // Habits under their window, in its order.
  const isHabit = new Set(words.habits);
  const habits = words.habits.filter((id) => cards.includes(id));
  const noWindow = new Set(placeHabits(d, habits, moving));
  for (const id of habits) if (!noWindow.has(id)) moving.delete(id);

  const was = stackOf(d);
  const obstacles = d.obstacles(moving);
  const orders = new Map(frames.map((f) => [f, cardsIn(d, f, words.dateOf)]));
  const first = frames[0] ? inside(d, frames[0], orders.get(frames[0])!, BAR_MIN_W, BAR_FREE) : null;
  const h = first ? first.top + first.cards.h : 0;
  // Bars that already stand under each other keep their left edge, and come up
  // to the windows when nothing is in between any more.
  const under = was ? d.windows.map((w) => w.box).filter((b) => near({ x: was.x, y: b.y, w: BAR_MIN_W, h: 1 }, b)) : [];
  const area = was && was.frames.length > 1
    ? { x: was.x, y: under.length ? Math.max(...under.map((b) => b.y + b.h)) + WINDOW_GAP : d.box(was.frames[0]!).y }
    : areaFor(d, BAR_MIN_W, h, obstacles);
  placeBars(d, frames, { ...area, w: BAR_MIN_W }, (f) => orders.get(f)!, moving);
  for (const f of frames) moving.delete(f);

  // What is in no frame: in rows under the bars, events last and by date.
  const rest = cards.filter((id) => moving.has(id) && (!isHabit.has(id) || noWindow.has(id)));
  const events = rest.filter((id) => words.dateOf(id) !== null && !d.isTask(id));
  const isEvent = new Set(events);
  const last = frames[frames.length - 1];
  let y = last ? Math.max(...frames.map((f) => d.box(f).y + d.box(f).h)) + ROW_GAP : area.y;
  const size = (id: string): { id: string; w: number; h: number } => ({ id, w: d.box(id).w, h: d.box(id).h });
  for (const part of [rest.filter((id) => !isEvent.has(id)), byDate(events, words.dateOf)]) {
    for (const s of shelvesOf(groupsOf(part.map(size), d.wires, d.rank), BAR_MIN_W)) {
      y = clearBelow({ x: area.x, y, w: s.w, h: s.h }, d.obstacles(moving));
      for (const p of s.groups) for (const [id, q] of p.group.at) { d.place(id, area.x + p.x + q.x, y + p.y + q.y); moving.delete(id); }
      y += s.h + ROW_GAP;
    }
  }
}
