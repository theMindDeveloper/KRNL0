// A finger on the Free canvas (phone, iPad: a touch-first screen; Decision 68).
//
// Owner, 2026-12-14: on the phone a finger that meant to move the view moved a
// card instead, and a pinch that started on a card did not zoom. React Flow
// starts a node drag on the touch itself and marks every draggable node
// `nopan`, so the canvas never saw a finger that landed on a card. On a touch
// screen the cards are therefore not draggable for React Flow (CanvasFlow): one
// finger anywhere pans, two fingers anywhere pinch, as in every map. A card is
// moved the KRNL0 way: hold it still (holdToDraw, 450 ms), then drag. A hold
// lifted in place opens the card's long-press menu, as before.

import { holdToDraw, HOLD_SLOP_PX } from '../nodes/CalendarNode/holdToDraw';

// On a touch screen no card is draggable for React Flow: a draggable node takes
// the finger for its own drag and is marked `nopan`, so a pan or a pinch that
// started on a card moved the card or did nothing. One copy per node object, so
// React Flow still sees the same object while the node is unchanged.
const touchCopies = new WeakMap<object, object>();
export function forTouch<N extends { draggable?: boolean }>(n: N): N {
  if (n.draggable === false) return n;
  const hit = touchCopies.get(n) as N | undefined;
  if (hit) return hit;
  const t: N = { ...n, draggable: false };
  touchCopies.set(n, t);
  return t;
}

/** A card picked up by a held finger. */
export interface TouchCardDrag {
  move(clientX: number, clientY: number): void;
  /** Let go: the card stays where it is now. */
  end(): void;
}

export interface TouchCardHoldOptions {
  /** The card a held finger on `target` may pick up, or null (a window, nothing). */
  cardAt(target: Element): string | null;
  /** The card is picked up (the finger moved after the hold). Null: it cannot move now. */
  begin(id: string, clientX: number, clientY: number): TouchCardDrag | null;
  /** The hold fired (shown at once: a phone may have no buzz). */
  held?(id: string): void;
}

/** Presses that keep their own touch: fields, wire dots, anything marked `nodrag`. */
const OWN_TOUCH = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], .nodrag, .react-flow__handle, .xterm';

/**
 * Listens on the canvas for a finger or a pen (an iPad's Pencil). Returns the
 * uninstall. Installed only on a touch-first screen, where React Flow drags no
 * card: a mouse there (an iPad's trackpad) does not move cards.
 */
export function installTouchCardHold(root: HTMLElement, opts: TouchCardHoldOptions): () => void {
  const fingers = new Set<number>();
  let giveUp: (() => void) | null = null;
  // After the hold: the finger, where it was held, and the drag once it moves.
  let held: { pointerId: number; id: string; target: Element; x: number; y: number; drag: TouchCardDrag | null; moved: boolean } | null = null;

  const stopWaiting = (): void => { giveUp?.(); giveUp = null; };

  const onDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    fingers.add(e.pointerId);
    // A second finger is a pinch, never a pick-up.
    if (fingers.size > 1) { stopWaiting(); return; }
    const target = e.target;
    if (!(target instanceof Element) || target.closest(OWN_TOUCH)) return;
    const id = opts.cardAt(target);
    if (!id) return;
    const pointerId = e.pointerId;
    giveUp = holdToDraw({ pointerId, clientX: e.clientX, clientY: e.clientY }, (at) => {
      giveUp = null;
      held = { pointerId, id, target, x: at.clientX, y: at.clientY, drag: null, moved: false };
      opts.held?.(id);
    });
  };

  const onMove = (e: PointerEvent): void => {
    const h = held;
    if (!h || e.pointerId !== h.pointerId) return;
    if (!h.moved) {
      if (Math.hypot(e.clientX - h.x, e.clientY - h.y) <= HOLD_SLOP_PX) return;
      h.moved = true;
      h.drag = opts.begin(h.id, h.x, h.y);
    }
    h.drag?.move(e.clientX, e.clientY);
  };

  const onUp = (e: PointerEvent): void => {
    fingers.delete(e.pointerId);
    const h = held;
    if (!h || e.pointerId !== h.pointerId) return;
    held = null;
    if (h.moved) { h.drag?.end(); return; }
    // Held and lifted in place: the card's own long-press menu (Decision 56),
    // at the finger. (holdToDraw drops the click the phone sends after it.)
    if (e.type === 'pointerup' && h.target.isConnected) {
      h.target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: h.x, clientY: h.y, button: 2, buttons: 2 }));
    }
  };

  // Capture: before React Flow and the windows' own handlers see the press.
  root.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onUp, true);
  return () => {
    stopWaiting();
    if (held?.moved) held.drag?.end();
    held = null;
    fingers.clear();
    root.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onUp, true);
  };
}
