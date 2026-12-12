// ResizeObserver-backed measurement hook. Lets chart components draw against
// their actual container size instead of a hard-coded width/height. Returns
// {width, height} of the observed element; SSR-safe (returns {0,0} until the
// first observer tick).
//
// It follows the element: when the ref points at a new element (a window that
// is mounted again, e.g. moved to another Station slot), the new one is
// measured. Watching only the first element left a header measuring 0 forever
// (2026-12-10: the Calendar header kept its wide layout in a narrow slot).

import { useEffect, useRef, useState } from 'react';

export interface ElementSize {
  width: number;
  height: number;
}

export function useElementSize<T extends HTMLElement>(): [
  React.RefObject<T>,
  ElementSize,
] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 });
  const watched = useRef<{ el: T; ro: ResizeObserver } | null>(null);

  // After every render: start watching the element the ref points at now, if it changed.
  useEffect(() => {
    const el = ref.current;
    if (watched.current?.el === el) return;
    watched.current?.ro.disconnect();
    watched.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      // Round so chart math doesn't churn on sub-pixel deltas — the resize
      // observer fires every frame during a window drag otherwise.
      const w = Math.round(width);
      const h = Math.round(height);
      setSize((prev) =>
        prev.width === w && prev.height === h ? prev : { width: w, height: h },
      );
    });
    ro.observe(el);
    watched.current = { el, ro };
  });
  useEffect(() => () => { watched.current?.ro.disconnect(); watched.current = null; }, []);

  return [ref, size];
}
