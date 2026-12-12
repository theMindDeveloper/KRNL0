# 005 — No ease-in, no transition: all

**Severity:** MEDIUM · **Commit:** 81316809 · **Status:** done

**Files:** `src/renderer/styles/chassis.css:2065` (`.dk-nuke-cover-label`: `opacity 200ms ease-in`), `src/renderer/components/Dock/index.tsx:274` (`transition: 'all 0.1s'`).

**Target:** `opacity 160ms cubic-bezier(0.23, 1, 0.32, 1)`; Dock: `transition: 'background-color 100ms ease, color 100ms ease'` (the properties its hover changes).

**Verify:** grep finds no `ease-in` (outside `ease-in-out`) and no `transition: all` in src/renderer.
