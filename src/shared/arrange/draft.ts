// One board's things as boxes that can be moved, and the way back to nodes.
//
// The engine works on this and never on nodes: every place is the place on the
// one board being arranged (a card shown on several boards has a spot on each,
// Decision 80), windows stand where the canvas draws them, and a frame knows
// what is in it.

import {
  activeCanvasOf, edgesOnCanvas, isEverywhere, isStrokeOnCanvas, nodesOn, withPositionOn, type CanvasMeta, type Spot,
} from '../canvas';
import { boxOf, drawnMothers, type PlaceNode } from '../spawnPlace';
import { CLEAR, WINDOW_GAP } from './constants';
import { boundsOf, centreIn, holds, near, type Box } from './geometry';
import { withoutCircles, type Wire } from './steps';

export interface ANode extends PlaceNode {
  position: Spot;
  state: unknown;
  config: unknown;
  isMother: boolean;
  canvasId?: string;
  shownOn?: Record<string, Spot>;
}
export interface AEdge {
  id: string;
  from: { nodeId: string; event: string };
  to: { nodeId: string; command: string };
  enabled: boolean;
  canvasId?: string;
}
export interface AStroke { id: string; points: ReadonlyArray<readonly number[]>; canvasId?: string }
export interface ABoard {
  nodes: ANode[];
  edges: AEdge[];
  drawings?: AStroke[];
  canvases?: CanvasMeta[];
  activeCanvasId?: string;
}

export interface SceneOpts {
  /** The board to look at; the open one when left out. */
  canvasId?: string;
  /** Cards that are not drawn now (finished ones that left): not in the way, and they follow their frame. */
  hidden?: ReadonlySet<string>;
  /** Which windows are not shown (Station's rule in the app). */
  isHidden?: (n: PlaceNode) => boolean;
}

export type ItemKind = 'card' | 'thing' | 'frame' | 'stroke';
export interface Item { id: string; kind: ItemKind; node?: ANode }
export interface Obstacle { box: Box; gapX: number; gapY: number }

const CARD_KINDS: ReadonlySet<string> = new Set(['todo.task', 'habit.lane']);
const STROKE = 'stroke:';

export const childIdsOf = (n: { state?: unknown }): string[] => {
  const ids = (n.state as { childIds?: unknown } | null | undefined)?.childIds;
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
};
export const labelOfFrame = (n: { state?: unknown }): string => {
  const l = (n.state as { label?: unknown } | null | undefined)?.label;
  return typeof l === 'string' ? l.trim() : '';
};

export class Draft {
  readonly canvasId: string;
  readonly windows: Array<{ id: string; kind: string; box: Box }>;
  readonly items = new Map<string, Item>();
  readonly boxes = new Map<string, Box>();
  /** The frame each thing is in (the smallest one around it). */
  readonly parent = new Map<string, string>();
  /** Card to card (tasks, and events on the way: an exam after its registration): the second comes after the first. A wire that closes a circle is not among them. */
  readonly wires: Wire[];
  /** The board's own order, which moving things does not change. */
  readonly rank: ReadonlyMap<string, number>;
  /** Cards that are on this board but not drawn. */
  private readonly unseen = new Map<string, Box>();
  private readonly unseenIn = new Map<string, string>();
  private readonly start = new Map<string, Box>();
  /** Frames that grew, and what went down to make room (frames and loose things). */
  readonly grew = new Set<string>();
  readonly wentDown = new Set<string>();
  /** Frames whose list of members is to be written again. */
  private readonly touched = new Set<string>();

  constructor(readonly board: ABoard, opts: SceneOpts = {}) {
    this.canvasId = opts.canvasId ?? activeCanvasOf(board);
    const here = nodesOn(board.nodes, this.canvasId);
    this.windows = drawnMothers(here, opts.isHidden);
    for (const n of here) {
      if (n.isMother || isEverywhere(n)) continue;
      const box = boxOf(n);
      if (opts.hidden?.has(n.id)) { this.unseen.set(n.id, box); continue; }
      const kind: ItemKind = n.kind === 'frame' ? 'frame' : CARD_KINDS.has(n.kind) ? 'card' : 'thing';
      this.add({ id: n.id, kind, node: n }, box);
    }
    for (const s of board.drawings ?? []) {
      if (!isStrokeOnCanvas(s, this.canvasId)) continue;
      const b = boundsOf(s.points.map((p) => ({ x: p[0] ?? 0, y: p[1] ?? 0, w: 0, h: 0 })));
      if (b) this.add({ id: STROKE + s.id, kind: 'stroke' }, b);
    }
    this.findParents();
    this.rank = new Map([...this.items.keys()].map((id, i) => [id, i]));
    const visible = new Set(this.items.keys());
    const isCard = (id: string): boolean => this.items.get(id)?.kind === 'card';
    const drawn = edgesOnCanvas(board.edges, visible, this.canvasId)
      .filter((e) => e.from.nodeId !== e.to.nodeId && isCard(e.from.nodeId) && isCard(e.to.nodeId))
      .map((e): Wire => [e.from.nodeId, e.to.nodeId]);
    // Opened once for everyone: laying out, placing and checking must agree on
    // which wire of a circle is the one that runs back.
    this.wires = withoutCircles([...this.items.keys()].filter(isCard), drawn).kept;
  }

