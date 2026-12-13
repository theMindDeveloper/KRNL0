// @vitest-environment jsdom
/**
 * Issue #352 — "select several things on the canvas (frames, and the windows
 * inside them), move them all: they go back to where they were."
 *
 * Mounts the real CanvasFlow with a React Flow stand-in that hands the test
 * the `nodes` it is given and its `onNodesChange`, then feeds it what React
 * Flow emits for a selection drag: one batch of `dragging: true` moves (one
 * change per selected window), then one batch of `dragging: false` drops.
 * Every selected window must land where it was dropped, a member of a dragged
 * frame moves once (not once as a member and again as a selected window), and
 * a fixed window never moves.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, act, cleanup } from '@testing-library/react';
import type { Board } from '../../../src/shared/types';
import type { Node as KrnlNode } from '../../../src/shared/types/node';

interface Pos { x: number; y: number }
interface RFLike { id: string; position: Pos; selected?: boolean; dragging?: boolean; draggable?: boolean; measured?: { width: number; height: number }; width?: number; height?: number; data?: unknown }
interface PosChange { type: 'position'; id: string; position?: Pos; dragging?: boolean }
type AnyChange = PosChange | { type: string; id: string };

class NoResizeObserver { observe(): void {} unobserve(): void {} disconnect(): void {} }
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= NoResizeObserver;

const flow = vi.hoisted(() => ({
  nodes: [] as RFLike[],
  onNodesChange: null as null | ((c: AnyChange[]) => void),
  size: (n: RFLike): { width: number; height: number } =>
    (n.data as { node?: { kind?: string } } | undefined)?.node?.kind === 'frame' ? { width: 800, height: 500 } : { width: 200, height: 120 },
}));

vi.mock('@xyflow/react', async () => {
  const base = await vi.importActual<Record<string, unknown>>('../../__mocks__/@xyflow/react.tsx');
  const R = await vi.importActual<typeof import('react')>('react');
  function ReactFlow(props: { nodes: RFLike[]; onNodesChange: (c: AnyChange[]) => void; children?: React.ReactNode }) {
    flow.nodes = props.nodes.map((n) => (n.measured ? n : { ...n, measured: flow.size(n) }));
    flow.onNodesChange = props.onNodesChange;
    return R.createElement('div', { 'data-testid': 'react-flow' });
  }
  function applyNodeChanges(changes: AnyChange[], nodes: RFLike[]): RFLike[] {
    return nodes.map((n) => {
      let out = n;
      for (const c of changes) {
        if (c.id !== n.id || c.type !== 'position') continue;
        const pc = c as PosChange;
        out = { ...out, ...(pc.position ? { position: pc.position } : {}), dragging: !!pc.dragging };
      }
      return out;
    });
  }
  return {
    ...base,
    ReactFlow,
    applyNodeChanges,
    useUpdateNodeInternals: () => () => undefined,
    useReactFlow: () => ({
      fitView: () => undefined,
      setViewport: () => undefined,
      setCenter: () => undefined,
      screenToFlowPosition: (p: Pos) => p,
      getNodes: () => flow.nodes,
      getEdges: () => [],
      getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
    }),
    BaseEdge: () => null,
    EdgeLabelRenderer: ({ children }: { children?: React.ReactNode }) => children ?? null,
    getBezierPath: () => ['', 0, 0],
  };
});

import { CanvasFlow } from '../../../src/renderer/components/Canvas/CanvasFlow';
import { ReactFlowProvider } from '@xyflow/react';
import { useBoardStore } from '../../../src/renderer/store/boardStore';

function node(id: string, kind: string, x: number, y: number, extra: Partial<KrnlNode> = {}): KrnlNode {
  return { id, kind, position: { x, y }, state: {}, config: {}, isMother: false, ...extra };
}

function board(nodes: KrnlNode[]): Board {
  return {
    version: 1, schemaVersion: 2, savedAt: '2026-12-13T00:00:00.000Z',
    viewport: { x: 0, y: 0, zoom: 1 }, layoutMode: 'canvas', nodes, edges: [],
  } as Board;
}

const stored = (id: string): Pos | undefined => useBoardStore.getState().board?.nodes.find((n) => n.id === id)?.position;
const shown = (id: string): Pos | undefined => flow.nodes.find((n) => n.id === id)?.position;

/** What React Flow emits for a selection drag by (dx, dy): select, move in steps, drop. */
async function selectionDrag(ids: string[], dx: number, dy: number, steps = 4): Promise<void> {
  // React Flow measures each window and marks the selection.
  act(() => { flow.onNodesChange!(ids.map((id) => ({ type: 'select', id, selected: true }))); });
  // React Flow only drags selected windows that may be dragged (mothers are draggable:false).
  const dragged = ids.filter((id) => flow.nodes.find((n) => n.id === id)?.draggable !== false);
  const start = new Map(dragged.map((id) => [id, { ...shown(id)! }]));
  for (let s = 1; s <= steps; s++) {
    const f = s / steps;
    act(() => {
      flow.onNodesChange!(dragged.map((id) => ({ type: 'position', id, dragging: true, position: { x: start.get(id)!.x + dx * f, y: start.get(id)!.y + dy * f } })));
    });
    await act(async () => { vi.advanceTimersByTime(20); });
  }
  // Mid-drag, before the drop: each dragged window is drawn exactly the drag
  // away from where it started (a frame member is not carried a second time).
  for (const id of dragged) expect(shown(id), `${id} while dragging`).toEqual({ x: start.get(id)!.x + dx, y: start.get(id)!.y + dy });
  act(() => {
    flow.onNodesChange!(dragged.map((id) => ({ type: 'position', id, dragging: false, position: { x: start.get(id)!.x + dx, y: start.get(id)!.y + dy } })));
  });
  // The drop is committed after the frame is painted. Run those timers the
  // way the app does: one task at a time, React rendering between them (not
  // batched inside act(), which would hide a commit racing a re-render).
  const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    await vi.advanceTimersByTimeAsync(500);
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
  await act(async () => { await Promise.resolve(); });
}

