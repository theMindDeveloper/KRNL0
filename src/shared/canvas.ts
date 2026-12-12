// ADR Decision 33 / 74 — boards (canvases) in one board.json.
//
// Decision 74: the plan is shared, a board holds what you put on it.
// - Mothers and their pure data (habit.day, pomo.session) are on every board.
// - Cards (todo.task, habit.lane) are shared DATA, but a card is PLACED: it
//   shows on its home board (`canvasId`, at `position`) and on any board in
//   `shownOn` (board id -> spot there). One node, so a tick or a plan made on
//   any board changes the one task.
// - Free content (text, image, media, frame, shapes, drawings) belongs to one
//   board.
// - Wires carry the board they were drawn on (`canvasId`); older wires have
//   none and show wherever both ends are.
//
// Pure helpers over a loosely-typed board so the migration (main process), the
// sys CLI and the renderer store all share one implementation.

export const DEFAULT_CANVAS_ID = 'canvas-main';
export const DEFAULT_CANVAS_NAME = 'Main';

export interface CanvasMeta {
  id: string;
  name: string;
}

/** Child kinds that are mother-node data: never deleted with a board. */
export const SHARED_KINDS: ReadonlySet<string> = new Set(['todo.task', 'habit.lane', 'habit.day', 'pomo.session']);
/** Shared data drawn as a card: placed on boards one by one (Decision 74). */
export const CARD_KINDS: ReadonlySet<string> = new Set(['todo.task', 'habit.lane']);

export type Spot = { x: number; y: number };
interface NodeLike { id: string; kind: string; isMother?: boolean; canvasId?: string; shownOn?: Record<string, Spot> }
interface EdgeLike { from: { nodeId: string }; to: { nodeId: string }; canvasId?: string }
interface StrokeLike { id: string; canvasId?: string }

export interface CanvasBoardLike<N extends NodeLike = NodeLike, E extends EdgeLike = EdgeLike, S extends StrokeLike = StrokeLike> {
  nodes: N[];
  edges: E[];
  drawings?: S[];
  canvases?: CanvasMeta[];
  activeCanvasId?: string;
}

/** Shared data (mothers and their data kinds): never deleted with a board. */
export function isSharedNode(n: { kind: string; isMother?: boolean }): boolean {
  return n.isMother === true || SHARED_KINDS.has(n.kind);
}

/** A task or habit card: shared data, placed board by board. */
export function isCard(n: { kind: string; isMother?: boolean }): boolean {
  return n.isMother !== true && CARD_KINDS.has(n.kind);
}

/** On every board: mothers and their non-card data. */
export function isEverywhere(n: { kind: string; isMother?: boolean }): boolean {
  return isSharedNode(n) && !isCard(n);
}

export function activeCanvasOf(board: { canvases?: CanvasMeta[]; activeCanvasId?: string }): string {
  const list = board.canvases ?? [];
  if (board.activeCanvasId && list.some((c) => c.id === board.activeCanvasId)) return board.activeCanvasId;
  return list[0]?.id ?? DEFAULT_CANVAS_ID;
}

/** Mothers are on every board; cards on their home and the boards they are
 *  shown on; free nodes on their own. No canvasId yet counts as this board. */
export function isOnCanvas(n: NodeLike, canvasId: string): boolean {
  if (isEverywhere(n)) return true;
  if ((n.canvasId ?? canvasId) === canvasId) return true;
  return isCard(n) && !!n.shownOn?.[canvasId];
}

/** Is this card's spot on `canvasId` an extra one (not its home)? */
function shownElsewhere(n: NodeLike, canvasId: string): boolean {
  return isCard(n) && n.canvasId !== undefined && n.canvasId !== canvasId && !!n.shownOn?.[canvasId];
}

/** Where a node sits on a board: a card shown there sits at its spot there. */
export function positionOn<N extends NodeLike & { position: Spot }>(n: N, canvasId: string): Spot {
  return shownElsewhere(n, canvasId) ? n.shownOn![canvasId]! : n.position;
}

/** The node with its spot on `canvasId` moved to `pos`. */
export function withPositionOn<N extends NodeLike & { position: Spot }>(n: N, canvasId: string, pos: Spot): N {
  if (shownElsewhere(n, canvasId)) return { ...n, shownOn: { ...n.shownOn, [canvasId]: { x: pos.x, y: pos.y } } };
  return { ...n, position: { x: pos.x, y: pos.y } };
}

/** Nodes on a board, each at its spot there (React Flow and every reader that places). */
export function nodesOn<N extends NodeLike & { position: Spot }>(nodes: readonly N[], canvasId: string): N[] {
  const out: N[] = [];
  for (const n of nodes) {
    if (!isOnCanvas(n, canvasId)) continue;
    out.push(shownElsewhere(n, canvasId) ? { ...n, position: n.shownOn![canvasId]! } : n);
  }
  return out;
}