  private add(item: Item, box: Box): void {
    this.items.set(item.id, item);
    this.boxes.set(item.id, { ...box });
    this.start.set(item.id, { ...box });
  }

  private findParents(): void {
    const frames = [...this.items.values()].filter((i) => i.kind === 'frame');
    const area = (id: string): number => { const b = this.box(id); return b.w * b.h; };
    const bySize = frames.map((f) => f.id).sort((a, b) => area(a) - area(b));
    const listed = new Map<string, string>();
    for (const f of frames) for (const id of childIdsOf(f.node!)) if (!listed.has(id)) listed.set(id, f.id);
    const around = (id: string, b: Box, whole: boolean): string | undefined =>
      bySize.find((f) => f !== id && (whole ? holds(this.box(f), b) && area(f) > b.w * b.h : centreIn(this.box(f), b)));
    for (const i of this.items.values()) {
      // Where it stands says which frame it is in. A member that stands outside
      // its frame, or only partly in another one, still belongs to the frame
      // that lists it: it slipped out, nobody put it there.
      const b = this.box(i.id);
      const stands = around(i.id, b, i.kind === 'frame');
      const own = i.kind === 'frame' ? undefined : listed.get(i.id);
      const f = own && stands !== own && !(stands && holds(this.box(stands), b)) ? own : stands ?? own;
      if (f) this.parent.set(i.id, f);
    }
    for (const [id, b] of this.unseen) {
      const f = listed.get(id) ?? around(id, b, false);
      if (f) this.unseenIn.set(id, f);
    }
  }

  box(id: string): Box { return this.boxes.get(id)!; }
  node(id: string): ANode | undefined { return this.items.get(id)?.node; }
  isTask(id: string): boolean { return this.node(id)?.kind === 'todo.task'; }
  frames(): string[] { return [...this.items.values()].filter((i) => i.kind === 'frame').map((i) => i.id); }
  topFrames(): string[] { return this.frames().filter((f) => !this.parent.has(f)); }
  members(frame: string): string[] { return [...this.parent].filter(([, f]) => f === frame).map(([id]) => id); }
  label(frame: string): string { const n = this.node(frame); return n ? labelOfFrame(n) : ''; }
  /** Cards, notes and drawings in no frame. */
  loose(kind?: ItemKind): string[] {
    return [...this.items.values()].filter((i) => i.kind !== 'frame' && !this.parent.has(i.id) && (!kind || i.kind === kind)).map((i) => i.id);
  }

  place(id: string, x: number, y: number): void {
    const b = this.box(id);
    this.boxes.set(id, { ...b, x: Math.round(x), y: Math.round(y) });
  }

  /** Moves something with everything in it. */
  shift(id: string, dx: number, dy: number): void {
    if (!dx && !dy) return;
    const b = this.box(id);
    this.boxes.set(id, { ...b, x: b.x + dx, y: b.y + dy });
    if (this.items.get(id)?.kind !== 'frame') return;
    for (const m of this.members(id)) this.shift(m, dx, dy);
    for (const [u, f] of this.unseenIn) if (f === id) { const ub = this.unseen.get(u)!; this.unseen.set(u, { ...ub, x: ub.x + dx, y: ub.y + dy }); }
  }

  size(frame: string, w: number, h: number): void {
    const b = this.box(frame);
    this.boxes.set(frame, { ...b, w: Math.round(w), h: Math.round(h) });
  }

  /** Puts something in a frame (or in none). */
  setParent(id: string, frame: string | null): void {
    const was = this.parent.get(id);
    if (was && was !== frame) this.touched.add(was);
    if (frame) { this.parent.set(id, frame); this.touched.add(frame); } else this.parent.delete(id);
  }
  /** Its list of members will be written from what is in it. */
  touch(frame: string): void { this.touched.add(frame); }

