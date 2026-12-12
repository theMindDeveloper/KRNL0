# 001 — Opening a card: 280 ms, content by ~350 ms, close in 200 ms

**Severity:** HIGH · **Commit:** 81316809 · **Status:** done

**Files:** `src/renderer/components/nodes/AnalyticsNode/analytics.css` (`.an-sheet*`, `.an-sheet-back`), `AnalyticsNode/kit.tsx` (CardSheet close and settle timers), `HealthNode/health.css` (`.hw-xo*`), `HealthNode/index.tsx` (`closeOver` 460 ms timer, settle 520 ms timer).

**Now:** clip `.46s cubic-bezier(.23,1,.32,1)`; body items `--m-in .34s` delayed `.16s/.21s/.26s/.31s/.36s` (content settled ~0.7 s); last fade `--m-fade .16s ease-in .3s`; close removes the sheet after 460 ms.

**Target (window rule: animate only registered `--m-*` properties and clip-path, Decision 65):**
- Open: `clip-path 280ms cubic-bezier(0.32, 0.72, 0, 1)`; colour `--m-fade 100ms linear`.
- Head: `--m-fade 200ms cubic-bezier(0.23, 1, 0.32, 1) 60ms`.
- Body items: `--m-in 200ms cubic-bezier(0.23, 1, 0.32, 1)`, delays 60/90/120/150/180 ms.
- Close (exit faster than enter): clip `200ms cubic-bezier(0.23, 1, 0.32, 1)`; words `--m-fade 80ms ease-out`; final colour fade `--m-fade 100ms cubic-bezier(0.23, 1, 0.32, 1) 120ms` (never ease-in); unmount at 220 ms; settle (`data-settled`) at 300 ms.

**Verify:** open and close a card in both windows at 0.25x speed (DevTools Animations); the colour must cover before the words; the card must show through at the end of close with no half-cut header.
