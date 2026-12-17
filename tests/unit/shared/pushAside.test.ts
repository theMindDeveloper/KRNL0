import { describe, it, expect } from 'vitest';
import { boxOf, drawnMotherBoxes, type PlaceNode } from '../../../src/shared/spawnPlace';
import { pushItemsOffWindows, shortestPush } from '../../../src/shared/pushAside';

const shown = (): boolean => false;
const mother = (kind: string, x: number): PlaceNode => ({
  id: kind, kind, isMother: true, position: { x, y: 0 },
  ...(kind === 'calendar' ? {} : { config: {} }),
});
const card = (id: string, x: number, y: number): PlaceNode => ({ id, kind: 'todo.task', position: { x, y } });
const note = (id: string, x: number, y: number): PlaceNode => ({ id, kind: 'text', position: { x, y } });
type Box = ReturnType<typeof boxOf>;
const hit = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const at = (nodes: readonly PlaceNode[], id: string): { x: number; y: number } => nodes.find((n) => n.id === id)!.position!;
const expectClear = (nodes: readonly PlaceNode[]): void => {
  const windows = drawnMotherBoxes(nodes, shown);
  const items = nodes.filter((n) => !n.isMother && n.kind !== 'frame');
  for (const n of items) {
    for (const w of windows) expect(hit(boxOf(n), w), n.id).toBe(false);
    for (const o of items) if (o !== n) expect(hit(boxOf(n), boxOf(o)), `${n.id}/${o.id}`).toBe(false);
  }
};

describe('pushItemsOffWindows', () => {
  // The reported case: cards under a small window, then the Calendar swaps in there.
  const cards = [card('a', -1380, 580), card('b', -1140, 580), card('c', -1380, 740), note('n', -1100, 740)];

  it('leaves them alone under the small window', () => {
    const nodes = [mother('pomo', -1400), mother('todo', -840), mother('calendar', -280), ...cards];
    expect(pushItemsOffWindows({ nodes }, shown)).toBe(nodes);
  });

  it('pushes them out when the Calendar swaps in, arrangement kept, windows untouched', () => {
    const nodes = [mother('calendar', -1400), mother('todo', -840), mother('pomo', -280), ...cards];
    const out = pushItemsOffWindows({ nodes }, shown);
    expectClear(out);
    const d = { x: at(out, 'a').x - at(nodes, 'a').x, y: at(out, 'a').y - at(nodes, 'a').y };
    for (const c of cards) expect(at(out, c.id)).toEqual({ x: c.position!.x + d.x, y: c.position!.y + d.y });
    for (const id of ['calendar', 'todo', 'pomo']) expect(out.find((n) => n.id === id)).toBe(nodes.find((n) => n.id === id));
  });

  it('moves a chain at the default task spacing as one, though only part of it is covered', () => {
    // Steps of 300 across and 260 down (how tasks were spawned before the arrange engine); the Calendar ends at x = 0.
    const chain = [card('a', -300, 580), card('b', 0, 580), card('c', 300, 580), card('d', 300, 840)];
    const nodes = [mother('calendar', -1400), ...chain];
    const out = pushItemsOffWindows({ nodes }, shown);
    expectClear(out);
    const d = { x: at(out, 'a').x - at(nodes, 'a').x, y: at(out, 'a').y - at(nodes, 'a').y };
    for (const c of chain) expect(at(out, c.id)).toEqual({ x: c.position!.x + d.x, y: c.position!.y + d.y });
  });

  it('moves a frame together with its contents', () => {
    const frame: PlaceNode = { id: 'f', kind: 'frame', position: { x: -1390, y: 560 }, state: { width: 600, height: 400, childIds: ['in'] } };
    const nodes = [mother('calendar', -1400), frame, card('in', -1300, 620)];
    const out = pushItemsOffWindows({ nodes }, shown);
    const w = drawnMotherBoxes(out, shown)[0]!;
    expect(hit(boxOf(out.find((n) => n.id === 'f')!), w)).toBe(false);
    expect(at(out, 'in').x - at(out, 'f').x).toBe(90);
    expect(at(out, 'in').y - at(out, 'f').y).toBe(60);
  });

  it('clears a card at its spot on the second board it is shown on', () => {
    const shared = { ...card('a', 3000, 3000), canvasId: 'c1', shownOn: { c2: { x: -1300, y: 600 } } };
    const nodes = [mother('calendar', -1400), shared as PlaceNode];
    const out = pushItemsOffWindows({ nodes, canvases: [{ id: 'c1', name: 'a' }, { id: 'c2', name: 'b' }] }, shown);
    const moved = out[1] as typeof shared;
    expect(moved.position).toEqual({ x: 3000, y: 3000 });
    expect(moved.shownOn.c2).not.toEqual({ x: -1300, y: 600 });
  });

  it('takes the shortest way out', () => {
    expect(shortestPush([{ x: 90, y: 10, w: 20, h: 20 }], [{ x: 0, y: 0, w: 100, h: 500, gap: 0 }])).toEqual({ x: 10, y: 0 });
  });
});