  /**
   * What stands in the way on the open canvas: the windows, the frames, and
   * what is in no frame. `ignore`: things that are about to be placed.
   */
  obstacles(ignore: ReadonlySet<string>, kinds?: ReadonlySet<ItemKind>): Obstacle[] {
    const out: Obstacle[] = this.windows.map((w) => ({ box: w.box, gapX: CLEAR, gapY: WINDOW_GAP }));
    for (const i of this.items.values()) {
      if (ignore.has(i.id) || this.parent.has(i.id) || (kinds && !kinds.has(i.kind))) continue;
      out.push({ box: this.box(i.id), gapX: CLEAR, gapY: CLEAR });
    }
    return out;
  }

  /** The ids whose place, size or frame is not what it was. */
  moved(): string[] {
    const out: string[] = [];
    for (const [id, b] of this.boxes) {
      const s = this.start.get(id)!;
      if (b.x !== s.x || b.y !== s.y || b.w !== s.w || b.h !== s.h) out.push(id);
    }
    return out;
  }

  /** The board with everything where the draft has it. The same board when nothing changed. */
  commit(): ABoard {
    const moved = new Set(this.moved());
    let changed = false;
    const nodes = this.board.nodes.map((n) => {
      let next = n;
      const b = this.boxes.get(n.id) ?? this.unseen.get(n.id);
      const inScene = this.boxes.has(n.id);
      if (b && (moved.has(n.id) || (!inScene && this.unseen.has(n.id)))) {
        const at = withPositionOn(n, this.canvasId, { x: b.x, y: b.y });
        const was = nodesOn([n], this.canvasId)[0]!.position;
        if (was.x !== b.x || was.y !== b.y) next = at;
      }
      if (n.kind === 'frame' && inScene) {
        const st = (n.state ?? {}) as Record<string, unknown>;
        const ids = this.touched.has(n.id) ? this.memberIds(n) : childIdsOf(n);
        const sizeNew = moved.has(n.id) && (st['width'] !== b!.w || st['height'] !== b!.h);
        const was = childIdsOf(n);
        const idsNew = ids.length !== was.length || ids.some((x, i) => x !== was[i]);
        if (sizeNew || idsNew) next = { ...next, state: { ...st, ...(sizeNew ? { width: b!.w, height: b!.h } : {}), ...(idsNew ? { childIds: ids } : {}) } };
      }
      if (next !== n) changed = true;
      return next;
    });
    let drawings = this.board.drawings;
    if (drawings?.some((s) => moved.has(STROKE + s.id))) {
      changed = true;
      drawings = drawings.map((s) => {
        if (!moved.has(STROKE + s.id)) return s;
        const a = this.start.get(STROKE + s.id)!;
        const b = this.box(STROKE + s.id);
        return { ...s, points: s.points.map((p) => [(p[0] ?? 0) + b.x - a.x, (p[1] ?? 0) + b.y - a.y, ...p.slice(2)]) };
      });
    }
    return changed ? { ...this.board, nodes, ...(drawings ? { drawings } : {}) } : this.board;
  }

  /** A frame's members: those it had that still are, in their order, then the new ones. */
  private memberIds(frame: ANode): string[] {
    const now = new Set(this.members(frame.id).filter((id) => this.items.get(id)!.kind !== 'stroke'));
    const onBoard = new Set(this.board.nodes.map((n) => n.id));
    const kept = childIdsOf(frame).filter((id) => {
      if (now.has(id)) return true;
      // Not drawn here now: still its member. Gone, or in another frame: not.
      return onBoard.has(id) && !this.items.has(id);
    });
    const have = new Set(kept);
    for (const id of now) if (!have.has(id) && this.items.get(id)!.kind !== 'frame') kept.push(id);
    return kept;
  }
}

/** Where a box first is clear of everything, looking down from its own height. */
export function clearBelow(box: Box, obstacles: readonly Obstacle[]): number {
  let y = box.y;
  for (let guard = 0; guard <= obstacles.length; guard++) {
    let to = y;
    for (const o of obstacles) {
      if (near({ ...box, y }, o.box, o.gapX, o.gapY)) to = Math.max(to, o.box.y + o.box.h + o.gapY);
    }
    if (to === y) return y;
    y = to;
  }
  return y;
}

export const isClear = (box: Box, obstacles: readonly Obstacle[]): boolean => !obstacles.some((o) => near(box, o.box, o.gapX, o.gapY));
