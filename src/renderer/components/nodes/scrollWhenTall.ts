// A window body that scrolls only while its content is taller than it (#354).
//
// On a 125-150 % screen Chromium gives a scroll box a GPU layer of its own. Inside the
// zoomed Free canvas that layer is drawn at the zoom of the moment and redrawn a beat
// after each zoom step: the window stutters while every other window stays sharp
// (Analytics and Habits, whose bodies scrolled; Health, whose body only clips, did not).
// A body that fits only clips, so it is drawn with its window. Written on the element,
// never through React state: no re-render.

import { useEffect, type RefObject } from 'react';

/** Marks `el` with `data-scroll` while its content is taller than it. With
 *  `setOverflow`, also sets overflow-y itself: `auto` while tall, `clip` otherwise. */
export function useScrollOnlyWhenTall(ref: RefObject<HTMLElement>, setOverflow = false): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const check = (): void => {
      const tall = el.scrollHeight > el.clientHeight + 1;
      if (tall !== el.hasAttribute('data-scroll')) el.toggleAttribute('data-scroll', tall);
      if (setOverflow) {
        const want = tall ? 'auto' : 'clip';
        if (el.style.overflowY !== want) el.style.overflowY = want;
      }
    };
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);
    const mo = new MutationObserver(() => {
      for (const c of Array.from(el.children)) ro.observe(c);
      check();
    });
    mo.observe(el, { childList: true });
    check();
    return () => { ro.disconnect(); mo.disconnect(); };
  }, [ref, setOverflow]);
}
