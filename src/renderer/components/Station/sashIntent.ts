// The line between two windows in My layout (split-layout.md F15).
//
// Owner, 2026-12-09: "I hate this white line that appears whenever you swipe
// your mouse between two nodes … and the mouse cursor changes all the time".
// No edit mode: the gap stays a live handle. Passing over it shows nothing;
// resting on it for SASH_HOVER_MS shows a faint line and the resize cursor
// (VS Code's sash works the same way); pressing shows both at once, and the
// resize cursor stays on the whole page while the line is dragged.

import type { PointerEvent as ReactPointerEvent } from 'react';

/** How long the pointer rests on the gap before the line and cursor show. */
export const SASH_HOVER_MS = 280;

const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

function clear(el: HTMLElement): void {
  const t = timers.get(el);
  if (t !== undefined) clearTimeout(t);
  timers.delete(el);
}

/** Pointer handlers for one divider; `dir` is its split's direction. */
export function sashHandlers(dir: 'row' | 'column') {
  return {
    onPointerEnter: (e: ReactPointerEvent<HTMLElement>): void => {
      const el = e.currentTarget;
      if (document.body.dataset.motherDrag) return; // carrying a window over it
      clear(el);
      timers.set(el, setTimeout(() => { el.dataset.sashReady = 'true'; timers.delete(el); }, SASH_HOVER_MS));
    },
    onPointerLeave: (e: ReactPointerEvent<HTMLElement>): void => {
      const el = e.currentTarget;
      clear(el);
      if (document.documentElement.dataset.sashDrag) return; // still dragging it
      delete el.dataset.sashReady;
    },
    onPointerDown: (e: ReactPointerEvent<HTMLElement>): void => {
      if (e.button !== 0) return;
      const el = e.currentTarget;
      clear(el);
      el.dataset.sashReady = 'true';
      document.documentElement.dataset.sashDrag = dir;
      const end = (): void => {
        delete document.documentElement.dataset.sashDrag;
        if (!el.matches(':hover')) delete el.dataset.sashReady;
        window.removeEventListener('pointerup', end, true);
        window.removeEventListener('pointercancel', end, true);
      };
      window.addEventListener('pointerup', end, true);
      window.addEventListener('pointercancel', end, true);
    },
  };
}