function mount(nodes: KrnlNode[]): void {
  useBoardStore.setState({ board: board(nodes), viewport: { x: 0, y: 0, zoom: 1 } });
  render(<ReactFlowProvider><CanvasFlow /></ReactFlowProvider>);
}

describe('issue #352 — a box selection moves together and stays where it is dropped', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date'] });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('three plain windows dragged together all stay where they were dropped', async () => {
    mount([node('a', 'text', 1000, 1000), node('b', 'text', 1400, 1000), node('c', 'text', 1800, 1000)]);
    await selectionDrag(['a', 'b', 'c'], 120, 80);
    expect(stored('a')).toEqual({ x: 1120, y: 1080 });
    expect(stored('b')).toEqual({ x: 1520, y: 1080 });
    expect(stored('c')).toEqual({ x: 1920, y: 1080 });
    expect(shown('a')).toEqual({ x: 1120, y: 1080 });
    expect(shown('b')).toEqual({ x: 1520, y: 1080 });
    expect(shown('c')).toEqual({ x: 1920, y: 1080 });
  });

  it('a frame dragged with the windows inside it: each moves once, by the drag', async () => {
    const frame = node('f', 'frame', 1000, 1000, { state: { childIds: ['m1', 'm2'], width: 800, height: 500 } });
    mount([frame, node('m1', 'text', 1100, 1100), node('m2', 'text', 1400, 1100), node('out', 'text', 2400, 1000)]);
    await selectionDrag(['f', 'm1', 'm2', 'out'], 200, 100);
    expect(stored('f')).toEqual({ x: 1200, y: 1100 });
    expect(stored('m1')).toEqual({ x: 1300, y: 1200 });
    expect(stored('m2')).toEqual({ x: 1600, y: 1200 });
    expect(stored('out')).toEqual({ x: 2600, y: 1100 });
    expect(shown('m1')).toEqual({ x: 1300, y: 1200 });
    expect(shown('m2')).toEqual({ x: 1600, y: 1200 });
    // Still members of their frame.
    const fs = useBoardStore.getState().board?.nodes.find((n) => n.id === 'f')?.state as { childIds?: string[] };
    expect([...(fs.childIds ?? [])].sort()).toEqual(['m1', 'm2']);
  });

  it('a frame dragged alone still carries its windows with it', async () => {
    const frame = node('f', 'frame', 1000, 1000, { state: { childIds: ['m1'], width: 800, height: 500 } });
    mount([frame, node('m1', 'text', 1100, 1100)]);
    await selectionDrag(['f'], -150, 60);
    expect(stored('f')).toEqual({ x: 850, y: 1060 });
    expect(stored('m1')).toEqual({ x: 950, y: 1160 });
  });

  it('a fixed window in the selection does not move; the rest do', async () => {
    const mother = node('pomo', 'pomo', 0, 0, { isMother: true, slot: 0 });
    mount([mother, node('a', 'text', 1000, 1000), node('b', 'text', 1400, 1000)]);
    const before = { ...stored('pomo')! };
    await selectionDrag(['pomo', 'a', 'b'], 90, -40);
    expect(stored('pomo')).toEqual(before);
    expect(stored('a')).toEqual({ x: 1090, y: 960 });
    expect(stored('b')).toEqual({ x: 1490, y: 960 });
  });
});
