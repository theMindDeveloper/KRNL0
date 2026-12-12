// Owner, 2026-12-11: cards "appear on top of the calendar". Any card under a
// drawn window moves to the nearest free spot; cards in a frame stay put.
import { describe, it, expect } from 'vitest';
import { clearCardsOffWindows, drawnMotherBoxes, boxOf, type PlaceNode } from '../../../src/shared/spawnPlace';

const mother = (id: string, kind: string, x: number): PlaceNode => ({ id, kind, isMother: true, position: { x, y: 0 } });
const card = (id: string, x: number, y: number): PlaceNode => ({ id, kind: 'todo.task', position: { x, y } });
const hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('clearCardsOffWindows', () => {
  const row = [mother('p', 'pomo', -1400), mother('t', 'todo', -840), mother('c', 'calendar', -280), mother('k', 'clock', 280)];
  it('moves every card under the tall Calendar and leaves the rest', () => {
    const nodes = [...row, card('a', -336, 580), card('b', -84, 580), card('free', -840, 1600)];
    const out = clearCardsOffWindows(nodes, () => false);
    const wins = drawnMotherBoxes(out, () => false);
    for (const n of out.filter((n) => !n.isMother)) for (const w of wins) expect(hit(boxOf(n), w)).toBe(false);
    expect(out.find((n) => n.id === 'free')).toBe(nodes.find((n) => n.id === 'free'));
    // Moved cards don't land on each other.
    const [a, b] = ['a', 'b'].map((id) => boxOf(out.find((n) => n.id === id)!));
    expect(hit(a!, b!)).toBe(false);
  });
  it('returns the same array when nothing is in the way', () => {
    const nodes = [...row, card('free', -840, 1600)];
    expect(clearCardsOffWindows(nodes, () => false)).toBe(nodes);
  });
  it('keeps a card inside a frame with its frame', () => {
    const frame: PlaceNode = { id: 'f', kind: 'frame', position: { x: -300, y: 560 }, state: { width: 600, height: 400 } };
    const nodes = [...row, frame, card('in', -250, 600)];
    expect(clearCardsOffWindows(nodes, () => false)).toBe(nodes);
  });
});
