// The arrange engine (docs/06-requirements/canvas-arrange.md, Decision 86).
//
// Who uses it says what belongs together and what comes after what; the engine
// alone says where things go. Pure: no React, no store, no file access, and the
// same board always gives the same result. The app and `krnl` both call it.

import { activeCanvasOf, normalizeCanvases } from '../canvas';
import { BUILTIN_TAGS } from '../tags/taxonomy';
import { BAR_MIN_W, BAR_ROW_H, FAR } from './constants';
import { boardFlagOf, problemsOf, windowName, type Problem } from './check';
import { Draft, labelOfFrame, type ABoard, type ANode, type SceneOpts } from './draft';
import { Facts } from './facts';
import { groupsOf } from './flow';
import { layChain, placeAfter, placeBeside, placeHabit, placeLoose, putIn } from './place';
import { readDraft, type BoardRead } from './read';
import { pictureOf, type BoardPicture } from './picture';
import { NO_ROOM, roomOf, type Room } from './roomWords';
import type { Box } from './geometry';
import { tidyAll, tidyFrames, type TidyWords } from './tidy';

export { applyPlan, type PlanOpts, type PlanReport, type PlanResult } from './apply';
export { frameRef, type Problem, type ProblemKind } from './check';
export { labelOfFrame, type ABoard, type ANode, type AEdge, type AStroke, type SceneOpts } from './draft';
export type { BoardPicture } from './picture';
export { parsePlan, type Plan, type PlanTask, type PlanTopic } from './planFormat';
export { boardWords, frameLines, problemLines, whenWords, type BoardRead, type ReadCard, type ReadFrame } from './read';
export { roomWords, type Room } from './roomWords';
export { layoutSteps } from './steps';
export * from './constants';

export interface ArrangeOpts extends SceneOpts { now?: () => Date; uuid?: () => string }

const wordsOf = (d: Draft, facts: Facts): TidyWords => ({ dateOf: facts.dateOf, habits: facts.habitCards([...d.items.keys()]) });
const boardName = (b: ABoard, id: string): string => b.canvases?.find((c) => c.id === id)?.name ?? 'Main';

function open(board: ABoard, opts: ArrangeOpts): { d: Draft; facts: Facts; board: ABoard } {
  const b = normalizeCanvases(board as never) as ABoard;
  return { d: new Draft(b, opts), facts: new Facts(b, opts.now?.()), board: b };
}

/** What is wrong with the layout (F7). */
export function checkBoard(board: ABoard, opts: ArrangeOpts = {}): Problem[] {
  const { d, facts, board: b } = open(board, opts);
  return problemsOf(d, facts, boardFlagOf(b, d.canvasId));
}

/** The board as an assistant can understand it (F4); `boardWords` says it in words. */
export function readBoard(board: ABoard, opts: ArrangeOpts = {}): BoardRead {
  const { d, facts, board: b } = open(board, opts);
  return readDraft(d, facts, boardName(b, d.canvasId), boardFlagOf(b, d.canvasId));
}

/** Where everything is, in board px (y grows downwards): windows by name, the rest by id. */
export function boxesOf(board: ABoard, opts: ArrangeOpts = {}): { windows: Array<{ name: string } & Box>; items: Array<{ id: string; name: string; what: string } & Box> } {
  const { d, facts } = open(board, opts);
  const round = (b: Box): Box => ({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) });
  return {
    windows: d.windows.map((w) => ({ name: windowName(w.kind), ...round(w.box) })),
    items: [...d.items.values()].filter((i) => i.kind !== 'stroke')
      .map((i) => ({ id: i.id, name: facts.nameOf(i.id), what: i.kind === 'frame' ? 'frame' : i.kind === 'card' ? 'card' : 'note', ...round(d.box(i.id)) }))
      .sort((a, b) => a.y - b.y || a.x - b.x),
  };
}

/** The board, or one frame of it, as a drawing to look at (F11). */
export function drawBoard(board: ABoard, opts: ArrangeOpts = {}, frame?: string): BoardPicture {
  const { d, facts } = open(board, opts);
  return pictureOf(d, facts, frame);
}

export interface TidyOpts extends ArrangeOpts {
  /** Frame ids: only these. Left out: the whole board. */
  frames?: readonly string[];
  /** Also a frame for each kind of task that has two or more loose ones. */
  topics?: boolean;
}

