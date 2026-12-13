// @vitest-environment jsdom
/** Window swap by drag — the drop target lights up with "Swap here" and every mark clears. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import type React from 'react';
import { markDropTarget, leaveDropTarget, endMotherDrag, beginHold } from '../../../src/renderer/components/nodes/MotherFrame/motherDrag';
import { useBoardStore } from '../../../src/renderer/store/boardStore';

vi.mock('../../../src/renderer/store/eventLog', async (orig) => ({
  ...(await orig<typeof import('../../../src/renderer/store/eventLog')>()),
  saveBoard: vi.fn(async () => undefined),
}));

const press = (x: number, y: number): React.PointerEvent =>
  ({ button: 0, clientX: x, clientY: y, preventDefault: () => {}, stopPropagation: () => {} }) as unknown as React.PointerEvent;
const move = (x: number, y: number): void => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y })); };
const up = (): void => { window.dispatchEvent(new MouseEvent('pointerup')); };

describe('holding a window to swap it', () => {
  afterEach(() => { endMotherDrag(); document.body.innerHTML = ''; vi.restoreAllMocks(); });

  it('a plain click does not pick the window up', () => {
    const a = frameEl('mother-pomo');
    beginHold(press(10, 10), 'mother-pomo');
    move(11, 11); // under the pick-up distance
    up();
    expect(document.querySelector('.krnl-swap-ghost')).toBeNull();
    expect(a.dataset.motherDragging).toBeUndefined();
  });

  it('press and move picks it up; dropping on another window swaps them', () => {
    const swap = vi.fn();
    useBoardStore.setState({ swapMotherSlots: swap, board: null });
    const a = frameEl('mother-pomo');
    const b = frameEl('mother-todo');
    const target = b.firstElementChild as HTMLElement;
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => target });
    beginHold(press(10, 10), 'mother-pomo');
    move(40, 30);
    expect(document.querySelector('.krnl-carry-shield')).not.toBeNull(); // windows underneath get no hover
    expect(document.querySelector('.krnl-swap-ghost')).not.toBeNull(); // you are holding it
    expect(a.dataset.motherDragging).toBe('true'); // its slot is an empty outline
    expect(b.dataset.dropTarget).toBe('true'); // "Swap here"
    up();
    expect(swap).toHaveBeenCalledWith('mother-pomo', 'mother-todo');
    expect(a.dataset.motherDragging).toBeUndefined();
    expect(b.dataset.dropTarget).toBeUndefined();
    expect(document.querySelector('.krnl-carry-shield')).toBeNull();
    expect(document.querySelector('.krnl-swap-mark')).toBeNull();
  });
});

describe('holding a window beside, under or above another (Free canvas)', () => {
  afterEach(() => { endMotherDrag(); document.body.innerHTML = ''; vi.restoreAllMocks(); });

  const setup = () => {
    const swap = vi.fn();
    const dock = vi.fn();
    useBoardStore.setState({ swapMotherSlots: swap, dockMother: dock, board: null });
    const viewport = document.createElement('div');
    viewport.className = 'react-flow__viewport';
    document.body.appendChild(viewport);
    frameEl('mother-pomo', viewport);
    const b = frameEl('mother-health', viewport);
    // A tall window (Health: 540 x 700) at 100, 100.
    b.getBoundingClientRect = () => ({ left: 100, top: 100, width: 540, height: 700, right: 640, bottom: 800, x: 100, y: 100, toJSON: () => ({}) }) as DOMRect;
    const inside = b.firstElementChild as HTMLElement;
    // Only inside its box is the window under the pointer.
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: (x: number, y: number) => (x >= 100 && x <= 640 && y >= 100 && y <= 800 ? inside : document.body) });
    return { swap, dock, b };
  };
  const label = (): string | null | undefined => document.querySelector('.krnl-swap-label')?.textContent;

  it('the space under its real bottom says "Put under"; letting go there docks it under', () => {
    const { swap, dock, b } = setup();
    beginHold(press(10, 10), 'mother-pomo');
    move(300, 850); // 50 px under the tall window's bottom
    expect(b.dataset.dropTarget).toBe('bottom');
    expect(label()).toBe('Put under');
    // The outline is where it will land: under the window's real bottom, a gap below.
    const mark = document.querySelector<HTMLElement>('.krnl-swap-mark')!;
    expect(parseFloat(mark.style.top)).toBeGreaterThanOrEqual(800);
    up();
    expect(dock).toHaveBeenCalledWith('mother-pomo', 'mother-health', 'bottom');
    expect(swap).not.toHaveBeenCalled();
    expect(document.querySelector('.krnl-swap-mark')).toBeNull();
  });

  it('the space above it says "Put above"', () => {
    const { dock, b } = setup();
    beginHold(press(10, 10), 'mother-pomo');
    move(300, 60);
    expect(b.dataset.dropTarget).toBe('top');
    expect(label()).toBe('Put above');
    up();
    expect(dock).toHaveBeenCalledWith('mother-pomo', 'mother-health', 'top');
  });

  it('inside the window its lower half is no "under": the middle swaps, a side band goes beside', () => {
    const { swap, dock, b } = setup();
    beginHold(press(10, 10), 'mother-pomo');
    move(370, 780); // inside, near its bottom edge
    expect(b.dataset.dropTarget).toBe('true');
    expect(label()).toBe('Swap here');
    move(110, 450); // its left band
    expect(b.dataset.dropTarget).toBe('left');
    expect(label()).toBe('Put on the left');
    move(370, 450);
    up();
    expect(swap).toHaveBeenCalledWith('mother-pomo', 'mother-health');
    expect(dock).not.toHaveBeenCalled();
  });
});

function frameEl(id: string, parent: HTMLElement = document.body): HTMLElement {
  const el = document.createElement('div');
  el.className = 'mother-frame';
  el.setAttribute('data-tour', id);
  el.appendChild(document.createElement('span'));
  parent.appendChild(el);
  return el;
}

const frame = (id: string): HTMLElement => {
  const el = document.createElement('div');
  el.className = 'mother-frame';
  el.setAttribute('data-tour', id);
  el.appendChild(document.createElement('span'));
  document.body.appendChild(el);
  return el;
};

describe('window drag marks', () => {
  afterEach(() => { endMotherDrag(); document.body.innerHTML = ''; });

  it('the highlight is drawn above the page, never inside the window', () => {
    const a = frame('mother-pomo');
    markDropTarget(a);
    expect(a.children).toHaveLength(1); // only its own content
    expect(document.querySelector('body > .krnl-swap-mark > .krnl-swap-mark__ring')).not.toBeNull();
  });

  it('the window under the pointer shows "Swap here"; moving to another moves the mark', () => {
    const a = frame('mother-pomo');
    const b = frame('mother-todo');
    markDropTarget(a);
    expect(a.dataset.dropTarget).toBe('true');
    expect(document.querySelector('.krnl-swap-label')?.textContent).toBe('Swap here');
    markDropTarget(b);
    expect(a.dataset.dropTarget).toBeUndefined();
    expect(document.querySelectorAll('.krnl-swap-label')).toHaveLength(1);
    expect(b.dataset.dropTarget).toBe('true');
  });

  it('moving onto a child keeps the mark; leaving the window clears it', () => {
    const a = frame('mother-pomo');
    markDropTarget(a);
    leaveDropTarget(a, a.firstElementChild);
    expect(a.dataset.dropTarget).toBe('true');
    leaveDropTarget(a, document.body);
    expect(a.dataset.dropTarget).toBeUndefined();
  });

  it('the picked-up window is never its own target, and ending the drag clears everything', () => {
    const a = frame('mother-pomo');
    const b = frame('mother-todo');
    a.dataset.motherDragging = 'true';
    markDropTarget(a);
    expect(a.dataset.dropTarget).toBeUndefined();
    markDropTarget(b);
    endMotherDrag();
    expect(a.dataset.motherDragging).toBeUndefined();
    expect(b.dataset.dropTarget).toBeUndefined();
    expect(document.querySelector('.krnl-swap-label')).toBeNull();
  });
});
