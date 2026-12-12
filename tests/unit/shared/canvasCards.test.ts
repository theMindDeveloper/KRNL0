// Decision 80 — one plan, many boards: the card rules (boards.md F4–F9).
import { describe, expect, it } from 'vitest';
import {
  boardsOfCard,
  deleteCanvas,
  edgesOnCanvas,
  hideCardFrom,
  isOnCanvas,
  nodesOn,
  normalizeCanvases,
  positionOn,
  showCardOn,
  visibleNodeIds,
  withPositionOn,
} from '../../../src/shared/canvas';

type N = { id: string; kind: string; isMother?: boolean; canvasId?: string; shownOn?: Record<string, { x: number; y: number }>; position: { x: number; y: number } };
type E = { id: string; from: { nodeId: string }; to: { nodeId: string }; canvasId?: string };

function board(nodes: N[], edges: E[] = []) {
  return {
    canvases: [{ id: 'main', name: 'Main' }, { id: 'uni', name: 'Uni' }],
    activeCanvasId: 'uni',
    nodes,
    edges,
  };
}
const task = (id: string, canvasId?: string, extra: Partial<N> = {}): N => ({ id, kind: 'todo.task', position: { x: 10, y: 20 }, ...(canvasId ? { canvasId } : {}), ...extra });

describe('cards on boards (Decision 80)', () => {
  it('F4 — a card is on its home board only; mothers are on every board', () => {
    const b = board([task('t1', 'uni'), { id: 'mother-todo', kind: 'todo', isMother: true, position: { x: 0, y: 0 } }]);
    expect(isOnCanvas(b.nodes[0]!, 'uni')).toBe(true);
    expect(isOnCanvas(b.nodes[0]!, 'main')).toBe(false);
    expect(isOnCanvas(b.nodes[1]!, 'main')).toBe(true);
  });

  it('F4 — an unstamped card (older board) lands on the open board and keeps its board on load', () => {
    const b = normalizeCanvases(board([task('t1')]));
    expect(b.nodes[0]!.canvasId).toBe('uni');
    // A second normalise does not strip it (the old rule removed it from tasks).
    expect(normalizeCanvases(b).nodes[0]!.canvasId).toBe('uni');
  });

  it('F5 — shown on another board, with its own spot there', () => {
    const b = showCardOn(board([task('t1', 'uni')]), 't1', 'main', { x: 500, y: 600 });
    const n = b.nodes[0]!;
    expect(boardsOfCard(n)).toEqual(['uni', 'main']);
    expect(positionOn(n, 'main')).toEqual({ x: 500, y: 600 });
    expect(positionOn(n, 'uni')).toEqual({ x: 10, y: 20 });
    // Moving it on Main does not move it on Uni.
    const moved = withPositionOn(n, 'main', { x: 1, y: 2 });
    expect(moved.position).toEqual({ x: 10, y: 20 });
    expect(moved.shownOn?.main).toEqual({ x: 1, y: 2 });
    expect(nodesOn([moved], 'main')[0]!.position).toEqual({ x: 1, y: 2 });
  });

  it('F6 — removed from one board, it stays on the other; the only board cannot be removed', () => {
    const shown = showCardOn(board([task('t1', 'uni')]), 't1', 'main', { x: 500, y: 600 });
    const off = hideCardFrom(shown, 't1', 'main')!;
    expect(boardsOfCard(off.nodes[0]!)).toEqual(['uni']);
    expect(hideCardFrom(off, 't1', 'uni')).toBeNull();
    // Taking it off its home moves the home to the other board, at its spot there.
    const offHome = hideCardFrom(shown, 't1', 'uni')!;
    expect(offHome.nodes[0]!.canvasId).toBe('main');
    expect(offHome.nodes[0]!.position).toEqual({ x: 500, y: 600 });
    expect(offHome.nodes[0]!.shownOn).toBeUndefined();
  });

  it('F8 — a wire shows only on the board it was drawn on; an older wire wherever both ends are', () => {
    const b = showCardOn(showCardOn(board([task('a', 'uni'), task('b', 'uni')]), 'a', 'main', { x: 0, y: 0 }), 'b', 'main', { x: 0, y: 0 });
    const edges: E[] = [
      { id: 'drawn-on-uni', from: { nodeId: 'a' }, to: { nodeId: 'b' }, canvasId: 'uni' },
      { id: 'old', from: { nodeId: 'a' }, to: { nodeId: 'b' } },
    ];
    const onMain = edgesOnCanvas(edges, visibleNodeIds(b.nodes, 'main'), 'main').map((e) => e.id);
    const onUni = edgesOnCanvas(edges, visibleNodeIds(b.nodes, 'uni'), 'uni').map((e) => e.id);
    expect(onMain).toEqual(['old']);
    expect(onUni).toEqual(['drawn-on-uni', 'old']);
  });

  it('F9 — deleting a board keeps its tasks: the card moves home to another board', () => {
    const b = board(
      [task('only-uni', 'uni'), showCardOn(board([task('both', 'uni')]), 'both', 'main', { x: 7, y: 8 }).nodes[0]!, { id: 'note', kind: 'text', canvasId: 'uni', position: { x: 0, y: 0 } }],
      [{ id: 'w', from: { nodeId: 'only-uni' }, to: { nodeId: 'both' }, canvasId: 'uni' }],
    );
    const after = deleteCanvas(b, 'uni')!;
    const ids = after.nodes.map((n) => n.id);
    expect(ids).toContain('only-uni');
    expect(ids).toContain('both');
    expect(ids).not.toContain('note');
    expect(after.edges).toHaveLength(0);
    const both = after.nodes.find((n) => n.id === 'both')!;
    expect(both.canvasId).toBe('main');
    expect(both.position).toEqual({ x: 7, y: 8 });
    expect(after.nodes.find((n) => n.id === 'only-uni')!.canvasId).toBe('main');
  });
});
