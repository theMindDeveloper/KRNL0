// @vitest-environment jsdom
/** A swap or a shown window pushes what it covers, in the same undo step. */
import { describe, it, expect, vi } from 'vitest';
import { useBoardStore } from '../../../src/renderer/store/boardStore';
import type { Board, Node } from '../../../src/shared/types';

vi.mock('../../../src/renderer/store/eventLog', async (orig) => ({
  ...(await orig<typeof import('../../../src/renderer/store/eventLog')>()),
  saveBoard: vi.fn(async () => undefined),
}));

const node = (id: string, kind: string, x: number, y: number, extra: object = {}): Node =>
  ({ id, kind, position: { x, y }, state: {}, config: {}, ...extra }) as unknown as Node;

const load = (): void => {
  useBoardStore.getState().setBoard({
    nodes: [
      node('cal', 'calendar', -1400, 0, { isMother: true }),
      node('todo', 'todo', -840, 0, { isMother: true }),
      node('pomo', 'pomo', -280, 0, { isMother: true, config: { stationHidden: true } }),
      node('t', 'todo.task', 400, 600),
    ],
    edges: [],
    layoutMode: 'canvas',
    viewport: { x: 0, y: 0, zoom: 1 },
  } as unknown as Board);
};
const pos = (id: string) => useBoardStore.getState().board!.nodes.find((n) => n.id === id)!.position;

describe('store: windows push items aside', () => {
  it('swap, then one undo restores windows and items', async () => {
    load();
    // The Calendar (1400 wide) starts at -1400; put it second so it reaches x=400.
    await Promise.resolve();
    useBoardStore.getState().swapMotherSlots('cal', 'todo');
    expect(pos('t')).not.toEqual({ x: 400, y: 600 });
    useBoardStore.getState().undo();
    expect(pos('t')).toEqual({ x: 400, y: 600 });
    expect(pos('cal')).toEqual({ x: -1400, y: 0 });
  });

  it('showing a window pushes what is where it appears, one undo step', async () => {
    load();
    useBoardStore.getState().updateNode('t', { position: { x: 60, y: 100 } });
    await Promise.resolve();
    useBoardStore.getState().updateNode('pomo', { config: { stationHidden: false } as Node['config'] });
    expect(pos('t')).not.toEqual({ x: 60, y: 100 });
    useBoardStore.getState().undo();
    expect(pos('t')).toEqual({ x: 60, y: 100 });
  });

  it('a window put under another pushes what is there; one undo restores both', async () => {
    load();
    useBoardStore.getState().updateNode('t', { position: { x: -1380, y: 1420 } }); // under the Calendar (1400 tall)
    await Promise.resolve();
    useBoardStore.getState().dockMother('todo', 'cal', 'bottom');
    const todo = useBoardStore.getState().board!.nodes.find((n) => n.id === 'todo')!;
    expect((todo.config as { canvasUnder?: string }).canvasUnder).toBe('cal');
    expect(pos('t')).not.toEqual({ x: -1380, y: 1420 });
    useBoardStore.getState().undo();
    expect(pos('t')).toEqual({ x: -1380, y: 1420 });
    expect((useBoardStore.getState().board!.nodes.find((n) => n.id === 'todo')!.config as { canvasUnder?: string }).canvasUnder).toBeUndefined();
  });
});