/** Lays out again what is there (F6). `moved`: ids whose place or size changed. */
export function tidyBoard(board: ABoard, opts: TidyOpts = {}): { board: ABoard; moved: string[]; made: string[] } {
  let b = normalizeCanvases(board as never) as ABoard;
  const made: string[] = [];
  let d = new Draft(b, opts);
  let facts = new Facts(b, opts.now?.());
  if (opts.topics && !opts.frames) {
    const { board: next, into } = withTopics(b, d, facts, opts);
    if (into.size) {
      for (const n of next.nodes) if (!b.nodes.some((x) => x.id === n.id)) made.push(n.id);
      b = next;
      d = new Draft(b, opts);
      facts = new Facts(b, opts.now?.());
      for (const [frame, ids] of into) for (const id of ids) d.setParent(id, frame);
    }
  }
  const words = wordsOf(d, facts);
  const once = (): void => {
    if (opts.frames) tidyFrames(d, opts.frames.filter((f) => d.node(f)?.kind === 'frame'), words);
    else tidyAll(d, words);
  };
  once();
  // A note in a frame can become its heading only once the cards are set, and
  // then they start under it; a frame in a frame can end up wider. Look again
  // until nothing changes, so that a second tidy finds nothing to do.
  if ([...d.parent.keys()].some((id) => d.items.get(id)!.kind !== 'card')) {
    for (let i = 0; i < 4; i++) {
      const before = JSON.stringify([...d.boxes]);
      once();
      if (JSON.stringify([...d.boxes]) === before) break;
    }
  }
  const out = d.commit();
  const moved = d.moved().filter((id) => !made.includes(id));
  // Nothing to do: the very board that came in, so nobody writes or undoes nothing.
  return { board: out === b && !made.length ? board : out, moved, made };
}

/** Frames for the kinds that have two or more loose cards, and one for loose events. */
function withTopics(b: ABoard, d: Draft, facts: Facts, opts: TidyOpts): { board: ABoard; into: Map<string, string[]> } {
  const uuid = opts.uuid ?? ((): string => globalThis.crypto.randomUUID());
  const loose = d.loose('card');
  const byKind = new Map<string, { label: string; tint: string | null; ids: string[] }>();
  for (const g of groupsOf(loose.filter((id) => d.isTask(id)).map((id) => ({ id, w: 1, h: 1 })), d.wires, d.rank)) {
    // Steps that belong together stay together: the kind most of them have.
    const count = new Map<string, number>();
    for (const id of g.ids) { const k = facts.kindOf(id); if (k) count.set(k.id, (count.get(k.id) ?? 0) + 1); }
    const top = [...count].sort((x, y) => y[1] - x[1])[0]?.[0];
    const kind = top ? facts.kindOf(g.ids.find((id) => facts.kindOf(id)?.id === top)!) : null;
    if (!kind) continue;
    const e = byKind.get(kind.id) ?? { label: kind.label, tint: kind.tint, ids: [] };
    e.ids.push(...g.ids);
    byKind.set(kind.id, e);
  }
  const events = loose.filter((id) => facts.isEvent(id));
  if (events.length) byKind.set(' events', { label: 'Events', tint: null, ids: events });
  const into = new Map<string, string[]>();
  const nodes = [...b.nodes];
  for (const k of byKind.values()) {
    const there = d.frames().find((f) => d.label(f).toLowerCase() === k.label.toLowerCase());
    if (there) { into.set(there, k.ids); continue; }
    if (k.ids.length < 2) continue;
    const id = `frame-${uuid()}`;
    nodes.push({
      id, kind: 'frame', isMother: false, canvasId: d.canvasId, position: { x: FAR, y: FAR + nodes.length * 1000 },
      state: { label: k.label, width: BAR_MIN_W, height: BAR_ROW_H, childIds: [] }, config: { tint: k.tint ?? 'neutral' },
    });
    into.set(id, k.ids);
  }
  return { board: { ...b, nodes }, into };
}

/** Cards that are on the board, into a frame (F8). */
export function putInFrame(board: ABoard, frame: string, ids: readonly string[], opts: ArrangeOpts = {}): { board: ABoard; moved: string[]; room: Room } {
  const { d, facts, board: b } = open(board, opts);
  putIn(d, frame, ids);
  const out = d.commit();
  return { board: out === b ? board : out, moved: d.moved(), room: roomOf(d, facts, ids) };
}

/** Cards out of the frame they are in, to the next free place of loose cards. Their wires stay. */
export function takeOut(board: ABoard, ids: readonly string[], opts: ArrangeOpts = {}): { board: ABoard; moved: string[] } {
  const { d, board: b } = open(board, opts);
  const own = ids.filter((id) => d.parent.has(id));
  for (const id of own) d.setParent(id, null);
  own.forEach((id, i) => placeLoose(d, id, new Set(own.slice(i + 1))));
  const out = d.commit();
  return { board: out === b ? board : out, moved: d.moved() };
}

/** Steps that have just been wired together (`task chain`). */
export function arrangeChain(board: ABoard, ids: readonly string[], opts: ArrangeOpts = {}): { board: ABoard; moved: string[] } {
  const { d, board: b } = open(board, opts);
  layChain(d, ids.filter((id) => d.boxes.has(id)));
  const out = d.commit();
  return { board: out === b ? board : out, moved: d.moved() };
}

