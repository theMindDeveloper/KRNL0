// Boards for the arrange tests: the owner's, and messy ones from a seed.
import type { ABoard, AEdge, ANode } from '../../../../src/shared/arrange';

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const mother = (kind: string, x: number, state: unknown = {}, config: unknown = {}): ANode => ({ id: `mother-${kind}`, kind, isMother: true, position: { x, y: 0 }, state, config });

export interface HabitSeed { id: string; name: string; kind?: 'routine'; startsOn?: string; endsOn?: string; schedule?: unknown; archived?: boolean }
export const habit = (h: HabitSeed): Record<string, unknown> => ({ createdAt: '2026-01-01T00:00:00.000Z', log: [], archived: false, color: 'acid', ...h });
export const event = (id: string, name: string, on: string, at = '10:00'): Record<string, unknown> =>
  habit({ id, name, kind: 'routine', startsOn: on, endsOn: on, schedule: { kind: 'daily', timeOfDay: at, durationMin: 60 } });

/** The six windows in their order, with nothing under them. */
export function emptyBoard(habits: Array<Record<string, unknown>> = []): ABoard {
  return {
    nodes: [
      mother('pomo', -1400, {}, { sessionMin: 25 }), mother('todo', -840, { items: [] }), mother('habit', -280, { habits }),
      mother('calendar', 280), mother('analytics', 1700), mother('clock', 2260),
    ],
    edges: [],
    canvases: [{ id: 'canvas-main', name: 'Main' }],
    activeCanvasId: 'canvas-main',
  };
}

export const task = (id: string, x: number, y: number, text = id, more: Record<string, unknown> = {}): ANode => ({
  id, kind: 'todo.task', isMother: false, canvasId: 'canvas-main', position: { x, y }, config: { showDuration: true },
  state: { text, done: false, durationMin: 25, plannedMin: 25, parentTodoId: 'mother-todo', parentTaskId: null, todoItemId: null, layer: 0, sequenceNumber: 1, createdAt: '2026-12-01T00:00:00.000Z', kind: 'event', ...more },
});
export const lane = (id: string, habitId: string, x: number, y: number): ANode => ({ id, kind: 'habit.lane', isMother: false, canvasId: 'canvas-main', position: { x, y }, state: { habitId }, config: {} });
export const note = (id: string, x: number, y: number, text = id): ANode => ({ id, kind: 'text', isMother: false, canvasId: 'canvas-main', position: { x, y }, state: { text, width: 200, height: 80 }, config: {} });
export const frame = (id: string, label: string, x: number, y: number, width: number, height: number, childIds: string[] = []): ANode =>
  ({ id, kind: 'frame', isMother: false, canvasId: 'canvas-main', position: { x, y }, state: { label, width, height, childIds }, config: { tint: 'neutral' } });
export const wire = (from: string, to: string): AEdge =>
  ({ id: `e-${from}-${to}`, from: { nodeId: from, event: 'task.next' }, to: { nodeId: to, command: 'task.activate' }, enabled: true, canvasId: 'canvas-main' });

/** Tasks, wires, frames, habits and notes thrown on the canvas. */
export function messyBoard(seed: number, size = 30): ABoard {
  const r = rng(seed);
  const at = (): [number, number] => [Math.round(-1600 + r() * 3600), Math.round(-200 + r() * 3000)];
  const habits = [habit({ id: 'h1', name: 'Gym' }), habit({ id: 'h2', name: 'Read' }), event('ev1', 'Kickoff', '2026-12-28'), event('ev2', 'Deadline', '2026-12-20')];
  const b = emptyBoard(habits);
  const ids: string[] = [];
  for (let i = 0; i < size; i++) { const [x, y] = at(); ids.push(`t${i}`); b.nodes.push(task(`t${i}`, x, y)); }
  const wires = new Set<string>();
  for (let i = 0; i < size * 0.8; i++) {
    const a = Math.floor(r() * size); const c = Math.floor(r() * size);
    // Mostly forward; now and then a wire that closes a circle.
    const [p, q] = a < c || r() < 0.05 ? [a, c] : [c, a];
    if (p !== q) wires.add(`${p}|${q}`);
  }
  b.edges = [...wires].map((w) => { const [p, q] = w.split('|'); return wire(`t${p}`, `t${q}`); });
  for (let i = 0; i < 1 + Math.floor(r() * 5); i++) {
    const [x, y] = at();
    b.nodes.push(frame(`f${i}`, `Topic ${i}`, x, y, 200 + Math.round(r() * 1200), 150 + Math.round(r() * 600), ids.filter(() => r() < 0.12)));
  }
  (['h1', 'h2', 'ev1', 'ev2'] as const).forEach((h) => { const [x, y] = at(); b.nodes.push(lane(`lane-${h}`, h, x, y)); });
  for (let i = 0; i < 4; i++) { const [x, y] = at(); b.nodes.push(note(`n${i}`, x, y)); }
  return b;
}
