# 002 — Switching sections: charts draw in the first frame; shorter word settle

**Severity:** HIGH · **Commit:** 81316809 · **Status:** done

**Files:** `src/renderer/analytics/useElementSize.ts`; `src/renderer/styles/window-frame.css` (`.kw-sec` block).

**Cause:** `useElementSize` learns its size from a ResizeObserver tick, a frame after mount, so a new chapter's or view's panel slides in empty and its chart pops in mid-slide.

**Target:**
- `useElementSize`: on mount (`useLayoutEffect`), measure the element's content box synchronously from layout sizes (`clientWidth/clientHeight` minus padding; never `getBoundingClientRect`, which the canvas zoom scales) and set it before paint. Keep the observer for later changes.
- Card words: `k-word-in 160ms cubic-bezier(0.23, 1, 0.32, 1)`, stagger 20 ms (20/40/60).
- Panels: keep `k-sec-in 0.24s cubic-bezier(0.23, 1, 0.32, 1)` from 25% and 14px.

**Verify:** switch every tab in both windows at 0.25x speed: the chart is visible in the first frame of the slide; nothing pops in later.
