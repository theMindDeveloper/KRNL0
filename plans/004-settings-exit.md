# 004 — Settings close with a 150 ms exit

**Severity:** MEDIUM · **Commit:** 81316809 · **Status:** done

**Files:** `sectionMotion.ts` (new `useLeaving(open, ms)` hook), `window-frame.css` (`.kw-sheet[data-leaving]`), `AnalyticsNode/index.tsx` + `AnalyticsSettings.tsx`, `HealthNode/index.tsx`.

**Now:** opening animates 220 ms; closing unmounts at once.

**Target:** `useLeaving` keeps the sheet mounted 150 ms after it closes with `data-leaving`; `@keyframes k-sheet-out { to { --m-in: 0; } }`, `animation: k-sheet-out 150ms cubic-bezier(0.23, 1, 0.32, 1) forwards`, `pointer-events: none`. Reduced motion: no exit.

**Verify:** open and close settings fast, repeatedly; no stuck sheet, header controls fade back in.
