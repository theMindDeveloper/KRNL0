// What is open over the Health window's body (a card's details, the breather).
//
// The open card lives in a small store, read only here: a click re-renders this
// layer and nothing else (before, the whole window with every chart rendered
// twice before the card began to grow: once to mount it, once two frames later
// to start the growth). The growth starts in the frame of the click: the card's
// box is set with transitions off, the style is flushed, and the `open` class
// goes on at once. Guarded by tests/unit/renderer/statCardOpen.test.tsx.

import { useEffect, useLayoutEffect, useSyncExternalStore, type MutableRefObject, type RefObject } from 'react';
import { OverStore } from '../overStore';

export { OverStore };

/** How long the open card takes to grow (health.css .hw-xo.open). */
export const OVER_OPEN_MS = 220;

/** Starts the growth of an open layer from the box in its --from now, in this frame. */
export function growNow(el: HTMLElement): void {
  el.classList.remove('open');
  el.removeAttribute('data-settled');
  el.style.transition = 'none';
  void el.offsetWidth; // the start (the card's box) is computed before the class changes
  el.style.transition = '';
  el.classList.add('open');
}

export function OverLayer<T extends object>({ store, overRef, openFrom, onClose, render }: {
  store: OverStore<T>;
  overRef: RefObject<HTMLElement>;
  openFrom: MutableRefObject<HTMLElement | null>;
  onClose: () => void;
  render: (open: T) => JSX.Element | null;
}): JSX.Element | null {
  const open = useSyncExternalStore(store.subscribe, store.get);
  // a new card (or the breather) grows from where it sits, starting now
  useLayoutEffect(() => {
    const el = overRef.current;
    if (!open || !el) return undefined;
    growNow(el);
    // at rest an opened card has no clip: a clipped picture on a zoomed canvas can go soft (see health.css)
    const t = window.setTimeout(() => { if (el.classList.contains('open')) el.setAttribute('data-settled', ''); }, OVER_OPEN_MS + 20);
    return () => window.clearTimeout(t);
  }, [open, overRef]);
  // Esc, or a click anywhere outside the open card, closes it
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const onDown = (e: PointerEvent): void => {
      const t = e.target as Node | null;
      if (!t || overRef.current?.contains(t)) return;
      if (openFrom.current && openFrom.current.contains(t)) return; // its own card toggles it
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', onDown, true); };
  }, [open, onClose, overRef, openFrom]);
  return open ? render(open) : null;
}
