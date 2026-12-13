// A card opened at the click near the window's edge is moved back inside it,
// and again when it grows (owner, 2026-12-13: the session card was cut off at
// the bottom). Only left / top are written, so a canvas popup's follow
// transform (followAnchor) is left alone.

import { useLayoutEffect, type RefObject } from 'react';

const MARGIN = 8;

/** The corner that keeps a box of this size inside the view, as near the wanted one as it can be. */
export function insideView(at: { x: number; y: number }, box: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number } {
  const fit = (want: number, size: number, room: number): number => Math.max(MARGIN, Math.min(want, room - size - MARGIN));
  return { left: fit(at.x, box.width, view.width), top: fit(at.y, box.height, view.height) };
}

/** Keep the popup in `ref`, wanted at (x, y), inside the window. `at` is null while it is closed. */
export function useKeepInView(ref: RefObject<HTMLElement>, at: { x: number; y: number } | null): void {
  const x = at?.x;
  const y = at?.y;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || x === undefined || y === undefined) return;
    const place = (): void => {
      const p = insideView({ x, y }, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
      el.style.left = `${p.left}px`;
      el.style.top = `${p.top}px`;
    };
    place();
    window.addEventListener('resize', place);
    const grown = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    grown?.observe(el);
    return () => { window.removeEventListener('resize', place); grown?.disconnect(); };
  }, [ref, x, y]);
}