/** Why a new card is there, which says where it goes. */
export type Place =
  /** It comes after these. */
  | { after: readonly string[] }
  /** At the same time as this one. */
  | { beside: string }
  /** Into this frame. */
  | { frame: string }
  /** A habit's card. */
  | { habit: true }
  /** Nothing is known but its kind. */
  | { loose: true };

/**
 * The board with one new card on it, in its place (F9). The card may carry any
 * position; wires to it may be there already or come after.
 */
export function placeNew(board: ABoard, node: ANode, place: Place, opts: ArrangeOpts = {}): { board: ABoard; room: Room } {
  const at = { ...node, position: { x: FAR, y: FAR } };
  const b = normalizeCanvases({ ...board, nodes: [...board.nodes, at] } as never) as ABoard;
  const canvasId = opts.canvasId ?? activeCanvasOf(b);
  const here = canvasId === activeCanvasOf(b) ? b : { ...b, nodes: b.nodes.map((n) => (n.id === node.id ? { ...n, canvasId } : n)) };
  const d = new Draft(here, { ...opts, canvasId });
  if (!d.boxes.has(node.id)) return { board: { ...board, nodes: [...board.nodes, node] }, room: NO_ROOM };
  const facts = new Facts(here, opts.now?.());
  if ('after' in place) {
    for (const a of place.after) if (!d.wires.some(([x, y]) => x === a && y === node.id)) d.wires.push([a, node.id]);
    placeAfter(d, node.id, place.after);
  } else if ('beside' in place) placeBeside(d, node.id, place.beside);
  else if ('frame' in place) putIn(d, place.frame, [node.id]);
  else {
    const frame = frameFor(d, facts, node.id);
    if (frame) putIn(d, frame, [node.id]);
    else if ('habit' in place && !facts.isEvent(node.id)) placeHabit(d, node.id, facts.habitCards([...d.items.keys()]));
    else placeLoose(d, node.id);
  }
  return { board: d.commit(), room: roomOf(d, facts, [node.id]) };
}

/**
 * The one frame that is clearly the place of a new card, if there is one: a
 * frame called like its kind, or the frame where all the other tasks of that
 * kind already are (two or more), when that kind is one of the user's own (a
 * module, a client). A kind everybody has ("Admin") says nothing about a topic:
 * a mail to the professor once landed in the tax return that way. An event goes to the frame that holds
 * nothing but events. When in doubt, none.
 */
function frameFor(d: Draft, facts: Facts, id: string): string | null {
  const frames = d.frames();
  if (facts.isEvent(id)) {
    const own = frames.filter((f) => {
      const cards = d.members(f).filter((m) => d.items.get(m)!.kind === 'card');
      return cards.length > 0 ? cards.every((c) => !d.isTask(c) && facts.isEvent(c)) : d.label(f).toLowerCase() === 'events';
    });
    return own.length === 1 ? own[0]! : null;
  }
  const kind = d.isTask(id) ? facts.kindOf(id) : null;
  if (!kind) return null;
  const called = frames.filter((f) => [kind.id, kind.label.toLowerCase()].includes(d.label(f).toLowerCase()));
  if (called.length === 1) return called[0]!;
  if (called.length || BUILTIN_TAGS.some((t) => t.id === kind.id)) return null;
  const alike = [...d.items.keys()].filter((t) => t !== id && d.isTask(t) && facts.kindOf(t)?.id === kind.id);
  const homes = new Set(alike.map((t) => d.parent.get(t)));
  const home = [...homes][0];
  return alike.length >= 2 && homes.size === 1 && home ? home : null;
}

/** Resolves how a person names a frame: its id, the start of its id, or its whole label. */
export function findFrame(board: ABoard, ref: string, canvasId: string = activeCanvasOf(board)): { id: string } | { error: string } {
  const frames = board.nodes.filter((n) => n.kind === 'frame' && (n.canvasId ?? canvasId) === canvasId);
  const pick = (hits: readonly ANode[]): { id: string } | { error: string } | null => (hits.length === 1 ? { id: hits[0]!.id }
    : hits.length ? { error: `"${ref}" matches ${hits.length} frames: ${hits.slice(0, 5).map((n) => n.id).join(', ')}` } : null);
  const r = ref.trim().toLowerCase();
  return pick(frames.filter((n) => n.id === ref))
    ?? pick(frames.filter((n) => labelOfFrame(n).toLowerCase() === r))
    ?? (r.length >= 4 ? pick(frames.filter((n) => n.id.startsWith(ref))) : null)
    ?? { error: `no frame called "${ref}" on this board (krnl arrange show lists them)` };
}
