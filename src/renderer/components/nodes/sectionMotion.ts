// Switching sections in a window with tabs (Analytics' chapters, Health's views):
// the pill under the selected tab slides to the next one, and the new section
// settles in from the side the tab moved to (window-frame.css, .kw-sec and
// .kw-tabs[data-pill]). Both are drawn through registered properties, never a
// compositor animation (Decision 65: no GPU layer in a window).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

function placePill(tabs: HTMLElement | null): void {
  if (!tabs) return;
  const on = tabs.querySelector<HTMLElement>('[aria-selected="true"]');
  if (!on || on.offsetWidth === 0) { tabs.removeAttribute('data-pill'); return; }
  tabs.style.setProperty('--pill-x', `${on.offsetLeft}px`);
  tabs.style.setProperty('--pill-w', `${on.offsetWidth}px`);
  tabs.setAttribute('data-pill', '');
}

/** Moves the pill to `tab` at once, in the press's own frame (the section renders after it). */
export function movePill(tab: HTMLElement): void {
  const tabs = tab.parentElement;
  if (!tabs || tab.offsetWidth === 0) return;
  tabs.style.setProperty('--pill-x', `${tab.offsetLeft}px`);
  tabs.style.setProperty('--pill-w', `${tab.offsetWidth}px`);
  tabs.setAttribute('data-pill', '');
}

/** Keeps the pill under the selected tab of a .kw-tabs row: after every render and when the row
 *  resizes. Returns the ref to put on the row (it may come and go, as in the settings). */
export function useTabPill(): (el: HTMLElement | null) => void {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { placePill(el); });
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => placePill(el));
    ro.observe(el);
    for (const b of Array.from(el.children)) ro.observe(b);
    return () => ro.disconnect();
  }, [el]);
  return setEl;
}

/** 'back' when the section just picked sits left of the one before it, else 'fwd'. */
export function useSectionDir(order: readonly string[], current: string): 'fwd' | 'back' {
  const prev = useRef(current);
  const dir = useRef<'fwd' | 'back'>('fwd');
  if (prev.current !== current) {
    dir.current = order.indexOf(current) < order.indexOf(prev.current) ? 'back' : 'fwd';
    prev.current = current;
  }
  return dir.current;
}

/** Keeps something mounted `ms` after it closes, marked as leaving, so it can animate out. The
 *  switch to leaving happens in the same render as the close, so the thing never unmounts and
 *  mounts again for a frame (that showed as a double flicker of the settings sheet). */
export function useLeaving(open: boolean, ms: number): [mounted: boolean, leaving: boolean] {
  const [prev, setPrev] = useState(open);
  const [leaving, setLeaving] = useState(false);
  if (prev !== open) {
    setPrev(open);
    setLeaving(prev && !open && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches));
  }
  useEffect(() => {
    if (!leaving) return undefined;
    const t = window.setTimeout(() => setLeaving(false), ms);
    return () => window.clearTimeout(t);
  }, [leaving, ms]);
  return [open || leaving, leaving && !open];
}