/** The boards a card is on: its home first. */
export function boardsOfCard(n: NodeLike): string[] {
  if (!isCard(n) || n.canvasId === undefined) return [];
  return [n.canvasId, ...Object.keys(n.shownOn ?? {}).filter((k) => k !== n.canvasId)];
}

export function isStrokeOnCanvas(s: StrokeLike, canvasId: string): boolean {
  return (s.canvasId ?? canvasId) === canvasId;
}

/** Ids of every node visible on `canvasId`. */
export function visibleNodeIds(nodes: readonly NodeLike[], canvasId: string): Set<string> {
  return new Set(nodes.filter((n) => isOnCanvas(n, canvasId)).map((n) => n.id));
}

/** Edges visible on a board: both ends visible there, and drawn there (an
 *  older wire without a board shows wherever both ends are). */
export function edgesOnCanvas<E extends EdgeLike>(edges: readonly E[], visible: ReadonlySet<string>, canvasId?: string): E[] {
  return edges.filter((e) => visible.has(e.from.nodeId) && visible.has(e.to.nodeId)
    && (canvasId === undefined || e.canvasId === undefined || e.canvasId === canvasId));
}

/** Put a card on another board too, at `pos`. No-op when it is already there. */
export function showCardOn<B extends CanvasBoardLike<NodeLike & { position: Spot }>>(board: B, nodeId: string, canvasId: string, pos: Spot): B {
  const b = normalizeCanvases(board);
  if (!(b.canvases ?? []).some((c) => c.id === canvasId)) return b;
  return {
    ...b,
    nodes: b.nodes.map((n) => {
      if (n.id !== nodeId || !isCard(n) || isOnCanvas(n, canvasId)) return n;
      return { ...n, shownOn: { ...n.shownOn, [canvasId]: { x: pos.x, y: pos.y } } };
    }),
  };
}

/** Take a card off a board. Its home moves to another board it is on; a card
 *  that is on one board only cannot be taken off (null). */
export function hideCardFrom<B extends CanvasBoardLike<NodeLike & { position: Spot }>>(board: B, nodeId: string, canvasId: string): B | null {
  const b = normalizeCanvases(board);
  const n = b.nodes.find((x) => x.id === nodeId);
  if (!n || !isCard(n) || !isOnCanvas(n, canvasId)) return null;
  const others = boardsOfCard(n).filter((c) => c !== canvasId);
  if (others.length === 0) return null;
  const next = (x: typeof n): typeof n => {
    const shown = { ...(x.shownOn ?? {}) };
    if (x.canvasId !== canvasId) {
      delete shown[canvasId];
      const { shownOn: _s, ...rest } = x; void _s;
      return (Object.keys(shown).length ? { ...rest, shownOn: shown } : rest) as typeof n;
    }
    const home = others[0]!;
    const spot = shown[home]!;
    delete shown[home];
    const { shownOn: _s, ...rest } = x; void _s;
    return { ...(Object.keys(shown).length ? { ...rest, shownOn: shown } : rest), canvasId: home, position: { x: spot.x, y: spot.y } } as typeof n;
  };
  return { ...b, nodes: b.nodes.map((x) => (x.id === nodeId ? next(x) : x)) };
}

/**
 * Ensure a board has a canvas list and every free node, card and stroke a
 * valid canvasId. Missing or unknown ids land on the active canvas (legacy
 * content -> the default canvas; CLI-created nodes -> wherever the user is).
 * Mothers have any stray canvasId removed; a card keeps only spots on known
 * boards other than its home. Idempotent; returns a new board.
 */
export function normalizeCanvases<B extends CanvasBoardLike>(board: B): B {
  const canvases = board.canvases && board.canvases.length > 0
    ? board.canvases
    : [{ id: DEFAULT_CANVAS_ID, name: DEFAULT_CANVAS_NAME }];
  const active = activeCanvasOf({ canvases, ...(board.activeCanvasId ? { activeCanvasId: board.activeCanvasId } : {}) });
  const known = new Set(canvases.map((c) => c.id));
  const nodes = board.nodes.map((n) => {
    if (isEverywhere(n)) {
      if (n.canvasId === undefined && n.shownOn === undefined) return n;
      const { canvasId: _drop, shownOn: _s, ...rest } = n;
      void _drop; void _s;
      return rest as typeof n;
    }
    const home = n.canvasId && known.has(n.canvasId) ? n.canvasId : active;
    if (!isCard(n)) return n.canvasId === home ? n : { ...n, canvasId: home };
    const shown = n.shownOn ? Object.fromEntries(Object.entries(n.shownOn).filter(([k]) => k !== home && known.has(k))) : undefined;
    const sameShown = n.shownOn === undefined || (shown !== undefined && Object.keys(shown).length === Object.keys(n.shownOn).length);
    if (n.canvasId === home && sameShown) return n;
    const { shownOn: _s, ...rest } = n; void _s;
    return { ...rest, canvasId: home, ...(shown && Object.keys(shown).length ? { shownOn: shown } : {}) } as typeof n;
  });
  const out = { ...board, canvases, activeCanvasId: active, nodes } as B;
  if (board.drawings) {
    out.drawings = board.drawings.map((s) => (s.canvasId && known.has(s.canvasId) ? s : { ...s, canvasId: active }));
  }
  if (board.edges.some((e) => e.canvasId !== undefined && !known.has(e.canvasId))) {
    out.edges = board.edges.map((e) => {
      if (e.canvasId === undefined || known.has(e.canvasId)) return e;
      const { canvasId: _c, ...rest } = e; void _c;
      return rest as typeof e;
    });
  }
  return out;
}

