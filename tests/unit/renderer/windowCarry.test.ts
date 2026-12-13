// @vitest-environment jsdom
/**
 * Owner, 2026-12-12, three reports on the Free canvas:
 * - "resizing of canvas on tonal theme is bugged": the corner grip's two lines
 *   sat outside the window's 30 px curve and the corner cut them into a stray arc;
 * - "swapping the order of nodes is pretty laggy": letting go blocked the page
 *   for about 200 ms before anything moved;
 * - the carried window looked "just like an image being dragged";
 * and on Health: the watch came about a second after the window the first time.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import type React from 'react';

const saveBoard = vi.fn(async () => undefined);
vi.mock('../../../src/renderer/store/eventLog', async (orig) => ({
  ...(await orig<typeof import('../../../src/renderer/store/eventLog')>()),
  saveBoard: (...a: unknown[]) => saveBoard(...(a as [])),
}));

import { beginHold, endMotherDrag, markDropTarget } from '../../../src/renderer/components/nodes/MotherFrame/motherDrag';
import { useBoardStore } from '../../../src/renderer/store/boardStore';
import { warmRenders } from '../../../src/renderer/components/nodes/HealthNode/airRenders';

const read = (p: string) => readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const press = (x: number, y: number): React.PointerEvent =>
  ({ button: 0, clientX: x, clientY: y, preventDefault: () => {}, stopPropagation: () => {} }) as unknown as React.PointerEvent;
const move = (x: number, y: number): void => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y })); };
const up = (): void => { window.dispatchEvent(new MouseEvent('pointerup')); };
function frameEl(id: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'mother-frame';
  el.setAttribute('data-tour', id);
  el.appendChild(document.createElement('span'));
  document.body.appendChild(el);
  return el;
}

describe('the resize grip sits inside the window corner', () => {
  const css = read('src/renderer/styles/window-frame.css');
  const tsx = readFileSync('src/renderer/components/nodes/MotherFrame/index.tsx', 'utf8');

  it('is the window\'s own corner, drawn from the theme radius', () => {
    expect(tsx).toMatch(/className="mother-resize__grip"/);
    expect(css).toMatch(/\.mother-resize__grip \{\s*--grip-r: var\(--k-mother-radius, 8px\);/);
    expect(css).toMatch(/border-bottom-right-radius: var\(--grip-curve\)/);
    expect(css).toMatch(/\[data-dock="cinema"\] \.mother-resize__grip \{ --grip-r: 0px/);
  });

  it('its place is in the stylesheet (a theme can move it), not inline', () => {
    const at = tsx.indexOf('mother-resize--xy');
    expect(tsx.slice(at, tsx.indexOf('mother-resize__grip', at) + 60)).not.toMatch(/style=\{\{/);
  });
});

describe('carrying a window onto another', () => {
  afterEach(() => { endMotherDrag(); document.body.innerHTML = ''; vi.useRealTimers(); saveBoard.mockClear(); });

  it('letting go swaps at once and saves only after the windows have landed', () => {
    vi.useFakeTimers();
    const swap = vi.fn();
    useBoardStore.setState({ swapMotherSlots: swap, board: { nodes: [] } as never });
    const a = frameEl('mother-pomo');
    const b = frameEl('mother-todo');
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => b.firstElementChild });
    beginHold(press(10, 10), 'mother-pomo');
    move(40, 30);
    up();
    expect(swap).toHaveBeenCalledWith('mother-pomo', 'mother-todo');
    expect(saveBoard).not.toHaveBeenCalled(); // not on the frame you let go
    vi.advanceTimersByTime(600);
    expect(saveBoard).toHaveBeenCalledTimes(1);
    expect(a.style.visibility).toBe(''); // never left hidden
    expect(document.querySelector('.krnl-swap-ghost')).toBeNull();
  });

  it('the held copy keeps the window shape: no square backing, a lift shadow under it', () => {
    frameEl('mother-pomo');
    beginHold(press(10, 10), 'mother-pomo');
    move(40, 30);
    const ghost = document.querySelector<HTMLElement>('.krnl-swap-ghost')!;
    expect(ghost.style.background).toBe('');
    expect(ghost.style.borderRadius).toBe('');
    expect(ghost.style.overflow).toBe('');
    expect(ghost.querySelector(':scope > .krnl-swap-ghost__lift')).not.toBeNull();
    expect(ghost.querySelector(':scope > .krnl-swap-ghost__win')).not.toBeNull();
    up();
  });

  it('"Swap here" is a sentence-case pill that eases in through --m-in (no layer in the window)', () => {
    const t = frameEl('mother-todo');
    markDropTarget(t);
    expect(document.querySelector('body > .krnl-swap-label')?.textContent).toBe('Swap here');
    expect(t.querySelector('.krnl-swap-label')).toBeNull(); // the window itself is not repainted
    const css = read('src/renderer/styles/chassis.css');
    expect(css).not.toMatch(/\.mother-frame\[data-drop-target/);
    const rule = css.slice(css.indexOf('.krnl-swap-label {'), css.indexOf('}', css.indexOf('.krnl-swap-label {')));
    expect(rule).not.toMatch(/text-transform:\s*uppercase/);
    const pop = css.slice(css.indexOf('@keyframes krnl-swap-pop'), css.indexOf('}', css.indexOf('@keyframes krnl-swap-pop')) + 2);
    expect(pop).toMatch(/--m-in/);
    expect(pop).not.toMatch(/(^|[{;\s])(opacity|transform)\s*:/);
  });

  it('the empty slot is a plain colour, never a faded window (the zoom blur)', () => {
    const css = read('src/renderer/styles/chassis.css');
    const at = css.indexOf(".mother-frame[data-mother-dragging='true'] {");
    const rule = css.slice(at, css.indexOf('}', at));
    expect(rule).not.toMatch(/opacity/);
    expect(css).not.toMatch(/data-mother-dragging='true'\][^{]*\{[^}]*transition/);
  });
});

describe('the watch renders are ready before the watch is shown', () => {
  it('each picture is fetched and decoded once', () => {
    const made: string[] = [];
    const Real = globalThis.Image;
    class FakeImage { decoding = ''; set src(v: string) { made.push(v); } decode() { return Promise.resolve(); } }
    (globalThis as unknown as { Image: unknown }).Image = FakeImage;
    try {
      warmRenders(['/a.webp', '/b.webp']);
      warmRenders(['/a.webp']);
    } finally { (globalThis as unknown as { Image: unknown }).Image = Real; }
    expect(made).toEqual(['/a.webp', '/b.webp']);
  });

  it('the Now strip watch and the still render warm their pictures when the window code loads', () => {
    for (const f of ['AirHead.tsx', 'AirStill.tsx']) {
      const src = readFileSync(`src/renderer/components/nodes/HealthNode/${f}`, 'utf8');
      expect(src, f).toMatch(/^warmRenders\(/m);
      expect(src, f).toMatch(/decoding="sync"/);
    }
  });
});
