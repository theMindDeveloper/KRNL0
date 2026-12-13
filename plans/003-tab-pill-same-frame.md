# 003 — The tab pill moves in the click's own frame

**Severity:** HIGH · **Commit:** 81316809 · **Status:** done

**Files:** `src/renderer/components/nodes/sectionMotion.ts`; tab buttons in `AnalyticsNode/index.tsx` and `HealthNode/index.tsx`.

**Now:** the pill moves after the store update and React's render of the new section.

**Target:** export `movePill(tab: HTMLElement)` that sets `--pill-x`/`--pill-w` on `tab.parentElement` from `offsetLeft/offsetWidth` and sets `data-pill`; call it first in each tab's `onClick`. The existing layout effect keeps it right after the render.

**Verify:** click tabs quickly; the pill starts moving with the press, before the content changes.
