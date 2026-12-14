// @vitest-environment jsdom
// A finger on the Free canvas (owner, 2026-12-14; Decision 68): one finger pans,
// two pinch, a card moves only after a hold; a hold lifted in place is its menu.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { forTouch, installTouchCardHold, type TouchCardDrag } from '../../../src/renderer/components/Canvas/touchCardHold';
import { HOLD_MS } from '../../../src/renderer/components/nodes/CalendarNode/holdToDraw';
import { installTouchGuard, isTouchOwned, resetTouchOwners } from '../../../src/renderer/components/ui/touchGesture';
import type { KrnlRFNode } from '../../../src/renderer/components/Canvas/rfAdapters';

const fire = (target: EventTarget, type: string, x: number, y: number, pointerId = 1, pointerType = 'touch'): void => {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(ev, 'pointerId', { value: pointerId });
  Object.defineProperty(ev, 'pointerType', { value: pointerType });
  target.dispatchEvent(ev);
};

let root: HTMLDivElement;
let card: HTMLDivElement;
let uninstall: () => void;
let begin: ReturnType<typeof vi.fn>;
let moves: Array<[number, number]>;
let ended: number;

beforeEach(() => {
  vi.useFakeTimers();
  installTouchGuard();
  resetTouchOwners();
  root = document.createElement('div');
  root.innerHTML = '<div class="react-flow__node" data-id="c1"><span class="body">Study</span><input class="field" /></div>';
  document.body.appendChild(root);
  card = root.querySelector('.body')!;
  moves = [];
  ended = 0;
  begin = vi.fn((): TouchCardDrag => ({ move: (x, y) => { moves.push([x, y]); }, end: () => { ended += 1; } }));
  uninstall = installTouchCardHold(root, {
    cardAt: (t) => (t.closest('.react-flow__node') as HTMLElement | null)?.dataset.id ?? null,
    begin: (id, x, y) => begin(id, x, y) as TouchCardDrag,
  });
});
afterEach(() => { uninstall(); vi.useRealTimers(); resetTouchOwners(); document.body.innerHTML = ''; });

describe('a card on a touch screen moves only after a hold', () => {
  it('a finger that moves at once pans: the card is never picked up', () => {
    fire(card, 'pointerdown', 100, 100);
    fire(window, 'pointermove', 100, 140);
    vi.advanceTimersByTime(HOLD_MS + 50);
    fire(window, 'pointermove', 100, 180);
    fire(window, 'pointerup', 100, 180);
    expect(begin).not.toHaveBeenCalled();
    expect(isTouchOwned()).toBe(false);
  });

  it('held still, then dragged: the card follows and is let go where the finger lifts', () => {
    fire(card, 'pointerdown', 100, 100);
    vi.advanceTimersByTime(HOLD_MS + 10);
    expect(isTouchOwned()).toBe(true); // the canvas no longer pans under it
    fire(window, 'pointermove', 100, 150);
    expect(begin).toHaveBeenCalledWith('c1', 100, 100);
    fire(window, 'pointermove', 120, 170);
    fire(window, 'pointerup', 120, 170);
    expect(moves).toEqual([[100, 150], [120, 170]]);
    expect(ended).toBe(1);
    expect(isTouchOwned()).toBe(false);
  });

  it('a second finger before the hold is a pinch: nothing is picked up', () => {
    fire(card, 'pointerdown', 100, 100, 1);
    fire(card, 'pointerdown', 200, 200, 2);
    vi.advanceTimersByTime(HOLD_MS + 50);
    fire(window, 'pointermove', 100, 160, 1);
    fire(window, 'pointerup', 100, 160, 1);
    fire(window, 'pointerup', 200, 200, 2);
    expect(begin).not.toHaveBeenCalled();
    expect(isTouchOwned()).toBe(false);
  });

  it('held and lifted in place: the card\'s long-press menu, no move', () => {
    const menu = vi.fn();
    card.addEventListener('contextmenu', menu);
    fire(card, 'pointerdown', 100, 100);
    vi.advanceTimersByTime(HOLD_MS + 10);
    fire(window, 'pointerup', 101, 102);
    expect(menu).toHaveBeenCalledTimes(1);
    expect(begin).not.toHaveBeenCalled();
  });

  it('a field keeps its own touch, and a mouse never starts a hold', () => {
    fire(root.querySelector('.field')!, 'pointerdown', 100, 100);
    vi.advanceTimersByTime(HOLD_MS + 10);
    expect(isTouchOwned()).toBe(false);
    fire(window, 'pointerup', 100, 100);
    fire(card, 'pointerdown', 100, 100, 5, 'mouse');
    vi.advanceTimersByTime(HOLD_MS + 10);
    fire(window, 'pointermove', 100, 160, 5, 'mouse');
    fire(window, 'pointerup', 100, 160, 5, 'mouse');
    expect(begin).not.toHaveBeenCalled();
  });
});

describe('a pen is held like a finger (an iPad Pencil)', () => {
  it('held still, then dragged: the card follows', () => {
    fire(card, 'pointerdown', 100, 100, 7, 'pen');
    vi.advanceTimersByTime(HOLD_MS + 10);
    fire(window, 'pointermove', 100, 150, 7, 'pen');
    fire(window, 'pointerup', 100, 150, 7, 'pen');
    expect(begin).toHaveBeenCalledWith('c1', 100, 100);
    expect(ended).toBe(1);
  });
});

describe('React Flow never drags a card by touch (it would take the pan and the pinch)', () => {
  it('a card is handed over not draggable, the same copy each time; a mother is left as it is', () => {
    const c = { id: 'c1', position: { x: 0, y: 0 }, draggable: true, data: {} } as unknown as KrnlRFNode;
    const m = { id: 'm1', position: { x: 0, y: 0 }, draggable: false, data: {} } as unknown as KrnlRFNode;
    expect(forTouch(c).draggable).toBe(false);
    expect(forTouch(c)).toBe(forTouch(c));
    expect(forTouch(m)).toBe(m);
  });
});
