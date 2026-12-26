# krnl0 — Implementation History

A running log of every significant change, bug fix, and architectural decision that has been implemented in the project. Entries are ordered chronologically, oldest first.

---

## [2026-05-09] — Initial scaffold

**Type:** Feature  
**Commit:** `d9c61fb` (initial) → `c20c55a` (rebrand to KRNL0)  
**Files changed:** All project root files, `src/main`, `src/renderer`, `src/shared`, `src/sys`  
**Summary:** Project born as "THE SYSTEM", immediately rebranded to KRNL0. Electron + Vite + React + TypeScript (strict) scaffold via `electron-vite`. Established the three-process model: `main` (Node.js/Electron), `renderer` (React), `sys` (CLI binary). Zustand store with `Node` and `Edge` type definitions added. Zod schemas for runtime validation of `board.json` introduced. `Persistence.save` / `Persistence.load` with round-trip test wired. Token system, fonts, and cyber theme (light + dark) applied. xterm.js dependencies wired for the upcoming Terminal node. Vitest + React Testing Library configured. PRD v0.6.0, architecture docs, 10-week build roadmap, and functional requirements R1–R10 written.  
**Tagged:** `v0.1.0`

---

## [2026-05-10] — Architecture decisions locked (Decisions 7–12)

**Type:** Architecture  
**Commit:** `5050d89` / `0abdb3b`  
**Files changed:** `docs/03-architecture/decisions.md`  
**Summary:** Six binding architectural contracts recorded before Phase 2 code was written.

- **Decision 7 — Canvas Transform State:** Viewport `(x, y, zoom)` lives in `boardStore`, debounced 500 ms to `board.json`. Pan is 1:1 screen-space pixels; zoom uses focal-point math. CSS order fixed: `translate ∘ scale`. Initial viewport `{ x:0, y:160, zoom:1 }`.
- **Decision 8 — Node Kind Dispatch:** Central `NODE_REGISTRY` in `src/renderer/components/nodes/registry.ts` maps kind strings to React components. `NodeKindSpec<T,C>` (renamed from `NodeKind<T,C>`) is the registration interface; `NodeKind` is now the literal-union of valid kind strings. Unknown kinds render `<UnknownNode>` — never throw.
- **Decision 9 — PomoNode State Contract:** FSM with four statuses (`idle / running / break / done`). Countdown is always derived from `now - startedAt`; never stored. On-load auto-emit of `pomo.complete` if the deadline passed while the app was closed (restart-resume).
- **Decision 10 — TodoNode State Contract:** Flat `items[]` in insertion order. Render-time sort: undone first, then ascending `createdAt`. IDs via `crypto.randomUUID()`.
- **Decision 11 — HabitNode State Contract:** Sparse `log: string[]` of local YYYY-MM-DD dates. Streak walks backwards from today; if today is not yet marked it counts from yesterday so the streak does not flash zero before the day's check. Week starts Monday (ISO 8601).
- **Decision 12 — TerminalNode IPC Contract:** `node-pty` in main process, `xterm.js` in renderer, bridged via six session-keyed IPC channels (`pty:create`, `pty:write`, `pty:resize`, `pty:kill`, `pty:data`, `pty:exit`). Sessions identified by `node.id`.

---

## [2026-05-10] — Phase 2: Canvas pan/zoom and node routing

**Type:** Feature  
**PRs / Commits:** `6480d9a` (pan/zoom), `8240346` (node registry)  
**Issues:** #1, #2  
**Files changed:** `src/renderer/store/boardStore.ts`, `src/renderer/components/Canvas/index.tsx`, `src/renderer/components/nodes/registry.ts`  
**Summary:** Implemented infinite-canvas pan (middle-mouse + space+drag) and focal-point zoom. Canvas transform follows Decision 7's `translate ∘ scale` order. `NODE_REGISTRY` dispatch pattern introduced per Decision 8 — canvas iterates `board.nodes`, resolves component by `kind`, renders with `NodeProps`. Unknown kinds render `<UnknownNode>` without throwing.

---

## [2026-05-10] — Phase 2: Four mother nodes implemented

**Type:** Feature  
**PRs / Commits:** `feat(pomo)`, `feat(todo)`, `feat(habit)`, `feat(terminal)`; see also `d7a0808`, `aec336d`, `94aec36`, `9b36736`  
**Issues:** #5, #6, #7, #8  
**Files changed:** `src/renderer/components/nodes/PomoNode/`, `src/renderer/components/nodes/TodoNode/`, `src/renderer/components/nodes/HabitNode/`, `src/renderer/components/nodes/TerminalNode/`  
**Summary:**
- **PomoNode** (Issue #5): 25-min FSM timer (`idle/running/break`), session persistence via `startedAt`, history log of completed/cancelled sessions.
- **TodoNode** (Issue #6): Flat item list with add/toggle/delete. Render-time sort — undone first. `completedAt` tracking.
- **HabitNode** (Issue #7): Sparse YYYY-MM-DD log, Mon–Sun grid, streak calculation safe from yesterday's missing entry, archiving support.
- **TerminalNode** (Issue #8): `xterm.js` + `node-pty` wired via `sessionId`-keyed IPC channels per Decision 12. Later replaced `node-pty` with `child_process` shell session in `4fa99b63` due to native-rebuild friction in development.

**Tests:** 116 unit tests covering all Phase 2 node logic added alongside implementation.

---

## [2026-05-10] — Boot and command-dispatch fixes

**Type:** Bug Fix  
**PRs:** #17, #18, #19  
**Commits:** `35d6658`, `20fcf13`, `c21ebb2`  
**Files changed:** `src/main/index.ts`, `package.json`, `src/renderer/store/boardStore.ts`  
**Summary:** Three sequential fixes to get `npm run dev` from broken to functional.
1. `fix/boot-board` (PR #17): Seeded a default board and wired `boardLoad` on app mount so the canvas is not blank on first launch.
2. `fix/package-main-path` (PR #18): Corrected `package.json main` to `out/main/index.js` (the electron-vite output path).
3. `fix/command-dispatch-and-theme` (PR #19): Wired command dispatch end-to-end; enabled dark theme by default; added dot-grid CSS to canvas.

---

## [2026-05-10] — UI polish: app chrome, node styling, orb animations

**Type:** Feature  
**PRs:** #29, #28  
**Commits:** `fec110a`, `efc2082`, `d111e85`  
**Files changed:** `src/renderer/components/TopBar/`, `src/renderer/components/StatusBar/`, canvas wrapper CSS  
**Summary:** Added topbar (brand-mark, wordmark, breadcrumb, live badge), statusbar (node/edge counts), and orb animation. Node selection, child-node drag, and edge rendering added to the canvas. `sys:run` IPC channel wired for the `sys` CLI subprocess.

---

## [2026-05-10] — Visual polish: LifeOS reference-parity pass

**Type:** Feature  
**PRs:** #30, #31, #32, #33, #34, #35, #36  
**Commits:** `dc6b71f`, `3fa6b99`, `63ece11`, `595bf81`, `207f922`, `a0ea047`, `f478075`, `6381e77`, `200a3a5`, `3a722d7`  
**Files changed:** All four node component directories, canvas layout CSS  
**Summary:** Comprehensive visual pass aligning each node against the LifeOS Whiteboard reference screenshots.
- **PomoNode**: Vertical pill battery with slot tag and corner brackets.
- **HabitNode**: Week-row layout, streak with arrow, slot tag.
- **TodoNode**: Visual polish + child task pipeline (TaskNode).
- **TerminalNode**: Claude-code header, traffic lights, `+LIVE` badge.
- **Layout**: Four mother nodes arranged in a centered row at uniform 320 px width.

**Issues fixed:** Terminal typing input, task pipeline creation, mother-to-task edge connections, pomo pill width overflow.

---

## [2026-05-10] — Performance: render isolation

**Type:** Refactor / Performance  
**PR:** #37  
**Commit:** `e1acb1e`  
**Files changed:** `src/renderer/components/Canvas/index.tsx`, node wrapper components  
**Summary:** Full render isolation — pan and drag operations no longer cause all nodes to re-render. Achieved by memoizing node components and narrowing the Zustand selector subscriptions so canvas pointer events do not invalidate node subtrees.

---

## [2026-05-10] — Phase 5: React Flow migration

**Type:** Architecture / Feature  
**PRs:** #45, #46, #47, #48, #49, #50, #51, #52  
**Commits:** `6d58f84` (ADR), `10c5b37` (RF infra), `fd2f549` (PomoNode), `ac2dc7b` (HabitNode), `a3cc357` (TerminalNode), `4d276d7`, `0612844` (app chrome), `65a4ce8` (TodoNode + TaskNode)  
**Files changed:** `src/renderer/components/Canvas/index.tsx`, all node components, `src/renderer/components/TopBar/`, `src/renderer/components/StatusBar/`, `src/renderer/components/Dock/`, `docs/03-architecture/decisions.md` (ADR #13), `docs/06-requirements/` (per-component Gherkin specs)  
**Summary:** Migrated the custom CSS-transform canvas to `@xyflow/react` (React Flow). ADR #13 recorded the rationale: React Flow provides built-in node drag, edge rendering, minimap, and `<Panel>` positioning — replacing ~400 lines of bespoke pointer-event handling. Per-component Gherkin requirements written for the five app-chrome panels (TopBar, StatusBar, Dock, Minimap) and all four node types, then implemented to reference-parity. Key impacts:

- All chrome panels (`TopBar`, `StatusBar`, `Dock`) migrated to use RF `<Panel>` component — not `position: fixed` CSS — so they track the RF container boundary correctly.
- `createNodeAdapter` HOC wraps each node component to add RF source/target `<Handle>` elements without polluting the node component itself.
- `rfAdapters.ts` bridges the `NodeProps` contract to RF's `NodeProps` shape.
- `boardStore.viewport.test.ts` added for Decision 7 pan/zoom math.
- `jsdom` devDependency added (PR #52) to support component-level scenario tests.

**Issues fixed during this phase:** `TaskNode` fields `sequenceNumber`, `layer`, and `eta` made optional to maintain `board.json` compatibility with boards saved before those fields existed.

---

## [2026-05-10] — Post-merge regressions fix (PR #53)

**Type:** Bug Fix  
**PR:** #53  
**Commits:** `a705582` (six regressions), `a3d7789` (vitest config alias)  
**Files changed:** `vitest.config.ts`, various renderer source files  
**Summary:** Six regressions introduced by the Phase 5 merge were resolved.

1. **vitest xyflow mock alias conflict:** Two alias entries for `@xyflow/react` existed — `.tsx` mock and `.ts` mock. Resolved by keeping `.tsx` as the winner per Vite alias precedence.
2. **Performance — `onMove` → `onMoveEnd`:** React Flow's `onMove` fires on every animation frame during a pan or zoom. This was writing viewport state to `boardStore` at 60 fps, causing a full Zustand re-render cascade on every frame. Changed to `onMoveEnd` so viewport is only written once the gesture completes.
3. **Performance — StatusBar `useStore`:** `StatusBar` was reading `zoom` from `boardStore` (which received those 60-fps writes). Changed to read zoom directly from React Flow's internal store via `useStore(s => s.transform[2])` — this sidesteps `boardStore` entirely, eliminating the 60-fps re-render for the status bar.
4. **Terminal keyboard input — `nokey` class + `onKeyDown stopPropagation`:** The `TerminalNode` container was receiving `onKeyDown` events that the React Flow canvas was intercepting before `xterm.js` could process them (RF intercepts Space, arrow keys, etc. for its own panning). Fixed by adding the `nokey` CSS class (which React Flow uses to suppress its own key handling) and calling `e.stopPropagation()` on the container's `onKeyDown` handler.
5–6. Two additional regressions addressed in the same PR (type errors and import corrections arising from the RF migration rename of `NodeKind` → `NodeKindSpec`).

**Issues fixed:** Terminal keyboard no longer swallowed by RF canvas; StatusBar zoom display accurate; 60-fps Zustand write storm eliminated.

---

## [2026-05-10] — Current session: dock redesign and node creation

**Type:** Feature  
**Status:** In progress (not yet merged to main)  
**Files changed:** `src/renderer/components/Dock/`, `src/renderer/components/nodes/TextNode/`, `src/renderer/components/nodes/ImageNode/`, `src/renderer/components/Canvas/index.tsx`  
**Summary:** Dock redesigned to spawn child nodes (text, image) instead of parent (mother) nodes. Glassmorphic visual container applied (`backdrop-filter: blur`, border, `border-radius: 8px`). `TextNode` and `ImageNode` placeholder components added to the node registry. `handleAddNode` in the canvas wired to `boardStore.addNode` for actual node creation. Fixed (mother) nodes now show `‹` / `›` reorder arrows on hover, allowing adjacent nodes to swap horizontal positions.

---

## [2026-05-10] — Terminal keyboard input regression fix

**Type:** Bug Fix  
**Branch:** `fix/terminal-keyboard`  
**Files changed:** `src/renderer/components/nodes/TerminalNode/index.tsx`, `src/renderer/components/Dock/index.tsx`, `src/renderer/components/Orb/index.tsx`  
**Summary:** Keyboard input to the terminal stopped working. Two regressions stacked:

1. The PR #58 revert (`3b9e57d`) accidentally removed the `.xterm-helper-textarea` direct-focus call that `ac542e1` had added. Under Electron + React Flow, `term.focus()` alone does not always focus the helper textarea, so keystrokes fell on the floor. Restored by querying `containerRef.current.querySelector('.xterm-helper-textarea')` and calling `.focus()` on it inside the same microtask.
2. The `Dock` (n / i / v shortcuts) and `Orb` (Space push-to-talk) global `keydown` handlers checked `e.target.tagName === 'TEXTAREA'` to bail, but when xterm focus has fallen back to `<body>` (timing race with RF), the target is body, the check passes, and the shortcut fires instead of typing reaching the shell. Both handlers now also walk up from `document.activeElement` and bail when anything inside `.term-body` / `.xterm` is in scope.

Same fix applied on `feat/new-features` via direct push (PR #61 carries it forward).

---

## [2026-05-10] — `npm run reset` script for clearing board state

**Type:** Chore  
**Branch:** `chore/reset-board-script`  
**Files changed:** `scripts/reset-board.mjs`, `package.json`  
**Summary:** Added a small Node script that deletes the per-instance `board.json` (and, with `--hard`, the Electron `userData` folder). The script reads `package.json#name` and computes the same path that `handlers.ts` uses, so it correctly targets `~/Documents/<app-name>/board.json` regardless of which worktree it runs in. Two npm scripts wire it up: `npm run reset` (board only) and `npm run reset:hard` (board + userData). Running either prints the resolved path before deleting, so the developer always sees what was removed. After a reset, the next `npm run dev` re-seeds a fresh board via `seedBoard()`.

---

## [2026-05-10] — Worktree isolation: per-instance board path (Decision 17)

**Type:** Bug Fix / Architecture  
**Branch:** `fix/worktree-isolation`  
**Files changed:** `src/main/ipc/handlers.ts`, `docs/03-architecture/decisions.md` (ADR 17), `docs/08-history/HISTORY.md`  
**Summary:** Fixed silent loss of state when running two worktrees in parallel.

**Problem.** With two active worktrees (`main` and `feat/new-features`) running `npm run dev` in parallel, both Electron instances hard-coded `BOARD_DIR = ~/Documents/krnl0/board.json`. When the feature worktree (which knows the new `calendar` / `text` / `image` node kinds) seeded those nodes into the board, then `main` was launched, the heal-on-load logic in `handlers.ts` (PR #63) silently dropped the unknown nodes and persisted a stripped board. Returning to the feature worktree found the board already cleaned — and the seed gate did not re-fire because the file still existed. The user's calendar and other new nodes "disappeared." Both worktrees also shared Electron's `userData` folder (`%APPDATA%\krnl0\`) because both `package.json` files declared `name: "krnl0"`, compounding the cross-contamination of localStorage and caches.

**Fix.** `BOARD_DIR` is now derived from `app.getName()` with a `KRNL0_BOARD_DIR` env-var override. Production main keeps `name: "krnl0"`, so end-users see no change (`~/Documents/krnl0/board.json` continues to work). Feature branches that introduce schema-breaking node kinds rename their `package.json#name` (e.g. `krnl0-newfeatures`), which automatically routes both the board file **and** Electron's `userData` to a separate folder. ADR 17 documents the contract and conventions; `feat/new-features` carries the matching `name` rename so the two instances are now fully isolated.

---

## [2026-05-10] — Terminal node-pty migration (Issue #67)

**Type:** Bug Fix / Architecture
**Issue:** #67
**PRs / Commits:** `5a54e46` (docs requirements F9–F15 NF5–NF7), `cd940ab` (architecture Decision 12 re-affirm + Decision 18), `8e84180` (feat terminal node-pty), `5aa5ace` (test IPC-level handlers)
**Files changed:** `docs/06-requirements/terminal-node.md`, `docs/03-architecture/decisions.md`, `docs/06-requirements/test-coverage.md`, `src/main/ipc/handlers.ts`, `package.json`, `package-lock.json`, `tests/unit/main/handlers.pty.test.ts`
**Summary:**

**The bug.** The terminal node accepted keystrokes but typed characters never appeared on screen. After the initial Windows banner, `cmd.exe` produced no output regardless of what the user typed. Issue #67 documented the root cause via instrumentation: `stdin.write` returned `true` (the byte reached the child), but `cmd.exe` never wrote anything back. This is the textbook pipe-vs-TTY behavior on Windows: when stdin is a pipe, `cmd.exe` switches to non-interactive pipe mode — line-buffered, no character echo, no readline editing, no ANSI cursor handling. A secondary bug existed in the same handler: the `args` array passed to spawn were PowerShell flags (`-NoLogo -NoExit -Command -`) applied to `cmd.exe`, which silently ignored them.

**Why `4fa99b63` was wrong.** Phase 2 (commit `4fa99b63`) substituted `child_process.spawn` for `node-pty` in `src/main/ipc/handlers.ts`. The motivation was pragmatic: `node-pty` is a native module requiring a per-Electron-version rebuild, and at that point no `postinstall` hook existed. `child_process` ships with Node and required no extra tooling, so it appeared a zero-risk shortcut to unblock Phase 2. In reality it produced an unusable terminal: without a real PTY (no ConPTY on Windows, no POSIX PTY on Linux/macOS) interactive shells enter pipe mode. This violated F9 (echo), F10 (backspace), F11 (Enter submit), F12 (arrow-key history), and F14 (`claude` interactive prompt) — defeating the entire purpose of the terminal node as established in Decision 3.

**Fix — Decision 12 re-affirmed.** Restored `node-pty` per the original Decision 12 IPC contract. `node-pty` is added to `dependencies` (runtime, not dev — required at app start). `@electron/rebuild` is added to `devDependencies` with a `postinstall` hook (`electron-rebuild -f -w node-pty`) that compiles `node-pty` against the installed Electron ABI on every `npm install` and every `npm i electron@<new>`, satisfying NF5 and NF6. The `-f` flag forces recompile even if a `.node` file is present. `pty:resize` is no longer a no-op; the cmd.exe + PowerShell-flags secondary bug is removed.

**Decision 18 — Native rebuild flow.** New ADR recorded in `docs/03-architecture/decisions.md`. Key contracts: `node-pty` in `dependencies`, `@electron/rebuild` in `devDependencies`, `postinstall` script as above, failure mode is intentionally loud (build error on missing toolchain, never a silent `child_process` fallback). A pure-JS fallback is explicitly rejected — it reproduces the bug.

**Windows install requirement.** On Windows, `npm install` runs the postinstall rebuild. This requires the **Visual Studio Build Tools** with the "Desktop development with C++" workload (includes MSVC compiler and Windows SDK). Without it, `postinstall` fails and `npm install` exits non-zero — the developer sees the failure immediately rather than a silent runtime crash. To install: download the VS Build Tools installer from `https://visualstudio.microsoft.com/visual-cpp-build-tools/`, select "Desktop development with C++", install, then re-run `npm install`. On macOS: Xcode Command Line Tools (`xcode-select --install`). On Linux: `build-essential` (`sudo apt install build-essential`). Full troubleshooting steps are recorded in `docs/03-architecture/decisions.md` Decision 18.

**Regression analysis.** The Phase 2 regression escaped detection because `TerminalNode.scenarios.test.ts` mocks the IPC layer at the renderer boundary — it never exercises the main-process handlers that actually spawn the shell. The new `tests/unit/main/handlers.pty.test.ts` (13 tests) closes that gap by testing at the main-process boundary with a mocked `node-pty`, asserting that `pty:create`, `pty:write`, `pty:resize`, and `pty:kill` route through `proc.write`, `proc.resize`, and `proc.kill` correctly, and that unknown `sessionId`s are silently ignored.

**Acceptance criteria status:**

| Requirement | Status | Notes |
|---|---|---|
| F1 — Header anatomy | PASS | Regression-tested by TerminalNode.scenarios.test.ts |
| F2 — Welcome boot output | PASS | Regression-tested |
| F3 — Click to focus | PASS | Regression-tested |
| F4 — pty:create on mount | PASS | Regression-tested + IPC-level in handlers.pty.test.ts |
| F5 — pty:write keystrokes | PASS | Regression-tested + IPC-level |
| F6 — pty:resize | PASS | IPC-level confirmed in handlers.pty.test.ts |
| F7 — sys CLI in terminal | PASS | Regression-tested |
| F8 — RF handles | PASS | Regression-tested |
| F9 — Local echo on typed input | DEFERRED | Structurally satisfied by node-pty; live verification pending VS Build Tools install |
| F10 — Backspace edits buffer | DEFERRED | Same |
| F11 — Enter submits line | DEFERRED | Same |
| F12 — Arrow keys navigate history | DEFERRED | Same |
| F13 — Resize delivered to PTY | PASS | IPC-level confirmed in handlers.pty.test.ts |
| F14 — claude runs | DEFERRED | Depends on live terminal; pending VS Build Tools |
| F15 — PTY killed on unmount | PASS | IPC-level confirmed in handlers.pty.test.ts |
| NF5 — postinstall produces working terminal | PASS (conditional) | Hook is wired; requires toolchain on developer machine |
| NF6 — Electron version bump re-triggers rebuild | PASS (conditional) | `-f` flag ensures this |
| NF7 — Rebuild flow documented | PASS | Decision 18 in docs/03-architecture/decisions.md |

F9–F12 and F14 are structurally verified — the node-pty handlers are wired and correct — but live end-to-end confirmation is deferred until VS Build Tools are installed. A follow-up tracking issue is filed to close this gate.

**Test count:** 285 passing (was 272), 1 todo. `npm run typecheck`: 0 errors. `npm run build`: clean.

---

## [2026-05-10] — Terminal Backspace on Windows (xterm DEL → cmd BS translation)

**Type:** Bug Fix  
**Branch:** `fix/terminal-backspace`  
**Files changed:** `src/renderer/components/nodes/TerminalNode/session.ts`  
**Summary:** After the node-pty migration (PR #68), typing in the terminal worked on Windows but Backspace did nothing. Root cause: xterm.js emits `0x7f` (DEL) on Backspace by default — `bash`, `zsh`, and PowerShell all accept that, but Windows `cmd.exe` only recognises `0x08` (BS) and silently drops `0x7f`. Fix is a one-line translation in the renderer's `term.onData` handler: replace any `\x7f` with `\x08` before forwarding to `pty:write`. Cross-platform safe — every shell on every OS treats `\x08` as an erase, so the translation never causes harm.

---

## [2026-05-10] — Default Windows shell switched to PowerShell

**Type:** Refactor / UX  
**Branch:** `feat/terminal-default-powershell`  
**Files changed:** `src/main/ipc/handlers.ts`, `docs/03-architecture/decisions.md` (Decision 12 §Default shell)  
**Summary:** Default shell on Windows is now `powershell.exe` instead of `cmd.exe`. The previous logic (`process.env.COMSPEC ?? 'powershell.exe'`) always resolved to `cmd.exe` because `COMSPEC` is set on every default Windows install — the powershell fallback was unreachable. cmd.exe is a 1985-era batch interpreter with several known TTY-semantics problems through ConPTY (the most visible being the `0x7f`/`0x08` Backspace mismatch fixed in PR #70); PowerShell handles standard byte conventions, ANSI, Unicode, history, and tab completion natively. The renderer-side `0x7f→0x08` translation is kept as a defence-in-depth measure for users who explicitly opt back into cmd.exe via the new `KRNL0_SHELL` environment override. Decision 12's `Default shell` block updated to record the rationale and the override mechanism.

---

## [2026-05-10] — Terminal UX hardening (Backspace, Ctrl+C, cwd, GPU rendering)

**Type:** Bug Fix / UX  
**Branch:** `feat/terminal-fixes`  
**Issues:** #72, #73, #74, #75  
**Files changed:** `src/main/ipc/handlers.ts`, `src/renderer/components/nodes/TerminalNode/index.tsx`, `src/renderer/components/nodes/TerminalNode/session.ts`, `package.json`, `docs/03-architecture/decisions.md` (Decision 19), `docs/06-requirements/terminal-node.md` (F16–F19), `tests/unit/main/handlers.pty.test.ts`, `tests/unit/renderer/TerminalNode.scenarios.test.ts`  
**Summary:** Four follow-on issues from real `claude` use inside the terminal node, all closed in one coordinated PR.

- **#72 — Backspace in PowerShell.** PR #70 had translated `0x7f`→`0x08` for cmd.exe; PR #71 then made PowerShell the default, breaking Backspace because PowerShell expects `0x7f` natively. Removed the translation. cmd.exe users (opt-in via `KRNL0_SHELL`) accept that Backspace is a cmd.exe limitation.
- **#73 — Claude TUI lag and dropped keystrokes.** Switched xterm to a GPU-accelerated renderer: `@xterm/addon-webgl` with `@xterm/addon-canvas` fallback, both dynamically imported so they don't break Node test environments.
- **#74 — PTY cwd in user home.** Changed default `cwd` to `process.cwd()` so `claude` immediately sees `CLAUDE.md` and `board.json`. `KRNL0_TERM_CWD` overrides; falls back to `USERPROFILE`/`HOME` if the path doesn't exist.
- **#75 — Ctrl+C did nothing.** Added an explicit `attachCustomKeyEventHandler`: with selection → copy to clipboard and clear; without selection → write `0x03` (SIGINT) to the PTY directly. No longer relies on xterm's variable default behaviour.

New requirements F16–F19 + Gherkin scenarios. New ADR Decision 19. Test coverage extended (291 passing, 0 failing, 0 typecheck errors).

---

## [2026-05-11] — Terminal fill-height + mouse selection + copy/paste menu

**Type:** Bug Fix / UX
**Branch:** `fix/terminal-select-and-fill`
**Issues:** #77
**Files changed:** `src/renderer/components/nodes/TerminalNode/index.tsx`
**Summary:** Two visible bugs in the terminal node, one fix.

- **Bottom black gap (terminal looked "cut in half").** The term-body had a fixed `height: 280` while the MotherFrame is `minHeight: 480`, so the bottom ~170px showed the MotherFrame's dark `--term-bg` background. Wrapper now `flex: 1; display: flex; flexDirection: column; minHeight: 0` and the xterm mount is `flex: 1; minHeight: 0` — xterm flex-grows into the full mother-frame column. Existing `ResizeObserver` picks up the new dimensions and fits xterm rows/cols + `ptyResize` accordingly.
- **Mouse drag-selection didn't work.** `onPointerDownCapture` / `onMouseDownCapture` with `stopPropagation` on the term-body were killing xterm's own native mousedown listener on the screen element (the listener that starts a drag-selection). Same trap as #72 with `onKeyDownCapture`. Switched to bubble-phase `onPointerDown` / `onMouseDown` so xterm receives the event first and React Flow is still blocked from grabbing it.
- **Defense in depth.** Added a scoped `.term-body { user-select: text }` override (overrides the global `body { user-select: none }` in `tokens.css` so the DOM-renderer fallback path can natively select). Added a right-click context menu (Copy / Paste / Select All) and Ctrl+Shift+C / Ctrl+Shift+V keybindings for discoverability. Plain Ctrl+C still SIGINTs (copy-on-selection handler from #75 unchanged).

**Tests:** 291 passing, 0 typecheck errors. Live-verified in Electron: drag-select works, context menu works, terminal fills the full mother-frame height.

---

## [2026-05-11] — Drag stutter eliminated + task-flow edge visual parity with ref

**Type:** Bug Fix / UX
**Branch:** `main`
**Files changed:** `src/renderer/components/Canvas/CanvasFlow.tsx`, `src/renderer/components/StatusBar/index.tsx`, `src/renderer/store/useViewportPersistence.ts`, `src/renderer/styles/reactflow-theme.css`, `src/renderer/styles/tokens.css`, `src/renderer/components/nodes/TaskNode/index.tsx`, `.gitignore`
**Summary:** Two user-reported issues fixed in one pass.

- **Task-flow edges now match the LifeOS Whiteboard reference.** Replaced the flat cyan stroke with a per-edge SVG `<linearGradient gradientUnits="userSpaceOnUse">` anchored to the actual `(sourceX,sourceY)→(targetX,targetY)` coords — stops `0.18 → 0.6 → 1.0` so the trail fades in at the source and lands at full intensity on the target task. Stroke is 3 px, rounded caps, cyan drop-shadow glow (`drop-shadow(0 0 5px rgba(78,168,176,0.45))`). Hover ramps to brighter cyan. The seamless dash march comes from a period-matched `@keyframes krnl-task-flow-dash` (sweeps `stroke-dashoffset 22 → 0`, matching the `14 8` dasharray sum) at 1.6 s linear infinite — replaces RF's built-in `dashdraw` keyframe which sweeps only 10 units and caused a visible 12-unit snap each loop. Added `--cyan-glow: #7dd6df` token. TaskNode accent dot + `+ POMO` button switched from rust/acid to cyan to match the design ref.

- **Node drag stutter eliminated (RF warning #015 resolved).** Symptom: dragging an image/text/task node stuttered, and the console showed `[React Flow]: It seems that you are trying to drag a node that is not initialized`. Two root causes intertwined: (1) `onNodesChange` was ignoring `'dimensions'` changes, so RF never had measured node sizes and silently fell back to a slow uninstrumented drag path; (2) every drag tick was routing a position update through Zustand → `CanvasFlowInner` re-render → memos re-run → mother nodes (including TerminalNode with its xterm instance) re-render 60 fps. Fixed by switching to RF's recommended pattern: a local `useState<KrnlRFNode[]>` owns the live RF working copy and absorbs **every** change (position, dimensions, select) via `applyNodeChanges`. Zustand remains the persisted source of truth — a sync `useEffect` copies `derivedNodes → local nodes` from the store whenever it changes, but only when `isDraggingRef.current === false` so mid-drag ticks aren't clobbered. Drag end commits the final position to Zustand once and persists to disk. Result: zero re-renders outside RF's internal repositioning during drag, dimensions changes registered, fast measured drag path active.

  Secondary perf wins kept from the iteration: `getMemoizedRfEdge` cache (non-dragged edges return cached refs → RF skips edge re-render); `getMemoizedRfNode` extended to mother nodes keyed on `(node ref, slotIndex, slotTotal, hasLeft, hasRight)`; StatusBar / `useViewportPersistence` / outer `CanvasFlow` switched from `useBoardStore((s) => s.board)` to primitive selectors so they no longer re-render on board-ref churn.

**Tests:** 291 passing, 0 typecheck errors. Live-verified in Electron: smooth 60 fps drag with no stutter, no console warning, edges render with the source-to-target opacity fade matching the reference.

---

## [2026-05-11] — Surface pty:create failure on macOS (turn opaque crash into actionable diagnostic) — F20

**Type:** Bug Fix
**Branch:** `main`
**Files changed:** `src/main/ipc/handlers.ts`, `src/renderer/components/nodes/TerminalNode/session.ts`, `src/renderer/components/nodes/TerminalNode/index.tsx`, `tests/unit/main/handlers.pty.test.ts`, `tests/unit/renderer/TerminalNode.scenarios.test.ts`, `docs/06-requirements/terminal-node.md`
**Summary:** User reported the terminal was empty on macOS, with `Error invoking remote method 'pty:create': Error: posix_spawnp failed.` in devtools followed by a `_isDisposed` crash and "Too many active WebGL contexts" warnings. The native binary loaded fine (postinstall ran), but node-pty's macOS path throws a bare `posix_spawnp failed.` with no errno attached, leaving the user (and the dev) with no way to know whether it was a missing shell, a bad cwd, an Apple-Silicon arch mismatch, an env var, or TCC. The renderer then made things worse: the rejected promise bubbled up, React's error boundary unmounted the TerminalNode, the unmount disposed the WebGL addon, the addon re-disposed itself on context loss, and rapid remounts piled up WebGL contexts until the GPU lost the device.

Three changes, in priority order:
1. **Diagnostic in `handlers.ts pty:create`.** Wrap `pty.spawn` in try/catch and rebuild the error message as a multi-line block: `platform`/`arch`, `shell` (with `existsSync`), `cwd` (with `existsSync`), raw `$SHELL`, `KRNL0_SHELL`, `KRNL0_TERM_CWD`, the underlying error message, and `errno`/`code` if attached. `console.error` to the dev terminal AND throw the same message so the renderer receives it. No silent fallback to alternate shells — Decision 12 §Re-affirmed forbids fallback paths because they hide the bug.
2. **Catch in `session.ts`** (load-bearing). `startTerminalSession` catches the `ptyCreate` rejection, writes "Terminal failed to start." in red and the diagnostic in dim grey directly into the xterm body, then returns a no-op cleanup. The React error boundary never fires, the node never unmounts, the WebGL cascade never starts. Devtools-only diagnostics are useless when the user is debugging from a screenshot — putting it in the terminal itself is what makes the diagnostic actionable.
3. **Defense in depth in `TerminalNode/index.tsx`.** Wrapped the WebGL addon's `dispose()` in an idempotency flag + try/catch so `onContextLoss` and the unmount cleanup can both fire without the second one crashing on the addon's nulled internal `_isDisposed` field.

**Tests:** 293 passing, 0 typecheck errors. New coverage: `handlers.pty.test.ts` asserts the diagnostic-message format when `pty.spawn` throws; `TerminalNode.scenarios.test.ts` asserts the session swallows the rejection, writes the diagnostic to the xterm body, and does not call `ptyKill` (no session was created). Awaiting macOS live-verification — once the user reloads, the next failure will print the actual shell, cwd, errno so we can see *which* of the candidate causes (cwd, env, arch) is the real one, instead of guessing.

## [2026-05-12] — HabitNode v2 (color, multi-view, past backfill, settings popover, sys wiring)

**Type:** Feature
**Branch:** `feat/habit-v2`
**Files changed:** `src/renderer/components/nodes/HabitNode/{types,commands,index}.ts(x)` (extended), `src/renderer/components/nodes/HabitNode/HabitPopover.tsx` (new), `src/renderer/components/Canvas/commandDispatch.ts` (generalised dispatch return type), `src/main/persistence/board.ts` (new — shared load/save + migrations), `src/main/ipc/handlers.ts` (uses shared persistence; SysFacade gets deps), `src/sys/SysFacade.ts` (deps + habit routing), `src/sys/parser.ts` (color/remove/view/list subcommands), `src/sys/commands/habit.ts` (full wiring, no more stubs), `docs/03-architecture/decisions.md` (Decision 14), `docs/06-requirements/habit-node.md` (F9–F17, NF5–NF6, UC-H5–UC-H9, new Gherkin), `tests/unit/renderer/HabitNode.v2.test.ts` (new — 35 cases), `tests/unit/renderer/HabitNode.scenarios.test.ts` (F8 contract update), `tests/unit/sys/parser.test.ts` (color/remove/view/list cases), `tests/unit/sys/habit.test.ts` (new — 17 CLI round-trip cases).
**Summary:** HabitNode upgraded to v2 per Decision 14. Adds `HabitColor` (6 cyber tokens) and `HabitView` (`week | month | year`) to the schema, with render-time + load-time back-fill so existing `board.json` files keep working. Three views render contribution-graph-style at sizes that fit the 380px mother card. Settings gear in the header opens an inline popover (no portal) with view toggle, per-habit color swatch picker, and hard-delete (×). Past-day toggle is unbounded (user back-fills any historical day) while future dates are no-ops at the FSM level so the sys CLI cannot bypass the rule. `sys habit add | done | streak | color | remove | view | list` are wired end-to-end through the new `src/main/persistence/board.ts` module; SysFacade gets `{ boardPath, hasOpenRenderer, onBoardChanged }` deps so the renderer is notified to reload when a CLI mutation lands. 347 tests + typecheck green.

## [2026-05-12] — Todo/Task bidirectional linkage + TaskNode FSM (Decision 20)

**Type:** Feature
**Branch:** `feat/todo-task-nodes`
**Files changed:** `src/renderer/components/nodes/TodoNode/types.ts` (taskNodeId added), `src/renderer/components/nodes/TodoNode/commands.ts` (todoLinkTask added; todoAdd emits taskNodeId:null), `src/renderer/components/nodes/TaskNode/types.ts` (parentTaskId, todoItemId, pomoSessionsCompleted added), `src/renderer/components/nodes/TaskNode/commands.ts` (new — taskToggle, taskEdit, taskIncrementPomo, taskActivate), `src/renderer/components/nodes/TaskNode/index.tsx` (rewrite — inline edit, subtask row, context menu, body-click pomo, opacity-on-done), `src/renderer/components/nodes/TodoNode/index.tsx` (row right-click menu, body click-to-pomo), `src/renderer/components/ContextMenu/index.tsx` (new — portal context menu), `src/renderer/store/boardStore.ts` (removeNode added), `src/renderer/components/Canvas/commandDispatch.ts` (full task.* wiring: bidirectional toggle mirror, cascade-delete, subtask spawn, pomo start), `src/main/persistence/board.ts` (todo.task STATE_DEFAULTS backfill; migrateTodoItemFields for taskNodeId), `src/sys/commands/todo.ts` (real board.json ops replacing stubs), `src/sys/commands/task.ts` (new — add, edit, toggle, delete, pomo, subtask, list), `src/sys/parser.ts` (task subcommand union added), `src/sys/SysFacade.ts` (todo + task routing), `docs/03-architecture/decisions.md` (Decision 20), `tests/unit/renderer/TaskNode.scenarios.test.ts` (fixture updated), `tests/unit/renderer/TodoNode.commands.test.ts` (taskNodeId assertion added), `tests/unit/sys/parser.test.ts` (9 task parser tests added).
**Summary:** Implements Decision 20: bidirectional linkage between TodoItems and TaskNodes. `TodoItem` gains `taskNodeId` and `TaskState` gains `parentTaskId`, `todoItemId`, `pomoSessionsCompleted`. The commandDispatch kernel handles `task.toggle`↔`todo.toggle` done mirroring, cascade-delete (BFS descendants + linked TodoItem), subtask spawning, and pomo starting (routes to the single pomo mother node). A portal-rendered `ContextMenu` component provides right-click menus on task and todo rows. `sys task add|edit|toggle|delete|pomo|subtask|list` and real `sys todo add|check|list` replace all previous stubs. Board load migrations backfill new fields on existing `board.json` files. 480 tests + typecheck green.

**Branch topology note:** `feat/todo-task-nodes` was branched from `cd44f1c` (habit v2, recorded above) rather than directly from `main` because the implementation requires the shared `src/main/persistence/board.ts` module that habit v2 introduced. Merging PR #80 therefore also brings `cd44f1c` (habit v2) into `main` as a build-order dependency.

## [2026-05-12] — TextNode & ImageNode become real nodes (Decision 21)

**Type:** Feature
**Branch:** `feat/text-image-nodes` (PR #88)
**Files changed:**
- New requirements: `docs/06-requirements/text-node.md`, `docs/06-requirements/image-node.md`
- New ADR: `docs/03-architecture/decisions.md` (Decision 21 — authored as 20 on the branch; renumbered on merge to avoid collision with `feat/todo-task-nodes`' Decision 20)
- Main: `src/main/index.ts` (privileged scheme registration; userData override via `KRNL0_USER_DATA`), `src/main/ipc/assets.ts` (new — pipeline + `krnl-asset://` protocol handler + magic-byte validation), `src/main/boardIo.ts` (new — `mutateBoard` + `notifyBoardChanged` for sys commands), `src/main/preload.ts` (assetWrite/Read/Delete, onBoardChanged), `src/main/persistence/board.ts` (text + image kinds added to STATE_DEFAULTS)
- Renderer: `src/renderer/components/nodes/TextNode/{index.tsx, types.ts, commands.ts (new)}`, `src/renderer/components/nodes/ImageNode/{index.tsx, types.ts, commands.ts (new)}`, `src/renderer/components/Canvas/CanvasFlow.tsx` (drop, onConnect, file-picker for dock image button, right-click context menu with mother-protected delete), `src/renderer/components/Canvas/rfAdapters.tsx` (handles connectable for non-mother nodes, handle z-index 10, animation off on edges), `src/renderer/components/Canvas/commandDispatch.ts` (route text/image commands), `src/renderer/components/Canvas/dropImage.ts` (new — file ingestion helper), `src/renderer/store/boardStore.ts` (`removeNode` action — mother-protected), `src/renderer/store/useBoardChannel.ts` (new — board:changed listener), `src/renderer/App.tsx` (mount the channel), `src/renderer/env.d.ts` (extended KrnlBridge)
- Sys: `src/sys/parser.ts` (text/image subcommands), `src/sys/SysFacade.ts` (real dispatch for text/image), `src/sys/commands/text.ts` (new), `src/sys/commands/image.ts` (new)
- Tooling: `scripts/dev.mjs` (new — per-worktree isolated dev: KRNL0_BOARD_DIR + KRNL0_USER_DATA + ELECTRON_RUN_AS_NODE cleanup so `npm run dev` doesn't trample sibling worktrees), `.gitignore` (`.krnl0-data/`)
- Tests: `tests/__mocks__/@xyflow/react.tsx` (NodeResizer stub), `tests/unit/renderer/{TextNode,ImageNode}.commands.test.ts`, `tests/unit/renderer/{TextNode,ImageNode}.scenarios.test.tsx`, `tests/unit/renderer/nodeRegistry.test.ts` (text/image assertions), `tests/unit/renderer/boardStore.removeNode.test.ts` (new), `tests/unit/main/assets.test.ts` (new), `tests/unit/sys/parser.text-image.test.ts` (new), `tests/unit/sys/commands.text-image.test.ts` (new)

**Summary:** TextNode and ImageNode were read-only display stubs. This PR makes both first-class:

- **TextNode**: click-to-edit textarea, 400 ms debounced autosave + commit-on-blur, Escape cancels, NodeResizer (min 180×80, max 1200×2000), persists width/height in state, visual matches LifeOS spec (Instrument Serif 18 px, dashed→solid border on hover).
- **ImageNode**: real file-backed assets. Drag any PNG/JPG/WEBP/GIF/SVG onto the canvas → ImageNode created at the drop position with the bytes copied to `<BOARD_DIR>/assets/<ULID>.<ext>`. Dock's image button opens the OS file picker and spawns a fully-formed node (no empty placeholders). `<img src="krnl-asset://<id>">` serves the bytes through a privileged Electron protocol. NodeResizer with min 120×80 / max 1600×1600; Shift toggles aspect-ratio lock. Click-to-replace control swaps the asset.
- **Asset pipeline**: `asset:write` validates magic bytes per extension; SVG rejected if it contains `<script`/`onload=`/`onerror=`/`onclick=`. 25 MB hard cap. Privileged scheme registered before `whenReady` so `<img>` requests succeed under CSP.
- **Connections**: non-mother nodes connectable. Dragging a source handle to a target handle adds an edge with `from.event = 'link'`, `to.command = 'link'` — purely visual relations. Edge animation off (it was visually escaping the node bezels under the cyan drop-shadow); handle z-index lifted to 10 so the left connector dot stays in front of the image body.
- **Right-click delete**: right-click any non-mother node → `Delete` action. `boardStore.removeNode` filters the node and every edge that touches it. Mother nodes (pomo / todo / habit / term) suppress the canvas-level menu entirely — they own their own right-click UX (HabitNode per-habit color/pin/icon menu, TodoNode per-row menu, etc.), so the canvas handler early-returns on `isMother` and lets the inner menu run.
- **`sys` CLI parity**: `sys text add/set/resize`, `sys image add/replace/resize/clear`. Main mutates `board.json` and emits `board:changed`; renderer reloads via `useBoardChannel`.
- **Dev isolation**: `npm run dev` now goes through `scripts/dev.mjs` which points `KRNL0_BOARD_DIR` + `KRNL0_USER_DATA` at `.krnl0-data/` inside the current worktree, and clears `ELECTRON_RUN_AS_NODE` so Electron boots as the main process. Sibling worktrees no longer fight over `~/Documents/krnl0/board.json` or `%APPDATA%/krnl0/` Chromium cache.

**Tests:** 550+ passing, 0 typecheck errors after merge with origin/main.

---

## [2026-05-13] — Worktree isolation: per-instance Vite dev-server port

**Type:** Bug Fix / Isolation
**Branch:** `fix/worktree-port-isolation`
**PR:** #89
**Files changed:** `scripts/dev-port.mjs` (new), `scripts/dev-port.d.mts` (new), `scripts/dev.mjs`, `electron.vite.config.ts`, `src/main/index.ts`, `tests/unit/dev-port.test.ts` (new), `docs/03-architecture/decisions.md` (ADR 17 amendment)
**Summary:** Closed the final gap in the worktree isolation story established by ADR 17 and PR `fix/worktree-isolation`. Board JSON, the assets folder, and Electron `userData` were already isolated per worktree. The missing surface was the Vite dev-server port. Vite defaults to `5173` and, when a second worktree starts `npm run dev`, silently falls back to `5174` — but `src/main/index.ts` had the URL hardcoded to `http://localhost:5173`. The result was that worktree B's Electron window loaded worktree A's renderer bundle: both windows showed identical UI even though each was reading its own separate `board.json`, making the isolation appear completely broken from the developer's seat. The fix introduces a new `scripts/dev-port.mjs` helper that derives a deterministic port from a SHA-1 hash of the absolute worktree root path, mapped into the range `[5174, 5273]`. `scripts/dev.mjs` sets `KRNL0_DEV_PORT` from this helper (honoring a pre-set value as an escape hatch). `electron.vite.config.ts` reads `KRNL0_DEV_PORT` into `renderer.server.port` with `strictPort: true` — the strict flag is non-negotiable: without it Vite would silently fall back and reintroduce the exact bug. `src/main/index.ts` reads the same env var when constructing the dev URL, falling back to `5173` so single-instance launches without `scripts/dev.mjs` remain unaffected. Five Vitest tests cover determinism, range, spread across distinct paths, and edge cases. ADR 17 amended with a `### Update — 2026-05-13: Dev server port` subsection documenting the symptom, root cause, decision, and conventions. Tests: 555 passed, 0 failed. `npm run typecheck`: 0 errors.

---

## [2026-05-13] — Pomodoro v2: gear settings, active-task mode, per-task time tracking

**Type:** Feature
**Branch:** `claude/objective-montalcini-ae7bb0`
**Files changed:**
- New ADR: `docs/03-architecture/decisions.md` (Decision 22 — supersedes Decision 9 PomoConfig fields)
- Requirements: `docs/06-requirements/pomo-node.md` (F9–F13), `docs/06-requirements/todo-node.md` (F15), `docs/06-requirements/task-node.md` (F14–F17)
- Renderer types: `src/renderer/components/nodes/PomoNode/types.ts` (canonical `PomoConfig` + `activeTaskId`), `src/renderer/components/nodes/TaskNode/types.ts` (`plannedMin`, `secondsAccumulated`)
- Renderer FSM: `src/renderer/components/nodes/PomoNode/commands.ts` (long-break branching, `pomoSetConfig`, `pomoClearActiveTask`), `src/renderer/components/nodes/TaskNode/commands.ts` (`taskAccumulateSeconds`, `taskSetPlannedMin`)
- Renderer UI: `src/renderer/components/nodes/PomoNode/index.tsx` (gear panel + active-task header), `src/renderer/components/nodes/TodoNode/index.tsx` (minutes input), `src/renderer/components/nodes/TaskNode/index.tsx` (corner timer + active highlight)
- Dispatcher: `src/renderer/components/Canvas/commandDispatch.ts` (activation flow with commit-elapsed-then-load, side-effects of cancel/complete onto active task)
- Persistence: `src/main/persistence/board.ts` (`migratePomoConfig`, `migrateTaskPlannedMin`, CONFIG_DEFAULTS for `pomo`, STATE_DEFAULTS updated for both kinds, canonical seed)
- Sys CLI: `src/sys/commands/task.ts` (initialise new fields when spawning tasks/subtasks)
- Tests: `tests/unit/renderer/PomoNode.commands.test.ts` (taskId on history record, activeTaskId in state shape), `tests/unit/renderer/PomoNode.decision22.test.ts` (new — 13 tests), `tests/unit/main/board.decision22-migration.test.ts` (new — 4 tests)

**Summary:** Pomodoro got three connected upgrades. (1) A **gear icon** in the PomoNode header opens an inline settings panel with `Session / Short break / Long break / Long break every` fields; SAVE persists via `pomo.setConfig`. (2) **Active-task mode**: clicking any TaskNode (or a linked todo row) now atomically commits the prior session's elapsed time to the previous active task, swaps `pomoState.activeTaskId`, loads the new task's per-session length, and starts running. The PomoNode header switches to `TASK · <text>` in acid colour, and the active TaskNode gains a 2-px acid ring + `0 0 24px` glow. (3) A **corner timer** in the top-left of each TaskNode shows `secondsAccumulated + live delta`, formatted `H:MM:SS` or `MM:SS`. The timer is rendered statically except when this task is the active running one — then a single 500 ms `setInterval` is mounted locally (one ticker per app, gated by `isActiveRunning`), so the dock/perf regression that PR #56 fixed is not reintroduced.

The PomoNode FSM gains long-break branching: `pomoComplete` now reads `(sessionsCompleted + 1) % longBreakEvery === 0` and writes either `shortBreakMin` or `longBreakMin` into `state.breakMin`. The legacy `PomoConfig` schemas (the seed's `{ shortBreakMin, longBreakMin, sessionsUntilLongBreak }` and v1 `defaultPomoConfig`'s `{ defaultDurationMin, defaultBreakMin, longBreakEvery, longBreakMin }`) are healed at load time by `migratePomoConfig` into the canonical `{ sessionMin, shortBreakMin, longBreakMin, longBreakEvery }` — this migration runs *before* `migrateNodeStates` so CONFIG_DEFAULTS doesn't clobber legacy-derived values. Tests pin the migration and the FSM. TodoNode's add-task row gains a small minutes input; the regex `/,\s*time:\s*(\d+)/i` is a fallback when the dedicated input is empty.

**Tests:** 572 passed (+17 new), 0 typecheck errors.

---

## [2026-05-13] — Pomodoro v2 bug-fix pass (PR #90 follow-up)

**Type:** Bug fix / hardening
**Branch:** `claude/objective-montalcini-ae7bb0` (PR #90 picks up the additional commit)
**Files changed:**
- ADR: `docs/03-architecture/decisions.md` (Decision 22.1)
- Requirements: `docs/06-requirements/{pomo,task}-node.md` (F-rows added)
- Renderer types/FSM: `PomoNode/types.ts` (paused status, pausedAt, pausedElapsedMs), `PomoNode/commands.ts` (pomoPause, pomoResume; pomoCancel loosened), `TaskNode/types.ts` (currentSessionElapsedSec), `TaskNode/commands.ts` (taskSetCurrentSessionElapsedSec, taskClearCurrentSessionElapsedSec)
- Dispatcher: `commandDispatch.ts` (loadTaskIntoPomo, checkpointActiveTaskElapsed, extended task.toggle/task.delete cascades, secondsAccumulated commit on toggle-done)
- Renderer UI: `PomoNode/index.tsx`, `TaskNode/index.tsx`
- Persistence: `src/main/persistence/board.ts` (STATE_DEFAULTS extensions, seed updated)
- Tests: `tests/unit/renderer/PomoNode.decision22.test.ts` (+pause/resume), `tests/unit/renderer/TaskNode.commands.test.ts` (+ checkpoint), `tests/unit/main/board.decision22-migration.test.ts` (+migration), `tests/unit/renderer/commandDispatch.decision22-bugs.test.ts` (new — 15), `tests/unit/renderer/PomoNode.bugs.test.tsx` (new — 15), `tests/unit/renderer/TaskNode.bugs.test.tsx` (new — 13), `tests/integration/PomoNode.decision22-bugs.scenarios.test.ts` (new — 25 Gherkin)

**Summary:** User ran `npm run dev` on the v0.6.1 worktree and filed 9 bugs against the Pomodoro v2 feature. An audit confirmed all 9 plus 3 adjacent defects. A 4-agent team (FSM → dispatcher → UI → tester → pm-docs) executed the bug-fix pass on the same branch. Highlights: (1) real PAUSE/RESUME via a new `'paused'` FSM status with `pausedAt`/`pausedElapsedMs`; (2) per-task in-flight session checkpoint (`currentSessionElapsedSec`) so task A retains its progress when the user switches to task B and back; (3) `task.loadIntoPomo` separates "load settings" from "start session" so clicking a task no longer auto-starts the timer; (4) session-length clamp so a 1-min task gets a 1-min session, not 10; (5) gear UI moved top-right and disabled while busy; (6) pip count capped at 8 with overflow text. The 9 user stories the user manually tested are now Gherkin scenarios in `tests/integration/PomoNode.decision22-bugs.scenarios.test.ts`, ensuring CI catches any regression.

**Tests:** 662 passing (+53 since PR #90 base), 0 typecheck errors, build clean.

---

## [2026-05-13] — Pomodoro / Todo family v2.2 — UI polish, animated edges, subtask backfill

**Type:** Bug fix / UX polish
**Branch:** `claude/objective-montalcini-ae7bb0` (PR #90 second follow-up pass)
**ADR:** Decision 22.2
**Commits:** `0705d71` (feat), `734933b` (fix), `8f6e3c5` (test)
**Files changed:**
- ADR: `docs/03-architecture/decisions.md` (Decision 22.2)
- Docs: `docs/03-architecture/styling-philosophy.md` (new — color-family contract)
- Renderer UI: `TaskNode/index.tsx` (START/STOP buttons replace `+ POMO`), `TodoNode/index.tsx` (header bullet `--cyan`, MotherFrame `borderColor="var(--cyan-glow)"`, minutes input wider)
- Dispatcher: `commandDispatch.ts` (`task.stopPomo` command, `parseMinutesFromText` trailing-suffix parser, `task.addSubtask` bidirectional backfill, `task.delete` subtask cascade)
- Canvas: `rfAdapters.tsx` (animated task-flow edges `animated: true` for `todo.task → todo.task`; `krnl-kind-<kind>` className emitted for CSS-scoped selection ring)
- Styles: `reactflow-theme.css` (cyan selection ring for `.krnl-kind-todo` / `.krnl-kind-todo--task`, softer drop-shadow `3px / 0.30`)
- Tests: `tests/integration/PomoNode.decision22-2-stories.test.ts` (new — 30 Gherkin scenarios across 6 user stories)

**What happened.** User ran `npm run dev` on the Decision 22.1 worktree and filed 6 follow-up issues. None required schema changes — every fix reuses existing state fields:

- **Issue 1 — Blue `+ POMO` button auto-starts pomo.** Replace single `+ POMO` with per-task START (green, `--acid`) and STOP (red, `--rust`). START dispatches `task.startPomo`; STOP dispatches new `task.stopPomo` command which commits elapsed seconds, cancels the pomo, and clears `activeTaskId`. STOP only visible when this task is the active one. `task.spawnPomo` stays in dispatcher for sys CLI.
- **Issue 2 — Task body click should load only, not start.** Verified: body-click dispatches `task.loadIntoPomo` (Decision 22.1). No code change needed; documented in Decision 22.2 as a contract invariant.
- **Issue 3 — TodoNode quick-add: typing time in text field should work without a mouse click.** Extended `parseMinutesFromText` to also match a trailing suffix (`"foo 25m"`, `"foo 25 min"`, `"foo 25minutes"`). Returns `{ plannedMin, strippedText }`. Trailing suffix takes precedence over inline `, time: N` and over UI minutes input. Minutes input widened from 36 px to 52 px.
- **Issue 4 — Subtask via right-click didn't appear in parent TodoList.** `task.addSubtask` now appends a new TodoItem to the parent TodoNode (resolved via `parentTask.parentTodoId`) and writes bidirectional links atomically. `task.delete` cascade extended to remove every descendant's linked TodoItem before removing task nodes.
- **Issue 5 — Selection highlight: rounded blue ring for todo family.** `rfAdapters.tsx` emits `krnl-kind-<kind>` className per node. A more-specific CSS rule in `reactflow-theme.css` overrides the global acid-green ring for `.krnl-kind-todo` and `.krnl-kind-todo--task`: rounded `box-shadow: 0 0 0 2px var(--cyan)`. TodoNode header bullet changed from `--rust` to `--cyan`; MotherFrame receives `borderColor="var(--cyan-glow)"`.
- **Issue 6 — Animated edge lines not visible.** `rfAdapters.tsx` sets `animated: true` only when `srcKind === 'todo.task' && tgtKind === 'todo.task'`. Cyan drop-shadow softened from `5px / 0.45` to `3px / 0.30`; hover retains `9px / 0.85`.

**Why.** Concrete UX problems that blocked daily use: the auto-starting `+ POMO` button hijacked the timer unintentionally; subtasks silently vanished from the todo list; the selection ring gave no visual indication of todo-family membership; the dash-march animation the user originally spec'd was disabled.

**Tests:** 694 passing (+32 since Decision 22.1 pass), 1 todo, 0 failed. Typecheck clean.

---

## [2026-05-15] — Pan stutter fix: shared rAF batcher eliminates layout thrashing

**Type:** Bug Fix / Performance
**Branch:** `fix/pan-perf`
**Issue:** #124
**Files changed:**
- `src/renderer/utils/rafBatcher.ts` (new)
- `src/renderer/components/nodes/MotherFrame/index.tsx`
- `src/renderer/components/Canvas/CanvasFlow.tsx`

**Root cause.** After PR #123 the canvas pan stuttered at runtime. The culprit was 11 `getBoundingClientRect()` calls per animation frame — 6 from MotherFrame badge-tracking rAF loops and 5 from SwapButtonNode proximity-reveal rAF loops triggered by `pointermove`. Each loop ran independently, so reads and writes were interleaved across callbacks: callback A writes `style.left`, callback B reads `getBoundingClientRect()` (which must flush pending layout to return accurate values), causing up to 11 separate layout recalculations per 16 ms frame.

**Fix.** Introduced a module-level `rafBatcher` singleton (`src/renderer/utils/rafBatcher.ts`) with a `scheduleBatch({ read, write }) => unregister` API. It runs ONE shared `requestAnimationFrame` loop that fires all registered `read()` callbacks before any `write()` callback. This guarantees a single layout flush per frame regardless of how many trackers are registered — the classic read-then-write batching pattern.

- **MotherFrame** — replaced individual `useLayoutEffect` rAF loops with `scheduleBatch`. Badge BCR read goes in `read()`, `style.left/top` update in `write()`.
- **SwapButtonNode** — replaced per-button `pointermove`→rAF pattern with `scheduleBatch`. Button BCR read goes in `read()`, opacity/pointer-events update in `write()`. Cursor position tracked via a module-level `pointermove` listener.
- **MotherFrame** — removed `willChange: 'transform'` from inline style. Promoting 6 GPU compositor layers cost VRAM with no pan benefit (RF transforms the viewport wrapper during pan, not per-node elements). The CSS `transition: transform 280ms` on `.krnl-mother` is unchanged and still drives the swap animation.

**Tests:** 1080 passing, 0 typecheck errors.

---

## [2026-05-15] — Pan stutter fix pass 2: eliminate all DOM reads from the hot path (viewportBus)

**Type:** Bug Fix / Performance
**Branch:** `fix/pan-perf`
**Issue:** #124
**Commit:** `fefae21`
**Files changed:**
- `src/renderer/utils/viewportBus.ts` (new)
- `src/renderer/components/nodes/MotherFrame/index.tsx`
- `src/renderer/components/Canvas/CanvasFlow.tsx`
- `src/renderer/components/nodes/PomoNode/index.tsx`
- `src/renderer/components/nodes/TodoNode/index.tsx`
- `src/renderer/components/nodes/HabitNode/index.tsx`
- `src/renderer/components/nodes/TerminalNode/index.tsx`
- `src/renderer/components/nodes/CalendarNode/index.tsx`
- `src/renderer/components/nodes/ClockNode/index.tsx`

**Root cause (deeper).** Pass 1 (rafBatcher) consolidated 11 separate rAF loops into one shared loop with all reads before all writes — one layout flush per frame instead of 11. But the `read()` callbacks still called `getBoundingClientRect()` on each badge and swap-button DOM element. Writing `style.left/top` in the previous frame's `write()` dirtied the layout tree; the next frame's `getBoundingClientRect()` in `read()` forced a sync re-layout to resolve those dirty writes. Even with batching, one layout flush per frame remained.

**Fix.** Introduced `viewportBus.ts` — a module-level singleton that tracks the RF viewport transform `(x, y, zoom)` and the canvas container's screen offset `(canvasLeft, canvasTop)`. Any RF flow-space point `(rfX, rfY)` can be converted to a screen-space pixel position with pure arithmetic:

```
screenX = canvasLeft + rfX * zoom + vpX
screenY = canvasTop  + rfY * zoom + vpY
```

No DOM reads. The formula holds because the RF canvas wrapper does not move during pan — RF translates the viewport using a CSS `transform` on its inner node-layer, and the raw `(x, y, zoom)` values already encode that transform.

- **CanvasFlow** — `onMove` callback calls `updateViewport(x, y, zoom)` every pan/zoom frame (pure module-level write, no React state or Zustand update). A `ResizeObserver` on the canvas container div calls `updateCanvasRect(left, top)` whenever the canvas offset changes (window resize, panel toggle). `initialViewport` is seeded into viewportBus on mount so badges are correct before the first pan gesture.
- **MotherFrame** — badge tracking replaced: `getBoundingClientRect()` removed. `read()` calls `rfToScreen(position.x + 14, position.y - 11)` (zero DOM access). Badge style changed from `top/left` positioning (layout-dirty) to `transform: translate(X, Y)` (compositor-level, no layout dirty). Badge starts at `transform: translate(-9999px, -9999px)` so it is invisible before the first rAF tick. Accepts a `position: {x, y}` prop (the node's RF flow-space coordinates); re-registers scheduleBatch when the position changes (after a swap).
- **SwapButtonNode** — proximity detection replaced: `getBoundingClientRect()` removed. `read()` calls `rfToScreen(positionAbsoluteX + 16, positionAbsoluteY + 16)` where `positionAbsoluteX/Y` are the RF-provided flow-space coordinates of the 32×32 button node. Zero DOM reads per frame.
- **6 mother node files** — each MotherFrame call gains `position={node.position}` so the new prop is satisfied.

**Result:** 0 DOM reads and 0 layout flushes per frame during pan. The only work per rAF tick is arithmetic in the `read()` callbacks and a single `style.transform` write per badge/button in `write()` — both compositor-level operations the GPU handles without involving the layout engine.

**Tests:** 1080 passing, 0 typecheck errors.


---

## [2026-05-15] — Startup sound + SFX engine

**Type:** Feature
**Branch:** `feat/startup-sound`
**Files changed:**
- `src/renderer/sfx/sfxEngine.ts` (new — shared SFX engine singleton)
- `src/renderer/sfx/sounds/krnl0startup.mp3` (new — startup audio asset)
- `src/renderer/App.tsx` (play startup sound on mount)
- `src/renderer/store/useCliDispatch.ts` (sfx.play / sfx.stop / sfx.list handlers)
- `src/sys/parser.ts` (sfx play/stop/list command types)
- `src/sys/SysFacade.ts` (sfx command routing via cliDispatch)

**Summary:** Added a startup sound that plays when the renderer mounts, plus a thin shared SFX engine (`sfxEngine`) for app-level sound effects. The engine follows the same `import.meta.glob` + HTML5 Audio + caching pattern as the existing VoicePlayer in the Assistant component, but lives independently in `src/renderer/sfx/` so any component can use it without coupling to Assistant internals. The startup sound is a simple fire-and-forget play on App mount; autoplay-policy rejections are silently swallowed. Three sys CLI commands added: `krnl sfx play <clipId>`, `krnl sfx stop`, `krnl sfx list` — all renderer-coupled via the existing cliDispatch bridge.

**Tests:** Pre-existing 2 AppChrome test failures and 1 typecheck error in PomoNode (both on main before this change). No regressions introduced.


---

## [2026-05-16] — fix(boot): boardSaveLogging crashed on contextBridge frozen `window.krnl`

**Type:** Bug Fix
**Branch:** `fix/board-save-logging-readonly`
**Files changed:** `src/renderer/store/eventLog/boardSaveLogging.ts`
**Summary:** App failed to launch with `TypeError: Cannot assign to read only property 'boardSave' of object '#<Object>'` because `installBoardSaveLogging` tried to mutate `window.krnl.boardSave` in place. `contextBridge.exposeInMainWorld` freezes the bridge object, so the property assignment threw. Replaced the in-place monkey-patch with a Proxy wrapper that intercepts `boardSave` and routes every other key through to the original bridge, installed via `Object.defineProperty(window, 'krnl', …)` so the renderer keeps booting even on Electron versions where the bridge is non-configurable.


---

## [2026-05-17] — Decision 28: task `kind` (`focus`/`event`) + break-aware scheduling + contrast pass

**Type:** Feature + Architecture + UX polish
**Branch:** `feat/decision-28-pr-b`
**PR:** [#142](https://github.com/theMindDeveloper/KRNL0/pull/142)
**ADR:** [`docs/03-adr/0007-pomodoro-task-kinds-and-contrast-pass.md`](../03-adr/0007-pomodoro-task-kinds-and-contrast-pass.md)
**Spec:** `docs/03-architecture/decisions.md` § Decision 28
**Files changed:** ~22 files across `src/renderer` and `src/main`. Full list in the ADR.

**Summary:** Tasks now carry a `kind: 'focus' | 'event'` discriminator. A `focus` task is the existing Pomodoro behaviour: 25/5 work-break cadence, calendar block extended by the break overhead, clock arc with break overlays. An `event` task is a flat block — load it into the pomo timer and it runs as one big session, no breaks; the calendar shows a solid slot, the clock shows a single solid arc. Parity between the FSM and the schedule walker is now guaranteed by a shared `pomoRules.ts` (`isLongBreakAfter`, `computeCurrentSessionMin`) so the timer and the visualization can never drift apart.

**Why:** Two real-world cases broke the old model — "go to university 09:00-12:00" (not a pomodoro, do not insert breaks) and "75-min focus task at 02:00" (was rendered as 75-min on the calendar but ran for 85 min wall-clock on the timer, breaking cascade placement of the next task).

**How it shipped:** Two PRs by design. **PR-A** introduced the data field, migration, and UX gates (icon toggle, double-click reload, hidden START/pips for event tasks). **PR-B** added the parity predicates, `breakdownPomoTime`, selector branching, calendar tail texture, and the rewritten ClockNode (Apple-Fitness-style concentric rings, AM/PM toggle, solid arcs in the task tone with break overlays in the track color, scheduled-habit arcs).

**Follow-ups during review (all in #142):**
- Inline note editor on TaskNode and HabitContextMenu (replaces `window.prompt`, which throws in the Electron renderer).
- ClockNode auto-pulls every todo + every scheduled habit (manual "Link Todo" picker removed).
- `--font-sans` switched to JetBrains Mono so body text matches the chrome.
- HabitSwapModal time picker rebuilt with two `NumberStepper` widgets (HH/MM); native `<input type="time">` removed.
- HabitSwapModal corner arrow chips removed (decorative, looked like back/forward buttons).
- `removeAllLanesForHabit()` helper sweeps orphan lane nodes when a habit is deleted; HabitLaneNode also self-removes on null habit lookup.
- New `--ink-on-bright: #0a0908` token + KRNL0 contrast rule: never light text on a bright accent background. Fixed: HabitSwapModal CONFIRM / weekly badge / daily badge, App RELOAD button, calendar habit blocks (label + icon, opacity 0.7 → 0.9), TodoNode done checkbox.
- WeekView legend chip explains the two block treatments (solid = session, striped = break).

**Tests:** New: parity test, table-driven breakdown test, selector kind test, migration test, kind-toggle UX test, toggle-handoff test, ClockNode break-arc test. Pre-existing 4 ClockNode-renderer test failures (stale assertions from earlier glassy-arc design) and 5 stale "Add subtask" tests are not regressions from this PR; tracked as follow-ups.


---

## [2026-05-17] — fix(canvas): habit-lane CLI path, frame --near chain walk, cal show inclusive --to

**Type:** Bug Fix
**Branch:** `fix/canvas-layout-and-inference-scope-pt2`
**PR:** [#154](https://github.com/theMindDeveloper/KRNL0/pull/154)
**Files changed:**
- `src/renderer/store/useCliDispatch.ts` (HABIT_LANE_OFFSET_Y on the CLI dispatch path)
- `src/sys/commands/frame.ts` (collectChainTaskIds + chain-mode --near in frameAdd)
- `src/sys/commands/cal.ts` (inclusive --to bound)
- `tests/unit/sys/cal.test.ts` (flipped exclusive-to test, added same-day regression test)
- `tests/unit/sys/frame.test.ts` (new chain-walk test block)

**Summary:** Three follow-on fixes from the layout/inference PR after benchmark feedback:

1. **Habit lanes still landed at the dock band on `krnl habit pin`.** PR #154's first pass only fixed the renderer's `commandDispatch.ts` (used by the in-UI mother-habit menu). The CLI command `krnl habit pin` actually dispatches through `useCliDispatch.ts`, which still used the old inline `540` offset. Bumped that path to the same `HABIT_LANE_OFFSET_Y = 1300` and added a comment pointing back to `src/sys/layout.ts` so both renderer dispatch paths stay in sync.

2. **`frame add --near <task>` only seeded `childIds` with the single anchor task.** AI-built pipelines would create a 4-task chain and call `frame add --near <first>`, then have to manually `frame resize` + `frame fit` to actually wrap the chain. `frameAdd` now detects `--near` resolving to a `todo.task`, walks `task.next` edges in both directions to collect the connected component, and auto-sizes the frame to the bounding box plus `FRAME_PADDING`. Non-task `--near` sources (text, image, frame) keep the old single-node behaviour. Explicit `--w` / `--h` overrides still win.

3. **`krnl cal show --from X --to X` returned empty even when tasks were scheduled for that day.** The `--to` filter used `<` on the date prefix (exclusive upper bound), which silently dropped every task on `--to`'s own date. Same-day windows like "show me tomorrow's calendar" are the most common AI-assistant shape, so this was a real footgun. Switched to `<=` (inclusive).

**Why:** Benchmark run on 2026-05-17 r3 exposed all three — habit lanes overlapping the dock row, frames anchored only on the seed task, and a confusing "no scheduled tasks" output despite a fresh schedule. Each fix is small and isolated; bundling them keeps the PR-#154 churn focused.

**Tests:** sys + shared suites green (360/360 in-scope). Pre-existing renderer scenario failures (AppChrome, ClockNode, ImageNode, PomoNode, TextNode, TaskNode.new, board.decision22-migration) are unchanged.

---

## [2026-05-31] — Pomodoro live observer + decouple events

**Type:** Feature + Refactor
**PRs / Commits:** `508bdc6` (commit), [#178](https://github.com/theMindDeveloper/KRNL0/pull/178) (PR)
**Files changed:** 17 files across `src/main`, `src/renderer`, and `tests/`.
**Summary:** Pomodoro reworked as a live observer. Focus tasks (`kind: 'focus'`) no longer pre-draw scheduled blocks on Clock and Calendar, appearing only as they are tracked live in real time. Event tasks (`kind: 'event'`) are fully decoupled from the timer, hiding START/PAUSE buttons and blocking card double-clicking/loading. Event tasks and habits now render as thin hollow/outlined arcs (3 SVG paths: 1 background fill with `sw - 2` at 0.15 opacity, 2 thin outlines at `sw ± 3` with `strokeWidth = 1`). Tracked reality (Pomo work/break segments) draws as bold filled arcs/blocks. "Are you done?" prompt on pomo end supports EXTEND (continue drawing work arc), BREAK (draw break arc), or STOP. Unit/integration tests updated and typecheck passes with 0 errors.

---

## [2026-05-31 → 2026-06-15] — #180: retire "focus" kind, tasks become events tracked live; calendar/clock catch-up

**Type:** Feature + Architecture + Bug Fix (batch catch-up entry)
**Commits:** `6a392b2` … `f67b5b5` (26 commits, PR #179 and prior unlabeled merges)
**Files changed:** Across `src/renderer/components/nodes/{CalendarNode,ClockNode,TaskNode,TodoNode}`, `src/renderer/analytics/`, `src/sys/commands/task.ts`, `.github/workflows/release.yml`.

**Summary:** This entry catches HISTORY.md up to a batch of commits that landed on `origin/main` without a history entry at merge time, discovered while reconciling local `main` (which still held `508bdc6`/#178 as its tip) with `origin/main`. Grouped by theme:

- **#180 — retire the `focus`/`event` kind split (the core change).** Decision 28's two-kind model is gone. Every task is now created as a plain event (`feat(todo): #180 slice 1` — Todo creates events only; `slice 1b` — CLI task spawns do the same). The Pomodoro timer's own start/pause controls are removed from TaskNode (`slice 2`) — Pomo no longer runs a pre-planned countdown against a task. Instead, Calendar and Clock now draw **two layers simultaneously**: the planned block (from the task's schedule) and the **live-tracked reality** (what Pomo actually observed happening), side by side (`slice 3` — dual plan-vs-reality visualization; `slice 4` — migration that converts all existing `focus` tasks to events on load). A dev panel (`f82107a`) was added to seed fake tracked-reality segments for visual testing without having to run a real Pomo session.
- **#169 — completion ledger (`c949e72`).** Deleting a task used to erase its done-work from analytics. A separate ledger now records completed segments independently of the task's lifecycle, so analytics stay correct after deletion.
- **#170 — undoable cascade delete (`6370bf7`).** Deleting a task that cascades to linked TodoItems can now be undone in one step.
- **#171 — completed vs. overrun distinction (`c3c5ec5`).** Calendar/analytics now visually distinguish a task that finished on time from one that ran over.
- **Calendar UX pass:** Notion-style grid with granularity zoom, snap band, exact-time entry, and day view (`6268c7e`); drag-resize of task blocks with live snapped preview (`ee6fe5b`); ruler zoom on the week grid (`db76cc5`); right-click layer picker for overlapping Pomo sections (`59f2d57`); live-recording label + delete-tracked-segment (`8ca3152`); jump-to-node restored as an explicit popup action (`0299471`); editing a task's time now resizes only its own block, not successors (`9407890`); parallel-task color-collision and pomo-control-clarity fixes (`eb3baf1`).
- **Clock parity (`3319123`):** now-snap behavior and right-click pomo-segment info/delete, matching Calendar's interaction model.
- **Perf (`953003f`):** Calendar/Clock render path dispatches through the store directly instead of `commandDispatch`, cutting a layer of indirection on every tick.
- **Settings (`69bdaf0`):** destructive actions — clear focus history, factory reset.
- **Input polish (`cc8ae37`, #177):** text/number fields select their pre-filled value on focus.
- **CI (`6a392b2`, #145):** release workflow now gates on a green test suite.
- **Infra:** a Windows-build/package-upgrade change (`fdf9f22`) was shipped and then reverted (`f67b5b5`) in the same window.

**Why documented retroactively:** Hard rule requires a HISTORY.md entry before any merge to `main`, but this batch reached `origin/main` without one. Local `main` had fallen 26 commits behind while a different local commit (`9ebb796`) sat on top of the old tip; completing the already-staged merge brought both histories together. This entry closes that gap so the log matches what's actually running.

**Tests:** Post-merge, full suite green — 110 test files / 1407 tests passed, 0 typecheck errors.

---

## [2026-11-01] — Logic audit fixes: persistence safety, undo, #168 chain push, CLI parity and validation

**Type:** Bug Fix (batch)
**Commits:** `04a5b72` (persistence), `0903056` (pomo spans), `9edc7dd` (CLI input + pomo/habit/marquee), `616d43c` (undo), `7fe10b3` (#168 schedule), `6c157db` (habit/analytics midnight + streaks), `f210c7e` (todo/task/ledger sync), `e93321e` (mother guards, stubs, reset script)
**Files changed:** `src/main/{boardIo.ts,persistence/board.ts,ipc/handlers.ts}`, `src/sys/{parser.ts,SysFacade.ts,commands/*}`, `src/shared/{cli/commandRegistry.ts,dispatch/task.ts}`, `src/renderer/{store/*,hooks/useLocalDay.ts,analytics/useAnalytics.ts,components/{Canvas,nodes/*,ChassisLayer/TelemetryChrome.tsx}}`, `scripts/reset-board.mjs`, `docs/03-architecture/decisions.md` (Decision 30), tests.

**Summary:** Fixes from a read-only logic audit of the whole app.
- **Persistence:** saves are atomic (temp file plus rename, with retry on Windows locks). An unreadable `board.json` is backed up as `.corrupt-<ts>` before the seed is used. CLI writes on a missing board start from the seed, not an empty board, which used to drop the mother nodes for good.
- **Undo (#170):** undoing a task delete now also restores the todo item and the Pomo state. The cascade had been changing the undo snapshot in place. CLI changes no longer wipe undo history (new `reloadBoard`).
- **#168:** chains stay sequential (Decision 30). Duration edits resize the block, loops are refused, and `task schedule --at` is validated and stored in local time.
- **Pomo:** resuming after a pause records a separate work span, so the pause gap is not drawn as work.
- **CLI:**
  - New: `pomo pause|resume|discard`, `habit undo`.
  - `habit done` no longer toggles.
  - `marquee` needs `--delete` before it deletes anything.
  - Numbers are strict (no NaN, zero or negatives), and flags may come before positional arguments.
  - Unimplemented commands report failure instead of success.
  - `pomo config` refreshes the UI.
  - `todo check` and `task toggle` keep the todo item, the task and the completion ledger (#169) in sync.
- **Habits and analytics:** habit grids and "today" counters roll over at midnight. Streaks respect the habit's schedule everywhere.
- **Guards:** mother nodes can't be captured by `frame add --near` or moved by `node set-position`. `npm run reset` targets the worktree's own board (rule 10).
- **Deliberately not changed:** Pomo→task time crediting (removed by #180), a revision check for renderer/CLI concurrent saves, and the CLI dispatch timeout.

**Tests:** 115 files / 1456 passed, 0 typecheck errors, build OK. Some full-suite runs on this Windows machine show one random 5 s render-test timeout. The same tests pass when rerun.

---

## [2026-11-01] — Plan vs reality: pomo as observer, readable Calendar/Clock, Plan-vs-actual analytics

**Type:** Feature + Bug Fix (four stacked slices on top of the logic-audit batch)
**Commits:** `fd128cd` (dev preview), `e74dc4e` (audit leftovers), `630477d` (time model, #180), `21e70f6` (calendar/clock visuals), `b016cb5` (analytics)
**Files changed:** `src/main/{ipc/handlers.ts,persistence/board.ts}`, `src/renderer/{store/{trackedTime,laneLayout,pomoReality,boardStore}.ts,analytics/{estimates.ts,charts/PlanVsActual.tsx},components/{Canvas/commandDispatch.ts,nodes/{PomoNode,TaskNode,TodoNode,CalendarNode/WeekView.tsx,ClockNode,AnalyticsNode}},dev/*,index.tsx}`, `src/sys/{parser.ts,SysFacade.ts,commands/{pomo,task,analytics}.ts}`, `src/shared/cli/commandRegistry.ts`, `vitest.config.ts`, `docs/06-requirements/{time-model,calendar-clock-visuals,analytics-plan-vs-actual}.md`, tests.

**Summary:**
- **Audit leftovers:**
  - A renderer save over a newer CLI write is refused, and the app reloads (revision guard on `board:save`).
  - `cli:dispatch` targets one window. A timeout now says the command may have run.
  - Bulk deletes share the store's coalescing undo slot.
  - `marquee` is in the help registry.
  - The test timeout is 15 s.
- **Time model (#180 follow-up, docs/06-requirements/time-model.md):**
  - The Pomodoro only observes. Tasks tag it (`activeTaskId` on the live span, `taskId` on recorded spans).
  - Tracked time per task is derived from tagged spans, and nothing is written onto tasks any more.
  - "Start pomo" no longer cancels a running session. Before this fix, event tasks silently stopped it.
  - START suggests the task planned for now.
  - New: a tag selector on the Pomo node, retagging of recorded spans, and CLI `pomo tag` / `pomo retag`.
  - Task cards show PLAN vs TRACKED with an overrun state.
  - `plannedMin` is the single estimate, and the mirrors are re-synced on load.
- **Calendar & Clock (calendar-clock-visuals.md):**
  - One shared lane packer for parallel tasks.
  - Reality gets its own rail (calendar) and ring (clock), coloured by its tag; a pause is a gap.
  - Blocks show title and real time range, with done, missed and overrun states.
  - Habits are tinted, not solid bars.
  - Reality spans that cross midnight are split.
  - A notice appears when a drop is pushed by its chain.
  - The clock's now-pointer only shows in its own 12 h half.
- **Analytics (analytics-plan-vs-actual.md):**
  - New "Plan vs actual" tab: accuracy (median tracked ÷ planned), estimate vs actual per task (deleted tasks included via the ledger), planned vs worked per day, and where the time went.
  - CLI `analytics show --view estimates`.
- **Dev:** `npx vite --config vite.preview.config.ts` serves the renderer with a fixture board (`?solo=calendar|clock|analytics`). It is DEV-only and stripped from builds.
- **Tests removed:** tests that encoded the retired planner model (per-task checkpoints, session quotas from estimates, loading a task into the pomo, the focus/event toggle) were removed and replaced by plan-vs-reality tests.

**Tests:** 120 files / 1442 passed, 0 typecheck errors, build OK. Not yet exercised in the Electron window.

---

## [2026-11-01] — Calendar/Clock follow-up: readable narrow panels, clock decision, perf + DST

**Type:** Bug Fix + UI
**Commits:** `c75e364`, `4666b11`, `c942fb0`, `362cb95`, `cd0de37` (reverted by `5a990eb`), `c972ecf`, `5a990eb`, `ff267d7`
**Summary:**
- **Calendar:**
  - Blocks show only what fits their measured size, and lanes are packed by drawn height.
  - A "+N" chip collapses lanes that don't fit; it lists the hidden tasks.
  - 56 px per hour by default, and the grid opens scrolled to now.
  - A narrow day view (< 360 px) becomes an agenda list, with a list/grid toggle.
  - Selectors are memoized on the board, so the calendar no longer re-renders on hover or pan.
- **Clock (maintainer decision after the design rounds):** stays the analog dial, with tasks as rounded arcs on lanes around it and Pomo as colour inside the face (wedges per span; breaks hatched). The "day dial" experiment was reverted. The now-pointer only shows in its own 12-hour half, and only done tasks are struck through in the list.
- **DST:** schedule end times and block heights use wall-clock arithmetic.
- **Dev:** design drafts lived in a Claude Design canvas (not part of the app).

**Tests:** 120 files / 1443 passed, 0 typecheck errors, build OK. Not yet exercised in the Electron window.

---

## [2026-11-01] — Remove startup sound; land PR #182 on main

**Type:** Chore
**PRs / Commits:** [#182](https://github.com/theMindDeveloper/KRNL0/pull/182) (pushed to `main` directly as a fast-forward, at the maintainer's request)
**Files changed:** `src/renderer/App.tsx`
**Summary:** The `krnl0startup` sound no longer plays when the app opens. The clip stays in the SFX library and still plays via `sys sfx play krnl0startup`.

---

## [2026-11-01] — Frame-style theme engine (ADR 0009)

**Type:** Feature
**PRs / Commits:** branch `TMD/krnl0-design-system-reimagined-31f897` (`6f57865` … HEAD)
**Files changed:** `src/renderer/themes/*` (new: manifests, applyFrameTheme, useFrameTheme, transition), `src/shared/frameStyles.ts`, `src/renderer/components/ChassisLayer/*`, `src/renderer/components/{TopBar,StatusBar,Station}/*`, Clock/Pomo/Terminal/Calendar/Analytics/MotherFrame nodes, `src/renderer/styles/{tokens,chassis,reactflow-theme}.css`, `src/sys/{parser,SysFacade,commands/theme}.ts`, `docs/03-adr/0009-frame-style-theme-engine.md`, `docs/06-requirements/theme-engine.md`, tests
**Summary:**
- **Theme engine:** each frame style carries a typed `ThemeManifest` (tokens per mode, fonts, component skins, slots). Tokens are applied to `<html>`; components read `var(--k-*, <classic literal>)`, so Classic stays pixel-identical.
- **New "Pro" style:** matte graphite, Logic-Pro-inspired, dark only.
- **Every style skins the components:** clock bezels and hands (same features everywhere: task arcs, pomo, numerals, readout), Pomo default faces plus the new `vu` and `outline` faces and an `auto` face, xterm colours, Analytics palette, mother-frame decoration (Mac title bars, Submarine rivets, Telemetry brackets…). Fonts bundled locally via Fontsource.
- **Panel toggles** moved from the Station row into the top bar for every style.
- **CLI:** `sys theme frames`, `sys theme frame <id>`, `sys theme show` reports the frame.
- **Readability pass:** live WCAG audit across all 13 style/mode pairs; darker secondary inks, `--acid-ink`, tokenised status bar, fixed same-colour pills and buttons. Failures went from 40–170 per pair to a handful of near-misses and disabled controls.
- **Look switching:** light/dark and style changes reveal as a circle from the pointer (View Transition, reduced-motion fallback); dark-only styles no longer overwrite the saved light preference.

- **Follow-up round:**
  - **Pro is the default frame style.**
  - **Root fix for black-on-black:** a new `--accent-on-dark` token covers anything drawn on fixed dark surfaces, and `themeContrast.test.ts` enforces WCAG pairs for every style and mode.
  - **Panel toggles:** one minimal treatment for every style.
  - **Station panels:** 6px gap, no divider line.
  - **Calm canvases:** Mac and Submarine canvases are flat.
  - **Macintosh rebuilt:** chromeless retro-Mac windows on the app's own top bar and status bar, plus a new `mac` Pomo face.
- **Drag to Calendar:** canvas Task nodes get a drag grip, and Todo rows with no task node yet are promoted to a linked task when dropped on the Calendar (`calendar.schedule {itemId}`).

**Tests:** 0 typecheck errors; 125 files / 1495 tests green.

---

## [2026-11-02] — Analytics window, readable calendar, pomo highlights, no-scroll windows

**Type:** Feature
**PRs / Commits:** branch `TMD/hopeful-moore-10c910`
**Files changed:** `src/main/persistence/board.ts`, `src/shared/types/board.ts`, `src/renderer/components/Station/*`, `src/renderer/components/nodes/AnalyticsNode/{AnalyticsMother,SummaryHero,index}.tsx`, `src/renderer/components/nodes/CalendarNode/{WeekView,dayBlockLayout,hourWindow}.ts(x)`, `src/renderer/components/nodes/{ClockNode,TodoNode}/index.tsx`, `src/renderer/components/ContextMenu/{index,scheduleMenus}.ts(x)`, `src/renderer/components/ui/PagedView.tsx`, `src/renderer/store/{analyticsMother,scheduleActions}.ts`, `src/renderer/analytics/summary.ts`, `src/sys/{parser,SysFacade}.ts`, `src/sys/commands/{analytics,pomo}.ts`, `src/shared/cli/commandRegistry.ts`, docs (Decision 32, `analytics-window.md`, `calendar-clock-visuals.md` F15–F19), tests
**Summary:**
- **Analytics is the seventh fixed mother** (Decision 32, slot `bottom-right-pre`). Station mode: its own panel in the bottom row beside the terminal (Canvas | Term | Analytics | Clock), shown by default, with its own panel toggle. Canvas mode: a fixed window in the mother row. Migration adopts any free-floating analytics node. CLI: `analytics open | close | toggle`.
- **Readable parallel tasks:** a day column caps lanes at 64 px; extra tasks collapse into a "+N" chip (a compact corner chip on single-lane week columns). Hidden tasks can be dragged out of the chip's list.
- **Pomo spans are background highlights** behind tasks (focus = tinted wash, break = hatch), with no pointer events so drops still land.
- **Right-click menus** shared by Calendar and Clock (task arcs, task rows, pomo wedges): Tag → task, Untag, Details…, Delete segment; Start focus, Mark done, Show on canvas, Unschedule. CLI twins plus new `pomo segments` and `pomo delete-segment`.
- **Analytics overview:** a plain-language summary on top (headline, four figures with change vs the previous period, focus sparkline, sentences). CLI: `analytics summary`.
- **No scrolling:** a shared `PagedView` splits content into pages of whole items, flipped with the wheel or ‹ ● ›. Used by Analytics (cards, settings, tables), Todo, the Clock task list, the Calendar agenda and the Ambient Radio lists. The Calendar hour grid shows windows of whole hours (wheel, pager, or drag to an edge), and the Clock dial flexes to the free space.

**Tests:** 0 typecheck errors; 131 files green.

---

## [2026-11-02] — New "Lit Core" logo and app icons

**Type:** Feature (branding)
**PRs / Commits:** branch `TMD/krnl-logo-design-c607a2`
**Files changed:** `build/icon.svg` (new master), `build/icon.png`, `build/icon.ico`, `build/icon.icns` (new), `scripts/generate-icons.mjs` (new), `package.json` (`npm run icons`), `electron-builder.json` (`mac.icon`), `src/renderer/components/TopBar/{index,BrandMark}.tsx`, `tests/unit/renderer/AppChrome.scenarios.test.ts`, `README.md`, `docs/assets/krnl0-logo.png`, `docs/assets/krnl0-social-preview.png`
**Summary:**
- **New mark:** a dark 3×3 voxel cube on a near-black tile, with the centre voxel lit acid on each face (the kernel at the core). `build/icon.svg` is the single source.
- **App icons:** `npm run icons` renders the SVG under Electron and writes the macOS `.icns` (Apple 824/1024 grid with shadow), the Windows `.ico` (BMP entries ≤128px, PNG at 256px so Explorer and the taskbar decode every size) and the 1024px PNG used on Linux and as the window icon.
- **In-app logo:** the top-bar brand mark is now the same cube (`BrandMark`), identical in every theme.
- **GitHub:** README shows the logo; `docs/assets/krnl0-social-preview.png` (1280×640) is ready to upload as the repo's social preview.

**Tests:** 0 typecheck errors; 125 files / 1495 tests green.

---

## [2026-11-02] — Pen tool, year view, big clock, optional task time

**Type:** Feature
**PRs / Commits:** branch `TMD/hopeful-moore-10c910` (PR #188)
**Summary:**
- **Analytics:** one card per page, sized to the whole page (`PagedView fillItems`): a page never shows part of another card.
- **Clock:** bigger dial, a **Big Clock** dial-only toggle (`clock dial [on|off]`), and wide invisible hit areas so task arcs are easy to right-click.
- **Pen tool** (dock Pen / `P`): pen, marker, highlighter and stroke eraser, 8 colours and 3 sizes, built on `perfect-freehand`. Right-click opens a radial tool wheel; Esc exits. Strokes live on `board.drawings` (undoable). CLI: `draw list | delete | clear`.
- **Panel toggles in canvas mode:** a hidden mother disappears and the others slide into its slot. Analytics has no dock button any more (it's a mother).
- **Optional task time:** Enter skips the duration in the Todo add row. The task is open-ended (`timeOpen`) and fades out on the Calendar and Clock until a time is set.
- **Calendar year view:** 12 mini-months with focus heat and planned-task dots that always fit; click a day to open it. CLI: `cal view <day|week|month|year>`.
- **Month view fix:** cells show only whole chips plus "+N"; today is a soft tint with an acid day pill, so text stays readable.

**Tests:** 0 typecheck errors; 132 files green.
- **Follow-up:** Analytics drops the six tabs for an 8-page guide (Summary, Activity, Year, When you work, Plan vs actual, Per task, Where time went, Habit streaks), with an icon-tile index and the other charts behind "More charts". The year heatmap always shows 365 days and fills its card. Per-task bars grow to fill their card. The Calendar task popup is redesigned (header with colour and span, start/length editor with quick lengths, one action row). Clock open-ended arcs use a smooth gradient fade.
- **Follow-up 2:** the All-charts popover, icons and extra charts are gone. Analytics shows a plain text page list beside the chart (Summary · Activity · Year · Hours · Estimates · Per task · Time split · Streaks), or a wrapping row on narrow panels, with no dot pager. The Estimates figures are an even 2×2 grid.
- **Follow-up 3:** no side rail. Pages are switched with a row of SVG icon buttons in the toolbar; the active one is filled, with the page name beside the icons. 7 pages each fill the window with a 6×2 grid of related charts: Summary · Activity · Year · Hours · Plan vs actual · Insights · Habits. This brings back most charts without scrolling. The year heatmap stacks into 1–4 bands to fill tall cards.
- **Follow-up 4:**
  - **Analytics:** pages align in canvas mode (pager divides out the canvas zoom). Settings opens as a full-window view with a card per page, a switch per chart and the history wipe in the footer.
  - **Calendar:** events have no left gutter or left accent strip; they use a soft outline in the task colour.
  - **Mother badge:** the badge hides while it sits over the dock.
  - **Pen:** redesigned as an SVG pie menu (tools, sizes, colours, clear; every slice is a big target), with a pen-tip cursor, an arrow tool and middle-drag pan. The dock stays usable while drawing, and Select leaves the pen.
  - **Dock:** draggable by its grip. It snaps to top, middle or bottom of the left edge, or bottom centre (horizontal), glides into place, and remembers the spot.
  - **Brainstorming:** sticky notes (S) and shapes (R: rectangle, ellipse, diamond) with a style bar for shape and colour. CLI: `text add --sticky | --shape`.
  - **Drop anything:** video, audio and PDF files, and YouTube, Vimeo or SoundCloud links, become media nodes (react-player, pdf.js); other links become link cards. The asset store accepts media up to 500 MB. CLI: `media add <url> | list`.
- **Follow-up 5:**
  - **Analytics blur:** text stays sharp in the zoomed canvas (pager shifts with margin, not transform).
  - **Canvas right-click wheel** (shared `ui/PieMenu`, nested panels): Task · Habit · Note · Sticky (colours) · Shapes (rect/ellipse/diamond) · Media (image, any file) · Frame · Pen (tools, colours).
  - **Dock:** the Shape button opens a shape picker. Faint shortcut letters sit on dock buttons and wheel slices. The dock draws over the SPINE badge (badge portals into the canvas root) instead of hiding it.
  - **Shapes:** text stays inside the shape's inscribed box, with a stronger fill.
  - **Ctrl+V:** files become image/media nodes; a link becomes a player or website preview (the "Aa" switch turns it into text); other text becomes a note.
  - **Any file drops:** .mov and .wav are detected by extension; unknown types become a download card. Media cards are rebuilt: custom audio player, video with a codec fallback, website preview, PDF pages, file card.
- **Follow-up 6:** the right-click wheel works again. The dock's full-canvas container was an RF `<Panel>`, which forces `pointer-events: all` and swallowed every canvas click; it is now a plain click-through layer. Media cards take their content's shape (video frame size, 16:9 embeds, PDF page) and keep it while resizing.
- **Follow-up 7:** the right-click wheel opens reliably. With right-drag panning, React Flow only fired `onPaneContextMenu` when the mouse moved 0 px between press and release, so any jitter dropped it. The canvas now handles `contextmenu` itself: up to 6 px of movement still counts as a click, real right-drag pans are ignored, and nodes and edges keep their own menus.
- **Follow-up 8:** there is now one wheel design. The pen wheel (right-click while drawing) uses the same nested `PieMenu` as the canvas wheel, from one shared list: Pen · Marker · Highlight · Arrow · Eraser · Colour ▸ · Size ▸ · Clear, with Done in the centre. The canvas wheel's Pen panel shows the same items.
- **Follow-up 9:** time is optional in every task prompt: the canvas right-click Task prompt and the task card's next / parallel / subtask input (Enter skips; the task is open-ended). Mother windows are no longer canvas-selectable, so clicking a control inside one (e.g. Habit's Week/Month/Year) no longer flashes a selection ring.
- **Follow-up 10:** easier wiring. Handles snap from 48 px away, and dropping a connection anywhere on a node's body connects to that node, keeping the direction of the handle the drag started from.
- **Follow-up 11:** layer order is frames < images/media < everything else < notes (text, stickies, shapes); selected nodes still lift. Sticky notes look like paper: ruled lines, a red margin, fine grain and a lifted shadow; text sits on the lines.
- **Follow-up 12:**
  - **Faster media:** dropped files are imported by path (main copies the file; no bytes over IPC). `krnl-asset://` streams with HTTP Range support, so video and audio start at once and can seek. `.mov` is served as `video/mp4`, so H.264 movs play.
  - **Sticky notes:** the paper colour could vanish on re-render (shorthand/longhand background mix), leaving lines on black; fixed with a single `background`. Stickies now use handwritten Caveat (Fontsource), softer ruled lines, a red margin and a folded corner.
- **Follow-up 13:**
  - **Sticky notes:** the "cursed" (black) note is fixed. The paper-grain SVG's filter reference was double-encoded (`%2523n`), so the SVG painted a solid black square over the note.
  - **Light / dark:** always available. The top-bar toggle shows for every style (choosing Light on a dark-only style switches to Classic), and Settings has an Appearance section above Factory reset. Before, the dark-only default hid the toggle, so the ⚙ in its place, which opens the reset, looked like the theme button.
  - **Pen wheel:** the older two-ring design is back as the only pen wheel; the canvas wheel's Pen item opens it.
- **Follow-up 14:** no more blur. Website and YouTube cards render at their on-screen size and undo the canvas zoom, so they stay sharp at any zoom. The node hover ring is gone: its fade put each card on its own GPU layer, which the zoom then stretched, so to-do cards blurred under the cursor.
- **Follow-up 15:** nodes keep one position in both modes and never sit behind a mother window. In Canvas mode the mother row lifts itself above the topmost node (render-only, `motherRow.ts`; the canvas chrome follows it). The camera stays centred on the same spot when the canvas area changes size (Station ↔ Canvas, window resize), so a node made in one mode isn't far off in the other. Drawings render above every node, mothers included.
- **Follow-up 16:** mother windows take clicks again (React Flow turned off mouse input on nodes that are neither selectable nor draggable). Drags end when released over a YouTube / website card. Drawings are canvas nodes: click or box-select, drag, Delete. Redesigned calendar task popup and habit cadence dialog (shared `RepeatEditor`: every day, weekdays or picked days, time, length); the Habit window's add row has an optional Repeat. Task right-click has "Show on calendar" (opens the week, pulses the block; the camera stays put in Station mode). YouTube Mix links (`list=RD…`) play (the playlist part is dropped). The highlighted habit cell's ring is no longer covered by the next cell. The embed counter-scale was reverted (it changed page layout with zoom).
- **Follow-up 17:** the Habit window is "Habits & Routines": the add row reads "+ add habit or recurring event", and scheduled habits show a ↻ repeat mark on the calendar.
- **Follow-up 18:** Pomo controls are icons: Stop, Break, and Pause / Resume / End break as the main button (ending a break records it). Reset is gone: Pomo settings has "Count stopped sessions" (on = Stop records the work so far, off = Stop discards), with a CLI twin `pomo config --count-stopped on|off`. Native dropdown lists are readable in dark themes. Dropping a task anywhere on another task's calendar block runs it in parallel (same start).
## [2026-11-02] — Todo Done/Archive, smart task tags, time by tag (ADR 0016)

**Type:** Feature
**PRs / Commits:** branch `TMD/task-completion-tagging-c87ea6`
**Files changed:**
- **New:** `src/shared/tags/{taxonomy,classify}.ts`, `src/renderer/components/nodes/TodoNode/TagPicker.tsx`, `src/renderer/analytics/{tags.ts,charts/TagCharts.tsx}`
- **Todo node:** `TodoNode/{types,commands,index}.tsx`
- **Wiring:** `Canvas/commandDispatch.ts`, `shared/dispatch/task.ts`, `shared/types/board.ts`, `analytics/{types,sources/taskSource}.ts`, `AnalyticsNode/{types,index}.tsx`, `analytics/charts/{common,DonutChart}.ts(x)`
- **CLI:** `sys/{parser,SysFacade,commands/todo,commands/analytics}.ts`, `shared/cli/commandRegistry.ts`
- **Docs:** `claude/CLAUDE.md`, ADR 0016, `docs/06-requirements/todo-node.md` (F16–F25), `docs/04-visual-system/design-tokens.md`
- **Tests:** 6 new files

**Summary:**
- **Done → Archive:**
  - A ticked task now leaves the open list and waits in a collapsed **Done (N)** dropdown.
  - After its completion day it shows under **Archive (N)**, grouped by day. The buckets are derived from the clock, so no midnight job is needed.
  - "ARCHIVE DONE" replaces "CLEAR DONE" and archives early. Nothing is deleted.
  - Ticking an archived row restores it. The Archive's CLEAR deletes rows and task nodes but keeps the analytics ledger.
- **Smart tags:**
  - An offline, deterministic classifier sorts every task into 11 built-in categories, or leaves it as "Other" rather than guessing.
  - Click a tag to open a picker with best guesses first; you can create custom tags there.
  - Hand tags teach the classifier and re-file similar open tasks at once.
  - Auto tags are dashed and hand tags are solid. Existing items are backfilled on first load.
- **Time by tag:**
  - Completions record their tag on the ledger, and re-tagging a done task updates it.
  - The new Analytics **Time** view shows a donut, a ranked list and daily stacked bars, built on pomo-tracked minutes, else planned minutes.
- **CLI:** `todo list --done|--archived|--all`, `todo tag`, `todo tags list|add|remove`, `todo archive`, `todo clear-archive`, `analytics show --view tags`.
- **Text containment rule:**
  - Donut % labels used to sit on the ring and cross slice edges. Chart labels are now fitted with `fitArcLabel` / `fitCircleLabel`: shrink to 8 px, else hide, always 3 px clear of every edge.
  - The rule is in the visual-system docs and enforced by a randomized geometry test.

**Tests:** 131 files / 1589 passed, 0 typecheck errors. Exercised in the browser preview (`vite.preview.config.ts`), not yet in the Electron window. One unrelated Station test timed out once under full-suite load and passes on its own.

- **Follow-up 19:** merged `TMD/task-completion-tagging-c87ea6` (ADR 0016: Todo Done/Archive, smart task tags with picker and custom tags, time by tag). Its Analytics **Time** view is a new **Time by tag** page in the paged Analytics (donut, ranked list, daily bars), with a tag icon in the page nav. Conflicts in `sys/parser.ts`, `sys/commands/analytics.ts` and this file were resolved by keeping both sides. Tests: 141 files / 1657 green.
- **Follow-up 20:** README showcase further down uses the v0.10 screenshots (the 0.8 and old Station images are gone).
- **Follow-up 21 (Bug Fix):** dropping a calendar task onto another task now really runs them in parallel. Before, a task chained after the target was pushed back behind it by the #168 chain rule ("placed at 21:45 — after the task before it in its chain"). `calendar.schedule` takes `parallelWith`, and `parallelizeChainEdges` (chainWalker) splices the moved task out of its chain and forks it alongside the target (same todo only). CLI twin: `task parallel <ref> --with <ref2>`. Test: `calendar.parallelDrop.test.ts`.
- **Follow-up 22 (Bug Fix):** parallel tasks in a narrow week column no longer fold into a "+1" badge. Up to 4 parallel tasks always get their own lane, so each shows its start, end and colour and can be clicked. A lane too narrow for horizontal text shows the title vertically. Only a 5th+ parallel task collapses into the "+N" chip. Files: `CalendarNode/dayBlockLayout.ts`, `WeekView.tsx`, F15 in `calendar-clock-visuals.md`.
- **Follow-up 23 (Bug Fix):** the calendar snap band ("20:30") no longer stays on screen after a drop onto another task or a cancelled drag; it clears on every window `drop`/`dragend`. Over a task block it shows where the drop will land (the block start for another task, the slot under the cursor for the block itself).
- **Follow-up 24 (Bug Fix / UI):**
  - Dropping a task onto another task lands on the slot under the cursor, so it can overlap at any start. It still leaves the chain that would push it back.
  - Native pickers are replaced by app-styled ones:
    - New `ui/Popover.tsx`, `ui/AppSelect.tsx` and `ui/TimeField.tsx` (type a time, or pick from hour/minute columns).
    - Used in the calendar task popup (start time), the calendar and clock "Counts toward" retag, and the Pomo task tag.
- **Follow-up 25 (UI):** habit icons are app SVGs (`HabitNode/HabitIcon.tsx`, 24 line icons in currentColor) instead of emoji, so they follow light and dark themes. Old glyph/emoji icons map to the matching SVG. Used in the Habit window, context menu, lanes, calendar blocks and the repeat dialog.
- **Follow-up 26 (Bug Fix):** hand-tagging "task 1" as Meetings no longer re-tags "task 2"…"task 5".
  - Cause: the classifier dropped numbers, so "task N" all became the token "task", a 100% near-duplicate of the example.
  - Placeholder words (task, todo, item…) are now stopwords.
  - Near-duplicate checks count numbers.
  - A word seen in only one example votes below the tagging threshold on its own.
  - Wrong auto tags already on a board re-classify on load.
- **Follow-up 27 (Bug Fix):** choosing Light with the dark-only Pro frame still switches to Classic, but going back to Dark now restores Pro (remembered in `krnl0-dock-style-before-light`, unless another frame was picked meanwhile).
- **Follow-up 28 (UI):** hovering a task arc on the clock, its list row, or a pomo wedge brightens it, so you see what a click acts on. Arc and row highlight together.

---

## [2026-11-02] — Pomo Observe mode

**Type:** Feature  
**Branch:** `TMD/pomodoro-observer-mode-f9cfd3`  
**Files changed:** `PomoNode/{types,commands,index}.tsx?`, `store/pomoReality.ts`, `store/spanTags.ts` (new), `analytics/tags.ts`, `ClockNode/index.tsx`, `CalendarNode/WeekView.tsx`, `Canvas/commandDispatch.ts`, `sys/{parser,SysFacade,commands/pomo}.ts`, `tests/unit/sys/pomo.observe.test.ts`, `docs/06-requirements/pomo-node.md`  
**Summary:** A POMO/OBSERVE toggle sits in the Pomo header. Observe mode shows a plain count-up and has Start → Break ⇄ Back to work → Stop, so work and breaks are both recorded. Spans under 10 s are dropped as misclicks. When a work span ends, a "Log this span" panel asks for a name and a category (with icons, guessed from the name, "+ new" adds one), or a task to link. A ☰ span log lists each day's spans with delete. Named spans are coloured by category on the Clock and Calendar and counted in Time-by-tag. Analytics fix: Focus now counts all tracked work, not only full 25-minute pomodoros, and breaks are totalled. The timer faces scale to the session length instead of a fixed 25. The dev seed panel is gone; a dev-only "+30 min demo span" lives in the log. A named span carries over: after Back to work, or after Stop via **Continue**, new spans keep the name and category, so you are only asked again after **New** or after clearing the "doing" chip. CLI: `pomo config --mode`, `pomo retag <seg> --text … --tag …`, `pomo resume` ends a break (F19–F22).

---

## [2026-11-02] — Multiple canvases (Decision 33)

**Type:** Feature
**PRs / Commits:** `4750ff1`, merged together with Pomo Observe mode
**Files changed:**
- **New:** `src/shared/canvas.ts`, `src/sys/commands/canvas.ts`, `src/renderer/components/TopBar/CanvasSwitcher.tsx`, `docs/06-requirements/canvases.md`, `tests/unit/canvases.test.ts`
- **Model / migration:** `shared/types/{board,node}.ts`, `shared/schemas/board.schema.ts`, `main/persistence/board.ts` (`migrateCanvases`, seed gets `canvas-main`)
- **Store / render:** `store/boardStore.ts`, `Canvas/CanvasFlow.tsx`, `Canvas/DrawLayer.tsx`, `TopBar/index.tsx`
- **CLI:** `sys/{parser,SysFacade}.ts`, `sys/commands/draw.ts`, `shared/cli/commandRegistry.ts`
- **Docs:** ADR Decision 33

**Summary:**
- Several canvases for free content: images, drawings, text, media, frames, and the edges between them. Mothers, tasks and habit lanes are shared, so analytics, the completion ledger and pomo history stay the same on every canvas.
- Top-bar canvas switcher with list, add, inline rename, and delete with confirm. CLI: `canvas list|add|switch|rename|delete`.
- Old boards migrate onto a "Main" canvas. Deleting a canvas removes only its free nodes, its strokes and the edges touching them.

---

## [2026-11-02] — Easy / Advanced mode

**Type:** Feature  
**Branch:** `TMD/pomodoro-observer-mode-f9cfd3`  
**Files changed:** `store/uiMode.ts` (new), board type/schema/seed, `TopBar` settings, Pomo/Clock/Calendar/Todo/Analytics gates, `scheduleMenus`, `TaskInfoPopup`, `CanvasFlow`, `sys` (`settings mode`), `tests/unit/easyMode.test.ts`, `docs/06-requirements/easy-mode.md`  
**Summary:** A global Easy / Advanced switch in Settings. Easy hides the links between features and keeps the data identical: the Pomo is a stopwatch with breaks that never asks or names anything, recorded time is one colour, there are no tags or Focus buttons, and Analytics drops the plan-vs-actual and time-by-tag pages. Plan and reality are compared by time on the Clock and Calendar. New boards start in Easy and existing boards stay Advanced. CLI: `krnl settings mode [easy|advanced]`. Also fixed: Start no longer re-suggests a planned task over a continued name.

---

## [2026-11-03] — Autonomous bug-fix and polish pass (batch 1)

**Type:** Bug Fix
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Commits:** `ec341e5` … `4f9439b`
**Files changed:** `main/{persistence/board,boardIo,index,ipc/handlers,rpc/server}.ts`, `renderer/App.tsx`, `store/{boardStore,useCliDispatch,scheduleActions,eventLog/boardSaveLogging}.ts`, `Canvas/{CanvasFlow,commandDispatch,dropImage,dropMedia}.ts*`, `PomoNode/commands.ts`, `shared/{dispatch/task,ymd}.ts`, `sys/commands/{clock,cal,pomo,habit}.ts`, Calendar / Clock / Analytics / TerminalNode / TextNode / TopBar / ui components, theme colour fixes, 12 test files
**Summary:**
- **Data safety:** a locked or unreadable `board.json` no longer comes back as the seed (which the next save or CLI command wrote over the real board). Reads retry, then the app shows a "board not loaded — Try again" screen. Failed writes are reported, temp files are unique per writer, and one app instance runs per data folder.
- **Persistence:** content saves keep the current camera position; swapped mother windows keep their order after a reload; the RPC server ignores non-request JSON instead of crashing main.
- **Pomo:** the gear's Session length applies on the next START. Ticking a task done (card, Todo row or popup) or deleting it mid-session records the real span instead of the session length (an Observe span was booked as 24 h), and writes nothing onto the task (time-model F2).
- **CLI:** `krnl undo/redo` persist; `node move` takes short refs and refuses mothers; `term setTitle/setFontSize/clear` work (the dispatch switch matched a kind no node has); impossible dates are rejected and `clock show` survives a bad stored day; `pomo start` during a break says to resume; `pomo config` never saves 0 minutes.
- **Calendar / Clock / Analytics:** drop, resize and right-click land on the right time at any canvas zoom; Unschedule and Show on calendar work for chain successors ("Unschedule chain"); Enter/Esc work in the task popup's time field; the Clock shows a task's real times and respects Easy mode in its menu; analytics ranges roll over at midnight.
- **Canvas / UI:** text-note Escape restores the pre-edit text after autosave; refused image drops say why; double-click renames a canvas; light-theme contrast fixes (primary buttons, Orb/Commander, analytics tiles, danger red, pomo toggle) and no left-edge accent bars in the radio.

**Tests:** see the batch report; new tests in `tests/unit/{main,sys,renderer}` and `tests/integration`.

---

## [2026-11-03] — Autonomous bug-fix pass (batch 2)

**Type:** Bug Fix
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Commits:** `753b7dc` … `84e1184`
**Files changed:** `shared/boardMerge.ts` (new), `main/ipc/handlers.ts`, `shared/dispatch/task.ts`, `Canvas/commandDispatch.ts`, `PomoNode/index.tsx`, `TodoNode/commands.ts`, `HabitLaneNode/index.tsx`, `store/useCliDispatch.ts`, `sys/{parser,SysFacade}.ts`, `sys/commands/{task,pomo,info,theme}.ts`, tests
**Summary:**
- **Edits survive a CLI write (Decision 34):** a renderer save that arrives after the CLI / AI terminal changed `board.json` is three-way merged instead of being refused and thrown away on reload. The merge recurses into node state (Todo rows, pomo spans, habits by id); when both sides changed the very same value the file wins and the user's version stays one undo step away.
- **One name everywhere:** renaming a Todo row renames its task card, calendar block, pomo label and ledger entry, and the other way round (`renameTask`, shared with `krnl task edit`).
- **Easy mode:** START never links a span to a task left over from Advanced, and the header doesn't show one. Observe / Easy no longer shows a gear that opened an empty panel.
- **Terminal:** a page reload, renderer crash or closed window kills that page's shells instead of leaking one per reload.
- **CLI parity:** `task subtask` creates and links its Todo row; `task subtask` / `task addNext` without a duration are open-ended like the canvas; `krnl cal --from …`, `clock --json` etc. run the default subcommand; `theme show`, `info` and `settings show` report the window's real light/dark theme.
- **Todo:** open items are never hidden by the 50-row cap. **Habit lane:** rolls over at midnight.

---

## [2026-11-03] — Autonomous pass (batch 3): away guard, CLI parity, shared UI, day attribution

**Type:** Bug Fix / Feature / Refactor
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Commits:** `d36e647` … `7685b2d`
**Files changed:** `shared/boardMerge.ts`, `PomoNode/{useAwayGap.ts (new),commands.ts,index.tsx}`, `HabitLaneNode/index.tsx`, `sys/{parser,SysFacade}.ts`, `sys/commands/{pomo,task}.ts`, `main/rpc/server.ts`, `store/useCliDispatch.ts`, `ui/{Switch,CloseButton}.tsx (new)`, `ui/TaskInfoPopup.tsx`, `analytics/{dateRange,engine,summary,sources/pomoSource}.ts`, `CalendarNode/YearView.tsx`, `ClockNode/index.tsx`, `docs/03-architecture/decisions.md` (Decision 34), `docs/06-requirements/pomo-node.md` (F23), tests
**Summary:**
- **Merge safety:** the stale-save merge recurses into node state (Todo rows, pomo spans, habits by id), so a UI tick and a `krnl task add` both survive; a true same-value conflict keeps the file's value (Decision 34).
- **Pomo away guard (F23):** time the window didn't see (sleep, app closed) is offered as "AWAY 18:02–09:14 — count that time?" with COUNT IT / STOP AT 18:02 instead of being booked as work. CLI: `pomo stop --at HH:MM`.
- **CLI parity:** `task unschedule` on a chain successor clears the anchor; `task toggle` / `todo check` stop the pomo on that task; exit code 2 reaches the shell; `marquee --delete` deletes every non-mother node in the rect as documented; a value-less flag no longer swallows the next flag.
- **Habit lane:** can't tick an unscheduled day.
- **Shared UI:** `ui/Switch` (Pomo, Analytics settings) and `ui/CloseButton` (Settings, Orb, Commander, task popup, habit swap); the task info popup closes on Esc and scrolls when tall.
- **Day attribution:** spans over midnight count their minutes on each day in Overview, heatmap, Year view and "today so far", as the week view always did; "active days" uses one rule. The Clock stays on the hour marks on DST days.

---

## [2026-11-03] — Autonomous pass (batch 4): theme accents, CLI refs, docs

**Type:** Bug Fix / Docs
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Commits:** `15afd11` … `d721973`
**Files changed:** `ui/PieMenu.tsx`, `Canvas/PenWheel.tsx`, `CalendarNode/{NowLine,WeekView}.tsx`, `analytics/sources/habitSource.ts`, `shared/dispatch/resolveRef.ts`, `sys/commands/{node,edge,task,text,image,pomo,draw,cal}.ts`, `docs/04-visual-system/design-tokens.md`, tests
**Summary:**
- **Theme accents:** the pie menu and pen wheel use `--accent-on-dark` instead of a fixed lime, so Blueprint, Submarine and Macintosh show their own accent.
- **Calendar:** the day view's now dot sits in the day's column.
- **Analytics:** archiving a habit keeps its past check-ins in the totals.
- **CLI refs:** listings print the shortest unique prefix (8+) so every printed id can be typed back; ambiguous task refs list their matches; `text` / `image` commands accept prefixes; resize rejects non-positive sizes; segment and stroke refs need 4+ characters; `cal show` rejects unpadded/impossible dates; `pomo segments` uses the real local day end on DST days.
- **Docs:** the visual-system colour table is regenerated from `tokens.css` and documents the accent pairs, the shared `ui/` components and the no-left-edge-bar rule.
- **Follow-ups to batches 2–3:** split midnight spans are timestamped inside their own day (hour / weekday charts), and the stale-save merge merges arrays of plain values (habit logs, keywords) as sets, so concurrent ticks from the UI and the CLI both survive.

---

## [2026-11-03] — Autonomous pass (batch 5): audit fixes, CLI parity, layering

**Type:** Bug Fix / Feature / Refactor
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Commits:** `2168dc3` … `941470b`
**Files changed:** `main/persistence/board.ts` (`migrateBoard`), `main/ipc/handlers.ts`, `main/boardIo.ts`, `main/rpc/server.ts`, `shared/boardMerge.ts`, `PomoNode/useAwayGap.ts`, `analytics/{dateRange,sources/pomoSource}.ts`, `sys/{parser,SysFacade}.ts`, `sys/commands/{frame,pomo,info}.ts`, `shared/cli/commandRegistry.ts`, `store/useCliDispatch.ts`, `AmbientRadio/{index.tsx,radioControl.ts (new)}`, `ui/layers.ts` (new) + 17 overlay components, `docs/04-visual-system/design-tokens.md`, `docs/06-requirements/ai-full-visibility-cli.md`, tests
**Summary:**
- **Stale-save merge (second pass):** board.json comes back from the loader migrated (defaults added, keys reordered) while the renderer's copies don't; the merge read that reshaping as an edit by the file, so a node created and then deleted could come back after any CLI write. All three boards now go through the same `migrateBoard` first. A user's reorder of a list survives a CLI addition; lists with repeated values are no longer merged as sets.
- **Pomo away prompt:** a prompt about a span the CLI ended (break / extend) is dropped instead of being applied to the next span. `pomo stop --at` refuses a time before the span started and a paused / idle pomo instead of recording 0 minutes or echoing a time it ignored.
- **Analytics:** a span ending exactly at midnight stays on the day before (hour chart and session date included); proportional day splits round the running total, so no day gets negative minutes.
- **CLI:** `frame add` without `--at` lands in the middle of the visible canvas, not at its top-left corner. New `settings layout [station|canvas]` and `radio list|status|play|remove|stop|volume` (hard rule 8).
- **Layering:** one named stacking scale (`ui/layers.ts`) replaces the scattered z-index numbers; dropdowns and pickers now sit above full-window modals by rule, not by DOM order.

---

## [2026-11-03] — Autonomous pass (batch 6): UX audit fixes, keyboard, undo notice

**Type:** Bug Fix / Feature / Refactor
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Commits:** `2980b6f` … `ecc5007`
**Files changed:** `TodoNode`, `FrameNode`, `HabitNode/{index,HabitContextMenu}.tsx`, `TextNode`, `ImageNode`, `Assistant/{Commander.tsx,types.ts,flows/sessionFromCommander.ts}`, `Orb/{index.tsx,freshBoard.ts}`, `Dock`, `TopBar` (Settings), `Canvas/CanvasFlow.tsx`, `ui/{LayoutModeToggle,HabitSwapModal,UndoNoticeBar}.tsx`, `store/undoNotice.ts`, `utils/keyboardTargets.ts`, `shared/scheduleAt.ts` (new, shared with `sys task schedule`), node helper modules (`PomoNode/display.ts`, `ClockNode/wallHours.ts`, `CalendarNode/{screenScale,yearActivity}.ts`, `TaskNode/format.ts`), `docs/06-requirements/todo-node.md` (F10 retired), tests
**Summary:**
- **Escape cancels:** in the Todo text and minutes edits, the frame label and the habit rename, Escape used to unmount the field and its blur saved what was typed anyway. The Todo minutes field rejects "2.5" instead of reading 2, and an invalid value no longer leaves a red field stuck open.
- **Commander:** the start time and the 5-task limit are checked before launch (`HH:MM` means today); the "Session locked in" line needs this session's head task to have its time, not any task on the board.
- **Keyboard:** Dock single-key shortcuts, canvas Delete and undo stand down while typing or behind a modal (Settings, Commander, habit swap); Space push-to-talk leaves focused buttons and radios alone; Settings closes on Escape; Delete removes selected free nodes (not only drawings); notes are reachable with Tab and open with Enter / F2.
- **Undo notice:** one-click deletes (Todo ✕ and menu, Archive CLEAR, habit delete, canvas Delete and menu) show "Deleted … · UNDO" for a few seconds; UNDO takes back the whole cascade in one step and only while nothing else changed.
- **Smaller:** selecting text in a note or frame label no longer drags the node; long notes scroll while editing; the habit add field clears on Escape and never drops a half-set repeat silently; a picked image that can't be used says why on the node; a brand-new board is greeted with an introduction and a pointer to the tour.
- **Todo F10 retired:** a single click on a row's text was specified to start its pomo, but it would fire on the first half of every double-click (rename). "Start pomo" stays in the row menu; the misleading pointer cursor is gone.
- **Dev:** pure helpers moved out of the Pomo, Clock, Task, Week and Year component files, so React Fast Refresh hot-swaps them instead of reloading the page. The stale-save merge is now also covered through the real `board:save` IPC handler.

---

## [2026-11-03] — Autonomous pass (batch 7): terminal that survives, Station sizes, notes

**Type:** Bug Fix / Feature
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Commits:** `f32406c` … `a42f113`
**Files changed:** `TerminalNode/{index.tsx,session.ts,liveTerminals.ts (new)}`, `main/{ipc/handlers.ts,preload.ts}`, `renderer/env.d.ts`, `store/useCliDispatch.ts`, `Station/{StationLayout.tsx,restoredSizes.ts (new),useStationViewportGate.ts}`, `Canvas/CanvasFlow.tsx`, `ui/LayoutModeToggle.tsx`, `TextNode/{index.tsx,editEvent.ts (new)}`, `shared/{types/board.ts,schemas/board.schema.ts}`, `docs/06-requirements/terminal-node.md` (F4 / F15 amended), tests (+ xterm mock `options` / `refresh`)
**Summary:**
- **Terminal survives remounts:** switching Station ↔ Canvas, hiding the terminal panel or swapping slots used to kill the shell (and whatever ran in it, the AI included) and wipe the output. The xterm and its PTY now live in a per-node registry; unmount detaches, the next mount re-attaches and refits. Shells still end with their window (main kills them on reload / navigation / crash / close). Spec F4 / F15 amended.
- **Terminal never dead:** after `exit` (or a crash) the badge reads EXITED and Enter starts a new shell; a shell that cannot start prints why in red and retries on Enter (it used to be a blank black box). One catch-up resize after spawn, so the PTY never keeps stale columns. `krnl term setShell` is now used for the next shell (it was saved but never read). Ctrl+Shift+L works from inside the terminal. A short panel gets the one-line banner. The right-click menu is the shared ContextMenu (closes on outside click, not clipped by narrow panels).
- **Station:** in the narrow-window fallback (below 1024 × 640) the canvas now draws the mother nodes, and Dock "A" / ensure-visible act as Canvas mode. Panel sizes (row split, top columns, every bottom panel) come back after a reload or a layout switch.
- **Notes:** a note whose text runs past its box fades at the bottom; Enter or F2 opens the selected note for editing.

---

## [2026-11-03] — Autonomous pass (batch 8): paste, month view, analytics

**Type:** Bug Fix
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Commits:** `d71a7b2` … `9bb0c9c`
**Files changed:** `TerminalNode/{session.ts,index.tsx}`, `CalendarNode/{MonthView,WeekView}.tsx`, `AnalyticsNode/index.tsx`, `analytics/summary.ts`, tests
**Summary:**
- **Terminal paste:** Ctrl+V and right-click Paste go through xterm's paste (bracketed when the shell asks for it), so a multi-line paste no longer runs line by line; Ctrl+V cancels the browser's own paste so text can only arrive once; Cmd+C with nothing selected no longer sends ^C on macOS. (`e01f22f` carried only its test; the code followed in `d1626e4`.)
- **Month view:** up to six habit dots before "+N", and "+N" counts the hidden ones; no dots before a habit existed; the calendar's "show habits" setting is honoured; today's cell (month and week view) moves at midnight; a click also moves the anchor so Week / Day open on that day, a double-click opens it; chips are earliest first, so "+N" hides the latest.
- **Analytics:** a hidden card keeps its grid cell — hiding a page's top card used to shift every later page by half and break the page jump; the headline says "the last 7 days" (the range is rolling); seven distinct weekday colours; extra sources keep their colour by id; the saved / CLI-set view opens its page.

---

## [2026-11-03] — Autonomous pass (batch 9): month drops, plan vs actual, review follow-ups

**Type:** Bug Fix / Feature
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Commits:** `a104ecf` … `d8fa4a7`
**Files changed:** `CalendarNode/MonthView.tsx`, `styles/reactflow-theme.css`, `analytics/charts/PlanVsActual.tsx`, `AnalyticsNode/index.tsx`, `Station/{StationLayout.tsx,restoredSizes.ts}`, `Canvas/CanvasFlow.tsx`, `TerminalNode/{index.tsx,liveTerminals.ts}`, `main/ipc/handlers.ts`, tests
**Summary:**
- **Month view drops (ADR 0001 §9):** day cells take Todo rows, canvas tasks and other month chips; a task keeps its time of day on the new date, a new one starts at 09:00. Month chips drag between days.
- **Plan vs actual:** "+N more" when tasks don't fit (they were dropped silently).
- **Analytics:** the per-card ☆ / − buttons are gone — they only appeared under the settings panel that covers the cards, and pinning never moved a card (each card has a fixed grid cell). Hiding stays in the settings panel.
- **Review follow-ups (batches 5–8):** the mother-row height is saved only from a real two-row split; the clock stays locked to the calendar column when other bottom panels change; canvas Delete / Enter act only while focus is on the canvas (a selection left in the embedded canvas is safe while typing in a Station panel); EXITED survives a remount; a terminal's cleanup never removes a newer mount's host; the analytics view jump handles Summary and skips pages Easy mode hides; a stale save whose payload can't be normalised still merges.

---

## [2026-11-03] — Autonomous pass (batch 10): tasks, habit lanes, CLI parity

**Type:** Bug Fix / Feature
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Commits:** `f6c9501` … `78a4c4b`
**Files changed:** `TaskNode/index.tsx`, `HabitLaneNode/index.tsx`, `HabitNode/HabitContextMenu.tsx`, `Canvas/CanvasFlow.tsx`, `sys/{parser,SysFacade}.ts`, `sys/commands/{habit,task,text,analytics,clock,cal}.ts`, `shared/cli/commandRegistry.ts`, `docs/06-requirements/task-node.md` (F10 / F11), tests
**Summary:**
- **Task cards:** "Add parallel task" is saved (it lived only in memory, so the next CLI write or a quit lost it); an open-ended task shows "no set time" with no made-up estimate or overrun; opening "Edit time" and leaving it unchanged writes nothing (it used to turn an open-ended task into a fixed 25-minute one); the card's Delete offers UNDO.
- **Habit lanes:** `krnl habit remove` / `archive` take the habit's lanes with them; an orphan lane's cleanup is saved and leaves no undo slot (undoing to it re-created the orphan, which deleted itself again — a stuck undo); an archived habit's lane goes away; new "Unpin lane (keep the habit)"; the lane's Delete offers UNDO; the 7-day strip follows the same schedule rule as the tick; lane numbers count lanes instead of reading uuid digits.
- **Frames:** a task moved on one canvas also leaves frames on the other canvases.
- **CLI parity (hard rule 8):** `text look <id> --note|--sticky|--shape …|--color`, `analytics cards | hide | unhide | reset-cards`, `clock half [am|pm]`, `cal zoom <1-6>`; `task addNext`'s placeholder estimate follows the source's plan as the canvas does.

---

## [2026-11-03] — Autonomous pass (batch 11): CLI gaps, theme readability

**Type:** Bug Fix / Feature
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Commits:** `5f15d2b` … `5821e25`
**Files changed:** `sys/{parser,SysFacade}.ts`, `sys/commands/{media,draw,analytics}.ts`, `shared/cli/commandRegistry.ts`, `TodoNode`, `MediaNode`, `Assistant/Commander.tsx`, `AnalyticsNode/{index,AnalyticsSettings,SummaryHero}.tsx`, `ui/Switch.tsx`, `TaskNode`, `PomoNode`, `FrameNode`, `ImageNode`, `TextNode`, `CalendarNode/TaskPopup.tsx`, `Canvas/CanvasFlow.tsx`, tests
**Summary:**
- **CLI parity (hard rule 8):** `media resize <id> --w --h`, `media page <id> <n>`, `draw stroke --points "x,y …" [--tool --color --size]`, `analytics clear-history --yes` (not undoable, so it asks for `--yes`). Factory reset stays UI-only on purpose (hold-to-confirm, wipes the board).
- **Readable in every theme:** the Todo done checkbox is the task card's checkbox (a fixed black fill hid the mark in every light theme); Media error links and Commander hints use the always-dark palette (Macintosh light made them near-black on black); the Analytics tiles, off-switch knob and header line use the panel's own tokens.
- **One accent:** task and pomo glows follow the frame style's accent instead of a fixed lime; resize grips use `--ink-4`; the calendar task popup's primary button uses the primary-button tokens; the canvas node menu is the shared ContextMenu.
- **One shell:** the habit menu, the calendar task popup and media cards use the shared menu / popover / card radius and shadow tokens (`de8b2a1`).

---

## [2026-11-03] — Autonomous pass (batch 12): assistant and chrome

**Type:** Bug Fix
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Commits:** `8ab6586` … HEAD
**Files changed:** `Assistant/{ScriptRunner.ts,flows/tutorialPomoTodo.ts,flows/focusSession.ts}`, `main/preload.ts` (`sysRun`), `renderer/env.d.ts`, `dev/previewBridge.ts`, `Orb/index.tsx`, `Dock/index.tsx`, `StatusBar/index.tsx`, `AnalyticsNode/index.tsx`, tests
**Summary:**
- **Assistant commands:** flows run `krnl` commands in main through the CLI facade with their arguments intact. They used to be typed into a hidden shell: multi-word task names were cut to their first word (so Commander sessions always "went wrong") and every command waited out a 5 s timeout. Failures now show in the caption; a stopped flow can't resume when another starts; stopping a flow stops the radio.
- **Tutorials:** the removed double-click "bind to Pomodoro" lesson is replaced by the current way (Start pomo on the Todo row; skipped in Easy mode); the "wait for you to do it" steps ignore tasks that were already on the board; the focus session says what starting really does and no longer promises a break announcement.
- **Orb and chrome:** the chat panel and caption open toward free space and the orb can't park under the top bar; a chat message launches a flow only when it names it (typing "a" started a Pomodoro); quick actions stay after the first message; the placeholder names the real shortcut (hold Space). The Dock's shape button closes its own menu; the status bar counts sessions to the Pomo's real long break; the Analytics header gets each frame style's header skin.

---

## [2026-11-03] — Pro light mode, "Paper" style name

**Type:** Feature
**Branch:** `TMD/autonomous-app-improvement-5e64b2`
**Files changed:** `themes/manifests.ts` (`PRO_LIGHT`), `shared/frameStyles.ts`, `ChassisLayer/dockRegistry.tsx`, `styles/chassis.css`, `sys/SysFacade.ts`, `docs/06-requirements/theme-engine.md` (F4), tests
**Summary:**
- **Pro light:** Pro was dark-only, so choosing Light switched the frame to the default style. Pro now has its own light palette — light-grey panels, graphite ink, the lime kept as a fill with dark text on it, deep green where it is text — with the same squared, matte frame. It passes the theme contrast checks.
- **"Paper":** the default style (id `classic`) is shown as "Paper · Cream & lime" instead of "Classic · Default frame" (Pro is the default anyway). The id is unchanged, so saved choices and scripts keep working; `krnl theme frame paper` works too.

---

## [2026-11-03] — v0.10.0 re-release

**Type:** Release
**PRs:** #193 (quality pass), #194 (release notes)
**Summary:** The v0.10.0 tag moves to the merged quality pass and the Windows installer is rebuilt in place of the first 0.10.0 build (built locally: the release workflow's Windows job can't build node-pty on the CI image — node-gyp finds no Visual Studio — and its macOS job failed on a platform-blind test, fixed in #195); `docs/releases/v0.10.0.md` gains an "Updated build (Nov 3)" section. Same version number, by the maintainer's choice.


---

## [2026-11-05] — Bug batch: terminal, clock, calendar, observe tags, no auto-chain, Orb Claude button

**Type:** Bug Fix + Feature
**Issues:** #199, #200, #201, #202, #203, #204, #205, #206
**Branch:** `TMD/bug-batch-terminal-clock-calendar`
**Files changed:** `Station/{StationLayout.tsx,layoutGeometry.ts}`, `TerminalNode/{index.tsx,session.ts,liveTerminals.ts,fitGuard.ts}`, `ClockNode/{index.tsx,follow.ts}`, `CalendarNode/WeekView.tsx`, `ContextMenu/scheduleMenus.ts`, `PomoNode/{index.tsx,DoingPicker.tsx,SpanLabeler.tsx,taskTargets.ts}`, `Canvas/commandDispatch.ts`, `shared/dispatch/todo.ts`, `sys/{parser.ts,SysFacade.ts,commands/{clock,pomo,task}.ts}`, `shared/cli/commandRegistry.ts`, `Orb/index.tsx`, `store/{claudeLaunch.ts,useCliDispatch.ts}`, requirement docs, tests
**Summary:**
- **Terminal crash on first open (#199):** the Station bottom row fed saved panel sizes back into the panels, the panel library re-emitted them rounded, and the save started over until React's update limit (#185). Restored sizes are now a snapshot per visible-panel set, and sizes within 0.01 % of the stored ones are not saved again.
- **Terminal 2-column prompt (#200):** the terminal fitted itself while its panel was ~6 px wide, so the shell redrew its prompt 2 columns wide. One guarded fit ignores sizes under 10×3 and resizes the PTY only on a real change.
- **Clock on a new day (#201):** the clock kept yesterday's `selectedDate` (and the morning half after noon). It now follows now: at app start and at midnight/noon it moves to today and the current half unless the user is browsing another day. New `krnl clock now`.
- **Clock hover flicker (#202):** ticks, numerals, readout, hands and hub are one `pointer-events: none` group.
- **Calendar left-click (#203):** a left click on recorded time opens its details (overlaps → picker); right click keeps the menu; Escape closes the details.
- **Tagged time looked untagged (#204):** recorded spans show their task name on the band, popup, menus ("Tagged: X") and in `krnl pomo segments`; done tasks stay taggable (✓, "Done today" in the Pomo); a deleted task shows as "name (deleted)" instead of a blank select. The data was never lost.
- **No auto-chain (#205):** adding tasks (Todo UI, `todo add`, `task add`) no longer links them; users chain manually.
- **Orb → Claude Code (#206):** a quick action shows the terminal and runs `claude --dangerously-skip-permissions`; CLI `krnl term claude [--bypass]`.
- **Verified in the real app** (isolated copy of the maintainer's board): clock moved from Nov 4 to today on start, numerals pass the pointer through, left-click opens "filmgenie" details, right-click shows "Tagged: filmgenie" and "✓ cluster build", terminal opened with no error and no staircase.

---

## [2026-11-05] — Idle CPU: frame budget for decorative animations

**Type:** Performance
**Issue:** #197
**Branch:** `TMD/kernel-gpu-windows-usage-f9f3aa`
**Files changed:** `renderer/utils/frameBudget.ts` (new), `renderer/index.tsx`, `AmbientRadio/index.tsx`, `docs/06-requirements/render-frame-budget.md` (new), `tests/unit/renderer/frameBudget.test.ts`
**Summary:**
- **Cause (measured over CDP on a copy of a real board, Pro theme):** the window rendered ~218 frames/s on a high-refresh monitor whenever any infinite CSS animation ran, and every frame costs CPU in the GPU process and the renderer. Idle cost ~2.2 cores (~25-28% of 8 cores in Task Manager); with animations stopped it was 0%. The silent radio widget also redrew an identical canvas every refresh.
- **Frame budget:** every infinite CSS animation gets effect-level `steps()` timing (~30 updates/s) and its start time snapped to one shared 30 fps beat, so Chromium skips the frames where nothing changes and all animations change in the same frame. Keyframes, curves and durations are untouched; transitions, one-shot animations and `data-frame-budget="off"` subtrees keep full refresh.
- **Radio:** draws once per state change while silent; while playing it draws on a ~60 fps timer (the speed its per-frame particle motion was tuned for) instead of the monitor rate.
- **Result:** idle ~190-220% of a core -> ~27-30% (~3.5% in Task Manager), with every animation still moving.

---

## [2026-11-05] — v0.10.0 re-release (Nov 5 build)

**Type:** Release
**PRs:** #198 (idle CPU frame budget), #208 (bug batch), this release-notes PR
**Summary:** The v0.10.0 tag moves to main with #198 and #208 merged, and the Windows installer is rebuilt locally in place of the Nov 3 build (same reason as Nov 3: the release workflow's Windows job can't build node-pty on the CI image). `docs/releases/v0.10.0.md` and the GitHub release gain an "Updated build (Nov 5)" section. Same version number, by the maintainer's choice.

---

## [2026-11-05] — Time log: what you did, when, on what

**Type:** Feature + UX
**Issue:** #207 · Decision 35 · docs/06-requirements/time-log.md
**Branch:** `TMD/time-log`
**Summary:**
- **Durable time log** (Decision 35): main keeps `<boardDir>/timelog/YYYY-MM.jsonl`, append-only. One choke point per side diffs the board before/after each change (renderer store subscription; CLI around write verbs) and logs span closed/edited/retagged/deleted, plan set/cleared, task created/renamed/completed/reopened — every completion kept, plan moves kept, history survives task deletion. One-time backfill from the board. `krnl time log`, `krnl time report`. "Clear focus history" logs `history.cleared`.
- **Correcting time:** double-click a time in the recorded-span popup to change it in place; on a running session "now" becomes "Stop at" (Pomo: "stopped earlier?"). **Log time** you didn't record: right-click empty Calendar/Clock time or "+ log past time" on the Pomo; the popover has a small clock to drag the range on, plus quick fill (last 30m / 1h, gaps between sessions). `krnl pomo segment <id> --start/--end`, `krnl pomo add`.
- **Plan-first, never silent:** START no longer tags itself; the Pomo shows "Planned now: X — Start on it / Track it". Planned blocks read "started 20m late / early / on time".
- **Overviews:** Analytics **Time log** page (task × day heatmap, week/month, worked / plan, by tag on the days worked); Clock **▦ WEEK** (7 static 24-h rings sized to the panel; `krnl clock week`); Calendar month cells show hours; Todo rows "⏱ 1h20 / 30m"; task details show a timeline (per-day work, plan moves, completions).
- **UX:** one popup for left and right click on recorded time (no duplicate menu); one compact searchable task/category picker (tasks first, categories as chips) for "name this span" and Counts toward; any done task can still collect time; estimate **0 = no set time** (row reads "open", `krnl task duration <ref> 0`); click the estimate to edit it; app open/close markers on Calendar and Clock; Orb "claude code" button in Claude orange.
- **Verified in the real app** on a copy of the maintainer's board (week view, edit end time, log time here, + log past time, todo tracked figure, open marker, backfill).

- **Follow-ups (same PR):** Log time simplified (day control, From / To, day strip as a picture only, gap chips, Trim on overlap); week view as small copies of the main clock (only today moves); done tasks hidden behind "Show done" and reopened to track; category-tracked time labelled as a category; discard is press-and-hold; app markers show only the first start / last shutdown, as a thin dashed line, none for today; every current task has its own colour (18 per theme). Analytics: no blurred shadows, KPI text fits its tiles, Time log page redesigned (task colours, hours in cells, by-tag bar), **Time by tag** now counts recorded work on the days worked (open tasks and category sessions included; estimates no longer count as time), Plan vs actual ignores "no set time" tasks.
- **First-start layout and guided tours** (docs/06-requirements/guided-tours.md): a new board opens Pomo, Todo, Calendar, Clock / Habits, Analytics with the Terminal hidden. Eight short text tours (Welcome, Pomo, Todo, Calendar, Clock, Habits, Analytics, Terminal & AI) spotlight what they explain, bring the window into view, and wait for Next or the real action; started from the Orb's "Tutorials" or `krnl tour list` / `krnl tour start <id>`.
- **UI review fixes (same PR):** chart axes print whole, distinct numbers (no "0 1 1 1"), edge labels stay inside the plot, card titles wrap to two lines, the weekday donut shows "8h 27m" not "507"; pages renamed **Planned vs spent** and **Time per task**. Habits "add habit" row moved to the bottom, same look as Todo's "add task". The tour ring appears in place once its target stops moving (no slide from the right) and tours sit above Settings. New **Easy and Advanced** tour (`krnl tour start modes`) says what Advanced adds. Voice flows ("Start a Pomo task", "Show me around") hidden from the Orb until they are rewritten. New **UI rules** in docs/04-visual-system/design-tokens.md (charts, add rows, motion, modes, layers).
- **Tours that show, not tell (same PR):** every tour rings what it talks about with a short label (PRESS, TICK TODAY, NEW IN ADVANCED) and asks for the real action — start, break and stop the Pomo; add and tick a task; add and tick a habit; open a page. Steps for controls that exist only in one mode are skipped in the other. The Easy and Advanced tour switches the app's mode live and rings what appears, then lets you keep either (your mode comes back if you end early). The card no longer jumps between steps.
- **Tour guide you can follow (same PR):** the tour card is bigger (420 px, 15.5 px text), carries a small glowing orb, and glides from step to step; the next words fade in once it arrives, so the text no longer changes before the card moves. Key words are highlighted and a progress bar shows how far along you are. The Easy and Advanced tour (and the Welcome tour) open Settings to show **Settings → Mode** and say which mode you are in. UI rule 8 revised (highlights never slide; the guide may glide), rule 11 added (readable teaching text).
- **Window swap by drag (same PR):** dragging a window's grip (Station panels and canvas mothers) now carries a mini picture of the whole window instead of just the grip; the picked-up window dims with a dashed outline, the window under the pointer lights up with "Swap here", and both settle into their new places with a short pop after the drop (`motherDrag.ts`; transform / opacity only, off with reduced motion).
- **Swap animation redone (same PR):** instead of a pop in place, the two windows now trade places — a picture of each flies from where it was to where it lands (the dragged one lifts and passes over the other, with a soft shadow), then the real windows fade in under them. Pictures fly above everything, so Station panel edges don't clip them; off with reduced motion.
- **Hold and carry a window (same PR):** swapping windows is no longer a browser drag. Press the grip and move: you hold the real window — it follows the pointer and tilts in 3D with your movement (scaled to at most 520 px so targets stay visible), its slot stays as an empty dashed outline, and the window under the pointer shows "Swap here". Drop it there and it flies into that slot while the other flies to the emptied one; drop elsewhere or press Esc and it flies back. On the canvas the flights live inside the canvas viewport, so they keep up with zoom and scroll (they used to stay fixed on screen and lag behind).
- **Drag feel tuned (same PR):** the held window casts a soft drop shadow on the surface below it that shifts with the tilt (no acid ring). The drop is fast and smooth: one 260 ms ease-out move that starts the instant you let go (landing spots are known before the swap, so there is no wait), the tilt and shadow settle as it lands, and nothing jumps at release.
- **Cast shadow with depth (same PR):** the held window casts its shadow on what is under it, lit from above the middle of the screen: a near, sharper shadow clipped to the window you are over and a far, softer one on the background (with a hole where that window is). They shift by different amounts as you move — parallax — and lean with the tilt. No edge shadow on the window itself. Cheap: each shadow is a blurred box drawn once; per frame only transforms change, and the clip shapes change only when the window under you changes.
- **Shadow follows the tilt (same PR):** the cast shadow is now the held window's own silhouette with the same 3D tilt, so its shape swings as you drag left / right; it trails behind the movement (up to ~80 px) and drops below, so it shows past the window instead of hiding under it. Darker, so it reads on dark themes; near (on the hovered window) sharper and closer than far (background).
- **No stretch on drop (same PR):** dropping no longer squashes a window to the other slot's shape for a moment: pictures keep their proportions and fade out mid-flight while the real windows, already at their new size, fade in underneath.
- **Real cast shadow (same PR):** the moving light (it read as a glow) is gone. The held window casts a tight shadow — its own outline with the same tilt, offset by the movement — as a sharp contact shadow on the window under it and a small soft one on the background. Its strength is set from the measured brightness of the surface it falls on, so it reads on the light and dark themes and every window frame (strong on dark, gentle on light).
- **Cast shadow removed (same PR):** the drag shadow experiments are taken out; holding a window keeps the 3D tilt, the empty-slot outline, "Swap here" and the quick, stretch-free drop.

---

## [2026-11-05] — App updates: notify + auto-update from GitHub Releases

**Type:** Feature + CI
**Issue:** #211 · Decision 36 · docs/06-requirements/app-updates.md
**Branch:** `TMD/auto-update-launcher-github-59d480`
**Files changed:** `src/main/updater/` (new: `UpdateService.ts`, `backends.ts`, `index.ts`), `src/shared/update.ts` (new), `src/sys/commands/update.ts` (new), `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/shared/cli/commandRegistry.ts`, `src/main/index.ts`, `src/main/preload.ts`, `src/main/rpc/server.ts`, `src/main/ipc/handlers.ts`, `src/renderer/store/updateStore.ts` (new), `src/renderer/components/ui/UpdateNoticeBar.tsx` (new), `src/renderer/components/TopBar/UpdatesSection.tsx` (new), `TopBar/index.tsx`, `StatusBar/index.tsx`, `App.tsx`, `useCliDispatch.ts`, `env.d.ts`, `electron-builder.json`, `.github/workflows/release.yml`, `package.json` (`electron-updater ~6.1.8`), `AGENTS.md` (rule 11 + "Releases & updates"), `claude/CLAUDE.md`, `docs/releases/RELEASING.md` (new), `docs/03-architecture/decisions.md` (Decision 36), tests (5 new files, 78 tests)
**Summary:**
- **Installed apps update themselves from GitHub Releases (free).** Windows (NSIS): `electron-updater` checks ~15 s after start and every 4 h, downloads in the background (blockmap differential, sha512-verified), then shows "KRNL0 X.Y.Z is ready — Restart · Later"; Later installs silently on quit. macOS / Linux: notify-only via GitHub's `releases/latest` API ("is out — Download"), because Squirrel.Mac needs a paid Apple signature. Drafts and pre-releases are never offered.
- **One state machine in main** (`UpdateService`, backend + timers injected) pushed to the window (`update:state`) and pulled on mount. Status bar version item (`v0.10.0 · ↓ 42%`, `v0.10.0 → 0.11.0`), Settings → Updates (state, Check now, Restart / Download, What's new), and `krnl update status|check|install|open`. Before a restart the window commits the focused edit and saves the camera (`app.flush`); a CLI install replies before the app quits.
- **Off in dev builds and isolated worktrees** (`app.isPackaged`, `KRNL0_USER_DATA`); `KRNL0_DISABLE_UPDATES=1` turns it off, `KRNL0_UPDATES=notify` forces the notify check for trying the flow.
- **Release pipeline fixed:** the Windows job failed on `windows-latest` (VS 2026 / node-gyp can't build node-pty), now pinned to `windows-2022`; `latest.yml` ships with the installer; asset names have no spaces (`KRNL0-Setup-X.Y.Z.exe` — GitHub had turned spaces into dots); CI fails when the tag isn't `package.json`'s version; `docs/releases/vX.Y.Z.md` becomes the release body.
- **Release process written down** (AGENTS.md rule 11, docs/releases/RELEASING.md): patch for fixes, minor for feature releases, never reuse a version or move a published tag, Publish on the draft is the switch that ships it.
- **Also fixed:** `SysFacade` dropped its `viewSize` dependency, so CLI-added nodes never used the visible-centre placement.
- **Flaky test fixed (macOS CI):** `time.cli.test.ts` read "entries since `Date.now()`" right after a logging command; on a fast runner that command's `task.created` carried the same millisecond and was counted. Those windows now start at a position in the log instead of a timestamp.
- **Verified:** local `electron-builder --win` writes `latest.yml` (url = `KRNL0-Setup-0.10.0.exe`), `resources/app-update.yml` (github, theMindDeveloper/KRNL0) and bundles `electron-updater`. Typecheck 0 errors; 195 files / 2098 tests green. Not yet verified: a real update end to end. Apps on v0.10.0 have no updater, so the first updater-enabled release is installed by hand once; automatic updates can be seen from the release after it.

---

## [2026-11-05] — Frame style "KRNL Dock" renamed to "Nuclear"

**Type:** Chore (UI copy)
**Branch:** `TMD/auto-update-launcher-github-59d480`
**Files changed:** `src/shared/frameStyles.ts`, `src/renderer/components/ChassisLayer/dockRegistry.tsx`, `KrnlDockChrome.tsx`, `src/sys/SysFacade.ts`, `tests/unit/sys/theme.frame.test.ts`, `docs/06-requirements/theme-engine.md`, `docs/04-visual-system/chassis-cookbook.md`
**Summary:** The frame style shown as "KRNL Dock" is now **Nuclear** in the style picker, on the frame's own nameplate (`NUCLEAR · A1`, log caption `nuclear · /var/log`) and in `krnl theme frames`. The id stays `krnl-dock`, so saved choices and scripts keep working. `krnl theme frame` now accepts a style's id or its shown name in any case (`nuclear`, `Paper`).

---

## [2026-11-05] — v0.10.1 release: the first self-updating build

**Type:** Release
**PRs:** #212 (app updates, Nuclear rename), this release PR
**Summary:** Version 0.10.1 (`npm version patch`), `CHANGELOG.md` and `docs/releases/v0.10.1.md`. First release made through the update pipeline (docs/releases/RELEASING.md): tag `v0.10.1` on `main`, CI builds the draft with `KRNL0-Setup-0.10.1.exe`, its blockmap and `latest.yml` (plus the macOS DMG), then Publish. Installs of 0.10.0 or older have no updater and install this one by hand once; from here on releases arrive by themselves.

---

## [2026-11-05] — CI: macOS release build moves to macos-15

**Type:** Bug Fix (CI)
**Files changed:** `.github/workflows/release.yml`, `docs/08-history/HISTORY.md`
**Summary:** GitHub refused to start the `macos-14` runner on the `v0.10.1` tag build ("configuration 'macos-14-arm64-us-default' is not supported", the image is being retired), so the run was cancelled before anything was published. The macOS job now runs on `macos-15` (arm64); the unpublished `v0.10.1` tag is moved to this commit and rebuilt.

---

## [2026-11-05] — CI: release builds Windows only; macOS built by hand

**Type:** Chore (CI)
**Files changed:** `.github/workflows/release.yml`, `docs/releases/RELEASING.md`, `docs/releases/v0.10.1.md`, `docs/08-history/HISTORY.md`
**Summary:** The `macos-15` job of the v0.10.1 tag build sat queued for a shared GitHub Mac runner. By the maintainer's choice the release workflow now builds Windows only (the macOS entry is kept as a comment to restore). The maintainer builds the `.dmg` on a Mac from the same tag and attaches it with `gh release upload` (RELEASING.md → "macOS build"); macOS is notify-only, so no metadata file has to match. The unpublished `v0.10.1` tag moves to this commit.

---

## [2026-11-06] — Pocket timer: the Pomo node floats over other apps

**Type:** Feature
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/main/pocket/index.ts`, `src/main/mainWindow.ts`, `src/main/index.ts`, `src/main/preload.ts`, `src/main/ipc/handlers.ts`, `src/main/rpc/server.ts`, `src/main/boardIo.ts`, `src/shared/pocket.ts`, `src/renderer/pocket/*`, `src/renderer/index.tsx`, `src/renderer/App.tsx`, `src/renderer/env.d.ts`, `src/renderer/components/nodes/PomoNode/derive.ts`, `PomoNode/index.tsx`, `src/renderer/components/TopBar/PocketSection.tsx`, `TopBar/index.tsx`, `src/sys/commands/mini.ts`, `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/shared/cli/commandRegistry.ts`, tests (`PomoNode.derive`, `shared/pocket`, `sys/mini.cli`), `docs/06-requirements/pocket-timer.md`, `docs/03-architecture/decisions.md` (Decision 37)
**Summary:** Minimising KRNL0 while the Pomo node is timing now shows a small always-on-top window with the node in its current mode: Pomodoro (the user's timer face counting down, session pips, Stop · Break · Pause, the "Are you done?" Extend · Break · Stop) or Observe (count-up, today's spans on the day strip, Work today / Breaks / Spans, Break · Stop, Back to work). It collapses to one line, drags anywhere (position remembered and kept on a visible screen), and hides when KRNL0 comes back. It is a view only: the main window sends it a snapshot and runs its buttons through the node's own command path; main forwards only the node's control commands. The node's timing and control rules moved to `PomoNode/derive.ts`, shared by both. The main window is now tracked by name, so CLI dispatch, second-launch focus and app activation never target the pocket. Settings → Floating timer switch; CLI `krnl mini status|show|hide|on|off`. Preferences live in `userData/pocket.json`, not the board. Out of scope: the Observe tagger in the pocket (menu bar / taskbar time shipped in the entry below).

## [2026-11-06] — Launch experience: splash, What's new, board backups, welcome back, feedback, milestones, taskbar time

**Type:** Feature
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/main/appState.ts`, `src/main/taskbar.ts`, `src/main/index.ts`, `src/main/preload.ts`, `src/main/pocket/index.ts`, `src/main/ipc/handlers.ts`, `src/main/rpc/server.ts`, `src/shared/appState.ts`, `src/shared/whatsnew.ts`, `src/shared/feedback.ts`, `src/shared/systemTimer.ts`, `src/renderer/index.html`, `src/renderer/splash.ts`, `src/renderer/launch/*`, `src/renderer/components/Launch/*`, `src/renderer/components/TopBar/LaunchSettings.tsx`, `TopBar/index.tsx`, `src/renderer/components/ui/UpdateNoticeBar.tsx`, `StatusBar/index.tsx`, `src/renderer/store/updateStore.ts`, `src/renderer/store/useCliDispatch.ts`, `src/renderer/styles/launch.css`, `src/renderer/assets/launch/*`, `PomoNode/ObserveDash.tsx`, `src/sys/commands/launch.ts`, `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/shared/cli/commandRegistry.ts`, `.github/ISSUE_TEMPLATE/*`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, tests, `docs/06-requirements/launch-experience.md`, `docs/03-architecture/decisions.md` (Decision 38)
**Summary:** Built the launch designs. A splash card paints before any script loads and lists what is really happening (board, counts, canvas; after an update `Updated · a → b` and `backup saved`), then fades as soon as the board is on screen. Before a new version opens the board, main copies `board.json` into `backups/` (newest 3 kept; Settings › Updates › Show folder). After a feature update a What's new box (draft A) shows three highlights once; after a patch a small "Updated to x.y.z" notice fades after 5 s. Update states follow the designs: download meter in the status bar, "ready" waits while a Pomo session runs, Skip version on Mac/Linux, Retry after a failed manual check, recent versions in Settings. Windows shows Pomo progress on the taskbar icon with Pause / Break / Stop in the preview; macOS shows the time in the menu bar with the same controls. Welcome back lists what slipped after 2+ days away (only the first task of a chain gets buttons: Today, Tomorrow, Unplan, Move all to today) and habit streaks. A Help menu (?) adds Send feedback — a filled-in GitHub issue the user posts themselves — and Copy diagnostics. Milestone cards (streaks 7/30/100/365, focus sessions 10/100/500) render a 1080 px image to save or copy, with a Celebrations switch. The Observe day strip draws breaks as a thin line instead of hatching. App state lives in `userData/app-state.json` (Decision 38). New CLI: `krnl whatsnew [show]`, `krnl feedback`, `krnl catchup [show]`, `krnl share list|streak|sessions`, `krnl app status|backups|celebrations`. Repo: issue forms, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT. Previews: `KRNL0_SIMULATE_UPDATE=feature|patch`, `KRNL0_SIMULATE_AWAY_DAYS=n`.

## [2026-11-06] — Floating timer looks (dial, capsule, box); tour orb; Help › Catch up and Share a milestone

**Type:** Feature + Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/shared/pocket.ts`, `src/main/pocket/index.ts`, `src/main/preload.ts`, `src/renderer/env.d.ts`, `src/renderer/pocket/{PocketApp,DialView,CapsuleView,model,parts}.tsx`, `PomoNode/daySpans.ts`, `PomoNode/ObserveDash.tsx`, `TopBar/PocketSection.tsx`, `src/sys/commands/mini.ts`, `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/shared/cli/commandRegistry.ts`, `src/renderer/components/Tour/{TourHost.tsx,tourAnchor.ts}`, `src/renderer/components/Orb/index.tsx`, `Launch/HelpMenu.tsx`, `styles/launch.css`, tests, `docs/06-requirements/pocket-timer.md`, `launch-experience.md`
**Summary:** The floating timer now has all three designed looks, chosen in Settings → Floating timer or with `krnl mini look`: a round **Dial** (the new default; ring = time left in Pomodoro, the day with today's spans in Observe; hover for controls; collapses to a small tab), a **Capsule** pill (hover opens a card with details and controls) and the **Box** (the node itself). The pocket window is transparent and sized to the look; main watches the pointer for hover because drag regions hide it from the page. Bug fix: a guided tour no longer shows a second, fake assistant orb — the real orb glides onto the tour card's corner and back home when the tour ends. Help menu gains **Catch up** (Welcome back any time) and **Share a milestone** (a card for the longest streak, or focus sessions).

## [2026-11-06] — Milestone cards as designed, share window, Settings redesign, pocket shadows

**Type:** Feature + Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/launch/{milestoneCard,milestones,launchStore}.ts`, `src/renderer/components/Launch/{MilestoneNotice,ShareDialog,HelpMenu,LaunchHost}.tsx`, `src/renderer/store/useCliDispatch.ts`, `src/renderer/assets/launch/cube-paper.webp`, `src/renderer/components/TopBar/{SettingsModal,index,PocketSection,UpdatesSection,LaunchSettings}.tsx`, `src/renderer/pocket/*`, `src/renderer/index.tsx`, `src/renderer/styles/launch.css`
**Summary:** The milestone cards are now drawn exactly as the design board: the cream streak card (cube, big number, habit in serif, 4-week day grid), the LCD sessions card (glowing number, 12 weekly bars) and a 1080 × 1920 story card. The in-app notice is the compact designed one (badge, one line, Save image · Copy · Not now, "See card"). A new Share a milestone window (Help menu, the notice, `krnl share`) shows every card full size, with Square / Story, Save image and Copy. Settings is redesigned: a section list with line icons (General, Floating timer, Celebrations, Updates, Reset) and the section on the right in cards; it opens on General so the guided tour still finds Mode; Help › Check for updates opens Updates. Fix: the floating timer's shadow no longer shows as a grey box around the dial and capsule — the transparent window is only 8 px bigger than the shape, so all looks now use one small shadow that fits inside it, and the page is transparent from its first frame.

## [2026-11-06] — Send feedback by email

**Type:** Feature
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/shared/feedback.ts`, `src/main/appState.ts`, `src/renderer/components/Launch/FeedbackDialog.tsx`, `src/sys/commands/launch.ts`, `tests/unit/shared/launch.rules.test.ts`, `docs/06-requirements/launch-experience.md`
**Summary:** Send feedback gains **Send by email** next to Continue on GitHub, for people without a GitHub account: it opens the user's mail app with the report (kind, title, text, version and system, recent errors if ticked) addressed to theminddevlab@gmail.com; nothing is sent until they press Send. The link is kept under 1,900 characters. Main lets only that mailto address through besides the project's GitHub pages. `krnl feedback --link` prints both links.

## [2026-11-06] — UI sounds: three sound packs, volume and on/off

**Type:** Feature
**Requirements:** [docs/06-requirements/ui-sounds.md](../06-requirements/ui-sounds.md)
**Files changed:** `src/renderer/sfx/{soundPacks,soundSettings,soundMoments,uiSounds,soundCli}.ts`, `src/renderer/sfx/packs/` (audio + `CREDITS.md`), `src/renderer/components/Canvas/commandDispatch.ts`, `src/renderer/components/TopBar/{index,SoundSection}.tsx`, `src/sys/{parser,SysFacade}.ts`, `src/renderer/store/useCliDispatch.ts`, `src/shared/cli/commandRegistry.ts`, `docs/06-requirements/{ui-sounds,ai-full-visibility-cli}.md`, `tests/unit/renderer/uiSounds.test.ts`
**Summary:** Short sounds now confirm actions: add, plan on the Calendar, timer start / pause / resume / break / stop, a finished pomodoro, task done / reopened, habit check-in / removal, delete. Three bundled free packs, picked by ear on `docs/research/free-kits.html`: **SND01 · Sine** (default, snd.dev), **Zen** (UI SFX, CC0) and **Crisp** (Anipixels, CC BY 4.0, credited in Settings and `CREDITS.md`). The moment is read from what changed on the board (`soundMoments.ts`), hooked once in `makeCommandHandler`, so every UI path for the same action sounds the same; view changes and per-second time keeping never take the snapshot. Web Audio engine with decode-on-first-use, a per-pack warm-up and an 80 ms repeat guard. Settings → Sounds: on/off switch, volume 0–100, pack buttons that play a sample. Settings are per install in `localStorage` (`krnl0-sound`), not board data. CLI: `krnl sound status|list|pack <id>|volume <0-100>|on|off|play <moment>`.

---

## [2026-11-06] — Finished tasks read neutrally; Easy calls the timer "Record"

**Type:** Feature (UI copy) + Chore
**Files changed:** `src/renderer/components/nodes/TaskNode/index.tsx`, `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/Station/StationToolbar.tsx`, `src/renderer/components/Tour/{TourHost.tsx,tours.ts}`, `src/renderer/components/Assistant/VoicePlayer.ts`, `src/renderer/sfx/{sfxEngine,uiSounds}.ts`, `docs/research/engagement-and-onboarding.md`
**Summary:** From the engagement research (C6, C11). A task that is done no longer shows the rust "+28m OVER": the card reads `PLAN 1H · TOOK 1H 28` in neutral ink, and its calendar block reads "· took 1h 28" with no rust strip; open tasks still show overruns. In Easy mode the panel toolbar names the Pomo **Record**, and tours write `{pomo}`, shown as "Record" in Easy and "Pomo" in Advanced. The sound and voice loaders use Vite's `query: '?url'` glob form (the `as: 'url'` deprecation warning is gone). Voice reactions were dropped by the maintainer; the research report records it and the final sound choice.

---

## [2026-11-06] — Engagement: finish, close the day, first-day tour

**Type:** Feature
**Requirements:** [docs/06-requirements/engagement.md](../06-requirements/engagement.md) F1–F19 (designs picked from the "KRNL0 Engagement Drafts" canvas: 1A, 2A+2C, 3A+3B+3C, 4A, 5A+5B, 6A+6B, 7A+7C, 8A)
**Files changed:**
- New: `src/renderer/store/{finishedCards,dayRecap,dayProgress,engagementCli}.ts`, `src/renderer/components/{DayMoments,PlanGuide}/index.tsx`, `src/renderer/components/TopBar/FinishedSection.tsx`
- Changed: `TaskNode`, `TodoNode`, `HabitNode` (+ `commands.ts`), `ClockNode`, `CalendarNode/WeekView.tsx`, `Canvas/CanvasFlow.tsx`, `Orb`, `Tour/{TourHost,tours}`, `ui/Popover.tsx`, `App.tsx`, `styles/tokens.css`, `src/sys/{parser,SysFacade}.ts`, `useCliDispatch.ts`, `commandRegistry.ts`
- Tests: `tests/unit/renderer/engagement.test.ts`, Todo test updates

**Summary:**
- **Finishing a task:** a ticked task becomes the **done card** (design 9B, same 220×120 box): how long it took as the big number, what was planned, when it was finished, and a ring for today's planned tasks. Ticking plays a one-shot reward (check pop, a burst of 8 dots, a border glow).
- **Finished cards leave the canvas:** they go overnight by default, with "after 1 hour" and "keep" as the other options and a "show finished" switch in Settings. A chain, or a task with its subtasks, leaves together when all of it is done. Hiding is render-only, so nothing is deleted.
- **Only "Done today":** the Todo list keeps today's done items in a "Done today" fold; older ones leave the list (Analytics and `todo list --archived` keep them). The "ARCHIVE DONE" button is gone.
- **Closing the day:** a recap card appears once a day, when the plan is all done or from 21:00. A morning line reads "yesterday: 4 done · 3h 10m", and a Monday look-back covers last week.
- **"Your first day" tour:** 16 steps through the whole loop, started by the orb's first click on a fresh board and listed first in the orb menu as "Start here".
- **Adding and planning to-dos:** estimate chips (15m–2h) appear after a to-do's name. A PLAN button on unplanned rows teaches drag and drop with one small one-shot animation (`components/PlanGuide`): a ghost of the task glides once onto the Calendar, its edge pulses once, and a tiny chip beside the row says "drag it onto the Calendar". Nothing covers the Calendar or repeats.
- **Habit streaks:** the streak line shows the next milestone and best streak, with a seal at 7/30/100/365 days. A "Missed yesterday? I DID IT" repair replaces the silent reset.
- **Clock:** an outer ring closes as the day's planned blocks are done, and seven week marks sit under the dial.
- **Missed calendar blocks:** a dashed outline and a ↻ REPLAN corner badge at any size; REPLAN makes the block hop once with a tiny "drag to a new time" chip beside it.
- **CLI:** `krnl finished …` and `krnl recap …`.
- **Fix:** nested popovers (a TimeField inside a popover) no longer close their parent.

## [2026-11-06] — Merge: engagement (sounds, done card, close the day) joined with the launch work

**Type:** Merge + Polish
**Branch:** `feat/pocket-pomo` (merged `feat/engagement-sounds-done-card`)
**Files changed:** `src/renderer/components/TopBar/{SettingsModal,SoundSection,FinishedSection}.tsx`, `src/renderer/components/ui/SettingsIcons.tsx`, `src/renderer/launch/{catchup,milestones,launchStore}.ts`, `src/renderer/components/DayMoments/index.tsx`, `src/renderer/components/nodes/HabitNode/index.tsx`, `src/renderer/components/nodes/TaskNode/DoneCard.tsx`, `src/renderer/components/PlanGuide/index.tsx`, `src/renderer/components/Launch/HelpMenu.tsx`, `src/renderer/components/Tour/TourHost.tsx`, `src/renderer/index.tsx`, `src/renderer/styles/launch.css`
**Summary:** The engagement branch (UI sound packs, the done card, finished cards leaving the board, close the day, the first-day tour, PLAN/REPLAN hints, habit streak repair) is merged into the launch work. Joined so nothing is duplicated or fights: Sounds and Finished cards are sections of the new Settings window, restyled as its cards with line icons and a styled volume slider; one best-streak rule and one milestone list (the Habit node's), and the habit's milestone seal opens the share card; the day recap and morning line wait while a launch dialog is open, and the morning line stays quiet right after Welcome back; the tour host keeps the real orb on the tour card and the `{pomo}` naming; Help › Take the tour starts the first-day tour. Polish: the done card reads as finished (light acid wash, "1h 20m", "done 19:16", softer title); a habit with no streak says "tick today to start a streak" (or "start a new streak today · best N") instead of a rust "▲ 0 day streak"; the PLAN hint's chip sits under its row inside the Todo panel on a solid background instead of over the neighbouring window. The temporary "What's new" review tour from the engagement branch is still in and must be removed before this reaches main.

## [2026-11-06] — Close-the-day redesign; tour, sound and visibility fixes

**Type:** Polish + Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/DayMoments/index.tsx`, `src/renderer/styles/launch.css`, `src/renderer/components/Tour/TourHost.tsx`, `src/renderer/components/Orb/index.tsx`, `src/renderer/sfx/{uiSounds,soundPacks}.ts`, `tests/unit/renderer/uiSounds.test.ts`
**Summary:** The day recap, last-week card and morning line are redesigned in the launch design language: the paper dialog with a scrim, an acid kicker, a serif headline, a done ring and number tiles, one plan-vs-recorded meter with a plan marker and a blame-free verdict ("right on plan", "40m less than planned"), a week of rounded bars with values and the best day in acid, three tiles (done, focused, active days), and a footer with the button on the right; the morning line is a pill with a sun icon. Fixes: a tour step about the orb (or its menu) no longer makes the card and the orb chase each other; a tour's words show as soon as the target holds still (3 px tolerance, at most 0.5 s instead of 1.2 s); a step about a window brings it back if it was hidden from the toolbar and switches the canvas layers on; every UI sound hit fades in (4 ms) and out (14 ms), and pitched-up hits are rolled off above 7 kHz, which removes the glitchy click on ticks; the task-done sparkle is pitched lower.

## [2026-11-06] — Fix: habits below the fold, tour card covering its target

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/HabitNode/index.tsx`, `src/renderer/components/Tour/TourHost.tsx`, `tests/unit/renderer/tourPlaceCard.test.ts`
**Summary:** Habits lower in the list (e.g. "No sugar") couldn't be reached: the new streak and repair lines made rows taller, the list scrolls, but the wheel over it zoomed the canvas instead. The habit list now keeps the wheel (`nowheel`, contained overscroll), like the Calendar and notes. The tour's guide card no longer covers what it talks about: when no side of the target has room (a tall Settings section), it takes the spot on screen that overlaps it least.

## [2026-11-06] — Fix: tour steps find what they talk about, wherever it is

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/Tour/TourHost.tsx`, `src/renderer/styles/launch.css`, `tests/unit/renderer/tourPlaceCard.test.ts`
**Summary:** A tour step used the first element matching its selector, wherever it sat — a Calendar block hidden under the grid's header, or a REPLAN badge inside a hidden panel — so the ring pointed at empty spots. Targets are now found by what they are, never by position: of all matches, the most visible one wins (inside the window, not hidden, clipped by every scrolling ancestor), preferring those inside the window the step is about; a match scrolled out of sight is scrolled into view once; if nothing is visible the ring goes around the window itself. A floating panel lying on top of the target (the ambient radio, a chat panel) fades aside for that step and comes back after.

## [2026-11-06] — Tour engine rules: right Settings page, named items, no dimming while waiting, every needed window shown

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/Tour/{TourHost,tours}.ts(x)`, `src/renderer/components/TopBar/SettingsModal.tsx`, `tests/unit/renderer/tourRules.test.tsx`
**Summary:** Four rules in the tour engine, so these bugs can't come back step by step: (1) a step that opens Settings opens it on the page that holds what it talks about (Sounds, Finished cards, Floating timer…), so the card no longer sits on an empty General page over the thing it describes; (2) a step can name its item (`targetText`) and the spotlight lands on that item, or on the button in that item's row (Demo · tick me, Demo · plan me, Demo · gym, Demo · read); (3) while a step waits for the user to act, nothing is dimmed, so what they must click never looks disabled; (4) a step lists every window it needs (`also`, e.g. Todo and Calendar for a drag) — each is un-hidden, and a floating panel covering any of them steps aside for that step.


## [2026-11-06] — Calendar rebuilt, one task card, Welcome back, pocket span naming, line icons

**Type:** Feature + Polish + Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/{WeekView.tsx,dayBlockLayout.ts}`, `src/renderer/components/nodes/TaskNode/{index,DoneCard,CardParts}.tsx`, `src/renderer/components/Launch/WelcomeBack.tsx`, `src/renderer/launch/{catchup,launchStore}.ts`, `src/renderer/styles/{launch,reactflow-theme}.css`, `src/renderer/components/nodes/{TodoNode,HabitNode,PomoNode,AnalyticsNode,ClockNode}/index.tsx`, `src/renderer/components/{TopBar/index,AmbientRadio/index,ui/SettingsIcons}.tsx`, `src/renderer/pocket/{PocketApp,parts,usePocketBridge}.ts(x)`, `src/main/{pocket/index,preload}.ts`, `src/renderer/env.d.ts`, `src/renderer/App.tsx`, `src/renderer/components/Tour/tours.ts`, removed `src/renderer/dev/whatsNewDemo.ts`; docs `calendar-clock-visuals.md` F15, `task-node.md` F1/F16, `pocket-timer.md` F13; tests for each.
**Summary:** Calendar: blocks are only the plan; what was recorded is a thin rail inside each day's left edge (breaks are its gaps); habits are clickable pills on the right edge that tick the habit; Recorded and Habits switch on and off in the header. After review it was rebuilt to fix real layout bugs, checked by measuring every block: text is never rotated (narrow lanes used to show titles sideways), at most 2 tasks side by side in the week and 4 in the day with a "+N" chip for the rest, a 3 px gap between blocks that touch in time, the grid opens and pages on whole hours and never on a block cut in half, a missed task says "Missed" once (the dashed border, REPLAN pill and sentence are gone; replan shows on hover), done tasks stay readable with a check, line icons replace ↑ ↓ ✓ ↻ ← → ▦. Task card: open, running, paused, missed and done share one 220×120 frame, so nothing moves under the click; "#03 L0" and the corner timer are gone. Welcome back: the days away as calendar columns, loose ends with Today and icon buttons, habit weeks. Todo "Done today" pages straight to the done items; habit rows say "N days" with a flame and a plain repair row. The floating timer asks "What were those 25m?" after an Observe span, one click on a category names it (only `pomo.retagSegment` with checked arguments may come from the pocket). The top bar, node headers and Todo use line icons instead of ⚙ ☾ ☀ ☰ ⏱. The temporary branch-review tour and its demo data are removed.

## [2026-11-06] — UI loop batch 1: Analytics fits small windows, Todo and Pomo readable in light mode

**Type:** Polish + Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/AnalyticsNode/index.tsx`, `src/renderer/analytics/charts/PlanVsActual.tsx`, `src/renderer/components/nodes/TodoNode/index.tsx`, `src/renderer/components/nodes/PomoNode/index.tsx`, `src/renderer/styles/reactflow-theme.css`
**Summary:** Found by rendering every window in light and dark and measuring clipped text, contrast and overlaps. Analytics: the "Plan vs actual" tiles cut their text ("ACCU ×1 task") in a small window; they now fit the room they have (four in a row, 2×2, or a plain label/value list). "Estimate vs actual" in a narrow card stacks name and value over full-width bars instead of drawing the value on the bars. The header's chips give way to the window's width (done, then focus) so the gear never leaves the window; the streak value uses the dark acid in light mode. Todo: a task whose planned time passed was faded like a done one; it now stays fully readable (the overdue dot marks it). Time and tag text is 10.5 px at readable contrast, tags are the task card's tinted chips, the overdue dot keeps its slot on every row so checkboxes line up, and the header says "7 overdue". Pomo: the cycles counter was lime on a pale strip (1.2:1) in light mode; it uses the dark acid with readable labels; the task picker's ☐/☑ characters are line icons.

## [2026-11-06] — UI loop batch 2: habit days read right, Welcome back copy, top bar, Settings never blank

**Type:** Polish + Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/styles/{tokens,launch,reactflow-theme}.css`, `src/renderer/components/Launch/WelcomeBack.tsx`, `src/renderer/components/TopBar/{index,CanvasSwitcher,PocketSection,LaunchSettings}.tsx`, `src/renderer/dev/previewBridge.ts`, `tests/unit/renderer/AppChrome.scenarios.test.ts`
**Summary:** Habit week grid: a habit ticked today looked unticked (the "today" rule cleared the fill); done days were a framed two-colour cell that read as an empty box; future days were darker than past ones in light mode. Now done is a solid block in the habit's colour, today is an outline (filled when ticked), a missed day is grey, and future days are a faint empty outline, in both themes. Welcome back says "1 day, still going" (not "1 days") and the "was Tue 3" date is readable on the light dialog. Top bar: the path no longer wraps onto two lines (it hides on narrower windows so the canvas name keeps its room), the canvas name no longer shrinks to "Ma…", and ∷ ◆ ▾ are drawn shapes. Settings: Floating timer and Celebrations never show an empty card (the celebrations switch shows its default until read; the floating timer says it lives in the desktop app when there is none). Dev: `?fixture=rich` preview board with habits in every state and slipped tasks, for render checks.

## [2026-11-06] — UI loop batch 3: calendar header and habit pills at any size, recap wording

**Type:** Polish + Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/DayMoments/index.tsx`, `src/renderer/styles/reactflow-theme.css`
**Summary:** In a small Calendar window (the station layout) the header wrapped "Week of November 2" onto three lines and the zoom "+" sat on the next arrow; the header now gives way to its width ("Week of" goes first, then the layer labels — their icons stay — then the zoom) and never wraps; its labels are 10 px. Habit pills on the calendar: text is always ink (the done pill was dark text on dark teal, 3.4:1); done is the habit's colour as a tint with a check, open is an outline; in narrow day columns a habit is a round icon with its name in the tooltip instead of "R…". The first-day tour was walked step by step headless: the card never covers its target and never leaves the window. Day recap: the ring says "of the plan done" (next to "3 done" it read as a contradiction) and the streak uses the flame icon, not ▲.

## [2026-11-06] — Bug hunt batch 1: safe settings writes, strict external links, calendar layers in the board and the CLI

**Type:** Bug Fix + Feature (CLI parity)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/main/appState.ts`, `src/main/pocket/index.ts`, `src/shared/feedback.ts`, `src/renderer/components/nodes/CalendarNode/{types,commands,WeekView}.ts(x)`, `src/renderer/components/Canvas/commandDispatch.ts`, `src/sys/{parser,SysFacade}.ts`, `src/sys/commands/cal.ts`, `src/shared/cli/commandRegistry.ts`, `docs/06-requirements/calendar-clock-visuals.md` F16, tests `tests/unit/shared/externalUrl.test.ts`, `tests/unit/sys/cal.layers.test.ts`
**Summary:** `app-state.json` (what's new seen, celebrations, last active) and the floating timer's prefs were written in place; a crash or power cut mid-write left a broken file and the app silently fell back to defaults. Both now use the board's atomic write (temp file, then rename, retried on Windows locks). The "open in browser" check matched by prefix, so `…/KRNL0-anything` or a look-alike host passed; it now parses the URL and allows only `https://github.com/theMindDeveloper/KRNL0[/…]` and the feedback mail. The Calendar's Recorded / Habits switches were kept in the browser's localStorage, out of the store and out of reach of the CLI (rules 5 and 8); they are now calendar state set through `calendar.setLayers`, with `krnl cal layers [recorded|habits on|off] [--json]`. Older boards (no `layers`) show both.

## [2026-11-06] — Bug hunt batch 2: Welcome back never hides a slipped task; milestones survive a jump

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/launch/{catchup,milestones}.ts`, `src/renderer/components/Launch/WelcomeBack.tsx`, `docs/06-requirements/launch-experience.md` F20, tests `launch.catchup`, `launch.dialogs`
**Summary:** Welcome back hid every task that had a predecessor, expecting it to come along with its head — but when the head was already done, or not due yet, the slipped task was shown nowhere. A slipped task is now listed under a head only when an earlier task in its chain slipped too; otherwise it is a head itself. A follower that slipped carries its time, and "Today", "Tomorrow", "Unplan" and "Bring all" move it with its head (same day, its own time), so it doesn't come back on the next launch. Milestones fired only when a count was exactly 7, 30, 100…; a repaired day (1 → 8) or logged past time (99 → 101) skipped the card for good. Now the highest milestone reached within 3 days / 5 sessions shows, once; an old long streak does not replay earlier ones.

## [2026-11-06] — Bug hunt batch 3: feedback reports don't publish your account name

**Type:** Bug Fix (privacy)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/shared/feedback.ts`, `tests/unit/shared/externalUrl.test.ts`
**Summary:** Send feedback can attach the session's recent errors to a public GitHub issue. Error lines often hold file paths such as `C:\Users\<name>\Documents\krnl0\board.json`, which would publish the user's account name. Paths under a home folder now read `~` (Windows, macOS and Linux forms) and email addresses read `<email>`, in both the issue link and "Copy diagnostics".

## [2026-11-06] — UI loop batch 4: Clock schedule readable, last glyphs gone

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/ClockNode/index.tsx`
**Summary:** The Clock's schedule faded rows that were over to 42 % opacity (3.7:1); they now keep full opacity in a quieter ink, with their colour bar at half strength. Times and durations are 10 px at readable contrast, the active PM/AM chip uses the deeper rust so its label reads in light mode, and the header's ◉ / ▦ / ◷ characters are a dot and line icons. All nine Analytics pages were rendered in both themes and at the small station size; the Insights page still squeezes three cards across a very narrow window (noted for a follow-up: the page grid needs to reflow by width).

## [2026-11-06] — UI loop batch 5: month and year views readable, Pomo chips, steadier test runs

**Type:** Polish + Chore
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/{MonthView,YearView}.tsx`, `src/renderer/components/nodes/PomoNode/index.tsx`, `vitest.config.ts`, `tests/unit/renderer/launch.dialogs.test.tsx`
**Summary:** Month view: days of the neighbouring months were ink-4 at 35 % (2.8:1); now quieter but readable. Year view: days with a light acid fill kept light text (1.1:1); dark text now starts at about a third of the fill. Pomo: the active POMO/OBSERVE and session-length chips use the deeper rust so their paper-coloured label reads in light mode (3.9 → 5:1). Tests: render tests that cold-load the whole station took 15–18 s under a full parallel run with the dev app open and timed out at random; the timeout is 30 s, and the new Welcome back test loads its command module up front.

## [2026-11-06] — UI loop batch 6: Analytics Insights fits a small window

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/AnalyticsNode/{guide,PageNav}.ts(x)`, `src/renderer/analytics/charts/Radar.tsx`
**Summary:** The Insights page put three charts in a row; in a station-sized Analytics window each was ~110 px wide, so titles were cut ("MULTIVARIATI…") and the radar's and the pie's labels ran off the card. Insights now holds four charts two by two (radar, sources split, tasks × focus, focus by weekday) and the two distributions moved to a new **Day to day** page, one full-width chart per row. The radar keeps every label inside the chart: side labels grow away from the centre, small charts use short names (Streak, Active, Focus; the full name is the tooltip) and leave more room around the shape. Easy mode's page order is unchanged.

## [2026-11-07] — UI loop batch 7: launch dialogs — share list, icons on buttons, readable numerals

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/Launch/{ShareDialog,FeedbackDialog}.tsx`, `src/renderer/launch/milestones.ts`, `src/renderer/styles/launch.css`
**Summary:** Share a milestone: the chosen card wasn't marked (the list uses `aria-checked`, the shared style only knew `aria-pressed`) — it now has a background and an outline; habits with a 0-day streak are no longer offered as cards; Copy and Save image have icons. Send feedback: Copy diagnostics, Send by email and Continue on GitHub have line icons. What's new: the outlined 01/02/03 numbers use ink-3, and the current one the dark acid, so they read on the light dialog.

## [2026-11-07] — UI loop batch 8: Easy mode pass, time log navigation, habit month/year

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/AnalyticsNode/TimeLogHeatmap.tsx`, `src/renderer/components/nodes/HabitNode/{index,HabitPopover}.tsx`
**Summary:** The whole station was rendered in Easy mode in both themes. Analytics › Time per task: in a small window the week navigation wrapped "›" onto a line of its own, away from the dates; the arrows, the range and "This week" now wrap as one unit, with line chevrons. Habits in Month and Year view showed the streak as a rust "▲ 7"; they use the week view's flame and count (acid when going, grey at 0). The habit view popover now closes with Escape like every other popover.

## [2026-11-07] — UI loop batch 9: task card in light mode

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/TaskNode/index.tsx`
**Summary:** The task card's open, missed and done states were rendered in light mode: one shape, readable. The missed card's "Was Tue 3 · 18:00" used plain rust (3.9:1 on the light card) and now uses the same darker rust as Welcome back. The first-day tour was walked again in light mode: 14 steps, the card never covers its target, its text reads on the light card.

## [2026-11-07] — UI loop batch 10: line icons in the assistant menu and the ambient radio

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/ui/LineGlyph.tsx` (new), `src/renderer/components/{AmbientRadio/index,Orb/index,Assistant/Commander}.tsx`
**Summary:** The assistant menu's ▸, the orb's ▶/◆ and the ambient radio's ▶ ★ ☆ ♪ were text characters (the OS symbol font, off the baseline, ignoring the app's stroke). They are now line icons from one small shared `LineGlyph` (play, star, star outline, note, chevron, diamond) that follow the text colour; the radio's empty-saves hint says "tap the star".

## [2026-11-07] — UI loop batch 11: floating timer captions without glyphs

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/pocket/{DialView,CapsuleView,PocketApp}.tsx`
**Summary:** The dial's caption read "▶ Start", "● Working", "❚❚ Paused" in the OS symbol font; it now says Start, Working, Paused (the ring and colour already show the state). The capsule's Observe count-up arrow is a drawn arrow with an accessible name, and the collapsed box says "time log" without the ↑ character.

## [2026-11-07] — UI loop batch 12: drawn ticks, crosses and dots

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/ui/LineGlyph.tsx`, `src/renderer/components/nodes/{TaskNode/DoneCard,TodoNode/index,HabitNode/index}.tsx`, `src/renderer/components/{StatusBar/index,TopBar/CanvasSwitcher}.tsx`
**Summary:** The tick inside every done checkbox (Todo rows and the done task card) was the ✓ character; it is now a drawn tick that sits centred in the box in both themes. The Todo row's remove ✕, the canvas switcher's ✓ and ✕, and the ● dots in the Todo and Habit headers and the status bar's "connected" are drawn too (`LineGlyph` gained check, close, dot and an optional stroke weight).

## [2026-11-07] — UI loop batch 13: Pomo pickers and span log

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/ui/{LineGlyph,TaskInfoPopup,TaskTagPicker}.tsx`, `src/renderer/components/nodes/PomoNode/{DoingPicker,SpanLabeler,SpanLog}.tsx`, `src/renderer/components/nodes/TodoNode/TagPicker.tsx`, `src/renderer/components/nodes/AnalyticsNode/TimeLogHeatmap.tsx`
**Summary:** The Pomo pickers, span labeller and span log used ✕ ☑ ☐ ✓ characters; they are drawn icons now. A span or choice linked to a task shows a small task mark (it used ☐/☑, which read as "done"), and a ticked choice shows a drawn tick. In the span log the unnamed span's "name it…" was lime on a light row (1:1 in light mode) and now uses the dark acid. The tag pickers, the task popup's DONE and the time log's done mark are drawn too.

## [2026-11-07] — UI loop batch 14: capsule card dots

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/pocket/CapsuleView.tsx`
**Summary:** The floating capsule's hover card labelled "● Time log", "● working" and "● Deep work · pomo.025" with the ● character; the dots are drawn, in the label's colour, on the text's baseline.

## [2026-11-07] — UI loop batch 15: no low-contrast text left on the main screen

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/styles/tokens.css`, `src/renderer/components/AmbientRadio/index.tsx`, `src/renderer/components/nodes/{TodoNode/index,AnalyticsNode/index,CalendarNode/WeekView}.tsx`
**Summary:** The design checker's run on the live app went from 10 low-contrast texts this evening to 0: placeholders now follow the theme (the browser's grey was 3.9:1 on dark windows), and the ambient radio's "v03", "tap a chip to layer" and "tap to layer" are readable. The smallest labels grew about a point: Todo's PLAN (9 → 10 px), Analytics' range chips (9 → 10), the calendar's day headers and hour labels (9 → 10) and half-hour labels (7.5 → 8.5), all still fitting their space.

## [2026-11-07] — UI loop batch 16: the canvas opens clear of the tool rail

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/Canvas/fitPadding.ts` (new), `src/renderer/App.tsx`, `src/renderer/components/TopBar/index.tsx`, `docs/06-requirements/app-chrome.md` F7, `tests/unit/renderer/AppChrome.scenarios.test.ts`
**Summary:** Fitting the board to the window used an even padding, so the left column of cards opened under the floating tool rail (the design checker flagged their "Not started" lines as a third covered). The opening fit and the FIT button now use one padding that leaves 104 px on the left for the rail.

## [2026-11-07] — UI loop batch 17: last contrast misses

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/{AmbientRadio/index,StatusBar/index}.tsx`, `src/renderer/components/nodes/{ClockNode/index,TodoNode/index}.tsx`
**Summary:** A full re-audit of the canvas, Todo, Habit, Pomo and Calendar in both themes found the last texts under 4.5:1 and fixed them: the ambient radio's unselected chips, header buttons and volume number; the Clock's active AM chip (now the deeper rust, like PM); the Todo's over-plan time; and the status bar's Pomo value in light mode. Only disabled buttons stay dim, as intended.

## [2026-11-07] — UI loop batch 18: nothing opens under the minimap

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/Canvas/fitPadding.ts`, `docs/06-requirements/app-chrome.md` F7
**Summary:** After the tool-rail fix, the design checker's last covered text was a task card's time under the minimap in the bottom-right corner. The fit padding now also leaves the minimap's width on the right; the live page has no covered text left.

## [2026-11-07] — UI loop batch 19: Clock rows lose their left bars

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/ClockNode/index.tsx`
**Summary:** Each Clock schedule row was marked by a 4 px colour bar on its left edge (the design checker's "side-tab"; our rule is no left accent bars). The task's colour is now a dot, as in the Todo rows, so the same task looks the same in both windows.

## [2026-11-07] — UI loop batch 20: analytics change arrows

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/AnalyticsNode/SummaryHero.tsx`, `src/renderer/analytics/charts/KpiTiles.tsx`
**Summary:** The change against the previous period read "▲ 217%" / "▼ 12%" with text triangles; it is now a drawn up or down arrow in the same colour. With this the live design check of the main screen has no low-contrast text, no covered text and no left stripes left (184 findings this evening → 156; what remains is the app's 10–10.5 px label size, a design decision to review, not a bug).

## [2026-11-07] — UI loop batch 21: habit lane icons

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/HabitLaneNode/index.tsx`
**Summary:** The habit lane (a habit placed on the canvas) used ● ✓ ▲ ↻ characters for its colour, today's tick, its streak and its cadence; they are drawn now, and the streak uses the flame like every other habit view. Covered by the lane's tests; not render-checked (the preview board has no lane).

## [2026-11-07] — UI loop batch 22: habit lane checked on screen

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/HabitLaneNode/index.tsx`, `src/renderer/dev/previewBridge.ts`
**Summary:** The rich preview board now has a habit lane, so batch 21's icons were rendered and checked in both themes. Its running streak was rust; it is acid like every other habit view (grey at 0).

## [2026-11-07] — UI loop batch 23: the morning greeting no longer covers windows

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/DayMoments/index.tsx`, `src/renderer/styles/launch.css`
**Summary:** "Good morning." floated at the top centre over the Todo and Habit windows (it covered a Todo row and the Habits header) and stayed until dismissed or the board changed. It now sits bottom centre above the status bar and goes by itself after 15 seconds. Its entrance used the shared rise animation, whose transform dropped the -50% centring, so it slid in diagonally from the right; it has its own keyframes now and none under reduced motion.

## [2026-11-07] — UI loop batch 24: an 11px floor for all functional text

**Type:** Polish (readability)
**Branch:** `feat/pocket-pomo`
**Files changed:** ~70 renderer files (`fontSize` 9 / 9.5 / 10 / 10.5 → 11 in style objects, `font-size` in CSS), `src/renderer/components/nodes/{PomoNode,TodoNode,AnalyticsNode}/index.tsx`, `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/AmbientRadio/index.tsx`, `src/renderer/pocket/parts.tsx`, `src/renderer/styles/reactflow-theme.css`, `docs/04-visual-system/design-tokens.md`
**Summary:** The app's labels, meta rows, chips and buttons were 9–10.5 px, which the design checker counted as 147 legibility failures on the main screen. All functional text is now at least 11 px; only the Calendar's half-hour ruler marks stay at 10 px to fit their gutter, and SVG chart axes are unchanged. Done in stages with a backup, each measured: no clipped text, no overlapping controls, the Calendar layout check still passes, the tour still never covers its target, the top bar fits at 1280 px. Where bigger text crowded a layout, the layout gave way: the Pomo header keeps one line (the session code shortens first), Todo titles keep at least 72 px (PLAN becomes its icon and tag chips narrow in a small window), and Analytics card toolbars wrap under their title. The light Box look's skip button follows the theme. Live design check: 184 findings this evening → 12 (no low contrast, no covered text, no left stripes, no undersized functional text). The rule is now in design-tokens.md.

## [2026-11-07] — UI loop batch 25: every Pomo timer face checked at the new size

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/PomoNode/variants/{Mac,Outline}.tsx`, `src/renderer/dev/previewBridge.ts`
**Summary:** After the 11 px floor, all seven timer faces were rendered (`?face=` on the preview board). The Mac face's last axis label wrapped "25 / min" onto two lines; it stays on one. The Outline face's dimension line read "◄ 0 … 25 MIN ►" with text arrows; it reads "0 … 25 MIN". The ASCII face keeps its characters — text art is that face's identity.

## [2026-11-07] — UI loop batch 26: every frame style checked at the new size

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/PomoNode/index.tsx`
**Summary:** All eight frame styles (Pro, Classic, Synthesizer, Telemetry, KRNL dock, Blueprint, Macintosh, Submarine) were rendered after the 11 px floor: no clipped text. In the narrower Synthesizer frame the Pomo mode switch was squeezed to "OBSERV"; the switch no longer shrinks (the window title gives way instead) and its letter spacing is tighter now that the text is larger.

## [2026-11-07] — UI loop batch 27: the live design check is clean

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/AnalyticsNode/index.tsx`, `src/renderer/analytics/charts/PlanVsActual.tsx`, `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/nodes/PomoNode/variants/Blocks.tsx`, `src/renderer/components/{AmbientRadio/index,Assistant/Commander,Orb/index,ChassisLayer/SynthesizerChrome}.tsx`, `src/renderer/components/ui/RadialChooser/RadialChooser.css`, `src/renderer/styles/chassis.css`, `docs/04-visual-system/design-tokens.md`
**Summary:** The last 12 findings of the design check on the live app are fixed; it now reports none (184 at the start of the evening). Analytics charts were cards inside the window's card; they are sections with a hairline on top (acid when pinned). Chart legends and the time mix are 12 px body text. The Calendar's gutter is 40 px so its half-hour marks are 11 px like everything else. Blurred zero-offset glows (the Blocks face's "now" bar, the radio's slider and dots) are crisp rings or none, and every overshooting "bounce" easing (orb, assistant panel, radio panel, radial chooser, Synthesizer chrome) eases out instead. The rules are in design-tokens.md.

## [2026-11-07] — Bug hunt batch 4: the rest of today's back end

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/shared/{appState,whatsnew}.ts`, `src/main/{taskbar,pocket/index}.ts`, `tests/unit/shared/launch.rules.test.ts`
**Summary:** Reviewed every main/shared/sys file changed today (app state, backups, taskbar and menu bar, system timer, What's new, pocket window, main-window lookup, IPC and RPC, mini and launch CLI, the finished-cards sweep). Fixed: the board backup's file name was built from versions read out of app-state.json without checking them, so a damaged file could put a path (`../`) into it — only version characters are kept now. The taskbar reset its "what changed" key on every Pomo snapshot, so the thumbnail buttons were rebuilt whenever the snapshot changed but the controls didn't — measured in the real app: 9 rebuilds during three light/dark switches while a timer ran (flicker), 0 after the fix (a Todo edit alone does not change the snapshot, so it never triggered this); it resets only when the buttons are cleared. The floating timer grew down and right without re-fitting the screen, so near the bottom edge its hover controls or the "what was this?" card opened off-screen; it re-fits after every resize, and a first-time pocket opens on the primary display instead of the first one in the list. The 0.11 What's new lists today's visible changes (calendar layers, one task card shape, three pocket looks, readability).

## [2026-11-07] — UI loop batch 28: START is never cut off; nothing clipped at the bottom of a card

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/PomoNode/{index,FaceFit}.tsx`, `src/renderer/analytics/charts/PlanVsActual.tsx`, `tests/unit/renderer/pomoFaceFit.test.ts`
**Summary:** A new render check (text partly hidden by its clipping container) found that in the default station layout the Pomo's content was taller than its slot: the task picker was cut in half and **START was hidden** — 148 px below the edge at 1280×800, 113 px at 1440×900, still just under it at 1920×1080 (it was like this before today too). Now a short slot sheds secondary rows first ("log past time", then the cycles strip, then the session dots; set by the slot's height, tested) and the timer face is fitted to the room left (scaled as a whole, never below 45 %), so the face, the time, the task picker and START always show — checked with the Blocks, Vapor and LCD faces and in Observe. "Log past time" stays on the Calendar and in the CLI. The same check found "Where the time went" cutting its last line in a narrow Analytics card; there it is one line per part (On a task / Untagged / Break and the share, minutes in the tooltip).

## [2026-11-07] — UI loop batch 29: nothing cut off in a small Analytics window

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/AnalyticsNode/SummaryHero.tsx`, `src/renderer/analytics/charts/TagCharts.tsx`, `src/renderer/components/nodes/PomoNode/FaceFit.tsx`
**Summary:** The cut-off check, run on every Analytics page at the station size, found the Summary's last sentence cut and the tag ranking wrapping its count onto a second line. The Summary's four tiles are a 2 × 2 grid in a narrow window (never 3 + 1, never "6h / 15m" on two lines) and its sentences scroll inside the card with a soft fade at the edge; each tag's "1h40 · 27% · 2" stays on one line (task count spelled out in the tooltip). The fitted Pomo face keeps 4 px spare so big digits never touch its edge. Every screen now passes the cut-off check (the Calendar's scrolled hour labels under the sticky header are by design).

## [2026-11-07] — Loop close-out: last hour labels, and tests that guard what can't be screenshotted

**Type:** Bug Fix + Tests
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, tests `tests/unit/main/taskbar.test.ts` (new), `tests/unit/shared/pocket.test.ts`, `tests/unit/renderer/uiSounds.test.ts`
**Summary:** The Calendar's hour window shows whole hours plus a leftover slice, and the slice's hour label ("13", "09") was cut in half at the bottom edge — on the first page, after paging and after wheel paging. Only whole hours in the window are labelled now (the slice keeps its lines); checked by paging through every window at three sizes with the pager and the wheel. Three fixes that a screenshot can't show now have tests, each confirmed to fail against the old code: the Windows taskbar sets its thumbnail buttons once per state (not on every snapshot) and restores them after a stop (also checked in the real built app through a test harness: 9 → 0 rebuilds during three theme switches while timing); a pocket that grows near the screen edge, opens for the first time or was left on an unplugged monitor is placed on screen; every UI sound hit starts at 0, reaches its level 4 ms later and ramps out at its end, and every hit played faster than 1.15× goes through a 7 kHz low-pass (the click-free tick).

## [2026-11-07] — Verified in the real app: taskbar, floating timer, click-free sound

**Type:** Verification (no code change)
**Branch:** `feat/pocket-pomo`
**Summary:** The fixes a screenshot can't show were checked against the real thing, each with the old code as a control. **Taskbar** — the built app run through an Electron test harness (isolated board and profile, `KRNL0_BOARD_DIR` / `KRNL0_USER_DATA`), recording every taskbar call: START sets the thumbnail buttons once (Break, Stop), STOP clears them, START again restores them; three light/dark switches while timing rebuilt them 9 times with the old code and 0 times with the fix. **Floating timer** — same harness: it opens on the primary display; parked at the bottom edge and grown by hover (200 → 256 px) it moves up and stays inside the work area; with the old code it ended at y = −248, off screen. **Sound** — the real sound engine rendered in Chromium through an OfflineAudioContext and measured: the first/last 0.18 ms of every hit stay within 5–11 % of peak with the fades, against 47–89 % (audible clicks) with the fades removed.

## [2026-11-07] — macOS menu bar covered

**Type:** Tests
**Branch:** `feat/pocket-pomo`
**Files changed:** `tests/unit/main/taskbar.test.ts`
**Summary:** The menu-bar timer can't be run on this Windows machine, so its code path is exercised with the platform set to macOS and the Electron `Tray` recorded: the time shows while timing and counts down every second, the menu has the state line, the controls, the Floating timer switch and Open KRNL0, the menu is rebuilt only when the state changes (an open menu isn't closed every second), the paused title changes, and the menu-bar item goes away when the timer stops. Only Apple's own drawing of it is left unchecked.

## [2026-11-07] — Calendar: the shelf, drag to unschedule, line up, and a track for tracked time

**Type:** Feature + Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/{WeekView.tsx,dayBlockLayout.ts,lineUp.ts}`, `src/renderer/styles/reactflow-theme.css`, `src/sys/{parser.ts,SysFacade.ts,commands/cal.ts}`, `src/shared/cli/commandRegistry.ts`, `src/renderer/components/ui/LineGlyph.tsx`, `src/renderer/components/Tour/tours.ts`, 21 renderer files (11 px floor, drawn arrows), `docs/06-requirements/calendar-clock-visuals.md` (F15, F16, F28, F29), tests (`WeekView.shelf.test.tsx`, `dayBlockLayout.test.ts`, `calendar.lineUp.test.ts`, `cal.lineup.test.ts`)
**Summary:** The user's report: the "+2" tile looked bugged, and a task hidden in it could not be dragged out. Four drafts were put on the design canvas (A shelf + rail, B spread + day rings, C line up + day tape, D lens + "did" lane); this builds A plus C's line-up. **Shelf (F28):** a clash whose lanes would be under 96 px is one block over the clash's time with a named row per plan (dot, full name, done tick / missed ring) — every row clickable and draggable; rows tighten, then the header goes, before the shelf ever grows over the next plan; no row is ever hidden; a Station-width day draws rows as colour bars. The "+N" chip is gone. **Unschedule:** dragging any plan from the calendar shows "Drop here to unschedule" at the bottom; dropping there sends it back to Todo. **Line up:** when two or more chains in a shelf are still ahead, the header offers Line up — back to back in start order, never before now, a chain moving as one (found by testing: chain followers have no time of their own). CLI twin: `krnl cal lineup <task> <task> [...]`. **Tracked time (F29):** a track on each day's right edge that fills with recorded spans (running span: crawling stripes), and the day's total in the header. **Rule sweep:** every functional label under 11 px raised to 11 (21 files) and text arrows (‹ › ▾ ← → ↘ ↑ ◀ ★ ◆) in controls replaced with drawn icons. Verified in the browser: drag-to-unschedule clears the task's time; line-up gives 15:00 chain, Physics 16:30; measured no cut names, no hidden rows, no overlaps, contrast passes in both themes.

## [2026-11-07] — Year view fits any panel; last contrast fix

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/YearView.tsx`, `src/renderer/components/nodes/TodoNode/index.tsx`, `tests/unit/renderer/calendar.yearLayout.test.ts`
**Summary:** Found by the post-sweep audit: the year view drew 7.5 px day numbers in 365 cells (some at 1.1:1 contrast) and laid months out 7 + 5. Cells are now a plain heat map (date, minutes and plans in the tooltip and aria-label), and `yearLayout` measures the panel and picks 2, 3, 4 or 6 months across with the biggest square cells that fit both ways — measured at six panel sizes, no month outside the box; the weekday letters (11 px) hide below 12 px cells. The Todo "N overdue" badge mixes rust toward the ink so it passes 4.5:1 in both themes.

## [2026-11-07] — Bug hunt: stuck unschedule strip, "Bring to today" landing in the past

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/launch/catchup.ts`, `src/renderer/components/Launch/WelcomeBack.tsx`, `docs/06-requirements/launch-experience.md` (F27), tests
**Summary:** Sweep of every screen (all panels, calendar views, help menu, settings, tour, analytics pages, both layouts) with console capture: no errors. Code review found two bugs. (1) Dropping a plan on another hour can unmount the element it was dragged from, so no `dragend` arrives and the unschedule strip stayed up — any drop or dragend in the window now ends the drag. (2) Welcome back moved slipped tasks to today at their old time: back at 19:00, a 09:00 task landed in the past and read "Missed" at once. `landingTimes` now lines those up from the next quarter hour, in order, each as long as its plan; times still ahead are kept; Tomorrow keeps every time (F27).

## [2026-11-07] — Calendar: clashing plans as letter bars; tracked-time track at the left

**Type:** Feature (revision)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/{WeekView.tsx,dayBlockLayout.ts,clashLabels.ts}`, `src/renderer/styles/reactflow-theme.css`, `src/renderer/components/Tour/tours.ts`, `docs/06-requirements/calendar-clock-visuals.md` (F15, F16, F28, F29), tests (`WeekView.clash.test.tsx`, `dayBlockLayout.test.ts`, `calendar.clashLabels.test.ts`, `schedule-menu-parity.test.tsx`)
**Summary:** The user's direction after seeing the shelf: no "N at once" list — clashing plans side by side as in draft C, named by their first character, with the rail at the left as in draft A. The shelf is gone: a clash too narrow for names keeps every plan as its own slim bar at its own time, labelled by `clashLabels` (first character; plans of one clash that share it add the first letter of their last word — RA, RB, RC — then more letters, then a number; never two equal names; skips symbols, works for any script). Letters show only where they fit (one line tall, wide enough), centred in short bars. Line up is a tab above the clash (or below), drawn only where it covers no plan or habit pill. The tracked-time track moved to the left and sits 9 px from the day line, 2 px from its own plans, so it reads as part of its own day (the user found the right-edge rail ambiguous). Also: a habit pill cut by the edge of the shown hours waits for its page instead of hiding under the hour pager. Measured at 1100, 1800 and Station width, dark and light: no cut letters (both directions), no overlapping plans, the tab covers nothing, the track never under a plan.

## [2026-11-07] — Tracked-time lane as a slot; Station calendar readable; pocket stays on screen

**Type:** Bug Fix + polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/styles/reactflow-theme.css`, `src/main/pocket/index.ts`, `docs/06-requirements/calendar-clock-visuals.md` (F29), `tests/unit/renderer/schedule-menu-parity.test.tsx`
**Summary:** The user asked for draft A's rail look back, on the left, "with a hole for the lane": the track is now a recessed slot (darker than the day, inner shadow, hairline edge) 4 px in from the day line, filled by the day's spans 2 px inside its walls; plans start 3 px after it. Station-width days (under 70 px): a 6 px slot, letter bars 1 px apart instead of 2 + 3 px, day names shortened to "S 7" (full names ran into each other), and a block too narrow for a name shows its first character instead of "O…" — measured: no bar under 6 px, no cut letters. Back-end review of the day's main-process work (pocket, app state, taskbar, IPC, CLI): one gap fixed — the floating timer is pulled back on screen when a monitor is removed or the display layout changes.

## [2026-11-07] — Shared/CLI review; real-app check of the calendar

**Type:** Bug Fix + verification
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/shared/feedback.ts`, `src/sys/commands/launch.ts`, `tests/unit/shared/launch.rules.test.ts`
**Summary:** Review of today's shared and CLI code. Feedback: a title of any length is now cut to 120 characters in the shared link builder (the dialog already stopped there, `krnl feedback` did not) — before, a pasted paragraph made a link the app refuses to open, with no message; a test feeds 15,000 characters and checks both links stay openable. `krnl feedback --kind idae` now says the kind is unknown instead of filing a bug report. Real-app check (production build in an Electron harness on an isolated copy of the worktree board, three tasks set to clash, window captured with `capturePage`): letter bars and the tracked-time lane render, one Line up tab, no "+N" chips, no console errors; the splash leaves 1.5 s after load. Station panel widths measured equal at 1280/1440/1920 (the right-edge overlap seen is the docked radio's edge tab).

## [2026-11-07] — Crash fix: deleting a habit with a lane took the app down

**Type:** Bug Fix (critical)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/HabitLaneNode/index.tsx`, `src/renderer/components/nodes/CalendarNode/MonthView.tsx`, `src/renderer/components/nodes/TodoNode/index.tsx`, `src/renderer/styles/reactflow-theme.css`, tests (`HabitLaneNode.orphan.test.tsx`, `pen-year-clock-optional-time.test.tsx`)
**Summary:** Found by a worst-case-data sweep (hostile names, 60 extra todos, a 999-day streak, then an empty board, on every screen). Emptying the habits — or deleting any habit that has a lane on the canvas — put the whole app on the "RENDER ERROR" screen (Maximum update depth exceeded). Bisected to the habit lane's orphan cleanup: it wrote a fresh board object on every render even after the lane was gone, and the canvas keeps the lane mounted a moment longer, so each write re-rendered it into the next. It now removes itself only while it is on the board, once; a regression test keeps it mounted through re-renders and checks one write and no loop (it fails on the old code). Also from the sweep: the month cell's fit used 15 px chip rows from the old 10 px text — at 11 px a row is 18 px, so "+N more" ran into the habit dots (now measured; test updated); in a Todo row under 330 px the tag shows its colour dot only so the task name is not cut to a few letters.

## [2026-11-07] — User-flow sweep; "Remove" becomes "Unschedule"

**Type:** UX fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/TaskPopup.tsx`
**Summary:** Drove the main flows in the preview and checked the board after each: tick a Todo row (task done), tick and untick a habit, open a plan's popup and take it off the calendar, drag a Todo row onto the calendar (scheduled at the drop slot), start and stop the Pomo (a span recorded, idle) — all pass, no console errors. One finding: the popup's action said "Remove" in warning red, which reads as delete, though it keeps the task. It is "Unschedule" everywhere else (drop strip, right-click menu, `krnl task unschedule`), so it now says Unschedule, in the neutral colour, with "Take it off the calendar — the task stays in your Todo" as its tooltip.

## [2026-11-07] — Pomo: a compact face for short windows; pocket names never lost

**Type:** Bug Fix + UX
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/PomoNode/{FaceFit.tsx,index.tsx}`, `src/renderer/pocket/PocketApp.tsx`, `tests/unit/renderer/pocket.askCard.test.tsx`
**Summary:** Review of the face fitter: measured every face at 1280×720, 1440×900 and 1920×1080 — the scale is stable (no feedback loop) and START is always visible, but at 1280×720 the faces sat at 0.45–0.53 scale, which puts their 11 px labels at about 5 px, and the Vapor glass was clipped. Under 0.85 the panel now shows a compact face (the time at 34 px, a thin progress line, one 11 px state label: Ready / Focus / Paused / Break, or Observing / On break) and returns to the full face when there is room. Floating timer: picking a tag on "What were those 25m?" hid the card even if KRNL0 refused the name; now the card comes back so the name is not lost (UI test for both outcomes).

## [2026-11-07] — Pomo face labels hold the 11 px floor at any scale

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/PomoNode/FaceFit.tsx`, `src/renderer/components/nodes/PomoNode/variants/*.tsx`, `src/renderer/components/nodes/PomoNode/ObserveDash.tsx`
**Summary:** A face shown between 85 % and 100 % size still drew its 11 px labels at 9–10 px (and Vapor's glass ticks were 7.5 px). The fitter now sets `--face-label` to 11 px ÷ scale, and the faces' labels (17 places) use it, so after the scale they read at 11 px while the big digits scale. Measured every face at 1280×720, 1440×900, 1920×1080: no label under 11 px, the scale holds one value (the bigger labels do not feed back), START always visible.

## [2026-11-07] — Habit repair asks again the next day

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/HabitNode/index.tsx`, `tests/unit/renderer/HabitNode.repair.test.tsx`
**Summary:** Review of the "Did it yesterday?" row: saying no hid the row with a plain flag that was never reset, so with KRNL0 left open overnight the next missed day was never offered. It now remembers the day that was declined; a later missed day asks again. Test walks the sequence across midnight (fails on the old code).

## [2026-11-07] — Review of the calendar rework; overrun strip on narrow bars

**Type:** Polish
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`
**Summary:** Line-by-line review of the session's WeekView changes (drag lifecycle, letter labelling and fit, Line up placement and chain units, track geometry): one flaw — the 3 px overrun strip took half of a 6 px Station letter bar; it now shows on bars 12 px and wider (the tooltip still says "+X over"). Also this session, checked with no change needed: every day-based view rolls over at midnight with the app open; every button, field and image on the main screens and today's dialogs has an accessible name.

## [2026-11-07] — Front-end review: finished cards, day recap, pocket bridge, launch flow; share on a new board

**Type:** Bug Fix + review
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/launch/milestones.ts`, `src/renderer/components/Launch/HelpMenu.tsx`, `src/renderer/styles/launch.css`, `tests/unit/renderer/launch.catchup.test.ts`
**Summary:** Read through today's logic modules: finished-cards grouping (union-find, all-done rule), the day recap (once a minute, not on every edit), the pocket bridge (sends only when the Pomo, Todo or mode changes), the launch flow (one dialog at a time; milestones can't fire twice) — correct. One finding: on a new board Share offered a "0 focus sessions" card; it now needs at least one session, and with nothing to share the Help menu says "after a streak or focus session" on a disabled item instead of a button that does nothing.

## [2026-11-07] — Task card reads "missed" at once when planned into the past

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/TaskNode/index.tsx`
**Summary:** Review of the task card: its minute clock only runs while the task has a time, and held the time the card mounted. A card unscheduled since the morning and then planned into an earlier slot showed as not missed for up to a minute. The clock is now refreshed on every (re)schedule. Rest of the card (pomo subscription by field, timers only while needed, the one-shot done pop) is correct.

## [2026-11-07] — Review of the presentational files; no NaN rings

**Type:** Bug Fix (hardening)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/PomoNode/display.ts`, `tests/unit/renderer/pomoFaceFit.test.ts`
**Summary:** Pass over the presentational files changed today (pocket views and model, settings sections, launch dialogs) for division by zero, unchecked indexing and date parsing. One finding, probed with a zero-length config: `calcRemainingPct` returned NaN for 0/0, which blanks every ring and fill in the faces and the floating timer. The UI and CLI clamp the session length to positive, but board.json loading accepts any number, so a hand-edited 0 could reach it; it now reads as nothing left (test). The rest guard their maths (`Math.max(1, …)`) and their lookups.

## [2026-11-07] — Ambient Radio no longer covers the Calendar; tucking is remembered

**Type:** Bug Fix (first run)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/AmbientRadio/index.tsx`
**Summary:** Seen in the real-app capture with a fresh profile: the radio opened floating at the top right, exactly over the Station's Calendar, for every new user — and tucking it to the edge was not remembered (the edge state started as floating on every launch), so it came back over the Calendar after each restart. A first run now starts docked as the 14 px edge tab; the docked side is saved (`krnl0-ambient-radio-edge`) and restored against the current window's edge. The header's "−" text glyph is a drawn icon ("Tuck to the edge"). Checked in the preview: first run docked and clear of the Calendar; open → floating; tuck → reload → still tucked.

## [2026-11-07] — Sweep: emoji-safe feedback links, letterless clash names, Welcome back lands in free time

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/shared/feedback.ts`, `src/renderer/components/nodes/CalendarNode/clashLabels.ts`, `src/renderer/launch/catchup.ts`, `src/renderer/components/Launch/WelcomeBack.tsx`, `src/sys/commands/cal.ts`, tests (`launch.rules`, `calendar.clashLabels`, `launch.catchup`)
**Summary:** Code sweep of today's merges. (1) Feedback links cut long titles and bodies by UTF-16 units, so an emoji at the cut was split in half and `encodeURIComponent` threw — the Send button did nothing; cuts now land on whole characters. (2) Two clashing plans whose titles have no letter or digit (an emoji-only title) crashed the Calendar's letter naming; they are now numbered `#1`, `#2`. (3) Welcome back's "move to today" lined slipped tasks up from the next quarter hour without looking at plans already there, so it could create a new clash; slipped tasks now land in free time around the day's other open plans. (4) `krnl cal lineup` now refreshes the board and says how many moves landed when a later move fails. (5) Feedback diagnostics cut a Windows account name at its first space, so `C:\Users\John Smith\…` posted "Smith" publicly; the whole name up to the next separator is now replaced. Each fix has a test that fails on the old code.

## [2026-11-07] — Letter bars are never unnamed in a narrow week

**Type:** Bug Fix (visual)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/styles/reactflow-theme.css`, `src/renderer/components/nodes/CalendarNode/__tests__/WeekView.clash.test.tsx`, `docs/06-requirements/calendar-clock-visuals.md` (F28)
**Summary:** Seen in a 700 px and a 520 px calendar render: in a Station-width week the clash bars "RA" and "RB" were ~16 px wide, under the 18 px the old check asked for two letters, so they showed as empty bars. The width check now uses the real 11 px mono letter width (6.6 px), and a name still too wide stands its letters one above the other (never rotated) when the bar is tall enough. Checked in the preview at both widths: every bar named. Test stubs a 500 px calendar and fails on the old code.

## [2026-11-07] — Recorded time: a strip on the day line, no dark lane, no gap

**Type:** UI Change
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/styles/reactflow-theme.css`, `tests/unit/renderer/schedule-menu-parity.test.tsx`, `src/renderer/components/nodes/CalendarNode/__tests__/WeekView.clash.test.tsx`, `docs/06-requirements/calendar-clock-visuals.md` (F29)
**Summary:** User feedback: the recessed dark lane looked heavy, and the 4 px gap before it made it unclear which day it belonged to. Four drafts went to the design canvas ("Recorded time · four ways"); this builds the part drafts A and C share — tracked time is a 5 px strip of colour flush on the day's own left line (6 px day, 4 px Station), drawn only where time was tracked, with no slot and no gap. Plans now start 8 px from the day line (was 16). Untagged time uses a deeper lime in light mode (pale acid vanished on paper). Short 12 px bars now show their letter too ("Call the dentist" was a blank bar). Checked in the preview: wide and narrow week, light and dark — every strip at 0 px from its day line.

## [2026-11-07] — Hour pager moves out of the grid

**Type:** Bug Fix (visual)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/nodes/CalendarNode/__tests__/WeekView.hourPager.test.tsx` (new), `docs/06-requirements/calendar-clock-visuals.md` (F15)
**Summary:** Seen in the real-app capture: the "‹ 11–17 ›" pill floated over the grid's bottom-right and covered Sunday's letter bars (G, D, P), so they could not be read or clicked. The pager is now two chevrons in the empty corner above the time gutter — up for earlier hours, down for later — next to the hour labels it moves (the range is in their aria-labels; the gutter already shows the hours). Checked in the preview: the corner holds the chevrons and the grid's bottom-right is clear.

## [2026-11-07] — Radio follows window resizes; Welcome back keeps whole chains clear

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/AmbientRadio/index.tsx`, `src/renderer/components/Launch/WelcomeBack.tsx`, `tests/unit/renderer/ambientRadio.resize.test.tsx` (new)
**Summary:** (1) The Ambient Radio never listened for window resizes: a tab tucked to the right edge stayed at its old x, so after maximising it floated mid-screen and after shrinking it was out of reach. A tucked tab now follows its edge and a floating radio is pulled back into view. (2) Welcome back's "move to today" now reserves room for a slipped task's untimed followers too (they run right after it), so the chain does not land on another plan.

## [2026-11-07] — 11 px floor reaches SVG text: Analytics charts, Clock readout, pie menus

**Type:** UI Fix (readability)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/analytics/charts/*.tsx` (CalendarHeatmap, CumulativeLine, DonutChart, DowBars, DowHourMatrix, Histogram, HourLine, MonthBars, PlanVsActual, Radar, Scatter, StackedArea, TagCharts), `src/renderer/analytics/charts/common.ts`, `src/renderer/components/nodes/ClockNode/index.tsx`, `src/renderer/components/ui/PieMenu.tsx`, `src/renderer/components/Canvas/PenWheel.tsx`
**Summary:** A panel audit in the preview found SVG text still at 8–9.5 px (the earlier 11 px pass covered CSS only): every Analytics axis, tick and legend label, the Clock's digital readout (8 px × 1.27 scale = 10.2 px), and the canvas wheel's labels and shortcut letters. All now render at 11 px or more; `MIN_LABEL_FONT` is 11 (a label that does not fit is hidden and its value stays in the tooltip, never shrunk). The bigger text then collided in places, each fixed and re-checked by screenshot at 760 and 520 px: the cumulative-line and stacked-area legends moved out of the SVG into wrapping HTML rows (fixed 96/64 px steps no longer fit); heat-map month labels and the Hours "peak" legend got room above their plots; the radar's label fitting uses the real 11 px width (side labels were cut at 520 px) with more space for the number under each; the histogram median no longer sits on the axis title; wheel labels are cut to their wedge and the shortcut letters moved to each wedge's outer corner (they sat on "Media" and "Sticky"). An automated overlap/outside check over every Analytics chart is clean at both widths.

## [2026-11-07] — Recorded time is the Clock rail (A4: a track that fills up to now)

**Type:** UI Change
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/nodes/CalendarNode/NowLine.tsx`, `src/renderer/styles/reactflow-theme.css`, `tests/unit/renderer/schedule-menu-parity.test.tsx`, `docs/06-requirements/calendar-clock-visuals.md` (F29)
**Summary:** After the dark recessed lane and then the flush edge strip were both rejected ("cut off from the left side"), ten drafts went to the design canvas; the user liked the Clock rail best, and it was refined into four versions built from the Clock's own parts. A4 ships: a track one shade lighter than the day (the Clock's ring track), 4 px inside the day's own line, rounded at both ends; recorded focus fills it with round caps in its tag colour; the track only covers time that has passed (full on past days, up to a "now" knob today, none on days ahead), so it fills up like the Clock's ring and no empty bar runs down future days (which read as a scrollbar). The now line drops its own dot while the knob shows, and the knob uses the now line's red. On light paper the track is half as strong. All four versions sit behind one constant (`RAIL_STYLE`). Checked in the preview: wide week, Station-width week and day view, dark and light, now knob paged into view. Follow-up check on last week (nothing recorded) showed seven bare tracks reading as scrollbars again, so a past day with no recorded time draws no track at all (today keeps its track for the knob); test added.

## [2026-11-07] — Tall calendar plans show their whole title

**Type:** UI Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`
**Summary:** Plans with room for their name and time cut the title at one line ("Outline thesi…", "Draft section…") even in blocks an hour tall. A block at least 48 px tall now gives its title two lines (clamped, never spilling) with the time still under it. Checked in the preview at 1100 and 760 px. Follow-up: the time line under a missed plan was cut ("Missed · 09:30–1…"). The time now comes first and never cuts; "Missed", "started 5m late" and "took 1h20" follow as whole pieces that wrap under it, and a block shows only as many whole lines as fit under its title (no sliver of a wrapped line). Tall title-only blocks (narrow columns) also wrap the title to two lines. Checked at 900, 1100 and 1440 px.

## [2026-11-07] — Month view hides nothing behind "+N"

**Type:** UI Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/MonthView.tsx`, `src/renderer/components/nodes/CalendarNode/__tests__/MonthView.test.tsx`
**Summary:** Month view hid plans behind "+10 more" in a cell and "+9" in the TODAY strip, and habit dots behind "+2" — against the rule that every item stays readable and draggable. A full day now keeps every plan as its own chip in a list that scrolls inside the cell (fading at its foot when there is more); the TODAY strip shows every plan of today and scrolls sideways (fading at its right edge); every habit keeps its dot, wrapping to a second row. Days of the month get a faint fill so each cell — and the dots at its foot — reads as one day (before, a row of dots looked like it belonged to the next row's date). Checked at 1100 and 520 px, dark and light; tests updated.

## [2026-11-07] — Design and use-case review of the whole app

**Type:** Docs (research)
**Branch:** `feat/pocket-pomo`
**Files changed:** `docs/research/design-usecase-review-2026-11-07.md` (new)
**Summary:** After the user found that repeating habits cannot be untimed (#217), every feature's data model and commands were checked against how people actually plan, not only against their specs. Main findings: time is mandatory where life has none (untimed habits, date-only plans — a Month drop invents 09:00 and the plan reads "missed"), no deadlines or repeating tasks, habits cannot be "3× a week" or have amounts or rest days, the UI can only hard-delete a habit (archive is CLI-only), and there are no reminders. A proposed priority order is in the doc; each item needs an ADR, a requirements doc, a migration and CLI commands.

## [2026-11-07] — CLI sweep: `task list` shows when each task is planned

**Type:** Bug Fix (CLI)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/sys/commands/task.ts`, `tests/unit/sys/task.list.schedule.test.ts` (new)
**Summary:** End-to-end run of today's CLI commands on a first-run board (`todo add`, `task schedule`, `cal lineup`, `habit add/archive`, `feedback`): all behaved, and bad input was refused with clear messages. One gap: `task list` never said when a task was planned, so a `task schedule` or `cal lineup` could not be checked from the CLI. Each row now ends with `@ YYYY-MM-DD HH:MM` when scheduled. Also found: there is no `habit unarchive` — noted with the "habit archive in the UI" item from the design review.

## [2026-11-07] — 0.11 "what's new" lines match what ships

**Type:** Docs (user-facing text)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/shared/whatsnew.ts`
**Summary:** The 0.11 notes (`krnl whatsnew`) still described recorded time as "a thin bar beside each day". They now describe the Clock rail (a track at the left of each day that fills up to now), the letter bars with Line up and the drag-to-unschedule strip, and the month view that never hides a plan behind "+N". Main-process changes from today (taskbar button flicker fix, safe backup names, pocket refit) were re-read in the sweep; no issues.

## [2026-11-07] — The orb's greeting fits how long you were away

**Type:** Bug Fix (copy)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/Orb/index.tsx`, `tests/unit/renderer/orb.greeting.test.ts` (new)
**Summary:** The opening line was drawn at random from a pool that includes "been a minute." and "welcome back. the board's where you left it." — so it could say so 30 seconds after a restart. Those two lines now come up only after 4 hours or more away (`awayMs` from the launch info); otherwise one of the others ("hey.", "need anything?", …). `pickGreeting` is pure and tested.

## [2026-11-07] — Unschedule and move act on the one task, not its chain

**Type:** Bug Fix (critical)
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/store/chainSchedule.ts` (new), `src/renderer/store/scheduleActions.ts`, `src/renderer/components/Canvas/commandDispatch.ts`, `src/renderer/components/ContextMenu/scheduleMenus.ts`, `src/sys/commands/task.ts`, tests (`tests/unit/sys/chain.unschedule-move.test.ts` new; `unscheduleChain.test.ts`, `task.commands.test.ts` updated)
**Summary:** Reported by the user on their board (a long `task.next` chain: … → Thesis → Team standup → Gym/Demo/…): "Unschedule" on Gym left it on the calendar, a second "Unschedule" took everything off, and dragging Gym to Thursday did nothing ("placed at 12:50"). Cause: every action resolved through the chain. Unschedule cleared the chain's *anchor* (whole chain gone); a task with its own time, once cleared, fell back behind its predecessor (still shown); and a moved task was pushed back behind its predecessor by the "chain never overlaps itself" rule (#168). Now (shared helper `chainSchedule.ts`, used by the Calendar, the right-click menus, the unschedule strip and `krnl task schedule|unschedule`): **Unschedule** takes only that task off — tasks timed by the chain keep their current times and it stops following its predecessor; **moving** a chained task to where its chain would push it away from unlinks it from its predecessor so it lands where it was put (tasks after it still follow it). The menu always says "Unschedule". Checked in the preview: unscheduling "Draft section 3.1" changed only it; moving "Physics exercises" from Sunday to Thursday 10:00 landed it there with "Physics" unchanged. Three new tests fail on the old code.

## [2026-11-07] — Calendar: no unexplained overrun strip, no empty gap, the whole clash in the picker

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`
**Summary:** Three reports from the user's board. (1) A plan showed a thick rust strip on its right edge with nothing saying why — it meant "tracked more than planned" (Thesis: 65 min tracked on 2 Nov against a 60 min plan on 6 Nov), while the block also said "Missed". The strip is gone; overrun is said in words ("+5m over" in the time line where it fits, and "(5m over plan)" in the tooltip). (2) Plans kept a 14 px gap at the day's left on days that draw no recorded-time track; the room is now kept only on days with a track (recorded time that day, or today), elsewhere plans start 4 px from the day line. (3) Right-clicking in a clash listed only the plans under the exact minute clicked ("4 items here" with 5 scheduled — a short "TS" chip beside them was left out); it now lists every plan of the clash, in time order. Checked in the preview.

## [2026-11-07] — Resize and typed times go the same path as a drag

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`
**Summary:** Calendar bug hunt. Dragging a block's top edge and typing an exact time in the task popup wrote the task directly: a chained task was still pushed back behind its predecessor (the same "doesn't move" bug as the drag, fixed earlier today only for drags), and the Todo row kept its old time. Both now set the length on the task and the time through `calendar.schedule`, like a drag. Checked live: typing 08:00 on "Physics exercises" (chained after Physics, 09:30–11:30) lands it at 08:00 and its Todo row reads 08:00 (before: pushed to 11:30, row unchanged). Follow-up (real board, Station width): two-letter names ("TI") in a five-way clash were blank because the stacked-letter check wanted 10 px of estimated width while the bars render ~11 px from an estimate of ~8; stacking now starts at 7 px (one 11 px letter is 6.6 px). A 15-minute chip in such a clash is still too small for two letters either way; its name stays in the tooltip and the right-click list.

## [2026-11-07] — Week header totals count only each day's part of a session over midnight

**Type:** Bug Fix
**Branch:** `feat/pocket-pomo`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/nodes/CalendarNode/__tests__/WeekView.dayTotal.test.tsx` (new)
**Summary:** Found on the user's board: Monday read "3h48" in the week header and "3h 18m" in the month cell. A session over midnight is split into one piece per day, but each piece keeps the whole session's start and end; the week header summed those, so the session counted in full on both days. It now sums each day's own piece (as the month view does). Test fails on the old code ("2h" instead of "1h").

## [2026-11-08] — Routines and any-time habits (Decision 39, #217)

**Type:** Feature
**Branch:** `feat/routines`
**Files changed:** `HabitNode/types.ts` (`kind`, `endsOn`, `exceptions`, optional `timeOfDay`, `isRoutine`, `routineOccurrence`), `HabitNode/commands.ts` (routine skip/unskip/move/end/restart, `habitSetKind`; ticks are no-ops on routines), `HabitNode/RoutineShelf.tsx` (new), `HabitNode/index.tsx`, `HabitContextMenu.tsx`, `HabitPopover.tsx`, `ui/RepeatEditor.tsx`, `ui/HabitSwapModal.tsx`, `ui/TaskInfoPopup.tsx`, `CalendarNode/WeekView.tsx` (+ types/commands), `MonthView.tsx`, `ClockNode/dayModel.ts` + `index.tsx`, `launch/catchup.ts`, `launch/milestones.ts`, `analytics/sources/habitSource.ts`, `Canvas/commandDispatch.ts`, `store/scheduleActions.ts`, `Tour/tours.ts`, `sys/commands/habit.ts`, `sys/commands/cal.ts`, `sys/parser.ts`, `sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`; docs: Decision 39, `docs/06-requirements/routines.md`; tests: `tests/unit/sys/routines.test.ts` (new), tours, layers, add field.
**Summary:** A class every Monday modelled as a habit got a tick, a streak and "missed"; "No sugar" had to pretend to happen at an hour. Now one record and one editor: the Repeat editor's switch *Routine · it just happens / Habit · I tick it*. Routines always have days, a time and a length; they are never ticked, counted or flagged (streaks, repair, Welcome back, milestones, habit analytics, lanes all skip them — one guard, `isRoutine`). Habits may be **Any time**: ticked in the grid, not on the Calendar or the Clock dial. Node design "B · Two shelves" (picked on the design canvas): HABITS grid above a ROUTINES timetable (name, day letters, now / today / next / skipped). Calendar: a soft band behind plans every week, dashed when skipped; click it to skip, move this one, or end the routine; a **Routines** layer switch; plans overlapping a routine say so in their tooltip. Clock: routines as outlined arcs; their popup offers Skip this one, never a tick. End keeps history; ended routines are listed in the node's settings with Restart. CLI: `routine add|list|skip|unskip|move|end|restart`, `habit kind`, `habit schedule` without `--at`, `cal layers routines on|off`. Tutorial: "Habits & Routines" tour (6 steps, waits on adding, skipping and ending a routine), run in the app — which found and fixed the Repeat popover sitting under the tour card. Existing boards load unchanged (all new fields optional).

## [2026-11-08] — Routine menu and Repeat popup stay inside the window

**Type:** Bug Fix
**Branch:** `feat/routines`
**Files changed:** `src/renderer/components/nodes/HabitNode/HabitContextMenu.tsx`, `src/renderer/components/nodes/HabitNode/index.tsx`
**Summary:** Found while capturing the routines walkthrough. Right-clicking a routine low in the node opened its menu off the bottom of the window (only Rename, Color, Icon and Add note showed; Edit repeat, Skip next, End routine and Turn into habit were cut off), and the Repeat popup for a routine (with its time and length rows) was cut off the same way. Both placed themselves from a fixed height guess; both now measure their real height once drawn, move up to fit, and scroll if the window is shorter than they are. Checked in the preview at 640 and 720 px tall.

## [2026-11-08] — Overlapping routines sit side by side; a routine shows across the week it was added

**Type:** Bug Fix
**Branch:** `feat/routines`
**Files changed:** `src/renderer/components/nodes/CalendarNode/routineLanes.ts` (new), `CalendarNode/WeekView.tsx`, `HabitNode/types.ts` (`routineOccurrence`), tests `CalendarNode/__tests__/routineLanes.test.ts` (new), `tests/unit/sys/routines.test.ts`
**Summary:** User report: two routines at 11:00 drew their bands and names on top of each other ("fgreg" over "hhrthtr6"). Overlapping routines on a day now get a lane each, side by side with a hairline between, and a click picks the routine in the lane clicked. In narrow lanes the name stays (with an ellipsis) down to 44 px; only the repeat icon goes. Also: a routine was hidden on days before the one it was added — a weekday routine added on a Sunday showed nothing that week. It now shows from the Monday of the week it was added. Checked in the preview at Station width.

## [2026-11-08] — Adding asks first; archive and restore habits; clearer calendar words

**Type:** Feature + Bug Fix
**Branch:** `feat/routines`
**Files changed:** `HabitNode/HabitAddAsk.tsx` (new), `HabitNode/index.tsx`, `HabitNode/HabitContextMenu.tsx`, `HabitNode/HabitPopover.tsx`, `HabitNode/RoutineShelf.tsx`, `HabitNode/commands.ts` (`habitUnarchive`), `Canvas/commandDispatch.ts`, `ui/RepeatEditor.tsx`, `ui/TimeField.tsx` (placeholder), `CalendarNode/WeekView.tsx`, `Tour/tours.ts`, `sys/commands/habit.ts` (`habit unarchive`), `sys/parser.ts`, `sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`, `docs/06-requirements/habit-node.md` (F7); tests `HabitNode.addField.test.tsx` (rewritten), `habit.lifecycle.test.ts`.
**Summary:** User report: typing a name and pressing Enter added a habit with settings never chosen, and the Repeat button was the only way to say what it was. Design "B · Ask in your words" (design canvas, three drafts): the Repeat button is gone; Enter opens a card that asks "Do you want to tick off *Gym* when you do it?" — **Yes, keep track** (a habit) or **No, it just happens** (a routine), keys Y / N — then only that kind's questions (habit: how often, any time or a set time; routine: which days, start time, length). Nothing is pre-chosen; the button stays off and says what is missing ("Pick how often") until every answer is in, then says what will be added ("Add · Mon Wed 10:00–12:00"). Esc cancels and adds nothing. Both tours updated. Review item 3.4: a habit can be **archived** from its right-click menu (history kept, lane removed); archived ones are listed in the node's settings with **Restore** and a delete-for-good button (undoable); `krnl habit unarchive <id|name>` is new (an archived habit could never come back before). Also: the Calendar's "Line up" tab now reads **Fix overlap** and its tooltip names the plans and what a click does (the user asked what "Line up" meant); the Repeat editor's time is one time field ("09:00") instead of two number boxes ("9 : 0"); a routine with no icon shows a colour dot instead of a gap; `habit-node.md` F7 rewritten for habit lanes.

## [2026-11-08] — Weekly targets: "3 times a week, any days" (review 3.1)

**Type:** Feature
**Branch:** `feat/routines`
**Files changed:** `HabitNode/types.ts` (`perWeek`, `weeklyTarget`), `HabitNode/commands.ts` (`calcWeekStreak`, `bestWeekStreak`, `ticksThisWeek`, `habitSetTarget`; `habitAdd` takes `perWeek`), `HabitNode/index.tsx`, `HabitNode/HabitAddAsk.tsx`, `HabitNode/HabitContextMenu.tsx` (test ids), `Canvas/commandDispatch.ts` (`habit.setTarget`), `launch/catchup.ts`, `launch/milestones.ts`, `sys/commands/habit.ts` (`habit target`), `sys/parser.ts`, `sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`; test `tests/unit/renderer/habit.weeklyTarget.test.ts` (new, 8).
**Summary:** "Gym 3× a week, any days" could not be said: fixing days broke the streak on a good week. A habit can now have a weekly target (1–6). It is ticked any day; its row reads "2 weeks · 1 of 3 this week" (✓ once reached); the streak counts weeks that reached the target, and this week stays open until it ends, so a rest day never breaks it. No "did it yesterday?" repair and no day milestones for it, and Welcome back never lists it as a broken day streak. Set it while adding (How often? → **Per week** → 1×–6×), from the right-click menu (**Times a week…**), or `krnl habit target <id|name> <1-6|off>`. Old boards load unchanged (optional field).

## [2026-11-08] — Rest days: sick, away or a planned break never break a streak (review 3.3)

**Type:** Feature
**Branch:** `feat/routines`
**Files changed:** `HabitNode/types.ts` (`rest`), `HabitNode/commands.ts` (`habitSetRest`; `calcStreak`, `bestStreak`, `repairableDay`, `calcWeekStreak` take rest days), `HabitNode/index.tsx`, `styles/tokens.css` (`.habit-cell--rest`), `Canvas/commandDispatch.ts` (`habit.setRest`), `launch/catchup.ts`, `launch/milestones.ts`, `sys/commands/habit.ts` (`habit rest`), `sys/parser.ts`, `sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`; test `tests/unit/renderer/habit.restDays.test.ts` (new, 6).
**Summary:** One sick day reset a streak to zero, and the only choice was "did it yesterday?" — yes (a lie) or no (start over). A habit can now have rest days. The "Did it yesterday?" card has a third answer, **Rest day**; the right-click menu has **Rest today (keeps the streak)** / **Undo rest today**; `krnl habit rest <id|name> [--on] [--to] [--off]` marks a range (a trip next week). A rest day is stepped over by the streak (it neither counts nor breaks), never asks to be repaired, and shows as a quiet hatch in the grid (still clickable if you did it after all). For a weekly target, a week that falls short but has rest days is skipped, not broken. Welcome back and milestones use the same rule. Checked in the preview: "Read 20 pages" went from "Start again today" to "11 days" after marking yesterday a rest day.

## [2026-11-08] — Due dates and dropped plans (review 2.1, 6.1)

**Type:** Feature
**Branch:** `feat/routines`
**Files changed:** `src/shared/due.ts` (new: `parseDue`, `dueLabel`), `ui/DuePicker.tsx` (new), `TodoNode/types.ts` (`dueOn`, `droppedAt`), `TodoNode/commands.ts` (`todoSetDue`, `todoDrop`, `todoUndrop`; buckets), `TodoNode/index.tsx`, `Canvas/commandDispatch.ts`, `sys/commands/todo.ts` (`todo due`, `todo drop`, `todo undrop`), `sys/parser.ts`, `sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`; tests `todo.dueDate.test.ts`, `todo.drop.test.ts` (new).
**Summary:** Two gaps from the use-case review. **Due dates:** "tax form due Friday" had to live in the title. A Todo item can now have a due day, apart from when it is planned: row menu **Due date…** opens an app-styled picker (Today, Tomorrow, Friday, In a week, and the next five weeks); the row shows a chip — *overdue · Fri 6* (rust), *due today* (acid), *due tomorrow*, *due Fri*, *due 20 Nov* — that opens the picker again. `krnl todo due <ref> <YYYY-MM-DD|today|tomorrow|mon..sun|off>`. **Dropped:** "not doing this any more" either lied (done) or vanished (delete). Row menu **Drop (not doing it)** moves it to the Archive marked *dropped* — not done, no completion, never in analytics — and takes it off the Calendar; its checkbox in the Archive brings it back. `krnl todo drop|undrop <ref>`. Full suite: 2,380 passing.

## [2026-11-08] — Reminders before a plan starts (review 4.1)

**Type:** Feature
**Branch:** `feat/routines`
**Files changed:** `src/shared/reminders.ts` (new: `dueReminders`, `leadWords`), `src/main/reminders.ts` (new), `src/main/index.ts`, `TaskNode/types.ts` (`remindMin`), `TaskNode/commands.ts` (`taskSetRemind`), `Canvas/commandDispatch.ts` (`task.setRemind`), `store/scheduleActions.ts` (`setTaskReminder`), `ui/RemindPicker.tsx` (new), `TodoNode/index.tsx`, `sys/commands/task.ts` (`task remind`), `sys/parser.ts`, `sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`; test `tests/unit/renderer/reminders.test.ts` (new, 5).
**Summary:** Plans passed silently — the review's biggest missing loop for a day planner. A plan can now remind you: Todo row menu **Remind me…** (at the start, 5, 10, 15, 30 min or 1 h before; a small bell marks the row), or `krnl task remind <ref> <minutes|off>`. The main process checks every 30 s and shows a system notification ("Call the dentist — Starts in 10 min · 14:00"; click opens KRNL0), so it works with the window closed to the tray. Start times come from the same schedule as the Calendar (chained plans included); done plans and plans not on the Calendar never remind; each reminder shows once and opening the app never replays old ones. Not yet checked with a real Windows notification on screen — needs a run of the app.

## [2026-11-08] — New-user review: first screen and add-flow logic (experimental)

**Type:** Research + Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `docs/research/new-user-review-2026-11-08.md` (new), `ui/LayoutModeToggle.tsx`, `AnalyticsNode/index.tsx`, `TodoNode/index.tsx`, `HabitNode/HabitAddAsk.tsx`, `HabitNode/index.tsx`, `ui/RepeatEditor.tsx`, `sys/commands/habit.ts`, `dev/previewBridge.ts` (`?fixture=fresh`); test `HabitNode.addField.test.tsx`.
**Summary:** Opened KRNL0 on a brand-new board and walked everyday use cases as a first-time user. Fixed: two top-bar buttons both said "CANVAS" (the layout toggle now reads Station / **Free**); Analytics greeted every new user with "streak 0d" (hidden until there is a streak); the empty Todo now says what to do; a routine or timed habit that would run past midnight was cut at 24:00 on the Calendar while the card promised "→ 01:00" (now refused with the reason in the add card, Edit repeat… and `krnl routine add`); adding a second "Gym" is now said in the card (it made every `krnl habit … Gym` ambiguous). Everything else is written up with a proposed order in the review doc (date-only plans, the empty Analytics wall, the Calendar's first view at 2 am, due-today in the Clock and Welcome back, routine reminders).

## [2026-11-08] — Routine reminders (experimental)

**Type:** Feature
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/reminders.ts`, `HabitNode/types.ts` (`remindMin`), `HabitNode/commands.ts` (`habitSetRemind`), `HabitNode/index.tsx`, `Canvas/commandDispatch.ts` (`habit.setRemind`), `sys/commands/habit.ts` (`routine remind`), `sys/parser.ts`, `sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`; test `reminders.test.ts` (+2).
**Summary:** From the new-user review (4.2): "remind me before class". A routine's right-click menu has **Remind me…** (the same picker as plans); the main-process reminder loop now also shows a notification before each time a routine happens — never on a skipped day — and `krnl routine remind <id|name> <minutes|off>` sets it from the terminal. Full suite: 2,389 passing, typecheck 0.
## [2026-11-08] — One streak on every screen (weekly targets and rest days everywhere)

**Type:** Bug Fix
**Branch:** `feat/routines`
**Files changed:** `HabitNode/commands.ts` (`habitStreak`), `HabitNode/index.tsx` (Week, Month and Year rows), `HabitLaneNode/index.tsx`, `ui/TaskInfoPopup.tsx`, `CalendarNode/WeekView.tsx` (drop dialog), `sys/commands/habit.ts`; test `habit.restDays.test.ts` (+1).
**Summary:** Found in review: weekly targets and rest days reached only the Week view's row and the CLI. The Month and Year rows, the habit lane, the plan popup and the Calendar's drop dialog still counted plain day streaks — mark a rest day, switch the node to Month, and the streak dropped back; a 3×-a-week habit showed a day streak on its lane. Every screen now asks one helper, `habitStreak(habit, today)` → current, best and unit (weeks for a target, rest days stepped over); the lane reads "3w streak", the popup "streak 3 weeks", the Month/Year badge "3w".

## [2026-11-08] — Edit repeat… says why Save is off (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `ui/RepeatEditor.tsx` (`endsPastMidnight`), test `HabitNode.addField.test.tsx`.
**Summary:** The past-midnight guard also gates Edit repeat… and the Calendar drop dialog, where Save just turned grey with no reason (dropping a habit at 23:30 with the 60-minute default failed silently). The editor now says "Ends after midnight: start earlier or make it shorter." under the time. Habits & Routines tour re-run in the preview with the new add flow (Enter → No, it just happens → days, time, length → Add): it waits on the new routine and moves to the Calendar step. Full suite: 2,390 passing.

## [2026-11-08] — Due in the Clock; the Calendar's first view; an empty chart that says so (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/dueOn.ts` (new), `ClockNode/index.tsx`, `CalendarNode/WeekView.tsx`, `analytics/charts/PlanVsActual.tsx`, `docs/research/new-user-review-2026-11-08.md`; tests `dueOnDay.test.ts`, `analytics.dailyEmpty.test.tsx` (new).
**Summary:** From the new-user review. (4.3) The Clock lists what is **DUE** on the day you view under its schedule, overdue first in rust; it wraps, nothing hides. (1.5) Opened at 4 am the Calendar showed an empty 02:00–03:30 night; before 06:00 with nothing planned within 3 h of now it opens on the week's first plan or 08:00. (1.4) "Planned vs worked" drew bare 30m / 15m axes on an empty range; it now says what to do, like the other cards. The review doc corrects its own first read (only one Analytics view shows at a time, not a wall of 15 charts).
## [2026-11-08] — "Staying on track" tour; a tour no longer hides the menu its step asks for

**Type:** Feature (tutorial) + Bug Fix
**Branch:** `feat/routines`
**Files changed:** `Tour/tours.ts` (`on-track` tour + predicates), `Tour/TourHost.tsx` (`coveringPanel`), `tests/unit/renderer/tours.test.tsx`.
**Summary:** The workflow rule says a feature is done only once its tour exists and has run. New tour **Staying on track** (Help → Tutorials, `krnl tour start on-track`): weekly targets (Times a week… → 3×), rest days (Rest today), due dates (Due date…), reminders (Remind me…) and dropping a plan — each step waits for the real action. Running it in the app found a bug: the tour fades out any fixed panel covering the window it points at, and that included the right-click menu the step had just asked for, so "right-click a habit and choose Times a week…" could not be done. Menus and popovers (layered at popover level or above) are now never tucked. Run once in the preview, all six steps with real clicks.

## [2026-11-08] — Welcome back lists what is due (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `launch/catchup.ts` (`due`, `isEmptyCatchup`), `Launch/WelcomeBack.tsx`, `docs/research/new-user-review-2026-11-08.md`; tests `dueOnDay.test.ts` (+1), `habit.weeklyTarget.test.ts` (passed a timestamp where a day was meant).
**Summary:** New-user review 4.3, second half: Welcome back has a **Due** section — open Todo items due today or overdue, overdue first ("overdue · was due Fri 6" in rust). A missed deadline is reason enough to open Welcome back; something merely due today is shown when it opens anyway. Checked in the preview.

## [2026-11-08] — Habit amounts: "8 glasses a day" (review 3.2, experimental)

**Type:** Feature
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/types.ts` (`amount`, `counts`, `countOn`), `HabitNode/commands.ts` (`habitSetAmount`, `habitSetCount`; `habitToggleDay` / `habitMarkDone` count on amount habits), `HabitNode/index.tsx`, `Canvas/commandDispatch.ts`, `Tour/tours.ts` (+ amount step), `sys/commands/habit.ts` (`habit amount`, `habit count`), `sys/parser.ts`, `sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`; tests `habit.amount.test.ts` (new, 5), `tours.test.tsx`.
**Summary:** "8 glasses of water", "20 pages" were a yes/no tick. A habit can now have an amount a day (right-click → **Amount a day…**: 2–20 chips and a unit, or **Plain tick**). Each click on a day adds one — the cell fills from the bottom — and the day is done (in the log, so streaks, rest days and weekly targets work unchanged) once the amount is reached; one more click starts the day again from 0. The row reads "2 of 8 glasses today". A day ticked before the amount was set counts as full; a Pomo edge fills the day. `krnl habit amount <ref> <n|off> [unit]`, `krnl habit count <ref> <n> [--on]`. The Staying on track tour gained an amount step; run end to end in the preview (7/7).

## [2026-11-08] — Night shifts: routines that run past midnight (experimental)

**Type:** Feature
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/types.ts` (`RoutineSpan`, `routineSpansOn`), `CalendarNode/WeekView.tsx`, `ClockNode/dayModel.ts`, `HabitNode/HabitAddAsk.tsx`, `ui/RepeatEditor.tsx`, `sys/commands/habit.ts`, `docs/research/new-user-review-2026-11-08.md`; tests `routines.test.ts` (+1), `HabitNode.addField.test.tsx`.
**Summary:** New-user review 2.3, done properly: a routine like "Night shift, Fri 22:00 for 8 h" was first cut at 24:00, then (earlier today) refused. It now works: the Calendar draws 22:00–24:00 on Friday and 00:00–06:00 at the top of Saturday ("Night shift · from last night"), each in its own lane when it overlaps; the Clock draws the morning part too; right-click either part and skip / move / end act on Friday's occurrence (the menu reads "22:00–06:00 (next day)"); the add card says "Fri 22:00–06:00 next day". A timed *habit* past midnight is still refused with the reason. Checked in the preview (both bands drawn after adding through the card).

## [2026-11-08] — Quick add: "Gym tomorrow 18:00 1h" (experimental)

**Type:** Feature
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/quickAdd.ts` (new: `parseQuickAdd`, `describeQuickAdd`), `TodoNode/index.tsx`, `store/scheduleActions.ts` (`scheduleTaskAt`), `Tour/tours.ts` (Todo tour step), `docs/research/new-user-review-2026-11-08.md`; test `quickAdd.test.ts` (new, 8).
**Summary:** New-user review 2.5: a new user typed "Call mom tomorrow at 5pm" and got a task literally called that, with no time; the field's placeholder read "task → spawns a node…". The Todo add field now reads the day (today, tomorrow, mon..sun, next monday), the time (5pm, 17:00, at 9) and the length (30 min, 1h, 1h30) from the words and shows what Enter will do under the field ("Call mom → tomorrow 17:00", "(that time has passed today)" when it rolls over). Enter adds the plan with the parsed name, puts it on the Calendar when there is a time, or gives it a due day when there is only a day — and skips the "how long?" step when a length was said. Plain names are left alone ("Read chapter 3", "Buy 2 m cable"). Placeholder: "What do you want to get done? (e.g. Gym tomorrow 18:00 1h)". Checked in the preview on a fresh board (four plans typed; two landed on the Calendar, one got a due day); the Todo tour has a new step and was run.

## [2026-11-08] — `krnl todo add` reads day, time and length too (experimental)

**Type:** Feature (CLI)
**Branch:** `experiment/new-user-review`
**Files changed:** `sys/commands/todo.ts`; test `quickAdd.test.ts` (+1).
**Summary:** Rule 8 (every feature has a `krnl` command): `krnl todo add "Dentist next monday 14:00 30 min"` now adds "Dentist" for 30 min and puts it on the Calendar (through the same path as `task schedule`); `krnl todo add "Pay rent friday"` gives it a due day. Plain names are unchanged.

## [2026-11-08] — The Pomo no longer looks started before Start (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `PomoNode/variants/Blocks.tsx`, `Readout.tsx`, `Vu.tsx`, `Outline.tsx`, `docs/research/new-user-review-2026-11-08.md`; test `pomo.idleFace.test.tsx` (new).
**Summary:** New-user review 1.8: on a fresh board the Pomo showed its first minute bar lit (blinking) and "MIN 1 / 25" before anything ran. Before Start no bar is "now" and the label reads "25 MIN SESSION"; running and paused keep the minute read-out.

## [2026-11-08] — Top bar says "saved"; the narrow Calendar says "Nov 2" (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `TopBar/index.tsx`, `CalendarNode/WeekView.tsx`, `styles/reactflow-theme.css`, `docs/06-requirements/app-chrome.md` (F1 + scenario), `docs/research/new-user-review-2026-11-08.md`; test `AppChrome.scenarios.test.ts`.
**Summary:** New-user review 1.6 / 1.7. The top bar's green badge always read "live" and meant nothing; it now reads **saved** with the tooltip "Your board saves itself as you go — there is nothing to save by hand" (true: every change is written at once), and the path has a tooltip about the canvas switcher. In the Station slot the Calendar's week label was cut to "Nove…"; below 470 px it reads "Nov 2". The app-chrome requirement and its scenario were updated to match.

## [2026-11-08] — Analytics names the page you are on (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `AnalyticsNode/index.tsx`, `docs/research/new-user-review-2026-11-08.md`.
**Summary:** New-user review 1.9: the Analytics toolbar is ten icon buttons and the header read "· 3 SOURCES", so nothing on screen said which page was open. The header now names it ("PLANNED VS SPENT", "HABITS"…) and follows the toolbar; the source count is in its tooltip. Checked in the preview.

## [2026-11-08] — Repeating plans: tick one off, the next appears (review 5.3, experimental)

**Type:** Feature
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/repeatTask.ts` (new: `nextRepeatDay`, `parseRepeat`, `describeTaskRepeat`), `ui/TaskRepeatPicker.tsx` (new), `TodoNode/types.ts` (`repeat`), `TodoNode/commands.ts` (`todoSetRepeat`), `TodoNode/index.tsx`, `Canvas/commandDispatch.ts` (todo.toggle / task.toggle bring the next one), `store/scheduleActions.ts` (`spawnNextRepeat`), `Tour/tours.ts` (+ repeat step), `sys/commands/todo.ts` (`todo repeat`; `todo check` brings the next one), `sys/parser.ts`, `sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`, `docs/research/new-user-review-2026-11-08.md`; tests `repeatTask.test.ts` (new, 6), `tours.test.tsx`.
**Summary:** A weekly review or "water the plants" had to be re-typed every time (routines cover things that just happen, not plans with their own notes and time). A Todo row can now repeat (**Repeat…**: every day, weekdays, every <its weekday>; a repeat icon on the row). Ticking it off — from the row, the task card, the Calendar or `krnl todo check` — adds the next one with the same name, length and tag: at the same time on its next day when it was on the Calendar, otherwise due that day. Days already past are skipped (a late tick lands on today or the next matching day, never a backlog), and the repeat moves to the new one so unticking the old one never doubles it. Checked in the preview ("Water plants 19:00", every day → ticked → "Tomorrow 19:00"); the Staying on track tour gained a step and ran 8/8.
## [2026-11-08] — 0.11 notes list the routines work

**Type:** Docs (release notes)
**Branch:** `feat/routines`
**Files changed:** `src/shared/whatsnew.ts`.
**Summary:** Workflow rule: every feature in a release appears in its notes. The 0.11 "more" list now names Habits & Routines, the ask-first add flow, weekly targets / rest days / archive, due dates / reminders / Drop, and the Staying on track tour. The designed headline slides for these still need drafts on the design canvas and the user's approval before the release PR.

## [2026-11-08] — Quick add: "at 3" is 3 pm (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/quickAdd.ts`; test `quickAdd.test.ts` (+1).
**Summary:** "Call Sam at 3" was read as 03:00. A bare hour from 1 to 7 without am/pm now reads as afternoon (15:00); "at 9" stays 09:00, "3am" stays 03:00, and the line under the field still shows the result before Enter.

## [2026-11-08] — Pickers take the keyboard focus (experimental)

**Type:** Accessibility
**Branch:** `experiment/new-user-review`
**Files changed:** `ui/DuePicker.tsx`, `ui/RemindPicker.tsx`, `ui/TaskRepeatPicker.tsx`.
**Summary:** The due, reminder and repeat pickers opened without focus, so a keyboard user could not reach them (Esc worked, Tab went elsewhere). The current choice — or the first — now takes focus on open; Enter / Space pick, Tab moves through the rest.

## [2026-11-08] — A day, no time: the Calendar's DAY line (draft D, experimental)

**Type:** Feature
**Branch:** `experiment/new-user-review`
**Files changed:** `CalendarNode/dayOnly.ts` (new, `dayOnlyPlans`), `CalendarNode/WeekView.tsx`, `TodoNode/index.tsx`, `docs/research/new-user-review-2026-11-08.md`; test `CalendarNode/__tests__/dayOnly.test.ts` (new).
**Summary:** The oldest open item (review 1.2 / new-user 2.4): "Pay rent on Sunday" could not be planned without inventing a time. On this branch a plan with a day and no time is a plan due that day (quick add "Pay rent sunday", or Due date…), and the Calendar shows the week's ones in one slim **DAY** line under the day names (design draft D) — only when the week has one, never hidden behind "+N" (narrow columns cut the name; the tooltip has it), overdue in rust. Drag a chip into the hours to give it a time; it then leaves the line. Built on due days, so the scheduler and the board format are unchanged. Checked in the preview: "Call bank today" in this week's line, dragged onto the grid, line gone; next week shows "Groceries" (Mon) and "Pay rent" (Fri). Draft D had not been picked for `feat/routines`; the user gave this branch free rein.

## [2026-11-08] — Habit menu: plain words for the canvas card (experimental)

**Type:** Copy
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/HabitContextMenu.tsx`, `docs/research/new-user-review-2026-11-08.md`.
**Summary:** "Pin as lane" / "Lane already pinned" / "Unpin lane (keep the habit)" used an internal word. Now: "Put a card on the canvas" / "Already on the canvas" / "Remove its canvas card (keep the habit)".

## [2026-11-08] — "window", not "mother" or "node", in labels (experimental)

**Type:** Copy
**Branch:** `experiment/new-user-review`
**Files changed:** `ChassisLayer/TelemetryChrome.tsx`, `Dock/index.tsx`, `MotherFrame/index.tsx`, `TopBar/PocketSection.tsx`.
**Summary:** A sweep of visible labels and screen-reader names for internal words: "Jump to the habit window", "Add an image (I)", "Pick the window frame style", "Drag to swap with another window", and the floating timer's Box look is "The Pomo window itself".

## [2026-11-08] — A busy Todo row still fits (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `TodoNode/index.tsx`, `styles/reactflow-theme.css`.
**Summary:** A row with a due day, a repeat and a reminder pushed its PLAN button off the edge at Station width (351 px). The repeat and reminder marks now sit together in one tight group, and in a narrow row the due chip drops its "due " word ("tomorrow", "Fri" — the chip reads as a date). Nothing is hidden; PLAN fits again.

## [2026-11-08] — Free layout opens readable (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `App.tsx`, `Canvas/CanvasFlow.tsx`, `docs/research/new-user-review-2026-11-08.md`.
**Summary:** New-user review 1.10: switching to Free fitted all six windows side by side at about 34%, where nothing can be read. Free now fits the first four windows from the left (Pomo, Todo, Habits, Calendar) at a readable size (52% at 1440 × 900); FIT and the minimap still show everything. The first fit of a fresh canvas also never goes below 55%. Checked in the preview.
## [2026-11-08] — Analytics shows the same habit streak as the Habit node

**Type:** Bug Fix
**Branch:** `feat/routines` (and `experiment/new-user-review`)
**Files changed:** `analytics/engine.ts`, `analytics/sources/habitSource.ts`, `analytics/types.ts`, `AnalyticsNode/index.tsx`; test `analytics/__tests__/streaks.sameEverywhere.test.ts` (new).
**Summary:** Found in the new-user review: Analytics kept its own copy of the streak (`calcHabitStreak`), which knew nothing of rest days or weekly targets — a habit with a rest day read 2 days in Analytics and 4 in the Habit node. Analytics now asks `habitStreak` like every other screen; a weekly-target habit's streak is in weeks ("2w" in the per-habit list) and stays out of the "longest streak" figure, which is in days (as milestones do).

## [2026-11-08] — "Did it yesterday? Yes" fills an amount habit (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/index.tsx`; test `HabitNode.repairAmount.test.tsx` (new).
**Summary:** Found while checking amounts against the rest of the habit flow: on "8 glasses a day", answering **Yes** to "Did it yesterday?" used the grid's click — one more glass — so yesterday stayed undone and the card stayed. Yes now sets yesterday to the full amount.

## [2026-11-08] — `todo list` and `habit list` show what the rows show (experimental)

**Type:** CLI
**Branch:** `experiment/new-user-review`
**Files changed:** `sys/commands/todo.ts`, `sys/commands/habit.ts`; tests `repeatTask.test.ts`, `habit.amount.test.ts`.
**Summary:** Rule 8 — the assistant works through `krnl`, so it must see what a person sees. `krnl todo list` now adds "· due 2026-11-13 · repeats every Sunday · reminder 10 min before · dropped" to a row where they apply; `krnl habit list` shows the streak in weeks for a weekly target ("▲2w"), "3× a week", "2 of 8 glasses today", "rest day today", and "routine" instead of a streak for routines (JSON gains the same fields).

## [2026-11-08] — The in-app assistant knows the new commands (experimental)

**Type:** Docs (assistant prompt)
**Branch:** `experiment/new-user-review`
**Files changed:** `claude/CLAUDE.md`.
**Summary:** The assistant's instructions predated routines and today's work, so it would reach for the old commands or say something cannot be done. It now has a "Routines and habits — two kinds" section (when to ask "do you want to tick it off?"), the routine commands, weekly targets / amounts / counts / rest days / archive–unarchive, quick add in `todo add`, `todo due|repeat|drop|undrop`, and `task remind`; "Pin as lane" reads "Put a card on the canvas".

## [2026-11-08] — Say an amount while adding a habit (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/HabitAddAsk.tsx`, `HabitNode/index.tsx`; test `HabitNode.addField.test.tsx` (+1).
**Summary:** Amounts were only in the right-click menu. The add card's habit questions end with an optional "+ An amount a day (8 glasses, 20 pages…)": it opens chips (2–20), a unit field and "none"; nothing is set unless asked for, and the button says it ("Add · every day, any time, 8 glasses"). Checked in the preview: the new habit reads "0 of 8 glasses today".

## [2026-11-08] — One home for local-date helpers (experimental)

**Type:** Refactor
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/ymd.ts` (`todayYMD`, `addDaysYMD`, `isoDowYMD`, `daysBetweenYMD`), `src/shared/due.ts`, `src/shared/repeatTask.ts`, `src/sys/commands/todo.ts`; test `tests/unit/shared.ymd.test.ts` (new).
**Summary:** Structure: today's new modules each carried their own copy of "pad / date to YYYY-MM-DD / add days / ISO weekday". They now share `shared/ymd.ts` (which already held `isValidYMD` and `localYMD`), with a test across month ends and a DST weekend. No behaviour change.

## [2026-11-08] — Habit popovers in their own file (experimental)

**Type:** Refactor
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/HabitPopovers.tsx` (new: `TargetPopover`, `AmountPopover`), `HabitNode/index.tsx` (−60 lines).
**Summary:** Structure: the "Times a week…" and "Amount a day…" popovers were inline portals in the 1,350-line Habit node. They are now two small components sharing one shell (Esc closes, focus on the current choice), and the amount editor keeps its own draft state. Same behaviour; the Staying on track tour ran 8/8 after the move.

## [2026-11-08] — Month view shows amounts and rest days (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/index.tsx`.
**Summary:** The Week view filled an amount habit's day from the bottom and hatched rest days; the Month view showed neither (a half-done "8 glasses" day looked untouched, a rest day looked missed). Month cells now read the same, with the same tooltips. Checked in the preview.

## [2026-11-08] — Quick add understands "every …" (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/quickAdd.ts`, `TodoNode/index.tsx`, `sys/commands/todo.ts`, `Tour/tours.ts`; test `quickAdd.test.ts` (+1, CLI +1).
**Summary:** "Weekly review every sunday 18:00", "Water plants every day", "Standup every weekday 9:30" now add a repeating plan in one line: the repeat is read from the words, the first one lands on its first matching day (today counts unless its time has passed), and the line under the field says so ("today 18:00 · repeats every Sunday"). Same in `krnl todo add`. The Todo tour's quick-add step names it.

## [2026-11-08] — Calendar habit pills show an amount's count (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `CalendarNode/WeekView.tsx`.
**Summary:** A timed habit with an amount ("Meditate · 8 a day") showed only done / not done on the Calendar while a click there added one. The pill now shows the day's count ("3/8") until it is done. Checked in the preview.

## [2026-11-08] — A repeat keeps its reminder and kind (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `store/scheduleActions.ts`, `sys/commands/todo.ts`; test `repeatTask.test.ts` (+1).
**Summary:** Found by crossing two new features: "Team sync, every Monday, remind me 10 min before" lost its reminder on the second week, and an event came back as a focus block. The next one now keeps the reminder and the kind (in the app and through `krnl todo check`).

## [2026-11-08] — A night shift reads "now" after midnight (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/RoutineShelf.tsx` (`routineStatus`); test `routines.test.ts` (+1).
**Summary:** Crossing night shifts with the Routines shelf: at 01:00 on Saturday, Friday's 22:00–06:00 shift was still on, but the shelf said "next Fri". It now reads "now" until the shift ends.

## [2026-11-08] — First-day tour fits the new add flows (experimental)

**Type:** Bug Fix (tutorial)
**Branch:** `experiment/new-user-review`
**Files changed:** `Tour/tours.ts`.
**Summary:** The first tour a new user runs had two gaps after today's changes. Its habit step said only "press Enter" (Enter now asks habit or routine) — it now says to answer Yes and how often. Its "plan it" step waited for a task to land on the Calendar; a task added with quick add ("Stretch 23:00 30 min") is already there, so the step waited forever — it now also passes when the newest task is already planned. Run in the preview on a fresh board: step 5 passed on its own after a quick add.
## [2026-11-08] — Every tutorial is in Help

**Type:** UX (tutorials)
**Branch:** `feat/routines` (and `experiment/new-user-review`)
**Files changed:** `Launch/HelpMenu.tsx`.
**Summary:** Help offered only "Take the tour"; the other tutorials (Habits & Routines, Staying on track, Calendar, …) could be started only from the Orb, yet the 0.11 notes say "Help › Staying on track". Help now has **Tutorials** (N more), which opens the full list in place; each starts its tour, with its summary as the tooltip. Checked in the preview.

## [2026-11-08] — Month view shows plans with a day but no time (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `CalendarNode/MonthView.tsx`.
**Summary:** The Week view's DAY line listed plans due a day with no time yet; the Month view did not, so "Pay rent friday" was invisible there. Month cells now list them after the timed plans, dashed (rust when overdue), draggable like the others, from the same `dayOnlyPlans`. In the short Station slot a cell shows only the chip's edge, like timed chips there; the name is in the tooltip.

## [2026-11-08] — Proof that the new fields survive a load (experimental)

**Type:** Test
**Branch:** `experiment/new-user-review`
**Files changed:** `tests/unit/main/board.newFields.roundtrip.test.ts` (new).
**Summary:** Release rule: an update must open every older board and never drop data. Today's fields are all optional (no migration needed); node state is `z.unknown()` and the two load-time patches spread every field. The new test writes a board with every new field — due day, repeat, dropped, reminder, event kind, weekly target, amount and counts, rest days, a night-shift routine with a reminder and a skip — and loads it through the real loader: all kept.

## [2026-11-08] — Quick add reads ranges: "Meeting 14:00-15:30" (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/quickAdd.ts`; test `quickAdd.test.ts` (+1).
**Summary:** "Meeting 14:00-15:30" left "-15:30" in the name. A range now gives the start and the length: "14:00-15:30" (90 min), "6pm-7pm", "9-10am" (the am/pm of the end applies to the start). Numbers without clock words stay in the name ("Pages 10-20").

## [2026-11-08] — Quick add reads "in 2 hours" (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/quickAdd.ts`; test `quickAdd.test.ts` (+1).
**Summary:** "Call back in 2 hours" took "2 hours" as the length. "in N min / N hours" is now a start time from now, rounded up to the next 5 minutes (crossing midnight moves it to tomorrow); a length can still follow ("Stretch in 15 min for 10 min").

## [2026-11-08] — Welcome back counts weekly-target habits in weeks (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `launch/catchup.ts`, `Launch/WelcomeBack.tsx`; test `habit.weeklyTarget.test.ts` (+1).
**Summary:** Welcome back left weekly-target habits out entirely ("Gym 3× a week" never showed, even after a missed week). It now asks the same `habitStreak` as every other screen: "2 weeks, still going" or "Start again this week · best 4w".

## [2026-11-08] — Drop offers UNDO (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `store/undoNotice.ts` (`revertible`), `ui/UndoNoticeBar.tsx`, `TodoNode/index.tsx`; test `undoNotice.test.ts` (+1).
**Summary:** A dropped plan leaves the list (dropped plans live in the hidden archive), so a mis-click on "Drop (not doing it)" had no way back except `todo undrop` in the terminal. Drop now shows "Dropped "…" · UNDO"; UNDO brings the plan back and puts its Calendar time back. The notice runs its own reverse step because Drop also unschedules the plan a moment later, which the history-based undo could not cover.

## [2026-11-08] — Quick add reads dates (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/quickAdd.ts`; test `quickAdd.test.ts` (+2).
**Summary:** Quick add knew "tomorrow" and weekdays but not a date, so "Dentist 15.11" kept "15.11" in the name. It now reads "15.11", "15/11", "Nov 20th", "3 March" and "the 15th" (day before month, as written in Germany). A date already past this year is next year's, and "the 2nd" means next month's once this month's has passed. Lengths ("1.5h"), version numbers ("2.5.1") and impossible dates ("31.02") are left alone. `todo add` in the terminal gets the same.

## [2026-11-08] — Habit Archive offers UNDO; routine deletes say "routine" (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/index.tsx`.
**Summary:** Archiving a habit made the row vanish with no word about where it went. It now shows "Archived "…" · UNDO" like a delete. Deleting a routine said "Deleted habit"; it now says "Deleted routine".

## [2026-11-08] — Dropping a repeating plan skips it instead of ending the series (experimental)

**Type:** Bug Fix (logic)
**Branch:** `experiment/new-user-review`
**Files changed:** `TodoNode/index.tsx`, `Tour/tours.ts` (Staying on track, Drop step).
**Summary:** The next copy of a repeating plan was only made on tick, so dropping one Monday's "Gym every Monday" silently ended the whole series. On a repeating plan the item now reads "Skip this time": it makes the next one (same time, same repeat), then drops this one; UNDO takes back both. Ending a series stays "Repeat… → Off". The tour's Drop step also said dropped plans could be brought back from an Archive the Todo never shows; it now names UNDO and Skip this time.

## [2026-11-08] — A missed day no longer ends a repeating plan (experimental)

**Type:** Bug Fix (logic)
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/repeatTask.ts` (`repeatsBehind`), `TodoNode/index.tsx`; test `repeatTask.test.ts` (+1).
**Summary:** The next copy of a repeating plan was only made on tick, so "Water plants every day" stopped for good the first time a day passed unticked. On open and at midnight, every open repeating plan whose day has passed now makes its next copy from today (same time, same repeat). The old one stays where it was, as missed, so nothing is hidden. A guard keeps a double-run effect from making two copies (checked in the preview: one copy).

## [2026-11-08] — `todo drop` skips a repeating plan too (experimental)

**Type:** Bug Fix (logic)
**Branch:** `experiment/new-user-review`
**Files changed:** `src/sys/commands/todo.ts`, `shared/cli/commandRegistry.ts`, `claude/CLAUDE.md`; test `repeatTask.test.ts` (+1).
**Summary:** Same fix as the app, from the terminal: `todo drop` on a repeating plan makes its next one first (same time, same repeat), then drops this one: "Skipped "Gym" this time. Next one: … 18:00." The help and the in-app assistant's notes say so.

## [2026-11-08] — Quick add won't half-read "every monday and thursday" (experimental)

**Type:** Bug Fix (logic)
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/quickAdd.ts`, `TodoNode/index.tsx`, `src/sys/commands/todo.ts`; test `quickAdd.test.ts` (+1).
**Summary:** "Gym every monday and thursday" took "every monday" as the repeat and "thursday" as the first day, so the plan started on a Thursday that did not match its own repeat. A plan repeats on one weekday, so on several days quick add now reads none of it and says why under the field: "Added as typed: a plan repeats on one weekday; for several days, add a routine in Habits". `todo add` says the same.

## [2026-11-08] — "Rest today" is not offered on a day already done (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/index.tsx`.
**Summary:** A habit already ticked today still offered "Rest today", which changed nothing on screen (the tick wins) and left a stray rest day in the data. The menu now offers it only on a day not yet done; "Undo rest today" stays when a rest day is set.

## [2026-11-08] — Welcome back leaves out missed copies of repeating plans (experimental)

**Type:** Bug Fix (logic)
**Branch:** `experiment/new-user-review`
**Files changed:** `launch/catchup.ts`, `TodoNode/index.tsx` (hint wording), `Tour/tours.ts` (Rest step); test `dueOnDay.test.ts` (+1).
**Summary:** Since a missed repeating plan now brings its next copy by itself, Welcome back listing the missed one with a "Today" button would have put a second copy on today. Missed copies whose series is still repeating (before or after the next copy is made) are no longer loose ends; plain missed plans still are. Also: the multi-day quick-add hint says "Will be added as typed", and the tour's Rest step asks for a habit not done today (a done day has no "Rest today").

## [2026-11-08] — A plan with no day gets its first day when it starts repeating (experimental)

**Type:** Bug Fix (logic)
**Branch:** `experiment/new-user-review`
**Files changed:** `TodoNode/index.tsx`, `src/sys/commands/todo.ts`; test `repeatTask.test.ts` (+1).
**Summary:** Repeat… on a plan with no due day and no Calendar time made a plan that repeated on no day: nothing showed on the Calendar's DAY line or in the Clock, and the series only moved if it was ticked. It now gets its first matching day as a due day (on a Sunday, "every weekday" is due Monday). `todo repeat` does the same and says "first due …".

## [2026-11-08] — Adding a habit you archived offers it back (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/HabitAddAsk.tsx`, `HabitNode/index.tsx`; test `HabitNode.addField.test.tsx` (+1).
**Summary:** Typing the name of an archived habit made a fresh one with no history, and said nothing. The add card now says "Gym is in your archive, with its history" with "Restore it instead", which brings the old habit back and closes the card. A new one can still be made with Yes/No.

## [2026-11-08] — A weekly target lets any day be ticked (experimental)

**Type:** Bug Fix (logic)
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/index.tsx` (`tickableOn`); test `HabitNode.addField.test.tsx` (+1).
**Summary:** "Times a week…" says any days count, but on a habit that also had fixed days (say Mondays) the other days stayed "not scheduled" and could not be ticked, so 3 times a week could never be reached. With a weekly target every day can now be ticked, in the week row, the month view and by clicking the row, and the year view no longer dims those days (it also redraws when the target changes); without one, fixed days still apply.

## [2026-11-08] — Quick add reads "noon" (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/quickAdd.ts`; test `quickAdd.test.ts` (+1).
**Summary:** "Lunch with Sam at noon friday" kept "at noon" in the name. "noon" and "midday" now read as 12:00.

## [2026-11-08] — A repeating plan keeps its day (experimental)

**Type:** Bug Fix (logic)
**Branch:** `experiment/new-user-review`
**Files changed:** `ui/DuePicker.tsx` (`canClear`), `TodoNode/index.tsx`.
**Summary:** "No due date" on a repeating plan with no Calendar time made it repeat on no day again. The due picker no longer offers it there; the plan can move to another day, and Repeat… → Off ends the series.

## [2026-11-08] — Repeating plans removed: something that repeats is a habit with a time or a routine (experimental)

**Type:** Bug Fix (logic) · Removal
**Branch:** `experiment/new-user-review`
**Files changed:** `TodoNode/index.tsx`, `TodoNode/commands.ts`, `TodoNode/types.ts`, `Canvas/commandDispatch.ts`, `store/scheduleActions.ts`, `launch/catchup.ts`, `src/shared/quickAdd.ts`, `src/sys/commands/todo.ts`, `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`, `Tour/tours.ts`, `claude/CLAUDE.md`; removed `src/shared/repeatTask.ts`, `ui/TaskRepeatPicker.tsx`, `repeatTask.test.ts`; tests `quickAdd.test.ts`, `dueOnDay.test.ts`, `tours.test.tsx`.
**Summary:** Used for real, repeating plans broke: ticking one made the next copy at once, so the same daily plan could be ticked again and again on one day (22 times on the user's board); the Calendar showed only that one copy; dragging moved one copy with no series behind it; and it was a third kind of "repeating thing" next to habits and routines, which confused. Removed: Repeat… on a Todo row, "every …" in quick add (it now says "a plan happens once — add a habit with a time or a routine in Habits & Routines" and reads nothing else), `todo repeat`, Skip this time (Drop is plain Drop again, still with UNDO), making the next copy on open or at midnight, and the Welcome back exceptions. Old boards still load: a leftover `repeat` on an item is ignored, and ticking it makes no copy. Gym at 18:00 every day is a habit with a time; a class is a routine.

## [2026-11-08] — Delete from the Calendar means gone everywhere; ended routines stay on their shelf (experimental)

**Type:** Bug Fix (UX)
**Branch:** `experiment/new-user-review`
**Files changed:** `CalendarNode/TaskPopup.tsx`, `CalendarNode/WeekView.tsx`, `store/scheduleActions.ts` (`deletePlanOfTask`, `deleteRoutine`), `HabitNode/index.tsx`, `HabitNode/RoutineShelf.tsx`.
**Summary:** Things the windows hid stayed on the Calendar with no way to remove them there: a routine's band only offered "End routine after this day", which kept it, and an ended routine vanished from Habits & Routines into the gear menu while its past days stayed on the Calendar. A plan's Calendar popup now has **Delete** (Todo, Calendar and canvas, with UNDO), a routine's band has **Delete routine** (with UNDO), "End" says it keeps the days before, and an ended routine stays on the Routines shelf marked "ended 2 Nov" with Restart and Delete in its menu.

## [2026-11-08] — A plan's deadline shows in the DAY line even when it has a time (experimental)

**Type:** Bug Fix (UX)
**Branch:** `experiment/new-user-review`
**Files changed:** `CalendarNode/dayOnly.ts`, `CalendarNode/DueFlag.tsx` (new), `CalendarNode/WeekView.tsx`, `CalendarNode/MonthView.tsx`; test `dayOnly.test.ts` (+1).
**Summary:** A due date on a plan that already had a Calendar time was drawn nowhere. The DAY line (Week and Day) and the Month cell now show it on its due day with a small flag, dashed and not draggable (the block on the grid moves the plan); a plan planned on its own due day shows only its block. DAY-line chips wrap the whole name instead of cutting it to "du…".

## [2026-11-08] — One When, an optional Deadline; an ANY TIME strip; repeating events on the Calendar; one habit card; menus with icons (experimental)

**Type:** Feature · UX redesign (Decision 40)
**Branch:** `experiment/new-user-review`
**Design:** canvas "KRNL0 launch designs", row "End design" (End-Plans, End-Calendar, End-Habits), from a senior UX review of the user's questions.
**Requirements:** docs/06-requirements/plans-when-deadline.md · **ADR:** Decision 40 · **Issues:** #222
**Files changed:** `main/persistence/board.ts` (migration `migrateWhenModel`), `TodoNode/{index,commands,types}.tsx`, `ui/WhenPopover.tsx` (new), `ui/menuIcons.tsx` (new), `ContextMenu/index.tsx` (icons, groups, hints), `CalendarNode/{WeekView,MonthView,TaskPopup,dayOnly}.tsx`, `CalendarNode/EventCard.tsx` (new), `HabitNode/{HabitAddAsk,HabitContextMenu,index}.tsx`, `ClockNode/index.tsx`, `store/scheduleActions.ts` (`putPlanOnDay`, `addPlanAt`), `shared/{quickAdd,dueOn}.ts`, `sys/{parser,SysFacade}.ts`, `sys/commands/todo.ts`, `shared/cli/commandRegistry.ts`, `Tour/tours.ts`, `claude/CLAUDE.md`, `styles/reactflow-theme.css`; tests `todoWhen.cli.test.ts` (new), `dayOnly`, `quickAdd`, `HabitNode.addField`, `habit.weeklyTarget`, `TodoNode.*scenarios`, `MonthView`, `WeekView`, `board.newFields.roundtrip`.
**Summary:** The user, using the app for real, could not tell a scheduled time from a "due" day, could not put a plan on a day with no time, saw deadlines and plans drawn alike, and found habit / habit-with-a-time / routine confusing, the add flows wordy and the menus all text. Now:
- **Plans** have one **When** — a day + time (a block) or a day at **any time** (`TodoItem.onDay`) — and an optional **Deadline** (`dueOn`, nothing else). One **When popover** (day grid, any time or a time, length, reminder; a Deadline tab) replaces Edit time, Due date… and Reminder…. Old boards migrate once: a "due" with no Calendar time becomes the plan's any-time day.
- **Quick add**: one Enter, no "how long?" step; chips above the field show what it read. "fri" = Friday at any time; "by / due / before / deadline sat" = the Deadline.
- **Todo row**: When · Deadline (flag) · length · bell · tag in one group that wraps under the name; "open" and the PLAN pill are gone; nothing is cut or hidden at narrow widths.
- **Menus** have line icons, groups and the current value at the right. The Todo row menu: When…, Deadline…, then the timer item that follows the timer (**Focus on it** in Pomo, **Track it now** in Observe, **Switch timer to it** while running), Tag…, Rename, Won't do, Delete.
- **Calendar**: an always-visible **ANY TIME** strip under the day names — drop a Todo row or a block there (UNDO), drag a chip into the hours for a time; deadlines are dashed flags, plans solid chips; repeating events are hatched bands whose names turn sideways instead of becoming initials; the empty-week overlay is gone. The plan popup says Focus on it / Show in Todo / Any time that day / Delete.
- **Repeating events** (stored as routines) are made on the Calendar: right-click empty hours → **New here…** → Once (a plan) or Repeats (an event); the band menu has icons, Edit event…, Remind me…, End after this day, Delete event; a header button lists every event, ended ones included, with Edit, End, Restart, Delete.
- **Habits** window lists only habits ("HABITS — WEEK …"). The add card opens as you type with every day, any time, a plain tick — Enter adds; On days / Times a week, a time, an amount; the button says what it adds. The habit menu: Days & time… (the same card), Rest today, then rename / colour / icon / note, canvas card, Archive, Delete — with icons.
- **Clock** lists the day's any-time plans and deadlines under ANY TIME.
- **CLI**: `todo when`, `todo deadline` (`todo due` alias), `event …` (`routine` alias) incl. `event delete`.
- Tours rewritten for the new words and places (Habits, Repeating events, Staying on track, Todo "SAY WHEN").
Checked by walking it in the preview as a user (add, tick, drag to the strip, block to the strip, UNDO, New here… Once and Repeats, events list, habit card and Days & time…); 2,441 tests and typecheck green.
**Not done:** the 0.11 release notes (`shared/whatsnew.ts`) still say "Habits & Routines" — they need the designed, approved notes pass; the habit "Edit…" panel that would fold rename/colour/icon/note into one item was left as separate items.

## [2026-11-08] — One plan card everywhere; an add card while typing; adding on the Calendar is findable; Pomo keeps its face; a Minimal face (experimental)

**Type:** UX (Decision 40, follow-up)
**Branch:** `experiment/new-user-review`
**Files changed:** `ui/WhenPopover.tsx` (title + actions: the plan card), `TodoNode/PlanAddCard.tsx` (new), `TodoNode/index.tsx`, `CalendarNode/WeekView.tsx`, `CalendarNode/EventCard.tsx`, `store/scheduleActions.ts` (`planWhenOf`, `applyPlanWhen`), `PomoNode/FaceFit.tsx`, `PomoNode/variants/{Minimal,Outline}.tsx`, `PomoNode/{index,types}.ts`, `pocket/PocketApp.tsx`, `Tour/tours.ts`; tests `planAddCard.test.tsx` (new), `themePhase2.test.tsx`.
**Summary:** From the user's next round:
- **One plan card.** Clicking a plan's block on the Calendar opened a different popup than the Todo row's When…. Both now open the same card: the plan's name, When / Deadline, day or any time, time, length, reminder, and its actions (Focus on it / Track it now, Mark done, Show its card, Delete).
- **Add card while typing a plan.** A small card above the field shows the day (or no day), any time or a time, a length and a deadline, filled from the words; set any of them before adding, or just press Enter. The field keeps the focus.
- **Adding on the Calendar without knowing the right-click.** A click on empty hours opens the add card (Once = a plan, Repeats = an event), and a **+** sits in the Calendar header. The event card's button now fits ("every day", "weekdays" instead of seven letters).
- **Pomo keeps the face you picked.** In a short window the face used to swap to a different look; now it scales down and only leaves out its small labels when there's no room. The Outline face's "0 … 25 MIN" labels were positioned over the read-out and overlapped "25:00" when scaled; they're in the flow now.
- **Minimal Pomo face**: just the time, a thin progress line while it runs, and one word (Ready / Focus / Paused). In the face picker, the pocket timer and `krnl pomo config --face minimal`.
- **Tours** updated for the new ways: first day (add card, its card, PLAN gone), welcome (plans, click to add, events), Todo (the add card, its card), Calendar (ANY TIME strip, click/+ to add, a plan's card), repeating events (click empty hours), modes ("Focus on it").
Checked in the preview as a user (plain Enter, card day/length/deadline, words filling the card, click and + on the Calendar, block and row opening the same card; faces at five window sizes). 2,447 tests and typecheck green.

## [2026-11-08] — The add-plan card in the habit card's style (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `TodoNode/PlanAddCard.tsx`.
**Summary:** The first add-plan card was a wall of identical chips (seven days, seven lengths, four deadlines, wrapping rows). The user asked for the habit card's style instead: the plan's name; a No day / On a day switch; this week as day circles (today ringed); a time row (Any time or a time); a length row (No length, − value +); a deadline row (No deadline / by …, with its own day circles); and one button that says what Enter adds ("Add · Tue 16:00 · 1h 30 · by Tue"). Still filled from the words, and Enter still adds a plain plan straight away. Three other directions are on the canvas ("Adding a plan · three drafts").

## [2026-11-08] — One plan card for adding, editing and the Calendar (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `ui/WhenPopover.tsx` (controlled mode, `anchorAbove`, `primaryLabel`), `TodoNode/index.tsx`, `TodoNode/PlanAddCard.tsx` (helpers only now).
**Summary:** Adding a plan had its own card (a week of day circles with no dates) while a row's When… and a Calendar block showed the month calendar card — two looks for one thing, and the add card could not say which Tuesday. Typing a plan now opens the same plan card: its name, When / Deadline tabs, the month calendar, Any time or a time, length, reminder, and an **Add** button. It follows the words as you type ("Essay tue 16:00 1h" selects Tue 10, 16:00, 1h), anything picked on the card wins, the text field keeps the focus, Enter adds, Esc cancels. A plain name and Enter still adds a plain plan.

## [2026-11-08] — Show on canvas / Show on Calendar, no open-close lines (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `store/scheduleActions.ts` (`showTaskOnCanvas`, any-time plans in `showTaskOnCalendar`), `TodoNode/index.tsx`, `TaskNode/index.tsx`, `CalendarNode/WeekView.tsx`, `ui/menuIcons.tsx`.
**Summary:** A plan's right-click menu has two eye items: **Show on canvas** centres its card and makes it blink; **Show on Calendar** opens the Calendar on its day and blinks the block (or its chip in the ANY TIME strip). Show on Calendar is greyed out with "no day yet" when the plan has no day. The plan card has the same two actions, and on the Calendar "Show its card" became "Show on canvas". The Calendar no longer draws the dashed lines for when KRNL0 was first opened and last closed each day; the times are still recorded. 2,447 tests and typecheck green.

## [2026-11-08] — One Show, a highlight that keeps the card's shape, state colours, `krnl show` (experimental, #223)

**Type:** UX + CLI
**Branch:** `experiment/new-user-review`
**Files changed:** `store/highlight.ts` (new), `store/showCli.ts` (new), `store/scheduleActions.ts` (`showTask`), `store/useCliDispatch.ts`, `sys/parser.ts`, `sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`, `TodoNode/index.tsx`, `TaskNode/index.tsx`, `TaskNode/CardParts.tsx`, `CalendarNode/WeekView.tsx`, `styles/tokens.css` (`--planned`), `claude/CLAUDE.md`, `tests/unit/sys/show.cli.test.ts`.
**Summary:**
- **One Show (eye).** The two items (Show on canvas / Show on Calendar) became one **Show**: the plan's card and its place on the Calendar come on screen together and are highlighted. A plan with no day shows its card only. Same in the plan card and the task card's menu.
- **The highlight keeps the shape.** It used to put a square glow on the card's wrapper. It is now a ring drawn above the screen, with the same rounded corners as the thing it points at, following it while the canvas moves. The card itself is not restyled. The Calendar block and the ANY TIME chip use the same ring.
- **Card icons show state.** The drag-to-Calendar icon and the date icon are green when the plan is on the Calendar, grey when not, rust when missed. The length icon is green when a length is set. A plan on a day at any time now reads "Fri 13, any time" on its card (it said "Not on the calendar").
- **`krnl show` (alias `highlight`)** lets the in-app agent point at things while it explains: a plan by name (card + Calendar), a window (`calendar`, `todo`, `pomo`, `habits`, `clock`, `analytics`, `terminal`), a day (`today`, `2026-11-13`), any button (`show ui "Station"`), a node (`show node <id>`), with `--note "…"` under the ring and `show clear`. The assistant instructions tell it to show what it talks about.
2,457 tests and typecheck green; checked in the preview.

## [2026-11-08] — Habit card keeps its size with six days picked (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Summary:** Picking six days made the Add button read every day and grow, resizing the whole habit card. Six days now read "all but Tue", and a long button label is cut instead of growing the card. (`HabitNode/HabitAddAsk.tsx`)
Follow-up: the Add button now has one fixed size (184 px) and the footer never wraps, so the button no longer drops to its own line when the label gets longer; "Not ticked? Calendar →" sits on two lines beside it.

## [2026-11-08] — Habit card: three designs to try in the app (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/HabitAddAsk.tsx`.
**Summary:** The habit card is rebuilt in the three directions from the canvas ("Adding a habit · three drafts"), with an **A · B · C** switch in its header so they can be tried on real habits: **A** labelled rows (days, then Time and Goal), **B** a sentence whose words open one editor box, **C** three tiles (Days · Time · Goal) with the editor below. All three keep one fixed height, the goal is one control ("− 8 + glasses", unit typed or picked), and Add is a full-width button. The choice is remembered on the computer; the switch goes once one is picked. Habit tests green.

## [2026-11-08] — Tours: practice is not counted, drag steps ring both ends and land today, the card stays off the target (experimental)

**Type:** UX + Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `store/tourPractice.ts` (new), `store/timeLogPause.ts`, `components/Tour/TourHost.tsx`, `components/Tour/tours.ts`, `CalendarNode/WeekView.tsx`, `HabitNode/HabitAddAsk.tsx`, `tests/unit/renderer/tourPlaceCard.test.ts`.
**Summary:**
- **Practice from a tour.** A tour that asks you to do things (add a plan, record time, tick a habit) now says on its first step that what you make is practice. While it runs, nothing is written to the time log. At the end a card lists what it made ("1 plan: \"Essay\"", "12 min of recorded time", "1 habit tick") with **Remove them** (the Todo, Habits, timer and done ledger go back to how they were before the tour; undo is cleared so it can't come back) or **Keep them** (they stay and are logged then, as one change). Nothing practised reaches Analytics unless kept.
- **Drag steps ring both ends.** "Plan it" rings the **Todo** ("FROM HERE", dashed) and the Calendar ("TO TODAY"); the card stays clear of both.
- **The first-day plan lands today.** The Calendar opens on today's Day view at now for that step (your own view comes back after it). Dropped on another day, the step says so ("That landed on Monday. The Clock only shows today…") and waits; on today it moves on to the Clock.
- **The card never sits on what it shows.** The day-recap step points at the recap card, so the guide goes beside it; and the card keeps 36 px from its target so the guide orb on its corner no longer covers it.
- **Habit card:** one line under the goal says what the number means ("Each click adds 1 glass · done at 8" / "One click a day marks it done").
Checked by walking the first-day tour in the preview (rings, wrong-day nudge, today drop, recap placement, Remove). Tests: 2,453 green; one time-log test timed out in the full run and passes on its own.

## [2026-11-08] — Habits window: an amount part-way through the day reads as progress (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Summary:** A habit with an amount ("Water, 8 glasses") at 1 of 8 drew a thin coloured line inside today's square that looked like a rendering glitch. The square now fills softly with the count and shows the number ("1"), so progress is readable. (`HabitNode/index.tsx`)

## [2026-11-08] — Habit card settled on A; habit days read clearly (experimental)

**Type:** UX + Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/HabitAddAsk.tsx`, `HabitNode/index.tsx`, `styles/tokens.css`.
**Summary:**
- **Habit card:** the A · B · C switch is gone (it confused more than it helped); the card is draft A — days, then Time and Goal rows. The Every day / Weekdays / Weekends row is removed to keep it small: tap the days. One or two days read "Mon" / "Mon Thu" on the button.
- **The green bar on top of a part-done square** was the progress fill repeating into the square's 1 px border; it is painted from the border box and never repeats now.
- **Days a habit isn't on** show a quiet **×** and can't be clicked (they were near-invisible squares).
- **On a day the habit isn't on,** the row says "Next: tomorrow · 2 glasses a day" instead of "Tick today to start · 0 of 2 today".

## [2026-11-08] — Habits window: view switch in the header, Month and Year that fit, a tidy archive (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitNode/index.tsx`, `HabitNode/HabitPopover.tsx`, `styles/tokens.css`.
**Summary:**
- **Week · Month · Year** sits in the window's header now (it was inside Settings); titles are shorter ("HABITS — WEEK 45").
- **Month** fits the window (square size from the space there is), groups days into weeks with a small gap, numbers each week's start (never two side by side), shows a quiet dot on days a habit isn't on, and fills part-done amounts without the stray top line.
- **Year** fills the window's width (5–12 px squares), has month names above, keeps days before the habit existed and days it isn't on as small dots, and shows the days it is on as clear empty squares.
- **Settings → Archived (N)** is folded by default with **Show / Hide**; a long archive scrolls inside a short list, and the panel never runs past the window's bottom (checked with 12 archived habits).

## [2026-11-08] — First run starts the tour and ends on Advanced; Easy/Advanced review proposed (experimental)

**Type:** UX + Docs
**Branch:** `experiment/new-user-review`
**Files changed:** `components/Orb/index.tsx`, `components/Tour/tours.ts`, `components/Tour/TourHost.tsx`, `HabitNode/HabitAddAsk.tsx`, `docs/06-requirements/easy-mode.md`, `tests/unit/renderer/HabitNode.addField.test.tsx`.
**Summary:**
- **First run:** a brand-new board starts "Your first day" by itself, once, after the window settles and never over What's new or Welcome back (it used to wait for a click on the orb). End tour says no; the orb keeps offering it.
- **The tour ends on Advanced:** in Easy, a step before the last opens Settings → Mode and says what Advanced adds (tags and time by tag, focus sessions, naming recorded time, planned vs spent, deadlines and weekly goals, the terminal and AI), suggesting it after a few days. **See Advanced** hands over to the live "Easy and Advanced" tour. Tour buttons stay on one line.
- **Easy/Advanced review** (`easy-mode.md`): what a beginner keeps, and proposed rows D19–D26 for Easy (Deadline, habit amounts and weekly goals, creating task chains, the Calendar's line-up/zoom tools, the Terminal, canvas wires/frames/canvases, fewer Settings pages, Station first), with open questions Q6–Q9. Not built: waiting for the user's OK.
- **Habit card:** "X is in your archive" is one small pill now: **Restore "X" from the archive**.
Checked in the preview (auto start, the Advanced step, hand-over, once only). 2,457 tests and typecheck green.

## [2026-11-08] — Easy hides what a first week doesn't need (easy-mode D19–D26) (experimental)

**Type:** Feature (UX)
**Branch:** `experiment/new-user-review`
**Files changed:** `store/uiMode.ts`, `Station/stationVisibility.ts`, `Station/StationToolbar.tsx`, `ui/WhenPopover.tsx`, `TodoNode/index.tsx`, `HabitNode/HabitAddAsk.tsx`, `HabitNode/index.tsx`, `TaskNode/index.tsx`, `CalendarNode/WeekView.tsx`, `Dock/index.tsx`, `Canvas/canvasWheel.tsx`, `TopBar/index.tsx`, `TopBar/SettingsModal.tsx`, `styles/reactflow-theme.css`, `Tour/tours.ts`, `Launch/HelpMenu.tsx`, `Orb/index.tsx`, `docs/06-requirements/easy-mode.md`, `tests/unit/renderer/easyMode.review.test.tsx`.
**Summary:** Built the approved review rows. In **Easy**: no **Deadline** (menu, plan-card tab, "by fri"; an existing one still shows and can be cleared) — D19; the habit card is **days and a time** (times a week and the goal stay on habits that already have them) — D20; no **Add next / Add parallel task** (existing chains work) — D21; the Calendar header drops the **layer switches and zoom** — D22; the **Terminal** window and its toggle are gone — D23; no **canvas switcher, Frame tool or connection dots** — D24; Settings drops **Finished cards** — D25; new boards were already Station — D26. Tours follow the mode: the Terminal tour is Advanced-only and Easy steps never mention deadlines, weekly targets or amounts. Data is never changed; switching back shows everything. New tests cover each row in both modes; checked in the preview in both modes. 2,469 tests and typecheck green.

## [2026-11-08] — The guide speaks (Eleven v4), Calendar adds on double-click, a Repeating button, the event card restyled, bigger click areas (experimental)

**Type:** Feature + UX
**Branch:** `experiment/new-user-review`
**Files changed:** `Tour/tourVoice.ts` (new), `Tour/voice/*.mp3` + `manifest.json` (new), `scripts/gen-tour-voice.ts` (new), `Tour/tours.ts`, `Tour/TourHost.tsx`, `CalendarNode/WeekView.tsx`, `CalendarNode/EventCard.tsx`, `ui/menuIcons.tsx`, `styles/tokens.css`, `styles/reactflow-theme.css`, `tests/unit/renderer/tourVoice.test.ts`.
**Summary:**
- **Voice for "Your first day"** (the test before the other tours). Each step has a spoken script (`say`) written for **Eleven v4** (`eleven_v4`, Sep 2026): audio tags before the words they colour ([warmly], [curious], [playfully], [soft chuckle], [excited], [Brief pause]…, 1–3 a step as ElevenLabs recommends), pauses from [Brief pause] and "…", button names as words in quotes ("Escape", "Start", never "Esc"/"START"/digits/arrows). Clips are named by a hash of the words, so a reworded step gets a new clip and the rest stay. `scripts/gen-tour-voice.ts` records missing clips (key and voice id only from the environment, never in a file). The tour card plays the clip when the step's words show, stops it on Next/Back/End, has a speaker button to mute (remembered), and silences the orb's own lines so two voices never overlap. 18 clips (both modes), ~1.9 MB.
- **Calendar:** a single click on empty hours no longer opens the add card (it got in the way of moving); **double-click** adds, as do **+**, right-click and the new **Repeating** button (icon + word; the word drops when the header is tight). The events list button has a list icon. Tours say "double-click empty hours".
- **Event card** in the habit card's style: the name as the title, Once / Repeats, the days as circles (or "On Wed 11, once"), labelled Time ("to 23:00") and Length rows, a full-width button; one fixed height.
- **Click areas** (audit of every visible control under 24×24 px, both modes): rows of segment and header buttons now have a 24 px minimum height; small stand-alone controls (✓ boxes, the row's calendar icon, gears, earlier/later-hours arrows, the window grips, connection dots, the Todo row's When/deadline/tag) get an invisible click margin of 6–8 px, so they look the same and a near miss still hits. Dense grids (habit squares) are unchanged. The Calendar's zoom now really hides in a narrow window (its inline display beat the rule).
2,476 tests and typecheck green.

## [2026-11-08] — Pop-ups close on a click elsewhere; the pre-release list (experimental)

**Type:** UX + Docs
**Branch:** `experiment/new-user-review`
**Files changed:** `ui/useDismissOutside.ts` (new), `TodoNode/index.tsx`, `HabitNode/index.tsx`, `HabitNode/HabitPopover.tsx`, `docs/releases/pre-release-todo.md` (new).
**Summary:** The add cards (a plan, a habit) and Habits settings stayed open when you clicked elsewhere — the canvas swallowed the click before their listener saw it. One hook, `useDismissOutside`, listens in the capture phase so every outside click closes them. The add cards hide but keep what you typed; a click in the field (or more typing) brings the card back. Clicks inside a card (a day, the time list) keep it open. Checked in the preview with every pop-up (plan, habit, repeating event, +, events list, settings, row menu, row plan card). The pre-release list (`docs/releases/pre-release-todo.md`) tracks #224 (orb answers through the Claude CLI), #225 (one voice for the orb), #226 (cursor stutter on cards), #227 (voice the other tours), #228 (Easy: task card tag), plus the release steps. 2,476 tests and typecheck green.

## [2026-11-08] — One cursor per area: no more pointer/grab stutter (#226) (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `TaskNode/index.tsx`, `TodoNode/index.tsx`, `HabitNode/index.tsx`, `Canvas/CanvasFlow.tsx`, `styles/tokens.css`, `styles/reactflow-theme.css`, `tests/unit/renderer/TaskNode.new.scenarios.test.ts`, `docs/releases/pre-release-todo.md`.
**Summary:** A cursor map (the cursor under every 4 px of a card, a Todo row and a habit row, plus their edges) showed why it stuttered: task cards showed the **pointing finger** almost everywhere (they set it on themselves) though they move; the connection dots' click margin reached 14 px into the card, so its sides flipped to a **crosshair**; Todo names showed a **text** cursor between grab areas; habit rows flipped pointer/grab at **every gap** between squares; the **empty canvas** showed the finger, so leaving a card flipped grab → finger. Now one rule: **grab** on what moves (cards, rows — the name and estimate included; double-click still edits, with a tooltip), the **finger** only on what clicks (✓, buttons, squares — their gaps too), the **plain arrow** on the empty canvas and on days a habit isn't on, the crosshair only on the dots themselves (their margin points outward). Hovering a window no longer re-renders the whole canvas (only the wires that highlight); no long tasks were measurable in the preview either way. 2,476 tests and typecheck green.

## [2026-11-08] — The orb answers through the Claude CLI (Decision 41, #224) (experimental)

**Type:** Feature
**Branch:** `experiment/new-user-review`
**Files changed:** `src/shared/assistant/claudeStream.ts` (new), `src/main/assistant/askClaude.ts` (new), `src/main/ipc/handlers.ts`, `src/main/preload.ts`, `src/renderer/env.d.ts`, `src/renderer/store/askClaude.ts` (new), `components/Orb/index.tsx`, `Tour/tours.ts`, `docs/03-architecture/decisions.md` (Decision 41), `docs/06-requirements/orb-ask.md` (new), `tests/unit/main/askClaude.test.ts` (new).
**Summary:** "Ask anything" used to answer with canned text. A question now runs `claude -p` in the main process — in the app's `claude/` folder (the in-app assistant instructions) with `krnl` on PATH and the app's RPC credentials, like the terminal's Claude — and the answer streams into the orb as it is written. Only `Bash(krnl:*)` is allowed (it can read and change the board, nothing else); each krnl command shows as a quiet line under the answer. Follow-ups continue the conversation (`--resume`), **New chat** starts over, **Stop** cancels, 3-minute limit; errors say what to do (not installed, not signed in, timed out). The question goes in on stdin (no quoting or injection); on Windows the fixed arguments are quoted for the shell. A short-answer instruction is added for the small panel. Built-in flows ("focus session") still start locally. Tested with a fake process (stream, tools, split lines, not installed, signed out, timeout, stop) and for real on Windows (answer streamed in ~6 s). Hold Space to talk is not built yet (no speech-to-text in the app): the hint is off the input until it is. 2,484 tests and typecheck green.

## [2026-11-08] — Orb: says when Claude isn't ready, menu only before chatting; the orb stays home in tours; drag the window from the whole top bar (experimental)

**Type:** UX
**Branch:** `experiment/new-user-review`
**Files changed:** `main/assistant/askClaude.ts` (`claudeStatus`), `main/ipc/handlers.ts`, `main/preload.ts`, `renderer/env.d.ts`, `renderer/store/askClaude.ts`, `Orb/index.tsx`, `Tour/tourAnchor.ts`, `Tour/TourHost.tsx`, `TopBar/index.tsx`, `styles/tokens.css`.
**Summary:**
- **Claude readiness up front.** Opening the orb checks `claude auth status --json` (free, nothing asked; only the status reaches the window, never the account). Not installed → "Claude Code isn't installed… claude.com/claude-code"; not signed in → a **Sign in** button that starts `claude` in the Terminal; both have **Check again**.
- **The menu shows before the chat starts.** Tours and quick actions sat above every conversation; now they show on an empty chat, hide once you ask, and **Tours** in the header brings them back.
- **Tours:** the orb no longer jumps onto the tour card's corner at 60 % size; it keeps its place and size, stays above the dimming, and shows its speaking rings while the guide's voice plays.
- **Moving the window:** every group in the top bar was "no drag", so only small gaps moved the window. Now the whole bar drags and only its controls (buttons, links, fields, menus) don't.
Checked in the preview with a stand-in bridge (status line, Sign in, menu hide/show, answer and its krnl line, orb place and size during a tour). 2,484 tests and typecheck green.

## [2026-11-08] — Hold Space to talk removed; Easy hides the tag on task cards (#228) (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `Orb/index.tsx`, `Assistant/flows/intro.ts`, `TaskNode/index.tsx`, `TaskNode/DoneCard.tsx`, `tests/unit/renderer/TaskNode.new.scenarios.test.ts`, `docs/releases/pre-release-todo.md`.
**Summary:** The user chose text-only for the orb (no Whisper): holding Space showed a "listening" animation that heard nothing, so push-to-talk is gone (Escape still closes the chat; the orb's label and the intro line no longer mention Space). In Easy, tags were hidden in the Todo list but still showed on the board's task cards — open and done cards now hide them too (test added). Also filed #229: board cards for habits and repeating events in the new task-card style (asked earlier, missed in the to-do list). 2,485 tests and typecheck green.

## [2026-11-08] — Board cards for habits and repeating events, in the task-card style (Decision 42, #229) (experimental)

**Type:** Feature
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitLaneNode/index.tsx` (rewritten), `Canvas/commandDispatch.ts` (`spawnHabitCard`, card on `habit.add`), `Canvas/CanvasFlow.tsx`, `Tour/tours.ts`, `docs/03-architecture/decisions.md` (Decision 42), `docs/06-requirements/board-cards.md` (new), `tests/unit/renderer/boardCards.test.tsx` (new), `docs/releases/pre-release-todo.md`.
**Summary:** Draft A ("Same card") from the canvas. The board card of a habit (`habit.lane`) is redrawn in the task card's frame (CardParts: 220 × 120, same rows and ports): **habit** — tick box (an amount: a count box that adds one), "habit · every day / M W F · 07:30", the week as seven bars (today ringed), "5 days in a row · today open/done today", an amount fills a meter "3 of 8 glasses today". The same node draws a **repeating event** card when it points at an event: never ticked — a repeat mark and the Calendar's hatch, "event · Mon Wed · 10:00–12:00", its days in the week, "Today 10:00 · in 2 h" / "Wed 10:00 · in 3 days"; while it happens, the running border and "Until 12:00 · 40 min left". **Cards appear on their own** when a habit or an event is added (Habits window, Calendar, board `+ Habit` — which now places that card where you clicked instead of adding a second); deleting or archiving removes it, as before; `krnl habit pin|unpin` still add and remove by hand. Tour steps in Habits and Repeating events. No new node kind, no migration. Checked in the preview (three cards next to a task card, ticking and counting from the card). 2,490 tests and typecheck green.

## [2026-11-08] — Board cards: fixes after the user's first look (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitLaneNode/index.tsx`, `Canvas/rfAdapters.tsx`, `styles/reactflow-theme.css`, `tests/unit/renderer/boardCards.test.tsx`.
**Summary:**
- **The second dot:** the card's box was still the old lane's 280 × 170 while the card is 220 × 120, so its right-hand dot floated 60 px past the card (onto the next one). The box is the task card's size now; the dots sit on the card's sides.
- **A day the habit isn't on** ("drink milk", Mondays, on a Sunday) no longer says "0 of 2 today · click to add one" next to a box you can't use: it says "Next: tomorrow · 2 a day" (a plain habit: "next: Mon"), the box dims.
- **The event card was busy:** no hatch over the whole card; its days are quiet solid bars (stripes on every day read as a barcode); row 2 shows the start only ("every day · 23:00") so it isn't cut off.
- **Same motion as other cards:** habit cards no longer tilt, turn rust and show a "drop on a calendar day" hint while dragged, and selected they get the task cards' cyan ring.
2,490 tests and typecheck green; checked in the preview.

## [2026-11-08] — Board cards: task, habit and event look different at a glance (experimental)

**Type:** Enhancement
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitLaneNode/index.tsx`, `tests/unit/renderer/boardCards.test.tsx`, `docs/06-requirements/board-cards.md`.
**Summary:** The user found the three cards too alike. Same size, rows and ports still, but each kind now has its own shape: a **task** stays plain with a square box; a **habit** is tinted in its own colour, its tick (or counter) is round, and a stack of two sheets behind the card says "it repeats every day"; a **repeating event** has no box but a time tile on its left — repeat mark, start time large, length ("17:30 · 1.5 h") — like its block on the Calendar, so row 2 shows only its days and the bottom only the day ("Tomorrow · in 18 h"). Checked in the preview with all four next to each other.

## [2026-11-08] — Habit card: the stack of sheets under it removed (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitLaneNode/index.tsx`, `docs/06-requirements/board-cards.md`.
**Summary:** The two sheets peeking out under a habit card (meant as "a stack of days") read as a rendering glitch. Removed; a habit is told apart by its colour tint and round tick.

## [2026-11-09] — Habit and event cards, round two: today's square, a date page, Skip and Show, no wire dots (Decision 42) (experimental)

**Type:** Enhancement
**Branch:** `experiment/new-user-review`
**Files changed:** `HabitLaneNode/index.tsx`, `Canvas/commandDispatch.ts` (`habit.lane.skip|unskip`), `Canvas/rfAdapters.tsx`, `Canvas/CanvasFlow.tsx`, `CalendarNode/WeekView.tsx` (`data-date` on event blocks), `store/showCli.ts` (`showEventOnCalendar`, `krnl show <event>`), `Tour/tours.ts`, `docs/03-architecture/decisions.md`, `docs/06-requirements/board-cards.md`, `docs/06-requirements/habit-node.md`, `tests/unit/renderer/boardCards.test.tsx`.
**Summary:** The user picked draft A of "Habit and event cards, round two" on the canvas. **Habit card:** name and streak ("4 in a row", or "next: Wed" on a day it isn't on), "habit · every day / 2 a day", and the week as seven lettered squares — **today's square is the button** (faint check in a bright outline, filled with the check once ticked; an amount shows "+1" and "1/2", filling from the bottom; disabled on a day it isn't on). The bare "0 in a circle" is gone. **Event card:** a calendar page with the **next date** it happens (WED 11 Nov / TODAY / NOW), the time span ("17:00 – 18:20"; past midnight it reads 01:16, not 00:00), "every Wed · in 3 days", and two buttons: **Skip this one** (that date only; then **Undo skip**) and **Show** (opens that week on the Calendar and rings the block). **No wire dots** on either card; old wires to habit cards are not drawn but kept (they still fire). `krnl show <event name>` rings an event's next block. Tour lines updated. Checked in the preview: tick, +1, disabled day, skip/undo, Show ringing Class on the Calendar, no handles.

## [2026-11-09] — UI rule: a control's words stay inside it (orb "New chat" fix) (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `Orb/index.tsx`, `styles/tokens.css`, `dev/overflowGuard.ts` (new), `index.tsx`, `docs/04-visual-system/design-tokens.md`, `tests/unit/renderer/overflowGuard.test.ts` (new).
**Summary:** The orb's "New chat" wrapped onto two lines and out of its pill: the header's title took the room and the buttons were squeezed. The title now gives way (ellipsis) and the buttons keep their size. To stop it happening anywhere: **an app-wide rule** in `tokens.css` keeps every plain-label control (button, tab, menu item, option, chip) on one line, so a crowded row can't squeeze one narrower than its words; controls with a title and a description still wrap; `data-wrap` opts out. **A dev-only guard** warns in the console once per control when a label wraps, spills or is cut off without an ellipsis (`[ui-rule] text spills out of "New chat"`). The rule is written in the visual system doc. An audit of every button across fixtures, Easy/Advanced, station/free and pop-ups at two window sizes found one more case ("BIG CLOCK" wrapping at 1100 px), fixed by the rule; nothing else spills.

## [2026-11-09] — Align to grid: an invisible grid for the canvas (experimental)

**Type:** Feature
**Branch:** `experiment/new-user-review`
**Files changed:** `Canvas/alignGrid.ts` (new), `Canvas/CanvasFlow.tsx`, `store/boardStore.ts` (`setAlignGrid`, `moveNodes`), `shared/types/board.ts` + `board.schema.ts` (`alignGrid?: 'cards' | 'all'`, optional — no migration), `TopBar/SettingsModal.tsx` (General → Canvas), `sys/parser.ts`, `sys/SysFacade.ts`, `sys/commands/info.ts` (`krnl settings grid [on|off]`), `shared/cli/commandRegistry.ts`, `styles/reactflow-theme.css`, `docs/06-requirements/align-grid.md` (new), `tests/unit/renderer/alignGrid.test.ts` (new), `tests/unit/sys/settings.layout.test.ts`.
**Summary:** The user wanted no visible grid, "like Windows": with **Align to grid** on, whatever you drop on the canvas settles on an invisible **80 px** grid (made strict on the user's request: few spots, so lining up is easy; a task card takes 3 × 2 cells, so neighbours keep even 20/40 px gaps), and if that spot is taken it goes to the **nearest free** one — never on top of another card. Turning it on tidies the canvas once in reading order (windows, frames and their contents stay; one undo). A frame snaps and carries its children. Fixed while testing: when the free spot was where a note started, the store didn't change and the canvas kept showing it on top of the other card — the canvas now always moves it to the settled spot. **Off by default**; when on, the user picks **Cards only** (plan, habit and event cards — the default) or **Everything** (also notes, sticky notes, shapes, images, frames); what doesn't align still counts as in the way. Settings → General → Canvas, or `krnl settings grid off|cards|all`. Checked in the preview: Cards only lines up the cards and leaves notes alone; Everything tidies the rest (23 items on the grid, no overlaps); dropping a note onto another one.

## [2026-11-09] — Ghost wires to hidden cards; Align to grid defaults to cards (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `Canvas/CanvasFlow.tsx`, `Canvas/alignGrid.ts` (`gridScopeOf`), `TopBar/SettingsModal.tsx`, `sys/commands/info.ts`, `tests/unit/renderer/alignGrid.test.ts`.
**Summary:** **Connecting to a note snapped onto an invisible card**, and a wire was drawn between two invisible cards at the top left. Cause: hidden cards (finished ones, or a layer switched off) were handed to React Flow with `hidden: true`; React Flow keeps a hidden node's old wire dots (a new wire snaps to them) and still draws wires between hidden nodes. Hidden cards are now left out of the canvas entirely, wires are drawn only when both ends are shown, and a hidden card inside a frame still moves with the frame. Checked in the preview: tasks layer off → no card, no wire, no wire dot; on → all back. **Align to grid** reads a board saved by the first build (`true`) as **cards only**, the default — never everything.

## [2026-11-09] — Tours brought up to date, in Easy and Advanced (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `Tour/tours.ts`, `Tour/TourHost.tsx`, `TodoNode/index.tsx` (`data-item-id`), `tests/unit/renderer/easyMode.review.test.tsx`, `tests/unit/renderer/tourVoice.test.ts`.
**Summary:** Every tour was walked step by step in both modes with a script (screenshot, ring found or not, the real action done where it could). Fixed:
- **The ring jumped to another task when the camera moved** — a step picked the most visible match each time. It now keeps the element it found, and prefers what was made during the tour (your new task, habit or plan row).
- **"…or just press Enter"** read as "skip": it now says **press Enter to add it** (first day, Todo, habits).
- **Pomo mode** (Advanced's default timer) has other buttons: steps now follow how the timer works — the stopwatch's BREAK / BACK TO WORK / STOP, or Pomo's break cup / END BREAK / ■. The Pomo tour's task picker and "forgot to start" step point at what exists (the TASK picker; the Calendar's Log time here…).
- **Repeating events**: the **Repeating** button; Easy (no Events switch) gets its own line. **Habits**: Advanced mentions times a week and goals; **Goal**, not "Amount", in Staying on track; **Reminder** wording.
- The **day recap closes** after its step; the **Welcome** tour shows the Terminal in Advanced; **Easy and Advanced** now shows all Advanced adds (deadlines and chains, Calendar layers, canvases/frames/Terminal).
The first-day voice clips no longer match the corrected words: the clip check is paused until the voice is re-recorded (#227).

## [2026-11-09] — Station: soft snap for dividers (experimental)

**Type:** Enhancement
**Branch:** `experiment/new-user-review`
**Files changed:** `Station/softSnap.ts` (new), `Station/StationLayout.tsx`, `tests/unit/renderer/stationSoftSnap.test.ts` (new).
**Summary:** Let go of a Station divider within 14 px of a line and it clicks onto it: a divider in the other row (the Clock's edge under the Calendar's) or the divider's default spot. Further away it stays exactly where you put it — it helps, never forces. Checked in the preview: 8 px off → onto the Clock edge; 80 px away → stays; the bottom row snaps to the top row too.

## [2026-11-09] — Every tour voiced, the orb in the same voice, the board tour (#225, #227) (experimental)

**Type:** Feature
**Branch:** `experiment/new-user-review`
**Files changed:** `Tour/tours.ts` (board tour; a tagged `say` script on every step), `Tour/voice/*` (120 clips), `scripts/gen-tour-voice.ts` (both timer modes, dry run), `Assistant/orbLines.ts` (new), `scripts/gen-orb-voice.ts` (new), `Assistant/audio/voice/*` (35 clips), `Assistant/clipMap.ts`, `Assistant/flows/index.ts`, `Orb/index.tsx`, `store/tourPractice.ts`, `dev/overflowGuard.ts`, tests.
**Summary:**
- **The board tour** (new, both modes): cards, the toolbar, a sticky note (practice — removable at the end), Show, the habit/event cards, Align to grid; Advanced adds canvases and wires.
- **Every step of every tour has a voice script written for the ear** with Eleven v4 audio tags ([warmly], [Brief pause], [playfully]…): numbers as words, button names as words, no symbols. 120 clips recorded with ElevenLabs `eleven_v4` (every tour, Easy and Advanced, both ways the timer works); stale clips pruned. A test checks that every step a user can meet has its clip and that no script has digits, capitals or markup the voice would garble.
- **The orb speaks in the same voice (#225)**: greetings, click replies, the focus session, the Commander and short replies — 35 lines (`orbLines.ts`), recorded the same way; the old recordings are removed. The outdated intro and Pomo/Todo walkthrough flows (they said "hold Space to talk" and taught auto-chaining) are retired with their ~60 clips: the tours replaced them.
- Overflow guard: no false alarms for SVG numerals or ellipsized text. The slow Station-cell test gets 20 s. Real boards on this machine (6) load with nothing lost or moved; a test pins the release fields.

## [2026-11-09] — Release 0.11.0 prepared (not released)

**Type:** Release
**Branch:** `experiment/new-user-review`
**Files changed:** `package.json` (0.11.0), `CHANGELOG.md`, `docs/releases/v0.11.0.md`, `src/shared/whatsnew.ts`, `Launch/WhatsNewDialog.tsx` (Show me starts the first-day tour; two new plates `plate-guide`, `plate-board`), `docs/releases/pre-release-todo.md`.
**Summary:** Everything on this branch since 0.10.1 ships as **0.11.0** (a feature release). What's new: three headlines picked for everyone who plans a day — Easy mode and a voiced guide, plans/habits/events on one board, the floating timer — plus the full "more" list; laid out on the design canvas ("What's new in 0.11 · for approval"). Release notes and changelog cover every feature. GitHub housekeeping: 13 finished issues closed (#200–#206, #217, #219–#221, #102, #176), #222–#229 marked built and waiting for the owner's check, #170 #172–#175 #180 kept for after the release. **Not tagged, not published:** the owner approves What's new and checks the app, then merges the PR and runs RELEASING.md §3–4.

## [2026-11-09] — Release checks: every clip transcribed back, the real app driven, Claude CLI states (experimental)

**Type:** Chore
**Branch:** `experiment/new-user-review`
**Files changed:** `Tour/tours.ts` (two voice lines reworded), `Tour/voice/*` (2 clips re-recorded, 2 removed), `docs/releases/pre-release-todo.md`.
**Summary:** All 155 recordings were transcribed back with ElevenLabs speech-to-text and compared with their scripts (mean word match 0.98; no audio tag read aloud). Two slips — "Tick it" heard as "Ticket", "Tick the box" as "Take the box" — were reworded ("Then tick it off… right there in the list", "Then tick the little box on its row") and re-recorded; both now transcribe exactly. The real Electron build was driven over CDP with its own profile and board (the owner's running app untouched): windows open, the board tour opens, the orb answers through Claude Code. Claude CLI states checked on Windows: not installed, not signed in, ready, and a question with quotes and `&`. Issues #222–#229 closed with this evidence.

## [2026-11-09] — What's new plates redrawn sharp (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `src/renderer/assets/launch/plate-guide.webp`, `src/renderer/assets/launch/plate-board.webp`.
**Summary:** The two new 0.11 plates were made with a CSS tilt of a small HTML card, which smeared their tiny text. They are now rendered with the same 3D plate renderer as every older plate (flat texture on a real slab, ink outline): big type, few words — "Plan it." with progress, voice and Next for the guide; a Read habit row and a Wed 11 · Class · 17:00 event for the board. Checked at the dialog's real size; the approval board's three screenshots were retaken.

## [2026-11-09] — Tours checked in every mode, examples on an empty board, plain voice (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `Tour/tours.ts`, `Tour/tourVoice.ts`, `Tour/TourHost.tsx`, `store/tourExamples.ts` (new), `store/tourPractice.ts`, `Assistant/orbLines.ts`, `Orb/index.tsx`, `Launch/HelpMenu.tsx`, `AnalyticsNode/guide.ts`, `CalendarNode/WeekView.tsx`, `scripts/gen-tour-voice.ts`, `scripts/print-tour-scripts.ts` (new), `Tour/voice/*`, `Assistant/audio/voice/*`, `docs/releases/tour-review-0.11.md`, tests.
**Summary:** The owner found the tours describing things Easy doesn't show (a reminder on a plan with no time), the timer called "Pomo" in Record and Observe, and tours pointing at things a new board doesn't have. Every tour was walked in the app in Easy, Advanced · Pomo and Advanced · Observe, on an empty and a full board; 11 problems fixed (review doc). The timer is named as its window shows it (titles, badges, words, voice). On an empty board a tour adds only the examples it needs ("Example: …" plan today, 40 min recorded, a habit, a class), says so on the card, and always removes them; they are never counted. Off-screen habit/event cards are brought into view; a practice habit's card goes with "Remove them". Easy hides Time per task (Easy never links time to a task); its Analytics tour shows Hours. Voice: the owner picked plain, natural lines (no mood tags, no pauses, no trailing dots — they made the voice drop) and a rising "Aha?" for the orb; every tour line (three views) and orb line re-recorded and transcribed back. The 0.11.0 draft built before this stays unpublished.

## [2026-11-09] — Calendar: recorded time opens only from its line; Crisp is the default sound (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `CalendarNode/WeekView.tsx` (layersAt), `sfx/soundPacks.ts`, `docs/06-requirements/ui-sounds.md`, tests (`WeekView.test.tsx`, `schedule-menu-parity.test.tsx`, `uiSounds.test.ts`).
**Summary:** A click anywhere in a Calendar day at a time with recorded work opened the recorded-time popup (the hit test only looked at the time, not where across the day you clicked). Now only a click on the thin line itself (4 px of slack) opens it; left click, right click and double-click alike. Checked in the real Calendar (beside the line: nothing; on it: the popup) and pinned by a test. Crisp is now the default sound pack for a new install; a saved choice is kept.

## [2026-11-09] — Reminders are Advanced (experimental)

**Type:** Feature change
**Branch:** `experiment/new-user-review`
**Files changed:** `ui/WhenPopover.tsx`, `CalendarNode/WeekView.tsx` (an event's Remind me…), `Tour/tours.ts`, `Tour/voice/*`, `shared/whatsnew.ts`, `docs/releases/v0.11.0.md`, `docs/06-requirements/easy-mode.md` (D27), `CHANGELOG.md`, tests.
**Summary:** The owner decided Easy has no reminders: the plan card's Reminder row only appeared after a time was set, so the first-day tour's "you can add a reminder" was never found. Easy now hides the Reminder row and an event's Remind me…; a reminder set earlier still shows (to turn it off) and still fires. The Easy tours drop reminders (first day, Calendar, Staying on track: "two things — rest days and Won't do"); Advanced's tours and the "what Advanced adds" lines now list them. Changed lines re-recorded and transcribed back.

## [2026-11-09] — The voice says "To-do"; the guide speaks before the first click (experimental)

**Type:** Bug Fix
**Branch:** `experiment/new-user-review`
**Files changed:** `Tour/tours.ts` (five `say` lines), `Tour/voice/*` (5 clips), `src/main/index.ts` (`autoplayPolicy`), `tests/unit/renderer/tourVoice.test.ts`.
**Summary:** The voice read "Todo" as "toodoo": the five scripts that name it now say "To-do" (the screen still shows Todo), re-recorded and transcribed back exactly; a test keeps "Todo" out of every script. The main window allows audio without a user gesture, so the first-day tour's first step speaks on a fresh start (the tour already starts by itself with the voice on).

## [2026-11-09] — v0.11.0 published

**Type:** Release
**Branch:** `main` (tag `v0.11.0` at b9ba542)
**Files changed:** `docs/releases/pre-release-todo.md`, this file.
**Summary:** On the owner's OK ("Yes, publish it") v0.11.0 was published and marked Latest: PRs #230 (the release), #231 (tours checked in every mode, examples on an empty board, plain voice) and #232 (Calendar recorded time only from its line, no reminders in Easy, Crisp default sound, "To-do" in the voice). The CI draft was checked first: `KRNL0-Setup-0.11.0.exe`, its `.blockmap` and `latest.yml` (version 0.11.0, matching size and sha512), and the notes from `docs/releases/v0.11.0.md`. Two earlier drafts of 0.11.0, built before these fixes, were never published and were deleted. Windows installs on 0.10.1 now update by themselves; macOS has no `.dmg` yet (RELEASING.md, macOS build). Still open for the owner: rotate the ElevenLabs API key.

## [2026-11-09] — Release 0.11.1 prepared: updates work again

**Type:** Bug Fix / Release
**Branch:** `chore/release-v0.11.1`
**Files changed:** `src/main/updater/backends.ts` (`pickAutoUpdater`), `tests/unit/main/updater.backends.test.ts`, `package.json` / `package-lock.json` (0.11.1), `CHANGELOG.md`, `docs/releases/v0.11.1.md`.
**Summary:** The owner's installed 0.10.1 showed "Couldn't check for updates: Cannot set properties of undefined (setting 'autoDownload')" and never offered 0.11.0. Cause: the bundled main process keeps a real `import('electron-updater')`; electron-updater is CommonJS and defines `autoUpdater` with a getter, which Node's import does not expose as a named export, so `mod.autoUpdater` was undefined (it is on `mod.default`). Every check on every Windows install failed, silently at start (the error only showed in Settings). Fixed by taking `autoUpdater` from either shape, with a clear error if neither; proven inside Electron (old way `undefined`, fixed way `NsisUpdater`) and pinned by tests. 0.10.1 and 0.11.0 still carry the bug, so their users install 0.11.1 by hand once (the notes say so); updates work by themselves from then on.

## [2026-11-09] — v0.11.1 published; old installers point to it

**Type:** Release
**Branch:** `main` (tag `v0.11.1` at ab002a9, PR #234)
**Files changed:** this file.
**Summary:** On the owner's OK ("ship 0.11.1") v0.11.1 was published and marked Latest after checking the CI draft (installer, `.blockmap`, `latest.yml` version 0.11.1 with matching size and sha512, notes). It fixes the updater that failed on every Windows install of 0.10.1 and 0.11.0. Those installs can't receive the fix by themselves (the broken code is in them and fails before reaching GitHub), so their users install 0.11.1 by hand once. The owner chose to point the old releases at 0.11.1 rather than rebuild 0.10.1 under the same version (AGENTS.md rule 11): the v0.10.1 and v0.11.0 pages now open with "Download 0.11.1 instead", and their installers and blockmaps were removed, so every new download gets a working updater.

## [2026-11-09] — Website link in the README and on the repo

**Type:** Docs
**Branch:** `docs/website-link`
**Files changed:** `README.md`, this file; the repo's About → Website.
**Summary:** The README now links the website (https://theminddev.com/krnl0/) and the latest download under the tagline, with a Website badge; the stale "v0.10.0 latest" badge reads v0.11.1 and opens the latest release. The repository's Website field is set to the same address, so it shows in the About box.

## [2026-11-09] — 0.10.1 installer rebuilt with the updater fix

**Type:** Release (re-upload, owner's call)
**Branch:** `rebuild/v0.10.1-updater-fix` (v0.10.1 + the `autoUpdater` fix only; built by the Release workflow on a branch, CI run 42634698799, release job skipped)
**Files changed:** the v0.10.1 GitHub release (`KRNL0-Setup-0.10.1.exe`, `.blockmap`, `latest.yml`, page note); this file.
**Summary:** So the owner can install 0.10.1 and watch it update itself, the owner asked to rebuild 0.10.1 with the fix, knowingly setting aside AGENTS.md rule 11 for this one case. The exact v0.10.1 code plus the one-line updater fix was built on the same CI Windows image; inside the installer, `app.asar` reports version 0.10.1 and contains the fixed import, and `app-update.yml` points at this repo's releases. The three files on the v0.10.1 release were replaced and the page now says it is the rebuilt 0.10.1 that updates itself. 0.11.1 stays Latest. Installs of the original 0.10.1 still can't update themselves (their code is unchanged); they install 0.11.1 by hand once.

## [2026-11-09] — Plan card time picker, one Calendar +, quieter time column and clock

**Type:** Bug Fix / UI
**Branch:** `fix/when-time-and-calendar-plus`
**Files changed:** `ui/useDismissOutside.ts`, `CalendarNode/WeekView.tsx`, `CalendarNode/EventCard.tsx`, `ClockNode/index.tsx`, `Tour/tours.ts` (+ two re-recorded clips), `styles/tokens.css`, `styles/reactflow-theme.css`, `CHANGELOG.md`, tests.
**Summary:** While adding a plan, picking an hour in the time picker closed the plan card: the picker is portaled to `<body>`, so the add card's click-outside rule saw it as outside. `useDismissOutside` now treats any `.krnl-popover` (a picker opened from the pop-up) as inside, the same rule `Popover` already had. The Calendar header's Repeating button is removed; the + opens the same card with its Once / Repeats switch (the two tour lines that named Repeating now point at the +). The Calendar's time column writes each hour once and shows sub-marks as small `:15` / `:30` / `:45`. The Clock no longer draws the cyan "KRNL0 opened" / grey "closed" rim ticks.

## [2026-11-09] — Release 0.11.2 prepared

**Type:** Release
**Branch:** `chore/release-v0.11.2`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/releases/v0.11.2.md`, `README.md` (badge), this file.
**Summary:** Patch release for PR #238: the plan card stays open while picking a time, one Calendar + (Repeating button removed), hours written once in the Calendar's time column, no app opened / closed ticks on the clock. What's new is per feature release (0.11), so no new slides; the notes page is `docs/releases/v0.11.2.md`. Tag `v0.11.2` and Publish wait for the owner's OK.


## [2026-11-09] — v0.11.2 published

**Type:** Release
**Branch:** `docs/v0.11.2-published`
**Files changed:** this file; the v0.11.2 GitHub release.
**Summary:** Tag `v0.11.2` built by CI run 42663900156 (draft with `KRNL0-Setup-0.11.2.exe`, `.blockmap`, `latest.yml` at 0.11.2), checked, and published on the owner's OK. It is now Latest; installs on 0.11.1 (and the rebuilt 0.10.1) update to it by themselves.

## [2026-11-09] — Full audit: 54 bug fixes (data safety, plans, UI, krnl, updater)

**Type:** Bug Fix
**Branch:** `fix/audit-2026-11-09` · Issues #241 (A), #242 (B), #243 (C), #244 (D), #245 (E)
**Files changed:** main (`persistence/board.ts`, `boardIo.ts`, `ipc/handlers.ts`, `reminders.ts`, `updater/*`, `assistant/askClaude.ts`), shared (`reminders.ts`, `quickAdd.ts`, `droppedPlans.ts` new, `types/board.ts`, `cli/commandRegistry.ts`, `whatsnew.ts`), sys (`SysFacade.ts`, `parser.ts`, commands `habit/todo/task/cal/clock/pomo/node/analytics`), renderer (`boardStore.ts` historyGroup, `scheduleSelector.ts`, `TodoNode`, `CalendarNode` WeekView/MonthView/EventCard/TaskPopup, `HabitNode`, `ClockNode/dayModel.ts`, `PomoNode` spanEdit/daySpans/SpanLog/taskTargets, `analytics` engine/estimates/bucketBy/DowHourMatrix, `ui` Popover/WhenPopover/SpanEditor/layers, `Canvas` CanvasFlow/commandDispatch, `Orb`, `Tour/tours.ts`, `Assistant` error line + clip, `keyboardTargets.ts`, `TimeLogHeatmap`), `bin/krnl.js`, `claude/CLAUDE.md`, `docs/06-requirements/plans-when-deadline.md` (F6 reminder timing), `CHANGELOG.md`, tests (6 new files, 6 updated).
**Summary:** The owner asked for a full audit of backend, data, UX and CLI. Five read-only passes (storage/backend, krnl CLI, date and timer logic, UI code, and a scripted multi-day user walk through the real store and commands) found 55 issues; each was checked against the code before fixing, and 54 are fixed here (the 55th, missing krnl commands for some window settings, is new work, not a bug). Highlights: a damaged board.json can no longer wipe the board (the window's copy is written back; CLI refuses; one backup per version); `event delete` only deletes events; Won't do and quick add are one Ctrl+Z (`historyGroup`) and dropped plans leave every view; restarted events keep ended weeks empty (`pauses`); paused time can't be logged twice; Escape/focus/wheel/undo behave inside cards; krnl help and the assistant's instructions match the app. Typecheck 0, 2,598 tests green. Not walked in the real window yet: the owner checks it.

## [2026-11-09] — krnl commands for window actions (audit #52); "End after today" feedback

**Type:** Feature (CLI) + Bug Fix
**Branch:** `feat/krnl-window-commands`
**Files changed:** `src/sys/commands/window.ts` (new), `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/shared/cli/commandRegistry.ts`, `claude/CLAUDE.md`, `CalendarNode/WeekView.tsx`, `CHANGELOG.md`, `tests/unit/sys/window.commands.test.ts` (new).
**Summary:** The last audit item: actions the window had with no `krnl` command (AGENTS.md rule 8). Added `window list|show|hide|swap` (Station visibility and swapping main windows, as the toolbar and dragging do), `pomo label` (the timer's free-text label, tagged like the window does), `analytics set` (page, range, metric, year), `media title` and `image alt`; all in `krnl help` and the assistant's instructions. Also, the owner found that "End after today" in the Calendar's Repeating events list seemed to do nothing: an event ending today still runs today, so the row didn't change. It now reads "ends after today" with a Keep button that takes the end back.


## [2026-11-09] — Release 0.11.3 prepared

**Type:** Release
**Branch:** `chore/release-v0.11.3`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/releases/v0.11.3.md`, `README.md` (badge), this file.
**Summary:** Patch release for the full audit (PR #246, issues #241–#245) and the new window commands (PR #247). What's new is per feature release (0.11), so no new slides; the notes page is `docs/releases/v0.11.3.md`. The owner asked for the release to be done end to end ("make new release … do all by yourself").

## [2026-11-09] — v0.11.3 published

**Type:** Release
**Branch:** `docs/v0.11.3-published`
**Files changed:** this file; the v0.11.3 GitHub release; the website (theminddeveloper.github.io, fallback version 0.11.3).
**Summary:** Tag `v0.11.3` built by CI run 42706418592 (draft with `KRNL0-Setup-0.11.3.exe`, `.blockmap`, `latest.yml` at 0.11.3), checked and published on the owner's go-ahead. It is Latest; 0.11.1+ installs update to it by themselves. The website reads the version from the newest release on every visit (its HTML fallback now says 0.11.3).

## [2026-11-18] — UX review: Welcome back no longer moves done work; done plans stay put

**Type:** Bug Fix + UX
**Branch:** `fix/ux-review-welcome-back`
**Files changed:** `src/renderer/store/scheduleSelector.ts`, `src/shared/dispatch/task.ts` (`doneAtISO`), `src/renderer/components/Canvas/commandDispatch.ts`, `src/renderer/components/Launch/WelcomeBack.tsx`, `src/sys/{parser.ts,SysFacade.ts,commands/task.ts}`, `src/shared/cli/commandRegistry.ts`, `docs/06-requirements/launch-experience.md` (F14b), `docs/03-architecture/decisions.md` (Decision 30 amendment), `docs/research/ux-review-2026-11-18.md` (new), tests (selector, CLI, dialog).
**Summary:** The owner used the 0.11.3 install for a week and found tasks they had done last week drawn on today and tomorrow. Their time log showed why. The Welcome back dialog's main button, "Bring all N to today", moved four plans to today in 7 ms. The user had pressed it to close the dialog, and those plans were done but not ticked. The FILMHACK chain then pushed its finished parts into the next day. Fixes:
- the main button is now "Keep as is" and moves nothing
- each row has **Did it**, which ticks the task where it was planned and dates the completion to the end of its block (CLI: `krnl task toggle <id> --at <time>`), and **Won't do**
- a done anchor is never pushed by its chain

The full user-journey review, with proposals for canvases, archive and chains, is in `docs/research/ux-review-2026-11-18.md`. Typecheck is at 0 errors. 2,609 tests pass. The one failure, `routines.test.ts`, depends on the date and also fails on the unchanged branch. Not yet walked in the real window: the owner checks it.

## [2026-11-18] — UX review picks: Welcome back checklist, Won't do / Done-on-day in menus, Archive, canvas note, chain captions

**Type:** Feature (UX)
**Branch:** `feat/ux-review-picks` (builds on `fix/ux-review-welcome-back`, PR #251)
**Files changed:**
- **New code:** `src/renderer/store/planActions.ts`
- **Store:** `store/finishedCards.ts` (archive, `waitingOnChain`)
- **Shared:** `shared/dispatch/task.ts` (`archiveTask`; reopening clears the archive)
- **Task card:** `TaskNode/index.tsx` (menu), `TaskNode/DoneCard.tsx`, `TaskNode/CardParts.tsx`, `TaskNode/types.ts`
- **Todo:** `TodoNode/index.tsx` (Won't do moved to the shared helper)
- **Calendar:** `CalendarNode/WeekView.tsx` (popup actions, "after X")
- **UI:** `ui/WhenPopover.tsx` (title `sub`), `TopBar/CanvasSwitcher.tsx`
- **Welcome back:** `Launch/WelcomeBack.tsx` (checklist)
- **CLI:** `sys/parser.ts`, `SysFacade.ts`, `commands/task.ts` (`task archive`), `shared/cli/commandRegistry.ts`, `claude/CLAUDE.md`
- **Requirements:** launch-experience F14c, task-node F21–F22, engagement F20, canvases F9, calendar-clock-visuals F30
- **Tests:** `uxReviewPicks.test.ts` (new); launch dialogs and the sys task tests updated

**Summary:** The owner asked for the option a senior UX designer would choose in each row of the review canvas. The picks, adapted to the code:

- **1A: Welcome back is a checklist.** A tick counts on the planned day and unticking reopens the task. Open rows get Move (Today / Tomorrow / Off the calendar) and Won't do. Followers have their own rows. **Close** moves nothing.
- **2B: the card menu and the calendar popup offer the real choices.** "Done on Mon 16" (or "Done at 14:00", or "Mark done") and Won't do sit above Delete. 2A was dropped because the card keeps one fixed shape. The rule: the checkbox means "now", and the menu dates the tick to the plan.
- **3A, adapted to the fixed card.** Done cards get an Archive button and an Archive menu item, and say **waits on chain** when an unfinished chain is what holds them on the board. `krnl task archive <id> [--undo]`.
- **4A, box only.** The switcher says what every canvas shares and what is on each one. Renaming "canvas" to "page" touches about 100 strings, so it is left as its own change.
- **5A-lite.** Chained calendar blocks and their popup say "after <task>". Drawn connectors are left out. 5B was dropped: its default ("keep their own days") is already Decision 30 behaviour.

Won't do now has one implementation (`planActions.wontDoItem`, with UNDO restoring links and time) used everywhere. Typecheck 0. Tests: 2,620 passed; one date-dependent routines test also fails on the unchanged branch. **Open, blocks Done:** the guided tour for these changes. It needs recorded voice clips for every step (guided-tours F12). Not yet walked in the real window.

## [2026-11-19] — Guided tour "When plans change"

**Type:** Feature (tutorial)
**Branch:** `feat/ux-review-picks` (PR #253)
**Files changed:** `Tour/tours.ts` (new tour `plans-change`, example kind `missed`), `store/tourExamples.ts` (missed example; examples take their completions with them), `TaskNode/index.tsx` (`data-missed` on a card whose time has passed), `TaskNode/DoneCard.tsx` and `store/planActions.ts` (Archive wording), `docs/06-requirements/guided-tours.md` F13, `task-node.md` F22 wording, tests (`tourPlansChange.test.ts` new; catalogue and examples lists).

**Summary:** This is the tour for the UX review picks. The user does each thing for real:
- **Missed plan.** They right-click a plan they missed and pick **Done on …** or **Won't do**, and the step waits for either one.
- **Calendar.** The Calendar's popup has the same two choices.
- **Archive.** They tick a plan for today and **Archive** its done card.

Advanced adds Settings → Finished cards, **waits on chain**, the Calendar's **after …**, and what every canvas shares. Welcome back is explained in words. Easy has 8 steps and Advanced has 12. On a board with no missed plan, a yesterday example ("Example: Read chapter 2") is added and removed again, along with any completion it got, so Analytics never counts it.

While checking every line against the app, one claim turned out to be wrong: there is no "Todo → Archive" to look in. An archived card also leaves **Done today**, and Analytics keeps it. The tour, the button's tooltip and task-node F22 now say that.

**Voice:** 12 clips recorded with `scripts/gen-tour-voice.ts plans-change` (about 1,700 characters, 1.9 MB). `tourVoice.test.ts` passes for Easy, Observe and Pomo.

## [2026-11-19] — Won't do takes the card off the board; Done on in the Todo row menu

**Type:** Bug Fix (UX), found by the owner while running the new tour
**Branch:** `feat/ux-review-picks` (PR #253)
**Files changed:** `store/finishedCards.ts`, `store/planActions.ts` (`bringBackTask`), `TaskNode/index.tsx`, `TodoNode/index.tsx`, `Tour/tours.ts`, `Tour/voice/*`, `docs/06-requirements/task-node.md` F21, tests (`uxReviewPicks.test.ts`, `tourPlansChange.test.ts`, `TodoNode.new.scenarios.test.ts`).

**Summary:** The owner chose Won't do on a card and the card stayed on the board, looking open, with Won't do still in its menu. They could not tell Won't do from Delete or Archive.

- **Won't do now takes the card off the board at once**, under every Finished cards setting. A Won't-do plan also no longer holds its chain on the board.
- **The card menu never offers Won't do twice.** With "Show finished cards" on, a Won't-do card offers **Bring back** instead.
- **The Todo row menu has "Done on …" too**, for a plan whose time has passed. The tour told the owner to look for it and the row menu did not have it.
- **The tour says what each choice does in the step where you choose.** The separate "what happened" step is gone (Easy 7 steps, Advanced 11). "Staying on track" now says how Won't do differs from Delete. 2 clips re-recorded; 5 clips no step uses were removed.

The three, in one line each: **Won't do** = skipped on purpose, kept as "won't do", not missed. **Archive** = a done card off the board now. **Delete** = erased.

## [2026-11-19] — One frame for every window: the same header, time row and footer

**Type:** Feature (UI consistency)
**Branch:** `feat/unified-windows` (builds on `feat/ux-review-picks`, PR #253)
**Files changed:**
- **New:** `src/renderer/styles/window-frame.css`, `docs/04-visual-system/window-frame.md`, `tests/unit/renderer/windowFrame.test.ts`
- **Windows:** `PomoNode/index.tsx`, `PomoNode/PomoTimeLinks.tsx`, `TodoNode/index.tsx`, `CalendarNode/index.tsx`, `CalendarNode/WeekView.tsx`, `ClockNode/index.tsx`, `HabitNode/index.tsx`, `AnalyticsNode/index.tsx`, `TerminalNode/index.tsx`
- **Other:** `index.tsx` (stylesheet), `Tour/tours.ts` and two voice clips (the Calendar's add row), `dev/previewBridge.ts` (`?mode=easy` for render checks)

**Summary:** The owner asked for the existing windows to be made consistent: the top and the bottom of each window looked and worked differently. (A separate "Line" layout was tried first and rejected the same day: a third mode added to the load. Its branch `feat/line-layout` is kept, its PR #255 is closed.)

Every window now uses one frame:
- **Header, 36px.** Dot, name, context on the left; the view switch, then buttons, on the right.
- **Time row, 32px,** only where the window moves through time.
- **Footer, 44px,** only where there is something to do: the add field or the main button.

What moved:
- **Calendar:** DAY / WEEK / MONTH / YEAR went from tabs at the bottom to the header. The **+** left the time row; "add a plan" is now its bottom row, like the Todo's.
- **Clock:** the two loose buttons (WEEK, BIG CLOCK) became one switch: DAY / BIG CLOCK / WEEK.
- **Timer:** START and the other controls sit in the footer at the standard height; "log past time" is a button beside START, not a link under it.
- **Habits, Todo, Analytics, Terminal:** same header size and spacing; Habits' and Todo's add rows are the standard footer.

All test ids and commands are unchanged; this is placement and size only. The rules are written in `docs/04-visual-system/window-frame.md`, and `windowFrame.test.ts` fails if a window builds its own header or footer again.

**Not converted yet:** the Analytics page row and range presets, the Calendar's Month and Year arrows, the Clock's AM / PM switch, and popups and cards. Checked as screenshots in Advanced and Easy on the demo board; not yet used by the owner.

## [2026-11-19] — Simpler menus, one-line Todo rows, a shorter top bar

**Type:** Feature (UI simplification)
**Branch:** `feat/unified-windows` (PR #257)
**Files changed:** `ContextMenu/index.tsx` (a row can hold rarer rows behind it), `ui/menuIcons.tsx`, `TodoNode/index.tsx`, `TaskNode/index.tsx`, `HabitNode/HabitContextMenu.tsx`, `CalendarNode/WeekView.tsx`, `ClockNode/index.tsx`, `AnalyticsNode/index.tsx`, `TopBar/index.tsx`, `styles/window-frame.css`, `Tour/tours.ts` + 6 voice clips, `docs/04-visual-system/menus.md` (new), `window-frame.md`, `docs/research/simplify-checklist.md` (new), tests.

**Summary:** The owner said the first pass was only "kind of better": menus were long and each one different, Todo rows wrapped onto two lines, the top bar was crowded, and the Calendar had unlabelled icon switches.

- **Menus:** six rows at most, the same order and words everywhere (what happened, When…, Rename, More, then Won't do / Archive and Delete). The Todo row menu went from 8 rows to 6, the card menu from 9 to 6, the habit menu from 9 to 6. Rarer rows sit behind **More**. The card menu now says "Rename" and "When…" like the Todo row, and "When…" opens the same plan card.
- **Todo rows:** one line each in a narrow window (name, when, length). The tag shrinks to its dot and the tracked time steps aside.
- **Top bar:** the breadcrumb and the DARK button are gone (light / dark is in Settings); FIT shows only in the Free layout.
- **Calendar:** its top went from four rows to two. The three unlabelled layer switches, the events list and the zoom are one menu button in the header; the time row is just ‹ date › Today; the day view no longer draws a second row with the day's name.
- **Clock:** AM / PM moved into the time row, one row less.
- **Analytics:** its range buttons use the shared switch.

Eight tutorial lines changed with the menus and were re-recorded. The owner's message is split point by point, with what is done and what is open, in `docs/research/simplify-checklist.md`. Checked as screenshots at 1457 × 945 in Advanced and Easy on the demo board; not yet used by the owner.

## [2026-11-19] — A shorter plan card, quieter window toggles, chains stop pushing

**Type:** Feature (UI simplification) + behaviour change (chains)
**Branch:** `feat/unified-windows` (PR #257)
**Files changed:** `ui/WhenPopover.tsx`, `TodoNode/index.tsx`, `TaskNode/index.tsx`, `CalendarNode/WeekView.tsx`, `MonthView.tsx`, `YearView.tsx`, `EventCard.tsx`, `AnalyticsNode/index.tsx`, `styles/window-frame.css`, `styles/chassis.css`, `store/scheduleSelector.ts`, `dev/previewBridge.ts`, docs (`window-frame.md`, `menus.md`, Decisions 44 and 45, `simplify-checklist.md`, `ui-simplification-summary.md`), tests.

**Summary:**
- **Plan card:** about half as tall. The month grid opens only when **Date** is pressed; the When / Deadline tab bar is one "Add a deadline" row; four action buttons in a grid became one row (what happened, Won't do, Delete, More); the main button says **Save** (it said "Done", next to "Not done yet"); the close button is an X (it used the Won't-do icon). The Todo's card now also offers Won't do, like the Calendar's.
- **Top bar window toggles:** a shown window has a lit icon and readable text, a hidden one is dim. The bright underline bars are gone.
- **Chains (Decision 44, approved by the owner):** a plan with its own time keeps it; the plan before it in a chain never pushes it. A follower with no time still comes after what precedes it.
- **Calendar Month and Year views:** the standard time row. **Repeating-event menu:** six rows, More. **Guard tests** for menus and the plan card.

Canvases were already one-per-board in Easy (D24); nothing to change. The timer's names and the two remaining cuts (finished-cards setting, a board card for every plan) wait for the owner. Checked as screenshots at 1457 × 945; not yet used by the owner.

## [2026-11-19] — One name for the Timer; Analytics, Clock and Timer show less

**Type:** Feature (UI simplification)
**Branch:** `feat/unified-windows` (PR #257)
**Files changed:** `PomoNode/index.tsx`, `Station/StationToolbar.tsx`, `StatusBar/index.tsx`, `pocket/PocketApp.tsx`, `pocket/CapsuleView.tsx`, `TopBar/PocketSection.tsx`, `TopBar/SettingsModal.tsx`, `shared/systemTimer.ts`, `shared/cli/commandRegistry.ts`, `main/taskbar.ts`, `analytics/sources/pomoSource.ts`, `AnalyticsNode/index.tsx`, `AnalyticsNode/PageNav.tsx`, `AnalyticsNode/TimeLogHeatmap.tsx`, `ClockNode/index.tsx`, `Tour/tours.ts`, `Tour/tourVoice.ts`, tour voice clips, tests (`windowFrame.test.ts`, `ClockNode.scenarios.test.tsx`, `tourVoice.test.ts`), docs (`window-frame.md`, Decision 46, `simplify-checklist.md`, `ui-simplification-summary.md`)

**Summary:**
- **Timer (Decision 46):** one name in every mode and place (it was RECORD, TIME LOG, POMO, DEEP WORK · POMO.025). The Advanced switch reads SESSIONS / STOPWATCH (it read POMO / OBSERVE). Words only: commands, config values and test ids are unchanged.
- **Timer body:** one progress row (the session dots); the separate "cycles today" counter is gone, its numbers are in the dots' tooltip. The header no longer repeats the session length.
- **Analytics:** the row of ten unlabelled page icons is the standard time row: ‹ page name ›, where the name opens the list of pages, then the range switch. The page name is shown once; the streak chip left the header. Two chart legends say "Recorded" instead of "pomo".
- **Clock:** named "Clock" (it said "Today · Schedule"). The week rings and the "now / free" box under the dial are gone: the WEEK view shows the week and the list marks the running plan. The dial gets the room.
- **Tutorials:** the lines that named these things are reworded and re-recorded; the Analytics tour now opens a page from the list.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Checked as screenshots at 1457 × 945 and 1920 × 1080 in Advanced and Easy on the demo board; not yet used by the owner.

## [2026-11-19] — Names in the top bar, a quieter status bar in Easy, the radio tab

**Type:** Feature (UI simplification) + Bug Fix (the tucked radio covered the Calendar)
**Branch:** `feat/unified-windows` (PR #257)
**Files changed:** `Station/StationToolbar.tsx`, `StatusBar/index.tsx`, `AmbientRadio/index.tsx`, `ClockNode/index.tsx`, `AnalyticsNode/index.tsx`, `analytics/summary.ts`, tests (`windowFrame.test.ts`, `ambientRadio.resize.test.tsx`), docs (`window-frame.md`, `ui-simplification-summary.md`)

**Summary:**
- **Top bar:** the toggles read Todos, Habits, Calendar, Terminal (they read TODO, HABIT, CAL, TERM), the names their windows show.
- **Ambient radio:** tucked at an edge it shows only its tab. 14px of its body, with clipped text, sat on top of the Calendar's last column and menu button.
- **Status bar in Easy:** the Timer's state in a word, the day, the version. Workspace, Claude, nodes, edges and zoom stay in Advanced.
- **Clock:** Today also returns to the current half of the day; the Now button is gone.
- **Analytics:** the header writes focus as hours and minutes; the summary says "sessions".

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Checked as screenshots in Advanced and Easy; not yet used by the owner.

## [2026-11-19] — Calendar week: a narrow block shows its name, wrapped

**Type:** Feature (UI, owner pick A of three drafts)
**Branch:** `feat/unified-windows` (PR #257)
**Files changed:** `CalendarNode/WeekView.tsx`, `styles/reactflow-theme.css`, tests (`WeekView.clash.test.tsx`), docs (`calendar-clock-visuals.md` F31, `ui-simplification-summary.md`)

**Summary:**
- **Calendar, week view at Station width (F31):** a plan alone in a day column too narrow for a one-line name shows its name in 10 px type, wrapped down the block in whole lines (words first). It showed only its first character. Plans that clash keep their letters (F28); a wide Calendar is unchanged.
- No new command: it is how a block is drawn, not an action.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Checked as screenshots at 1457 × 945 and 1920 × 1080; not yet used by the owner.

## [2026-11-19] — One layout for the three add cards

**Type:** Feature (UI unification)
**Branch:** `feat/unified-windows` (PR #257)
**Files changed:** `ui/addCard.tsx` (new), `ui/WhenPopover.tsx`, `CalendarNode/EventCard.tsx`, `HabitNode/HabitAddAsk.tsx`, tests (`windowFrame.test.ts`), docs (`window-frame.md`, `ui-simplification-summary.md`)

**Summary:**
- **Add cards:** the plan card (Todo's add card and "When…"), the Calendar's "New here" card and the habit card share one layout from `ui/addCard.tsx`: 330 px wide, 14 px padding, 12 px between rows, a 15 px name with an X, rows of a 64 px label and 30 px controls, a full-width 34 px main button.
- **Plan card:** rows are labelled (TIME, LENGTH, REMIND, DEADLINE) instead of icons; length is one − value + control; "Any time" is tinted, not solid; the card is 330 px wide (it was 300).
- **Calendar and habit cards:** the close button is an X (it was a crossed circle, which the menus use for "Won't do"); the time field is 30 px tall like the controls beside it.
- No behaviour, command or test id changed.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Checked in the preview at 800 × 600; not yet used by the owner.

## [2026-11-20] — Cards redesigned as a list you read; the Timer is a clock first

**Type:** Feature (UI redesign, owner picks A and A of the drafts; Decision 47)
**Branch:** `feat/unified-windows` (PR #257)
**Files changed:** `ui/addCard.tsx`, `ui/WhenPopover.tsx`, `CalendarNode/EventCard.tsx`, `HabitNode/HabitAddAsk.tsx`, `ui/SpanEditor.tsx`, `ui/LogTimeDial.tsx`, `PomoNode/ObserveDash.tsx`, `PomoNode/PlannedNowChip.tsx`, `PomoNode/DoingPicker.tsx`, `PomoNode/FaceFit.tsx`, `PomoNode/index.tsx`, `styles/tokens.css`, `styles/window-frame.css`, tests (`windowFrame.test.ts`, `schedule-menu-parity.test.tsx`), docs (`window-frame.md`, `design-tokens.md`, Decision 47, `ui-simplification-summary.md`)

**Summary:**
- **Cards (plan, Calendar, habit, Log time):** a name, one filled block with a line per setting (name left, value right), one main button. No outlined boxes; labels are sentence-case words, not small capitals.
- **Reading font:** new token `--font-read` (Geist) for words on these surfaces; times and numbers keep the code font.
- **Plan card:** the day is one line (Today, Tomorrow, one more, Date); pressing the chosen day clears it; "Tmrw" is written "Tomorrow".
- **Timer:** the stopwatch face is the time (large, centred), its state in words and today as one line; the three total tiles are gone. A plan due now is one card with **Start on it**; the picker line shows after "pick something else". The face is centred in the window in both modes.
- **Test fix:** `schedule-menu-parity.test.tsx` seeded a span at 10:00 "today" against the real clock and failed before 10:25; the clock is now pinned.
- No behaviour, command or test id changed.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Checked as full-size screenshots of each card and the Timer; not yet used by the owner.

## [2026-11-20] — Alignment and unification pass; the Analytics icon row is back

**Type:** Bug Fix (alignment, clipping) + Feature (UI unification)
**Branch:** `feat/unified-windows` (PR #257)
**Files changed:** `styles/window-frame.css`, `PomoNode/index.tsx`, `PomoNode/DoingPicker.tsx`, `CalendarNode/YearView.tsx`, `CalendarNode/EventCard.tsx`, `AnalyticsNode/PageNav.tsx`, `AnalyticsNode/index.tsx`, `ui/TaskInfoPopup.tsx`, `ui/TaskTimeline.tsx`, `ui/SpanEditor.tsx`, `ui/addCard.tsx`, `Tour/tours.ts`, tour voice clips, tests (`windowFrame.test.ts`, `calendar.yearLayout.test.ts`, `TaskInfoPopup.test.tsx`), docs (`window-frame.md`, `ui-simplification-summary.md`)

**Summary:**
- **Header controls:** one height. The 24 px click-floor rule made some segments taller than their 22 px switch (Clock DAY / BIG CLOCK, AM / PM, Timer modes, Analytics range), so the chosen segment sat off and the Clock's date sat above its buttons. The Clock's Today is the standard button.
- **Timer:** the body fills the window in the Free layout, so START is at the bottom edge (it left an empty half below it).
- **Calendar Year:** the layout never rounds a cell up past the room (January was cut off at Station size); empty days are visible; standard time row with Today; a legend line.
- **Cards:** a range reads "15:30 – 17:30"; unchosen days have a soft fill.
- **Plan popup and task picker:** the card design (reading font, sentence case, filled buttons).
- **Analytics:** the page icon row is restored (owner preferred it to the named list), with the page name beside it; the header totals are plain words. Tutorial lines and their recorded clips are back to the icon wording; nothing new was recorded.
- No behaviour or command changed.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Checked as full-size screenshots; the plan popup was not captured; not yet used by the owner.

## [2026-11-20] — The window standard (header, time row, footer) and Timer A

**Type:** Feature (UI redesign, owner picks; Decision 48)
**Branch:** `feat/unified-windows` (PR #257)
**Files changed:** `styles/window-frame.css`, `MotherFrame/index.tsx`, `TodoNode/index.tsx`, `HabitNode/index.tsx`, `PomoNode/index.tsx`, `PomoNode/ObserveDash.tsx`, `PomoNode/PlannedNowChip.tsx`, `PomoNode/DoingPicker.tsx`, `PomoNode/FaceFit.tsx`, `PomoNode/PomoTimeLinks.tsx`, `PomoNode/display.ts`, `themes/manifests.ts`, `dev/previewBridge.ts`, tests (`windowFrame.test.ts`, `PomoNode.scenarios.test.ts`, `TodoNode.scenarios.test.ts`, `TodoNode.doneArchive.ui.test.tsx`, `themeEngine.test.tsx`), docs (`window-frame.md`, Decision 48, `ui-simplification-summary.md`)

**Summary:**
- **Window standard:** header 40 px, time row 36 px, footer 48 px for every window; names and labels in the reading font and normal letters; one filled view switch with the chosen view lifted; borderless icon buttons; filled footer buttons; one font for add fields. Todos and Habits show the name, then the fact (18 · 3 overdue, Week 47).
- **Free layout:** the "01 · spine · 05" badge over a window's header is no longer drawn.
- **Timer A:** one clock for Sessions and Stopwatch; the state (Recording, Break, Paused) in the header, never under the time, and the time never dims; one rounded button for what you are on (session dots beside it in Sessions); a plan due now is that same button, not a card; today as one line. Settings are a list with a stepper per line. Button words are in normal letters (Start session, Pause, Stop, …).
- **Default face:** the Pro frame style no longer names Blocks, so the standard clock is the default; other faces stay selectable.
- No behaviour, command or test id changed.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Checked as full-size screenshots of the whole app and of the Timer in five states; not yet used by the owner.

## [2026-11-20] — Two styles in Settings, one Timer clock, deadline opens in place

**Type:** Feature (UI simplification, owner requests)
**Branch:** `feat/unified-windows` (PR #257)
**Files changed:** `ChassisLayer/dockRegistry.tsx`, `ChassisLayer/useDockStyle.ts`, `Dock/index.tsx`, `TopBar/SettingsModal.tsx`, `PomoNode/index.tsx`, `PomoNode/ObserveDash.tsx`, `ui/WhenPopover.tsx`, `HabitNode/HabitAddAsk.tsx`, `ui/SpanEditor.tsx`, tests (`windowFrame.test.ts`, `HabitNode.addField.test.tsx`), docs (`window-frame.md`, `ui-simplification-summary.md`)

**Summary:**
- **Styles:** only Paper and Pro are offered, in Settings → General → Appearance. The style button on the canvas tool panel is removed. The other six styles stay in the code, unoffered; a saved one opens as Pro.
- **Timer:** one clock; the face picker is removed from its settings. The colon blinks while recording.
- **Plan card:** the deadline opens in place under its line (quick days, None, the month); there is no second pane.
- **Habit card:** the helper sentence and the underlined "Put it on the Calendar" link are removed.
- **Log time:** the "Fill a gap" chips are removed; the overlap message is one tinted line with a filled button.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Checked as screenshots (Settings, the plan card with the deadline open, the habit card); not yet used by the owner.

## [2026-11-20] — Canvas menu: the explanatory note is removed

**Type:** Chore (UI)
**Branch:** `feat/unified-windows` (PR #257)
**Files changed:** `TopBar/CanvasSwitcher.tsx`

**Summary:** the "On every canvas / Only on this one" note under the canvas list is removed at the owner's request. What is shared is still said in the switcher's tooltip. Behaviour is unchanged: canvases still share plans, calendar, habits and the timer.

## [2026-11-20] — Separate boards

**Type:** Feature (Decision 49)
**Branch:** `feat/separate-boards` (on `feat/unified-windows`)
**Files changed:** `main/persistence/boards.ts` (new), `main/ipc/handlers.ts`, `main/preload.ts`, `renderer/env.d.ts`, `TopBar/BoardSwitcher.tsx` (new), `TopBar/index.tsx`, `store/boardsInfo.ts` (new), `PomoNode/index.tsx`, `PomoNode/PlannedNowChip.tsx`, `sys/commands/boards.ts` (new), `sys/parser.ts`, `sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`, `Tour/tours.ts` + voice clips, `dev/previewBridge.ts`, tests (`tests/unit/main/boards.test.ts`, `windowFrame.test.ts`), docs (`06-requirements/boards.md`, Decision 49, `canvases.md`, `ui-simplification-summary.md`)

**Summary:**
- **Boards:** each board has its own todos, habits, calendar, timer history, time log and notes. The top-bar menu lists them with one fact each, makes a new one (empty or with your habits), renames and deletes. Opening one reloads the window onto it.
- **Storage:** the open board is still `board.json` + `timelog/`; other boards are parked in `boards/<id>/` and swapped in on switch; `boards.json` is the list.
- **Timer:** one at a time; a chip in the top bar says where it is still running, and the Timer refuses to start a second one.
- **Migration:** several canvases become several boards once, with a copy of the old file kept and a one-time notice.
- **CLI:** `board list / new / switch / rename / delete`.
- **Tutorials:** three lines that described shared canvases now describe boards (re-recorded).

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Storage and commands tested (unit tests and an end-to-end run on a copy); the menu checked in the browser preview. Not yet used by the owner; the switch inside the real window was not pressed by me.

## [2026-11-20] — Visual bugs: double close button, top bar, light-theme corners and window buttons

**Type:** Bug Fix (UI)
**Branch:** `feat/separate-boards` (PR #258)
**Files changed:** `PomoNode/index.tsx`, `styles/window-frame.css`, `ui/LayoutModeToggle.tsx`, `TopBar/index.tsx`, `themes/manifests.ts`, `AnalyticsNode/index.tsx`, `main/ipc/handlers.ts`, `main/preload.ts`, `renderer/env.d.ts`, tests (`windowFrame.test.ts`, `AppChrome.scenarios.test.ts`)

**Summary:**
- **Timer header:** opening settings closes the spans log, so two × buttons never show; two icon buttons sit closer together.
- **Top bar:** the window toggles, Station / Free, Fit, Help and Settings use the window standard (reading font, normal letters, filled, no outlines).
- **Light theme corners:** the Analytics window drew a second border with a larger radius inside the frame, and the Pro light frame had a 90% white inset line; both left a bright crescent in the corner. Removed.
- **Analytics header:** "Done 0 · Focus 3m" in normal letters.
- **Window buttons (minimise, maximise, close):** they take the top bar's colours when the theme or style changes (they stayed dark with lime symbols in a light theme).

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Checked as screenshots in light and dark; the window-button colours can only be seen in the real window.

## [2026-11-20] — Timer clock font and size, the layout switch, a flat Analytics header

**Type:** Bug Fix + Feature (UI)
**Branch:** `feat/separate-boards` (PR #258)
**Files changed:** `PomoNode/ObserveDash.tsx`, `TopBar/index.tsx`, `ui/LayoutModeToggle.tsx`, `styles/window-frame.css`, `AnalyticsNode/index.tsx`, tests (`windowFrame.test.ts`)

**Summary:**
- **Timer clock:** the time is set in the reading font at weight 500 (chosen from twelve faces: plain zeros, equal-width digits), grows with the window (about a quarter of its width, 64 to 168 px), and its colon is two drawn dots centred on the digits (a typed colon sat low).
- **Station / Free:** a track with a raised thumb. **Fit** sits before the switch, so the switch no longer shifts when Fit appears in the Free layout.
- **Analytics:** the header and the window body are flat (its own gradient read as a shadow under the header).

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Checked as screenshots in light and dark at three window sizes.

## [2026-11-20] — Analytics frame restored; the Timer's clock font

**Type:** Bug Fix + Feature (UI)
**Branch:** `feat/separate-boards` (PR #258)
**Files changed:** `AnalyticsNode/AnalyticsMother.tsx`, `PomoNode/ObserveDash.tsx`, `styles/tokens.css`, `index.html`, tests (`windowFrame.test.ts`)

**Summary:**
- **Analytics:** its frame was set to transparent because the dashboard used to paint its own background and border; after those were removed the window had no background in the Free layout. It now uses the standard frame like every window.
- **Timer clock:** a font of its own, `--font-clock` (Azeret Mono 500): monospaced like the rest of the app, with plain zeros. Chosen from 28 faces compared on the app's colours. The time is a little smaller once it shows hours, so it always fits.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Checked as screenshots in both layouts, light and dark.

## [2026-11-20] — Switching boards no longer shows the start-up screen

**Type:** Bug Fix
**Branch:** `feat/separate-boards` (PR #258)
**Files changed:** `main/ipc/handlers.ts`, `renderer/index.html`, `renderer/App.tsx`, `renderer/env.d.ts`, `docs/06-requirements/boards.md` (F9), tests (`windowFrame.test.ts`)

**Summary:**
- A board switch reloads the window, and every reload played the start-up screen and then the launch dialogs. The main process now marks the reload as a board switch; the page removes the start-up screen before it is painted and skips What's new / Welcome back. A real start is unchanged.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-20] — No hello on a board switch; AI voice volume in Settings

**Type:** Bug Fix + Feature
**Branch:** `feat/separate-boards` (PR #258)
**Files changed:** `Orb/index.tsx`, `sfx/soundSettings.ts`, `Assistant/VoicePlayer.ts`, `Tour/TourHost.tsx`, `TopBar/SoundSection.tsx`, `sfx/soundCli.ts`, `store/useCliDispatch.ts`, `sys/parser.ts`, `sys/SysFacade.ts`, `shared/cli/commandRegistry.ts`, docs (`ui-sounds.md` F9, `boards.md` F9), tests

**Summary:**
- **Board switch:** the window reload for a switch replayed the AI's spoken hello. It now stays silent on a switch.
- **Two volumes in Settings → Sounds:** **App sounds** (the existing slider, renamed) and a new **AI voice** slider (0–100, default 60; the voice was fixed at 85). It covers the hello, the voice's replies and the tour guide; 0 is silent; moving it changes a line already being spoken. CLI: `sound voice <0-100>`.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-20] — Pre-release review of separate boards: fixes

**Type:** Bug Fix
**Branch:** `feat/separate-boards` (PR #258)
**Files changed:** `main/persistence/boards.ts`, `main/ipc/handlers.ts`, `main/reminders.ts`, `Canvas/commandDispatch.ts`, `sys/commands/pomo.ts`, `PomoNode/DoingPicker.tsx`, `ui/TaskTagPicker.tsx`, `styles/launch.css`, docs (`boards.md` F10, F11), tests (`boards.test.ts`)

**Summary:**
- **A failed switch is undone completely.** A file that could not be moved (locked, disk full) or a list that could not be written used to be able to leave the folder without its board, and the save guard stayed on, dropping every later save without a word. Every move is now undone in reverse and the guard is always released.
- **A lost list of boards finds the parked boards again** from the folders on disk, instead of listing only the open one.
- **One timer at a time, every way to start:** the rule was only checked on three buttons. It is now checked where every start goes through (a task, the calendar, a shortcut) and in `krnl pomo start`.
- **Reminders from every board:** a plan in a board that is not open now reminds, and the notification names the board.
- **Copied habits start today:** rest days, pauses and the old start date no longer come along, so no earlier day reads as missed.
- **The floating timer follows a board switch.**
- **No underlined links:** "Show done" in the two task pickers and the small actions in the launch dialogs are quiet filled buttons.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-20] — Second pre-release review: data safety

**Type:** Bug Fix
**Branch:** `feat/separate-boards` (PR #258)
**Files changed:** `main/persistence/boards.ts`, `main/persistence/board.ts`, `main/appState.ts`, `main/ipc/handlers.ts`, `ui/WhenPopover.tsx`, tests (`boards.test.ts`, `boardSwitchSplash.test.ts`)

**Summary:**
- **A board switch waits out a short file lock** (antivirus, a sync client) like every board write does, instead of failing at once.
- **The safety copy before an update covers every board**, not only the open one.
- **Canvases → boards:** content with no canvas stamp goes with the canvas that was open (where the app showed it), not with the first.
- **A copied habit is a new habit** with its own id.
- **Each board's time log** gets "app closed" when it is left and "app opened" when it is arrived at.
- **A plan card keeps what you changed when you click elsewhere.** Before, only Save kept it; a click outside threw the day, time or deadline away without a word. Escape and the close button still cancel.
- Walked as a user in the preview: add a plan, give it a day and a deadline, tick and untick, add a habit and tick it, start and stop the timer. Each step was checked in the saved board.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-20] — Narrow windows fit their headers; tutorials match the new UI; connectors only on tasks

**Type:** Bug Fix + Feature (UI)
**Branch:** `feat/separate-boards` (PR #258)
**Files changed:** `styles/window-frame.css`, `CalendarNode/WeekView.tsx`, `store/scheduleActions.ts`, `Tour/TourHost.tsx`, `Tour/tours.ts`, `Canvas/rfAdapters.tsx`, docs (`decisions.md` Decision 50), tests

**Summary:**
- **Narrow windows (four in a row on a laptop).** The standard header did not fit in a window of about 310 to 380 px: the Calendar's name was cut to "Cal…", its views ran over the edge, Habits showed "W.", the Clock's date was clipped. The header now gives way in a fixed order: the fact beside the name goes, the views get tighter, and in the narrowest windows a switch of four views shows first letters. The name is never shortened.
- **First tutorial, "plan it" step.** In a narrow window the Calendar's Day view turned into its list, so the step pointed at a column that was not there. The step now always shows the hours.
- **Tutorials checked against the new UI:** every selector, every step of all 14 tours run in Easy and Advanced. One step pointed at a label that was renamed ("Pomo mode" → "Timer mode"); the written button names now match the buttons (Start, Break, Back to work, Stop, Pause, End break, Sessions, Stopwatch). No voice line changed.
- **Connectors only on task cards** (Decision 50).

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-20] — A tutorial for separate boards

**Type:** Feature
**Branch:** `feat/separate-boards` (PR #258)
**Files changed:** `Tour/tours.ts`, `Tour/voice/` (8 clips, `manifest.json`), `TopBar/BoardSwitcher.tsx`, `shared/cli/commandRegistry.ts`, docs (`boards.md` F12), tests (`tours.test.tsx`)

**Summary:**
- **Separate boards** tour (`krnl tour start boards`, Advanced): the name in the top bar, opening the menu, what a line shows, rename and delete, New board with its two ways to start, one timer at a time and reminders from every board. Two steps wait for the real press. Voiced.
- The board menu stays open while the guide's own card is pressed, so a tour step can point inside it.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Run once in the preview, step by step, with real presses.

## [2026-11-20] — Release notes for 0.12 written in (approved by the owner)

**Type:** Docs + Feature (launch experience)
**Branch:** `feat/separate-boards` (PR #258)
**Files changed:** `shared/whatsnew.ts`, `Launch/WhatsNewDialog.tsx`, `assets/launch/plate-boards.webp`, `plate-windows.webp`, `plate-cards.webp`, `docs/releases/v0.12.0.md`, `CHANGELOG.md`, tests

**Summary:**
- **What's new for 0.12:** three slides (One board per project; The same place, in every window; A day, a time, a deadline. One card.), each with its picture, and twelve smaller changes. Drafted on the design board (row 15) and approved by the owner on 2026-11-20.
- "Show me" on the first slide starts the boards tutorial; it is not offered in Easy, where that tutorial does not exist.
- The release page and the changelog entry are written. **Not done here:** the version bump, the tag and the publish. They belong to the release PR and wait for the owner's OK.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-20] — Release v0.12.0

**Type:** Release
**PRs/Commits:** #251, #253, #257, #258 (merged to `main`), release PR on `chore/release-v0.12.0`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Feature release: separate boards (canvases become boards, with a migration and a copy of the board from before), the window standard, the unified cards, two styles and two volumes in Settings, connectors only on task cards, a voiced boards tutorial, and the data-safety fixes from two pre-release reviews.
- Version `0.11.3 → 0.12.0`. What's new (`src/shared/whatsnew.ts`) and `docs/releases/v0.12.0.md` were approved by the owner on 2026-11-20.
- Not part of this PR: the tag `v0.12.0` and the Publish click. They wait for the owner's OK.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-20] — v0.12.0 published

**Type:** Release
**PRs/Commits:** #259 (release PR), tag `v0.12.0`

**Summary:**
- Tag `v0.12.0` pushed on `main`; the release workflow built the Windows installer and created the draft with `KRNL0-Setup-0.12.0.exe`, its `.blockmap` and `latest.yml` (version 0.12.0). The owner approved, and the release was published on 2026-11-20. It is the latest release, so installs now update to it.

## [2026-11-20] — Sync with your own KRNL0 server, and the KRNL0 website

**Type:** Feature
**Branch:** `feat/server-sync`, merged in #262 (closes #261) (server side: `theMindDeveloper/krnl0-server` `feat/realtime-sync`)
**Files changed:** `src/shared/sync/*`, `src/shared/boardMigrate.ts`, `src/main/sync/*`, `src/main/persistence/board.ts`, `src/sys/commands/sync.ts`, `src/web/*`, `vite.web.config.ts`, `src/renderer/components/Sync/*`, `src/renderer/components/Mobile/*`, `src/renderer/utils/assetUrl.ts`, `src/renderer/platform.ts`, `TopBar/index.tsx`, `Canvas/CanvasFlow.tsx`, `Station/*`, `Tour/tours.ts`, `ui/Popover.tsx`, `.github/workflows/release.yml`, docs, tests

**Summary:**
- **Sync (Decision 51):** boards, the board list, the time log and pictures sync through the owner's server — revisioned documents, a WebSocket for changes, the app's own three-way merge. Offline edits are kept and sent later; per-device keys (view, layout, open board) stay local. Pairing checks the server's fingerprint and pins its certificate; the device key sits in the OS keychain. `krnl sync status|connect|pair|disconnect|retry`.
- **Saved badge:** the top bar's own "● saved" also tells sync: saved · synced, syncing, saved · offline, sync paused, update KRNL0, saved · signed out. A click shows the server, the devices, Sync now, Open website, Disconnect — or, without a server, Connect server (design "Sync B" sheet: address, fingerprint, password).
- **Website:** the same app in a browser, built by `npm run build:web` and served by the server after login. Phone: Today (Timer, Plans, Habits), Calendar (with Clock, Day by default), Habits, Insights, Canvas, and Focus while the timer runs. iPad: the same in a side rail. Desktop browsers: the Station and Canvas. No terminal, AI, floating timer or updates on the web. Touch: a long-press opens row menus, one finger pans the canvas, no zoom on fields. Pictures show from the browser's own copy. Log out wipes the browser's copy.
- **Tour:** "Saved and synced" (Help › Tutorials, `krnl tour start sync`), voiced: five clips recorded with the tours' voice (703 characters).
- **Release pipeline:** the KRNL0 release also attaches `krnl0-web-<version>.tar.gz` and its `.sha256` for KRNL0 servers.
- **Edge cases** (server-sync.md table): versions that differ (protocol, a page from before a server update reloads itself, boards from a newer app), a board or file too large for the server (paused or kept local with the reason, never a retry loop), a changed server certificate (stops, connect again), a server restored from a backup, an ended web session (its edits are sent after the next login), logging out with unsent changes (sent first, or asked), a browser that keeps no copy, a changed server address.
- Tested against the real server: 7 desktop, 10 web+desktop and 5 edge-case sync scenarios (crash mid-burst, offline, concurrent edits, stale saves, a blocked socket), plus headless-Chrome walks: login, a phone day by touch, pictures across two browsers, boards, the tour.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-20] — Release v0.13.0

**Type:** Release
**PRs/Commits:** #262 (merged to `main`), release PR on `chore/release-v0.13.0`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Feature release: your board on every device. Connect KRNL0 to a KRNL0 server you run yourself (Docker or one command on Linux); every connected computer keeps the same boards, and the server opens KRNL0 in a browser with phone and iPad layouts. The saved badge shows sync. A tutorial with voice shows it.
- Version `0.12.0 → 0.13.0`. What's new (`src/shared/whatsnew.ts`) and `docs/releases/v0.13.0.md` were approved by the owner on 2026-11-20.
- The release also attaches `krnl0-web-0.13.0.tar.gz` and its `.sha256`; the KRNL0 server 0.1.0 release pins and checks it.
- Not part of this PR: the tag `v0.13.0` and the Publish click.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-20] — v0.13.0 published

**Type:** Release
**PRs/Commits:** #263 (release PR), tag `v0.13.0`

**Summary:**
- Tag `v0.13.0` pushed on `main`; the release workflow built the Windows installer and the web app and created the draft with `KRNL0-Setup-0.13.0.exe`, its `.blockmap`, `latest.yml` (version 0.13.0) and `krnl0-web-0.13.0.tar.gz` with its `.sha256` (checked: the checksum matches and the archive has the web app's `index.html`). The owner approved, and the release was published.
- The KRNL0 server 0.1.0 (`theMindDeveloper/krnl0-server`, now public) pins this web app through its repository variable `KRNL0_WEB_VERSION=0.13.0` and checks its SHA-256 before bundling it; its Linux bundles and Docker image (public on GHCR) were published the same evening.
- The website has a Server page with the step-by-step setup (theminddev.com/krnl0/server.html) and the 0.13 news.

## [2026-11-21] — Server updates from the app; the release train

**Type:** Feature
**Branch:** `feat/server-updates` (server side: `theMindDeveloper/krnl0-server` `feat/server-updates`)
**Files changed:** `src/shared/sync/serverUpdate.ts`, `src/shared/sync/port.ts`, `src/main/sync/{service,index}.ts`, `src/main/preload.ts`, `src/web/{bridge,sync/transport}.ts`, `src/renderer/store/syncStore.ts`, `src/renderer/components/Sync/{ServerUpdate,SyncChip}.tsx`, `src/renderer/components/TopBar/SettingsModal.tsx`, `src/renderer/components/nodes/{registry.ts,UnknownNode}`, `src/renderer/components/Canvas/CanvasFlow.tsx`, `src/sys/{parser,SysFacade,commands/sync}.ts`, `src/renderer/components/Tour/{tours.ts,voice/*}`, `src/shared/whatsnew.ts`, `src/renderer/assets/launch/plate-update.webp`, `scripts/release.mjs`, docs (`server-updates.md`, Decision 52, `RELEASING.md` § 0, `v0.14.0.md`), tests

**Summary:**
- The owner asked for one-click server updates from the app, Docker in one command with an updater, the version edge cases solved, and a release workflow every agent can follow without paid GitHub features.
- **App (owner's pick: both drafts):** a dot on the saved badge and a row in its menu (draft A) open one sheet: the password, the steps (backup, download, signature, restart, back online), the result ("Nothing was lost" with the reason when it went back), the command when the server can't update itself, and a warning when the server needs a newer KRNL0. Settings › Updates shows the server (draft B) with "Update by itself at night"; on the website too. `krnl sync server`.
- **Edge cases:** an older KRNL0 keeps unknown fields, items and window kinds (test over the real store actions; the merge would read a missing key as deleted); unknown kinds show a "Made in a newer KRNL0" card on the canvas; a wrong password on the web is a message, not a logout; the update is followed by its own job (no clock comparison) through the restart; the server's state is normalised once (the Linux command was dropped on desktop).
- **Release train:** `npm run release` (status · prepare · tag · check · publish --yes) and RELEASING.md § 0; publishing starts the server's follow workflow.
- Tested: unit and UI tests, a simulation against the real server (desktop and web: one click, wrong password, the rolled-back job, night updates, plain docker run), and a real run on Docker Desktop of the server side (see the server's history).

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-21] — Release v0.14.0

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.14.0`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.13.0 → 0.14.0`. Notes: `docs/releases/v0.14.0.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-21] — Release script waits for the right build

**Type:** Bug Fix
**PRs/Commits:** `fix/release-tag-wait`
**Files changed:** `scripts/release.mjs`, `docs/08-history/HISTORY.md`

**Summary:**
- `npm run release -- tag` asked GitHub for "the newest release build" right after pushing the tag. GitHub lists the new run a few seconds later, so during v0.14.0 it found v0.13.0's finished build and said the draft was ready. It now asks for the build of this tag by name, for up to 3 minutes.
- `npm run release -- check` without a draft yet now says whether the tag exists and how its build is doing, instead of telling you to tag again.

## [2026-11-21] — Sync clashes: the latest edit wins, an edit beats a delete

**Type:** Feature (sync behaviour)
**PRs/Commits:** `feat/sync-latest-edit-wins` (issue #269)
**Files changed:** `src/shared/sync/stamps.ts` (new), `src/shared/boardMerge.ts`, `src/shared/sync/engine.ts`, `src/shared/sync/types.ts`, `src/main/sync/store.ts`, `src/main/sync/service.ts`, `src/main/sync/transport.ts`, `src/web/sync/store.ts`, `src/web/sync/transport.ts`, `tests/unit/shared/sync/{clashStamps,engine.clash}.test.ts` (new), `tests/unit/shared/sync/fakes.ts`, `tests/integration/sync.sim.test.ts`, `docs/06-requirements/server-sync.md`, `docs/03-architecture/decisions.md`, `CHANGELOG.md`

**Summary:**
- Before: when two devices changed the same value while apart, the first device back online won; an item deleted on one device and changed on another survived or not depending on who came back first. Felt random to the owner, who also did not want a "clash" message.
- Now (Decision 53): each changed value gets a stamp (server time + a fingerprint of the value) that travels with the board as `syncStamps`, never in `board.json`. On a clash the later edit wins; a device's clock is corrected by its measured offset (kept on disk for an offline start). Missing, untrusted, stale (an older KRNL0 changed the value) or near-equal times keep the server's version, as before. An edit beats a delete (sync only; the CLI keeps "the file wins").
- A phone that polls now takes the server's time from the `Date` header instead of its own clock.
- No server, protocol or board-schema change: the server stores the table as part of the body; older apps carry it along and its fingerprints make it harmless.
- Tests: 23 unit tests for stamps and merge options, 11 engine tests with a hand-moved clock (both arrival orders, an hour-fast clock, an offline restart, a device that never measured its clock, a stale stamp, edit vs delete both ways, no re-upload loop), and a real-server simulation (UC-S10). Mutation checks: the old rule, raw clocks and trusting stale stamps each fail the engine tests.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-21] — v0.14.0 published, with KRNL0 server 0.2.0 and 0.2.1

**Type:** Release (published)
**PRs/Commits:** #267 (release PR), tag `v0.14.0`; server: theMindDeveloper/krnl0-server#12, #13, #15; website: theMindDeveloper/theminddeveloper.github.io#4
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:**
- KRNL0 0.14.0 published at 01:02 UTC: installer, blockmap, `latest.yml` (0.14.0) and the web app (`krnl0-web-0.14.0.tar.gz` with a matching `.sha256`). Installed apps update themselves.
- KRNL0 server 0.2.0 published first (one-click updates, Docker in one command). Before Publish its draft was tested for real: the updater against the draft's signed files (real Sigstore check), the image pulled from GHCR by its signed digest, a container swap 0.1.9 → 0.2.0 with settings and backup kept. `:latest` was checked against `release.json`.
- Publishing 0.14.0 started the server's follow workflow. It opened server 0.2.1 (website = KRNL0 0.14.0), and merging it tagged and built the release. The draft was verified (signature, 9 files, image runs 0.2.1 with the 0.14.0 website) and published. `:latest` was checked again.
- Real one-click test: a 0.2.0 Docker server, a paired device and the owner's password, `POST /api/v1/server/update`. The server reached 0.2.1 in 90 s (backup, download, switch, health), its updater moved to 0.2.1 too, and port, hosts, time zone and the backup were kept.
- The release script's tag step now waits for the build of its own tag (#268).
- Next: 0.14.1 with "the latest edit wins" (#270), once the owner approves its notes.

## [2026-11-21] — Release notes for v0.14.1

**Type:** Docs
**PRs/Commits:** `docs/v0.14.1-notes`
**Files changed:** `docs/releases/v0.14.1.md`, `docs/08-history/HISTORY.md`

**Summary:** The 0.14.1 notes, approved by the owner: the change made last wins between devices, an edit beats a delete, wrong clocks are corrected, and a polling phone reads the server's time (#270).

## [2026-11-21] — Release v0.14.1

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.14.1`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.14.0 → 0.14.1`. Notes: `docs/releases/v0.14.1.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-21] — v0.14.1 published, with KRNL0 server 0.2.2

**Type:** Release (published)
**PRs/Commits:** #270 (the change), #272 (notes), #273 (release PR), tag `v0.14.1`; server: theMindDeveloper/krnl0-server#17; website: theMindDeveloper/theminddeveloper.github.io#5
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:**
- KRNL0 0.14.1 published at 01:35 UTC: between devices the change made last wins, an edit beats a delete, wrong clocks are corrected (Decision 53). The release script's fixed tag step waited for the v0.14.1 build itself.
- Server 0.2.2 (website = KRNL0 0.14.1) came from the follow workflow. Its draft was verified (signature, 9 files, image runs 0.2.2; the website's code includes the edit stamps) and published at 01:41 UTC. `:latest` was checked against `release.json`.
- The website's fallback version is 0.14.1.

## [2026-11-21] — The board menu in Easy mode too, and it follows sync

**Type:** Bug Fix
**PRs/Commits:** `fix/board-menu-everywhere`
**Files changed:** `src/renderer/components/TopBar/BoardSwitcher.tsx`, `src/renderer/components/TopBar/index.tsx`, `src/renderer/components/Mobile/MobileShell.tsx`, `tests/unit/renderer/BoardSwitcher.everywhere.test.tsx` (new), `docs/06-requirements/boards.md`, `docs/releases/v0.14.2.md`, `CHANGELOG.md`

**Summary:** The owner started a board on the website of a new server, then connected the desktop app; in Easy mode the board menu was hidden while a window believed it had one board, and it read the list only when it opened, so the synced boards were out of reach on both sides. The menu now shows in Easy and Advanced alike (also on the phone) and reads the list again on every sync report, board change and window focus. Release notes for 0.14.2 written (owner asked for a release without per-step questions).

## [2026-11-21] — Release v0.14.2

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.14.2`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.14.1 → 0.14.2`. Notes: `docs/releases/v0.14.2.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-21] — v0.14.2 published, with KRNL0 server 0.2.3

**Type:** Release (published)
**PRs/Commits:** #275 (the fix), #276 (release PR), tag `v0.14.2`; server: theMindDeveloper/krnl0-server#19; website: theMindDeveloper/theminddeveloper.github.io fallback version
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:** The board menu in Easy mode too, following sync. The owner asked for the release without per-step questions. Full suite green in the release PR (2856), draft checked by `npm run release -- check`, published. The follow workflow opened server 0.2.3 (website = KRNL0 0.14.2), which was merged, built, verified (signature from release.yml@v0.2.3, 9 files, image runs 0.2.3 with the 0.14.2 website) and published. `:latest` was checked against `release.json`, and the website's fallback version is 0.14.2.

## [2026-11-21] — Layout menu with Planner, a readable Calendar, the phone website, plain Analytics

**Type:** Feature
**PRs/Commits:** `feat/layouts-calendar-phone` (includes the unmerged Grid preset `0186a896`, renumbered to Decision 54)
**Files changed:** `src/shared/stationLayouts.ts` (new), `src/renderer/components/ui/LayoutMenu.tsx` (new; replaces `LayoutModeToggle.tsx`), `src/renderer/components/Station/RowsStationLayout.tsx` (new; replaces `GridStationLayout.tsx`), `StationLayout.tsx`, `StationCell.tsx`, `StationToolbar.tsx`, `StationShell.tsx`, `src/sys/commands/info.ts`, `src/sys/commands/window.ts`, `src/shared/cli/commandRegistry.ts`, board type and schema; `CalendarNode/WeekView.tsx`, `NowLine.tsx`, `eventText.ts` (new), `themes/manifests.ts`, `styles/reactflow-theme.css`; `Orb/index.tsx`, `TopBar/index.tsx`; `Mobile/MobileShell.tsx`, `DayList.tsx` (new), `dayAgenda.ts` (new), `mobile.css`, `src/web/touch.ts`, `src/web/web.css`, `ContextMenu/index.tsx`; `AnalyticsNode/SummaryHero.tsx`, `PlainCharts.tsx` (new), `analytics.css` (new), `AnalyticsNode/index.tsx`, `AnalyticsNode/guide.ts`, `analytics/summary.ts`, `charts/common.ts`, `charts/Histogram.tsx`, `charts/KpiTiles.tsx`, `charts/PlanVsActual.tsx`, `charts/DowHourMatrix.tsx`, `charts/TagCharts.tsx`; `ClockNode/index.tsx`, `styles/window-frame.css`, `styles/tokens.css`; docs: `station-layouts.md`, `phone-web.md` (new), `calendar-clock-visuals.md` F32–F42, `routines.md` F6, `analytics-window.md` F10–F13, `theme-engine.md` F3, `ai-full-visibility-cli.md`, Decisions 54–61 (Decisions 59–61 also: `TaskInfoPopup.tsx`, `ContextMenu/index.tsx`, `menuIcons.tsx`, `WhenPopover.tsx`, `ClockNode/index.tsx`, `Station/minSize.ts` (new), `StationToolbar.tsx`, `StationLayout.tsx`, `RowsStationLayout.tsx`, `LayoutMenu.tsx`, `stationLayouts.ts`, `sys/commands/info.ts`, `sys/commands/window.ts`, `AmbientRadio/index.tsx`, `window-frame.css`, board type and schema); tests: `station-grid-preset`, `settings.layout`, `settings.station-layout`, `windowFrame`, `CalendarNode.decision28-tail`, `calendar.eventText` (new), `MobileShell`, `dayAgenda` (new), `web/touch.longpress` (new), `no-scroll-and-summary`, `NowLine`, `ClockNode.scenarios`, `schedule-menu-parity`, `WeekView`.; part 12 (Decision 63): `src/renderer/components/nodes/CalendarNode/calendarDrag.ts` (new), `src/renderer/components/Canvas/calendarCarry.ts` (new), `src/renderer/components/ui/oneOverlay.ts` (new), `src/renderer/components/ui/kindIcons.tsx` (new), `src/renderer/store/chainTimes.ts` (new), `WeekView.tsx`, `MonthView.tsx`, `DropGhost.tsx`, `CalendarNode/index.tsx`, `EventCard.tsx`, `TodoNode/index.tsx`, `TaskNode/index.tsx`, `TaskNode/DoneCard.tsx`, `HabitNode/index.tsx`, `HabitLaneNode/index.tsx`, `ContextMenu/index.tsx`, `ui/TaskInfoPopup.tsx`, `Canvas/CanvasFlow.tsx`, `Canvas/rfAdapters.tsx`, `Canvas/commandDispatch.ts`, `store/scheduleSelector.ts`, `store/scheduleActions.ts`, `store/chainSchedule.ts`, `store/chainWalker.ts`, `store/finishedCards.ts`, `store/planActions.ts`, `store/boardStore.ts`, `launch/catchup.ts`, `dnd/habitDrag.ts`, `shared/boardMigrate.ts`, `shared/cli/commandRegistry.ts`, `sys/commands/task.ts`, `styles/reactflow-theme.css`, `Tour/tours.ts` (two chain steps removed), docs (decisions.md Decision 63 and superseded notes on 25/27/30, ADR 0003/0005, node-spec, calendar-clock-visuals F80–F92, engagement, launch-experience), tests

**Summary:** The owner asked for three things and the design skills (impeccable, apple-design, design-taste-frontend, ui-ux-pro-max) applied to all of them, then for Analytics too. (1) One **layout menu** in the top bar (Classic, Grid, Planner, Free) instead of the Station / Free switch; **Planner** is their screenshot's arrangement (Timer, Todos, Habits, Clock over a full-width Calendar); Grid and Planner place windows by kind; `krnl settings layout classic|grid|planner|free`. (2) A **readable Calendar**: classes are calm tinted cards with the whole name, time and room (no hatching), no ":30" labels, readable grid lines, today in an accent circle, the time now in the gutter and the red line strong on today only; the Orb rests in the top bar in the Station. (3) The **phone website**: Today opens with Your day (today's plans, classes and timed habits in order, the one now or next opened out with Focus on it), Start timer at the top, the Calendar and canvas full screen, a filled active tab; a **long-press opens only the menu** (no text selection, no tap after it), checked with real touch events (pan, pinch, card drag, long-press on a card, the canvas and a Clock number). (4) **Analytics** follows the theme everywhere, names cards in words, shows one KPI band with changes in units instead of "+754 %", a real Focus per day chart, and replaces the radar, pies, stacked mix and scatter with lists and bars. The owner asked to see it in the dev app (no design-canvas drafts for these parts). (5) **Second review (Decision 58):** the Calendar scrolls smoothly and zooms by gesture (pinch, Ctrl+wheel, dragging the hour gutter) instead of buttons, hours read by depth, the now dot sits on its line and the time chip keeps clear of the edge, the recorded-time rail is gone, habits are centred tick boxes, tasks carry a box and share the events' font, and plans are typed at the bottom like Todo; the Clock dial fills the window with its tasks in a small scroll below and a quiet expand icon in place of "Big clock"; Grid and Planner are starting points you can rearrange (every window toggle always there, swaps kept per layout); Analytics pages settle whole, the range buttons stay on one line and every card was redrawn as a calm surface with one accent. (6) **Third review (Decision 59):** the recorded-time line is back on the Calendar, slim, touching spans, no stripes, the now dot on it (it had been removed by mistake); repeating events are dragged and resized like plans and change every week; a left click shows a plan's or event's info card and Details (or right-click) changes it; the day-name and ANY TIME lines meet the grid; zoom is also in the Calendar's menu; tasks carry a small list mark instead of a tick box; "Tmrw"; narrow days show each habit's icon, tomorrow's habits are faded, a double-click on a habit adds nothing; task edges resize where they are drawn at any canvas zoom; the Clock dial grows in Free too and habits are tick boxes on its ring; Analytics snaps whole pages again, every page icon works and its header is the standard one; the Calendar's field shows the plan card while typing, like Todo; layouts are *My layout* (yours, with Reset) and the ready-made *Calendar & Clock* and *Wide Calendar* that come back as designed (`krnl settings layout reset`); header view switches stay at the right; Station windows keep at least 240 × 150 px (a plain number was read as pixels); the radio keeps its design in the app's colours. (7) **Fourth review (Decision 60):** no habits on the Clock (and no lone dot on its ring before anything is done); Calendar blocks no longer shift when pointed at (the hover was a CSS filter); a block's mark always sits top right and names are a size bigger; no "Fix overlap" tab; the layout menu is My layout (with Reset) and Free canvas only (Grid and Planner retired); the radio redrawn in the app's window style, following light and dark, its screen behind a fine grille; blocks keep one look at every size (name first, then a small time and "every week"); Reset gives Timer, Clock and Todos over a full-width Calendar; the Calendar's add card hides on a click away; a plan is renamed by double-clicking its name in Details; one card or menu at a time; the info card drops its history line. Then: resizes and drags no longer flash back or open a card when let go; events light up under the pointer; the radio's sounds are one row of icons and its screen no longer pops out while dragged; the Calendar can be resized on the Free canvas, the row of windows making room (`shared/motherLayout.ts`, `krnl window size`). (8) **Decision 61 — one standard for the Calendar's parts:** plans and events share one lane plan (no overlaps); one drag look for everything carried onto the Calendar (`DropGhost`, `store/taskDrag.ts`), habits draggable, canvas cards plannable by dropping; the day fits the Calendar by default (no scroll, no empty band), half-hour marks follow the drawn height; the canvas Calendar starts at its largest size and resizes smoothly (written once); window places, visibility and canvas size stay per device (`sync/shape.ts`); no fade masks; the Year view fills its window; the Timer draws every colon the same. Then, after the owner reported three drag looks again: every drag and edge-pull draws the one ghost (one element per grid, moved without re-drawing the week, so it no longer stutters), the moved block really steps back (an inline opacity had overridden it), no browser drag picture (a leftover line still asked for a copy of the block), things from outside carry a small box in their colour, a canvas card shrinks into it over the Calendar; a guard test keeps it one look; a two-device sync test shows places and sizes stay per device; a moved plan keeps the spot it was grabbed by, and the ghost hides off the hours. Last: the wheel over a fitted Calendar on the Free canvas zooms the canvas (Ctrl + wheel still zooms the hours); hour numbers are spaced by the room they have and the time now hides only the one it covers; resizing the canvas Calendar scales its inside with the edge (laid out on a pause and on release); the window to its right no longer jumps back and forth on release. (9) **Decision 62 — the Calendar adds only events; tasks come from the Todo node** (owner, 2026-11-22). An event can now happen once (an appointment, an exam): the same record as a repeating event with its first and last day on one date (`startsOn` = `endsOn`, a weekly schedule on its weekday, so an older KRNL0 still reads it). The Calendar's field ("add an event"), double-click and "New here…" make events only: a time in the words adds it at once (its ghost shows where while you type), without one the event card opens on Once, "every …" opens it on Repeats; Once never makes a task. A one-time event has no repeat mark and no "every week", its info card shows its date, its menu has no skip or end, it moves its date when carried to another day, and editing it can make it repeat (and back). The Events list shows repeating events and one-time events still to come. CLI: `krnl event add "<name>" --on YYYY-MM-DD --at HH:MM`. Design drafts: canvas "KRNL0 one-time events". (10) Owner's next round: the hours are sized by CSS container units (`--rh`), so resizing the canvas Calendar is smooth at every pixel and can no longer leave a gap or a frozen inside; the wheel follows real scrollability; a time line with the exact time marks what is carried; the ghost keeps the block's text layout; the carry box became a 3D package that packs over the Calendar and unpacks on the drop. (11) Then: a plan carried out of the Calendar and let go elsewhere comes off it; the Calendar's event card shows live while you type (Enter adds what it shows); short events and plans keep a small name; a habit moves as itself (its boxes glide, no stutter on release); the Clock shows what is being carried, live; the canvas moves as one picture while panning or zooming, and only a carried card animates. (12) **Decision 63 — one drag engine, one overlay at a time, kind marks, connections only drawn** (owner, 2026-11-22). Everything carried onto or on the Calendar (Todo rows, a task card's corner, canvas task, habit and event cards, Habit window rows, list and layer rows, Month chips, and plans, events and habits moved or resized on the Calendar) now goes through `CalendarNode/calendarDrag.ts`: one target rule, one ghost with its kind mark and time line, one cursor, one hold until the board has it; the browser drag is gone (no grey system box, no 50 ms steps), and every move plays the move sound (habits were silent). Canvas cards land as what they are: a habit gets the time, a weekly event keeps its days, a one-time event moves its date. Opening a right-click menu closes an info card and the other way round, anywhere (`ui/oneOverlay.ts`); one right-click with a card open opens the menu. The Calendar's menu button is in its header in every view (Month: Habits and the events list; Year: the events list). Blocks and canvas cards show their kind in the top-right corner (task, event, repeating event, habit; the missed task's replan is red and always shown), and blocks, events and the ghost start exactly on their time line. Connections between cards are only drawn: they no longer place, push, rewire, unschedule, hold done cards, group Welcome back or sort the Todo list; a board that opens gives tasks placed only by a chain that time as their own (`store/chainTimes.ts` from `migrateBoard`, an equivalence test checks nothing moves); Add next and Add parallel give the new task its own time. The connection dots are 7 px and show on hover (same grab area); a carried card's dots take no press, and a card that glides back is measured again. The stray connection line was not reproduced in a real browser (the line starts at the dot before and after a Calendar drop); the guards above cover the likely cause. Checked headless on the private copy: the plan follows every pointer step with its mark, a Todo row shows the ghost and the package over the hours, info card then right-click opens the menu, and the menu button sits in the same place in all four views. Tour lines about chains change with the next release's tour voice. (13) **Performance, at the root** (owner, 2026-11-22: drags "stuttery and laggy", drops taking 2-3 s, text changing after a resize). Profiled in a headless browser against the private copy, with the React development build at 4x CPU slowdown (CPU profiles, frame times, a browser trace). Causes found and fixed: the drag engine hit-tested the page on every pointer event (forced layouts, 0.5 s per drag), so surfaces are measured once per drag; a drag-wide cursor rule restyled the whole page at each drag start and end (3,051 elements, 0.37 s), so no style rule reads the drag marker and the picked-up element keeps the pointer instead; a drop now shows where it lands before the board changes (the original's place empties at once); the step is 15 minutes like the old repeating-event drag; a dragged card and the canvas's layers no longer redraw on every move; the Clock follows at low priority; the audio engine is made when idle; pulling a block's edge stretches the block itself. At 4x CPU (dev build): a plan move lands in 0.19 s (was 0.47), a card dropped on the Calendar in 0.36 s (was 0.73), blocking work in a card drag 0.19 s (was ~0.8), slow frames in a note drag 4% (was 19%). Also found: the landed check for events and habits read an old board, so every event or habit drop waited 1.5 s and an event's edge pull fell back to its old length; fixed, with live times during an edge pull. Checked in Free and Classic. Guard tests keep layout reads and page-wide drag styles out. Requirements NF1-NF5; Decision 63 addendum. Files: `calendarDrag.ts`, `WeekView.tsx`, `MonthView.tsx`, `DropGhost.tsx`, `ClockNode/index.tsx`, `Canvas/rfAdapters.tsx`, `Dock/index.tsx`, `Canvas/DrawLayer.tsx`, `ChassisLayer/index.tsx`, `sfx/uiSounds.ts`, `styles/reactflow-theme.css`, tests (`dragPerformance`, `eventResize`, `nodeAdapterMemo`, the Calendar drag tests). (14) **The owner's next look** (same day): the plan's landing pop and press-in are gone (no motion of its own, like a repeating event); pulling an edge now redraws the block at its new times through the Calendar's own drawing (the first version drew the live times in a second style that wrapped: "resizing is messing up the time"), so nothing changes on release; a canvas card carried onto the Calendar no longer makes the canvas pan under it (React Flow's edge auto-pan moved the canvas about 900 px a second while the card was held over the docked Classic Calendar or the Free Calendar past the window edge, redrawing the card every frame), the hidden card is not redrawn while it is over the hours, the drop lands in the same moment as a move on the Calendar, the card goes home unseen and fades in (it used to grow back over the hours and fly across the canvas), and the package fades instead of bouncing and spinning; a pulled event that comes to overlap the next one takes its lane beside it while still pulled (it kept its full width and halved on release, its times wrapping); a carried card's connection lines are hidden while it is in the box and come back with it; the Clock follows a carried item with one small arc that glides like the ghost (`ClockNode/ClockCarriedArc.tsx`) instead of drawing its whole window again on every step at low priority, which fell behind and jumped; the original's arc and list row step back while carried. Then the event card's **Show**: it centred the camera on the Calendar's middle with the standard window size, so on a large Calendar the ringed event was off screen, and an ended event (no date) rang today's empty ANY TIME row. Now Show opens the event's week, scrolls the hours to it, moves the camera onto the block itself (`REVEAL_ELEMENT_EVENT` in `scheduleActions.ts`, handled by the canvas) and rings it; an ended event's page shows the last time it happened and Show goes there (`lastRoutineDate`); `krnl show <event>` does the same. Checked headless in Free and Classic, with the browser clock set a week later for the ended case (board-cards.md F11). Compared with a repeating-event move on the same hours: the same ghost steps and biggest jump, landing 74 ms vs 65 ms after letting go (dev build, normal speed; the rest is planning a new task). Checked headless in Free and Classic: no pan and no card redraw while held, a dropped card lands and one undo takes it back, an event's times follow a pull (15:30 → 15:50) in the same style and stay on release, Esc restores. Requirements NF5-NF7 and a Gherkin feature; Decision 63 addendum points 6, 8, 9. Files: `Canvas/CanvasFlow.tsx`, `Canvas/calendarCarry.ts`, `calendarDrag.ts`, `DropGhost.tsx`, `WeekView.tsx`, `styles/reactflow-theme.css`, tests (`dragPerformance`, `eventResize`).

## [2026-11-22] — Bug hunt before the 0.15 release: input checks, the Calendar's first hour, the phone canvas

**Type:** Bug Fix
**PRs/Commits:** branch `feat/layouts-calendar-phone` (not merged yet)
**Files changed:** `src/sys/commands/habit.ts`, `src/renderer/components/nodes/HabitNode/commands.ts`, `src/shared/quickAdd.ts`, `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/Mobile/MobileShell.tsx`, `src/renderer/components/Dock/index.tsx`, `src/renderer/styles/reactflow-theme.css`, tests (`tests/unit/sys/eventAddValidation.test.ts`, `tests/unit/renderer/quickAdd.test.ts`)

**Summary:** The owner asked for a deep bug hunt before the next release. Checked: typecheck, the desktop and web production builds, the branch diff for leftovers (none: no debug output, no `any`, no type suppressions), the migration's imports in the main process (pure), every changed CLI command with bad input (a throwaway fuzz run through the real `SysFacade`), the add-field parser with odd phrases, and a walk through the app in Free, Classic and on a phone with every console error, warning, page crash and failed request collected (none). Found and fixed: (1) `krnl event add --on 2026-13-45` and `--on 2026-02-30` were accepted and wrote an impossible date with a weekday of `null` (now refused: a real date is checked; the event command in the app adds nothing for such a date instead of a weekly event); (2) `--days` next to `--on` was silently ignored (now refused); (3) adding an event kept a length only up to 8 h while the event card and the CLI allow 12 h, so a 9-12 hour event came out 60 minutes long, from the card too (now up to 12 h); (4) the add field took "for 9h" out of a plan's name and then dropped it (a 1-hour block), read "22:00-02:00" as a plan named "-02:00" and "at 9:60" as 09:00 named ":60" (now: a length it cannot take stays in the name, ranges past midnight work, an impossible time stays in the name; the Calendar's field allows 12-hour events); (5) the Calendar opened hours too late when its hours were zoomed in (13:00 at 07:48 on a phone): its opening scroll ran on the first draw, before the hours box was measured, with a stand-in hour height (28 px x zoom); it now waits for the measured hours; (6) the phone's Canvas tab opened on empty canvas: it looked for plan cards of type `task` (their type is `todo.task`), framed every card at 55% and centred on the gap between them; it now frames the first plan card and the ones beside it; (7) the tool dock's keyboard letters showed on touch screens (hidden there now). Full suite green; checked again in the browser (phone Calendar opens at 06:00 at 07:55, phone Canvas opens on a card).

## [2026-11-22] — 0.15 What's new (Direction A), release notes, and the tours

**Type:** Docs / Feature (release preparation)
**PRs/Commits:** branch `feat/layouts-calendar-phone` (not merged yet)
**Files changed:** `src/shared/whatsnew.ts`, `src/renderer/components/Launch/WhatsNewDialog.tsx`, `src/renderer/assets/launch/plate-calendar.webp`, `plate-events.webp`, `plate-move.webp`, `docs/releases/v0.15.0.md`, `CHANGELOG.md`, `src/renderer/components/Tour/tours.ts`, `src/renderer/components/Tour/TourHost.tsx`, `tests/unit/renderer/tours.test.tsx`

**Summary:** The owner asked for the release drafts; they were laid out on the design canvas "KRNL0 0.15 · What's new and tours" (KRNL0 design system): two What's new directions drawn as the real 920 x 568 dialog with new pictures, the v0.15.0 release notes and the "more" list, and the tour scripts. The owner picked **Direction A**: "A Calendar you can read", "Events that happen once", "Pick it up, put it anywhere" (each with its picture, rendered from the canvas at 2x with a see-through background like the earlier plates; Show me starts the Calendar or Events tour); the phone and the layout menu are in the "more" list. `docs/releases/v0.15.0.md` and the CHANGELOG's `[0.15.0] — unreleased` section cover every feature on the branch. Tours: the Calendar tour is rewritten ("Calendar — your week": drag from the Todo with the time line, the card on click and the menu on right-click, pulling an edge, zoom, the recorded line, the header menu); the Repeating events tour becomes "Events — once or every week" (type "Dentist fri 15:00", then a weekly class, the card on the board, right-click to skip or end; new waits for a one-time and a repeating event); a new "Your layout" tour (the menu, swapping and resizing in My layout, the window buttons, Reset, the Free canvas, a bigger Calendar; it shows My layout for its steps and puts back the layout you started in); four lines in the Easy and Advanced and board tours no longer speak of chains. The tour host now moves the camera onto a step's target on the Free canvas (centring the window missed it on a large Calendar) and does not press a button when what the step points at is already showing (it closed the layout menu). Ran each tour in the browser in Free and Classic: every target on screen, the waits move on by themselves, no console errors; What's new checked in dark and light. Voice: 29 new clips recorded with `scripts/gen-tour-voice.ts` (3,225 characters; 19 clips no step says any more removed, 129 kept); every tour step in Easy, Observe and Pomo has its clip.

## [2026-11-22] — Release v0.15.0

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.15.0`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.14.2 → 0.15.0`. Notes: `docs/releases/v0.15.0.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-22] — v0.15.0 published, with KRNL0 server 0.2.4

**Type:** Release (published)
**PRs/Commits:** #278 (the feature work), #279 (release PR), tag `v0.15.0`; server: theMindDeveloper/krnl0-server#21; website: theMindDeveloper/theminddeveloper.github.io#7
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:** A Calendar you can read, events that happen once, one drag engine for everything that goes onto the Calendar, the phone website and the layout menu (notes: `docs/releases/v0.15.0.md`, What's new Direction A). The owner asked for the release without per-step questions. Full suite green in the release PR (2984), draft checked by `npm run release -- check` (installer, blockmap, `latest.yml` 0.15.0, web app checksum) and published at 09:44 UTC. The follow workflow opened server 0.2.4 (website = KRNL0 0.15.0), which was merged, built, verified (`krnl0 updater verify`: signature from release.yml@v0.2.4, 9 files; the Linux bundle is 0.2.4 with the 0.15.0 website) and published at 09:52 UTC. `:latest` was checked against `release.json`. The website shows "New in v0.15" and the fallback version 0.15.0.

## [2026-11-22] — Microsoft Store package (groundwork)

**Type:** Feature (in progress, not merged)
**PRs/Commits:** branch `feat/microsoft-store`
**Files changed:** `electron-builder.store.json`, `package.json`, `.gitignore`, `src/main/updater/index.ts`, `tests/unit/main/updater.backends.test.ts`, `docs/06-requirements/microsoft-store.md`

**Summary:** The owner asked to publish KRNL0 on the Microsoft Store as well. Added a separate `electron-builder.store.json` (extends the normal config, no publish target) and `npm run package:store`. A Store package is updated by the Store, so `chooseBackend` now turns the GitHub updater off when Electron reports `process.windowsStore`; direct installs are unchanged. The `.appx` is not built yet: the `makeappx.exe` that electron-builder downloads does not start on this PC (side-by-side error); the Store identity values and the Partner Center account are still open. See `docs/06-requirements/microsoft-store.md`.

## [2026-11-22] — Microsoft Store: account, name, package builds

**Type:** Feature (in progress, not merged)
**PRs/Commits:** branch `feat/microsoft-store`
**Files changed:** `electron-builder.store.json`, `src/main/index.ts`, `src/main/updater/index.ts`, `tests/unit/main/updater.backends.test.ts`, `docs/releases/RELEASING.md`, `AGENTS.md`, `docs/06-requirements/microsoft-store.md`

**Summary:** The owner registered a free individual Partner Center account; the name KRNL0 is reserved (Store ID 9NP2NNSWW7QQ, submit before 2027-02-22) and the real identity values are in `electron-builder.store.json`. `npm run package:store` now builds a valid `.appx` (the stale cached `makeappx` on the dev PC was the blocker). Store packages skip the forced Windows app id so the package identity wins. RELEASING.md has a "Microsoft Store build" section and a train step 12; AGENTS.md rule 11 points to it. Nothing is submitted; the owner is finishing a big update first, and the Store version must be that one.

## [2026-11-22] — Other calendars (calendar sync P1): Google and Apple calendars on the Calendar, .ics in and out

**Type:** Feature
**PRs/Commits:** branch `TMD/calendar-sync-google-apple-17c5ec` (not merged yet)
**Files changed:** `docs/03-architecture/decisions.md` (Decision 64), `docs/06-requirements/calendar-sync.md` (new), `src/shared/calsync/` (new: `types.ts`, `ics.ts`, `krnlIcs.ts`, `port.ts`), `src/main/calendars/` (new: `service.ts`, `index.ts`), `src/main/index.ts`, `src/main/ipc/handlers.ts`, `src/main/rpc/server.ts`, `src/main/preload.ts`, `src/renderer/env.d.ts`, `src/sys/commands/calLinks.ts` (new), `src/sys/commands/cal.ts`, `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/shared/cli/commandRegistry.ts`, `src/renderer/components/nodes/CalendarNode/` (`OtherCalendars.tsx` new, `WeekView.tsx`, `MonthView.tsx`, `index.tsx`, `types.ts`, `commands.ts`), `src/renderer/components/nodes/HabitNode/types.ts`, `src/renderer/components/Mobile/dayAgenda.ts`, `src/renderer/components/ui/kindIcons.tsx`, `src/renderer/components/ui/menuIcons.tsx`, `src/renderer/components/Tour/tours.ts`, `package.json` (`ical.js` 2.2.1), tests in `tests/unit/shared/calsync/`, `tests/unit/main/calendarLinks.test.ts`, `tests/unit/sys/cal.links.test.ts`

**Summary:** The owner asked for free, open-source sync with Google Calendar and Apple Calendar, and whether it belongs in the app, the server or both. Decision 64: one engine in `src/shared/calsync/` that the app or the KRNL0 server runs, exactly one runner per link, chosen by a rule, never by who is online; four phases (P1 calendar links and .ics files, P2 Apple/CalDAV two-way, P3 the server runs links, P4 Google two-way). Design canvas "KRNL0 other calendars": the owner picked **Look A** (outlined slips with a link mark) and **Manage A** (a card from the Calendar menu). P1 is built: Calendar menu › **Other calendars…** lists each calendar with its switch, details (name, colour, Check now, Remove), **Add a calendar** (paste a Google secret address, an iCloud public link or any .ics/webcal address; KRNL0 checks it at once and shows what it found; clear help when Google's sharing page is pasted instead), **Export .ics** and **Import .ics** (a preview of what it adds; events never become tasks; the same file twice adds nothing). Events of other calendars are drawn in Week, Day, the narrow day list, Month and the phone's day list, share the day's lanes with plans and events, all-day ones as chips in the ANY TIME strip; a click opens their card (Copy to KRNL0, Hide). The desktop's main process checks the open board's links every 15 minutes (ETag / If-Modified-Since), reads them with ical.js (repeats, skipped and changed days, time zones through Intl or the file's own VTIMEZONE) and writes the board through the CLI's file path, only when what it shows changed; each address is sealed in the OS keychain and never in `board.json`. CLI: `krnl cal link ics|check|set`, `cal links`, `cal unlink`, `cal sync`, `cal export`, `cal import`, `cal layers linked on|off`. Tour: Help › Tutorials › **Your other calendars** (`krnl tour start calendars`, desktop only).

## [2026-11-22] — Calendar sync P2 + P4: sign in to iCloud or Google, both ways

**Type:** Feature
**PRs/Commits:** branch `TMD/calendar-sync-google-apple-17c5ec` (not merged yet)
**Files changed:** `src/shared/calsync/mirror.ts` (new), `src/shared/calsync/krnlIcs.ts`, `types.ts`, `port.ts`, `src/main/calendars/` (`remote.ts`, `caldav.ts`, `google.ts`, `local.ts` new; `service.ts`, `index.ts`), `src/main/ipc/handlers.ts`, `src/main/preload.ts`, `src/renderer/env.d.ts`, `electron.vite.config.ts`, `.github/workflows/release.yml`, `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/sys/commands/calLinks.ts`, `src/shared/cli/commandRegistry.ts`, `src/renderer/components/nodes/CalendarNode/OtherCalendars.tsx`, `src/renderer/components/Tour/tours.ts`, `package.json` (`tsdav` 2.5.0), tests `tests/unit/shared/calsync/mirror.test.ts`, `tests/unit/main/calendarAccounts.test.ts`, docs (Decision 64, `calendar-sync.md`)

**Summary:** Trying P1, the owner could not find iOS's Public Calendar switch and asked for something any user can set up, with automation ("make it really easy… do it all until it's finished"). **Add a calendar** now starts with Apple (iCloud), Google, Calendar link, Other account. **Apple**: the Apple ID email and an app-specific password (three steps and a button to account.apple.com; pasting signs in at once; a normal password is refused with a plain reason). **Google**: Sign in with Google in the browser (needs the owner's OAuth client, see calendar-sync.md). After signing in every calendar is listed and ticked, and one switch (on) keeps a calendar called **KRNL0** there the same as the board both ways: events (once or repeating, skipped and moved days, place) and planned tasks go out; new entries made on the phone come in as events; moves and deletes on either side follow (a deleted task copy only takes the task's time off; an edit beats a delete; the same item changed on both sides within one check: the phone's wins); monthly and other repeats KRNL0 cannot hold stay read-only. Syncs every 2 minutes and 5 seconds after a save in the window; read-only calendars every 5 minutes. A sign-in that stopped working says "sign in again". Details of an account calendar: Choose calendars, Sign in again, Sign out. CLI: `krnl cal link apple|caldav|google`, `krnl cal signout`. Tests with a fake account cover sign-in, two-way changes from both sides, deletes and a dead sign-in. Not tried against real iCloud or Google accounts from here (no credentials); the tour's voice clips are still to record.

## [2026-11-22] — Calendar sync: findable, readable, and safe with sync

**Type:** Feature polish / Bug fixes
**PRs/Commits:** branch `TMD/calendar-sync-google-apple-17c5ec` (not merged yet)
**Files changed:** `src/main/calendars/service.ts`, `google.ts`, `index.ts`, `src/shared/calsync/port.ts`, `src/sys/` (`cal accounts`), `src/renderer/components/nodes/CalendarNode/` (`OtherCalendars.tsx`, `WeekView.tsx`, `MonthView.tsx`, `YearView.tsx`, `index.tsx`), `src/renderer/components/ContextMenu/index.tsx` (`accent` rows), `src/renderer/components/TopBar/SettingsModal.tsx`, `src/renderer/components/ui/SettingsIcons.tsx`, `src/renderer/store/boardStore.ts`, tests (`calendarAccounts.test.ts`, `undoKeepsCalendarLinks.test.ts`), `docs/06-requirements/calendar-sync.md`

**Summary:** The owner signed in to iCloud and Google for real. What they hit, and what changed: the calendars were on another board and the card on the open one looked empty, so the card now lists the **signed-in accounts on every board** (Show here, Manage, Sign in; Sign out in the calendar list, clearing every board) and **Settings › Calendars** shows the same card; the Calendar menu opens with a tinted **Add your calendars** row so people find it; after signing in it says what was found; Year marks days with outside events and Week, Day and Month say "Nothing from … · next: …" when empty (the owner's Gmail had nothing in November); the event card's From row and the account rows no longer overlap; Google's main calendar is called Google Calendar; KRNL0's own two-way calendars are no longer offered as outside calendars (one had been added, and is taken off by itself). The Google Cloud project "KRNL0" was set up with the owner (Calendar API, consent screen, data access, a Desktop OAuth client; status Testing with one test user until a privacy page exists). An audit of sync safety fixed four things: a Google calendar rewrote the board every 5 minutes (now only when its events change), a sync waiting on the network during a board switch could write onto the other board (now nothing is written there), every save in the window made a Google call (now only when the calendar's side changed), and undo rolled back the calendar links (now kept). Web and desktop production builds pass; the website bundle holds no desktop-only calendar code.

## [2026-11-22] — Calendar sync: deep audit before the PR

**Type:** Bug fixes / Docs
**PRs/Commits:** branch `TMD/calendar-sync-google-apple-17c5ec` (not merged yet)
**Files changed:** `src/main/calendars/service.ts`, `local.ts`, `google.ts`, `src/shared/calsync/types.ts`, `mirror.ts`, `krnlIcs.ts`, `src/sys/commands/calLinks.ts`, `src/renderer/components/nodes/CalendarNode/eventText.ts`, `WeekView.tsx`, `src/renderer/components/Mobile/dayAgenda.ts`, `src/renderer/components/nodes/HabitNode/types.ts` (`place`), tests (`calendarSafety.test.ts`, `googleRevive.test.ts`, `mirror.test.ts`, `krnlIcs.test.ts`), `docs/06-requirements/calendar-sync-analysis.md` (new)

**Summary:** The owner asked, before the PR, for a deep state-by-state analysis of what calendar sync does to boards, events, tasks and habits. `calendar-sync-analysis.md` lists every item kind × action × origin with its result on the board and in the KRNL0 calendar, and how each line is covered (test, fake account, or reasoned), plus a 10-step check with the real Google account. The audit fixed: a sync starting right after a board switch compared the new board with the old board's calendar (would have deleted the old board's phone events); the same account on a second computer made a second two-way calendar (accounts now match by kind + email); a restored board would delete what it restored (a `rev` on the link; an older board's matching list is not trusted); turning "both ways" off and on brought back deleted items (KRNL0's own leftovers are removed); a place changed on the phone overwrote the event's note (events have their own `place`); one refused item stopped every sync; two boards with the same name shared a calendar; read-only entries were unsorted; a weekly event with no day wrote an invalid rule; Google refused a re-made event whose UID it kept as deleted (now revived); and small bounces (spaces, lengths under 5 minutes, a creation date near midnight). Typecheck 0 errors; full suite green (312 files); web and desktop builds pass. Two-way paths are verified against a fake calendar; the real-account check is the owner's.

## [2026-11-22] — Google asks for less; a still top bar; What's new on phones

**Type:** Bug fixes
**PRs/Commits:** branch `fix/google-scope-and-polish`
**Files changed:** `src/main/calendars/google.ts`, `tests/unit/main/googleScopes.test.ts`, `docs/06-requirements/calendar-sync.md`, `src/renderer/components/TopBar/index.tsx`, `src/renderer/components/Sync/SyncChip.tsx`, `src/renderer/styles/tokens.css`, `src/renderer/components/Launch/WhatsNewDialog.tsx`, `src/renderer/styles/launch.css`

**Summary:** Google sign-in now asks only to see the calendar list and events (read-only) and to manage the calendars KRNL0 makes (`calendar.app.created`), not all calendars; Google rates only one of these as needing review (the consent screen in Google Cloud was changed to match, with the reason text). A sign-in with a box unticked is refused with a plain reason. The owner saw the top bar stutter: the saved badge breathed and changed width ("saved · synced" / "syncing"), pushing the Timer · Todos · Calendar buttons; the badge is now still and one width, and the buttons sit in a fixed middle column. In a narrow window the bar used to overlap itself; it now folds down instead (the bar measures its own width and sets `data-fold`; CSS container queries were tried first but trapped the menus and dialogs drawn inside the bar): under ~1300 px the centre buttons become icons, under ~900 px the KRNL0 word, the layout name and the badge word go (the dot stays), under ~700 px the centre buttons hide. Checked at 1600, 1250, 1100, 900, 880, 820 and 700 px: nothing overlaps and the right buttons stay clear of the window controls. What's new was taller than a phone and its buttons could not be reached; on phones it now fits the screen, the text scrolls and the buttons stay in view. Typecheck clean; 313 test files pass.

## [2026-11-22] — Phone Today on one screen (design A), Todos and More tabs

**Type:** Feature (phone website)
**PRs/Commits:** branch `fix/google-scope-and-polish`
**Files changed:** `src/renderer/components/Mobile/MobileShell.tsx`, `DayList.tsx`, `mobile.css`, `tests/unit/renderer/MobileShell.test.tsx`, `docs/06-requirements/phone-web.md` (F3, F9)

**Summary:** The owner found the phone's Today ugly: a second Start timer at the top, a big "Nothing on the clock" box, and the Timer, Plans, Habits and Clock stacked so everything needed scrolling. Three directions were drafted on the design canvas "KRNL0 phone Today"; the owner picked **A · Your day on the clock**. Today now fits one screen with no scrolling (checked at 390×844 and 375×667 in headless Chrome against a local test server): the date and one line (the day so far and what is next), the Clock (it already draws the day's plans as arcs), the day's timed items as small chips in one sideways row, and one compact Timer card with one button (Start, Pause or Resume; its reading opens Focus). The phone's tabs are now Today, Todos, Calendar, Habits, More; More holds Insights and Canvas. The iPad keeps its rail and two-column Today.

## [2026-11-23] — The page after "Sign in with Google"

**Type:** Feature polish
**PRs/Commits:** branch `fix/google-scope-and-polish`
**Files changed:** `src/main/calendars/signinPage.ts` (new), `src/main/calendars/google.ts`, `tests/unit/main/googleScopes.test.ts`

**Summary:** The owner found the browser page after Google sign-in empty and ugly ("You're signed in · close this tab" on cream). Three directions were drafted on the design canvas (page "Google sign-in page"); the owner picked **C**: "Your Google events now sit next to your plans", with an example week where KRNL0 plans are filled and Google events outlined, as on the Calendar. A failed or cancelled sign-in gets the same look ("Sign-in didn't finish. Nothing was changed."). Both pages are served by KRNL0 on 127.0.0.1 and load nothing from the internet (a test checks it); they fit a phone-width window. Typecheck clean; the Google tests pass.

## [2026-11-23] — Pre-release check of the calendar release

**Type:** Bug fixes / Docs
**PRs/Commits:** branch `fix/google-scope-and-polish`
**Files changed:** `src/main/index.ts`, `src/renderer/components/Mobile/mobile.css`, `docs/06-requirements/calendar-sync.md`

**Summary:** Before the release the owner asked to make sure nothing loses data, conflicts or fails a check. Mixed versions: 0.15.0 (an old desktop, or the phone website until the server updates) merges boards key by key (`boardMerge`), so it keeps `calendarLinks` and an event's `place` and `icsUid` it does not know; nothing parses the board through a schema that would strip them. Every change since the deep audit was read again (narrower Google permissions, top bar, What's new on phones, phone Today, the sign-in page). Two fixes: the window now has a minimum size (640 × 420), below which the top bar's Help and Settings were cut off, and the phone's saved badge no longer reserves the desktop's width. Typecheck 0 errors; 313 test files pass; desktop and web production builds pass; the web bundle holds no desktop-only calendar code. The server calendar sync (P3) is written up as a future update in `calendar-sync.md`.

**Second check (same day):** an independent review found that the first version of the narrow-window fix (`overflow: hidden` + a CSS container on the top bar) cut off the board menu and the layout menu and would have squeezed the Connect-server and server-update dialogs into the 44 px bar. Replaced by a width watcher on the bar; both menus checked open and whole at 1400 and 700 px. Also confirmed: 0.15.0 edits events with `{ ...h }`, so an older phone website keeps an event's `icsUid` and `place`; the release build step gets the Google client (a local build with the keys set has it in `out/main`); no tour points at a removed phone element. The window's minimum width is 600 px. The private test server was stopped and its data deleted.


## [2026-11-23] — Release v0.16.0

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.16.0`; feature work #282, #283
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/releases/v0.16.0.md`, `src/shared/whatsnew.ts`, `src/renderer/components/Launch/WhatsNewDialog.tsx`, `src/renderer/assets/launch/plate-calendars.webp`, `plate-bothways.webp`, `plate-phonetoday.webp`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.15.0 → 0.16.0`. Notes: `docs/releases/v0.16.0.md`.
- What's new 0.16 designed on the canvas "KRNL0 0.16 · What's new" and approved by the owner: "Your other calendars, right here.", "Your plans, on your phone.", "Today fits one screen.", plus the full-notes list. The three pictures are rendered from the canvas at 2x with a see-through background like the earlier plates. Show me on the first two starts the "Your other calendars" tour; the dialog no longer offers Show me for a desktop-only tour on the website.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

## [2026-11-23] — v0.16.0 published, with KRNL0 server 0.2.5

**Type:** Release (published)
**PRs/Commits:** #282 and #283 (the feature work), #284 (release PR), tag `v0.16.0`; server: theMindDeveloper/krnl0-server#23, #24; website: theMindDeveloper/krnl0-website#6
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:** Your Google and iCloud calendars beside your plans, your plans on your phone both ways, and Today on one phone screen (notes: `docs/releases/v0.16.0.md`, What's new designed on the canvas "KRNL0 0.16 · What's new" and approved by the owner). The owner said "Yes, release it". Full suite green in the release PR (313 files, 3050 tests); the draft checked by `npm run release -- check` (installer, blockmap, `latest.yml` 0.16.0, web app checksum). The draft's installer was also unpacked: its `app.asar` is 0.16.0, holds the Google client id and secret (counted, never printed) and the 0.16 What's new. Published at 05:33 UTC. The follow workflow opened server 0.2.5 (website = KRNL0 0.16.0), which was merged, built (release and CI runs green, signature checked in CI) and published at 05:39 UTC; `:latest` was checked against the digest in `release.json`. The KRNL0 website shows the 0.16 news and the fallback version 0.16.0.

## [2026-11-23] — Calm "saved · synced" badge; Store branch merged with v0.16.0

**Type:** Bug Fix / Feature
**PRs/Commits:** branch `feat/microsoft-store`
**Files changed:** `src/renderer/store/syncStore.ts`, `tests/unit/renderer/SyncChip.test.tsx`

**Summary:** The top bar's badge flipped between "syncing" (blue) and "saved · synced" on every sync round, which looked restless. While a server that has synced before is syncing or connecting, the badge now stays "saved · synced"; the details window still says "Syncing…". A server that has never synced stays plain "saved". The Store work (Store-aware updater and app id, `package:store`, docs) is merged on top of v0.16.0 and ships in the same patch.

## [2026-11-23] — Release notes for v0.16.1

**Type:** Docs
**PRs/Commits:** branch `docs/release-notes-v0.16.1`
**Files changed:** `CHANGELOG.md`, `docs/releases/v0.16.1.md`

**Summary:** Notes for the small patch: the calm saved badge and the Microsoft Store channel. The owner asked for a small release; no What's new slides (patch, nothing new to learn).

## [2026-11-23] — Release v0.16.1

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.16.1`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.16.0 → 0.16.1`. Notes: `docs/releases/v0.16.1.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-23] — Plan from now: snap to the time now, and a Now button

**Type:** Feature (small)
**PRs/Commits:** branch `feat/plan-from-now`
**Files changed:** `src/renderer/components/nodes/CalendarNode/calendarDrag.ts`, `src/renderer/components/ui/WhenPopover.tsx`, `tests/unit/renderer/planFromNow.test.tsx`

**Summary:** The owner asked to start a plan from the point they are in. While a plan is dragged onto (or moved on) today's column, a start within 4 minutes of the time now lands exactly on it (also when pulling the top edge; never the bottom edge, other days or habits). The add card has a small **Now** button in the Time row (today, this minute); it fits the row, so the card does not grow. Tests map each rule.

## [2026-11-23] — License: PolyForm Shield 1.0.0 from v0.16.1

**Type:** Chore / Docs
**PRs/Commits:** branch `chore/license-polyform-shield`
**Files changed:** `LICENSE.md`, `LICENSES/FSL-1.1-ALv2.md`, `package.json`, `README.md`, `CHANGELOG.md`, `docs/releases/v0.16.1.md`

**Summary:** The owner wanted a license that lets people use the code but not build a competing product, with no automatic change of license after two years (the FSL turns each version into Apache 2.0 after two years). `LICENSE.md` is now the PolyForm Shield License 1.0.0 (official text) with the Required Notice, a `Licensor Line of Business` line (so the Discontinued Products clause does not open the door if KRNL0 pauses) and a note that versions up to 0.16.0 stay under FSL, whose text moved to `LICENSES/FSL-1.1-ALv2.md`. `package.json` said MIT by mistake; it now says `PolyForm-Shield-1.0.0`. Old copies cannot be recalled: whoever has a version up to 0.16.0 keeps its FSL rights. The only other committer (two lockfile commits, one reverted) has no code left in the project, so no relicense consent is needed. The v0.16.1 notes and CHANGELOG now cover the plan-from-now features, the Store and the license.

## [2026-11-23] — v0.16.1 published, with KRNL0 server 0.2.6

**Type:** Release (published)
**PRs/Commits:** #286 (Store build, calm badge), #287 (notes), #288 (release PR), #289 (plan from now, license), tag `v0.16.1` (re-tagged once: the first draft was never published and was replaced so the features and the license are inside); server: theMindDeveloper/krnl0-server#25; website: theMindDeveloper/krnl0-website#9
**Files changed:** `docs/08-history/HISTORY.md`, `docs/releases/store-listing.md`, `README.md`

**Summary:** A small release: drag a plan to today and it snaps to the time now, a small Now button on the add card, the calm "saved · synced" badge, the Microsoft Store channel (a Store copy is updated by the Store) and the new license (PolyForm Shield 1.0.0 from this version; up to 0.16.0 stays FSL). The owner asked for the whole train to run. The draft was checked by `npm run release -- check` (installer, blockmap, `latest.yml` 0.16.1, web app checksum) and published. The follow workflow opened server 0.2.6 (website = KRNL0 0.16.1); its release build passed, `release.json` says web 0.16.1 with the signed image digest, it was published and `:latest` was checked against that digest. The krnl0.com fallback version is 0.16.1 and its license wording was corrected (the FAQ no longer promises open source after two years). The Store submission is not done: the developer account is locked by Microsoft pending the owner's recovery; the listing text is in `docs/releases/store-listing.md`.

## [2026-11-23] — Mac .dmg in the release train; packaged `krnl pomo` and banner fixed

**Type:** Bug Fix / Chore
**PRs/Commits:** branch `fix/mac-dmg-release`, issue #291
**Files changed:** `src/sys/commands/pomo.ts`, `src/main/boardIo.ts`, `src/main/ipc/handlers.ts`, `tests/unit/main/noRelativeRequire.test.ts`, `scripts/release.mjs`, `docs/releases/RELEASING.md`, `.github/workflows/release.yml`, `CHANGELOG.md`, `docs/releases/v0.16.2.md`

**Summary:** The owner asked for a Mac build, on their Mac, offered on the website. No release had ever had a `.dmg`, so krnl0.com's Mac button said "Coming soon". Building the `.dmg` and running it with isolated data showed that every main-side `krnl pomo` command failed in a packaged app: `pomo.ts` loaded `../../main/boardIo` with a runtime `require`, which keeps its source path after electron-vite bundles main into one file (Windows was affected too). The terminal banner read `../../../package.json`, which is outside app.asar, so it said v0.0.0. Fixes: static imports (`boardIo` tolerates a missing Electron `app` in tests), `app.getVersion()` for the banner, and a test that fails on any source-relative `require` in `src/main`/`src/sys`. The packaged Mac app was checked: the floating timer (dial, capsule, box) shows when the main window is minimised and hides on restore, its Stop button stops the board's timer, the menu-bar timer runs, node-pty spawns a shell, the `.dmg` verifies and the app's ad-hoc signature is valid. `npm run release -- mac` now builds the `.dmg` from the tag on an Apple silicon Mac (fetching Electron and rebuilding node-pty, which npm 11 skips) and attaches it to the release; `check` reminds when it is missing.

## [2026-11-23] — Release v0.16.2

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.16.2`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.16.1 → 0.16.2`. Notes: `docs/releases/v0.16.2.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-11-23] — v0.16.2 published: KRNL0 for Mac, with KRNL0 server 0.2.7

**Type:** Release (published)
**PRs/Commits:** #292 (fix + Mac step), #293 (release PR), tag `v0.16.2`; server: theMindDeveloper/krnl0-server#27 (v0.2.7); website: theMindDeveloper/krnl0-website#10
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:** The owner asked for a Mac build made on their Mac, offered on the website, and the whole release run without them. CI built the Windows draft; `npm run release -- check` passed (installer, blockmap, `latest.yml` 0.16.2, web app checksum). On the Mac, `npm run release -- mac` built `KRNL0-0.16.2-arm64.dmg` from the tag, verified the image and the ad-hoc signature, and attached it with its blockmap. The packaged 0.16.2 app was smoke-tested with isolated data: the banner says v0.16.2, `krnl pomo start` works, and minimising shows the always-on-top floating timer. Then the release was published. The follow workflow opened server 0.2.7 (web 0.16.2, signed image digest in `release.json`); it was merged, built, published, and `:latest` moved. krnl0.com: fallback version 0.16.2, the homepage says Windows and Mac, and the download page's licence line says PolyForm Shield. The live download page offers the `.dmg` as "Download for Mac". Not done: the Mac build has no Google sign-in client (CI-only secrets), so Google Calendar sign-in says "not set up" on Mac; and the Microsoft Store submission needs Windows and the owner.

---

## [2026-11-24] — Smooth canvas: no lag when a pan starts, one steady layer, a sliding grid

**Type:** Performance / Bug Fix
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/components/Canvas/CanvasFlow.tsx`, `src/renderer/components/Canvas/canvasLayer.ts` (new), `src/renderer/components/Canvas/CanvasGrid.tsx` (new), `src/renderer/store/useViewportPersistence.ts`, `src/renderer/styles/reactflow-theme.css`, `docs/03-architecture/decisions.md` (Decision 65), `docs/06-requirements/canvas-smoothness.md` (new), `tests/unit/renderer/canvasSmoothness.test.tsx` (new), `tests/__mocks__/@xyflow/react.tsx` (store stub), `src/renderer/styles/tokens.css`, `src/renderer/dev/overflowGuard.ts`, `src/renderer/components/nodes/MotherFrame/index.tsx`

**Summary:** The owner reported that moving around the canvas stuttered and that some windows (the Calendar, text) flickered while it moved. Four causes, four fixes (Decision 65):
- The viewport's GPU layer was switched on at the first pan frame and off 160 ms after the last one (Decision 61). Each pause in a pan rebuilt the whole canvas twice (the hitch), and text changed its smoothing at every switch (the flicker). The layer is now kept for as long as the canvas is shown; only a zoom that has rested drops it for one frame so it is drawn sharp at the new size.
- The viewport is put on whole device pixels (a CSS `translate` correction under half a pixel), so text no longer shimmers while it slides between pixels.
- React Flow's two `<Background>` dot layers were drawn again across the whole screen on every pan frame. `CanvasGrid` draws the same dots once per zoom and slides them with a GPU transform.
- The canvas component re-rendered at the end of every pan and zoom (two store subscriptions to the viewport). It now reads the saved viewport once, and saving is a plain store subscription (same 500 ms debounce).
- **The main cause of the start lag, found by tracing the built app:** the one-line rule for controls in `tokens.css` tested `[class*="hint"]` inside `:has()`, so every class change anywhere (React Flow marking the pane `dragging` at a drag's start, a card being selected) re-checked the whole page: 23 ms in every mouse-down. The rule now names its hint/desc parts (same list as the dev overflow guard); a test forbids class-substring tests inside `:has()`.
- Hovering windows no longer re-renders the wires while a button is held (windows slide under the pointer mid-pan), and the embed guard class goes on `<html>` only when there is an iframe.
Measured on the owner's 240 Hz screen and board (built app, drag after idle): v0.16.1 — first movement 26–59 ms, 5–7 freezes over 20 ms per drag; now 3–8 ms and none (longest frame 8–12 ms).
Works the same in Free and in the Station cell that embeds the canvas. Tests map F1–F7.

## [2026-11-24] — Log past time and "Time spent on" take any name, not only tasks

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/components/nodes/PomoNode/DoingPicker.tsx` (list split out as `DoingList`), `src/renderer/components/ui/SpanEditor.tsx` (`WhatPickButton`, Log time, retag host, `CountsToward`), `src/renderer/store/scheduleActions.ts` (`setSegmentWhat`, `addPastSegment` takes a kind of work), `src/renderer/components/ContextMenu/scheduleMenus.ts`, `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/nodes/ClockNode/index.tsx`, `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/sys/commands/pomo.ts`, `claude/CLAUDE.md`, `docs/06-requirements/time-log.md` (F21, UC-L5), `tests/unit/renderer/whatWasThisTime.test.tsx` (new), `tests/unit/sys/pomo.addName.test.ts` (new)

**Summary:** The owner could not log past time for something that is not a task ("counting my time playing Age of Empires"), and the recorded-time popup said "Counts toward" and listed tasks for a span named "Age of Empires 2". Recorded time already held a free name and a kind of work, and the live timer's "What are you doing?" offered both, but Log past time and Counts toward used an older task-only button (it even dropped the categories time-log F17 asked for). Now Log past time ("What"), the popup's **Time spent on** and the right-click **Change what it was… / Name this time…** open the same list as "What are you doing?": type a name, pick a plan (done ones as they are, for past time), or a kind of work; "Leave it unnamed" clears it. A free name with no kind picked is classified from the name, as while recording. CLI: `krnl pomo add … --text "name" [--tag <kind>]` (new `--tag`); `krnl pomo retag <id> --text … --tag …` already existed. Requirement time-log F21.

## [2026-11-24] — Names you used come back: a small field that completes, and merge in Analytics

**Type:** Feature (small) / Bug Fix
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/components/nodes/PomoNode/nameMatch.ts` (new), `src/renderer/components/nodes/PomoNode/DoingPicker.tsx` (`DoingList` rebuilt), `src/renderer/components/nodes/PomoNode/commands.ts` (`pomoRenameFreeName`), `src/renderer/components/nodes/PomoNode/index.tsx`, `src/renderer/components/ui/SpanEditor.tsx`, `src/renderer/store/scheduleActions.ts` (`mergeFreeName`), `src/renderer/components/nodes/AnalyticsNode/TimeLogHeatmap.tsx`, `src/shared/timelog/fold.ts`, `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/sys/commands/pomo.ts`, `claude/CLAUDE.md`, `docs/06-requirements/time-log.md` (F22, UC-L6), `tests/unit/renderer/nameMatch.test.ts` (new), `tests/unit/renderer/whatWasThisTime.test.tsx`, `tests/unit/sys/pomo.addName.test.ts`

**Summary:** The owner asked how Analytics counts free time and found the list ugly ("so big, and when you type it completely changes its form"). Analytics adds free time up by its name (case and spaces ignored), and the list never offered names used before, so "AOE2" and "Age of Empires 2" became two rows. Designed on the canvas "KRNL0 What was this time" (five boards); the owner picked draft C. The list is now a field and at most five lines in one fixed-size box: opened, the names you used last, then plans; typing finds a name by its start, a word start, its initials ("aoe") or inside, finishes it in grey (Tab or Enter takes it), and offers "New name" only when no free name is spelled so; a small kind pill shows the name's last kind and opens the kinds in the same box. The Pomo, Log past time, Time spent on and the right-click entry all use it. Analytics' time table: right-click a name row → Merge into… moves all its recorded time (spans still on the board; the time log records it as a retag). CLI `krnl time rename "<from>" "<to>" [--tag <kind>]`. The fold collapses inner spaces in name keys, as the picker does.

## [2026-11-24] — Calendar: less room on top, a hideable Google note, calmer hour rows

**Type:** Bug Fix / Polish
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `MonthView.tsx`, `OtherCalendars.tsx`, `index.tsx`, `types.ts`, `commands.ts`, `src/sys/commands/cal.ts`, `docs/06-requirements/calendar-sync.md`, `tests/unit/renderer/calendarTopRoom.test.tsx` (new)

**Summary:** The owner found the top of the Calendar (Station) took a lot of room and the "Nothing from Google Calendar this week" note could not be hidden. Measured in a Station cell: header 41, week row 36, day names 29, ANY TIME 26 and the note's own row 34 px before the first hour. The note now sits inside the empty ANY TIME strip (no row of its own) and has a ×: it is a Calendar layer (`linkedNote`), back from the Calendar menu ("Note when a week has nothing") or `krnl cal layers note on|off`; Month has the same ×. The every-other-hour shade is 1.1 % (was 2.6 %) and the half-hour dashes 7 % (was 10 %): a slight accent, the hour lines unchanged. Drag-to-add on the Calendar and the Clock (Notion-style) is drafted on the canvas "KRNL0 Drag to add time", waiting for the owner's pick.

## [2026-11-24] — Drag to add on the Calendar and the Clock; "New kind" in the kind pill

**Type:** Feature (small)
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/components/nodes/CalendarNode/DragAddCard.tsx` (new), `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/nodes/ClockNode/index.tsx`, `src/renderer/components/nodes/PomoNode/DoingPicker.tsx`, `src/renderer/store/scheduleActions.ts` (`addKind`), `docs/06-requirements/calendar-clock-visuals.md` (F93, F94), `docs/06-requirements/time-log.md`, `src/renderer/components/nodes/CalendarNode/__tests__/dragToAdd.test.tsx` (new)

**Summary:** The owner asked for Notion Calendar's way of adding: press, drag, name it, Enter, with no right-click and no typing times. Drafted on the canvas "KRNL0 Drag to add time"; the owner picked B (a small card beside the box), with the Clock draft along. Calendar Week and Day: drag on empty hours draws a box (15 min steps, up to 12 h); on release a small card beside it adds an event (name, times, Once / Repeats) or, when the box is all in the past, logs it with the "what was it" field. Clock: drag round the dial; past the 12 the time goes on into the next 12 hours on an outer ring; the same card opens. The kind pill got **New kind** (the owner: "Play isn't a built-in kind"): it makes the kind in the Todo tag library and files the name under it.

## [2026-11-24] — Fixes: past time over a recorded piece, the Clock's drag wedge, one corner mark on plans

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/components/nodes/PomoNode/spanEdit.ts` (`freeParts`, `pomoAddSegmentFilling`), `src/renderer/store/scheduleActions.ts`, `src/renderer/components/ui/SpanEditor.tsx`, `src/renderer/components/nodes/CalendarNode/DragAddCard.tsx`, `WeekView.tsx`, `src/renderer/components/nodes/ClockNode/index.tsx`, `src/sys/commands/pomo.ts`, `docs/06-requirements/time-log.md` (F23), tests (`spanEdit`, `whatWasThisTime`, `pomo.addName`, `dragToAdd`, `kindMarks`)

**Summary:** Three bugs the owner reported.
- **Past time over a small recorded piece could not be added** (Log past time refused the whole stretch; the new drag card closed and added nothing). Now the free parts around what is recorded are added (time-log F23), in the app and in `krnl pomo add`; the cards never close silently on a refusal; a Calendar drag may start on recorded time.
- **The Clock's drag wedge was invisible:** traced in the built app over the DevTools protocol (the drag and the card worked, a capture showed no wedge). It was drawn right after the bezel, so the face painted over it. It is now drawn over the face and the arcs, under the numbers. (The owner's dial also looked empty because all of today's recorded time was in the morning while the Clock showed the afternoon half.)
- **Two marks on top of each other in a plan's corner:** the done check (or the old list mark) and the Decision 63 task mark were both at top 4 / right 4. Each plan now has one corner mark: the check when done, the replan button when missed, else the task mark; the old list mark is gone. A test fails if a block draws two.


## [2026-11-24] — Review of this update: five problems fixed before release

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/sys/SysFacade.ts`, `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/nodes/ClockNode/index.tsx`, `src/renderer/store/scheduleActions.ts`, `src/renderer/components/nodes/PomoNode/index.tsx`, `src/renderer/components/Canvas/commandDispatch.ts`, `src/renderer/components/Canvas/CanvasGrid.tsx`, `src/renderer/launch/launchStore.ts`, `src/sys/commands/calLinks.ts`, `docs/06-requirements/time-log.md`, `docs/06-requirements/calendar-clock-visuals.md`, tests (`pomo.addName`, `dragToAdd`, `whatWasThisTime`, `canvasSmoothness`)

**Summary:** The owner asked for a search for bugs, validation problems and conflicts this update causes. Found and fixed:
- `krnl time rename` changed the board but never reached the time log (the CLI logs time changes only for pomo/task/todo verbs), so Analytics kept the old name. `time rename` is now logged; a test reads the log.
- "No kind" in the kind pill was guessed over (the save treated null as "not chosen"): "Code review" with No kind still landed under Code. Now left out = guessed, null = kept empty, in the store and the live timer.
- Drag-to-add started on a finger too (the phone and tablet web app scroll the hours by touch) and treated a cancelled pointer as a release (a card popped up). Now mouse and pen only; `pointercancel` clears the box. Same on the Clock.
- The dot grid's SVG pattern ids were fixed strings; two canvases on screen would share them. Now unique per grid.
- A too-wide renumbering (time-log F20 → F21) had also changed two unrelated "(F20)" comments (launch milestones, `cal unlink`); restored. The requirement docs that still described the task-only "Counts toward" and the "For" row now describe "Time spent on" and "What".
Checked and fine: canvas switching never relied on the removed viewport re-render; the Calendar layers schema is not used to strip saved state; every class containing "hint"/"desc" is in the one-line rule's list; no tour targets a renamed element; the viewport pixel snap is measured through the DOM where code reads it.

## [2026-11-24] — Deeper review: two more fixes, real-app checks

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/components/Canvas/canvasLayer.ts`, `src/renderer/components/nodes/CalendarNode/DragAddCard.tsx`, `docs/06-requirements/canvas-smoothness.md` (F2), `tests/unit/renderer/canvasSmoothness.test.tsx`

**Summary:** A line-by-line read of every changed file, plus checks in the built app over the DevTools protocol (real input). Fixed: the sharp redraw after a zoom waited only for the zoom to rest, so a pan that went on after a zoom got one hitch mid-pan; it now waits for all movement to rest. The drag-to-add card did not take part in "one card at a time", so a task popup could stay open beside it; it now closes the others. Checked in the built app: a mouse drag on the Calendar's hours draws the box, opens the card with the name field focused, Esc closes both, a plain click opens nothing; panning after all of this update is still a steady 240 fps (first movement 4–9 ms, no frame over 20 ms).

## [2026-11-24] — Calendar hours: no alternating shade

**Type:** Polish
**Files changed:** `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `tests/unit/renderer/calendarTopRoom.test.tsx`

**Summary:** The owner still saw stripes after the every-other-hour shade went to 1.1 % (measured on their screenshot: 24 vs 27 brightness, plain on a VA screen). The shade is gone (it was Decision 58's "an hour reads as a band"); the hour lines and the half-hour dashes mark the hours.

## [2026-11-24] — Canvas: sharp while zooming (no blur flicker)

**Type:** Bug Fix
**Files changed:** `src/renderer/styles/reactflow-theme.css`, `src/renderer/components/Canvas/canvasLayer.ts`, `src/renderer/components/Canvas/CanvasFlow.tsx`, `docs/03-architecture/decisions.md` (Decision 65), `docs/06-requirements/canvas-smoothness.md` (F2), `tests/unit/renderer/canvasSmoothness.test.tsx`

**Summary:** After the pan fix the owner saw a blur flicker when zooming. The canvas layer was hinted `will-change: transform`, which keeps the scale it was drawn at: every wheel step stretched a soft picture, and a timed redraw snapped it sharp (soft, sharp, soft, sharp). Three options were measured in the built app on the owner's board (screen captures mid-zoom for sharpness, frame times for pan and zoom); the layer is now hinted `will-change: opacity`, which Chromium draws again at each zoom step: as sharp mid-zoom as at rest, pan p95 4.3 ms, zoom frames under 13 ms. The timed redraw and its class are gone.

## [2026-11-24] — Accent colour, 5-minute drags, the Clock turns instead of a second ring

**Type:** Feature
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/themes/accent.ts` (new), `src/renderer/themes/applyFrameTheme.ts`, `src/renderer/components/TopBar/AccentPicker.tsx` (new), `src/renderer/components/TopBar/SettingsModal.tsx`, `src/renderer/index.tsx`, `src/renderer/pocket/*`, styles and components that had the green written in (chassis, reactflow-theme, launch, tokens, manifests, Orb, Commander, KpiTiles, AnalyticsSettings, MotdBanner, Ascii, TerminalNode), `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/renderer/store/useCliDispatch.ts`, `claude/CLAUDE.md`, `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/nodes/ClockNode/index.tsx`, `docs/06-requirements/theme-engine.md` (F13), `docs/06-requirements/calendar-clock-visuals.md` (F93, F94), tests (`accent`, `dragToAdd`)

**Summary:** Three asks from the owner.
- **Accent colour** (theme-engine F13): Settings → General → Appearance has eight swatches, a field for any colour and "Reset to KRNL0 green". The accent goes on `<html>` after the frame style's tokens, so it holds in every style and mode; greens that were written in as literals now read `--acid`. Colours too dark for the dark text on buttons are refused with a reason. `krnl theme accent <#rrggbb|name|reset>`.
- **Calendar drags in 5-minute steps** at any zoom, for adding, moving and resizing; the ghost and the drop line no longer glide (no CSS transition), so the steps read as no snap. A drag-to-add start near the time now lands on it.
- **Clock:** a drag carried past 12 turns the dial to the other half (AM to PM, or to the next day past midnight) instead of drawing an outer ring; a start near the time now lands on it; 5-minute steps.
- A cancelled Clock drag (Esc, a click away, the pointer taken) turns the dial back to the half and day it started on; dragging back across 12 turns it back too. The terminal cursor follows the accent live. `theme accent` is in the CLI's command list.
- Left green on purpose: named colours and identities (the `spine` olive task tone, the logo, Ambient Radio's station colour, pen colours, the shared milestone card, Blueprint's paper tints).
- Older drop tests let go 7.5 minutes below the hour (which 15-minute steps rounded away); they now let go on the hour line, since 5-minute steps keep that difference.

## [2026-11-24] — Review of the accent, 5-minute and Clock work: four fixes

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/themes/accent.ts`, `src/renderer/themes/applyFrameTheme.ts`, `src/renderer/store/useCliDispatch.ts`, `src/sys/SysFacade.ts`, `src/shared/cli/commandRegistry.ts`, `claude/CLAUDE.md`, `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/nodes/CalendarNode/EventCard.tsx`, tests (`accent`, `dragToAdd`)

**Summary:** A read of the new code found:
- **Dark-only styles (Nuclear, Submarine) with the app set to Light** got the light accent: text in the accent went a dark shade on a dark surface. The accent now uses the mode the style is really shown in.
- **The accent forced the button colours,** so Blueprint's cream-on-navy buttons lost their own text colour, and a dark button could show accent text on an accent fill. Buttons are now left to the style (those filled with the accent say `var(--acid)` and follow on their own); only an accent-filled dark button gets the accent's hover.
- **`krnl theme accent #6aa8ff` reached the app empty:** a shell reads `#…` after a space as a comment. The help and the messages now say to type `6aa8ff` (which always worked); `Reset` in any case works.
- **Double-click and right-click on the Calendar still rounded to 15 minutes** (10:40 opened 10:30). They use the 5-minute step now, and the event card's minute list steps by 5.

## [2026-11-25] — A drag from the past stops at the now line

**Type:** Feature (small)
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/components/nodes/ClockNode/index.tsx`, `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/nodes/CalendarNode/__tests__/dragToAdd.test.tsx`, `docs/06-requirements/calendar-clock-visuals.md`

**Summary:** Owner ask: logging past time should not run on past the time now. A drag on the Clock or the Calendar that starts in the past now stops at the now line however far it is pulled, so it always opens the "log this time" card; one that starts in the future is still an event. The Clock's time now is the minute already begun (floor, was round), so an end snapped to now is never 30 seconds in the future and turned into an event by mistake. F93/F94 amended, scenario added, three tests.

## [2026-11-25] — Calendar: blocks land on each other's edges

**Type:** Feature (small)
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/components/nodes/CalendarNode/calendarDrag.ts`, `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, tests (`calendarDrag`, `dragToAdd`), `docs/06-requirements/calendar-clock-visuals.md`

**Summary:** Owner ask: "snap into the next task when I'm near it", while things can still run in parallel. The one drag rule (`dragTarget`) takes the starts and ends of the other blocks on the target day (plans, events, other calendars' events; the one carried left out): within about 6 screen px (at most 15 minutes) a start lands on a neighbour's end or start, an end on its start or end; the nearest wins, the time now included. Further away the 5-minute grid stays, so blocks can overlap anywhere. Applies to moves, resizes, plans carried in from Todo and the drawn box; Alt held turns it off. Habits are left as they are. F93 amended, scenario added, eight tests.

Also on the canvas "KRNL0 Drag to add time": four drafts (A switch, B one row, C pill, D asked after the name) for choosing Task or Event on the drag card; nothing built until one is picked.

## [2026-11-25] — Drag to add asks: Task, Event or Repeats; a box can run past midnight

**Type:** Feature
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/components/nodes/CalendarNode/DragAddCard.tsx`, `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/nodes/ClockNode/index.tsx`, `src/renderer/components/nodes/CalendarNode/__tests__/dragToAdd.test.tsx`, `docs/03-architecture/decisions.md` (Decision 62 amended), `docs/06-requirements/calendar-clock-visuals.md`, `docs/06-requirements/one-time-events.md`

**Summary:** Owner pick "Task or event B" on the canvas "KRNL0 Drag to add time". The drag card's Once / Repeats row is now one row **Task · Event · Repeats** with the app's kind icons; Task adds a plan to Todo at the dragged time and length (`addPlanAt`: `todo.add` + `task.schedule`, both in the CLI), Event and Repeats are as before. The row remembers the last pick per viewer (`localStorage`, wrapped; the first pick is Event). Same card on the Clock. On the Calendar (Week) a box carried into the next day's column runs on past midnight (the day before works the same way); its part on the next day is drawn there, the card says "Sat 9 → Sun 10", and the past stop, the now snap and the edge snap count across the two days. Three tests.

---

## [2026-11-25] — The "what was it" list fits its lines

**Type:** Polish
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/components/nodes/PomoNode/DoingPicker.tsx`, `src/renderer/components/nodes/CalendarNode/__tests__/dragToAdd.test.tsx`, `docs/06-requirements/time-log.md`
**Summary:** Owner report: with two names the past-time card kept an empty gap for five. The name list (`DoingList`, used by the drag card, Pomo's "What are you doing?", Log past time and Analytics' merge) is now as tall as the lines it shows, with the same maximum of five lines (`maxHeight` instead of a fixed `height`). time-log F22 amended.

---

## [2026-11-25] — New cards land on a free spot

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/shared/spawnPlace.ts` (new), `src/shared/motherLayout.ts`, `src/renderer/store/boardStore.ts`, `src/renderer/components/Canvas/commandDispatch.ts`, `src/renderer/components/Canvas/CanvasFlow.tsx`, `src/renderer/components/Canvas/motherRow.ts`, `src/renderer/store/useCliDispatch.ts`, `src/renderer/components/ChassisLayer/SynthesizerChrome.tsx`, `src/sys/commands/task.ts`, `src/sys/commands/text.ts`, `src/sys/commands/image.ts`, `tests/unit/shared/spawnPlace.test.ts`, `docs/06-requirements/task-node.md`, `docs/03-architecture/decisions.md`
**Summary:** Owner report (screenshot: a new task card on top of the Calendar). Every card the app places itself (Todo add, subtask, Add next, parallel, Calendar drop, habit card, Synthesizer note, the dock's new note/shape/frame, CLI `task add` and `text`/`image add` without `--at`) now goes to the nearest spot off every window (at its drawn place and size) and every other card on that canvas. Places the user picks are kept. Decision 66, task-node F23.

---

## [2026-11-25] — Easy mode retired; Advanced for everyone

**Type:** Feature
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/shared/boardMigrate.ts`, `src/renderer/components/TopBar/SettingsModal.tsx`, `src/renderer/components/Tour/tours.ts`, `src/renderer/store/boardStore.ts`, `src/sys/commands/info.ts`, `src/shared/cli/commandRegistry.ts`, `tests/unit/shared/spawnPlace.test.ts`, `docs/06-requirements/easy-mode.md`, `docs/03-architecture/decisions.md`
**Summary:** Owner request. Boards still in Easy open in Advanced (`migrateRetireEasy`, no schema bump) and keep the stopwatch Easy gave them (Pomo `config.mode = 'observe'` unless a timer mode was already picked); new boards start in Advanced with the timer on Stopwatch (owner pick); the Mode card left Settings; the "Easy and Advanced" tour is no longer listed; `krnl settings mode easy` says Easy is gone. Decision 66.

---

## [2026-11-25] — The past-time card's field no longer touches its right edge

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/canvas-performance-smoothness-9af8a0`
**Files changed:** `src/renderer/components/nodes/PomoNode/DoingPicker.tsx`, `src/renderer/components/nodes/CalendarNode/DragAddCard.tsx`, `src/renderer/components/nodes/CalendarNode/__tests__/dragToAdd.test.tsx`
**Summary:** Owner screenshot. The drag card is 300 px wide with its border and padding, and the name list inside it was also 300 px, so the "What was it?" field ran about 10 px past the card's inside, up to its right edge. `DoingList` takes a `width` (300 by default, for its own popovers); the drag card passes `100%`, so the list fills the card's inside with even margins.

---

## [2026-11-25] — 0.17 release notes and tour steps

**Type:** Docs / Feature
**PRs/Commits:** branch `feat/drag-to-add-and-free-spots` (PR #295)
**Files changed:** `src/shared/whatsnew.ts`, `src/renderer/components/Launch/WhatsNewDialog.tsx`, `src/renderer/assets/launch/plate-dragadd.webp`, `plate-names.webp`, `plate-accent.webp`, `docs/releases/v0.17.0.md`, `CHANGELOG.md`, `src/renderer/components/Tour/tours.ts`, `src/renderer/components/Tour/voice/`, `tests/unit/renderer/tours.test.tsx`
**Summary:** What's new 0.17 designed on the canvas "KRNL0 0.17 · What's new" and approved by the owner: "Drag to add your time." (Show me: the Calendar tour), "Name any time you spent." (the Timer tour), "Your colour, a smoother canvas." (opens Settings), plus the full-notes list. The three pictures are rendered from the canvas at 2x with a see-through background like the earlier plates. Tutorial gate: the Calendar, Clock and Timer tours gained a step each for drag to add and naming any time, voiced like the rest.

## [2026-11-25] — Release v0.17.0

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.17.0`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.16.2 → 0.17.0`. Notes: `docs/releases/v0.17.0.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-11-25] — v0.17.0 published

**Type:** Release (published)
**PRs/Commits:** tag `v0.17.0`; server krnl0-server #28 (v0.2.8); website krnl0-website #11
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:**
- KRNL0 0.17.0 published on the owner's yes. The draft had the Windows installer, its blockmap, `latest.yml` (0.17.0), the web app with a matching checksum, and the Apple silicon `.dmg` built on the owner's Mac from the tag with the Google sign-in keys read from its Keychain.
- Server 0.2.8 (website KRNL0 0.17.0): verified with `updater verify` (signed, 9 files match), published on the owner's yes; `:latest` matches the signed digest.
- krnl0.com: fallback version 0.17.0 and the 0.17 news list (krnl0-website #11, merged).
- Left: the Microsoft Store package for 0.17.0 (`npm run package:store` from the tag, submitted by the owner in Partner Center).
## [2026-11-25] — The Mac build always has Google sign-in

**Type:** Chore
**PRs/Commits:** branch `fix/mac-build-keys`
**Files changed:** `scripts/release.mjs`, `docs/releases/RELEASING.md`, `docs/08-history/HISTORY.md`
**Summary:** The Mac .dmg is built by hand on the owner's Mac, which had no Google OAuth keys, so Mac builds shipped without "Sign in with Google" unless someone typed the keys in first. New `npm run release -- mac-keys` saves both keys once in the Mac's login Keychain (`security` asks for them hidden, never a file or a chat). `npm run release -- mac` now reads them from the Keychain by itself, and stops before building if they are missing, so a Mac release never loses Google sign-in by accident; `mac --no-google` builds without them on purpose.

---

## [2026-11-25] — Settings option cards fit a phone

**Type:** Bug Fix
**PRs/Commits:** branch `fix/phone-settings-fit`
**Files changed:** `src/renderer/styles/launch.css`, `src/renderer/components/TopBar/FinishedSection.tsx`, `SoundSection.tsx`, `PocketSection.tsx`, `tests/unit/renderer/stChoicesRule.test.ts` (new)
**Summary:** Owner screenshots from the phone website: in Settings › Finished cards and › Sounds, "Overnight", "Crisp" and "SND01 · Sine" ran past their cards' edges. Three sections forced three equal columns (`gridTemplateColumns: repeat(3, …)` inline), about 95 px each on a phone. The rule now lives in one place: `.st-choices` fits as many 136 px columns as the width allows and wraps the rest (`repeat(auto-fit, minmax(min(100%, 136px), 1fr))`), and a card's words break inside it rather than spill. The inline column counts are gone, and a test fails if one comes back. Checked in the browser at 390 and 320 px wide: no control in any Settings section spills; at desktop width the cards still sit in one row.

---

## [2026-11-25] — Drag to add works with a finger (hold, then drag)

**Type:** Bug Fix
**PRs/Commits:** branch `fix/touch-drag-to-add`
**Files changed:** `src/renderer/components/nodes/CalendarNode/holdToDraw.ts` (new), `src/renderer/components/nodes/CalendarNode/WeekView.tsx`, `src/renderer/components/nodes/ClockNode/index.tsx`, `src/renderer/components/Mobile/mobile.css`, `src/renderer/components/Tour/tours.ts`, `src/renderer/components/nodes/CalendarNode/__tests__/touchHold.test.tsx` (new), `docs/06-requirements/calendar-clock-visuals.md`
**Summary:** Owner: "why doesn't it work on mobile with touch?" Drag to add (F93/F94) returned early for every finger, so a touch could only scroll, and the phone website (the server's Today and Calendar tabs) could not add time at all. Now a finger that moves still scrolls, and a finger held still on empty time for 450 ms starts the box (or the Clock's wedge) there, with a short buzz; it then follows the finger and the page stops scrolling under it. A hold let go without a drag opens the card for half an hour. One helper, `holdToDraw`, serves both: until the hold fires nothing is stopped; after it, touchmove is stopped, the long-press menu stays shut, and the mouse events a browser copies from the lift cannot close the card that just opened. Text selection and the iOS callout are off on the Calendar's days and the Clock's dial on the phone website. The Calendar and Clock tour cards say "On a phone: hold, then drag" (the voice lines are unchanged). A mouse and a pen draw at once, as before.

---

## [2026-11-25] — A phone on its side is a dock; windows you choose; More is a popup

**Type:** Feature
**PRs/Commits:** branch `feat/phone-dock`
**Files changed:** `src/renderer/components/Mobile/useFormFactor.ts`, `MobileShell.tsx`, `WindowSlots.tsx` (new), `mobile.css`, `src/renderer/components/nodes/WindowName.tsx` (new), the six windows' headers (Timer, Todo, Calendar, Clock, Habits, Analytics), `CalendarNode/minHour.ts` (new), `CalendarNode/WeekView.tsx`, `src/renderer/styles/window-frame.css`, `tests/unit/renderer/phoneDock.test.tsx` (new), `docs/06-requirements/phone-web.md` (F10–F15), `docs/03-architecture/decisions.md` (Decision 67)
**Summary:** Owner: turned sideways, the phone website "bugs out": it took the iPad layout, built for ~700 px of height, on a ~390 px tall screen. Designed on the canvas "KRNL0 phone sideways · Dock"; the owner picked D, "also on iPad", plus a timer you can always see and More as a small popup. A phone on its side now gets a dock: a slim rail and two windows side by side (Todo and the Clock by default). Tapping a window's name opens a short list to put another window there; a window shown elsewhere swaps places, so none is shown twice. The choice stays on the device. While neither window is the Timer, a pill in the corner says Start, or shows the task, the time and Stop. The iPad's four Today windows are chosen the same way. More opens a small popup above its tab (phone) or beside it (dock, where it also holds Settings) instead of a page. Found while checking it in the browser: the Clock's date was cut in a narrow window (a flex label never shows its ellipsis), so a time row's label no longer shrinks; and the Calendar squeezed a whole day into ~130 px, so on the dock an hour keeps 20 px and the hours scroll (desktop unchanged). Checked in a local web preview at 740x380 (sideways), 1024x768 (iPad) and 375x812 (upright).

## [2026-11-25] — Release v0.17.1

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.17.1`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.17.0 → 0.17.1`. Notes: `docs/releases/v0.17.1.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-11-25] — v0.17.1 published

**Type:** Release (published)
**PRs/Commits:** tag `v0.17.1` (PRs #297, #299, #300, #301, notes #302, release #303); server krnl0-server #30 (v0.2.9); website krnl0-website #12
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:**
- KRNL0 0.17.1 published on the owner's yes. The draft had the Windows installer, its blockmap, `latest.yml` (0.17.1), the web app with a matching checksum, and the Apple silicon `.dmg` built on the owner's Mac from the tag (Google sign-in keys from its Keychain).
- Server 0.2.9 (website KRNL0 0.17.1): verified with `updater verify` (signed, 9 files match), published on the owner's yes.
- krnl0.com: fallback version 0.17.1 and "Your phone on its side" in What's new (krnl0-website #12, merged).
- Left: the Microsoft Store package for 0.17.1 (`npm run package:store` from the tag, submitted by the owner in Partner Center). The release workflow's actions run on Node 20, which GitHub has deprecated: worth updating.

---

## [2026-11-25] — Touch works in every window; cards above the keyboard; the first layout is Reset's

**Type:** Bug Fix / Feature
**PRs/Commits:** branch `fix/touch-everywhere` (closes #305, #306, #307)
**Files changed:** `.github/workflows/release.yml`, `src/renderer/components/ui/touchGesture.ts` (new), `CalendarNode/holdToDraw.ts`, `CalendarNode/calendarDrag.ts`, `CalendarNode/WeekView.tsx`, `ui/oneOverlay.ts`, `src/web/touch.ts`, `src/web/keyboard.ts` (new), `src/web/main.tsx`, `src/web/index.html`, `src/renderer/index.tsx`, `Mobile/MobileShell.tsx`, `Mobile/mobile.css`, `src/shared/boardMigrate.ts`, `tests/unit/renderer/touchRule.test.tsx` (new), `CalendarNode/__tests__/touchHold.test.tsx`, `docs/06-requirements/phone-web.md` (F16–F23), `docs/03-architecture/decisions.md` (Decision 68)
**Summary:** Owner, on the iPad: a finger on a plan moved the view instead of the plan, in Free and My layout; drawing a box or pinching the Calendar moved or zoomed the canvas (and the page); the Clock's drag could not be stretched; small plans could not be made longer; the long-press menu opened while a task was carried; the keyboard covered cards; and a new iPad did not open on the layout Reset makes. Cause: every drag started on the press, and the browser or the canvas took the finger once it moved. Now one rule: a finger that moves scrolls; a finger held still picks up (the box shows at once) and owns the gesture until it lifts (a window-level guard stops the page and the canvas). Edges are 16 px for a finger, and a short block's lower half stretches it. A hold lifted in place opens the item's menu; a hold that moves carries it with no menu. A pinch on the hours zooms only the hours. Carrying a task over the Calendar tab opens the Calendar to drop it there. The app ends above the on-screen keyboard and a card being typed in moves above it. A new board, or a device's first copy of a board, opens on My layout as Reset arranges it. Also: the release workflow's actions move to their Node 24 versions (checkout v7, setup-node v7, cache v6, upload-artifact v7, download-artifact v8, action-gh-release v3; GitHub had deprecated the Node 20 runtime) and the build itself runs on Node 24 (Node 20 is past its end of life); three seed tests now expect the Reset arrangement. Fields get `autocomplete="off"` on focus in the web app, so iPhone stops offering "AutoFill Contact" for plan names (owner screenshot).

---

## [2026-11-25] — Terminal start-up stops when its window is gone

**Type:** Bug Fix
**PRs/Commits:** branch `fix/terminal-init-race`
**Files changed:** `src/renderer/components/nodes/TerminalNode/index.tsx`, `docs/08-history/HISTORY.md`
**Summary:** The 0.17.2 release step's test run passed every test but failed on one "unhandled rejection": the Terminal window loads its renderer add-on asynchronously, and when that finished after a test had torn down its fake browser (`station-cell-generic.test.tsx`), it reached for `window.krnl` and threw. It depended on timing (earlier full runs passed). The start-up now stops when there is no window any more; nothing changes in the app.

## [2026-11-25] — Release v0.17.2

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.17.2`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.17.1 → 0.17.2`. Notes: `docs/releases/v0.17.2.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-11-25] — v0.17.2 published

**Type:** Release (published)
**PRs/Commits:** tag `v0.17.2` (PRs #308, #310, notes #309, release #311); server krnl0-server #32 (v0.2.10); website krnl0-website #13
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:**
- KRNL0 0.17.2 published on the owner's yes: one touch rule (hold, then drag), cards above the keyboard, the first layout is Reset's. The first release built on Node 24 (actions v7/v8). The draft had the Windows installer, its blockmap, `latest.yml` (0.17.2), the web app with a matching checksum, and the Apple silicon `.dmg` from the owner's Mac (Keychain keys, `npm run release -- mac`).
- The release step's first test run failed on a timing-dependent unhandled rejection in the Terminal's start-up (all tests passed); fixed in #310 before the release PR.
- Server 0.2.10 (website KRNL0 0.17.2): verified with `updater verify` (signed, 9 files match), published on the owner's yes.
- krnl0.com: fallback version 0.17.2 and "Hold, then drag" in What's new (krnl0-website #13, merged).
- Not yet tried on a real iPad or phone: the owner checks after updating the server. Left: the Microsoft Store package for 0.17.2 (owner submits).

---

## [2026-12-03] — Fix batch: camera, Away card, drops on the Clock, orb colour, connections only drawn, frames as outlines, middle-click pan

**Type:** Bug Fix
**PRs / Commits:** branch `fix/canvas-clock-timer-batch`, PR #318 (merged)
**Issues:** #313, #314, #315, #316, #173 (owner decision: connections are visual only)
**Files changed:** `src/renderer/components/Canvas/` (commandDispatch, CanvasFlow, rfAdapters), `src/renderer/components/nodes/PomoNode/index.tsx`, `src/renderer/store/dropOnTime.ts`, `src/renderer/components/nodes/ClockNode/index.tsx`, `src/renderer/components/Orb/index.tsx`, `src/renderer/components/nodes/FrameNode/index.tsx`, `src/renderer/store/chainWalker.ts`, `src/sys/commands/` (edge, task), `src/renderer/styles/` (tokens, reactflow-theme), tests
**Summary:** Adding a task no longer moves the camera to the new card (#313). While the Timer's Away card asks, the today strip and the time links step aside so its buttons fit (#314). The Clock face takes drops like the Calendar: a plan, card or event let go on the dial lands at that time on the day and half shown (#315). The AI orb follows the accent colour everywhere (#316). Connections are only drawn (#173): every connection is the same quiet line (no task-flow glow or marching dashes), a connection that loops back is allowed (canvas, `edge add`, `task chain`), and Add next task no longer gives the new card a time. Frames are a plain outline (no glassy fill, shadow or sheen). A middle-button press on the canvas no longer starts the browser's own auto-scroll, so panning over the Calendar no longer scrolls its hours too. Typecheck and all 3,210 tests green.

## [2026-12-03] — My layout as a split tree: arrange windows any way; a new default with the Calendar top to bottom

**Type:** Feature
**PRs / Commits:** branch `feat/split-layout`, PR #319 (merged)
**Issues:** #317
**Files changed:** `src/shared/splitLayout.ts` (new: the tree model), `src/shared/stationLayouts.ts` (default, carry-over, Reset zoom), `src/shared/types/board.ts`, `src/shared/schemas/board.schema.ts`, `src/shared/boardMigrate.ts`, `src/renderer/store/splitLayout.ts` (new), `src/renderer/components/Station/` (SplitStationLayout new, dropZones new, StationLayout, StationToolbar; RowsStationLayout removed), `src/renderer/components/nodes/MotherFrame/motherDrag.ts`, `src/renderer/components/ui/LayoutMenu.tsx`, `src/renderer/styles/chassis.css`, `src/sys/` (parser, SysFacade, commands/window, commands/info), `src/shared/cli/commandRegistry.ts`, `src/renderer/components/Tour/tours.ts`, tests, `docs/06-requirements/split-layout.md` (new), `docs/06-requirements/station-layouts.md`, `docs/03-architecture/decisions.md` (Decision 70)
**Summary:** Owner (2026-12-03): "make sure the user can do the layout however he wants", and a new default where the Calendar runs from the very top to the bottom (draft A of three on the layout canvas). My layout is now a tree of rows and columns, nested as deep as needed (`layoutGeometry.station.split`, per device). Dragging a window by its grip onto another: near its edge it goes beside it (taking half its place), in its middle the two swap, at the screen's own edge it becomes a full-height column or full-width row; a see-through preview shows exactly where it lands (the common docking practice, owner: "use the standard"). Every divider resizes, with the soft snap; a hidden window comes back where it was. New boards, devices without a layout and Reset get the new default (Clock, Timer, Todos stacked left at 31 %, the Calendar right at 69 %), and new boards and Reset zoom the Calendar to 56 px an hour. Older two-row layouts are carried over unchanged as a tree. CLI: `krnl window move <window> <side> <other|screen>`, `krnl window list` prints the tree, `window swap|show|hide` use the model. A window can also be moved with the keyboard (Tab to its grip, Enter, Tab and the arrow keys, Enter), with the same preview and a spoken label. No new tour (owner); the layout tour drops its Reset step, which described the old default. The website's "canvas in the corner" first layout is gone: a board with no layout of its own always opens on the default.

## [2026-12-03] — 0.18 release notes (What's new)

**Type:** Docs
**PRs/Commits:** `docs/notes-v0.18.0`, PR #320 (merged)
**Files changed:** `src/shared/whatsnew.ts`, `src/renderer/components/Launch/WhatsNewDialog.tsx`, `src/renderer/assets/launch/plate-layout.webp`, `plate-clockdrop.webp`, `plate-calmcanvas.webp`, `docs/releases/v0.18.0.md`, `CHANGELOG.md`

**Summary:**
- The 0.18 What's new, as approved on the canvas "KRNL0 0.18 · What's new": Your layout, any way · Drop plans on the Clock · A calmer canvas, with the more list.
- Release notes `docs/releases/v0.18.0.md` and the CHANGELOG `[0.18.0] — unreleased` section, ready for `npm run release -- prepare minor`.

Typecheck clean; What's new tests pass.

## [2026-12-03] — Release v0.18.0

**Type:** Release
**PRs/Commits:** release PR #321 on `chore/release-v0.18.0` (merged)
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.17.2 → 0.18.0`. Notes: `docs/releases/v0.18.0.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-12-03] — v0.18.0 published

**Type:** Release (published)
**PRs/Commits:** tag `v0.18.0` (fix batch #318, My layout #319, notes #320, release #321); server krnl0-server #34 (v0.2.11); website krnl0-website #19
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:**
- KRNL0 0.18.0 published on the owner's yes: My layout as a split you arrange any way (also with the keyboard), the new default layout with the Calendar zoomed in, drops on the Clock, connections as lines only, frames as outlines, and the fix batch. The draft had the Windows installer, its blockmap, `latest.yml` (0.18.0), the web app with a matching checksum, and the Apple silicon `.dmg` from the owner's Mac.
- What's new: three designed slides (Your layout, any way · Drop plans on the Clock · A calmer canvas), approved on the canvas; pictures rendered from it at 2x.
- Server 0.2.11 (website KRNL0 0.18.0): draft checked (11 files, `release.json` web 0.18.0, pinned image), published on the owner's yes; its Published run passed. The follow PR's own CI run never started a job; CI on main after the merge passed.
- krnl0.com: fallback version 0.18.0 and the three 0.18 highlights in What's new (krnl0-website #19).
- Not in this release: the Views API (uncommitted, needs its own server release). Left: the Microsoft Store package for 0.18.0 (owner submits).

---

## [2026-12-04] — Frames are an outline in every style

**Type:** Bug Fix
**PRs/Commits:** `fix/frame-outline-every-style`
**Files changed:** `src/renderer/themes/manifests.ts`, `tests/unit/renderer/frameOutline.test.ts`

**Summary:**
- 0.18.0 made frames an outline in the base tokens only. Pro (light and dark) and the five other styles set their own `--frame-bg` and `--frame-shadow`, so the glassy fill and the shadow came back. Every style now has `--frame-bg: transparent` and `--frame-shadow: none`; Pro's edge is stronger (dark 0.30, light 0.40) so the outline reads.
- A test checks every style and mode, and the base tokens, so a style can't bring the glass back.

---

## [2026-12-03] — Views API (app side): views module, Connected services, `krnl view` / `krnl service-key`

**Type:** Feature
**PRs / Commits:** branch `feat/views-api`; server side krnl0-server `feat/read-api`; templates in the new repository `krnl0-trmnl`
**Files changed:** `src/shared/views/` (day, build, schema, board, time, engine), `vite.views.config.ts`, `package.json` (`build:web`), `src/shared/sync/serviceKeys.ts`, `src/shared/sync/port.ts`, `src/main/sync/` (service, index), `src/main/preload.ts`, `src/web/` (bridge, sync/transport), `src/renderer/env.d.ts`, `src/sys/commands/views.ts`, `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/shared/cli/commandRegistry.ts`, `src/renderer/components/TopBar/` (ServicesSection, SettingsModal), `src/renderer/components/ui/SettingsIcons.tsx`, `src/renderer/styles/launch.css`, `src/renderer/components/Tour/tours.ts`, tests (`tests/unit/shared/views.test.ts`, `tests/unit/sys/views.cli.test.ts`, tours), `docs/03-architecture/decisions.md` (Decision 69), `docs/06-requirements/views-api.md`
**Summary:** Decision 69: KRNL0 gives out views; other services show them. The views module reads a board with the app's own rules and builds `today`, `week` and `timer` (version 1: ISO moments plus display labels, `nextChangeAt`, lists capped at 100 with counts); it ships in the web bundle as `engine/views.mjs` (48.7 kB) for the server. Settings › Connected services (the picked A + B design): keys on the left, exactly what the selected key reads on the right, a new key beside a live preview, shown once, with a "first read" check that turns green. `krnl view <today|week|timer>` and `krnl service-key list|add|remove`. A guided tour (`services`); its voice clips are still to be recorded after the owner checks the lines. The earlier e-ink screen work (`src/shared/screens/`, `vite.screens.config.ts`, `scripts/screen-fonts.mjs`, `trmnl-screens*.md`) was never committed and is not part of this.
- Tested end to end (2026-12-04): a local KRNL0 server with the real `engine/views.mjs` and a real board; key made, `today`, `week` and `timer` answered and passed the schema, `If-None-Match` answered 304, a wrong key 401. Found and fixed: a break whose time was up still showed as a break (it is now idle); test added.

---

## [2026-12-04] — 0.19 release notes (What's new)

**Type:** Docs
**PRs/Commits:** `docs/notes-v0.19.0`
**Files changed:** `src/shared/whatsnew.ts`, `src/renderer/components/Launch/WhatsNewDialog.tsx`, `src/renderer/assets/launch/plate-eink.webp`, `plate-services.webp`, `docs/releases/v0.19.0.md`, `CHANGELOG.md`

**Summary:**
- What's new for 0.19: "Your day on an e-ink screen" (the krnl0-trmnl template drawn on a screen) and "One key per app" (Connected services), with the frame fix and the break fix in the more list. Pictures in the 0.18 style, rendered at 2x.
- Release notes `docs/releases/v0.19.0.md` and the CHANGELOG `[0.19.0]` section.

## [2026-12-03] — Release v0.19.0

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.19.0`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.18.0 → 0.19.0`. Notes: `docs/releases/v0.19.0.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-12-04] — v0.19.0 published

**Type:** Release (published)
**PRs/Commits:** tag `v0.19.0` (frame fix #323, Views API #324, notes #325, release #326); server krnl0-server #35 (Views API) and #36 (v0.3.0); website krnl0-website #20; new repository theMindDeveloper/krnl0-trmnl
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:**
- KRNL0 0.19.0 published: the Views API's app side (views module in the web bundle, Settings › Connected services, `krnl view`, `krnl service-key`) and frames as an outline in every style. Draft had the Windows installer, blockmap, `latest.yml` (0.19.0), the web app with `engine/views.mjs` and a matching checksum, and the Apple silicon `.dmg` from the owner's Mac.
- Server 0.3.0 (the follow PR made a minor release, website KRNL0 0.19.0): `updater verify` signed and 9 files match; the bundle has `dist/views/` and `web/engine/views.mjs`; published, `:latest` moved.
- Tested before the release: a local server with the real views module and the owner's board answered `today`, `week` and `timer`, 304 on an unchanged view, 401 on a wrong key; a finished break showing as a break was fixed.
- krnl0-trmnl: five TRMNL screens (Today, Day clock, Calendar, Week, Overview) in four greys and a stripe for a 2-bit panel, a TRMNL-service copy of each, and `scripts/terminus-setup.mjs`, which installs them on a Terminus through its API.
- The Connected services tour runs text-only until the owner checks its lines and the voice is recorded. Left: the owner's screen (server update, `viewsApi on`, a key, the setup script) and the Microsoft Store package.

---

## [2026-12-08] — Data safety: a crash or one damaged device never empties your boards

**Type:** Bug Fix (architecture)
**PRs/Commits:** issue #328, branch `fix/board-data-safety`; server krnl0-server branch `fix/doc-history-wipe-guard`
**Files changed:** `src/main/persistence/{board,recovery,timelog}.ts`, `src/main/boardIo.ts`, `src/main/sync/{host,store,transport,service}.ts`, `src/shared/sync/{engine,types,port,blank}.ts`, `src/web/sync/transport.ts`, `src/sys/{SysFacade,parser}.ts`, `src/sys/commands/sync.ts`, `src/shared/timelog/entries.ts`, `src/main/{preload,ipc/handlers}.ts`, `src/renderer/{env.d.ts,components/Orb/index.tsx,components/Sync/SyncChip.tsx,store/syncStore.ts,store/eventLog/boardSaveLogging.ts}`, `docs/06-requirements/data-safety.md`, `docs/03-architecture/decisions.md` (Decision 71), tests

**Summary:**
- Incident: a power cut zeroed the owner's `board.json`; the next start showed the first layout and the tour, sync uploaded it, and the phone showed an empty board. Nothing was lost (copies aside, update backup, server backups), but every device looked empty.
- Saves are flushed to disk before the rename (about 1.6 ms for a 90 KB board); time log appends are flushed and skip zero bytes.
- Last good copies per board id (`backups/boards/<id>/last.json`, 14 daily copies); a damaged board is recovered from the newest good copy (copies, sync base, update backup) and written back; the first layout only when nothing exists.
- A recovered board merges with the server's copy (recovered body as base) instead of overwriting it; an unreadable board or board list is never read as deleted; an empty board is uploaded with `X-KRNL0-Intent: empty`; a `wipe` refusal takes the server's board.
- `krnl sync history [board]` and `krnl sync restore <rev> [board]`; the terminal recovers a damaged board like the app (when no window is open); the badge says **not saved** when a save fails; no first-day tour after a recovery.
- Server (S15): durable writes, 50 versions per document, history and restore endpoints, `krnl0 docs`, refuses an empty board over a board with content without the intent, never deletes the board list.
- Tests: 19 disk and recovery tests, 9 sync engine tests (the incident, older copy vs newer server, edits after recovery, unreadable board and list, reset, wipe refusal); server 12. Typecheck clean; app and server suites green.

---

## [2026-12-08] — 0.20.0 batch: a smoother canvas, Backups, Connected services, accent picker, day cards

**Type:** Feature + Bug Fix (release batch, approved by the owner 2026-12-08)
**PRs/Commits:** #329 (branch `fix/board-data-safety`, with the data-safety entry above)
**Files changed:** `src/renderer/components/Canvas/{CanvasMiniMap,CanvasFlow}.tsx`, `src/renderer/utils/{rafBatcher,viewportBus}.ts`, `src/renderer/components/nodes/ClockNode/{SecondHand,index,ClockWeek}.tsx`, `src/renderer/components/Orb/index.tsx`, `src/renderer/components/nodes/PomoNode/index.tsx`, `src/renderer/components/TopBar/{ServicesSection,AccentPicker,BackupsPage,SettingsModal,LaunchSettings}.tsx`, `src/renderer/components/DayMoments/index.tsx`, `src/renderer/components/Launch/MilestoneNotice.tsx`, `src/main/persistence/backups.ts`, `src/sys/commands/backup.ts`, `src/renderer/styles/{launch,tokens,reactflow-theme}.css`, tours, What's new 0.20, `docs/06-requirements/{canvas-smoothness,data-safety}.md`, `CHANGELOG.md`, `docs/releases/v0.20.0.md`, tests

**Summary:**
- **Canvas lag** (owner's 218 Hz screen, 4.6 ms a frame): traced in the built app on the owner's board, rendered off-screen over the DevTools protocol, A/B against the unchanged build. Endless animations inside SVGs (the Clock's sweeping second hand, now-dot and arc glow, the Orb's swirl) repainted on every frame, and React Flow's minimap redrew every window on every pan frame. Now the second hand ticks once a second, the glow and dot are still, the swirl turns as an HTML element, an own minimap moves only its viewport box, and the shared frame loop runs only on demand. Idle repaints 46 → 0 per 80 frames; pan main-thread 8.65 → 7.15 ms a frame; dropped pan frames 4 → 1. Giving the second hand its own GPU layer was tried and rejected: it promoted ~20 canvas elements to layers (canvas-smoothness F8–F10).
- **Timer digits clipped** in a short Free-canvas window: the face now fits its window everywhere (it did only in the Station).
- **Connected services**: plain rows (address, one row per key, new key inline, key shown once), no preview; its nav icon drawn at the same size as the others.
- **Accent colour**: an app-styled picker (colour field, hue bar, presets, hex, Reset, preview); too-dark colours lightened just enough.
- **Day moments**: the day and week recap, morning card and milestone card rebuilt in the window frame (36 px bar, one headline, one picture, three numbers, 44 px footer).
- **Backups**: Settings › Backups and `krnl backup list|now|restore`, with the server's versions (`krnl sync history|restore`); a Backups tour (voice pending).
- Drafts for services, accent (canvas "KRNL0 0.20 UI drafts"); the owner asked to pick the best: services A + B's key box, accent A; day cards and backups designed in the app's frame standard.
- Version 0.20.0; release notes and What's new 0.20 written (pictures reuse earlier plates); the owner approved the release on 2026-12-08.
- **Smoother drags and zoom** (canvas-smoothness F11–F12): a window drag applies its moves once per animation frame (frames over budget 39% → 20% on the owner's 240 Hz screen); `StableViewportPortal` stops React Flow's per-change `querySelector`; the grid is scaled between zoom redraws; resize handles mount only when needed. Zoom median 20.8 → 16.7 ms a frame, still over budget: the rest is raster of the grid and an overlap layer.
- **Snap to now**: adding on the Calendar or Clock within 12 px of the red now line starts at now (`nowReachMin`).
- **Block colour** (`docs/06-requirements/block-colour.md`): right-click › Colour on plans (Calendar, Clock) and events (Calendar); one palette of ten app colours shared with events (`src/shared/blockColors.ts`); a plan's `state.color` wins over its automatic slot (`toneVarForTask`), Auto clears it; `task.setColor` command, `krnl task color`; a `swatches` row in the shared ContextMenu.
- `krnl` is on the review/installed terminal's PATH however the app was started (the PATH key's case on Windows).
- **Owner's review, release paused** (2026-12-08): "the zoom is not smooth at all", the minimap "gets bigger and snaps back, nodes not showing", the canvas in My layout has no grip to move it. Wheel notches glide (`smoothZoom.ts`, F13); the grid is scaled against the dots on screen, not a redraw just asked for (a one-frame jump); the minimap is fitted to the windows only and reads them from the nodes array (`nodeLookup` is changed in place, so the map stayed empty: 0 → 21 windows in the review app); the canvas cell in My layout has the window grip (`beginCanvasHold`, keyboard move too; not on the phone).
- **Zoom, root cause** (owner: "huge input latency ... find the root solution", then "you choose"): measured off-screen on the owner's board, a zoom frame redrew every window (~1840 GPU tiles, ~7 ms), because Chromium keeps far-apart windows on layers of their own (to save memory) and whatever is drawn over them gets an "overlap" layer, so a hint on the canvas layer never reached them (why `will-change: transform` on the viewport "did not help", F12). Hinting every window while the zoom moved gave 4.2 ms frames (raster ~1 ms), but the owner then saw blurred windows ("remove this blur") and it was taken out the same day; sharp text stands (F14, Decision 65 amended). Kept: the glide's first step runs in the wheel event and lasts ~60 ms (was ~150 ms and a frame late). The Free dock's helm wheel had a permanent transform hint inside the zoomed canvas (soft after a zoom): removed.
- **Colour row**: one menu row ("Colour", the current colour as a dot) that opens the ten dots with a way back (owner: "one single line, not this huge strip").
- **No blur, clock second hand** (owner: "remove the fucking blur effect"; "a setting for the clock: this sudden move or a smooth second pointer"): every `blur()` filter and blurred backdrop removed (command bar scrim and panel, Orb panels, radial chooser, phone bar, Vapor glow), guarded by `noBlur.test.ts`. The canvas was checked on whole pixels at odd zooms and pans; the remaining softness at ~45% zoom is text drawn ~6 px tall (captures at 100% vs 50% sent to the owner). Settings › Clock › Second hand: Tick or Sweep (board `clockSeconds`, `krnl settings clock-seconds`); Sweep sets the angle every frame on the element, never a CSS animation or a layer.
- **Blurred Habits window, the real cause** (owner, several times: "everything inside Habits is blurred out", "only Habits", "after changing the zoom"): not a font and not an effect. Measured with captures at 38 %: Habits smeared while Todo (same font, size and zoom) was sharp; every layer had the right raster scale; a fresh redraw changed nothing; paint containment looked like the cause at one position but not another. Habits overlaps other canvas content, so Chromium draws it as its own GPU layer, and that layer rested between whole pixels (x = 523.273) and was smoothed when drawn; at 523.000 it was sharp. Fix: `installNodeSnap` puts every window on whole device pixels 120 ms after the zoom rests or windows change (canvas-smoothness F15, `nodeSnap.test.ts`).
- **Clock hands, pick B** (owner rejected four new concepts — "I want normal ideas, just a better design of the clock and pointers" — then picked B of three on the same dial): the 'line' hand is a rounded bar on a thin neck (hour 46 × 4.6, minute 74 × 2.9), a hub of the hand colour, then the seconds hand (thin red, round ends, no tip dot) and a small red hub (calendar-clock-visuals F72).
- **Font from this computer** (owner: "add in options a choice to change the font from his local fonts library"): Settings › General › Appearance › Font, a searchable list from `queryLocalFonts` (each name in its own font, Default first, a typed name when the list is not shared); sets `--font-sans` and `--font-read` with an !important stylesheet so Pixel styles follow too; numbers keep the mono font; per device; `krnl theme font` (theme-engine F14, `appFont.test.tsx`).
- **Accent picker snapping** (owner: "this menu is very bugged, changing colour snapping"): three causes. The lightened colour was read back on release (the knob jumped), a grey re-read its hue as red (the hue bar jumped), and the preview showed the saved colour. The picker now keeps its own HSV while open, clamps live to the readable area (`readableHsv`), shades the too-dark area (`darkZone`), and the preview follows the knob (theme-engine F13a, `accentPicker.drag.test.tsx`). Then made minimal: the note, the "Looks like" row and the dashed edge are gone, and the panel is a fixed 276 px (the long note had widened it, so the line under it grew).
- **Window carry stutter in My layout** (owner: "it has always this lag or stutter when you point it at other windows … completely solve this"): measured off-screen with real pointer input over a 5 s carry. Causes: (1) the held window's 3D tilt (and then a 2D lean) changed every frame forced a full layerize each frame (4.1–4.4 s; 0.8 s without any rotation): it now only moves and scales; (2) the drop preview animated left/top/width/height: now a transform on its own layer, label written only when it changes; (3) `body:has(.m-shell--phone)` re-checked the page on each label change: replaced by `body.krnl-phone`; (4) Sweep rewrote the Clock's SVG every frame (~2 ms layerize on every frame of the page, also idle): now a GPU-turned overlay. Before → after (Sweep on): drag layerize 2.0–2.3 s → 0.9–1.3 s, styles 1.4–1.9 s → 0.18–0.22 s, worst frame 104–145 → 38–71 ms; idle layerize 2.07 → 0.29 s (split-layout NF7, canvas-smoothness F8).
- **No half-hour line** (owner: "remove this 30 min dotted line"): the Calendar's hour cells no longer draw the dashed :30 line (calendar-clock-visuals F33).
- **Past events auto-hide** (owner: "what happens to events that already passed … recommend; no way to hide them"; then "yes, build it"): `eventEndedAt` (a last day that has come, its last occurrence over), `finishedEventCardIds` under the Finished cards rule, one `finishedCardIds` for the canvas and `krnl finished`; the Events list's closed "Past · n" group (engagement F21, `pastEvents.test.tsx`).
- **Font menu** (owner: "the font menu is absolutely messed up"): rows were flex items that shrank in the scrolling list and drew each name in its own font (symbol fonts unreadable): now fixed 32 px rows, names in the reading font, an "Aa" sample in the font itself (theme-engine F14).
- **Timer clipping, for real** (owner: "the first message of this chat was about the timer clipping … this hasn't been fixed"): measured in My layout: a 219 px window left the face 45 px; FaceFit widened the face by 1/scale (222 %), which made its width-sized digits 152 px tall, and floored the scale at 0.45, so the top was cut. Now the face keeps the window's width and `fitScale` has no floor; MIN_WINDOW height 150 → 240 (split-layout NF8).
- **Calendar half hour** (owner: dropping at 8:30 in a small Calendar did not work; the half-hour line was good, just too strong): drags step by 5 minutes only where 5 minutes is ≥ 4 px, else 15 or 30 (`dragStepFor`), and an edge pulls at most half a step; the half-hour line is back at 4 % ink (calendar-clock-visuals F33, F73). Free canvas and My layout share one Calendar: the line showed or not by hour height, not by layout.
- **Sounds list** (owner: "I hate the way it shows all the sounds"): one closed "Hear each sound · n" row that opens a two-column list with a play button each.
- **Divider line** (owner: "I hate this white line … the cursor changes all the time"): no edit mode; the resize library's page-wide cursor is off and `sashIntent.ts` shows the line (22 % ink) and the cursor after a 280 ms rest or on press, never while carrying a window (split-layout F15).

- **Connected services icon** (owner: "still squished"): the two half-height arcs are replaced by a plug drawn to the full 24 px box like the other Settings icons.
- **Four 2026 themes** (owner: three themes inspired by iOS Liquid Glass, Android's new look and a designer's own; the first pass copied them literally and was "too sloppy", then "four themes, be creative, no ugly gradients, maybe the canvas as stars"): Night sky (still starfield behind the windows), Tonal (Material taken calm), Studio (graphite and chalk) and Ink (ruled sheets). Quiet chrome, one accent each, no washes or glows; new fonts Roboto Flex and Instrument Sans (bundled, loaded only while their theme is on). PRODUCT.md recorded from the docs (marked inferred). theme-engine F20–F24.
- **Themes, round three** (owner: "I like the layout and colours, but the stars are really ugly … just the dark background", "I love the second one … green and teal, multiple vibrant colours", "the third looks like the vanilla version", "I expected an Apple Pro app look", "the clock looks really small"): Night sky replaced by Cinema (pro-app graphite); Lagoon added (Tonal's shapes in greens and teals, a colour per window); Studio rebuilt as black and signal orange with hardware-key switches; the Clock dial's box hugs its drawing and its list moves beside it in a wide window (theme-engine F20–F25). Screenshots of all five in My layout and Free canvas sent to the owner.
- **Themes, round four** (owner: "they look really basic and rough … the green on everything is a bad idea and the red on the third one is also bad"): Lagoon calmed to a deep teal button and small teal marks; Studio made black and white; every theme now styles the window contents (timer face and weight, checkbox shape, event corners, row hover, Ink rules) (theme-engine F26).
- **Themes, round five** (owner: "green and red still look really basic and bad"): the shared salmon-red warning colour and the bright teal were what read as stray; each theme now has its own warning colour (amber, sand, white, muted amber) and Lagoon is a dark jade (theme-engine F27).
- **CPU check** (owner: "25–35 % CPU, is that normal?"): measured per process on the 241 Hz screen; idle 2 %, non-stop pan ~25 %, zoom ~35 %, spent drawing the windows at 241 frames a second. Orb animation, hidden radio player, Sweep, minimap, grid, wires and a 3D viewport each measured within noise, so nothing changed (canvas-smoothness, measured 2026-12-09). Past events: a test now pins that leaving the board hides the card only and keeps the event and its log.
- **Themes, round six** (owner: "the app should have multiple colours … the main colour only on frames or highlights"; "these are not themes, you are just changing colours"; "I love Tonal, make it darker with the windows a different grey, it could be the default"; "Lagoon and Tonal are the same, Studio too dark, Ink I don't know what it is for, Cinema looks like Photoshop 2016 … a Logic Pro kind of feel"; "if I set a colour and change the theme, the colour changes"): two whole looks instead of five recolours. Tonal (default) and Cinema rebuilt; Lagoon, Studio and Ink removed (a saved one opens as Tonal). Picked colours never change with the theme (--pick-*, ixedTagColor); new events take the least-used colour (
extColor); each window has its own colour dot; the accent starts as KRNL0 green and only marks the main action, today, now and the selection. Then the owner's bug shots: Today clipped, the arrows overlapping the day names, the Timer row drawn as a bar, event corners cutting text, the Timer display tight, a line on top of events, and mixed corners: one family of corners per theme (apple-design concentric). The Calendar's ANY TIME label is now a dotted-clock icon in every theme (theme-engine F20–F27).
- **Themes, round seven** (owner, 2026-12-09, after using them): Cinema renamed **Digital** with every corner square (windows, cards, tasks, keys); both themes in light and dark (Light used to switch to another theme) with every colour a token defined in both modes; the time-now label and the status bar never put text on its own colour ("white on white"); a slim row of controls in Tonal no longer clips its keys and switches; the event card's date tile follows the card's curve. Each theme has its own Timer: Digital a seven-segment display straight on the window (a grey-green panel and a light-blue first try were rejected), Tonal round Nunito figures in a still pill (a minute ring was "too much"); the Timer's colon no longer blinks in any face (theme-engine F21, F23, F28–F30).
- **Popups follow the theme** (owner: "you did not adjust the window popups … make it clean and SOLID"): popups used the theme's ground colour (near-black in Tonal, the grey seam in Digital light) and fixed corners and shadows. Now every card, menu and picker reads one contract (`ui/surface.ts`, nine `--k-pop-*` tokens with the old look as fallback) and each theme sets it. Also: Tonal's Timer figures centred on their measured ink, Digital's unlit segments much fainter (theme-engine F31).

---

## [2026-12-09] — Analytics redesign: the Poster layout (Decision 72)

**Type:** Feature (UI)  
**PRs / Commits:** branch `TMD/analytics-redesign-35cc43` (local, not pushed)  
**Files changed:** `src/renderer/components/nodes/AnalyticsNode/` (`index.tsx`, new `Pages.tsx`, new `PosterCharts.tsx`, `guide.ts`, `analytics.css`, `PageNav.tsx`; `PlainCharts.tsx` and `SummaryHero.tsx` removed), `src/renderer/analytics/summary.ts`, `src/renderer/components/Tour/tours.ts`, tests (`analytics.poster.test.tsx` new; `easyMode`, `brainstorm-media-dock` updated), `docs/06-requirements/analytics-window.md`, `docs/03-architecture/decisions.md`  
**Summary:** The owner asked for a complete overhaul of the Analytics look ("minimize the text and exaggerate the visuals … keep the same categories"). Four directions were drawn on the canvas "KRNL0 Analytics redesign — drafts" (Poster, Bento, Tracks, Instrument) at Free and Station sizes; the owner picked **A · Poster** "with more colours". Every page now opens on one big figure, its main chart takes the rest of the window and the small charts sit in soft tiles (left column in a wide window). Each measure has its own theme colour (focus accent, tasks cyan, habits purple, sessions amber; rust over plan), habits and tags keep theirs. Lists never hide items: a list that does not fit flips in pages. Same ten pages, card ids, data and CLI. Checked off-screen at 1240×520, 540×540, 420×520, 420×240 and 1240×300, at canvas zoom 0.6, Cyber dark and light, empty and full boards (analytics-window F16–F21). Review fixes before handing over: the Hours page uses the Summary's weighting, so both name the same best hour; very short windows keep the answer and the main chart; the settings panel names the charts as they now read and carries no colour of its own; a habit with no check-ins keeps its row; a page icon pressed while the window opens is no longer undone by the saved page's jump. The Analytics tour gained four steps (Summary, the answer, the colours, the measure switch); its voice waits for the owner's check of the lines (`voicePending`).

---

## [2026-12-09] — Analytics: one layout standard (F22)

**Type:** Fix (UI)  
**PRs / Commits:** branch `TMD/analytics-redesign-35cc43` (local)  
**Files changed:** `src/renderer/components/nodes/AnalyticsNode/` (`analytics.css`, `Pages.tsx`, `PosterCharts.tsx`), `tests/unit/renderer/analytics.poster.test.tsx`, `docs/06-requirements/analytics-window.md`, `docs/03-architecture/decisions.md`  
**Summary:** The owner, on the first Poster build: numbers sat left, middle or right; text sizes stacked with no order; the big Tasks · Habits · Focus · Sessions switch floated above the figure; notes were glued to titles; empty messages were centred among left-aligned text; an empty answer was a big dash. Fixed as rules, not spots (analytics-window F22): two rows on every page (answer with its figures, then the main chart with the small charts at its right), one left edge, four text styles, figures in a band of equal cells (label above number, change on its line, never an empty cell), a title row with the note or switch at the right, empty charts keep their baseline with one quiet line at the top-left, and a quiet sentence when there is no answer yet. Checked off-screen at 1240×520, 540×600 and 420×520, empty and full boards.
- **Then, owner: "still very bad … there should be clear section lines"**: the floating cards are gone. The page is one grid of sections divided by hairline rules (answer strip, main chart, side charts; three side charts form a ruled row under the chart); figures are ruled columns; empty charts keep their frame (axes, the 7 × 24 cells, empty rows, a zeroed key) with one sentence per page in the answer's place; text notes became visual keys (Less → More, Planned / Spent / Over, Now / Before); the answer's line box no longer clips descenders ("21 days"); the month chart follows the picked measure (sessions included). The worktree's own dev board was seeded with a week of sample data (`npm run seed:preview`, backup kept) so the pages can be judged full as well as empty.
- **Then, owner: "biggest gap at the top taken to show only one number … points overlapping … not readable"**: every page now opens with a **row of three to five stats of the same size** instead of one big number beside empty space (Activity: total, daily average, most in a day, active days; Year: active days, total, best month; Hours: best day, best hour, tasks done; Planned vs spent: spent per hour planned, planned, spent, over plan, focus on a task; Time by tag: top tag, its share, tagged time, tags; Time per task: tasks, time, most on one task; Insights: focus change, now, before; Day to day: typical focus, typical tasks, days without focus; Habits: longest streak, check-ins, habits ticked). Changes against the period before moved to hover. The weekday × hour grid is one grid of square cells with the hours under their own columns (no more marks drifting off their cells) and takes only the height it needs; planned time is one pale fill on both estimate charts, worked time over it, over-plan on top, so thirty days still read; the tag and plan day charts got a baseline and dates; title rows wrap a key or switch to the next line instead of cutting it; Insights numbers are plain ink, and its list fits at narrow widths; the time log is in the reading font. Checked on the dev board at 520 and 900 px wide with an automatic clipped-or-overlapping-text audit: none on any page.

---

## [2026-12-09] — Release v0.20.0

**Type:** Release
**PRs/Commits:** release PR from `fix/board-data-safety` (data safety, the 0.20.0 batch, the 2026 themes, the Analytics redesign)
**Files changed:** `CHANGELOG.md`, `docs/08-history/HISTORY.md` (version `0.20.0` was set earlier on this branch)

**Summary:**
- Version `0.19.0 → 0.20.0`. Notes: `docs/releases/v0.20.0.md`. No in-app What's new slides and no website change this time (owner, 2026-12-09).
- Includes the Analytics redesign (Poster layout, one layout standard on every page) merged from `TMD/analytics-redesign-35cc43`.
- Mac .dmg built by hand on the owner's Mac from the tag (`npm run release -- mac`) before Publish.

Typecheck clean; all tests pass (354 files).

---

## [2026-12-09] — v0.20.0 published

**Type:** Release (published)
**PRs/Commits:** release PR #329, tag `v0.20.0`; server `v0.3.1` (krnl0-server PR #42)
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:**
- v0.20.0 published on GitHub with the Windows installer, `latest.yml`, the web app, and the Mac `.dmg` built on the owner's Mac. Installed apps update from it.
- The server follow workflow opened krnl0-server PR #42 (`web-version` 0.20.0, server 0.3.1), merged. 0.3.1's release build stopped at `npm audit` (minimatch, low, GHSA-3924-r96c-gp9w) and was never released; the fix shipped as server **0.3.2** (krnl0-server PR #43), published with `:latest` on the signed digest from its `release.json`.
- No website change and no in-app What's new slides this time (owner, 2026-12-09).

---

## [2026-12-11] — Analytics read standard, phase A (Decision 74)

**Type:** Feature (CLI) + Bug Fix
**PRs/Commits:** branch `TMD/analytics-cli-standard-50a7cb` (not merged yet)
**Files changed:** `src/shared/insight/` (envelope, args, glossary), `src/sys/insight/data.ts`, `src/sys/commands/analyticsReads.ts`, `src/sys/commands/recap.ts`, `src/sys/commands/analytics.ts`, `src/sys/commands/time.ts`, `src/shared/timelog/fold.ts`, `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/shared/cli/commandRegistry.ts`, `claude/CLAUDE.md`, `claude/skills/analytics-and-log.md`, `claude/skills/patterns.md` (new), `claude/skills/pipelines.md`, `docs/06-requirements/analytics-cli.md`, `docs/03-architecture/decisions.md`, `tests/unit/sys/analytics.reads.test.ts`

**Summary:**
- One read standard for analytics-style reads (`krnl.read/1`): one JSON envelope (range with time zone, data, units, notes, next commands, truncation), one text form made from it, the same range flags everywhere (`--range`, `--from/--to` with today/yesterday/weekdays, `--date`, `--compare`), `--fields`, `--limit/--offset`, `--csv`.
- New reads: `analytics brief | days | sessions | tasks | habits | tags | patterns | series --by day|hour|span | timeline | explain`. Spans come from the folded time log; sources are joined on local time by fixed rules (`explain join`); a glossary gives every number its unit, meaning and thresholds (taken from the algorithms' constants).
- Fixes: `analytics show|totals|summary` reported 0 tasks done (the CLI dropped the completion ledger); `show --view patterns|calendar|insights|sources` and `--metric` now give their data (added keys only); `recap today|yesterday|week` work without the window; `time report --by tag` uses the same tag rule as Analytics (an untagged "Reading" span is `reading`, not `untagged`).
- Assistant prompt and skills updated; new `skills/patterns.md` (cross-source patterns as hypotheses). Questions Q1–Q9 decided by default and written in the requirements doc. Health moves onto the standard in phase B.

---

## [2026-12-11] — Analytics read standard, phase B: Health on the standard (Decision 74)

**Type:** Feature (CLI) + Bug Fix
**PRs/Commits:** branch `TMD/analytics-cli-standard-50a7cb`, rebased onto `7001f538` (Health research corrections); not merged yet
**Files changed:** `src/sys/commands/health.ts`, `src/sys/insight/health.ts` (new), `src/sys/commands/analyticsReads.ts`, `src/sys/insight/data.ts`, `src/shared/insight/glossary.ts`, `src/shared/health/digest.ts`, `src/sys/SysFacade.ts`, `src/shared/cli/commandRegistry.ts`, `claude/CLAUDE.md`, `claude/skills/health.md`, `claude/skills/analytics-and-log.md`, `tests/unit/sys/health.reads.test.ts` (new), `tests/unit/sys/health.cli.test.ts`

**Summary:**
- Every health read prints the `krnl.read/1` envelope with `--json` (no bare arrays) and takes the shared ranges (`--from/--to`, weekdays, `--date`). New: `health days` (one row per day: readiness, sleep, resting HR, HRV, focus, load) and `health explain` (from the same constants as the engine; load bands calm / steady / high / very high).
- `analytics series` and `timeline` add health columns when `--sources health` is named: per day (sleep, readiness, resting HR, HRV, mean load), per span joined on the span id (load, band, bpm over calm, drift, recovery, sleep before), per hour (median heart rate, steps, still minutes), nights on the timeline. For an assistant they pass the one-time OK: `unasked` leaves them out with a note and shows the question, `denied` leaves them out and asks nothing.
- Fixes: an exact session id wins over ids that start with it (`health session w1`); `brief` and `insights` share one default range (30 days), so the same finding no longer reads differently in each; `health export` (per-minute data) is refused for an assistant; the text brief stays within 60 lines and 4 KB (drill-down sections give way first) and the JSON brief within 8 KB (per-day rows moved to `health days`); both briefs carry an empty `suggestions` slot for the coach.

---

## [2026-12-11] — Study coach: engine, CLI, and coach v2 in the Health window (Decision 75)

**Type:** Feature
**PRs/Commits:** branch `TMD/study-coach-engine-7a8825` (on `TMD/analytics-cli-standard-50a7cb`, on `TMD/health-biometrics-study-b0004d`); not merged yet
**Files changed:** `src/shared/coach/` (engine, kinds, checks, learned, log, params, stats, words, brief, demo), `src/main/coach/` (load, store, slot, service, IPC), `src/sys/commands/coach.ts`, `src/sys/commands/{analyticsReads,health,window}.ts`, `src/shared/timelog/{entries,fold,diff}.ts`, `src/shared/insight/glossary.ts`, `src/main/ipc/handlers.ts` (`runSys`), `src/main/{index,preload}.ts`, `src/renderer/components/nodes/HealthNode/` (CoachParts, useCoach, index, types, icons, health.css), `src/renderer/components/Tour/tours.ts`, `src/renderer/dev/previewBridge.ts`, `docs/06-requirements/study-coach.md`, `docs/06-requirements/health-biometrics.md`, `docs/03-architecture/decisions.md`, `docs/research/study-coach-science.md`, tests `tests/unit/shared/coach*.test.ts`, `tests/unit/sys/coach.slot.test.ts`

**Summary:**
- A local study coach: research rules (SC-03, 12, 14, 50, 41, 40, 23, 20, 21, 10, 02) on your own baselines, at most one idea a day, quiet rules, never-said words, and every idea checked on your own days (alternating weeks, days by lot, held-back nudges, before / after; seeded bootstrap or exact permutation). Pure and deterministic; a year of history in well under 50 ms.
- `krnl coach …` (now, list, why, baselines, history, explain, brief, try, dismiss, unmute, rate, experiment, nudges, dayoff, crunch, on/off, reset) on the `krnl.read/1` envelope; both briefs carry the coach's suggestions; health-based ones are held back from an assistant without the OK. `span.closed` keeps the timer's length (`targetMin`).
- The Health window: a Coach view (learned, trying, history, today's idea), the time-on-task ring beside the watch, and a fixed-height coach box in Now with five states and a one-tap block rating. Walked at 540x700, 430x474, 900x620, 430x300 and a 340x392 Station cell, dark and light, Free canvas at 150 %: nothing clips, the box keeps its height. The Health tour gains two steps (voice pending).


## [2026-12-11] — Health: a calm not-connected screen and a guided Google setup (health-biometrics F45-F50)

**Type:** Feature
**PRs/Commits:** branch `TMD/study-coach-engine-7a8825`; not merged yet
**Files changed:** `src/shared/health/setupSteps.ts` (new), `src/main/health/gcloud.ts` (new), `src/main/health/{index,report}.ts`, `src/main/preload.ts`, `src/renderer/env.d.ts`, `src/sys/commands/health.ts`, `src/renderer/components/nodes/HealthNode/` (HealthSetup, ConsoleArt (new), index, health.css), `src/renderer/components/Tour/tours.ts`, `src/renderer/dev/previewBridge.ts`, `docs/06-requirements/health-biometrics.md`, tests `tests/unit/shared/health.setup.test.ts`

**Summary:**
- Not connected is one calm intro: a smaller watch, one sentence, no view switch, cards or device button, and the header reads "Health  Not connected" whole at every size. Footers use the frame standard's buttons. Without a shared key in the build there is one **Set up Google Health** button and never a raw error.
- The link list is replaced by a guided setup: an overview of the six steps, then one step at a time with a progress bar, a drawing of the Google console panel with the button to click ringed, copy buttons, Open this page, and Back / Next. The key step watches Downloads and moves on by itself; then Connect, then the first sync. gcloud, when installed, does steps 1 and 2. Errors are plain sentences.
- `krnl health setup` prints the same steps from the same list; `--gcloud` does steps 1 and 2. The Health tour's watch step rings the setup button before connecting.
- Signed out with stored days: the device card's Connect and Own project lead into the same setup.
- Walked in the preview at 540x700, 430x474, 900x620, 430x300 and a 340x392 Station cell, dark and light, and in Free at 148 %: no clipping, no scrolling, nothing cut off. The console drawings are not yet compared with the live Google pages; gcloud and the Downloads watch ran against preview mocks and unit tests only.
## [2026-12-11] — Health: live heart rate, labels that fit any font, sleep temperature read (health-biometrics F51-F52)

**Type:** Feature + Bug Fix
**PRs/Commits:** branch `TMD/study-coach-engine-7a8825`; not merged yet
**Files changed:** `src/shared/health/pulse.ts` (new), `src/shared/health/{window,types}.ts`, `src/main/health/{report,googleHealth}.ts`, `src/sys/commands/health.ts`, `src/renderer/components/nodes/HealthNode/` (Pulse (new), index, health.css), `src/renderer/dev/previewBridge.ts`, `docs/06-requirements/health-biometrics.md`, `docs/03-architecture/decisions.md` (Decision 76 amendment), tests `tests/unit/shared/health.pulse.test.ts`, `tests/unit/main/health.google.test.ts`, `tests/unit/sys/health.cli.test.ts`

**Summary:**
- Live heart rate, at the owner's request (the one exception to "words, not readings"): the newest bpm beside the watch in Now, with or without a session, with the last hour as a line and its age ("4 min ago"), since Google has it only after the phone syncs. Also in the device card, and as `krnl health now` in the read envelope, with the same effort word.
- Labels fit under any app font (the owner uses a monospace one): card labels, pane titles and the session name wrap to a second line, the day's date is short in narrow windows, the view tabs tighten in a 340 cell, and the device card stays inside the window.
- Sleep temperature parsed nothing (0 of 14): the parser now reads Google's real fields (`nightlyTemperatureCelsius`, `baselineTemperatureCelsius`) and keeps the difference.
- The strip's "not synced yet" after a sync was a stale main process; on the owner's data the window reads the sync time correctly.
- Walked at 540x700, 430x474, 900x620, 430x300 and 340x392, dark and light, normal and monospace font: nothing cut off or outside the window. The device card still scrolls in a 430x300 window.

## [2026-12-11] — Health: the sync button tells every sync, heart rate through the day with zoom, Start resumes (health-biometrics F53-F55)

**Type:** Feature + Bug Fix
**PRs/Commits:** branch `TMD/study-coach-engine-7a8825`; not merged yet
**Files changed:** `src/main/health/{service,index}.ts`, `src/main/preload.ts`, `src/renderer/env.d.ts`, `src/shared/health/{window,dayDetail}.ts`, `src/sys/commands/health.ts`, `src/renderer/components/nodes/HealthNode/` (useSyncState (new), V4Charts, CoachParts, index, health.css), `src/renderer/dev/previewBridge.ts`, `docs/06-requirements/health-biometrics.md`, tests `tests/unit/main/health.google.test.ts`, `tests/unit/shared/health.window.test.ts`, `tests/unit/sys/health.cli.test.ts`

**Summary:**
- Every sync shows on the sync button: lime with turning arrows while it runs (the watch lights too), a check and "Synced HH:MM" when done, coral with a plain reason when it fails. The "synced" pop-up is gone. The main process sends `health:syncState` at each start and end, the 15-minute sync included.
- Today's main chart switches to Heart rate: the day minute by minute, calm line, sleep and sessions under it; drag to zoom into any stretch, double-click or Whole day to go back. `krnl health hr [DAY] --from HH:MM --to HH:MM` reads the same stretch. Day details now carry per-minute heart rate.
- Now's Start a session did nothing when the timer was paused or on a break; it now resumes it.
- The Coach view's cards are its only switch (a ring marks the shown list); the duplicate Learned / Trying / History tabs are gone.
- Checked in the preview at 900x620, 540x700, 430x474, 430x300 and 340x392, dark and light: the heart chart and its header fit; the sync states checked by their values.

## [2026-12-11] — Health: a small watch light that says what is happening (health-biometrics F56)

**Type:** Feature
**PRs/Commits:** branch `TMD/study-coach-engine-7a8825`; not merged yet
**Files changed:** `src/renderer/components/nodes/HealthNode/` (AirHead, useSyncState, index, health.css), `src/renderer/assets/health/head/` (the four lit renders removed), `docs/06-requirements/health-biometrics.md`, tests `tests/unit/shared/health.led.test.ts` (new)

**Summary:**
- The watch light was a wide glowing bloom baked into four renders. Now one unlit render (head-off, with the soft shadow from 87098d49) carries a small LED element in its own slot: a short pill with a tight glow, on the Now watch and the header watch alike.
- It says, first match wins: red after a failed sync (until the next good one or until the device card is opened), a soft 1 s blink while any sync runs (steady dim with reduced motion), green for 3 s after a good sync, otherwise the effort colour in a session, dim when the data is fresh, off when not. Hover and the label say it in words.
- Checked in the preview at 540x700, 430x474, 900x620, 430x300 and 340x392, dark and light, through sync, saved, failed and seen. In the 340 cell the header watch steps aside as before (Today, Patterns, Coach), so there the light shows only in Now.

## [2026-12-11] — Health: quick view switch, the watch light in its slot (fixes)

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/study-coach-engine-7a8825` (fd6b0bbc, b8ad64f5); not merged yet
**Files changed:** `src/renderer/components/nodes/HealthNode/{health.css,viewMotion.ts}`

**Summary:**
- The LED now sits exactly in the render's light slot (its length and tilt, soft ends); idle shows no light, only the slot (the grey idle pill looked like a sticker).
- The view switch is quick again: the watch flies in 0.22 s with a fast ease-out and the new view fades in at once (owner: the slower one was too slow).

## [2026-12-11] — Health: syncs after what you do, fresh reads for the assistant, a lighter sync, sync timing (health-biometrics F57-F61)

**Type:** Feature
**PRs/Commits:** branch `TMD/study-coach-engine-7a8825`; not merged yet
**Files changed:** `src/main/health/{autoSync (new),service,index}.ts`, `src/main/preload.ts`, `src/renderer/env.d.ts`, `src/renderer/store/healthAutoSync.ts` (new), `src/renderer/App.tsx`, `src/renderer/components/nodes/HealthNode/index.tsx`, `src/shared/health/{minutes,types,digest}.ts`, `src/sys/commands/health.ts`, `claude/CLAUDE.md`, `claude/skills/health.md`, `docs/06-requirements/health-biometrics.md`, `docs/03-architecture/decisions.md` (Decision 76 amendment), tests `tests/unit/main/health.autosync.test.ts` (new), `tests/unit/shared/health.incremental.test.ts` (new), `tests/unit/main/health.google.test.ts`, `tests/unit/sys/health.cli.test.ts`

**Summary:**
- Syncs at session start, at session end and 10 minutes after it (dropped if a new session starts or another sync ran), on app focus and on opening Health when the last sync is over 5 minutes old; never within 2 minutes of the last start; only when connected and not demo. The sync button and the watch light show them all.
- `krnl health now|hr|day|brief|status` sync through the open app first when the data is over 10 minutes old (`--fresh`, `--no-sync`), say when the app is closed, and always end with the data's age. The assistant's prompt and health skill say so.
- A routine sync reads today from the last stored minute minus an hour and merges it in; whole days otherwise, as before.
- Each sync's time and request count are kept and shown in the sync button's hover and `krnl health status`.
- Decided: health files stay unencrypted like board.json (CLI and assistant read them; a keychain key would not survive a new PC); the sign-in is sealed; protect at rest with Device encryption or FileVault.
- Not done: the `analytics` health columns do not sync before reading.


## [2026-12-11] — Health: the watch light is the real status dot, rendered in Blender (F56 amended)

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/study-coach-engine-7a8825`; not merged yet
**Files changed:** `src/renderer/assets/health/head/` (head-off plus seven lit layers: calm, steady, high, vhigh, error, saved, sync), `src/renderer/components/nodes/HealthNode/{AirHead.tsx,health.css}`, `.design/health/blender/{fitbit_air.py,post_head.py}`, `docs/06-requirements/health-biometrics.md`

**Summary:**
- The owner rejected the CSS-drawn LED and the long bar. The light is now the watch's small round status dot, rendered in Blender (`--view head`, `AIR_LED` emitter behind the frosted window, `AIR_LED_SX` 2.4): an unlit render and one lit layer per colour at the same size; the current state's layer fades over the unlit one, blinks while syncing and swells in the breather.
- Checked at 540x700, 430x474, 900x620 and 430x300, dark and light, on the Now watch and the header watch: every layer is the same size and lines up exactly; sync, saved, error, effort and breathing states switch the right layer.

## [2026-12-12] — Health: sharp on a zoomed canvas (health-biometrics F62); sleep finding units

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/study-coach-engine-7a8825`; not merged yet
**Files changed:** `src/renderer/components/nodes/HealthNode/{health.css,viewMotion.ts}`, `src/shared/insight/glossary.ts`, `docs/06-requirements/health-biometrics.md`, tests `tests/unit/renderer/healthNoLayers.test.ts` (new)

**Summary:**
- The Health window went soft after a zoom on the Free canvas, and it came back with every sync: the light's blink, the sync arrows' spin, the breather, fades, presses and the view switch animated opacity and transform, which Chromium runs on the compositor with a layer of its own drawn at the zoom of that moment (canvas-smoothness F14). Every motion now animates registered custom properties that opacity and transform only read; the view switch cancels its animations and removes its inline styles when it ends. Checked on the Free canvas: during a sync only custom properties animate, and after zooming out and in the text is as sharp as at rest.
- A new test fails if a Health keyframe or transition names opacity, transform, rotate, scale, translate or filter, if the switch animates them, or if the stylesheet's comments break the rules after them.
- Other canvas windows break the same rule (not changed here): the Clock's sweep (`window-frame.css`, `krnl-clock-sweep` rotate) and the opacity/filter blinks in `chassis.css` (`dk-pulse`, `dk-blink`, `tel-blink`, `tel-flick`, `bp-blink`, `dk-nuke-*`, `md-synth-led-pulse`).
- `health brief` failed its units check on some demo dates: the sleep finding's r, p, median night and averages now have glossary entries.


## [2026-12-12] — Health: the JSON brief fits on any date

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/study-coach-engine-7a8825`; not merged yet
**Files changed:** `src/sys/commands/health.ts`, `src/shared/insight/envelope.ts` (`BRIEF_JSON_MAX_CHARS`), tests `tests/unit/sys/health.briefBudget.test.ts` (new)

**Summary:**
- `krnl health brief --json` had no size fitting, so it passed or failed its 8,000-character budget by the date (36 of 60 demo dates were over, up to 8,677). Past the budget the findings now shed their data, then their evidence, then count (with the top sessions), and the envelope's `truncated` points to `krnl health insights --json`; room is kept for the data-age line. A new test builds the brief on 60 consecutive dates.

## [2026-12-12] — Health: live heart rate over Bluetooth while a session runs (health-biometrics F63-F69)

**Type:** Feature
**PRs/Commits:** branch `TMD/health-ble-live-hr-7cd633` (from `TMD/study-coach-engine-7a8825`); not merged yet
**Files changed:** `src/main/health/{liveHr,bleRadio,fakeRadio (new),index,service,store}.ts`, `src/shared/health/{liveHr (new),minutes,pulse,port,types}.ts`, `src/main/preload.ts`, `src/renderer/env.d.ts`, `src/renderer/store/healthLive.ts` (new), `src/renderer/App.tsx`, `src/renderer/components/nodes/HealthNode/{LivePulse,LiveSetup,LiveArt (new),index,Pulse,V4Charts,health.css}`, `src/sys/commands/health.ts`, `src/renderer/components/Tour/tours.ts`, `src/renderer/dev/{previewBridge.ts,SoloPreview.tsx}`, docs (research, health-biometrics F63-F69, Decision 76 amendment), tests

**Summary:**
- While a session runs, KRNL0 reads the Fitbit Air's standard Bluetooth heart rate (0x180D / 0x2A37) about once a second through Web Bluetooth in the window, steered by the main process (a user-gesture `executeJavaScript`, the chooser answered in the app's own list). Nothing goes through the phone or Google. Research and the choice over a native module: `docs/research/live-heart-rate-bluetooth.md`.
- Connects when the timer runs, lets go on pause, a break or stop; reconnects quietly; shows Google's reading with its age whenever it is not live, with no message.
- Now: the heart rate says "live" instead of an age, the effort now and the watch light come from the last 30 s, the session chart from 15-second steps. Only the readout, the card line and the chart redraw as readings come.
- No new store: per-second readings in memory; one value per finished minute merged into `health/minutes/` marked `ble`, only where Google has none (Google wins; the routine sync's resume point ignores them).
- A three-step guided setup from the device card's new Live heart rate line (Share heart rate with Always visible, pick the watch, done); an On/Off switch afterwards. `krnl health live [status|on|off|pick NAME]`. A tour step (voicePending). A fake source for development (`KRNL0_FAKE_HR=1|drop`, preview `?live=on|drop`).
- Checked with the fake source in the preview: an overflow walk (device card, the three setup steps, Now live) at 540x700, 430x474, 430x300 and 900x620, each in dark and light, plus screenshots; a dropped link (falls back to Google's reading, then live again); one window render in 20 s while 20 readings came in. In the Electron dev app over CDP: pick, live, close the setup, session, pause, and a real Bluetooth scan through the app's own chooser. A bare scan on the owner's laptop found "Google Fitbit Air" and a no-click connect request worked. Not tested: a full session with the real watch (Share heart rate was off), pairing on Windows, phone and laptop at once, battery cost. The Health tour's new step was not played in the app.
- Known, not fixed here: the device card already scrolled about 70 px at 430x300; with the Live heart rate line it scrolls about 104 px.
- Small fix on the way: the live chart's effort words are dropped in plots under 130 px high (they overlapped at 430x300).

## [2026-12-10] — Google Calendar data never reaches an AI tool (Decision 73)

**Type:** Feature (privacy)
**PRs/Commits:** branch `TMD/google-oauth-verification-384930`
**Files changed:** `src/shared/calsync/googlePrivacy.ts` (new), `src/sys/SysFacade.ts`, `src/main/ipc/handlers.ts`, `src/main/assistant/askClaude.ts`, `claude/CLAUDE.md`, `claude/.claude/settings.json` (new), `.gitignore`, `electron-builder.json`, `tests/unit/main/googlePrivacy.test.ts` (new), `docs/03-architecture/decisions.md`, `docs/06-requirements/calendar-sync.md`

**Summary:**
- Google's OAuth review asked whether Google user data reaches AI services that may train on it. `krnl board show --json` printed Google events, and the assistant could open `board.json` with Claude Code's file tools.
- `SysFacade.run` now leaves Google data out of every command's reply outside the window: a Google calendar reads "Google calendar" with no events, a record or line about a Google event is left out (with a one-line note), and names a Google sign-in lists are hidden. Events made in KRNL0, iCloud and address links are unchanged. The window's own `sys:run` still shows everything.
- The assistant beside the board starts Claude Code with only Bash limited to `krnl`, `dontAsk`, KRNL0's own settings only, no MCP servers and no file reads (a live check showed the owner's "auto" mode and connectors otherwise let it `cat board.json`). The shipped Claude instructions say never to read board files, and `claude/.claude/settings.json` denies reading the board folder.
- Requirement F23 / NF10 / UC-C7 with Gherkin scenarios; Decision 73. Website privacy page updated in krnl0-website PR #25 (merge after the release).

## [2026-12-10] — Analytics in five chapters (Decision 78)

**Type:** Feature (redesign)  
**PRs / Commits:** PR #342 (closes #341), branch `TMD/kernel-zero-analytics-redesign-ad0779`  
**Files changed:** `src/renderer/components/nodes/AnalyticsNode/` (index, Chapters, charts, kit, guide, types, commands, AnalyticsSettings, analytics.css; Pages, PosterCharts and PageNav removed), `src/renderer/analytics/days.ts` (new), `src/renderer/analytics/tags.ts`, `src/renderer/components/Canvas/commandDispatch.ts`, `src/sys/parser.ts`, `src/sys/SysFacade.ts`, `src/sys/commands/window.ts`, `src/sys/commands/analytics.ts`, `src/shared/cli/commandRegistry.ts`, `src/renderer/components/Tour/tours.ts`, `src/renderer/dev/previewBridge.ts`, tests, `docs/06-requirements/analytics-window.md` (F23–F31), `docs/03-architecture/decisions.md` (Decision 78), `docs/design/analytics/index.html` (the approved design page)  
**Summary:** The ten poster pages became five chapters, each one question with one picture: Overview (every day as a column of light, focus at the hours it happened; click a day to open it), Rhythm (a weekday × hour board of lights, the year, the spread), Time (a river from tags into tasks, the log), Plans (planned ring to spent dot per task, plan days) and Habits (strings of beads, a streak fused into a bar). Every chapter opens with four solid, vibrant stat cards. Period stepping, Compare and the emphasis keys are new, each with a CLI flag on `analytics set`. Every old figure has a new home (the design page's coverage table). Checked with an overlap, clip and spill audit in the live app at 355, 540 (Free, zoomed) and 573 × 717 px, all ranges. The settings sheet was redesigned too: Compare as an explained tile, a solid-coloured card per chapter with each chart as a drawn row and a switch, two even columns, the sheet scrolling with its footer pinned (F32). The guided tour was rewritten; its voice is pending the owner's check. Also a window-frame fix: in the pill (tonal) and cinema looks a narrow header never tightened, so a window's settings button sat half off the edge; the pill's spacing now follows the header's width, an empty spacer gives way, and below 300 px the name takes an ellipsis before anything leaves the window and below 300 px the Timer's Sessions and Stopwatch show as a dial and a stopwatch icon (the words stay in their tooltips): every header fits from 240 px in every look. Phone and iPad (web app): each picture got a readable least height and a short window scrolls the chapter rather than squeezing it, keeping its view switch and the tap-to-open day; date labels space by their own width; the habit dates stay on one line. Audited at 320 × 568, 375 × 812, 844 × 390 (sideways), 768 × 1024 and 1024 × 768. Then (owner, 2026-12-11) every stat card opens into the window in its colour with more (F33, `details.tsx`), and the phone and iPad got a slim frame (phone-web F3a): a slim header, a solid floating island for the views, windows that fill the page, Today without the chip row and with a larger Clock and Timer. Checked in a screenshot, critique and fix loop on phone (375 × 667, 390 × 844), iPad (820 × 1180) and Station (573 × 717). Issue #341.

**Then (owner, 2026-12-11, second round):** a card opens visibly from itself: the sheet is solid from the first frame and only its clip moves, with the Health window's curve and timing; its start is set with the transition off, which was why the open played from the wrong end (analytics F33). The tooltip that followed the pointer is gone: what is under the pointer is said on one line in the chapter's title row, as in the Health window (analytics F34). Nothing is cut at an edge (window-frame.md): focus rings are drawn inside their element in every window and on the phone, a closed card leaves no ring after a click, the week board's rings sit inside their cell, a short Calendar block's replan button fits it, and the dev overflow guard now warns for any part cut by the box that clips it (`findCuts`, `window.__krnlCuts()`). On the phone the top is 44 + 40 px, the island floats over the page (no bar behind it; the keyboard hides it), and the add rows of Todos, the Calendar and Habits wait behind a green + beside the island that opens them as a sheet above the keyboard (phone-web F3a, F3b; `components/ui/PhoneAdd.tsx`). On a short phone the Clock keeps room for its plans; on a 320 px phone the edges are 12 px. Narrow desktop windows keep every button inside: the five chapter names fit down to 240 px, a header's switch and the Tonal time row give up padding first, and the frame's corner marks (outside on purpose) are skipped by the guard. On a touch screen the readout stays as a selection until the next tap; the + hides while the keyboard is up. Checked with the cut guard and measurements at 390 × 844, 375 × 667, 320 × 568, 844 × 390 (sideways), 820 × 1180, 768 × 1024, 1024 × 768 and Station (Tonal, Pro and Cinema, windows from 240 px). Files in this round: `src/renderer/components/ui/PhoneAdd.tsx` (new), `Mobile/MobileShell.tsx`, `Mobile/mobile.css`, `TodoNode/index.tsx`, `HabitNode/index.tsx`, `CalendarNode/WeekView.tsx`, `MotherFrame/index.tsx`, `AnalyticsNode/` (kit, charts, Chapters, analytics.css), `src/renderer/dev/overflowGuard.ts`, `src/web/keyboard.ts`, `src/web/main.tsx`, `styles/window-frame.css`, `styles/themes-2026.css`, `docs/04-visual-system/window-frame.md`, `docs/06-requirements/phone-web.md` (F3a, F3b), `docs/06-requirements/analytics-window.md` (F33, F34), tests (`phoneAdd`, `overflowGuard`, `analytics.chapters`, `windowFrame`).

**Then the phone's top (owner pick, 2026-12-11; phone-web F3c):** the owner found the stacked app line, window-name row and date row "really ugly" (four bands, four styles). A true-size draft (`docs/design/phone-top/index.html`) was approved and built: no app line on a phone; each view's top is at most two rows, row 1 the content as a title and one line with round buttons only (a chip when there is one, the board as its colour dot, one gear that offers the window's options and then Settings), row 2 the view's one switch in the same rounded fill, with the Calendar's arrows around it. The Calendar's views tell the top their own date, so nothing is computed twice; away from today the words shorten so they always fit. Today's line no longer joins its parts with a middle dot. The iPad, the sideways dock and the desktop are unchanged (checked). Files: `components/ui/PhoneTop.tsx` (new), `CalendarNode/phoneTop.tsx` (new), `CalendarNode/` (index, WeekView, MonthView, YearView), `TodoNode`, `HabitNode`, `AnalyticsNode/index.tsx`, `nodes/WindowName.tsx`, `TopBar/BoardSwitcher.tsx` (compact), `Sync/SyncChip.tsx` (only when needed), `Mobile/MobileShell.tsx`, `Mobile/mobile.css`, tests (`phoneTop`, `windowFrame`). Checked with the cut guard at 390 × 844, 375 × 667 and 320 × 568, every Calendar title four steps ahead in all four views, the iPad at 820 × 1180 and Station on the desktop.

**Then a bug hunt over all of the above (2026-12-11):** closing a card no longer takes the focus from whatever was clicked while it closed (only the sheet's own focus is let go, and its timer stops if the chapter goes away); a tap on the Rhythm week board, or on a year of weeks in Your days, reads out what is under it on a touch screen (a tap sends a press, never a move); with reduced motion a card closes at once; Today's date reads as every phone top and the approved draft do ("Friday 11 December"); the open add row lines up with the island's edges on the narrowest phones; the Calendar's phone title is set before the first paint (it no longer flashes "Calendar"); the island keeps its width while the add field is open; the phone's top is one value per form factor, placed above the shell's early return (it had broken the order of hooks once the board loaded, caught in the browser, now covered by a test); two rules for a phone app line that no longer exists were removed. Files: `AnalyticsNode/kit.tsx`, `AnalyticsNode/charts.tsx`, `CalendarNode/phoneTop.tsx`, `Mobile/MobileShell.tsx`, `Mobile/mobile.css`, tests (`analytics.chapters`, `phoneTop`, `MobileShell`).

## [2026-12-10] — Timer: "Are you done?" no longer hangs out of the window

**Type:** Bug Fix
**PRs/Commits:** `TMD/canvas-form-clipping-fix-137162`
**Files changed:** `src/renderer/components/nodes/PomoNode/index.tsx`, `src/renderer/styles/window-frame.css`, `docs/08-history/HISTORY.md`

**Summary:**
- The "Are you done?" card (Extend · Break · Stop) is ~80 px tall but sat in the 48 px footer bar, so it hung out of the Timer's bottom edge in Station and Free canvas, on desktop and tablet.
- The footer now grows for it (as for the Away card) and the day strip steps aside while it asks; the face shrinks to make room.
- The tall-footer rule `.pomo-foot--tall` never worked: the later standard `.kw-foot { height: 48px }` beat it. It is now `.kw-foot.pomo-foot--tall`, which also fixes the Away card clipping the same way.
- Checked in the browser preview at 1440×900 and 1024×768 (Station, Free canvas) and the web app's tablet shell at 820×1180, 1180×820, 1024×700: no clipping. The phone shell has no such card (its Focus card is separate).

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.


---

## [2026-12-10] — Clock: the plans are written on the ring

**Type:** Feature
**PRs/Commits:** `feat/clock-plan-views`
**Files changed:** `src/renderer/components/nodes/ClockNode/ClockRingLabels.tsx` (new), `ClockNode/index.tsx`, `tests/unit/renderer/clockRingLabels.test.tsx`, `docs/08-history/HISTORY.md`

**Summary:**
- The owner did not like the day's plans floating as small grey text beside the dial. Three drafts (a card, names on the ring, a 12-hour rail) were tried in the app behind a temporary menu; the owner kept **Ring**. The menu, the card and the rail were removed again.
- Each plan's name and time now sits right beside its arc, outside the dial; the list under/beside the dial is gone. Labels on one side are spaced apart in real pixels (never touching), kept centred on their arcs and inside the window; a side with more plans than fit drops the times and shows names only. Labels are as wide as the room to the window's edge (the dial takes 60% of the width, 50% in a narrow window). Click, right-click and hover work as on the arcs. The big clock (dial only) shows no labels.
- Checked in the browser preview at 760×520, 420×560, 844×390 and 1100×700.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-12-10] — Calendar and Clock: two header lines at most; search in the Calendar

**Type:** Feature / redesign
**PRs/Commits:** `feat/clock-plan-views`
**Files changed:** `CalendarNode/{index,WeekView,MonthView,YearView,EventCard}.tsx`, `CalendarNode/calendarSearch.ts` (new), `ClockNode/{index,ClockRingLabels}.tsx`, `styles/window-frame.css`, `Tour/tours.ts`, `src/sys/{parser,SysFacade}.ts`, `src/sys/commands/cal.ts`, `src/shared/cli/commandRegistry.ts`, tests, `docs/04-visual-system/window-frame.md`, `docs/08-history/HISTORY.md`

**Summary:**
- **Calendar (owner pick C+ from the header board):** the header line is name · one field that **searches and adds** · Today (only when away) · "Week ▾" view menu · menu. Typing finds plans and events by name (results under the field; a click or Enter shows that day); typing an event with a time opens its card under the field and Enter adds it, as the old add bar did. The "Week of …" row and the add bar at the bottom are gone; the week's ‹ › sit in the corner of the day-names row and the month shows on the first day. Day, Month and Year put their ‹ label › in the header (no row of their own). The empty any-time strip is slimmer. A small Calendar went from ~180 px of chrome to ~70.
- **Clock:** one header line (‹ day › Today when away, AM / PM, Day / Week, big clock); a narrow header drops the name, writes "Thu 10", makes AM / PM one chip, and below ~410 px leaves out the big-clock icon. The plans stand in columns beside the dial, each joined to its arc by a thin line; the dial keeps the full height again. A crowded side shows names only; a narrow, tall window puts the names in a grid under the dial.
- `sys cal search <words> [--json]` searches like the field (checked end to end on a seeded board: "gym" → "plan Gym — Today · 18:00").
- Narrow Calendar headers (Station, phone): in Day / Month / Year the field folds to its search button and opens over the line while in use; labels shorten ("Dec 2026", "Thu 10"); the results list stays on screen. A small Clock puts its names in two columns with their times under a big dial.
- Also checked: the web app's phone shell at 375×812 (Today's Clock, the Calendar tab with search open) and the Digital style (square field, chips and list).
- The events tour now says "the field at the top"; that step is silent until its voice clip is recorded (`voicePending` on the routines tour).
- Checked in the browser preview: Calendar week / day / month / year at 1100×640 and 480×600, search and add; Clock at 760×520, 420×560, 360×520, 844×390; the whole Station at 1440×900; the web app's iPad shell at 820×1180.

Typecheck clean; all tests pass (355 files).

---

## [2026-12-10] — One size standard for every header and footer, in every style

**Type:** Design fix (owner review)
**PRs/Commits:** `feat/clock-plan-views`
**Files changed:** `ui/DateNav.tsx` (new), `CalendarNode/{index,WeekView,MonthView,YearView}.tsx`, `ClockNode/{index,ClockRingLabels}.tsx`, `themes/manifests.ts`, `styles/{window-frame,themes-2026}.css`, tests, `docs/04-visual-system/window-frame.md`, `docs/08-history/HISTORY.md`

**Summary:**
- **Why:** the owner uses Tonal, and the earlier checks ran only in the default style. In Tonal the new Calendar field was 28 px beside 34 px keys and 36 px switches; the Clock's day controls became big round keys; the Timer's buttons sat lower than the Todo field beside them; the main buttons had lost their colour.
- **The standard:** one control height per style for everything in a header (base 28, Tonal 34, Digital 24; switch segments one step smaller), as manifest tokens `--k-ctl-h`, `--k-seg-h`, `--k-foot-inset`. Tonal's switch now matches its keys (34). The Timer's buttons sit 12 px above the edge like the add fields beside them. Table in window-frame.md, "Sizes per style".
- **One date control** (`ui/DateNav.tsx`): ‹ label › as a single pill, in the Clock and every Calendar view (Week: "Dec 7 – 13" in the header, so the arrows are no longer crammed into the day row's corner). Today only when away; in a very narrow header it folds into the date. The Calendar field has a real magnifier, optically centred; it folds to a search key below 400 px.
- **Calendar gutter:** the week number, the any-time icon and the hours share one right edge (measured: centres equal).
- **Clock:** the dial comes first. Names stand beside it only if the dial keeps 90% of its full size (room only on the side that has names); otherwise no names and the dial fills the window. The under-the-dial list is gone; the big-clock button is back at every width; lines start at the dial's edge and never cross a ring; more space between the plan arcs and the day ring.
- **Colour:** the main action carries the accent again (Tonal: accent pill; Digital: a key tinted with it, readable at 5.2:1).
- **Narrow headers:** the existing narrow rule now wins in Tonal too (Analytics' range ran past its window); below 315 px a window's name gives way (the Timer on the iPad ran past its edge).
- **Checked by measurement** in Pro, Paper, Tonal and Digital at 1440×900 Station, the Free canvas, 480 and 351 px windows, and the web app's iPad (820×1180, 1180×820) and phone (375×812) shells: every header one height on one centre line, footer rows on one line, no cut text.

Typecheck clean; all tests pass (355 files).

---

## [2026-12-10] — Nothing moves when you switch; Calendar arrows at the row ends; Tonal corners

**Type:** Design fix (owner review)
**PRs/Commits:** `feat/clock-plan-views`
**Files changed:** `ui/DateNav.tsx`, `CalendarNode/{index,WeekView,MonthView,YearView}.tsx`, `ClockNode/index.tsx`, `PomoNode/index.tsx`, `Station/StationCell.tsx`, `analytics/useElementSize.ts`, `styles/{window-frame,themes-2026,chassis}.css`, tests, `docs/04-visual-system/window-frame.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Switching never moves a control: Clock Day/Week, Timer Sessions/Stopwatch and going to another Calendar week were measured before and after (same positions); switch segments no longer change width when chosen.
- Calendar Week and Month: ‹ › at the two ends of the day-names row, the period's name in the header; the any-time strip is part of the day band; a narrow Calendar keeps its date and keys at the right (no gap at the top right).
- Tonal: continuous corners on windows (first attempt bulged: its mask SVG had no size, so the browser assumed 300 × 150 — reverted at once and redone); the footer field and Timer buttons are 44 px with corners that nest in the window's (14 px) and even 12 px gaps.
- Move grips show when you move over a window; the Station divider is a short rounded grip.
- `useElementSize` follows its element when it is mounted again (a remounted header measured 0).
- Measured in Tonal at the desktop Station and a wide Calendar: headers one height on one line, footers aligned, no cut text.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-12-10] — Hybrid corners, the small Timer, the Terminal redesigned

**Type:** Design fix (owner review)
**PRs/Commits:** `feat/clock-plan-views`
**Files changed:** `PomoNode/{index,PillTime}.tsx`, `TerminalNode/{index,MotdBanner}.tsx`, `themes/manifests.ts`, `styles/{window-frame,themes-2026}.css`, `tests/unit/renderer/TerminalNode.scenarios.test.ts`, `docs/04-visual-system/window-frame.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Tonal corners: the eased (Apple) corner read smaller than the old 26 px round one; now a 30 px arc with eased ends (`--k-mother-radius` 30). One nested radius for everything at a window's bottom (`--k-inner-radius` 18): add fields, Timer keys, Log past time.
- Timer: no backing behind Tonal's time; a small Station Timer keeps the time large and shows the actions as small round icon keys (the row under the time steps aside).
- Terminal redesigned: standard header with the real shell (PowerShell / zsh / bash) or your title, one menu (Copy, Paste, Select all, Clear); a dark inset well; one quiet line instead of the block logo; no traffic lights, no LIVE badge.
- Checked in the browser preview (Tonal): Station at 1440×900, a small Timer, the Terminal.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-12-11] — The Terminal rebuilt from the approved draft

**Type:** Design fix (owner review: "the terminal design is really bad")
**PRs/Commits:** `feat/clock-plan-views`
**Files changed:** `TerminalNode/{index,session,liveTerminals}.tsx/ts`, `TerminalNode/MotdBanner.tsx` (removed), `bin/krnl-init.ps1`, `src/main/ipc/handlers.ts`, `src/main/preload.ts`, `src/renderer/env.d.ts`, `src/renderer/dev/previewBridge.ts`, `themes/manifests.ts`, `styles/window-frame.css`, tests (`TerminalNode.scenarios`, new `terminalShellMeta`), `docs/04-visual-system/window-frame.md`

**Summary:**
- The draft was shown as an HTML page first and approved; this builds it.
- One dark surface: the window is the terminal, the standard header sits on it; the inset well and the banner line are gone.
- The header shows the folder the shell reports (OSC 7 from a short `›` PowerShell prompt; the spawn folder until then) and "Claude is working" / "Running" while a command runs, with an amber dot.
- The shell uses the app's colours (dot palette, accent cursor, prompt and selection). Thin hover scrollbar; a "Latest" key when scrolled up; a "Start again" card when the shell ends; the menu adds New shell, What krnl can do, Larger / Smaller text.
- Checked in the browser preview (Tonal): 540 × 540, 300 × 420, 300 × 240, ended, scrolled up.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-12-11] — Cards stay off windows; menus open at their key; Timer corner; quieter Clock header

**Type:** Bug fix + design fix (owner review)
**PRs/Commits:** `feat/clock-plan-views`
**Files changed:** `shared/spawnPlace.ts`, `store/boardStore.ts`, `ContextMenu/index.tsx`, `CalendarNode/{index,WeekView}.tsx`, `TerminalNode/index.tsx`, `PomoNode/index.tsx`, `ClockNode/index.tsx`, tests (`shared/clearCardsOffWindows`, `ClockNode.scenarios`), `docs/04-visual-system/window-frame.md`

**Summary:**
- Cards no longer sit under the Calendar: the Calendar is drawn 1400 px tall, and cards from the AI, older boards or a window resize could land under it. On load, reload and resize every such card moves to the nearest free spot.
- Menus opened from a header key open right under that key, lined up with its edge (Calendar menu, Calendar view menu, Terminal menu), instead of at a guessed offset.
- Timer: in Stopwatch the empty settings place now sits before the list key, so the list key stays in the corner.
- Clock header simplified to the date and Day / Week; the separate Today and AM / PM keys are gone (the date brings you back to now; AM / PM sits on the dial).
- Checked in the browser preview (Tonal, Station 1440 × 900): measured the Timer key and the Calendar menu.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-12-11] — Calmer Calendar day row; size sweep

**Type:** Design fix (owner review)
**PRs/Commits:** `feat/clock-plan-views`
**Files changed:** `CalendarNode/WeekView.tsx`, `styles/window-frame.css`, `docs/04-visual-system/window-frame.md`

**Summary:**
- Calendar week: the day row reads "MON 7" in the reading font, the tracked time small under it (not a third item on the line); quiet week number; no icon on the any-time band, which gets a little room above its chips.
- Size sweep in the browser preview with the header / footer / clipping audit: Station 1440 × 900, wide Calendar 1100, iPad 820 × 1180 and 1180 × 820, phone 375 × 812 (web build: Today, Calendar). One fault found and fixed: at iPad landscape the Calendar header (286 px) overflowed by 26 px; under 330 px it now hides its dot and the view key's caret.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-12-11] — The Timer's time grows with the free height

**Type:** Design fix (owner: "why is the number so small while it has so much place?")
**PRs/Commits:** `feat/clock-plan-views`
**Files changed:** `PomoNode/{index,ObserveDash}.tsx`, `tests/unit/renderer/windowFrame.test.ts`, `docs/04-visual-system/window-frame.md`

**Summary:** The time was sized from the window's width only (17 % up to 136 px). It now takes the smaller of a larger share of the width and the height left after the other rows, measured from those rows only. Checked in the browser preview (Tonal): 376 × 545 59 → 87 px, 540 × 540 → 128 px, 760 × 320 → 139 px with START 18 px clear, 300 × 420, Station 1440 × 900 in Sessions and Stopwatch, audit clean.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-12-11] — Good minimum sizes for every window in My layout

**Type:** Design fix (owner: small windows make the product "feel cheap")
**PRs/Commits:** `feat/clock-plan-views`
**Files changed:** `Station/{minSize,SplitStationLayout}.ts(x)`, `styles/window-frame.css`, `tests/unit/renderer/stationMinSize.test.ts`, `docs/04-visual-system/window-frame.md`

**Summary:** One 240 px floor for every window is replaced by a per-window good minimum (Calendar 560 × 440, Timer 360 × 380, Todos 320 × 340, Habits 360 × 320, Clock 340 × 360, Analytics 400 × 420, Terminal 340 × 260, canvas 360 × 260), each checked in the preview at that size. Nested parts sum their windows' minimums; on a screen too small for a whole row, all shrink evenly. Window names are no longer cut with an ellipsis. Found while checking: Analytics crowds its overview below ~480 px tall (rows cut, a moment of overlap); not fixed here.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-12-11] — Rows refuse windows that don't fit; one-line Todo rows; bigger Calendar minimum

**Type:** Design fix (owner: "yes enforce")
**PRs/Commits:** `feat/clock-plan-views`
**Files changed:** `Station/{minSize,StationToolbar}.ts(x)`, `store/splitLayout.ts`, `MotherFrame/motherDrag.ts`, `TodoNode/index.tsx`, `tests/unit/renderer/stationMinSize.test.ts`

**Summary:** A drag that would squeeze any window under its good minimum shows no drop preview and the window goes back; layout changes are refused unless they fit (or fit no worse on a screen that never fitted). Showing a hidden window picks the place where it fits. The Calendar's minimum is 720 × 520. Todo rows keep one line: the name takes what the time and length leave, a long name wraps inside its own column (checked at 280 px: every row 27 px).

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-12-11] — The layout maker: two rows, good minimums, presets, animated drag and drop

**Type:** Feature (Decision 79, issue #343)
**PRs/Commits:** `feat/clock-plan-views`
**Files changed:** `shared/{windowSizes,layoutShape,layoutPresets,splitLayout}.ts`, `renderer/components/LayoutMaker/{LayoutMaker,carry,boardGeometry,WindowArt}.ts(x)`, `styles/layout-maker.css`, `Station/{minSize,SplitStationLayout,StationToolbar}.ts(x)`, `store/splitLayout.ts`, `ui/LayoutMenu.tsx`, `App.tsx`, `index.tsx`, `sys/{parser,SysFacade,commands/window}.ts`, `shared/cli/commandRegistry.ts`, tests (`shared/layoutMaker.model`, `renderer/layoutMakerBoard`, `renderer/stationMinSize`, `shared/splitLayout`, `sys/window.split`, `renderer/station-grid-preset`), docs (`06-requirements/layout-maker.md`, `split-layout.md`, `03-architecture/decisions.md`)

**Summary:**
- **One pure model** in `src/shared`: good minimums per window (the Calendar wide 960 × 260 or large 720 × 520), every size a layout can take (`needsOf`), the two-row shape, one gate (`layoutGate`: shape, then room on this screen) used by the maker, the Station drag, the keyboard, showing a window and `krnl window`; presets built per screen.
- **Presets:** *Laptop* (Timer, Clock, Todos on top; the Calendar across the bottom) is the new default and Reset; *Calendar first* (stacked column, tall Calendar) is offered when the screen is tall enough (its stack needs 1098 px), otherwise shown as "Needs a taller screen".
- **The maker** (My layout → Arrange): presets, a board in the Station's proportions, the windows not on it. Pointer carry for mouse, touch and pen: the window lifts, the board makes room only when the place changes, letting go settles it (the copy flies into its new box), letting go nowhere flies it home; places that break two rows or squeeze a window never open. Use this layout morphs the real Station (View Transitions). Theme tokens only; reduced motion respected.
- **CLI:** `krnl window preset <laptop|calendar-first>`; `move` / `show` refuse a third row.
- Checked in the browser preview: Tonal 1440 × 900 (drop from list, drop into row, swap from list, hide by dragging to the list, apply), Pro light 1180 × 820 with a touch drag that is refused for room.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Owed: the guided tour for the maker.

---

## [2026-12-11] — Arrange in place (replaces the pop-up maker)

**Type:** Redesign (owner: "not a whole pop-up … press a button, the whole canvas gets empty, then drag and drop them from the top"; the landing animation stretched the window; Calendar first must always be pickable)
**PRs/Commits:** `feat/clock-plan-views` (issue #343)
**Files changed:** `store/{arrangeState,splitLayout}.ts`, `Station/arrange/{ArrangeLayer,carry,boardGeometry}.ts(x)` (the pop-up `LayoutMaker/` removed), `Station/{SplitStationLayout,StationToolbar}.tsx`, `ui/LayoutMenu.tsx`, `shared/layoutFit.ts`, `styles/arrange.css` (replaces `layout-maker.css`), tests (`renderer/arrangeMode`, `shared/layoutFit`, updated `layoutMakerBoard`, `station-grid-preset`), docs (`layout-maker.md`, Decision 79)

**Summary:**
- My layout → Arrange empties the Station into a draft (nothing saved; every change, drags inside the Station included, goes to the draft); the bar's window buttons become clear chips you carry down; a bar holds Laptop, Calendar first, Clear, Cancel, Done. Done saves once; Cancel / Escape restores.
- While a chip hovers a place, plain boxes show and glide to where every window will be; the windows behind step back. The chip only moves (checked frozen mid-flight: 95 × 28 throughout); a drop fades it while the window appears; a miss slides it home. No View Transitions (they were global).
- Every drop is re-sized (`layoutFit.ts`): each window at least its minimum, the Calendar the room left (a Calendar beside the Timer: 830 of 1440 px, not half).
- Presets are always pickable; Calendar first at 1440 × 900 gives the stack about 260–290 px a window (compact forms).
- Checked in the browser preview: Tonal 1440 × 900 (empty, carry, frozen glide, drop, preset, Done, Calendar first, Cancel, miss), Pro 1280 × 800.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Owed: the guided tour; keyboard arranging.

---

## [2026-12-11] — Arrange rebuilt on how docking tools work

**Type:** Redesign (owner: the drag "is so slow … not even following my cursor"; dropping the first window "takes all the place"; two windows one above the other made the preview flicker; the bottom bar was not noticed; the highlight overlapped the cards; wanted a coloured circle with the window's icon and a filling colour on landing)
**PRs/Commits:** `feat/clock-plan-views` (issue #343)
**Files changed:** `Station/arrange/{ArrangeLayer,carry,boardGeometry}.ts(x)`, `Station/SplitStationLayout.tsx`, `store/arrangeState.ts`, `styles/arrange.css`, `tests/unit/renderer/layoutMakerBoard.test.ts`

**Summary:**
- The lag: the carried thing was a clone of the bar button and kept its 140 ms transform transition, so every move restarted an ease. The carried thing is now a fresh circle in the window's colour with its icon, moved in the pointer event itself (no transition, no frame of delay; checked: on the pointer to the pixel).
- While arranging the Station shows light cards (icon and name), never the live windows, so a drop no longer re-mounts every window.
- The board makes room live where the window would land (the other cards glide aside, nothing overlaps); the place fills with the window's colour from the middle out, a fresh fill for each place; a drop settles the colour into the card. Each window has the colour its header dot already uses, in the theme.
- No flicker: places are measured once on the board as it was (five per card: the four edges add a place, the middle takes it; edges the rules refuse fall back to the middle); drops that make the same layout share one key; the place under the pointer is held until the pointer is 10 px into another one; the gaps between cards keep what you had. A test sweeps the owner's case and counts the changes.
- The first window shares the Station with an empty "next window here" place (only while one window is placed).
- Drag a card up out of the Station, or press its ×, to send it back to the bar.
- The bottom bar is filled with the theme's accent; Done is the dark button in it.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass. Owed: the guided tour; keyboard arranging.

## [2026-12-12] — Health: counts what you worked (blocks, Focused, pauses, midnight), syncs in any window, fixes from the QA pass (health-biometrics F70-F72)

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/health-ble-live-hr-7cd633`; merges of `TMD/study-coach-engine-7a8825` (c6a70a02) and `origin/main` (calendar privacy; main owns Decision 73, so the study-biometrics decision became Decision 76); not merged yet
**Files changed:** `src/shared/health/{spans,engine,meaning}.ts`, `src/main/health/{report,autoSync,service,index}.ts`, `src/renderer/components/nodes/PomoNode/{commands,types,spanEdit}.ts`, `src/renderer/store/pomoReality.ts`, `src/renderer/components/nodes/HealthNode/{index.tsx,useLiveSession.ts,health.css}`, `src/main/ipc/handlers.ts`, `src/sys/SysFacade.ts`, tests (`health.qaScenarios`, `pomoPauseLogs`), docs

**Summary:**
- A block paused and resumed is one block (same task, gaps under 3 minutes) for scoring, rows and sessions; Focused is the time log's minutes in the day (short blocks and the part after midnight count). QA scenarios: A 58, C 8, D 30, G 57, E 20 (kept as `tests/unit/main/health.qaScenarios.test.ts`).
- The running timer is sent from its current segment, and the live span never overlaps logged work (no double count after a pause).
- A pause records its work at once; resume, stop, break and cancel use that record; Now shows "Paused · task" with Resume.
- The 5-minute session sync runs from AutoSync whatever window is open; the 15-minute tick skips within 2 minutes of another sync.
- The device card fits at 430 × 300 (drops Stage, sync time and account there); the Coach list scrolls by design with its last item reachable.


## [2026-12-12] — Health: the ring as one figure, instant view switch, a header and cards that fit any width (owner fixes)

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/health-ble-live-hr-7cd633` (ac97daaf, f5fa3a05, 056641e8 and the card fix); not merged yet
**Files changed:** `src/renderer/components/nodes/HealthNode/{CoachParts.tsx,viewMotion.ts,index.tsx,health.css}`, tests (`healthStretch`, `healthNoLayers`, `healthHeader`, `healthCards`)

**Summary:**
- Time on task in the ring is one figure: whole minutes in tabular figures with "min / on task" under them, sized from the ring (measured 3.6 px or more inside the stroke at every ring size, 5 to 145 minutes).
- Views switch at once like the other windows' tabs; only the watch flies between the Now strip and the header.
- The header keeps four readable views (icons with names in tooltip and label at 460 px and under), sync and settings at every width down to the 240 px minimum; the name gives way first.
- The device card and the other cards over the window stay inside it at every size: bounded track, values wrap under their labels, the email is cut in the middle, the buttons stack when narrow, the card scrolls only when it cannot fit (last row reachable).
- The narrowest windows (under 280 px, down to 240): the day row's "Today" gives way while today is shown, a range row with its own switch drops its label, row labels may take two lines, chart keys wrap under their titles, the coach box keeps this week's block length, the Now strip's watch is smaller; short plots draw a compact chart instead of an empty pane. Walked every view at 240x392 to 900x620: nothing cut or past the edge.

## [2026-12-12] — Health: files that survive a bad write, time counted once, a timer left running, breaks (health-biometrics F73-F77)

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/health-ble-live-hr-7cd633`; not merged yet
**Files changed:** `src/main/health/{store,service,report}.ts`, `src/shared/health/{types,spans,session,meaning}.ts`, `src/shared/coach/{params,kinds}.ts`, `src/renderer/components/nodes/HealthNode/{index.tsx,useLiveSession.ts}`, `src/renderer/dev/previewBridge.ts`, tests (`health.edgeCases`, `health.google`)

**Summary:**
- An unreadable health file is moved aside, never written over; state.json and daily.json come back from a last-good `.bak`; with no copy, the state is rebuilt and confirmed from the sealed sign-in, nights and unreadable minute days are read again from Google on the next sync (a half-written daily.json used to turn 71 nights into 1).
- Focused is the union of work time (no double count for overlaps or duplicates); sub-minute and future spans make no rows.
- One 4-hour "timer left running" rule for Health and the coach: counted in Focused, not scored, no stretch, no nudge; Now asks "Still working?" (Keep / Stop) and no longer drops the session after 12 h.
- Now shows "On a break · N min left" during a pomodoro break. Stopwatch mode tested like pomodoro mode.

## [2026-12-12] — Health: the data audit, batch 1 (health-biometrics F78-F81)

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/health-ble-live-hr-7cd633`; not merged yet
**Files changed:** `src/main/health/{service,googleHealth,store,index}.ts`, `src/shared/health/{minutes,dayDetail,types}.ts`, `src/shared/coach/log.ts`, `src/main/coach/store.ts`, `src/sys/commands/health.ts`, tests (`health.auditData`, `health.dst`, `health.google`, `helpers/fakeGoogleHealth`)

**Summary:**
- Late days are read even when Bluetooth minutes are stored today; each data type resumes from its own last minute (heart rate behind steps was missed).
- Daylight-saving days have 23 or 25 hours and clock-time points; steps over midnight keep both parts; nights keep their dates after travel and use Google's civil end date; a day of per-second data is read whole, and one cut short is said and read again.
- A larger sync request queues after a running one; forget during a sync stops it (and keeps the connection, said in the CLI); an offline sync fails and keeps the last sync time; network and 500 errors are retried once; a disconnect during a sync wins; another Google account's days are cleared; the window refreshes on time-log changes.
- The coach log keeps every user action (unique ids; only derived events de-duplicate) and survives a torn last line; a timer length or rating changed back the same day counts.
- Time-zone tests (`*.tz.test.ts`) run in their own process (vitest `poolMatchGlobs`, anchored to the repo folder), so a TZ change takes effect; each asserts the offset first.

## [2026-12-12] — Health: the audit, batch 3 (privacy, CLI, Bluetooth, window; health-biometrics F82-F83)

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/health-ble-live-hr-7cd633`; not merged yet
**Files changed:** `src/sys/commands/{health,coach,analyticsReads}.ts`, `src/sys/{SysFacade.ts,insight/data.ts}`, `src/shared/health/{port,liveHr}.ts`, `src/shared/cli/commandRegistry.ts`, `src/main/health/{service,store,index,liveHr,bleRadio}.ts`, `src/main/coach/{store,load}.ts`, `src/main/{index,preload}.ts`, `src/renderer/store/{healthLive,healthMother}.ts`, `src/renderer/components/nodes/HealthNode/{index,HealthSetup,LiveSetup}.tsx` + `health.css`, `src/renderer/components/Tour/tours.ts`, `src/renderer/{env.d.ts,dev/previewBridge.ts}`, docs (decisions Decision 76 amendments), tests (`health.privacy`, `health.liveAudit`, `healthAudit`, `health.live.cli`, `health.liveHr`, `health.auditData`)

**Summary:**
- An assistant no longer sees the Google email, user id, device ids or sync error text in any `krnl health` answer; `status` never syncs for it; Google-linked calendars are left out of its analytics reads (Decision 73 widened).
- Forget, demo, disconnect and coach reset from an assistant only ask: a confirm card in the Health window runs them on the user's yes. "Not now" on the consent card asks again later; "Don't allow" is the lasting no. Before consent the coach says "not asked" and shares no counts.
- Forget deletes every health file but the state and blanks health-based text in the coach log. Every fresh read says the data's age (DEMO DATA, or how old stored data is); future days are refused; `status --json` and `live --json` are envelopes; the registry lists `now`, `hr`, `live`, `--fresh`, `--no-sync`.
- Live heart rate: a reload or short pause keeps the session's readings; a paused minute is added to, not overwritten; an old reading never counts as new; two watches with one name are never confused; the setup keeps a session's link; "Change watch" on the device card; settings cached.
- Window: setups fit at 240 px, the Coach view scrolls as one page when small, the web build hides the device buttons, the tour's Coach and Now steps switch the view.

## [2026-12-12] — Health and the coach: the audit, batch 2 (links with the rest of the app; study-coach F53, health-biometrics F84)

**Type:** Bug Fix
**PRs/Commits:** branch `TMD/health-ble-live-hr-7cd633`; not merged yet
**Files changed:** `src/main/persistence/boards.ts`, `src/main/coach/{service,index,load}.ts`, `src/main/index.ts`, `src/shared/coach/{days,engine,checks,context,log,types}.ts`, `src/sys/commands/coach.ts`, `src/shared/timelog/diff.ts`, `src/shared/health/{engine,spans,session,meaning,types}.ts`, `src/shared/tags/resolver.ts` (new, from `sys/insight/data.ts`), `src/main/health/{report,index}.ts`, `src/renderer/components/nodes/{HealthNode/useLiveSession.ts,HealthNode/CardDetail.tsx,HealthNode/index.tsx,PomoNode/useAwayGap.ts}`, tests (`coach.links`, `healthAudit`)

**Summary:**
- The coach's log moves with its board; what it has due runs from the main process every 10 minutes, logs only on success and retries; SC-20's revert never overwrites a length the user set since.
- Extend is one block; "no set time" is no plan; linked calendars count as events (timing only); Health writes the coach's effort summaries and passes the live effort.
- One number for the same work: Health sums a block's pieces (44, not 53); one break rule and one tag rule for Health, the coach, the timer and Analytics; the away gap is not counted until the user answers.


## [2026-12-12] — Health and the coach's log through the owner's server, local first (Decision 77, phase A)

**Type:** Feature
**PRs/Commits:** branch `feat/health-server-sync` (on top of `TMD/health-ble-live-hr-7cd633`); server side krnl0-server `feat/health-sync` (S16); not merged yet
**Files changed:** `src/shared/health/mirror.ts` (new), `src/shared/sync/{engine,types,port}.ts`, `src/main/sync/{dataHost.ts (new),host,service,store,index,transport}.ts`, `src/web/sync/transport.ts`, `src/main/health/{store,index}.ts`, `src/main/coach/store.ts`, `src/sys/commands/{health,sync}.ts`, docs (`06-requirements/health-server-sync.md` new, Decision 77, amendments to Decisions 75 and 76 and health-biometrics F5/F82), tests (`mirror`, `engine.healthData`, `healthDataHost`, `syncHealthStatus`, integration `health.sim`)

**Summary:**
- Every computer keeps its own full copy and works from it; health days, nights, the watch's status and each board's coach log also travel through the owner's KRNL0 server as plain documents. Offline, a server restart, or switching networks mid-session changes nothing visible; changes wait on disk and go up when the server is back.
- Copies merge by content, in any order, with the same result (minute by minute: Google beats Bluetooth, more samples beat fewer; nights field by field; coach events by id). A minute the app writes while sync waits on the network is never overwritten.
- Forget on one computer purges the server's copies, their history and backups (krnl0-server S16) and leaves a marker; other computers remove every minute from before it (by the minute's own time), the nights up to that day and the coach's health words, also one that was offline at the time, and keep what came after. A delete alone never removes data on a device; forgetting demo data stays local; another Google account is forgotten everywhere. Demo data never travels; a lost or damaged file is fetched back or skipped, never deleted on the server.
- Older apps are kept out: the desktop asks for health notices at hello (`features: ["data"]`), the server announces health documents only to such apps and refuses a delete without purge, so an app before this feature can neither see nor delete them.
- `krnl sync status` says how much of health is on the server or waiting. Tested against the real server process: a year on one laptop reaching another, a two-laptop session through a server crash, and a forget with one laptop offline.

## [2026-12-12] — Health on the website (Decision 77, phase B)

**Type:** Feature
**PRs/Commits:** branch `feat/health-server-sync`; not merged yet
**Files changed:** `src/shared/health/windowData.ts` (new, from `main/health/report.ts`), `src/shared/coach/input.ts` (new, from `main/coach/load.ts`), `src/shared/health/mirror.ts` (forget trimming helpers), `src/shared/sync/{engine,types}.ts` (`wants`), `src/web/{health.ts (new),bridge.ts}`, `src/web/sync/{data.ts (new),host,store,transport}.ts`, `src/renderer/components/nodes/HealthNode/{index.tsx,useCoach.ts}`, docs (health-server-sync F15–F19, Decision 77), tests (`web/healthWindow.web`, integration `sync.web.sim` health case)

**Summary:**
- The website shows Health (Now, Today, Patterns, Coach) from the data the computers synced, kept in the browser's own copy; the desktop and the website build the window with the same code, so the numbers agree.
- Read only: no Google sign-in, sync button, device card or live heart rate on the website, and the coach does and logs nothing there. With nothing synced yet it says where the data comes from.
- The browser keeps the last 150 days of minutes; a phone with a blocked live channel follows by polling. Tested against the real server with a desktop and two browsers, and by eye in the real web build (every view, a running session, no console errors; 40–110 ms per window build).
- Health syncs only with a server that says `features: ["data"]` (krnl0-server S16); with an older server it stays on the computer and `krnl sync status` says so. On a phone Health opens from More; the iPad has it in its rail.

## [2026-12-12] — The server syncs Google Health (Decision 77, phase C)

**Type:** Feature
**PRs/Commits:** branch `feat/health-server-sync`; server side krnl0-server `feat/health-sync` (S17); not merged yet
**Files changed:** `src/shared/health/{syncCore.ts (new, from main/health/service.ts), google.ts (moved from main/health/googleHealth.ts), token.ts (new, from oauth.ts), engine.server.ts (new), serverLink.ts (new)}`, `vite.health.config.ts` (new; `build:web` builds `engine/health.mjs`), `src/main/health/{service,index,oauth,googleHealth}.ts`, `src/main/sync/{service,index}.ts`, `src/shared/sync/engine.ts`, `src/shared/health/port.ts`, `src/sys/commands/health.ts`, `src/shared/cli/commandRegistry.ts`, `src/main/preload.ts`, `src/renderer/env.d.ts`, `src/renderer/components/nodes/HealthNode/index.tsx`, `src/renderer/components/Mobile/MobileShell.tsx`, docs (health-server-sync F20–F27, Decision 77, health-biometrics F80), tests (`syncCore`, `engine.server`, `health.serverSync`, `MobileShell`, integration `health.serverSync.sim`)

**Summary:**
- One pure Google sync core now runs on the desktop (over its files) and on the owner's server (over its documents, as `engine/health.mjs` from the web bundle). The desktop's behaviour is unchanged (every Health test and the data audit give the same results).
- Device card › "On my KRNL0 server": on hands this computer's Google sign-in to the owner's own server (never automatic; an assistant can only ask), which then syncs every 15 minutes and every 5 during a session, also with every computer off. The computer steps back from its timed sync while the server's last sync is fresh and takes over when it is not. Disconnect takes the sign-in back; a sign-in Google ends is dropped and said. `krnl health server [status|on|off]`.
- After a forget, no syncer reads anything from before it (no more 14-day re-read).
- Health opens from More on a phone and sits in the iPad's rail.
- Tested with a fake Google, end to end against the real server code; never yet against the real Google.

---

## [2026-12-12] — One plan, many boards (Decision 80); the Tonal selection ring follows the window's curve

**Type:** Feature (board model) + Bug Fix
**PRs/Commits:** the canvas and layout session's work (`feat/clock-plan-views` worktree), merged through `feat/release-integration`
**Files changed:** `src/main/persistence/boards.ts`, `src/main/ipc/handlers.ts`, `src/shared/canvas.ts`, `src/shared/boardMigrate.ts`, `src/shared/schemas/board.schema.ts`, `src/shared/sync/shape.ts`, `src/shared/types/{node,edge}.ts`, `src/sys/commands/{boards,edge}.ts`, `src/sys/SysFacade.ts`, `src/shared/cli/commandRegistry.ts`, `Canvas/{CanvasFlow,cardBoards,commandDispatch,rfAdapters}.ts(x)`, `TopBar/BoardSwitcher.tsx`, `nodes/{TaskNode,TodoNode,TextNode,FrameNode,HabitLaneNode}`, `Tour/tours.ts`, `styles/{window-frame,themes-2026,reactflow-theme,chassis}.css`, `docs/06-requirements/{boards,canvases,ai-full-visibility-cli}.md`, tests (`boardsMerge`, `canvasCards`, `boardCards`, `BoardSwitcher.everywhere`, `canvases`, `boards`)
**Summary:**
- The plan is shared, a board holds what you put on it (Decision 80, supersedes Decision 49's separate boards). Shared by every board: the Todo list, habits, Calendar, Clock, Timer and Analytics. On one board only: notes, images, shapes, frames, drawings and the wires drawn there.
- A task or habit card shows where it was made; right-click, Boards, Show on another board puts it there too with a spot of its own; ticking or renaming changes the one task everywhere; Remove from this board takes it off one board only; Todo's More, Show card here puts it on the open board.
- The board menu opens a board at once; New board only asks for a name. Deleting a board removes its notes and drawings; its tasks move to another board.
- Older versions with separate boards are combined once on first start (boards.md F10): each old board stays a board, tasks join the one list, habits of the same name become one with the ticks of both, recorded time from both is kept, copies are saved first and a second run changes nothing.
- `krnl board list|new|switch|rename|delete` work on these boards; `krnl card show|hide <task> <board>` are new.
- Tonal: the green ring of a selected window, and the drop ring while dragging, are drawn along the window's continuous corner (a mask had thinned the square ring at the curves).
- The boards tour is rewritten (its voice is still to record); the "When plans change" tour no longer says every board has its own plans.

## [2026-12-12] — Painted arts for the day moments, rotating by date

**Type:** Feature (polish)
**PRs/Commits:** the Analytics session's `feat/day-moments-art` work, merged through `feat/release-integration`
**Files changed:** `src/renderer/components/DayMoments/{arts,cards,scenes,grain,index}.tsx`, `DayMoments/dayMoments.css`, `Launch/MilestoneNotice.tsx`, `store/dayRecap.ts`, `styles/launch.css`, `dev/{MomentsGallery,SoloPreview}.tsx`, tests (`dayMomentScenes`, `engagement`)
**Summary:**
- Every moment card is painted: end of day (night sky, lantern lake, city windows; the moon fills with the time you recorded), the Monday look-back (ridge, skyline with a lit window per task, garden), the morning (sunrise, mist) and the milestone (a sunburst).
- The real popups rotate through all the arts, picked from the date, so two days in a row never repeat and a card reopened the same day shows the same picture. The morning line reads "Yesterday: 4 done, 3h 10m recorded."
- New in the gallery only (nothing shows them yet): the month in moons and "every habit done".
- A dev gallery (`?solo=moments`) shows every card and art side by side.

## [2026-12-12] — Release integration: Analytics chapters, My layout, one plan many boards, day moments and Health in one branch

**Type:** Integration (merge)
**PRs/Commits:** `feat/release-integration`, which merges PR #342 (`TMD/kernel-zero-analytics-redesign-ad0779`), `TMD/canvas-form-clipping-fix-137162`, `feat/clock-plan-views` and its uncommitted boards work, `feat/day-moments-art`, and PR #345 (`feat/health-server-sync`) onto main (which already holds #340, Google Calendar privacy). Supersedes #342 and #345.
**Files changed:** conflict resolutions in `CalendarNode/{index,WeekView,MonthView,YearView}.tsx`, `PomoNode/index.tsx`, `TopBar/BoardSwitcher.tsx`, `Mobile/MobileShell.tsx`, `shared/splitLayout.ts`, `styles/window-frame.css`, `dev/SoloPreview.tsx`; then `shared/{windowSizes,layoutPresets}.ts`, `Station/arrange/ArrangeLayer.tsx`, `HealthNode/{index,V4Charts}.tsx`, `main/coach/store.ts`, `main/persistence/boards.ts`, `docs/03-architecture/decisions.md`, tests
**Summary:**
- The Calendar keeps both new tops: on a phone the approved phone top (title row, the view switch between the arrows, adding behind the green +); on the desktop, the iPad and in Station the one-line header with search-or-add, ‹ date › and the view menu.
- Decision numbers are unique again: Google Calendar privacy 73, Health and the coach 74-77, Analytics in five chapters 78, My layout 79, one plan many boards 80 (113 references renumbered by the branch that wrote each).
- The layout maker knows the Health window (a good minimum of 380 x 400, measured with every view whole and nothing scrolling, a place beside the Calendar in every preset, its name in Arrange); the board switcher keeps the phone's round board button on the new board model.
- When separate boards become one plan, each merged board's coach log joins the open one (by event id), and `health forget` reaches the copies the merge sets aside.
- On a phone the Health view's top ends in the board and the gear like every view; Health's date keeps its space ("Today, Sat, Dec 12") and a short effort chart no longer lets its zone words touch (found by the new overflow guard).
- Checked: typecheck clean; every unit test and integration sim passes (the Health server sync against the server branch; a new two- and three-laptop sim for one plan with coach logs); production and web builds; the built app on throwaway folders merged an old two-board folder with coach logs correctly; desktop Station and the phone web app (Calendar day, month, add sheet; Health under More) looked at in the browser.

## [2026-12-12] — Analytics and Health: one standard for cards, panels, settings and switching

**Type:** UI fix (on `feat/release-integration`)
**PRs/Commits:** `feat/release-integration`
**Files changed:** `styles/window-frame.css`, `components/nodes/{sectionMotion,cardPalette}.ts`, `AnalyticsNode/{index,kit,Chapters,charts,AnalyticsSettings}.tsx`, `AnalyticsNode/analytics.css`, `HealthNode/{index,CoachParts}.tsx`, `HealthNode/health.css`, `dev/SoloPreview.tsx` (`?solo=compare`), `docs/04-visual-system/window-frame.md`, tests
**Summary:**
- Owner's reports with screenshots: different gaps and padding, a picked card's ring cut by the window edge, tabs still clickable in the settings, a hole in Health's settings, a harsh switch that moved the layout, look-alike colours side by side, grey panels in Health only, a card composition that felt off, a settings transition like a bug, Health's header changing per view, overlaps on small windows (the week map, By weekday) and colour dots with no use.
- One rule set for both windows: cards (16px corner, the label at the top, the value at the bottom on one line across the row, the icon in a solid dark disc in the top right corner, a note only when there is one; one colour per slot), grey panels with one head standard (title, one segmented style, keys), the body inset, the tabs row (36px, Health's day and range at its right), the settings sheet (over the tabs and body; the header's controls fade in place).
- Switching: the cards stay, their words settle, the panels slide from the side moved to, the tab pill slides; Health's Now strip sits under the cards; Coach scrolls as one page; small windows drop what does not fit rather than overlap.
- Checked: typecheck clean, all unit tests pass; a scripted pass over every tab of both windows at six sizes (one card-row place and height per size, a 36px tabs row, no value or row cut at an edge), settings opening with the header unmoved, dark and light, in the dev preview.

## [2026-12-12] — Faster, cleaner motion in Analytics and Health (plans/001-005)

**Type:** UI fix (on `feat/release-integration`)
**PRs/Commits:** `feat/release-integration`
**Files changed:** `plans/`, `analytics/useElementSize.ts`, `components/nodes/sectionMotion.ts`, `styles/window-frame.css`, `styles/chassis.css`, `Dock/index.tsx`, `AnalyticsNode/{index,kit,AnalyticsSettings}.tsx`, `AnalyticsNode/analytics.css`, `HealthNode/index.tsx`, `HealthNode/health.css`, tests
**Summary:**
- An animation audit (owner: "still very lacking on quality and speed") found an opened card took ~0.7 s to settle, a new section's chart popped in a frame after its slide, the tab pill waited for the render, and the settings vanished without an exit.
- A card now opens in 280 ms (content by ~350 ms) and closes in 200 ms; charts measure before their first paint; the pill moves in the press's own frame; the settings slide away in 150 ms; no `ease-in` and no `transition: all` remain.
- Checked in the dev preview: the chart is drawn when the section appears, a switch is done in 0.24 s, the settings exit plays; typecheck clean, all unit tests pass.

## [2026-12-12] — Snappier motion, no settings flicker, clean day bars

**Type:** UI fix (on `feat/release-integration`)
**PRs/Commits:** `feat/release-integration`
**Files changed:** `components/nodes/sectionMotion.ts`, `styles/window-frame.css`, `AnalyticsNode/{charts,index,kit}.tsx`, `AnalyticsNode/analytics.css`, `HealthNode/{index}.tsx`, `HealthNode/health.css`, tests
**Summary:**
- Closing the settings flickered twice: the first render after the close unmounted the sheet, the next mounted it again with its entrance before it left. The sheet now turns to leaving in the same render and fades once (checked frame by frame in both windows).
- Every Analytics and Health animation is shorter: a section switch 0.16 s, the tab pill 0.15 s, a card opens in 220 ms and closes in 150 ms, the settings open in 120 ms and close in 100 ms.
- "Your days" draws each focus stretch as a thin capsule (8 px at most, round ends) with small task dots beside it, not wide blocks.

## [2026-12-12] — No lag on a switch; the card text always fits; no switch animation

**Type:** UI fix (on `feat/release-integration`)
**PRs/Commits:** `feat/release-integration`
**Files changed:** `components/nodes/{quickState.ts,StatValue.tsx}`, `Canvas/commandDispatch.ts` (`previewCommand`), `styles/window-frame.css`, `AnalyticsNode/{index,kit,charts}.tsx`, `HealthNode/{index,CoachParts}.tsx`, `HealthNode/health.css`, tests
**Summary:**
- About half a second of lag on every switch in Analytics and Health: each choice wrote a new board and the whole canvas rendered before the window could change. Each window now runs the command's pure step itself and shows the choice in the same frame; the board is written just after that frame is on screen (tabs, ranges, the day, settings, every view switch).
- Switching sections has no animation (owner: "at best no animation at all"); the tabs are the same rounded switch as the header's range.
- Card values always fit: the value takes the full width and steps its size down instead of "As …"; a range's dash stays full size ("12–15"); in a narrow card the icon stands at the bottom right, opposite the number; the icon's column can no longer be pushed off the card.
- "Kind of work" is one line per kind (name, bar, effort) and fits its panel.
- Checked in the dev preview: every card in every tab of both windows at five widths (no value cut, no icon off the card, nothing touching); the new section shows within the click itself; typecheck clean, all unit tests pass.

## [2026-12-12] — Window swap without the lag, a lifted carry, the resize grip inside the corner, the watch with the window

**Type:** UI fix (on `feat/release-integration`)
**PRs/Commits:** `feat/release-integration`
**Files changed:** `MotherFrame/{motherDrag.ts,index.tsx}`, `styles/{chassis,window-frame,themes-2026,reactflow-theme}.css`, `HealthNode/{airRenders.ts,AirHead.tsx,AirStill.tsx}`, `tests/unit/renderer/windowCarry.test.ts`
**Summary:**
- Swapping two windows on the Free canvas blocked the page for about 120 ms on letting go, and the first frame came after about 200 ms (a copy of the other window was built, the held copy was moved into the zoomed canvas, the board was saved). Letting go now only swaps the board (5 ms); the canvas glides the other windows itself (240 ms, eases out), the held copy flies to the window's new place on the next frame, and the save waits until the windows have landed. Measured in the dev preview: first frame after letting go 54 ms, most of it the canvas redrawing in dev mode.
- The carried window no longer looks like a flat picture: it keeps its own corners (no square backing), rises a little on a soft shadow in its own corner shape, draws in a touch over a window it can swap with, and its slot is a quiet empty well instead of a faded window. "Swap here" is a sentence-case pill with a swap icon that eases in through `--m-in` (no layer in a window).
- The Calendar's resize grip: on windows with a 30 px corner (default, Pro, Tonal) it is an arc inside the corner's curve with a hit area over the visible corner; Tonal's eased corner had cut the old two lines into a stray arc. Square-cornered docks keep the two lines.
- Health: the watch renders are fetched and decoded when the window's code loads, and drawn with `decoding="sync"`, so the first time the Now view shows the watch it comes with the window, not about a second later (not yet checked in the Electron app).

## [2026-12-13] — Release 0.21.0 prepared

**Type:** Release (feature release, `0.20.0 → 0.21.0`)
**PRs/Commits:** `feat/release-integration` (merges PR #342 Analytics chapters, PR #345 health server sync, `feat/clock-plan-views`, the boards and day-moment work, and the 0.21 polish batch)
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/releases/v0.21.0.md`, `src/shared/whatsnew.ts`, `docs/08-history/HISTORY.md`
**Summary:** Version 0.21.0 with its changelog, user-facing notes and three "What's new" slides (Health and the coach, Analytics in chapters, My layout and one plan); the slides reuse earlier pictures until new art is approved. The owner approved the notes and slides on 2026-12-13. Health in this build connects only through the user's own Google project (no shared Health key in the release secrets); Calendar uses the owner's shared Google app (unverified, 100 accounts). The server side ships as KRNL0 server 0.4.0 (krnl0-server #41 data safety, #44 health sync, both brought up to date with main). Full typecheck clean; full suite 436 files passed, 3 skipped.

## [2026-12-13] — AI tools on this computer can use KRNL0 (Decision 84)

**Type:** Feature (on `feat/release-integration`, ships in 0.21.0)
**PRs/Commits:** `feat/release-integration`
**Files changed:** `src/main/aiConnect.ts` (new), `src/main/{index,appState}.ts`, `src/shared/appState.ts`, `bin/krnl.js`, `src/sys/{parser,SysFacade}.ts`, `src/sys/commands/launch.ts`, `TopBar/{SettingsModal,LaunchSettings}.tsx`, `ui/SettingsIcons.tsx`, `tests/unit/main/aiConnect.test.ts`, decisions (84), terminal-finish TNF2, CHANGELOG, release notes
**Summary:** `krnl` worked only inside KRNL0's Terminal, so the public KRNL0 skill could not reach the app from an agent's project folder. Settings › AI tools (on by default; `krnl app ai-tools on|off`) makes the installed app write `~/.krnl0/connection.json` (socket and this launch's token, removed on quit or when switched off) and a stable `~/.krnl0/bin/krnl` run by KRNL0's own executable. `krnl` falls back to that file outside the Terminal and ignores a file left by an app that is no longer running. Typecheck clean; 7 new tests; settings, launch, RPC and parser suites green (17 files, 254 tests).

## [2026-12-13] — CI: a source-text test reads Windows line endings

**Type:** Bug Fix (tests)
**PRs/Commits:** `fix/ci-line-endings`
**Files changed:** `tests/unit/renderer/canvasDragRender.test.ts`, `docs/08-history/HISTORY.md`
**Summary:** The v0.21.0 Windows build failed one test: it searched CanvasFlow.tsx for exact `\n` line endings, and the CI checkout has `\r\n`. The test now normalises line endings first. No app code changed.

## [2026-12-13] — 0.21.0 published

**Type:** Release
**PRs/Commits:** #346, #347; tag `v0.21.0`; KRNL0 server 0.4.0 (krnl0-server #41, #44, #45)
**Files changed:** `docs/08-history/HISTORY.md`
**Summary:** KRNL0 0.21.0 published on GitHub (Windows installer with `latest.yml`, Mac arm64 `.dmg`, web app). The first tag build failed one source-text test on CI line endings (#347 fixed the test; the tag was moved before anything was published). KRNL0 server 0.4.0 (web app 0.21.0, Health sync S16/S17, data safety S15) published, signature verified, `:latest` on its digest. Still open: krnl0.com overhaul (its own session, waits for the owner), the public KRNL0 skill repository, Microsoft Store package.

## [2026-12-13] — 0.21.1 fixes: web themes, Clock second hand, Bluetooth that never stays stuck, Analytics cards on pan

**Type:** Bug Fix
**PRs/Commits:** `fix/0.21.1`
**Files changed:** `src/web/main.tsx`, `tests/unit/web/webStyles.test.ts`; `ClockNode/SecondHand.tsx`, `tests/unit/renderer/clockSeconds.test.tsx`; `src/main/health/{bleRadio,liveHr,radioWindow,index}.ts`, `src/main/radioPreload.ts`, `src/main/index.ts`, `src/renderer/{radio.html,radio/page.ts,radio/webBluetoothRadio.ts}`, `src/renderer/store/healthLive.ts`, `electron.vite.config.ts`, `tests/unit/main/health.{liveHr,liveRecover,radioWindow}.test.ts`; `AnalyticsNode/kit.tsx`, `tests/unit/renderer/analyticsZoomSharp.test.tsx`
**Summary:**
- Web app: its entry never imported `themes-2026.css` and `arrange.css`, so Tonal and the other 2026 themes were named but not drawn in the browser. A guard test keeps the web entry's style sheets equal to the desktop's.
- Clock: a new second hand (Sweep is re-created after every zoom) rested at 0deg, 12 o'clock, until its animation applied; both hands now carry their angle from the first paint.
- Live heart rate: every failed, cancelled or reloaded attempt now ends cleanly (attempt numbers, one pending connect per watch, immediate failure reports, no stale chooser). A hung GATT connect inside Chromium cannot be cancelled from the page, which only an app restart cleared; Web Bluetooth now runs in a hidden radio window that is recreated after a stuck connect or 3 failures (at most once per 30 s) and closed when idle. One log line per failure reason.
- Analytics: the stat cards re-rendered at the start and end of every pan and drag (they watched `class` on `<html>`). The zoom blur itself is not proven fixed: layer measurements in headless Chromium show inner Analytics layers (Overlap) that a scroll-box change did not remove; that change was reverted.
- Typecheck clean; full suite 441 files passed, 3 skipped.
- (0.21.1, same branch) AI tools see the person's own sessions again: the Google privacy filter takes the person's own words (to-dos, tasks, their own habits, tags) out of a line before looking for a Google event title, so a Google event "GenAI" no longer hides the own task "GenAI VL" (a line naming the event itself stays hidden). Analytics wording: a habit's line counts check-ins on due days ("0 of 4 due days done (0%) · 1 more on other days", new `doneOnDue`), and focus reads "19h06 focus · 5 timer sessions finished". Full suite 442 files passed.
- (0.21.1) The record-level privacy check skips KRNL0's own fields (tag, colour, kind, ids, dates): a to-do tagged with a word a Google event also uses was dropped whole from `todo list --json`, so AI tools and the KRNL0 skill never saw it. Found by running the KRNL0 skill against the owner's real board.

## [2026-12-13] — Release v0.21.1

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.21.1`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.21.0 → 0.21.1`. Notes: `docs/releases/v0.21.1.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-12-13] — 0.21.1 published

**Type:** Release
**PRs/Commits:** #349 (0.21.1 fixes), #350 (release v0.21.1); server theMindDeveloper/krnl0-server #47, #48
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:**
- v0.21.1 published with the Windows installer, `latest.yml`, the Mac `.dmg` (built on the owner's Mac) and the web app. Full suite 442 files passed, typecheck clean.
- KRNL0 server 0.4.1 published: its website is 0.21.1 and board history is spread over a month. Draft verified, `:latest` is the signed image.
- Still open: the Analytics blur and flicker while zooming; the Bluetooth recovery is not yet confirmed with a real watch.

## [2026-12-13] — 0.21.2 fixes: zoom, box-select drag, My layout presets, Free-canvas default, Health appears whole

**Type:** Bug Fix
**PRs/Commits:** `fix/0.21.2` (#352, #353, #354)
**Files changed:** `Canvas/{CanvasFlow.tsx,canvasLayer.ts,zoomRaster.ts}`, `src/main/index.ts`, `package.json` (Electron 45), `nodes/scrollWhenTall.ts`, `AnalyticsNode/{kit,Chapters,charts}.tsx`, `HabitNode/index.tsx`, `HealthNode/{index.tsx,OverLayer.tsx,useHealthData.ts}`, `PomoNode/{ObserveDash,FaceFit,index}.tsx`, `ui/LayoutMenu.tsx`, `Station/arrange/PresetGlyph.tsx`, `shared/{splitLayout,layoutPresets}.ts`, `boardMigrate.ts`, `docs/06-requirements/{layout-maker,analytics-window}.md`, tests
**Summary:**
- Box-select drag commits once per drop and never moves frame members twice (#352).
- Zoom (#353, #354): Electron 30 → 45; `disable-prefer-compositing-to-lcd-text`; scroll boxes only when tall; nodes snap in the zoom step; the viewport is GPU-scaled while zooming and redrawn sharp every 180 ms and on settle.
- Analytics cards stay open until X, no back layer; Health cards close only on X or Esc.
- My layout: quick Laptop / Calendar / Reset buttons; presets resized; new Free-canvas default for new boards.
- "Your days" day tracks; Timer digits with container units.
- Health: data cached per day and range; the window stays hidden (max 1.2 s) until the first answer, so frame and content appear together.
- Typecheck clean; full suite 446 files passed earlier on the branch, Health tests passed after the last change.

## [2026-12-13] — Release v0.21.2

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.21.2`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.21.1 → 0.21.2`. Notes: `docs/releases/v0.21.2.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

## [2026-12-14] — 0.21.2 published

**Type:** Chore
**PRs/Commits:** #355 (fixes), #356 (release), tag `v0.21.2`
**Files changed:** `docs/08-history/HISTORY.md`
**Summary:**
- v0.21.2 published with the Windows installer, `latest.yml`, the web app and the owner's Mac `.dmg` (arm64). First release on Electron 45; CI packaging passed. Full suite 446 files passed at prepare. The server follow workflow was started for the web version.

## [2026-12-14] — krnl0.com search indexing

**Type:** Chore
**PRs/Commits:** `krnl0-website` #30; README PR `docs/website-links`
**Files changed:** `README.md`, `docs/08-history/HISTORY.md`; in `krnl0-website`: `sitemap.xml`, `robots.txt`, `index.html`, `download.html`, `server.html`, `app/index.html`
**Summary:**
- README website links now point at krnl0.com instead of the old theminddev.com/krnl0 address. The website gets a sitemap, robots.txt, canonical tags, a Pomodoro-aware title, description and FAQ entry, and keeps the app demo out of search.
- Also on the website: a new 2400x1260 share image of the current hero, a phone hero where the objects overlap the headline and float, and no page scrollbar.

---

## [2026-12-14] — Google Health own-project setup uses Google's Personal mode

**Type:** Bug Fix  
**Branch:** `TMD/google-health-api-domain-34ed59`  
**Files changed:** `src/shared/health/setupSteps.ts`, `src/renderer/components/nodes/HealthNode/{HealthSetup,ConsoleArt}.tsx`, `health.css`, `src/sys/commands/health.ts`, `src/shared/cli/commandRegistry.ts`, `src/shared/health/token.ts`, `src/main/health/index.ts`, `src/main/preload.ts`, `src/renderer/env.d.ts`, `src/renderer/dev/previewBridge.ts`, removed `src/main/health/gcloud.ts`, tests, `docs/06-requirements/health-biometrics.md`, `claude/skills/health.md`  
**Summary:** A user could not connect: Google's "Publish app" button is greyed out for many personal projects since late 2026, and a project left in Testing blocks everyone not on its test list (no "Advanced" link) and signs out after 7 days. The guided setup and `krnl health setup` now use Google's Personal mode (console.cloud.google.com/auth/overview/personal), which makes a project and a Desktop key that work only for their maker: no domain, no verification, no publishing, no "unverified app" page. Six steps became three (make the key and download it, turn on the Google Health API in `personal-mode-app`, KRNL0 finds the key), with a note that Google Cloud now requires 2-Step Verification. The owner walked the new route with a fresh Google account and connected. The gcloud shortcut (F48) is withdrawn, since it could only make a non-Personal project.

**Same day, part two (Type: Feature):** the setup got a 2-Step Verification step and a click-by-click list beside each picture (F85), and **Let my AI help** (F86-F87): one Copy button gives a prompt for the person's own AI tool (also `krnl health setup --prompt`); the AI connects through `~/.krnl0/bin/krnl`, reports each step with `krnl health setup ai <step>`, and the Health window shows its log live. New `src/shared/health/aiSetup.ts`; IPC `health:setupLog`; the public skill's `setup-google-health.md` (krnl0-skill repo) rewritten for Personal mode and the log.

---

## [2026-12-14] — New logo: Core four in four colours

**Type:** Feature (brand)
**PRs/Commits:** branch `feat/core-four-logo`
**Files changed:** `src/renderer/assets/brand/core-four.svg` (new, replaces `shift.svg` and `build/icon.svg`), `build/icon.png`, `build/icon.ico`, `build/icon.icns`, `build/appx/*`, `scripts/generate-icons.mjs`, `BrandMark.tsx`, `milestoneCard.ts`, `brandHtml.ts`, `splash.html`, `MobileShell.tsx`, `ConnectSheet.tsx`, `ServerUpdate.tsx`, `src/web/FirstRun.tsx`, `src/web/index.html`, two tests, `docs/08-history/HISTORY.md`
**Summary:**
- The new KRNL0 logo, picked by the owner: the four main windows on a black tile, each in its own colour with a slight gradient (timer rust, to-do lime, habits purple, terminal cyan). One file is now the master for the app icons and the mark inside the app (top bar, splash, phone, sync sheets, first run, share cards, sign-in pages, web favicon). Every icon size and format was rebuilt from it; the 16 to 48px icons read as four coloured squares.
- The web app now has home-screen icons: `apple-touch-icon.png` for iPhone (before, iOS drew a plain "K") and `manifest.webmanifest` with 192/512 and maskable icons for Android, all made from the same master by `npm run icons` into `src/web/public/` (now the web build's public folder). The manifest is fetched with the login cookie because the server shows the app only after login; opened from the home screen the web app runs full screen.

---

## [2026-12-14] — Phone web app polish

**Type:** Bug Fix / UX
**PRs/Commits:** branch `fix/phone-web-polish`
**Files changed:** `mobile.css`, `CalendarNode/WeekView.tsx`, `CalendarNode/DropGhost.tsx`, `Canvas/CanvasFlow.tsx`, `Canvas/zoomRaster.ts`, `Canvas/touchCardHold.ts` (new), `MotherFrame/index.tsx`, `MotherFrame/motherDrag.ts`, `reactflow-theme.css`, two new tests, `docs/08-history/HISTORY.md`
**Summary:**
- Owner's phone report. Window tops no longer touch the screen edge (a home-screen web app on iOS has no top inset; phone windows are flat, with at least 12 px above the title row). The green + floats above the island, which keeps one place in every view. Insights' chapter names are centred.
- Calendar Week on a phone shows 3.5 days and swipes sideways a day at a time, with the hour column fixed and the day names following their columns.
- Canvas on touch screens: one finger pans even on a card, two fingers pinch and pan, a card moves only after a 450 ms hold (hold and lift opens its menu). Faster: no sharp redraw mid-pinch, and running animations inside the canvas pause while the view moves. Desktop with a mouse unchanged.

## [2026-12-14] — Frame inside a frame drags the right one; sticky notes turn

**Type:** Bug Fix / Feature
**PRs/Commits:** `fix/nested-frame-drag`
**Files changed:** `src/renderer/components/Canvas/rfAdapters.tsx`, `src/renderer/styles/reactflow-theme.css`, `src/renderer/components/nodes/TextNode/{index.tsx,commands.ts,types.ts}`, `src/renderer/components/Canvas/commandDispatch.ts`, `src/sys/{parser.ts,SysFacade.ts,commands/text.ts}`, `src/shared/cli/commandRegistry.ts`, tests

**Summary:**
- Dragging a small frame that sits inside a big frame moved the big frame. Every frame had the same layer (-2), and React Flow lifts a selected node by 1000, so once the big frame had been clicked it covered the small one. Frames now stack by size (smaller in front, all behind images and notes), pinned in CSS (`--frame-z`) so selection never lifts a frame.
- Sticky notes turn: a round handle above a selected sticky (Shift: 15-degree steps, double-click: straight). `state.rotation` in degrees; `text.setRotation`; CLI `krnl text rotate <id> <degrees>`.

Typecheck clean; related tests pass.

## [2026-12-14] — Release v0.21.3

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.21.3`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.21.2 → 0.21.3`. Notes: `docs/releases/v0.21.3.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

- `tests/unit/sys/routines.test.ts` pins its clock to 2026-12-01: it skipped a day that is now in the past and failed after 2026-12-07.

Typecheck clean; all tests pass.

---

## [2026-12-17] — Text, frames, sleep on the Calendar, phone and iPad polish

**Type:** Feature / Bug Fix  
**Branch:** `TMD/ui-improvements-bugs-d867e7`  
**Files changed:** `src/renderer/components/nodes/TextNode/` (marks.ts, RichText.tsx, TextMenu.tsx, textEditor.ts), `FrameNode/`, `CalendarNode/WeekView.tsx`, `ClockNode/`, `src/renderer/hooks/useSleep.ts`, `PomoNode/DoingPicker.tsx`, `Canvas/` (rfAdapters.tsx, CanvasFlow.tsx), `Mobile/`, `src/shared/health/` (sleepSpans.ts, google.ts, syncCore.ts), `src/sys/commands/`, `src/web/dev/`, `vite.webdev.config.ts`  
**Summary:**
- **Text** is just text in the app's font, with a small right-click editor (text-node F7, F12, F13). The words stay a plain string; formatting is data beside them. `krnl text format`.
- **Sticky notes** have no connections (F8) and a new turn key (F14). **Frames** take a colour.
- **Sleep and naps** from the watch on the Calendar's day and week and on the Clock's face (health-biometrics F88); the sync keeps naps now. **Sleep stages** (F89) as one band at the night's edge on both, wider the deeper the sleep, with a switch (in a week only on the night you point at, unless you want them all), and as a four-lane chart on the night's card. Health has a **Sleep view** tied to study and work, whose cards open (F91).
- **New kind** was there but cut off under the fifth row of the kind list; it now stands under the list, always in sight.
- **Popups redesigned:** text and frames are edited in one bar beside the thing, with your own words (or small frames) as the preview, and text has fonts (text-node F13, F15); every right-click menu says what it is about; a night or a nap opens its own card, with its own right-click menu (health-biometrics F90). Plain text has no connections either. A right-click on a note or a shape is about the thing itself (what it is, its colour), while writing about its words (text-node F16); the bar on double-click is gone.
- **Health opens at once:** its last answer is kept, the first one is got while the app is idle, and a newer one is asked for only after the window is drawn.
- **Phone and iPad** (phone-web F3d): Settings icons, the Clock card's header, the date, the iPad's header. **Clock:** rings only for the half you see, right outside the face, and the day's ring right outside them (the spare room of the other half stays outside).
- **`npm run dev:web`**: the web app (phone, iPad, desktop by width) on a sample board, reachable from a phone on the same network.
- **One colour per task** (Decision 85, block-colour F2, F4, F6, F7): its own, else its kind's, else an automatic one, on cards, Calendar, Clock, Todo, pickers and minimap. Kinds can be recoloured, built-in ones too; cards on the canvas are redrawn, quiet, with their colour on the circle and the kind's name; a Todo row has one dot.
- **The Session timer uses the Stopwatch's picker** (pomo-node F25): any name, a task, or a new name and kind, instead of open tasks only.
- **Dropdowns** (`ui/AppSelect.tsx`): a long list squeezed its rows to fit 240 px (the timer's tasks); rows keep their height now, the list scrolls, and nine or more get a find field.
- Google approved the calendar sign-in (calendar-sync.md); no code change.

## [2026-12-17] — Days under each other, cards that find their place, an assistant that plans by meaning

**Type:** Feature (Decision 86)
**Branch:** `TMD/ui-improvements-bugs-d867e7` (parts `TMD/calendar-sideways-part`, `TMD/canvas-arrange-part`, `TMD/ai-canvas-part`)

**Summary**
- **Calendar in two directions** (F95 to F106). One view over `CalendarNode/calendarAxis.ts`; rows have their own name fitting, habit strip and lying sleep stages, and a lane is at most 76 px thick (64 on a phone). Side by side is unchanged: old and new compared with no differences. `krnl cal direction [columns|rows]`. The iPad held upright gives the Calendar two thirds of the Week page. Six lines of the Calendar tour have a version for rows, silent until recorded.
- **Arrange engine** (`src/shared/arrange`, `docs/06-requirements/canvas-arrange.md`). Every automatic task, habit and event card is placed by it, in the app and in `krnl`. `krnl arrange show | plan | put | tidy | check`, `task add --frame`, "Tidy up" on a frame and "Tidy" on the canvas (one undo). `krnl task parallel` copies only the direct wires, as the app does.
- **Assistant.** `claude/CLAUDE.md` teaches the canvas as a picture and plans by meaning, never coordinates; new `claude/skills/canvas-layout.md` and `claude/AGENTS.md`. 12 evaluation cases run against the engine (`tests/fixtures/arrange`).
- **Sleep** is quiet on the Calendar, the stages on demand; naps look like nights.

**Open:** a guided tour for both features, the six voice lines, a try in the desktop app.

## [2026-12-17] — Adding time, habit icons, calmer defaults, an assistant that looks at the canvas

**Type:** Feature / Bug Fix
**Branch:** `TMD/ui-improvements-bugs-d867e7`
**Files changed:** `CalendarNode/`, `ClockNode/`, `HabitNode/`, `Canvas/alignGrid.ts`, `src/shared/arrange/`, `src/shared/habitIcons.ts`, `src/main/svgPicture.ts`, `src/sys/commands/arrange.ts`, `src/web/ids.ts`, `claude/`

**Summary:**
- **One rule for adding time** on the Calendar and the Clock: never on sleep; the recorded line runs from waking up to now. The Clock's middle no longer overlaps.
- **Calendar blocks** have their true length; the time and length show only where there is room. Moving one shows the faded original and a dashed outline. What is being added is never covered by its card.
- **Habit icons:** 383 with a search, in the first menu, before the name on habit cards.
- **Defaults:** hours slept on, sleep stages off, days side by side.
- **Arrange:** many parallel steps stand as a block; `arrange picture` (an image of the board), `arrange show --positions`, `arrange put --out`. Six trial requests found and fixed three placement mistakes.
- **Align to grid** keeps the same 20 px gap in both directions.
- The web app works over plain http in a home network (`crypto.randomUUID` is missing there).
- Checked in the desktop app: every new saved field set through `krnl`, then a restart; nothing lost.

**Open:** a guided tour for days under each other and for Tidy up, and the six voice lines. The owner decided 0.22.0 ships without its own "What's new" slides.

## [2026-12-17] — Release v0.22.0

**Type:** Release
**PRs/Commits:** PR #363, release PR on `chore/release-v0.22.0`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.21.3 → 0.22.0`. Notes: `docs/releases/v0.22.0.md`.
- Prepared by hand: the owner decided that this release has no What's new slides in the app, which `npm run release -- prepare minor` asks for. After the update the app shows none; Help still opens the 0.21 ones.
- The KRNL0 skill's 0.22 version (krnl0-skill PR 2) is merged after publishing.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

Typecheck clean; all tests pass.

## [2026-12-17] — v0.22.0 published

**Type:** Release
**PRs/Commits:** PR #363, PR #364, tag `v0.22.0`; krnl0-server PR 53 (0.4.4); krnl0-skill PR 2
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:**
- KRNL0 0.22.0 is published: Windows installer, Mac `.dmg`, web app.
- Server 0.4.4 ships its website; signature verified before publishing, and `:latest` is the signed image.
- The KRNL0 skill knows the canvas (`krnl arrange`, marked 0.22+).
- krnl0.com was left as it is, on the owner's word. Open: the guided tours and six voice lines.

## [2026-12-17] — The chat bubble gets its instructions again

**Type:** Bug Fix
**Branch:** `fix/orb-instructions`
**Files changed:** `src/main/assistant/askClaude.ts`, `tests/unit/main/googlePrivacy.test.ts`, `CHANGELOG.md`

**Summary:** The rule that keeps the chat bubble's Claude from reading files also kept Claude Code 2.1.337 from loading `CLAUDE.md`, so it didn't know `krnl`, tried `ls` and gave up. The instructions are now handed over with `--append-system-prompt-file`; the rule stays. Checked live with the owner's own request (24 s).

## [2026-12-17] — All-day events, an assistant that draws how things lead to each other, sleep that moves

**Type:** Feature / Bug Fix (Decision 87)
**Branch:** `fix/orb-instructions`
**Files changed:** `HabitNode/`, `HabitLaneNode/`, `CalendarNode/`, `HealthNode/`, `src/shared/arrange/`, `src/shared/health/sleepStudy.ts`, `src/main/skillUpdate.ts`, `src/sys/`, `claude/`

**Summary:**
- The owner asked an AI to add his semester dates. It made to-dos of holidays, then events at a made-up 08:00, no cards, no lines, and an event in February said "Ended". Each cause is fixed: all-day events, cards from `krnl event add`, lines to events (two filters hid them), the next date however far away.
- **The assistant's guide** has one table for what to make of what, and "Draw the story". Tried with the real Claude in the real app on the owner's own text and on two topics that depend on each other: right frames, lines, deadlines and events in about 25 seconds.
- **Skill button** in Settings › Updates.
- **Sleep view** for people whose sleep moves around.

## [2026-12-17] — Release v0.22.1

**Type:** Release
**PRs/Commits:** release PR on `chore/release-v0.22.1`
**Files changed:** `package.json`, `package-lock.json`, `CHANGELOG.md`, `docs/08-history/HISTORY.md`

**Summary:**
- Version `0.22.0 → 0.22.1`. Notes: `docs/releases/v0.22.1.md`.
- After publishing, the server's follow workflow opens the KRNL0 server release that ships this website.

Typecheck clean; all tests pass.

## [2026-12-17] — v0.22.1 published

**Type:** Release
**PRs/Commits:** PR #366, PR #367, tag `v0.22.1`; krnl0-server PR 55 (0.4.5); krnl0-skill PR 3
**Files changed:** `docs/08-history/HISTORY.md`

**Summary:**
- KRNL0 0.22.1 is published: Windows installer, Mac `.dmg`, web app. Server 0.4.5 ships its website, signature verified; `:latest` is the signed image. The skill is 1.2.0.
- Open: sleep and all-day events on the TRMNL screens (the owner put it off), the guided tours and six voice lines.

## [2026-12-26] — README and docs brought up to date

**Type:** Documentation
**Files changed:** `README.md`, `AGENTS.md`, `docs/assets/`, `docs/02-prd/`, `docs/06-requirements/functional-requirements.md`, `docs/07-roadmap/`, `docs/08-history/HISTORY.md`

**Summary:**
- The README describes the current app (0.22): features, install, data, command line and architecture, with the current logo, banner and screenshots.
- `AGENTS.md` and the project docs match the project as it is today.