export function newCanvasId(): string {
  return `canvas-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function addCanvas<B extends CanvasBoardLike>(board: B, name: string, id: string = newCanvasId()): B {
  const b = normalizeCanvases(board);
  return { ...b, canvases: [...(b.canvases ?? []), { id, name }] };
}

export function renameCanvas<B extends CanvasBoardLike>(board: B, id: string, name: string): B {
  const b = normalizeCanvases(board);
  return { ...b, canvases: (b.canvases ?? []).map((c) => (c.id === id ? { ...c, name } : c)) };
}

/** Switch the active canvas. Unknown ids are a no-op. Stamps first so any
 *  unstamped free node stays on the canvas it was created on. */
export function switchCanvas<B extends CanvasBoardLike>(board: B, id: string): B {
  const b = normalizeCanvases(board);
  if (!(b.canvases ?? []).some((c) => c.id === id)) return b;
  return { ...b, activeCanvasId: id };
}

/**
 * Delete a board with its free nodes, its strokes and its wires (stamped on it,
 * or touching a removed node). Tasks and habits are never deleted (Decision
 * 74): a card homed here moves home to another board it is on, else to the
 * first board left; its spot here is dropped. The last board cannot be
 * deleted: returns null.
 */
export function deleteCanvas<B extends CanvasBoardLike>(board: B, id: string): B | null {
  const b = normalizeCanvases(board);
  const list = b.canvases ?? [];
  if (list.length <= 1 || !list.some((c) => c.id === id)) return null;
  const removed = new Set(b.nodes.filter((n) => !isSharedNode(n) && n.canvasId === id).map((n) => n.id));
  const canvases = list.filter((c) => c.id !== id);
  const nodes = b.nodes.filter((n) => !removed.has(n.id)).map((n) => {
    if (!isCard(n)) return n;
    const shown = { ...((n as NodeLike).shownOn ?? {}) };
    const hadSpot = id in shown;
    delete shown[id];
    if (n.canvasId !== id && !hadSpot) return n;
    const { shownOn: _s, ...rest } = n as NodeLike & Record<string, unknown>; void _s;
    if (n.canvasId !== id) return (Object.keys(shown).length ? { ...rest, shownOn: shown } : rest) as unknown as typeof n;
    const nextHome = Object.keys(shown)[0];
    if (nextHome) {
      const spot = shown[nextHome]!;
      delete shown[nextHome];
      return { ...rest, canvasId: nextHome, position: { x: spot.x, y: spot.y }, ...(Object.keys(shown).length ? { shownOn: shown } : {}) } as unknown as typeof n;
    }
    return { ...rest, canvasId: canvases[0]!.id, ...(Object.keys(shown).length ? { shownOn: shown } : {}) } as unknown as typeof n;
  });
  const out = {
    ...b,
    canvases,
    activeCanvasId: b.activeCanvasId === id ? canvases[0]!.id : b.activeCanvasId,
    nodes,
    edges: b.edges.filter((e) => e.canvasId !== id && !removed.has(e.from.nodeId) && !removed.has(e.to.nodeId)),
  } as B;
  if (b.drawings) out.drawings = b.drawings.filter((s) => s.canvasId !== id);
  return out;
}

/** Resolve a user reference: exact id, then case-insensitive name, then id prefix. */
export function resolveCanvas(canvases: readonly CanvasMeta[], ref: string): CanvasMeta | 'ambiguous' | null {
  const exact = canvases.find((c) => c.id === ref);
  if (exact) return exact;
  const lower = ref.toLowerCase();
  const byName = canvases.filter((c) => c.name.toLowerCase() === lower);
  if (byName.length === 1) return byName[0]!;
  if (byName.length > 1) return 'ambiguous';
  const byPrefix = canvases.filter((c) => c.id.startsWith(ref));
  if (byPrefix.length === 1) return byPrefix[0]!;
  return byPrefix.length > 1 ? 'ambiguous' : null;
}
