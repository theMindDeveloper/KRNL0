// Decision 70 — moving a window in My layout with the keyboard (split-layout
// F13), for anyone who does not drag. On a window's grip:
//
//   Enter or Space   pick the window up
//   Tab / Shift+Tab  the window to drop on, then the screen's own edges
//   ← → ↑ ↓          that side of it (beside it, or a full-height / full-width edge)
//   Space or M       its middle: swap the two
//   Enter            drop it there          Escape  put it back
//
// The same see-through box as dragging shows the spot, and a screen reader
// hears its label ("Beside the clock, left").

import { changeSplit } from '../../store/splitLayout';
import { isWindow, moveBeside, moveToEdge, swapWindows, windowName, type LayoutWindow, type Side } from '../../../shared/splitLayout';
import { keyDrop, type Drop, type KeyChoice, type Rect } from './dropZones';
import { previewEl, showPreview } from './dropPreview';

const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
};

const ARROWS: Record<string, Side> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'top', ArrowDown: 'bottom' };

let moving = false;

/** Applies a drop to the layout (the same as letting go with the mouse). */
export function applyDrop(carried: LayoutWindow, d: Drop): void {
  changeSplit((l) => (d.kind === 'edge' ? moveToEdge(l, carried, d.side) : d.kind === 'swap' ? swapWindows(l, carried, d.target) : moveBeside(l, carried, d.target, d.side)));
}

/** Starts a keyboard move from a window's grip. False when the grip is not in My layout. */
export function beginKeyboardMove(handle: HTMLElement): boolean {
  if (moving) return false;
  const area = handle.closest<HTMLElement>('[data-split-area]');
  const carried = handle.closest<HTMLElement>('[data-split-window]')?.dataset.splitWindow;
  if (!area || !isWindow(carried)) return false;
  const windows: Array<{ window: LayoutWindow; rect: Rect }> = [];
  area.querySelectorAll<HTMLElement>('[data-split-window]').forEach((el) => {
    const w = el.dataset.splitWindow;
    if (isWindow(w)) windows.push({ window: w, rect: rectOf(el) });
  });
  const targets: Array<LayoutWindow | 'screen'> = [...windows.map((w) => w.window).filter((w) => w !== carried), 'screen'];
  const areaRect = rectOf(area);
  moving = true;

  let idx = 0;
  let choice: KeyChoice = targets[0] === 'screen' ? 'left' : 'middle';
  const box = previewEl();
  document.body.appendChild(box);
  const live = document.createElement('div');
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'assertive');
  live.className = 'krnl-sr-only';
  Object.assign(live.style, { position: 'fixed', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' });
  document.body.appendChild(live);
  handle.setAttribute('aria-pressed', 'true');

  const current = (): Drop | null => keyDrop(areaRect, windows, targets[idx]!, choice);
  const show = (): void => {
    const text = showPreview(box, current());
    live.textContent = text ? `${text}. Enter to drop, Escape to cancel.` : '';
  };
  live.textContent = `${windowName(carried)} picked up. Tab picks a window, arrow keys its side, Space its middle.`;
  show();

  const end = (drop: Drop | null): void => {
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('pointerdown', onPointer, true);
    box.remove();
    handle.removeAttribute('aria-pressed');
    moving = false;
    if (drop) applyDrop(carried, drop);
    // Keep the focus on the moved window's grip (it may have been drawn again).
    requestAnimationFrame(() => {
      const again = document.querySelector<HTMLElement>(`[data-split-window="${carried}"] .station-drag-handle`);
      (again ?? handle).focus();
      live.textContent = drop ? `${windowName(carried)} moved.` : `${windowName(carried)} put back.`;
      setTimeout(() => live.remove(), 1500);
    });
  };

  function onKey(e: KeyboardEvent): void {
    const side = ARROWS[e.key];
    let handled = true;
    if (e.key === 'Escape') end(null);
    else if (e.key === 'Enter') end(current());
    else if (e.key === 'Tab') {
      idx = (idx + (e.shiftKey ? targets.length - 1 : 1)) % targets.length;
      choice = targets[idx] === 'screen' ? 'left' : 'middle';
      show();
    } else if (side) { choice = side; show(); }
    else if ((e.key === ' ' || e.key.toLowerCase() === 'm') && targets[idx] !== 'screen') { choice = 'middle'; show(); }
    else handled = false;
    if (handled) { e.preventDefault(); e.stopPropagation(); }
  }
  // A click anywhere puts it back (the mouse took over).
  function onPointer(): void { end(null); }

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('pointerdown', onPointer, true);
  return true;
}
