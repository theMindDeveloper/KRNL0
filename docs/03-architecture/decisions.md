# krnl0 — Architecture Decision Log
*May 2026 · Pre-build architecture brief*

This document records the key architectural decisions made before writing code — including alternatives considered and why they were rejected.

---

## Context

Building krnl0: a desktop app that's an infinite-canvas personal OS. Pomodoro, habits, todos — all as connectable nodes on one whiteboard. Local-first.

The defining feature: Claude Code can drive the app itself through a defined CLI surface. The user opens a terminal node, types `claude`, and from there can speak or type instructions that read and modify the board. The terminal is a first-class peer to the GUI, not a power-user escape hatch.

Solo developer. 10-week timeline. Never built a desktop app before. Every decision has to be justifiable against those constraints.

---

## Decision 1 — Desktop runtime: Tauri vs Electron

**Rejected: Tauri**

Arguments for Tauri:
- Smaller bundles (~10MB vs ~150MB)
- Faster, feels more native
- Growing ecosystem

Arguments against Tauri for this project:
- Rust learning curve for anything backend-heavy
- Terminal embedding via `portable-pty` (Rust) is less documented than `node-pty` (Node)
- Solo dev, 10 weeks, learning TypeScript at the same time — Rust on top is too much

**Chosen: Electron**

Electron wins because:
- One language (TypeScript) end-to-end
- `node-pty` for terminal embedding is battle-tested (VS Code, Hyper, Warp all use it)
- Massive ecosystem — `node-pty`, `xterm.js`, `electron-builder` all work out of the box
- 150MB binary is acceptable for a desktop productivity app

**Status: Locked in PRD v0.6.0.**

---

## Decision 2 — Terminal node tech stack

The terminal node has to be a real shell (PowerShell on Windows, zsh/bash on Mac), not a fake REPL. The user must be able to launch `claude` inside it and have Claude Code work normally.

**Chosen stack:**
- **Backend:** `node-pty` — pseudo-terminal that works on Mac/Linux (POSIX PTY) and Windows (ConPTY). Spawns the shell, handles resize, streams I/O.
- **Frontend:** `xterm.js` (via `@xterm/xterm`) — renders ANSI escape codes, handles cursor, scrollback, selection.
- **Bridge:** Electron IPC — `node-pty` lives in the main process, `xterm.js` in the renderer, connected via `ipcMain`/`ipcRenderer`.

**Effort estimate:** 1–2 weeks of focused work to get a stable cross-platform terminal that can host `claude`. This is the riskiest piece; it should be built first.

---

## Decision 3 — How Claude Code drives the app

**Rejected: MCP server**

The original idea was to run an MCP server inside the app and have Claude Code auto-discover it. This is clean architecturally but adds complexity:
- Running a local HTTP/stdio server inside an Electron app is non-trivial
- Auto-discovery configuration is fragile
- v1 scope doesn't justify it

MCP is the right call for v1.1 as a polish step. Cut for v1.

**Chosen: `sys` CLI subprocess**

Claude Code (as `ClaudeCodeProvider`) spawns `claude -p` with `--allowedTools Bash`. Claude Code then runs `sys` commands via its Bash tool. Same surface, simpler plumbing.

The insight: **Claude Code does not need privileged access to the app.** It uses the same CLI a power user would type. No backdoor, no special protocol.

```bash
claude -p "add a todo to call mom" \
  --output-format json \
  --allowedTools "Bash,Read,Edit,Write"
# CWD = codebase folder where CLAUDE.md lives
# Claude reads CLAUDE.md, runs: sys todo add "call mom"
# board.json updates, file watcher fires, canvas re-renders
```

**Status: Locked in PRD v0.6.0.**

---

## Decision 4 — Node + edge architecture

Non-negotiable. Decided before the architecture brief.

Every widget conforms to one `Node` interface: `kind`, JSON `state`, pure `render` function, typed `events`, typed `commands`, `config` schema. Edges are directed `event → command` mappings stored as data in `board.json`.

**Key rule:** No direct imports between node modules. All cross-node communication goes through edges. The kernel dispatches.

The `sys` CLI uses the same command surface that edges use. Edges fire commands locally; Claude Code fires commands through `sys`. Same surface, two callers.

**Status: Locked.**

---

## Decision 5 — Source of truth

**Chosen: `board.json` as singleton**

One JSON file in `~/Documents/krnl0/board.json`. No SQLite, no IndexedDB, no cloud.

Why:
- Human-readable, diffable, backupable
- File watcher pattern (Observer) connects persistence to UI with zero glue code
- Matches the "local-first, yours to own" conviction
- Simple enough for a solo dev to reason about completely

**Persistence rule:** persist intent, derive presentation. A running Pomodoro stores `startedAt` + `durationMin`. The countdown is computed every render from `now() - startedAt`. Never save UI-derived state.

**Status: Locked.**

---

## Decision 6 — v1 scope cuts

Cut before week 1 to keep the scope honest:

| Cut | Reason |
|---|---|
| Plugin system | Adds architecture complexity (sandboxing, manifest, registry). Built-in nodes only. |
| Multiple boards | One board in v1. |
| Cloud sync / multiplayer | Local-first only. |
| Mobile companion | Out of scope. |
| Journal node | Deferred to v1.5. |
| MCP server | Deferred to v1.1. |
| ElevenLabs TTS | Deferred to v1.1. Piper is free and local. |
| OpenAI Realtime | Cost + complexity. |
| Custom themes | ~~Token system supports them; we don't ship more than light + dark.~~ **Superseded by ADR 0009 (2026-11-01):** frame styles carry full theme manifests. |

**Status: Locked. Do not re-open.**

---

## Build order

1. **Terminal node first** — riskiest piece. If `node-pty` cross-platform is broken, we learn early.
2. **`sys` CLI** — the mutation surface. Everything else depends on it.
3. **Canvas + one node** — prove the board renders.
4. **Close the loop** — one `sys` call from Claude Code updates the canvas. End-to-end proof.
5. **Expand** — add remaining mothers, edges, voice.

---

# Phase 2 — Node Contracts (binding)

The decisions below (7–12) lock the contracts backend-dev implements for Week 2. They are derived from PRD v0.6.0 §7 and the locked decisions 1–6. They do not relax any earlier rule; they make the rules concrete enough to write code against.

---

## Decision 7 — Canvas Transform State

**Date:** 2026-05-10
**Status:** Accepted
**Author:** architect

### Context

The canvas needs pan and zoom. The transform `(x, y, zoom)` could live in three places: React local state inside `Canvas`, the Zustand `boardStore`, or `board.json` itself. PRD §7.5 already shows a `viewport` field in `board.json`. Decision 5 says "persist intent, derive presentation" — viewport position is intent (the user *chose* to look here), not derived. Pan and zoom must be smooth (60fps), so writes that hit disk on every pointer event are unacceptable.

### Decision

The canvas transform is a single source of truth in `boardStore`. It is **persisted** to `board.json` under `viewport`, but writes are **debounced at 500ms** so a pointer-drag does not thrash the disk.

**Coordinate convention (binding):** `viewport.x` and `viewport.y` are **screen-space pixels** — they are the literal `translate()` arguments applied to the canvas transform layer **before** `scale(zoom)`. The CSS transform order is fixed: `translate(viewport.x, viewport.y) scale(viewport.zoom)`. The forward map from a node's stored world position `(wx, wy)` to its on-screen pixel position is therefore `(viewport.x + wx * viewport.zoom, viewport.y + wy * viewport.zoom)` (plus the constant `top: 50%; left: 50%` origin offset, which is shared by all nodes and irrelevant to the math).

**Pan is 1:1 in screen pixels.** A pointer delta of `(dx, dy)` produces `viewport.x += dx; viewport.y += dy`. Do **not** divide by zoom — the translate is already screen-space, so dividing would make pan sluggish at high zoom and twitchy at low zoom.

**Zoom uses focal-point math** so the world point under the cursor stays under the cursor across the zoom step. Derivation, given a `wheel` event at screen position `(sx, sy)` and a multiplicative `factor`:

```
worldX_before = (sx - viewport.x) / viewport.zoom
worldY_before = (sy - viewport.y) / viewport.zoom
newZoom       = clamp(viewport.zoom * factor, 0.25, 4)
viewport.x    = sx - worldX_before * newZoom
viewport.y    = sy - worldY_before * newZoom
viewport.zoom = newZoom
```

This formula and the pan rule are mutually consistent under the `translate ∘ scale` order chosen above. Reversing the order (`scale ∘ translate`) would require pan to divide by zoom and would invert the focal formula — that path is **rejected**.

### Contract

```typescript
// src/shared/types/board.ts — already exists, no change
interface BoardViewport { x: number; y: number; zoom: number; }
// x, y are screen-space pixel offsets applied BEFORE scale.
// zoom is dimensionless, clamped [0.25, 4].

// src/renderer/store/boardStore.ts — additions
interface BoardStore {
  // ...existing
  viewport: BoardViewport;                 // mirrors board.viewport, drives Canvas
  setViewport: (v: BoardViewport) => void; // updates store; debounced writer pushes to board.json
  panBy: (dxScreen: number, dyScreen: number) => void;     // screen pixels, no zoom division
  zoomAt: (focalScreenX: number, focalScreenY: number, factor: number) => void;
}
```

**CSS contract (binding — must match this exact order):**

```tsx
<div style={{
  transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
  transformOrigin: '0 0',
}}>
```

**Behavioural rules:**

- **Initial viewport:** `{ x: 0, y: 160, zoom: 1 }` so all four mothers are visible (PRD §7.1). Note: this is screen-space — the layer is offset 160px down so the cluster centred at world `(0, 160)` lands near the screen centre after the `top: 50%; left: 50%` origin shift.
- **Pan:** middle-mouse-button OR space+left-mouse drag. `pointerdown` calls `setPointerCapture`; `pointermove` adds the raw screen delta: `panBy(e.movementX, e.movementY)`; `pointerup` releases capture. Left-mouse drag without space is reserved for node interactions.
- **Zoom:** `wheel` event. `factor = Math.exp(-deltaY * 0.001)`. Apply the focal formula above. Clamp `zoom` to `[0.25, 4]`.
- **Persistence:** `setViewport` updates the store synchronously; a 500ms debounced effect writes `board.viewport` and triggers `sys board save`. The pointer/wheel handlers never write directly.
- **Home key:** resets viewport to `{ x: 0, y: 160, zoom: 1 }` (PRD §7.1).

### Consequences

- Enables: smooth pan/zoom, viewport persists across restarts, single store-driven render.
- Forecloses: per-node viewport overrides, multiple cameras, animated transitions on viewport (can be added later without breaking the contract).
- Risk: debounced write means a crash within 500ms of the last pan loses that viewport delta. Acceptable — viewport is low-stakes.

---

## Decision 8 — Node Kind Dispatch

**Date:** 2026-05-10
**Status:** Accepted
**Author:** architect

### Context

`Canvas` currently renders a placeholder `<div>` for every node regardless of `kind` (see `src/renderer/components/Canvas/index.tsx:70`). The node spec (§7.2) says every node type registers a kernel-side spec with a pure `render` function. We need a single dispatch point that maps `node.kind` → component, and a single `NodeProps` shape that every node component accepts. Rule 5 from §7.2 forbids cross-node imports, so the dispatch map must live outside any individual node module.

**Naming note (added 2026-05-10 during PR #2):** The kernel-side registration interface in `src/shared/types/node.ts` was originally named `NodeKind<TState, TConfig>`. This decision needs a *literal-union* name for the set of valid kind strings — and `NodeKind` is the natural name for that string type, since it describes what `node.kind` actually is. To resolve the collision: the existing interface is renamed to **`NodeKindSpec<TState, TConfig>`** (it is a *spec* describing how a kind behaves), and **`NodeKind`** is reserved for the literal union of kind strings. Rationale: in day-to-day code (commands, switches, registry keys, IPC payloads) the union is used 10× more often than the spec, so it deserves the shorter name. The spec is a once-per-kind registration; spelling it `NodeKindSpec` is fine.

### Decision

A central registry module `src/renderer/components/nodes/registry.ts` exports a `Record<NodeKind, ComponentType<NodeProps>>`. Canvas iterates `board.nodes`, looks up the component by `node.kind`, and renders it with `NodeProps`. Unknown kinds render a fallback `<UnknownNode>` (do not throw — a future node `kind` should not crash the canvas).

The kernel-side registration interface (formerly `NodeKind<T,C>`) is renamed to `NodeKindSpec<T,C>` to free the `NodeKind` name for the literal union below.

### Contract

```typescript
// src/shared/types/node.ts — kind values are string literals
export type NodeKind = 'pomo' | 'todo' | 'habit' | 'term'
                    | 'pomo.session' | 'todo.task' | 'habit.day';

// src/shared/types/node.ts — kernel registration spec (renamed from NodeKind)
export interface NodeKindSpec<TState, TConfig> {
  kind: NodeKind;
  defaultState: () => TState;
  defaultConfig: () => TConfig;
  render: (props: RenderProps<TState, TConfig>) => ReactElement; // pure
  commands: Record<string, CommandHandler<TState>>;
  events: readonly string[];
  schema: ZodSchema<TState>;
}

// src/renderer/components/nodes/types.ts
export interface NodeProps<TState = unknown, TConfig = unknown> {
  node: Node<TState, TConfig>;
  selected: boolean;
  onCommand: (command: string, args?: Record<string, unknown>) => void;
  onSelect: () => void;
  // Drag is only enabled for child nodes; mothers ignore drag handlers.
  onDragStart?: (e: React.PointerEvent) => void;
}

// src/renderer/components/nodes/registry.ts
import { PomoNode } from './PomoNode';
import { TodoNode } from './TodoNode';
import { HabitNode } from './HabitNode';
import { TerminalNode } from './TerminalNode';
import { UnknownNode } from './UnknownNode';

export const NODE_REGISTRY: Record<string, ComponentType<NodeProps>> = {
  pomo: PomoNode,
  todo: TodoNode,
  habit: HabitNode,
  term: TerminalNode,
};

export function resolveNodeComponent(kind: string): ComponentType<NodeProps> {
  return NODE_REGISTRY[kind] ?? UnknownNode;
}
```

**Canvas dispatch (replaces the TODO at `Canvas/index.tsx:70`):**

```typescript
const Component = resolveNodeComponent(node.kind);
return <Component key={node.id} node={node} selected={...} onCommand={...} onSelect={...} />;
```

**Rules:**

- Every node component is a pure function of `NodeProps`. Local UI state (e.g. an open inline editor) is allowed inside the component but MUST NOT change board state — only `onCommand` does that.
- `onCommand` is the single channel out of a node component. Side effects, `sys` calls, IPC — all routed through `onCommand`. The kernel translates the command into a state mutation.
- No node component imports from another node component module. Shared primitives (buttons, inputs, port handles) live in `src/renderer/components/nodes/_shared/`.

### Consequences

- Enables: adding a new node kind is one entry in `NODE_REGISTRY` plus one component file.
- Forecloses: nodes calling each other directly. All cross-node logic goes through edges (Decision 4).
- Tight coupling between `Canvas` and the registry is intentional and centralised.

---

## Decision 9 — PomoNode State Contract

**Date:** 2026-05-10
**Status:** Accepted (superseded in part by Decision 22 — see below)
**Author:** architect

> **Update 2026-05-13:** Decision 22 adds `activeTaskId: string | null` to `PomoState`, canonicalises `PomoConfig` to `{ sessionMin, shortBreakMin, longBreakMin, longBreakEvery }`, and changes `pomoComplete` to branch break length on `(sessionsCompleted + 1) % longBreakEvery`. The FSM, transitions, and persistence rule below are otherwise unchanged.

### Context

PRD §7.4 fixes the persistence rule: store `startedAt`, derive the countdown. The mother PomoNode owns the *current* session and a *history* of prior sessions. Restart-resume is a hard requirement (R9 in PRD §1) — closing and reopening the app while a Pomodoro is running must show the correct elapsed time. Children of kind `pomo.session` may also be spawned for individual focus blocks; those are out of scope for this decision (defined when needed).

### Decision

PomoNode `state` follows a finite-state machine with four named statuses. The countdown is **always derived** from `now - startedAt`; it is never written to state. On app load, if `status === 'running'` and `now - startedAt >= durationMin * 60_000`, the kernel auto-emits `pomo.complete` once before first render so the timer naturally transitions to `done` without flicker.

### Contract

```typescript
// src/renderer/components/nodes/PomoNode/types.ts
export type PomoStatus = 'idle' | 'running' | 'break' | 'done';

export interface PomoSessionRecord {
  id: string;                  // ULID
  startedAt: string;           // ISO 8601
  endedAt: string;             // ISO 8601
  durationMin: number;
  label: string;
  completed: boolean;          // false if cancelled
}

export interface PomoState {
  status: PomoStatus;
  startedAt: string | null;    // ISO; null when status === 'idle' or 'done'
  durationMin: number;         // default 25
  breakMin: number;            // default 5
  label: string;               // default ''
  sessionsCompleted: number;   // incremented on completion
  history: PomoSessionRecord[];
}

export interface PomoConfig {
  defaultDurationMin: number;  // default 25
  defaultBreakMin: number;     // default 5
  longBreakEvery: number;      // default 4
  longBreakMin: number;        // default 15
}

// Default state factory
export const defaultPomoState = (): PomoState => ({
  status: 'idle',
  startedAt: null,
  durationMin: 25,
  breakMin: 5,
  label: '',
  sessionsCompleted: 0,
  history: [],
});
```

**Commands (every state change must go through one of these — Rule 3 from §7.2):**

| Command | Args | Pre | Post |
|---|---|---|---|
| `pomo.start` | `{ label?, durationMin? }` | `status === 'idle'` or `'done'` | `status = 'running'`, `startedAt = now()` |
| `pomo.cancel` | `{}` | `status === 'running'` | append cancelled record to history; `status = 'idle'`; `startedAt = null` |
| `pomo.complete` | `{}` | `status === 'running'` and `now - startedAt >= durationMin * 60_000` | append completed record; `sessionsCompleted++`; `status = 'break'`; `startedAt = now()` |
| `pomo.skipBreak` | `{}` | `status === 'break'` | `status = 'idle'`; `startedAt = null` |
| `pomo.endBreak` | `{}` | `status === 'break'` and `now - startedAt >= breakMin * 60_000` | `status = 'idle'`; `startedAt = null` |
| `pomo.setLabel` | `{ label }` | always | update `label` |
| `pomo.setDuration` | `{ minutes }` | `status !== 'running'` | update `durationMin` |

**Events (emitted by kernel after state transition):**

- `pomo.started` — fired by `pomo.start`
- `pomo.completed` — fired by `pomo.complete`
- `pomo.cancelled` — fired by `pomo.cancel`

**Render rules:**

- Compute `elapsedMs = status === 'running' || status === 'break' ? Date.now() - Date.parse(startedAt) : 0`.
- `remainingMs = (status === 'running' ? durationMin : breakMin) * 60_000 - elapsedMs`.
- A `requestAnimationFrame` (or 500ms `setInterval`) drives the visual tick. The tick **does not write state**. When `remainingMs <= 0` and `status === 'running'`, the component fires `onCommand('pomo.complete')`.
- On boot, the kernel inspects every PomoNode: if `status === 'running'` and the deadline has passed, it dispatches `pomo.complete` *before* first render.

### Consequences

- Enables: lossless restart-resume, a clean session log for habits/journaling integrations.
- Forecloses: storing a paused timer (no `paused` status) — pause is achievable by `cancel + start` if needed; explicit pause is deferred to v1.1 to keep the FSM small.
- The "tick must not write state" rule prevents 60fps writes to `board.json`.

---

## Decision 10 — TodoNode State Contract

**Date:** 2026-05-10
**Status:** Accepted
**Author:** architect

### Context

The Todo mother holds the active task list. Reordering needs a stable rule (PRD lists "undone first, done last"). IDs must be stable across reorders so React keys, edges, and `sys` references all remain valid. Crypto.randomUUID is available in Electron renderer and main; ULID is preferred for sortable IDs but adds a dependency. We choose `crypto.randomUUID()` for v1 simplicity — sortability isn't required because `createdAt` provides the order signal.

### Decision

TodoNode `state` is a flat array of items. Sort order is computed at render time from `(done, createdAt)`: undone before done, then ascending by `createdAt` within each group (stable). Storage order in the array is **insertion order**, never sorted in place — this preserves an audit trail and makes diffs in `board.json` legible.

### Contract

```typescript
// src/renderer/components/nodes/TodoNode/types.ts
export interface TodoItem {
  id: string;             // crypto.randomUUID()
  text: string;
  done: boolean;
  createdAt: string;      // ISO 8601
  completedAt: string | null; // ISO when done = true, null otherwise
}

export interface TodoState {
  items: TodoItem[];      // insertion order; render sorts a copy
}

export interface TodoConfig {
  showCompleted: boolean; // default true
  maxVisible: number;     // default 50
}

export const defaultTodoState = (): TodoState => ({ items: [] });
```

**Commands:**

| Command | Args | Effect |
|---|---|---|
| `todo.add` | `{ text }` | append `{ id: crypto.randomUUID(), text, done: false, createdAt: now(), completedAt: null }` |
| `todo.toggle` | `{ id }` | flip `done`; set `completedAt = done ? now() : null` |
| `todo.edit` | `{ id, text }` | update `text` (no-op if item missing) |
| `todo.remove` | `{ id }` | filter out the item |
| `todo.clearDone` | `{}` | filter out all `done === true` items |

**Events:** `todo.added`, `todo.completed` (only on `done: false → true`), `todo.removed`.

**Render sort (pure, applied to a copy):**

```typescript
const visible = [...state.items]
  .filter(i => config.showCompleted || !i.done)
  .sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return a.createdAt.localeCompare(b.createdAt); // stable lexicographic on ISO
  })
  .slice(0, config.maxVisible);
```

### Consequences

- Enables: trivial undo via `board.json` diff, edges keyed off `todo.completed`.
- Forecloses: drag-to-reorder semantics in v1 (would require an explicit `order` field). Re-add when needed.
- IDs are opaque strings — never parsed, never relied on for ordering.

---

## Decision 11 — HabitNode State Contract

**Date:** 2026-05-10
**Status:** Accepted
**Author:** architect

### Context

Habits is a 7-day grid. The week boundary needs a rule that survives time-zone weirdness, daylight-saving transitions, and the user's local Sunday-midnight rollover. Storing only the current week's `boolean[7]` would lose history; we need enough data to render *and* to compute streaks. Streaks are emotionally load-bearing (PRD §7.1: "streaks") so the rule must be unambiguous.

### Decision

Each habit stores a sparse log of completion **dates** (local YYYY-MM-DD strings), not a rolling boolean grid. The 7-day grid the user sees is **derived** from the log against the current week. Streak count is derived: walk backwards from today through the log, counting consecutive days; if today is not yet marked, the streak ends at yesterday so the user does not see "0" before completing today's check.

`weekStart` is computed (not stored) as the most recent Monday in the user's local time zone. `grid[0]` is Monday, `grid[6]` is Sunday — ISO 8601 week ordering.

### Contract

```typescript
// src/renderer/components/nodes/HabitNode/types.ts
export interface Habit {
  id: string;              // crypto.randomUUID()
  name: string;
  createdAt: string;       // ISO 8601
  log: string[];           // ['2026-05-10', '2026-05-09', ...] — sorted desc, unique, local YYYY-MM-DD
  archived: boolean;       // default false; archived habits hidden from grid
}

export interface HabitState {
  habits: Habit[];
}

export interface HabitConfig {
  weekStartsOn: 'monday';  // locked for v1
}

export const defaultHabitState = (): HabitState => ({ habits: [] });
```

**Commands:**

| Command | Args | Effect |
|---|---|---|
| `habit.add` | `{ name }` | push new Habit with empty log |
| `habit.toggleDay` | `{ id, date }` (date defaults to today) | toggle membership of `date` in the habit's log; keep log sorted desc |
| `habit.markDone` | `{ id }` | ensure today is in the log (idempotent) — used by edges (e.g., pomo→habit) |
| `habit.rename` | `{ id, name }` | update name |
| `habit.archive` | `{ id }` | set `archived = true` |
| `habit.remove` | `{ id }` | delete the habit (irreversible) |

**Events:** `habit.created`, `habit.markedDone` (only when toggle goes false→true for today), `habit.streakBroken` (emitted on app startup if a previously-active streak is now broken — fires once per habit per session).

**Derived helpers (pure, render-only — never written):**

```typescript
function todayLocal(): string { /* YYYY-MM-DD in local TZ */ }
function mondayOfThisWeek(): Date { /* most recent Monday 00:00 local */ }

function gridFor(habit: Habit): boolean[7] {
  const monday = mondayOfThisWeek();
  return Array.from({length: 7}, (_, i) => {
    const d = addDays(monday, i);
    return habit.log.includes(toYMD(d));
  });
}

function streak(habit: Habit): number {
  const today = todayLocal();
  const set = new Set(habit.log);
  let count = 0;
  let cursor = set.has(today) ? today : prevDay(today);
  while (set.has(cursor)) { count++; cursor = prevDay(cursor); }
  return count;
}
```

**Rules:**

- Dates in `log` are **local-time YYYY-MM-DD strings**, not UTC ISO timestamps. This avoids the "I checked at 11pm but it counts as tomorrow in UTC" bug.
- Sort log descending; `toggleDay` re-sorts.
- The week boundary recalculates implicitly on the next render after Sunday midnight — no scheduled tick needed because `mondayOfThisWeek()` reads the current clock.

### Consequences

- Enables: arbitrarily long history (months of streaks), back-dated entries via `habit.toggleDay({ date })`.
- Forecloses: per-day partial completion (a habit is either done that day or not). Adding "intensity" later requires changing the log shape.
- Time-zone changes (user travels) may produce one anomalous day; acceptable for v1.

---

## Decision 12 — TerminalNode IPC Contract

**Date:** 2026-05-10
**Status:** Accepted
**Author:** architect

### Context

Decision 2 fixed the stack: `node-pty` in main, `xterm.js` in renderer, IPC bridge between them. Multiple TerminalNode instances may exist on the canvas (children spawned by the user), so the protocol must be **session-keyed**. The pty lifecycle belongs in the **main process** because `node-pty` is a native module and renderers shouldn't load native code under modern Electron sandboxing.

### Decision

Terminal sessions are owned by the main process and identified by a `sessionId` (the renderer-side TerminalNode's `node.id`). The renderer requests session creation; the main process spawns the pty and streams data back via a session-scoped event. The renderer never holds a pty handle — only a sessionId.

### Contract

**IPC channel names (all lowercase, colon-namespaced, request/reply for invocations and on/send for streams):**

| Channel | Direction | Payload | Reply |
|---|---|---|---|
| `pty:create` | renderer→main (invoke) | `{ sessionId: string, shell?: string, cwd?: string, cols: number, rows: number, env?: Record<string,string> }` | `{ ok: true, pid: number } \| { ok: false, error: string }` |
| `pty:write` | renderer→main (send) | `{ sessionId: string, data: string }` | — |
| `pty:resize` | renderer→main (send) | `{ sessionId: string, cols: number, rows: number }` | — |
| `pty:kill` | renderer→main (invoke) | `{ sessionId: string, signal?: string }` | `{ ok: true }` |
| `pty:data` | main→renderer (send) | `{ sessionId: string, data: string }` | — |
| `pty:exit` | main→renderer (send) | `{ sessionId: string, exitCode: number, signal: string \| null }` | — |

**Lifecycle:**

1. Renderer mounts a `TerminalNode`. On mount it calls `ipcRenderer.invoke('pty:create', { sessionId: node.id, cols, rows })`.
2. Main process spawns `node-pty.spawn(shell, [], {cwd, env, cols, rows})`, registers `onData` and `onExit` handlers that forward to the renderer scoped by `sessionId`, and stores the pty in a `Map<sessionId, IPty>`.
3. Renderer subscribes once at startup (in `preload.ts`) to `pty:data` and `pty:exit`; it dispatches each event to the matching xterm instance using `sessionId`.
4. xterm's `onData` (user keystrokes) calls `ipcRenderer.send('pty:write', {sessionId, data})`.
5. ResizeObserver on the xterm container debounces and calls `ipcRenderer.send('pty:resize', {sessionId, cols, rows})`.
6. On unmount the renderer calls `ipcRenderer.invoke('pty:kill', {sessionId})`. Main kills the pty and removes it from the Map.
7. If the user closes the window, main iterates the Map and kills all ptys (`app.on('before-quit')`).

**Default shell:**

```typescript
// main process
const defaultShell = process.env.KRNL0_SHELL
  ?? (process.platform === 'win32'
        ? 'powershell.exe'
        : (process.env.SHELL ?? '/bin/zsh'));
```

**Why PowerShell, not cmd.exe.** Earlier revisions of this contract listed `process.env.COMSPEC ?? 'powershell.exe'` on Windows — `COMSPEC` resolves to `cmd.exe` on every default Windows install, so the "fallback" never triggered. This was changed (PR #71) after cmd.exe demonstrated several TTY-semantics problems through node-pty's ConPTY backend:

- cmd.exe ignores `0x7f` (DEL), forcing a renderer-side translation to `0x08` (PR #70). bash, zsh, and PowerShell all accept `0x7f` natively.
- cmd.exe is a 1985-era line-oriented batch interpreter, not a TTY-aware shell. Tab completion, history, ANSI colour, and Unicode are all degraded.
- `claude` and other modern CLIs assume a real shell environment.

PowerShell ships preinstalled on every supported Windows version (`powershell.exe` is Windows PowerShell 5.1; the newer `pwsh.exe` is PowerShell 7+ if separately installed). The user can override either by setting `KRNL0_SHELL=cmd.exe` (or `pwsh.exe`, or any other path) in their environment before launching the app.

`cwd` defaults to the user's home dir. Override allowed via `pty:create` args (used by the kernel when launching `claude` inside the codebase folder — see Decision 3).

**Security:**

- The main process **must** validate that `sessionId` is a known nodeId in the current board before honoring `pty:write` / `pty:resize` / `pty:kill`. A renderer compromise must not let arbitrary sessions spawn or be hijacked.
- The `shell`, `cwd`, and `env` parameters from the renderer are accepted for v1 (single-user local app). If a sandboxed mode is added later, these become server-controlled.

**Type definitions:**

```typescript
// src/shared/types/ipc.ts
export interface PtyCreateArgs {
  sessionId: string;
  shell?: string;
  cwd?: string;
  cols: number;
  rows: number;
  env?: Record<string, string>;
}
export type PtyCreateResult =
  | { ok: true; pid: number }
  | { ok: false; error: string };

export interface PtyWriteArgs   { sessionId: string; data: string; }
export interface PtyResizeArgs  { sessionId: string; cols: number; rows: number; }
export interface PtyKillArgs    { sessionId: string; signal?: string; }
export interface PtyDataEvent   { sessionId: string; data: string; }
export interface PtyExitEvent   { sessionId: string; exitCode: number; signal: string | null; }
```

### Consequences

- Enables: multiple terminals on one canvas, hosting `claude` inside any of them, clean shutdown.
- Forecloses: running ptys in renderer (by design — native modules stay in main).
- Native-module pain (rebuilds for Electron version) is concentrated in one place; the `@electron/rebuild` postinstall hook (Decision 18) absorbs it.

### Status: Re-affirmed 2026-05-10

**What happened.** Phase 2 implementation (commit `4fa99b63`) substituted Node's built-in `child_process.spawn` for `node-pty` in `src/main/ipc/handlers.ts`. The motivation was pragmatic: `node-pty` is a native module that needs a per-Electron-version rebuild, and at that moment the build pipeline did not have a postinstall hook wired up. `child_process` ships with Node and required no extra tooling, so it looked like a zero-risk shortcut to unblock the rest of Phase 2.

**Why it produced an unusable terminal.** `child_process.spawn` with `stdio: ['pipe', 'pipe', 'pipe']` does not allocate a pseudo-terminal. On Windows specifically, `cmd.exe` and `powershell.exe` detect the absence of a console (no ConPTY, no `isatty`) and switch to **non-interactive pipe mode**: line-buffered, no character echo, no readline editing, no ANSI cursor handling, no job-control signal forwarding. Verified on this branch by instrumenting the IPC chain — `stdin.write` returns `true`, the byte reaches the child, but stdout produces nothing visible until a full line + newline is buffered, and even then the input is never echoed. The user sees a black rectangle that "eats" keystrokes. This violates F9 (echo), F10 (backspace edits the buffer), F11 (Enter submits), F12 (arrow-key history / cursor nav), and F14 (`claude` interactive prompt). It also defeats the entire reason a terminal node exists per Decision 3 — `claude` cannot run without a TTY.

**Resolution.** Revert to the original Decision 12 contract: `node-pty` in main, `xterm.js` in renderer. Real ConPTY on Windows, real POSIX PTY on macOS / Linux. No pipe-mode fallback path — a fallback is what produced the bug, and "no terminal" is a clearer failure mode than "broken terminal."

**Install / rebuild expectation.** `node-pty` is added to `dependencies` (runtime, not dev — it is required at app start). `@electron/rebuild` is added to `devDependencies` and wired to a `postinstall` script that targets `node-pty` against the installed Electron version's ABI. Full mechanics in Decision 18.

**IPC contract — unchanged.** The channel names (`pty:create`, `pty:write`, `pty:resize`, `pty:kill`, `pty:data`, `pty:exit`) and their payload shapes as defined above are preserved verbatim. `node-pty` plugs in as a drop-in replacement for the `child_process` handlers because the data flow (write bytes / receive bytes / resize / kill) is identical at the IPC boundary. The renderer side does **not** change.

**Canonical session-key field name: `sessionId`.** Decision 12's contract names this `sessionId`. The requirements doc `docs/06-requirements/terminal-node.md` (F4, F5, F4b scenarios) uses `nodeId` for the same field — that is a documentation drift, not a contract change. The wire format remains `sessionId` and its **value** remains `node.id`. Backend-dev implements `sessionId` per this ADR; pm-docs is responsible for normalising the requirements doc in the same PR cycle so the two sources agree. No code rename is owed to the renderer or preload.

---

## Decision 17 — Per-Instance Board Isolation

**Date:** 2026-05-10
**Status:** Accepted
**Author:** architect

### Context

The build is now developed across multiple **git worktrees** in parallel — `main` plus one or more feature worktrees (e.g. `feat/new-features`). Each worktree runs its own Electron dev server via `npm run dev`. They share the same source tree of `~/Documents/krnl0/`.

Two problems surfaced:

1. **Single shared `board.json`.** `BOARD_DIR` was hard-coded to `~/Documents/krnl0/`. Both worktrees read and wrote the same file. When `feat/new-features` (which knows the `calendar` / `text` / `image` node kinds) seeded those nodes into the board, then `main` was launched (which does **not** know those kinds), the heal-on-load path in `handlers.ts` (PR #63) silently dropped the unknown nodes and persisted a stripped board. Re-launching the feature worktree found a board with its new nodes already gone — and the seed gate did not re-fire because the file still existed. The user's work appeared to vanish.
2. **Single shared Electron `userData`.** Both worktrees declare `name: "krnl0"` in `package.json`, so Electron's `app.getPath('userData')` resolved to the same `%APPDATA%\krnl0\` (and equivalent on macOS/Linux). LocalStorage, IndexedDB, GPU cache, and crash dumps were shared, compounding cross-worktree pollution.

A truly isolated dev workflow requires both surfaces to split per running instance.

### Decision

Board state is isolated per Electron app instance. The `BOARD_DIR` is derived as:

```ts
const BOARD_DIR = process.env.KRNL0_BOARD_DIR
  ?? join(homedir(), 'Documents', app.getName());
```

Two layers of isolation:

1. **Default — by `app.getName()`.** Electron returns the `name` field from `package.json`. Production main stays `krnl0`, so the default board path remains `~/Documents/krnl0/board.json` — **no breaking change for end-users**. Feature worktrees override `package.json#name` (e.g. `krnl0-newfeatures`), which automatically:
   - Routes the board to `~/Documents/krnl0-newfeatures/board.json`.
   - Splits Electron's `userData` to `%APPDATA%\krnl0-newfeatures\` (Electron uses `app.getName()` by default).
2. **Explicit — `KRNL0_BOARD_DIR` env var.** Highest precedence. Lets a developer point an arbitrary instance at any directory (e.g. `KRNL0_BOARD_DIR=D:\krnl0-experiment npm run dev`) without touching `package.json`. Useful for ad-hoc spikes, integration tests, or migration rehearsals.

### Conventions

- The `name` in `package.json` on `main` is **always** `krnl0`. End-user board path is locked to `~/Documents/krnl0/`.
- Long-lived feature branches that introduce schema-breaking node kinds **must** rename `package.json#name` (e.g. `krnl0-newfeatures`) so they cannot stomp on a developer's main board.
- Short-lived fix branches that don't add node kinds do **not** need to rename; their schema is identical to main, so sharing the board is safe.
- Tests and CI should set `KRNL0_BOARD_DIR` to a temp directory, never touching the user's real board.

### Consequences

- Enables: parallel development across worktrees without cross-contamination of board state, localStorage, or caches; safe coexistence of schema-incompatible branches.
- Forecloses: the simplification of "one board file per machine, period." A user running both `krnl0` (production) and a `krnl0-*` dev build will see two separate boards in `~/Documents/`. This is a feature for developers, but worth noting if a packaged variant ever ships.
- Existing user boards at `~/Documents/krnl0/board.json` continue to work unchanged on production builds.
- Renaming `package.json#name` on a feature branch is a one-line change but it **must** be reverted (or merged carefully) before that branch ships to users — otherwise the released build would silently look at a different board path.

### Update — 2026-05-13: Dev server port

The original decision isolated `board.json`, the assets folder, and Electron's `userData` per worktree, but missed a fourth surface: **the Vite dev-server port**. The gap manifested as a confusing developer-experience bug.

**Symptom.** A developer running `npm run dev` in two worktrees simultaneously saw identical UI in both Electron windows — same nodes, same layout, same edits reflected in both — and concluded the worktrees were sharing everything despite Decision 17. The board state on disk was in fact correctly isolated; the UI was not.

**Real cause.** Vite's dev server defaults to port `5173`. When a second `npm run dev` boots, Vite detects the port is busy and silently falls back to `5174`. But `src/main/index.ts` hard-codes `mainWindow.loadURL('http://localhost:5173')`. So worktree B's Electron main process loaded worktree A's renderer bundle. Two windows, one renderer, identical UI — even though each was reading/writing its own `board.json`. From the developer's seat this was indistinguishable from "they share state."

**Decision.** The dev-server port is also isolated per worktree, on the same model as `KRNL0_BOARD_DIR`.

- `scripts/dev.mjs` derives a deterministic port from the absolute worktree root:

  ```js
  const port = process.env.KRNL0_DEV_PORT
    ?? (5174 + (parseInt(sha1(worktreeRoot).slice(0, 8), 16) % 100));
  process.env.KRNL0_DEV_PORT = String(port);
  ```

  The hash makes the port stable across restarts of the same worktree (so DevTools, breakpoints, and bookmarks survive), and distinct across different worktrees (so two `npm run dev` invocations don't collide). A pre-set `KRNL0_DEV_PORT` wins — escape hatch for CI or manual overrides.

- `electron.vite.config.ts` reads `KRNL0_DEV_PORT` into `renderer.server.port` and sets **`strictPort: true`**. The strict flag is non-negotiable: without it Vite silently falls back to the next free port and reintroduces the exact bug this update fixes. A startup failure is the correct outcome if the chosen port is taken.

- `src/main/index.ts` reads the same env var when constructing the dev URL, falling back to `5173`:

  ```ts
  const devPort = process.env.KRNL0_DEV_PORT ?? '5173';
  mainWindow.loadURL(`http://localhost:${devPort}`);
  ```

### Conventions (port)

- Production builds and any `npm run dev` launched without `scripts/dev.mjs` continue to use port `5173`. No breaking change.
- The derived port range is `[5174, 5273]`. `5173` is intentionally reserved as the unisolated default so a bare `vite` invocation stays predictable.
- 100 slots over a typical working set of ~10 simultaneous worktrees yields ~1% collision probability per pair — acceptable. On a collision, `strictPort: true` will fail loudly at startup; rename the worktree directory or set `KRNL0_DEV_PORT` explicitly.

### Consequences (port)

- Enables: truly parallel `npm run dev` across worktrees. Each Electron window loads its own renderer bundle, matching the isolation guarantee already in place for `board.json` and `userData`.
- Forecloses: nothing. The change is purely additive — env-var-driven, with `5173` preserved as the default.

---

## Decision 18 — Native Module Rebuild Flow

**Date:** 2026-05-10
**Status:** Accepted
**Author:** architect

### Context

Decision 12 commits us to `node-pty`, a native (C++) Node.js module. Native modules are compiled against a specific V8 / Node ABI, and Electron ships its own embedded Node with an ABI that drifts from the host system Node a developer used to run `npm install`. A module built against system Node will throw `NODE_MODULE_VERSION mismatch` the moment Electron tries to `require` it, and the renderer / main process crashes at startup.

The Phase 2 deviation (`child_process` workaround, see Decision 12 Re-affirmation) was driven precisely by the absence of a rebuild story. We need a rebuild flow that is:

1. **Automatic on `npm install`** — a fresh clone produces a working terminal with no manual step. This is the binding NF5 requirement.
2. **Automatic on Electron version bumps** — `npm i electron@<new>` re-triggers a `node-pty` rebuild without the developer remembering to do anything. NF6.
3. **Loud on failure** — a rebuild that cannot succeed (no toolchain installed) must fail the install with a legible error, not silently leave a stale `.node` binary that crashes at runtime.
4. **Aligned with packaging** — `electron-builder`'s production pipeline already rebuilds native modules during `build`; the dev hook should not duplicate or fight that.

Two tools exist:

- **`electron-rebuild`** — the original package, now deprecated. The npm registry entry redirects users to the scoped fork.
- **`@electron/rebuild`** — the actively-maintained scoped fork under the official `@electron/` org. Same API surface, current Electron versions tested.

### Decision

Use **`@electron/rebuild`**. Wire it in via a `postinstall` script in `package.json`. `node-pty` itself is a runtime dependency, not a dev dependency.

Rationale for the tool choice:

- `@electron/rebuild` is the supported package; `electron-rebuild` (unscoped) is deprecated and unmaintained. Picking the deprecated package now would create a known-future migration cost for zero present benefit.
- Both packages expose the same CLI binary name (`electron-rebuild`) so existing scripts and docs that reference the binary remain valid.
- `electron-builder` already depends on `@electron/rebuild` transitively for its own packaging step, so adding it as a direct dev-dep does not bloat the dep tree.

Rationale for `dependencies` (not `devDependencies`) for `node-pty`:

- The compiled `.node` binary is required at app runtime. `electron-builder` only packages modules listed under `dependencies`. A dev-deps placement would silently produce an installer that crashes on first launch.
- `@electron/rebuild` is a build-time tool only — it stays in `devDependencies`.

### Contract

**`package.json` changes (binding for backend-dev):**

```jsonc
{
  "scripts": {
    // ...existing
    "postinstall": "electron-rebuild -f -w node-pty"
  },
  "dependencies": {
    // ...existing runtime deps
    "node-pty": "^1.0.0"
  },
  "devDependencies": {
    // ...existing dev deps
    "@electron/rebuild": "^3.6.0"
  }
}
```

The `electron-rebuild` binary is supplied by the `@electron/rebuild` package. Flags:

- `-f` (force) — rebuild even if a `.node` file is already present, so an Electron upgrade always re-compiles. This is what makes NF6 work without ceremony.
- `-w node-pty` — scope the rebuild to `node-pty`. Avoids accidentally rebuilding unrelated native deps that may live deeper in the tree.

**Behavioural rules:**

- `npm install` triggers `postinstall`, which compiles `node-pty` against the currently-installed Electron's ABI. NF5 is satisfied.
- `npm i electron@<new>` is treated by npm as an install operation — `postinstall` fires again, rebuild runs against the new ABI. NF6 is satisfied without a separate command.
- `electron-builder build` runs its own internal rebuild during packaging. The `postinstall` hook is a dev-time convenience and does not interfere with the builder's pipeline; the builder is the source of truth for the shipped binary.
- CI environments that run `npm ci` also fire `postinstall`. CI runners must have a C++ toolchain available (Visual Studio Build Tools on Windows, Xcode CLT on macOS, `build-essential` on Linux). This is a one-line documentation note in the README and a CI workflow concern; it is **not** grounds to add a fallback path.

**Failure mode (intentional, do not paper over):**

- If the C++ toolchain is missing, `postinstall` fails with a build error. `npm install` exits non-zero. The developer sees the failure immediately rather than at runtime. This is the correct behaviour: a compiled native dep cannot be substituted at runtime, and a `child_process` fallback is precisely the trap that produced the original bug. Document the toolchain prerequisites in `docs/05-node-system/node-spec.md` (per NF7) including Windows/Mac/Linux setup steps and the most common error signatures.

**Out of scope (explicitly rejected):**

- A pure-JS pty shim or a `child_process` fallback when native build fails. Rejected — degrades to pipe mode, fails F9–F14, reproduces the bug we are fixing.
- Pre-built binaries via `prebuild-install` / `node-gyp-build`. Could be revisited later as an optimisation, but adds a hosting concern (where do the prebuilds live?) and `node-pty` upstream's prebuild coverage is incomplete for Electron ABIs. Default to source rebuild for v1.

### Architect sign-off

Backend-dev is cleared to proceed if and only if **all** of the following hold:

1. Changes are confined to **`src/main/ipc/handlers.ts`** (replace `child_process.spawn` usage with `node-pty.spawn`, preserving the `pty:create` / `pty:write` / `pty:resize` / `pty:kill` / `pty:data` / `pty:exit` channel names and payload shapes from Decision 12 verbatim) and **`package.json`** (add `node-pty` to `dependencies`, `@electron/rebuild` to `devDependencies`, add the `postinstall` script per the contract above). A regenerated `package-lock.json` is expected.
2. **No** changes to `src/renderer/**`, `src/preload/**`, `src/shared/types/ipc.ts`, or any IPC channel name. The wire field name remains `sessionId` (Decision 12); the renderer side is untouched.
3. The session validation rule from Decision 12 ("main process **must** validate that `sessionId` is a known nodeId in the current board before honoring `pty:write` / `pty:resize` / `pty:kill`") is preserved — the existing `child_process`-based validation logic must port over, not be deleted.
4. `before-quit` cleanup that iterates the pty Map and kills all sessions is preserved (Decision 12 Lifecycle step 7).
5. The default-shell selection rule (Decision 12: `process.env.COMSPEC ?? 'powershell.exe'` on win32, else `process.env.SHELL ?? '/bin/zsh'`) is preserved. `cwd` defaults to home.
6. After implementation, `npm install` from a clean clone on Windows (the developer's primary platform) produces a working terminal with no extra commands. `npm run typecheck` is zero errors. Tests added by tester for F9–F15 pass.

If any of (1)–(5) cannot be met without breaking the contract, backend-dev escalates back to architect before merging — do not silently widen the surface.

### Consequences

- Enables: a native PTY on every supported platform, real interactive shells, `claude` running inside the terminal node (closing Decision 3's loop), and frictionless Electron version upgrades.
- Forecloses: zero-toolchain installs. A developer on a locked-down corporate machine without C++ build tools cannot run KRNL0 from source. Acceptable tradeoff — the alternative (pipe-mode fallback) is what got us here.
- Concentrates native-module risk in one dep (`node-pty`) and one tool (`@electron/rebuild`). Future native deps follow the same pattern by extending `-w node-pty` to `-w node-pty -w <new-dep>`.
- pm-docs follow-up: normalise `nodeId` → `sessionId` in `docs/06-requirements/terminal-node.md` (F4, F4b, F5, F5b) so the requirements doc matches Decision 12's wire contract.

---

## Decision 19 — TerminalNode UX hardening (Backspace, Ctrl+C, cwd, GPU rendering)

**Status:** Accepted — 2026-05-10
**Closes:** #72, #73, #74, #75
**Supersedes:** the `0x7f → 0x08` translation introduced in PR #70

### Context

Once Decision 12 + 18 landed and PowerShell became the default Windows shell (PR #71), four follow-on issues surfaced from real use of `claude` inside the terminal node:

1. **Backspace stopped working.** PR #70 had translated xterm's `0x7f` (DEL) to `0x08` (BS) so cmd.exe would erase characters. PowerShell, bash, and zsh all expect `0x7f`; the translation made the new default unusable.
2. **Claude Code TUI was visibly laggy** and dropped keystrokes. xterm's default DOM renderer thrashes layout under heavy ANSI redraws.
3. **`cwd = USERPROFILE`** meant `claude` couldn't see `CLAUDE.md`, `board.json`, or any project file without a manual `cd`.
4. **Ctrl+C did nothing.** Running processes (e.g. `Start-Sleep`, `claude`'s long operations) couldn't be interrupted.

### Decision

Four targeted changes, all narrow:

1. **Remove the 0x7f → 0x08 translation.** The xterm `onData → ptyWrite` path passes bytes through verbatim. PowerShell/bash/zsh handle DEL natively. Users on `KRNL0_SHELL=cmd.exe` accept that Backspace will not work in cmd.exe — that is cmd.exe's own line-discipline limitation, and we no longer warp the byte stream to paper over it.
2. **GPU-accelerated xterm renderer.** The renderer dynamically imports `@xterm/addon-webgl` (preferred) and falls back to `@xterm/addon-canvas` if WebGL context creation fails. DOM is the last-resort fallback. Dynamic import keeps these browser-only modules out of Node test environments.
3. **PTY `cwd` defaults to `process.cwd()`** — the project root in dev (electron-vite is launched from there), the resources dir in a packaged build. `KRNL0_TERM_CWD` env var overrides. Falls back to `USERPROFILE` / `HOME` / `homedir()` only if the chosen path doesn't exist.
4. **Explicit Ctrl+C handler via `term.attachCustomKeyEventHandler`.** With a selection: copy to clipboard via `navigator.clipboard.writeText`, clear selection, return `false`. Without a selection: write `\x03` to the PTY directly, return `false`. We do not rely on xterm's variable default behaviour, which can drop `0x03` when the helper textarea loses focus mid-press.

### Consequences

- **Enables:** real Backspace on the new default shell; smooth `claude` TUI rendering; CLAUDE.md / board.json reachable from the terminal without `cd`; interruptible processes.
- **Forecloses:** Backspace inside cmd.exe (when explicitly opted into via `KRNL0_SHELL`). Acceptable — cmd.exe is no longer the default and the translation hack was always shell-conditional anyway.
- **GPU dependency:** WebGL needs a working OpenGL/ANGLE context. On Windows under Electron this is provided by ANGLE; failure paths are fully covered by Canvas → DOM fallbacks, so there is no hard runtime dependency.
- **`process.cwd()` semantics in packaged builds:** in a packaged Electron app `process.cwd()` is the install directory, not the project source. Users who want a stable cwd for `claude` set `KRNL0_TERM_CWD` explicitly. Documented in [docs/06-requirements/terminal-node.md](../06-requirements/terminal-node.md).


## Decision 14 — HabitNode v2 (color, multi-view, past backfill, settings popover, sys wiring)

**Date:** 2026-05-12
**Status:** Accepted
**Author:** architect
**Supersedes:** §"Contract" of Decision 11 (schema additions); leaves Decision 11's
sparse-log semantics, derived week grid, and streak rules unchanged.

### Context

Decision 11 fixed the data model but left v1 with: a single weekly view, no
per-habit identity beyond name + glyph, no settings UX, and no UI affordance for
back-dating completions. v2 (this decision) lands the full feature set the user
asked for: add/delete habits, pin any past day, three views (week/month/year),
a settings gear at top-right, per-habit color from the fixed cyber palette, and
end-to-end persistence — through both the renderer and the sys CLI.

### Decision

Extend the habit schema with two additive fields and one config field. Every
mutation routes through pure command handlers (renderer or sys CLI) into
`board.json` via the shared persistence module. No fake state, no hidden
ephemeral data.

**Schema additions** (back-fill at render and at load, see Migration):

```typescript
export type HabitColor = 'acid' | 'rust' | 'cyan' | 'plum' | 'spine' | 'ink';
export type HabitView  = 'week' | 'month' | 'year';

export interface Habit {
  id: string;
  name: string;
  createdAt: string;
  log: string[];
  archived: boolean;
  color: HabitColor;          // NEW — default 'acid'
}

export interface HabitConfig {
  weekStartsOn: 'monday';
  view: HabitView;            // NEW — default 'week'
  maxHabits?: number;         // tolerated legacy seed field; no enforcement
}
```

**New commands:**

| Command | Target | Args | Effect |
|---|---|---|---|
| `habit.setColor` | state | `{ id, color }` | set color (no-op on unknown color) |
| `habit.setView`  | config | `{ view }`     | switch view (no-op on unknown view) |

`habit.toggleDay` hardens its guard: **future dates are no-ops; past dates are
always accepted** (including dates before `createdAt`, so users can back-fill
habits they began tracking late — the user-stated rule "regardless if it's in
the past, but the future is not allowed").

**Dispatcher contract change:** `applyCommand` in
`src/renderer/components/Canvas/commandDispatch.ts` returns
`{ state?, config? } | null` instead of `Node['state'] | null`. `makeCommandHandler`
applies whichever keys are present in a single `updateNode` call. This
generalisation is node-agnostic; only Habit uses it today.

**Settings popover (F9–F13):** a gear button in the node header toggles an
inline popover absolutely-positioned inside the node body. The popover contains
a segmented view toggle and a list of habits, each with a color swatch (click
to open a 6-dot picker) and a delete (×) button. Click-outside-to-close via a
`mousedown` listener on `document` filtered by the popover's container ref.
No react-portal — the popover clips with the node card.

**View layouts (F15):**

| View | Layout | Cell size × gap | Total grid width |
|---|---|---|---|
| Week | inline glyph + name + 7-cell row + streak | 18px × 3px | 144px |
| Month | name+streak header line + single-row month grid | 10px × 1px | 28–31 cells, ≤340px |
| Year | name+streak header line + 53×7 contribution grid | 5px × 1px | 53 cols × 7 rows |

Mother content width is 346px (`MOTHER_WIDTH 380` − 32 padding − 2 border).
All views fit.

**Sys CLI (F17):** `src/sys/commands/habit.ts` is wired end-to-end via the
shared persistence module `src/main/persistence/board.ts`. Commands resolve
habits by id (exact) or case-insensitive name; ambiguous names → error.
Verbs: `add`, `done`, `streak`, `color`, `remove`, `view`, `list`. `SysFacade`
takes a `{ boardPath, hasOpenRenderer, onBoardChanged }` deps bundle so the
same code works from both `ipcMain.handle('sys:run')` (Electron renderer
present → broadcast `board:reload`) and the standalone CLI entry
(`src/sys/index.ts`, renderer absent → write disk only).

### Migration

Two-stage, render-time fallback + load-time back-fill:

1. **Render-time fallback** — `habit.color ?? 'acid'` and `config.view ?? 'week'`
   keep the v1 UI alive against an unmigrated `board.json`.
2. **Load-time back-fill** — `loadBoardFrom()` in the shared persistence module
   patches missing `color` on each habit (defaulting to `'acid'`) and missing
   `view` on the habit mother config (defaulting to `'week'`). The first save
   after a load writes the resolved defaults back to disk, so reads converge to
   the schema.

No imperative migration pass is required; this is consistent with how Decision
17 handles per-instance isolation (write fresh, read tolerant).

### Consequences

- **Enables:** add/delete habits via UI and sys; back-fill any past day; persistent
  per-habit colors used as the done-cell fill; per-node view selection that
  survives reloads; full sys-CLI parity with the GUI (rule §8 in CLAUDE.md).
- **Forecloses:** custom colors outside the 6-token palette (intentional — keeps
  the visual system coherent). Per-day intensity is still ruled out by
  Decision 11.
- **Risks resolved:**
  - View-vs-state dispatch — generalised dispatcher return type.
  - Sys/renderer race — `onBoardChanged` broadcasts `board:reload` to open
    renderers after a sys write.
  - Popover clipping — popover lives inside the body, no portal.
  - Future-date toggling via sys — blocked at the FSM level.
  - Color-as-sole-signal — done cells retain the existing outline/ring;
    selected swatch in the picker is identified by a paper inset border,
    not by color alone.

---

## Decision 20 — Todo/Task bidirectional linkage + TaskNode FSM

**Date:** 2026-05-12
**Status:** Accepted
**Closes:** #80 (todo-task-nodes feature branch)

### Context

Tasks are spawned from TodoItems when a user adds a task in the TodoNode. Previously `TodoItem` had no back-link to the spawned `TaskNode`, and `TaskState` had no back-link to the `TodoItem`. This meant done-state mirroring, cascade-deletes, and pomo-triggering from the todo row all required scanning the full board — brittle and inconsistent.

### Decision

**Two new fields on `TodoItem`:**
```typescript
taskNodeId: string | null  // null until a task node is spawned
```

**Three new fields on `TaskState`:**
```typescript
parentTaskId: string | null      // null = root task; else parent task node id (for subtasks)
todoItemId: string | null        // back-link to the TodoItem.id that spawned this task
pomoSessionsCompleted: number    // count of completed pomo sessions for this task (default 0)
```

**Invariants (Decision 20 contract):**
1. When `todo.add` spawns a TaskNode, `item.taskNodeId = taskNode.id` and `taskState.todoItemId = item.id` are set atomically in the same store transaction.
2. `task.toggle` → if `todoItemId !== null`, mirror done state to the linked `TodoItem` (no loop: check `item.done !== nextTask.done` before mirroring).
3. `todo.toggle` → if `item.taskNodeId !== null`, mirror done state to the linked `TaskNode`.
4. `task.delete` BFS-collects the node + all descendants (via `parentTaskId` chain), removes them all + incident edges, then removes the linked `TodoItem` (if `todoItemId !== null`), then renumbers siblings.
5. `todo.remove` cascades to the linked `TaskNode` + all descendants before removing the `TodoItem`.
6. `todo.clearDone` cascades all done items' TaskNodes.
7. `task.startPomo` / `task.spawnPomo` finds the single `kind === 'pomo'` mother node and calls `pomoStart` — never duplicates it.
8. `todo.startPomoForItem` resolves `item.taskNodeId → taskNode → task.startPomo`.
9. `task.addSubtask` spawns a child TaskNode with `parentTaskId = parentNodeId` and `layer = parent.layer + 1`; `todoItemId` is null for subtasks.
10. Sibling sequence numbers are 1-based, sorted ascending by `createdAt`, scoped to `{parentTodoId, parentTaskId}`.

**Pure FSM handlers added:**
- `TaskNode/commands.ts`: `taskToggle`, `taskEdit`, `taskIncrementPomo`, `taskActivate`
- `TodoNode/commands.ts`: `todoLinkTask(state, {itemId, taskNodeId}) => TodoState`

**UI affordances:**
- `TaskNode`: body click triggers `task.startPomo` (drag-safe: only fires if mouseup delta < 4px); right-click opens `ContextMenu` with Edit / Add subtask / Delete items; inline edit on double-click; add-subtask input below footer; opacity 0.4 when done.
- `TodoNode`: row right-click opens `ContextMenu` with Edit / Start pomo (disabled when no linked task) / Delete; clicking the todo-text of a linked item dispatches `todo.startPomoForItem`.

**sys CLI additions:**
- `sys task add <text> [--todo <todoId>] [--duration <min>]`
- `sys task edit <id> <text>`
- `sys task toggle <id>`
- `sys task delete <id>`
- `sys task pomo <id>`
- `sys task subtask <parentId> <text>`
- `sys task list [<todoId>]`
- `sys todo add/check/list` — replaced stubs with real board.json operations.

### Consequences

- **Enables:** bidirectional done mirroring; cascade-delete; per-task pomo sessions; subtask nesting; full CLI parity for tasks.
- **Forecloses:** detached task nodes (every task with a `todoItemId` has a corresponding `TodoItem`; orphan cleanup is handled at delete time).
- **Migration:** existing `board.json` task nodes missing `parentTaskId`/`todoItemId`/`pomoSessionsCompleted` are backfilled by the board load migration in `src/main/persistence/board.ts` (via `STATE_DEFAULTS['todo.task']` entry — to be added if needed). Runtime access on unmigrated nodes defaults gracefully via `?? null` / `?? 0` guards.

---

## Decision 22 — Pomodoro v2: gear settings, active-task mode, per-task time tracking

**Status:** Accepted — 2026-05-13
**Closes:** Pomodoro feature spec (this PR)
**Related:** Decision 9 (PomoNode v1 FSM), Decision 20 (Todo/Task linkage)

### Context

The v1 PomoNode (Decision 9) is a global, label-driven timer with no concept of which task it is for. Configuration values exist on `PomoConfig` but have no UI to edit them — and the seed in `seedBoard()` writes a *different* config shape (`{ shortBreakMin, longBreakMin, sessionsUntilLongBreak }`) than `defaultPomoConfig()` produces (`{ defaultDurationMin, defaultBreakMin, longBreakEvery, longBreakMin }`). Long-break branching is also missing: `pomoComplete` ignores `longBreakEvery` and always uses `breakMin`.

The user wants three things:

1. A **gear settings panel** on the PomoNode for editing session length, short break, long break, and long-break cadence.
2. **Per-task pomodoro mode**: when a task is clicked, the PomoNode adopts that task's `plannedMin`, derives the session count from `ceil(plannedMin / sessionMin)`, and visualises the relationship via a circular highlight on the active task plus a corner timer showing time-on-task.
3. A **default mode** when no task is active — same node, same FSM, just no `activeTaskId` and no derived plan.

### Decision

#### 1. Single `PomoConfig` schema (canonical)

```typescript
export interface PomoConfig {
  sessionMin: number;       // length of one focus session (default 25)
  shortBreakMin: number;    // default 5
  longBreakMin: number;     // default 15
  longBreakEvery: number;   // long break after every N completed sessions (default 4)
}
```

`board.ts` `CONFIG_DEFAULTS['pomo']` is added so older boards (with either the seed shape or the v1 `defaultPomoConfig` shape) are healed at load:

- `shortBreakMin ← shortBreakMin ?? defaultBreakMin ?? 5`
- `longBreakMin ← longBreakMin ?? 15`
- `longBreakEvery ← longBreakEvery ?? sessionsUntilLongBreak ?? 4`
- `sessionMin ← sessionMin ?? defaultDurationMin ?? 25`

The legacy field names are not re-written on save (Decision 5 lossless round-trip), but they are *also* not consulted at runtime once the canonical fields are present.

#### 2. `PomoState` adds one field

```typescript
export interface PomoState {
  status: 'idle' | 'running' | 'break' | 'done';
  startedAt: string | null;
  durationMin: number;             // length of the *current* session; written on start
  breakMin: number;                // length of the *current* break; written on complete
  label: string;
  sessionsCompleted: number;
  activeTaskId: string | null;     // NEW — which task this session belongs to (null = default mode)
  history: PomoSessionRecord[];
}
```

`activeTaskId` is the **only** new persisted field on PomoState. It lives on PomoState (not on boardStore) because the pomo node is the sole consumer and storing it elsewhere creates stale-reference bugs across reloads.

#### 3. `TaskState` adds two fields

```typescript
export interface TaskState {
  // ...existing fields...
  plannedMin: number;              // NEW — total minutes the user budgeted for this task
  secondsAccumulated: number;      // NEW — total seconds spent on this task across sessions (persisted)
}
```

`durationMin` already exists on TaskState; it now means "default per-session minutes used when this task is loaded into the pomo." On task creation it is initialised from `pomoConfig.sessionMin`. `plannedMin` is parsed from the user's input (see §6) or defaulted to `sessionMin`.

`pomoSessionsCompleted` (Decision 20) remains and is incremented only when a session for this task completes.

#### 4. Derived (NOT stored) values

- `plannedSessions = max(1, ceil(plannedMin / sessionMin))`  — recomputed at render time. Survives gear-setting changes with no migration.
- `nextBreakIsLong = (sessionsCompleted + 1) % longBreakEvery === 0` — drives which break length `pomoComplete` writes into `state.breakMin`.

#### 5. Activation flow (clicking a task)

Click on a task (body click) or on a linked todo row dispatches `task.startPomo` / `todo.startPomoForItem`. The dispatcher follows this state-change order:

1. If `pomoState.activeTaskId !== null` and `pomoState.status === 'running'`, **commit elapsed** to the old active task's `secondsAccumulated`. The old session is recorded in `history` as cancelled.
2. Set `pomoState.activeTaskId = newTaskId`.
3. Load task settings into pomo: `label = task.text`, `durationMin = task.durationMin`, `breakMin = pomoConfig.shortBreakMin`.
4. If the caller is a *click-to-activate* (no `--start` flag), pomo goes to `status: 'idle'` with the task loaded — user still has to press START. If the caller is `task.startPomo` (body click on task), it goes straight to `running`.
5. Pomo node header updates to show task label and `session N/M` where M = `plannedSessions`.

Clicking the gear icon or the pomo background clears `activeTaskId` to `null` ("default mode").

#### 6. Time input on task creation

The TodoNode add-task row gains a small minutes input adjacent to the text input:

```
[ task text...... ] [  m ]  ↵
```

The minutes input defaults to `pomoConfig.sessionMin`. On `Enter`, the dispatcher passes `{ text, plannedMin }` to `todo.add`, and `commandDispatch` spawns the TaskNode with that `plannedMin`. As a fallback, free-form text matching `/,\s*time:\s*(\d+)\s*(min|m|minutes)?/i` is also parsed (so the user can type `"homework, time: 40"` in the text-only field). The structured input takes precedence.

#### 7. Long-break branching in `pomoComplete`

When `pomoComplete` fires:

- `sessionsCompleted++`
- If `sessionsCompleted % longBreakEvery === 0`, write `breakMin = longBreakMin`. Otherwise `breakMin = shortBreakMin`.
- If `activeTaskId !== null`, the task's `secondsAccumulated += durationMin * 60` and `pomoSessionsCompleted++`.

#### 8. UI affordances

- **Gear icon**: top-left of the PomoNode header, opens an inline panel inside the node body (replacing the vapor tube while open). Panel fields: session, short break, long break, long-break-every. Save persists via `pomo.setConfig`. Cancel restores.
- **Active-task circular highlight**: when `pomoState.activeTaskId === task.id`, the TaskNode root gains `class="active"`, which renders an animated 1.5px acid-coloured ring (`box-shadow: 0 0 0 2px var(--acid), 0 0 24px var(--acid-glow)`).
- **Corner timer**: top-left of TaskNode body. Shows `formatHMS(secondsAccumulated + liveDelta)` where `liveDelta` is `(now - pomo.startedAt) / 1000` when this task is the active running one, else `0`. One `setInterval` lives inside the TaskNode (only mounted when active or has accumulated time > 0); the rest of the time it's a static derived value.

### Consequences

- **Enables**: editable gear settings, automatic long breaks, per-task time accounting, dynamic pomo refresh on task click, derived session count without state writes.
- **Forecloses**: a global "pause" state (pause is still cancel-and-resume).
- **Migration**: covered by `STATE_DEFAULTS['pomo']` (adds `activeTaskId: null` if absent), `CONFIG_DEFAULTS['pomo']` (unifies the config shape), and `STATE_DEFAULTS['todo.task']` (adds `plannedMin` defaulted to `durationMin`, and `secondsAccumulated: 0`).
- **Tick rule preserved**: pomo state is still derived from `now - startedAt`. The corner timer adds *one* `setInterval` per active task — bounded by `activeTaskId === 1` invariant.
- **R9 (lossless restart) preserved**: a running session restored from disk re-derives the timer and the active task label as before. `secondsAccumulated` is committed on cancel/complete only, so a crash mid-session loses only the in-flight delta — same as v1.

---

## Decision 22.1 — Pomodoro v2 bug-fix pass (pause status + per-task checkpoint)

**Status:** Accepted — 2026-05-13
**Closes:** Follow-up to PR #90 (Decision 22). 9 user-reported bugs + 3 audit-discovered adjacencies.
**Related:** Decision 22 (Pomodoro v2 baseline), Decision 9 (PomoNode FSM).

### Context

PR #90 shipped Decision 22 (gear settings, active-task mode, per-task time tracking). The user ran `npm run dev` against the worktree and filed 9 bugs, all confirmed by audit, plus 3 adjacent defects bundled into the same pass. Most are corrected behaviour of features that shipped half-formed in Decision 22 — the task body click that auto-started instead of loading, the PAUSE button that cancelled instead of pausing, the pip count that overflowed, the ETA badge that was not editable, and the session-length that ignored the task's `plannedMin`. One defect (pause status) is genuinely new FSM territory: Decision 22 explicitly foreclosed a global pause state; this amendment reverses that decision by introducing `'paused'` as a first-class FSM status with `pausedAt` / `pausedElapsedMs` so the clock can freeze without writing a history record. The 4-agent team (FSM → dispatcher → UI → tester → pm-docs) executed the full pass on the same branch as PR #90. All 9 user-reported stories are now Gherkin scenarios in CI.

### Decision

1. **`PomoStatus` adds `'paused'`.** `PomoState` gains `pausedAt: string | null` and `pausedElapsedMs: number`. `pomoPause` snapshots elapsed; `pomoResume` offsets `startedAt` so the existing `now - startedAt` derivation continues to work without code change. `pomoCancel` accepts both `running` and `paused`; for paused, `endedAt` in the history record is `pausedAt` (truthful — moment activity stopped).
2. **`TaskState` adds `currentSessionElapsedSec: number`.** Per-task in-flight session checkpoint. Written when a task is swapped out (live elapsed → checkpoint). Restored when re-activating that task (checkpoint → pomo `pausedElapsedMs` and offset `startedAt`). Cleared on `pomo.cancel` / `pomo.complete` after the final commit to `secondsAccumulated` (the no-double-count invariant).
3. **New commands:** `pomo.pause`, `pomo.resume`, `task.loadIntoPomo` (no auto-start), `task.setCurrentSessionElapsedSec`, `task.clearCurrentSessionElapsedSec`.
4. **`loadTaskIntoPomo(taskId, { autoStart })`** in dispatcher unifies activation. `task.startPomo` / `task.spawnPomo` / `todo.startPomoForItem` use `autoStart: true`; the new `task.loadIntoPomo` (dispatched on TaskNode body-click) uses `autoStart: false`.
5. **Session-length clamp.** Per-session `durationMin = max(1, min(plannedMin - pomoSessionsCompleted * sessionMin, sessionMin))`. So `plannedMin=1, sessionMin=10` → one 1-min session; `plannedMin=35, sessionMin=10` after 3 sessions → 5-min final session.
6. **Cascades extended:** `task.toggle` cancels the active session when a running task is marked done AND commits the elapsed time inline into `secondsAccumulated` (the dispatcher branch that normally does this is bypassed when `pomoCancel` is called directly from the toggle path). `task.delete` clears `activeTaskId` and cancels pomo when the deleted task was active.
7. **UI:** Gear icon top-right and disabled while busy; PAUSE/RESUME wiring; pip count capped at 8 (with "+N more"); per-active-task session counter; TaskNode body-click loads without starting; double-click ETA opens inline `task.setPlannedMin` input.

### Consequences

- Restores the user's intuitive flow: click loads, START starts, PAUSE pauses (no data loss), task switches preserve per-task progress.
- Forecloses: auto-completing a paused session (must resume first).
- Migration: `STATE_DEFAULTS` extensions for `pomo` (`pausedAt: null, pausedElapsedMs: 0`) and `todo.task` (`currentSessionElapsedSec: 0`) — pre-v2.1 boards backfill via the existing `migrateNodeStates` spread.
- No double-counting invariant pinned by test: `start → run 60s → cancel` produces `secondsAccumulated === 60` and `currentSessionElapsedSec === 0`.

### Bug table (9 user-reported + 3 adjacencies)

| # | Bug | Root cause | Fix file |
|---|---|---|---|
| 1 | Gear icon top-left instead of top-right | Gear was the first flex child with no `marginLeft: auto` | `PomoNode/index.tsx` |
| 2 | Clicking a task auto-starts the pomo | Body click dispatched `task.startPomo` → `pomoStart()` with no "load only" path | `TaskNode/index.tsx`, `commandDispatch.ts` |
| 3 | Marking active running task done does not stop the timer | `task.toggle` cascade never inspected `pomo.activeTaskId` | `commandDispatch.ts` |
| 4 | PAUSE button resets instead of pausing | No `'paused'` FSM status; button dispatched `pomo.cancel` | `PomoNode/commands.ts`, `PomoNode/index.tsx` |
| 5 | `plannedMin` not editable after creation | `task.setPlannedMin` handler existed but no UI invoked it | `TaskNode/index.tsx` |
| 6 | State does not refresh on task click | Same root cause as #2 | `TaskNode/index.tsx`, `commandDispatch.ts` |
| 7 | 1-min task gets a 10-min session | `durationMin` hardcoded to `cfg.sessionMin`; activation never consulted `plannedMin` | `commandDispatch.ts` |
| 8 | Switching tasks resets the timer | No per-task in-flight checkpoint; clock always restarts from full `durationMin` | `PomoNode/types.ts`, `TaskNode/types.ts`, `commandDispatch.ts` |
| 9 | Pip overflow at high `pipCount` | No cap, no wrap; 40 pips rendered off-screen | `PomoNode/index.tsx` |
| A | `task.delete` does not clear `pomo.activeTaskId` | Delete cascade omitted the pomo clear step | `commandDispatch.ts` |
| F | Gear panel openable mid-session; saving corrupts in-flight derivation | No disable guard on the gear button | `PomoNode/index.tsx` |
| H | Session counter showed global `sessionsCompleted` instead of per-task | Counter read `state.sessionsCompleted` regardless of `activeTaskId` | `PomoNode/index.tsx` |

---

## Decision 21 — Asset persistence and the `krnl-asset://` protocol

**Status:** Accepted — 2026-05-12
**Closes:** TextNode / ImageNode upgrade (PR #88)
**Related:** Decision 5 (board.json as singleton source of truth), Decision 13 (RF + boardStore adapter)

### Context

The TextNode and ImageNode shipped as read-only placeholders. To make them honest first-class nodes — editable, resizable, connectable, and (for images) drag-droppable — three new capabilities were needed:

1. **Per-node sizing.** Up to now every node had a fixed CSS width and no persisted height. Resizable nodes must round-trip their dimensions through `board.json`.
2. **Real image persistence.** Embedding bytes as base64 inside `board.json` was rejected outright — it would bloat the file, make diffs unreadable, and violate the "no fake functionality" rule in CLAUDE.md. The honest design is files-on-disk.
3. **A cheap way for `<img>` to fetch those bytes.** IPC-per-render would force every image to re-decode on every React render. A protocol handler is the canonical Electron pattern.

### Decision

**1) Width/height live in `state`.** New optional fields `state.width?: number` and `state.height?: number` for any resizable node (currently TextNode and ImageNode). Absent values render with kind-specific defaults. The kernel does NOT migrate or rewrite the absence on load — round-trip `load → save → byte-identical` (modulo `savedAt`) is preserved per Decision 5.

**2) Assets live in `<BOARD_DIR>/assets/<ULID>.<ext>`.** `<BOARD_DIR>` defaults to `~/Documents/krnl0/` and is overridable via `KRNL0_BOARD_DIR` (parallel to Decision 17 / per-instance isolation). The ID is a 26-character Crockford-base32 random string (ULID-shaped). The on-disk filename carries the extension so the protocol handler can serve the correct `Content-Type` without re-sniffing bytes.

**3) `asset:write` validates magic bytes per extension.** Whitelist: png, jpg/jpeg, webp, gif, svg. Magic-byte signatures are checked before the file is written. SVG additionally rejects any input containing `<script`, `onload=`, `onerror=`, or `onclick=` (case-insensitive) — this prevents JS execution under the privileged protocol origin. Maximum size: 25 MB.

**4) The `krnl-asset://<assetId>` protocol is registered as a privileged scheme.** Registration happens in two phases:
   - `protocol.registerSchemesAsPrivileged([{ scheme: 'krnl-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: false } }])` is called **before** `app.whenReady()`. Chromium requires this ordering — privileges declared after whenReady are silently ignored.
   - `protocol.handle('krnl-asset', ...)` is called inside `whenReady`. The handler streams the file body with the correct `Content-Type` header. Unknown / invalid ids return a 1×1 transparent PNG so `<img onError>` can swap to a placeholder visual without a render crash.

**5) Edge semantics for visual connections.** Text and image nodes have no domain events or commands of their own, but the user wants to draw arrows between them. New convention: when the user drags a Handle between two non-mother nodes, the resulting edge carries `from.event = 'link'`, `to.command = 'link'`. The kernel does NOT dispatch anything on a `'link'` event — these edges are purely visual relations. Documented as the v1 default; richer typed connections are a follow-up.

**6) `board:changed` IPC channel.** `sys` commands run in the main process and mutate `board.json` directly. So the renderer can reflect those mutations without a manual refresh, main emits `board:changed` to every BrowserWindow after every sys-driven write. The renderer's `useBoardChannel` hook re-runs `boardLoad` and pushes the result into the Zustand store.

### Consequences

- **board.json stays small and human-readable.** A board with twenty 4 MB photos is ~6 KB of JSON; the photos are 80 MB on disk in `assets/`. Diffs of board.json show layout and intent, not byte streams.
- **Drag-drop is one of the most reachable features in the app.** Drop a PNG anywhere on the canvas → ImageNode appears at the drop position with the image rendered via `krnl-asset://<id>`. No clipboard dance, no upload UI, no fakery.
- **Cross-platform without conditionals.** All paths route through Electron's `protocol` API — no `file://` URLs, no per-OS path normalisation in the renderer.
- **Mother nodes remain non-connectable.** Handles are conditionally rendered based on `!isMother`; only non-mother↔non-mother visual edges are wireable in v1.
- **Known limitations / followups:**
  - No asset GC. Replacing an image leaves the old file on disk. Track as `image-asset-gc`.
  - No paste-from-clipboard / drag-from-browser-URL. v1 is file-only.
  - SVG sanitiser is a string scan, not a DOM parser. The four-pattern blocklist (`<script`, `onload=`, `onerror=`, `onclick=`) covers the obvious vectors; a future hardening pass could use DOMPurify or a real XML reader.

> **Renumber note:** this ADR was authored as "Decision 20" on `feat/text-image-nodes`, which branched before `feat/todo-task-nodes` (also Decision 20) merged. Renumbered to 21 on merge — no design change.

---

**Amendment (2026-12-12, health-biometrics F70).** A pause now records the work so far at once (the timer keeps its id in `pauseRecordId`); resume, stop, break and cancel use that record instead of recording it again, and discard removes it. Before, the pre-pause work reached the history only on resume, so while paused the Clock, Calendar, Analytics and Health showed it as missing (or drew it from a stand-in). The worked-time accounting (`sessionWorkSec`, `pausedElapsedMs`) is unchanged.

## Decision 22.2 — Todo-family theming, animated edges, per-task start/stop, subtask backfill (2026-05-13)

**Status:** Accepted — 2026-05-13
**Closes:** 6 follow-up reports on PR #90 after Decision 22 + 22.1 shipped.
**Related:** Decision 20 (Todo/Task linkage), Decision 22 (Pomodoro v2 baseline), Decision 22.1 (pause + per-task checkpoint).

### Context

PR #90 reached the user with the gear panel, pause/resume, per-task checkpoint, and clamp logic of 22 + 22.1 in place. Hands-on testing surfaced six issues — five UX, one missed cascade. None of them require new persisted fields: every fix sits on top of state shapes that 20 and 22.1 already locked in. This amendment is purely UI + dispatcher rewiring + one CSS pass on the selection ring and animated edge.

### Decision

**No schema changes.** Walked one-sentence-each, the 6 fixes consume only existing fields:

1. Per-task Start/Stop uses `pomo.activeTaskId`, `task.startPomo`, and `pomo.cancel` — all extant.
2. "Click loads, does not start" is `task.loadIntoPomo` shipped in 22.1 — verification only.
3. Minutes parsing extends the existing `parseMinutesFromText` helper in `commandDispatch.ts:102`; the renderer minutes input keeps its existing state.
4. Subtask TodoItem backfill consumes `TodoItem.taskNodeId` and `TaskState.todoItemId` from Decision 20 — both already there.
5. Selection-ring CSS, MotherFrame `borderColor` prop, and TodoNode header bullet color are all rendering knobs.
6. Animated-edges flip is a single boolean in `rfAdapters.tsx` plus filter-strength tuning.

Backend-dev: do not add fields. If you reach for one, stop and re-read this paragraph.

#### Fix 1 — Per-task Start (green) / Stop (red) shortcut on TaskNode

**Problem.** The `+ POMO` button on the TaskNode header (TaskNode/index.tsx:307-330) currently dispatches `task.spawnPomo`, which routes through `loadTaskIntoPomo({ autoStart: true })` and starts the timer immediately. The user wants START/STOP to live only on the parent PomoNode for the global pause/reset semantics; the per-task button should be a *shortcut* into the pomo, not a hidden third controller.

**Decision.** Replace the single `+ POMO` button with a pair:
- **START** (green, `var(--acid)`): always visible when `!state.done`. Dispatches `task.startPomo` (existing — loads this task and auto-starts; routes through `loadTaskIntoPomo({ autoStart: true })`).
- **STOP** (red, `var(--rust)`): visible *only* when `pomo.activeTaskId === thisTaskId` (regardless of running/paused). Dispatches a **new** command `task.stopPomo`.

`task.stopPomo` is added so the verb matches the surface. Dispatcher routes it through `pomoCancel(pomoState)` + the elapsed-commit branch already used by `task.delete` when an active task is removed (commandDispatch.ts:481-489) + `pomoClearActiveTask`. Pause is **not** a verb on the TaskNode — pause stays on the PomoNode.

**Contract.**
- File: `src/renderer/components/nodes/TaskNode/index.tsx` — remove the `+ POMO` button block at lines 305-331; render a flex row with two buttons. START is hidden when `state.done`; STOP is hidden unless `isActive` (the existing variable at line 59).
- Styles: START — `color: var(--acid); border: 1px solid var(--acid)`; STOP — `color: var(--rust); border: 1px solid var(--rust)`. Same 8.5px uppercase mono as the existing button. Both `onMouseDown={(e) => e.stopPropagation()}` to stay drag-safe.
- New command: `task.stopPomo` in the `case 'todo.task'` block of `commandDispatch.applyCommand`. Branch sequence:
  1. Resolve the single pomo node (kind === 'pomo').
  2. If `pomo.activeTaskId !== thisTaskId`, no-op.
  3. If running: commit `floor((now - startedAt) / 1000 + currentSessionElapsedSec)` into this task's `secondsAccumulated`; call `pomoCancel` (history record gets the cancel marker).
  4. If paused: commit `pausedElapsedMs / 1000 + currentSessionElapsedSec` and call `pomoCancel`.
  5. Clear `task.currentSessionElapsedSec = 0`. Call `pomoClearActiveTask` so `activeTaskId` returns to `null`.
  6. Persist via the existing tail-save pattern.
- `task.spawnPomo` stays in the dispatcher (sys CLI still uses it); the UI just stops referencing it.

#### Fix 2 — Click task body = load only, no auto-start (verification)

**Problem.** Decision 22.1 introduced `task.loadIntoPomo` and the UI was meant to switch to it for body clicks. We need to confirm this is what shipped on PR #90 and document it.

**Decision.** Verification-only. Body-click handler in `TaskNode/index.tsx` must dispatch `task.loadIntoPomo` (not `task.startPomo` or `task.spawnPomo`). The drag-safe guard (mouseup delta < 4px) from Decision 20 invariant 7 stays.

**Contract.** Tester should add a Gherkin scenario: *"Given a task is not active, when I click its body, then pomo.activeTaskId becomes this task AND pomo.status remains 'idle'."* If the body-click handler currently calls `task.startPomo` instead of `task.loadIntoPomo`, flip it; that's the only code change.

#### Fix 3 — Trailing-suffix minutes parser + wider minutes input

**Problem.** Quick-add minutes is too click-heavy: the user has to tab from the text input into a 36px field that reads as a "small place." A power-user shortcut (`"groceries 25m"`) would let them never leave the text input.

**Decision.** Two complementary tweaks:

(a) **Extend `parseMinutesFromText` in `commandDispatch.ts:102` to also match a trailing suffix.** New combined regex returns `{ plannedMin, strippedText }`:
- Trailing suffix: `/\s+(\d+)\s*(?:min|minutes?|m)\s*$/i` (whitespace-anchored, end-of-string).
- Existing inline `, time:`: `/,\s*time:\s*(\d+)\s*(?:min|m|minutes?)?/i` — kept for back-compat (Decision 22 §6).
- Precedence: trailing suffix > inline `, time:` > structured `plannedMin` argument from the UI. (Rationale: typing `"foo 25m"` is the user's explicit intent and should override a stale minutes input.)
- Signature change: `parseMinutesFromText(text) → { plannedMin: number | null, strippedText: string }`. Caller in `todo.add` uses `strippedText` as the saved task text.

(b) **Widen the minutes input.** TodoNode/index.tsx:402 — change `width: 36` to `width: 52`. No other layout changes.

**Tab from text → minutes already works** via the `data-testid="add-task-minutes"` onBlur guard at TodoNode/index.tsx:362-365. Do not refactor that guard. Document the behaviour in a code comment so future authors don't trip it.

**Contract.**
- File: `src/renderer/components/Canvas/commandDispatch.ts` — replace `parseMinutesFromText`; update the `todo.add` branch to use `strippedText` as the canonical text and resolve `plannedMin` with the precedence rule above.
- File: `src/renderer/components/nodes/TodoNode/index.tsx` — line 402 width change only. Renderer does **not** strip the suffix; it sends raw `text` and the dispatcher handles it. (Single source of truth for parsing.)
- Tester: cover `"foo 25m"` / `"foo 25 min"` / `"foo 25minutes"` / `"foo, time: 25"` / `"foo 25m, time: 40"` (trailing suffix wins → 25) / `"foo"` (no match → undefined).

#### Fix 4 — `task.addSubtask` must backfill a TodoItem on the parent TodoNode

**Problem.** At commandDispatch.ts:537 the new child TaskNode is spawned with `todoItemId: null`. That violates Decision 20 invariant 1 (bidirectional linkage) and means subtasks never appear in the parent TodoNode list. Right-click → Add subtask therefore looks like a silent failure to the user. Symmetric bug: `task.delete` cascade at commandDispatch.ts:471-507 only removes the **root** task's linked TodoItem — once subtasks have TodoItems, the cascade must remove every descendant's TodoItem too.

**Decision.** `task.addSubtask` appends a new TodoItem to the parent TodoNode (resolved via `parentTask.parentTodoId`) and writes the bidirectional links atomically in the same store transaction. Sub-subtasks (layer ≥ 3) keep appending to the *same* parent TodoNode — there is no per-task TodoNode. UI indentation of nested items on the parent TodoNode is **out of scope** for v2.2; it lands flat. The user has accepted this consequence ("UI indentation comes later").

`task.delete` cascade is extended: after `collectDescendants`, iterate every descendant whose state has `todoItemId !== null` and call `todoRemove` on the resolved parent TodoNode for each. One `updateNode` per descendant with a backlink is acceptable (the operation is bounded by tree depth × siblings, and avoids a more invasive batch API). Then `removeNodeSet` removes the task nodes themselves. The root removal already at line 491-503 stays as-is — but make sure it runs **after** the descendant pass so renumbering is correct.

**Contract.**
- File: `src/renderer/components/Canvas/commandDispatch.ts` — the `task.addSubtask` branch (lines 511-569):
  1. Build the child TaskNode as today, but **leave `todoItemId: null` only momentarily**.
  2. Resolve the parent TodoNode via `parentTask.parentTodoId`. (It always exists by invariant.)
  3. Generate a new TodoItem `id` (use the same id-shape as `TodoNode/commands.ts` already uses for items) with `text: childState.text`, `done: false`, `taskNodeId: childNode.id`.
  4. Update `childState.todoItemId = newItem.id`.
  5. Append the item to the parent TodoNode's state via the existing `todoLinkTask` + `todoAdd` (whichever maps cleanest — backend-dev may add a single `todoAttachTask({ text, taskNodeId, itemId? })` if neither composes cleanly; check `TodoNode/commands.ts` first).
  6. `addNode(childNode)`, `addEdge(edge)`, `updateNode(todoNode.id, { state: newTodoState })`, then one `boardSave`.
- File: same file — `task.delete` branch (lines 471-507):
  - After `collectDescendants` returns the list, before `removeNodeSet`, build a map of `parentTodoId → TodoItem.id[]` from descendants where `todoItemId !== null`, then for each parent TodoNode dispatch successive `todoRemove` calls (single `updateNode` per parent is fine — batch the items in one reducer pass if the existing `todoRemove` signature supports it; otherwise loop). Renumbering at line 504 still runs once at the end.
- Tester: Gherkin — *"Given a TaskNode with two subtasks each with one sub-subtask, when I delete the root, then the parent TodoNode has zero items linked to that subtree AND four task nodes are removed."*

#### Fix 5 — Todo-family selection ring is rounded + cyan (todo-family only)

**Problem.** RF's default selection ring (`reactflow-theme.css:48-53`) is `outline: 1px solid var(--acid)` — non-rounded, acid-green, applied globally. The user wants the todo family to be visibly cyan, with the selection ring rounded to match the card. Pomo/Habit/AI mothers should keep their acid-green selection (they are not in the todo family).

**Decision.** Scope the cyan ring to nodes that belong to the todo family — TodoNode mother, TaskNode children. Acid-green selection survives for everything else. Achieved via a class-scoped CSS rule, not by editing every node's inline style.

**Contract.**
- File: `src/renderer/styles/reactflow-theme.css` — keep the existing global rule (`var(--acid)` outline) as the default for non-todo nodes, but add a more specific rule that targets the todo family. Two approaches; pick the simpler one when wiring:
  - Add `data-node-kind` attribute on the wrapper that `rfAdapters.tsx` emits, then write `.react-flow__node[data-node-kind="todo"].selected, .react-flow__node[data-node-kind="todo.task"].selected { outline: none; box-shadow: 0 0 0 2px var(--cyan), 0 0 16px rgba(78,168,176,0.35); border-radius: var(--radius-lg); }`.
  - Or class-tag in the wrapper element directly (`className="krnl-node-todo"` etc.) and key off that.
- TodoNode (`src/renderer/components/nodes/TodoNode/index.tsx`): change the header bullet at line 145 from `var(--rust)` to `var(--cyan)`; pass `borderColor="var(--cyan-glow)"` to MotherFrame at line 127. MotherFrame already accepts `borderColor` (MotherFrame/index.tsx:16). No new prop.
- TaskNode header bullet at line 301 is **already** `--cyan`; do **not** touch it.
- TaskNode's active-ring (`isActiveRunning`/`isActivePaused` at lines 218-225) stays acid-green. "Currently being timed" is a different concept from "selected."

#### Fix 6 — Re-enable animated task-flow edges, softer cyan glow

**Problem.** The dash march keyframe (`reactflow-theme.css:32-37`) is wired and period-matched, but `rfAdapters.tsx:85` sets `animated: false` because the original cyan drop-shadow read as "noisy." With the softer values below, the march is back on.

**Decision.** Flip `animated: true` for `task-flow` edges and soften the BaseEdge cyan drop-shadow. Concrete values (not "soften"):

**Contract.**
- File: `src/renderer/components/Canvas/rfAdapters.tsx:85` — change `animated: false` to `animated: srcKind === 'todo.task' && tgtKind === 'todo.task'` (only task-flow edges march; default-typed edges stay still).
- File: `src/renderer/components/edges/TaskFlowEdge` (or wherever the BaseEdge style for task-flow is set — Grep for `drop-shadow` near `task-flow`): drop the blur from `5px` to `3px`, and the alpha from `0.45` to `0.30` in the cyan `rgba(...)`. Hover state at `reactflow-theme.css:39-41` retains its existing `9px / 0.85` punch.
- Tester: visual check in `npm run dev` with two TaskNodes linked. Confirm the dash march is visible but the glow does not bleed across other nodes.

### Styling philosophy (codified)

Re-stated here as the single source of truth for v2.2 onward. Backend-dev: when adding a new node or affordance, pick the color whose role matches your concept; do not invent new hues.

- **Blue (cyan family) — todo-family kinship.** Used by: TodoNode mother (header bullet, MotherFrame border via `--cyan-glow`), TaskNode children (header bullet), the *selection ring* on todo-family nodes (rounded box-shadow), task-flow edges, animated dash march on those edges. Tokens: `--cyan`, `--cyan-glow`.
- **Acid green — active-focus signal.** Used by: pomo running and paused rings on TaskNode, primary call-to-action buttons (e.g. the new START), the global RF selection ring on **non-todo** families (Pomo, Habit, AI mothers and their children). Token: `--acid` (+ glow values for shadow).
- **Rust — danger / cancel / destructive.** Used by: STOP button on TaskNode, RESET on PomoNode, hover-tinted delete affordances. Token: `--rust`.
- **Spine — identity / slot tags.** Used by: MotherFrame slot badges. Do not extend to other surfaces.

If a future affordance does not fit any of these four, that is a signal to challenge the affordance — not invent a fifth color.

### Consequences

- **Enables.** A clear per-task entry/exit pair (START/STOP); a power-user quick-add (`"foo 25m"`); honest todo-tree state (every subtask shows up on its TodoNode); a visually distinct todo family without per-component overrides; the animated edge the user originally specified, at a softer intensity.
- **Forecloses.** Sub-subtask items on the parent TodoNode are flat (no indentation in v2.2). Custom selection ring colors per non-todo node kind (everything non-todo is acid-green; intentional). A pause verb on the TaskNode (pause stays on the PomoNode, always).
- **No migration.** No schema additions; existing boards load and save unchanged. New `task.stopPomo` command is dispatcher-only and never persisted.
- **Cascade invariant pinned.** Decision 20 invariant 1 (bidirectional linkage at creation) and invariant 4 (delete cascade clears all linked TodoItems) are now enforced for subtasks as well, not only root tasks. Add a Gherkin scenario for the multi-level case.

---

## Decision 23.1 — ClockNode as Permanent 6th Mother (supersedes Decision 23)

**Date:** 2026-05-14
**Status:** Accepted
**Supersedes:** Decision 23 (PR #105 — clock as user-spawned 6th node-kind)
**Related:** ADR 0001 (CalendarNode), Decision 22 (TaskState plannedMin)

ClockNode becomes a permanent mother at **slot 6** (`mother-clock`, `x=1252, y=0`), seeded by `seedBoard()` and back-filled by a new idempotent `migrateAddClockMother` migration. `MOTHER_TOTAL` becomes **6**. The dock button and `C` keyboard shortcut from PR #105 are removed — clock is never user-spawnable.

**Role split with CalendarNode:** Calendar answers *when* at day-grain (multi-day view, owns `scheduledFor` write path). Clock answers *how it stacks* at minute-grain inside a single 12-hour window (sequential `plannedMin` arc layout, read-only in v1). Both share the same task data but render different projections.

**State:** `{ linkedTodoId: string | null; windowStartHour: number }` (defaults: `null`, `8`).
**Config:** `Record<string, never>` (empty — no `CONFIG_DEFAULTS` entry needed).
**Commands:** `clock.linkTodo` — links/unlinks a Todo node. `clock.setWindowStart` — sets window anchor hour (0–23, clamped). No cross-node router commands.

**Persistence changes:**
- `seedBoard` appends the clock node entry after `mother-calendar`.
- `NEW_MOTHER_POSITIONS` adds `'mother-clock': { x: 1252, y: 0 }`.
- `STATE_DEFAULTS['clock']` supplies backfill defaults.
- `migrateAddClockMother` injects the node into pre-23.1 boards (idempotent, runs before `migrateNodeStates`).

**v2 deferred:** An opt-in `clock.alignMode: 'sequential' | 'scheduled'` mode that reads `TaskState.scheduledFor` for arc placement. Requires a separate ADR.

---

## Decision 24 — Unified Task Timeline Selector + ClockNode Rewrite

**Date:** 2026-05-14
**Status:** Accepted
**Supersedes:** nothing (additive on top of Decision 23.1)
**Related:** Decision 22 (`plannedMin`), Decision 22.1 (per-task checkpoint), Decision 22.2 (animated chain), Decision 23.1 (Clock as permanent mother), ADR 0001 (Calendar)
**Plan file:** `C:\Users\momo\.claude\plans\just-improve-my-prompt-eager-dongarra.md`

### Context

Decision 23.1 introduced ClockNode v1 with a sequential `plannedMin` stack of root tasks sorted by `sequenceNumber`. Four requirements that v1 cannot address:

1. **Chain order, not numeric order.** Root tasks form a `task.next` graph; `sequenceNumber` sort breaks down on forks.
2. **Breaks are missing.** Pomo `shortBreakMin` / `longBreakMin` / `longBreakEvery` are first-class scheduled time; they must occupy the 12-hour ring.
3. **Reactivity.** Edits to tasks or Pomo config must repaint the clock without manual refresh.
4. **Calendar will eventually share the same data.** Two views on one derived Timeline.

### Decision

Replace the filter-and-loop in `ClockNode/index.tsx:42-74` with a single memoized selector: **`selectTimeline(board, todoId)`** in `src/renderer/store/timelineSelector.ts`. ClockNode is the v1 consumer; CalendarNode is v2 (deferred).

**Data model:** `TimelineSegment` discriminated union (`task | break`), `ParallelGroup`, `Timeline` (ordered by `startMin`, includes breaks). Full types in `timelineSelector.ts`.

**Memoization:** module-level reference-identity cache on `(board.nodes, board.edges, pomoConfig)`. Same pattern as `_lastEdges` / `selectTaskChain` in `boardStore.ts`. Invalidated automatically on every Zustand `set(...)` that touches nodes or edges. Pure, synchronous, no React hooks.

**Break algorithm:** one break per task or parallel group. `breakCounter % cfg.longBreakEvery === 0 → long`, else short. Trailing break emitted by selector; stripped by ClockNode at render time. Calendar (v2) may keep it.

**Parallel arcs:** same radius `R=108`, same `strokeWidth=18`, `mix-blend-mode: multiply` so overlapping colors compose visibly. Parallel group members share `startMin`; group `endMin = startMin + max(branch.plannedMin)`.

**Break arcs:** `strokeWidth=9`, `stroke="var(--paper-3)"`, opacity 0.6 (short) / 0.8 (long).

**Done tasks:** still consume their `plannedMin` slot; rendered at 0.4 opacity.

**No new persisted fields.** Timeline is derived from existing `TaskState.plannedMin`, `TaskState.done`, `task.next` edges, and `PomoConfig`. Existing boards load and save unchanged.

**Calendar integration (v1):** Calendar ignores Timeline. It continues to use `scheduledFor` directly per ADR 0001. A future ADR may bridge the two.

### Consequences

- `ClockNode` becomes a thin renderer: reads `selectTimeline`, renders segments as SVG arcs.
- The old `tasks` selector and manual `arcs` reduce loop in `ClockNode/index.tsx` are deleted.
- All future views wanting "the todo's plan as time" import `selectTimeline` from `timelineSelector.ts`. No copies, no parallel implementations.
- Tests: 12 selector unit tests + 6 component tests added; existing ClockNode.scenarios tests updated to account for break arcs in the segment count.

---

## Decision 24.1 — Color-token contract: selector palette MUST exist in tokens.css

**Date:** 2026-05-14
**Status:** Accepted — patch on Decision 24
**Author:** architect
**Plan file:** `C:\Users\momo\.claude\plans\just-improve-my-prompt-eager-dongarra.md` (full root-cause analysis at the bottom)

### Context

User reported only the first of 3 chained tasks rendered on the clock face. Tester verified all 18 unit tests passed including the 3-task chain case. Data on disk was correct, selector logic was correct, DOM structure was correct. The bug was paint, not data.

### Root cause

`timelineSelector.ts:16` defines `COLORS = ['rose', 'sky', 'mint', 'amber', 'violet']`. ClockNode renders each task arc with `stroke={`var(--${seg.colorToken})`}`. Three of the five tokens — `--sky`, `--mint`, `--violet` — **are not declared** in `src/renderer/styles/tokens.css`. When `var()` references an undefined custom property without a fallback, SVG `stroke` falls back to its initial value `none`. The `<circle>` elements exist in the DOM with correct geometry; they paint nothing.

For the user's 3-task chain: task1→rose (defined, paints), task2→sky (undefined, transparent), task3→mint (undefined, transparent). Exact match with the symptom.

### Decision (rule for backend-dev)

1. **Constrain the palette to defined tokens.** `COLORS` in `timelineSelector.ts` becomes `['rose', 'amber', 'teal', 'lilac', 'sand', 'moss']` (six warm/cool alternating tokens, all defined in tokens.css). Re-export `COLORS` for tests.
2. **Add a CSS fallback in the stroke prop.** ClockNode line 248: `stroke={`var(--${seg.colorToken}, #c87080)`}` so a future palette regression cannot paint transparent.
3. **Brighten break arcs.** Replace `var(--paper-3)` with `var(--ink-4)` for break arc stroke; keep 0.6 / 0.8 opacity for short / long.
4. **Add a contract test** at `tests/unit/renderer/timelineSelector.colorTokens.test.ts` that reads `tokens.css` and asserts every entry in `COLORS` has a `--<name>:` declaration in light + dark + noir variants.
5. **Add a fixture-replay test** at `tests/unit/renderer/ClockNode.userBoard.fixture.test.tsx` that mirrors the user's exact failing board (3 tasks 120/80/30, 2 chain edges, mother-todo link) and asserts (a) 3 task arc circles in the rendered SVG and (b) every rendered `stroke` references a `var(--<token>)` whose name is in the imported `COLORS` set. Catches both selector-emit regressions and palette-drift regressions for this specific board.
6. **Update existing color-rotation test.** `tests/unit/renderer/timelineSelector.test.ts:147-163` currently asserts `rose / sky / mint`; change to `rose / amber / teal` to match the new palette. (One existing test affected; all 17 others continue to pass.)
7. **Add a runtime diagnostic** in `selectTimelines` that on first call checks `getComputedStyle(document.documentElement)` for each token in `COLORS` and `console.warn`s once if any resolve empty. Catches future drift in production, not jsdom.
8. **Add a dev-only debug overlay** in ClockNode behind `import.meta.env.DEV && import.meta.env.VITE_CLOCK_DEBUG === '1'` showing segment count, totals, and first 6 segment summaries. Off by default; available for future debug sessions of the same class.

### Consequences

- New invariant: every name in the selector palette must have a matching CSS custom property in tokens.css across light / dark / noir variants. Enforced by the contract test.
- jsdom tests confirm DOM shape; the contract test confirms CSS variable existence; the runtime diagnostic confirms resolution under the live theme. Three layers cover the gap that this bug exploited.

### Test gap acknowledgment

Decision 24's 18 tests covered selector correctness and component DOM structure. None tested the contract between code constants and the stylesheet. **jsdom does not paint** — assertions on `getAttribute('stroke')` checked the literal string `"var(--sky)"` was set, not that `--sky` resolves to a color. The new contract test is the missing test class.

---

## Decision 24.2 — Visible breaks (dark-theme contrast) + 12h view toggle

**Date:** 2026-05-14
**Status:** Accepted
**Supersedes:** Decision 24.1's break stroke (`var(--ink-4)`) and Decision 23.1's `windowStartHour` UI / state field / command (`clock.setWindowStart`).
**Plan file:** `.claude/plans/just-improve-my-prompt-eager-dongarra.md`

### Problem

Three issues reported by user after Decision 24.1:

1. **Break arcs invisible in dark theme.** Decision 24.1 changed break stroke from `var(--paper-3)` to `var(--ink-4)`. In dark theme `--ink-4 = #5a5244` over `--paper-2 = #1a1814` is a luminance delta of ~22 — below human perceptual threshold for thin strokes. The fix moved the bug from light to dark theme.

2. **Pomo settings not visualized.** Breaks exist in the DOM but are not visible, so the user cannot see that Pomo config affects the timeline.

3. **Window-start control is the wrong model.** `windowStartHour: 0–23` with +/- buttons anchored arcs to wall-clock time, which is dishonest — Timeline `startMin` is "minutes from plan start," not clock time. User mental model is "let me page through 12-hour halves of my plan."

### Decisions

**Q1 — Break visibility:** `var(--ink-3)` at `strokeWidth=6` for short breaks; `var(--ink-2)` at `strokeWidth=10` for long breaks. Both at `opacity=1.0`. Drops the opacity-based differentiation from 24.1. `--ink-3` and `--ink-2` pass contrast checks against `--paper-2` in both light and dark themes (ΔL ≈ 40 and 70 respectively).

**Q2 — No legend.** The width/ink hierarchy IS the visualization. SVG `<title>` children on each break arc provide accessible hover-tooltips (e.g. `"short break · 5m"`).

**Q3 — 12h view toggle.** Replace `windowStartHour: number` state with `viewWindow: 0 | 1`. Single button UI: `→ 12h–24h` (window 0) or `← 0h–12h` (window 1). Hour labels read `0..11` or `12..23`. Toggle disabled when `totalMin ≤ 720`. Overflow badge threshold moved to 1440 min (24h). Defensive clamp: if plan fits in window 0, `effectiveWindow` is forced to 0 without mutating persisted state.

**Q4 — Migration:** New `migrateClockState` strips `windowStartHour` and ensures `viewWindow: 0` exists. Idempotent. Runs BEFORE `migrateNodeStates` in the load pipeline. `STATE_DEFAULTS['clock']` and `migrateAddClockMother` seed updated to use `viewWindow: 0`.

**Q5 — Command dispatcher:** `clock.setWindowStart` removed entirely. `clock.setViewWindow({ window: 0 | 1 })` added. No backward-compat alias (commands are not persisted).

**Q7 — Token contract:** `BREAK_TOKENS = ['ink-2', 'ink-3'] as const` exported from `ClockNode/index.tsx`. Contract test extends `timelineSelector.colorTokens.test.ts` to assert both tokens have `--<name>:` declarations in tokens.css.

### Test delta

- **Deleted:** 8 `clock.setWindowStart` tests in `ClockNode.commands.test.ts`.
- **Updated:** 4 fixture `windowStartHour` → `viewWindow` replacements; 4 stroke-width/color assertion updates; AC7 overflow threshold updated to 1440.
- **New:** 5 migration tests (`board.decision24_2-migration.test.ts`) + 8 viewWindow render tests (`ClockNode.viewWindow.test.tsx`) + 3 break visibility tests + 1 break-token contract test = **17 new cases**.

### Consequences

- Timeline labels now read `0..23` as plan-hours, not wall-clock time. Wall-clock anchoring foreclosed; a future ADR may add a "plan start time" picker.
- Plans > 24h (>1440 min) show overflow badge only; no third window. Multi-window support is a separate ADR.
- `viewWindow: 0 | 1` is a strict union — extending to N windows requires deliberate migration.
- The automated break-token contract test (`BREAK_TOKENS` vs tokens.css) closes the same regression class that caused Decision 24.1's bug.
## Decision 23 — Terminal CLI Bridge: `krnl` Inside the PTY

**Date:** 2026-05-14
**Status:** Accepted
**Author:** architect
**ADR:** [adr-0014-terminal-cli-bridge.md](./adr-0014-terminal-cli-bridge.md)
**Numbering note:** The existing log uses "Decision 14" twice (HabitNode v2 at line 897, Native Module Rebuild Flow at line 765 / also tagged 18). The next free slot is 23 (after 22.2).

### Context

The TerminalNode hosts a real PTY (Decision 12), and Decision 3 commits us to "Claude Code drives the app via a CLI." But the existing `sys` CLI is a renderer-to-main IPC (`sys:run`) — it cannot be invoked from inside the PTY's actual shell, which is a separate OS process with no `ipcRenderer`. There is no `krnl` binary on PATH. And the renderer's `commandDispatch.ts` holds cascade semantics (active-pomo cancel on task delete, todo↔task mirror, sibling renumber, marquee cascade) that `SysFacade` does not fully replicate — a CLI that mutates board.json directly today silently desyncs the running app.

### Decision

Three load-bearing calls:

1. **Shared dispatch.** Cascade logic moves to `src/shared/dispatch/` as pure functions. Both renderer (`commandDispatch.ts`) and main (`SysFacade`) call the same module. No more "renderer truth, CLI approximation."
2. **Named-pipe / Unix-socket RPC.** Main hosts a `net.createServer` listening on `${os.tmpdir()}/krnl0-${pid}.sock` (POSIX) or `\\.\pipe\krnl0-${pid}` (Windows). Per-launch path; per-launch 256-bit token in `KRNL0_RPC_TOKEN`. Wire format is line-delimited JSON: one request frame `{ v:1, token, id, argv }`, multiple response frames `{ v:1, id, kind:'stdout'|'stderr'|'exit', data|code }`. Token mismatch → single `exit` frame with code 126.
3. **`krnl` binary distributed via per-launch temp dir.** App startup writes `bin/krnl.js` + POSIX shim `krnl` + Windows shim `krnl.cmd` into `${app.getPath('userData')}/cli-bin/` and prepends that path to the PTY child's PATH at `pty:create` time. The existing `sys` binary stays as a deprecation alias (one stderr note, then `exec`s the same `krnl.js`). The `sys:run` IPC channel is **not** renamed — only the binary name is.

The MOTD banner moves from renderer (current `BOOT_LINE_ASCII` write in `session.ts`) to main, runs immediately after PTY spawn, reads version from `package.json` dynamically, and includes the ASCII KRNL0 logo + tagline + dim separator + "type 'help'" prompt. Compact one-line form for `cols < 50`. Opt-out via `KRNL0_NO_MOTD=1`.

The `term.*` FSM (`setShell`, `setFontSize`, `setTitle`, `clear`) plus a `case 'term':` branch in `commandDispatch.ts` close the gap where `term.sessionStart` / `term.sessionEnd` events were emitted but never dispatched. Help is generated from a single command registry at `src/shared/cli/commandRegistry.ts`; the hand-maintained `HELP_TEXT` constant in `SysFacade.ts` is deleted.

### Contract

See ADR-0014 §11 for the full file-by-file contract. Key invariants backend-dev must hold:

- Wire format: line-delimited JSON with `v: 1` on every frame; `exit` frame is always last.
- Token check: first thing the server does on every request; mismatch → `exit code 126`, close.
- Env injection: `pty:create` is **extended**, not forked. The existing `env: process.env` line spreads `KRNL0_RPC_SOCKET`, `KRNL0_RPC_TOKEN`, and the prepended `PATH`.
- Cascade parity (T19 in `terminal-finish.md`): CLI mutations and UI mutations on the same board produce structurally identical output.
- `BOOT_LINE_ASCII` is removed from the renderer; main writes the banner.

### Phasing

| Phase | Scope | Effort | Status |
|---|---|---|---|
| 1 | RPC server + `krnl` binary + MOTD + help + `term.*` FSM + shared dispatch for Phase-1 cascade commands (`task.delete`, `todo.remove`, etc.) | ~1 day | Shipped in PR #108 |
| 2 | UI-parity surface: `node.move/resize`, `viewport.*`, `undo/redo`, `marquee.*`, `edge.*`, `board.*`, `theme.*`; adds `cli:dispatch` IPC for renderer-coupled commands | ~1 day | Shipped in PR #108 |
| 3 | ANSI color in `krnl` output, `krnl init zsh` / `krnl init pwsh` shell-init snippets | ~½ day | Deferred — tracked in #109 |
| 4 | Streaming commands, autocomplete generation | defer-OK | Deferred — tracked in #110 |

Open questions OQ2, OQ4, OQ5, OQ6 tracked in #111.

### Consequences

- **Enables.** Claude Code inside the PTY mutates the app with no orphan state. `krnl` reaches UI parity for every operation in ADR-0014 §5. The banner makes the terminal feel like a real shell. Generated help auto-documents new commands.
- **Forecloses.** Phase 2's `cli:dispatch` IPC couples a few commands (undo, viewport) to a live renderer — headless invocations cannot pan or undo. `KRNL0_RPC_TOKEN` is env-injected; any descendant of the PTY's shell has it (same trust boundary as access to `~/Documents/krnl0/board.json`).
- **Cost.** ~2 dev days for Phase 1+2. One new teardown surface: the named-pipe server must close on `app.on('before-quit')` alongside the existing PTY cleanup.

---

## Decision 24 — CalendarNode Slice 3: WeekView + NowLine + drop-to-schedule (2026-05-14)

**Date:** 2026-05-14
**Status:** Accepted
**Author:** architect
**Cross-reference:** ADR 0001 (Calendar mother node). Follows Slice 1 (data + migration) and Slice 2 (MonthView, PR #113 / 507545c).

### Context

Slice 3 of the Calendar mother is the demo-defining slice. Three new mechanics land together: the WeekView hour grid, a live NowLine, and the drag-to-schedule interaction that turns a Todo row or unscheduled TaskNode into a `scheduledFor` mutation routed through `task.setSchedule` (already wired in Slice 1). ADR 0001 §5 locked the MIME (`application/krnl-task`) and §9 locked the payload shape; ADR 0001 §12 locked the NowLine perf rule (local `setInterval`, never the store). This decision resolves the ten implementation questions that were still open and pins which interactions ship in Slice 3 vs. which defer to Slice 5.

### Decision

Slice 3 ships: WeekView grid, NowLine, drop-from-TodoNode-row, drop-from-TaskNode-body, and reschedule-by-dragging-existing-blocks. It does **not** ship: bottom-edge resize handles, cosmetic edge creation, multi-day spans, in-cell sub-hour grid lines. The TodoNode drag-source change ships in the same PR as the WeekView drop target — splitting them produces two unverifiable halves.

#### Answers (binding)

**Q1 — Drag API: HTML5 native.** No new dependency. ADR 0001 §9 already locked the MIME contract for native `dataTransfer`; React-DnD / Pragmatic-dnd would require re-deriving the payload contract. The ghost-image quirk is handled by calling `e.dataTransfer.setDragImage(rowEl, 0, rowEl.offsetHeight / 2)` inside `onDragStart`.

**Q2 — Snap granularity: hour-snap in Slice 3.** Drop on the 14:00 cell ⇒ `scheduledFor = "{day}T14:00"`. 15-min refinement is a Slice 5 follow-up; the contract for `scheduledFor` is already ISO local datetime so the upgrade is non-breaking.

**Q3 — Cosmetic edge on drop: defer to Slice 5.** Slice 3 only sets `scheduledFor` via `task.setSchedule`. The edge creation logic lives in the cross-cutting slice alongside TodoNode↔Calendar sync, per ADR 0001's recommended slice ordering. The cosmetic-edge dedup rule from ADR 0001 §8 stays unchanged.

**Q4 — Click vs drag disambiguation: pointer-event drag-threshold, 4px.** Same threshold already proven on TaskNode body-click (Decision 20 invariant 7, Decision 22.1). Use `onPointerDown` to record start coords; on `onPointerMove` if delta > 4px set a `dragging` flag and call `setDragImage` (HTML5 dragstart) via a programmatic `draggable` activation; on `onPointerUp` with no drag flag, dispatch `task.activate`. **Implementation note:** because HTML5 native drag fires `dragstart` independently of pointer threshold, the cleanest path is to leave `draggable={true}` always, capture click intent on `onClick` (which only fires when no drag occurred), and dispatch `task.activate` from there. The 4px threshold is enforced by the browser's drag-initiation heuristic; do not re-implement it.

**Q5 — Resize handles: defer to Slice 5.** Slice 3 ships drop + reschedule-by-drag only. Duration is mutated via TodoNode quick-add (`"foo 25m"`, Decision 22.2 Fix 3) or the existing TaskNode minutes field. Block height in Slice 3 derives from `scheduledDurationMin` read-only.

**Q6 — NowLine perf: confirmed — local `setInterval(60_000)` + local `useState`, unmount-cleanup.** This is ADR 0001 §12 verbatim. PomoNode/index.tsx:79 is the reference. The NowLine MUST NOT subscribe to the Zustand store and MUST NOT use the canvas-tick or any 60fps loop. Backend-dev: if you reach for a store selector or RAF, stop and re-read this paragraph.

**Q7 — Out-of-range tasks: render at row 0 with a small "↑" badge.** Zero data loss. The badge is a 9px acid caret in the top-left of the block. Symmetrically, tasks scheduled after `hourRange.end` render at the bottom row with a "↓" badge. Both badges are decorative — clicking the block still fires `task.activate`.

**Q8 — Multi-day spans: confirmed clipped at column bottom.** A task at 23:30 with 60-min duration renders as a block from 23:30 to the bottom of `hourRange.end` (or 24:00 if `hourRange.end >= 23` — the trailing edge is the row's bottom edge, not the next-row top). No cross-midnight rendering. ADR 0001 "Forecloses" already covers this.

**Q9 — Empty state: faint hint when zero tasks scheduled all week.** Single line, `9px mono ink-3`, centered horizontally above the now-line (or at 50% column height if today is off-screen): `"DRAG A TASK ONTO THE GRID"`. Hides as soon as any scheduled task is visible in the current week. Do not animate.

**Q10 — Scope: bundle TodoNode drag-source with WeekView drop-target.** Drag source and drop target are useless apart; splitting forces stubbed `dataTransfer` tests that don't catch integration bugs. The PR diff stays small because TodoNode's change is ~15 lines (`onDragStart` + `draggable={true}` on the row).

### Contract

#### New files

- `src/renderer/components/nodes/CalendarNode/WeekView.tsx`
- `src/renderer/components/nodes/CalendarNode/NowLine.tsx`

#### WeekView component shape

```ts
interface WeekViewProps {
  state: CalendarState;
  config: CalendarConfig;
  onCommand: (cmd: string, args: Record<string, unknown>) => void;
}
```

Internal layout:
- 7 day-columns (Mon-Sun), derived from `state.anchorDate` and `weekStartsOn`.
- N hour-rows where N = `config.hourRange.end - config.hourRange.start + 1`. Default 17 (rows 06..22 inclusive — clarifying: `end: 23` in ADR 0001 means "show through 23:00", so the last row's top is 23:00 and its bottom is 24:00; row count = `end - start + 1 = 18`). **Pin this:** `rowCount = config.hourRange.end - config.hourRange.start + 1`; do not off-by-one.
- Row height: derive from available body height (after sub-header + time gutter) so the grid fills the MotherFrame. Min row height 28px; if `rowCount * 28 > availableHeight`, content scrolls vertically (`overflow-y: auto`).
- Sub-header: `[←] Week of {Month D} [→]` — arrows dispatch `calendar.setAnchor` with `addDays(state.anchorDate, ±7)`.
- Time gutter: 36px wide, `9px mono ink-3`, label = `"HH"` (zero-padded), aligned to row top.
- Today's column: faint `var(--acid)` tint (8% alpha) on the column background; header text pulses via the existing keyframe used by HabitNode's "today" cell (re-use, do not duplicate).

#### Task block

Scheduled tasks render as positioned divs inside their day-column:
```ts
{
  position: 'absolute',
  top: `${hoursFromStart * rowHeight}px`,
  height: `${Math.max(18, (durationMin / 60) * rowHeight)}px`,
  background: 'var(--acid-faint)',     // ~8% alpha acid
  border: '1px solid var(--acid)',
  borderRadius: 4,
  cursor: 'grab',
  draggable: true,
}
```
- `onPointerUp` with no drag flag ⇒ `onCommand('task.activate', { taskId })`.
- `onDragStart` ⇒ `dataTransfer.setData('application/krnl-task', JSON.stringify({ taskId, durationMin }))`.
- `onDrop` (on the new cell) reuses the same handler as the from-Todo drop path. No special case.

#### Drop target (hour cell)

```ts
function onDragOver(e: DragEvent) {
  if (!e.dataTransfer.types.includes('application/krnl-task')) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  cell.setAttribute('data-drop-target', 'true');
}
function onDragLeave(e: DragEvent) { cell.removeAttribute('data-drop-target'); }
function onDrop(e: DragEvent) {
  e.preventDefault();
  const raw = e.dataTransfer.getData('application/krnl-task');
  if (!raw) return;
  const { taskId, itemId, durationMin } = JSON.parse(raw);
  const scheduledFor = `${cellDate}T${String(cellHour).padStart(2, '0')}:00`;
  onCommand('task.setSchedule', { taskId, itemId, scheduledFor, scheduledDurationMin: durationMin });
  // Slice 3 does NOT create a cosmetic edge here — that lands in Slice 5.
  flashCell(cell, 240);
  cell.removeAttribute('data-drop-target');
}
```

The `task.setSchedule` command shape — including the `taskId | itemId` either-branch — is already locked in ADR 0001 §6. The dispatcher routes to `'todo.task'` when `taskId` is present, and to the parent `'todo'` when only `itemId` is present. Slice 3 does not modify the dispatcher.

**CSS rule (one new selector in `reactflow-theme.css`):**
```css
.krnl-calendar-cell[data-drop-target="true"] {
  background: rgba(166, 255, 0, 0.10);
  box-shadow: inset 0 0 0 1px var(--acid);
  transform: scale(0.98);
  transition: transform 80ms ease, background 80ms ease;
}
```

#### NowLine component shape

```ts
interface NowLineProps {
  weekStartDate: string;        // YYYY-MM-DD (Mon)
  hourRange: { start: number; end: number };
  rowHeight: number;
  columnWidth: number;
  gutterWidth: number;
}
```
- Returns `null` if `now` is not within `[weekStartDate, weekStartDate + 7 days)`.
- Returns `null` if `now.getHours() < hourRange.start` or `> hourRange.end`. (Out-of-view nows do not render; they are not clipped to the edge — the line is informational, the badges are for tasks.)
- 1px `var(--acid)` line spanning all 7 day-columns; 4px acid dot at the intersection with today's column.
- Tick contract: `setInterval(() => setTick(t => t + 1), 60_000)` in `useEffect`, cleared on unmount. No Zustand subscription. No RAF.

#### TodoNode row — drag source addition

`src/renderer/components/nodes/TodoNode/index.tsx`:
- Row element gains `draggable={true}` and an `onDragStart` that:
  1. Reads `item.taskNodeId` and `item.id`.
  2. If `taskNodeId` exists ⇒ payload `{ taskId: taskNodeId, durationMin: linkedTask.plannedMin ?? 25 }`.
  3. Else ⇒ payload `{ itemId: item.id, durationMin: 25 }`.
  4. `e.dataTransfer.setData('application/krnl-task', JSON.stringify(payload))`.
  5. `e.dataTransfer.effectAllowed = 'move'`.
  6. `e.dataTransfer.setDragImage(e.currentTarget as HTMLElement, 0, 12)`.
- **Drag-safe guards stay.** The existing 4px click-vs-drag threshold (Decision 20 invariant 7) still gates click dispatching. The HTML5 `draggable={true}` does not interfere because dragstart only fires after the browser's own drag threshold, which is also ~4px.

#### CalendarNode index.tsx wiring

Replace the week-view placeholder branch with `<WeekView state={node.state} config={config} onCommand={onCommand} />`. No other changes to `index.tsx`.

#### Files affected (binding)

**New:**
- `src/renderer/components/nodes/CalendarNode/WeekView.tsx`
- `src/renderer/components/nodes/CalendarNode/NowLine.tsx`

**Modified:**
- `src/renderer/components/nodes/CalendarNode/index.tsx` — week branch wires `WeekView`.
- `src/renderer/components/nodes/TodoNode/index.tsx` — row gains `draggable` + `onDragStart`.
- `src/renderer/styles/reactflow-theme.css` — add `.krnl-calendar-cell[data-drop-target="true"]` rule.

**Not modified in this slice:**
- `commandDispatch.ts` — `task.setSchedule` already exists (Slice 1).
- `rfAdapters.tsx` — cosmetic edge override deferred to Slice 5.
- Schema files — no shape changes.

### Consequences

**Enables:**
- The live "drop a task onto Tuesday 2pm" demo interaction.
- A reusable HTML5 drop-target idiom for future calendar surfaces (MonthView day-cell drop in Slice 5 reuses the exact same handler shape; only the `scheduledFor` computation differs).
- Rescheduling without leaving the canvas: drag an existing block to a new hour ⇒ same dispatch path, no special UI.

**Forecloses (this slice only — revisited in Slice 5):**
- Sub-hour snap granularity.
- Cosmetic edge auto-creation on drop.
- Bottom-edge resize handles for duration mutation.
- Multi-day / cross-midnight task spans (ADR 0001 already forecloses these in v1 globally).

**Risks accepted:**
- Hour-snap may feel coarse for users who think in 15-min blocks. Mitigated: Slice 5 upgrade is non-breaking because `scheduledFor` is already ISO datetime, and the wire payload's `durationMin` carries the necessary precision today.
- Out-of-range badges add a small icon vocabulary (↑ / ↓) the user must learn. Mitigated: the badge is decorative; the block still occupies a real position so the user sees the scheduling intent.
- `draggable={true}` on TodoNode rows could in principle interfere with React Flow node-drag if the row ever became a node body. It cannot, because rows live inside TodoNode's body and React Flow's drag handler is on the wrapper. Verified against existing TodoNode structure.

### Backend-dev — start signal

You are unblocked. Implement against the contract above. Two reminders:

1. NowLine MUST own its own `setInterval`. No store subscription. If you find yourself writing `useBoardStore` inside NowLine, stop.
2. Do not create the cosmetic edge in the drop handler. That belongs to Slice 5. If the diff grows past the four files listed, you are out of scope.

---

## Decision 25 — Cascade scheduling: one anchor per chain, derive successors (2026-05-14)

> **Superseded by Decision 63 (2026-11-22):** connections between cards are only drawn. A task is placed only at its own time; chains no longer place, push, unschedule, group or hold tasks. The rule below is kept only to give chain-placed tasks their time as their own, once, when a board opens (`src/renderer/store/chainTimes.ts`).

**Date:** 2026-05-14
**Status:** Partially superseded by Decision 27 (ADR 0005) on 2026-05-15 — the "one anchor per chain" invariant and the mid-chain-drop predecessor-unscheduling rule no longer apply. The selector architecture, dual-selector pattern, shared `chainWalker.ts` extraction, calendar-vs-clock break divergence, and "no new persisted fields" all remain in force.
**Author:** architect
**ADR:** [adr/0003-cascade-scheduling.md](../adr/0003-cascade-scheduling.md)
**Cross-reference:** Extends ADR 0001 §3 (`scheduledFor` semantics), Decision 24 (Unified Timeline Selector). Superseded-in-part by Decision 27 / ADR 0005.

### Decision

Scheduling one task auto-places its `task.next` successor graph back-to-back via a new pure memoized selector `selectSchedule(board)` in `src/renderer/store/scheduleSelector.ts`. The dropped task's `TaskState.scheduledFor` is the **only** persisted time in its chain (the "anchor"); successor times are derived at read time. Invariant: at most one anchor per chain — `task.setSchedule` clears all other anchors in the chain before writing the new one. WeekView and MonthView swap raw `scheduledFor` reads for `selectScheduledTasksForRange`; ClockNode is unchanged. The shared chain walker (`buildChainIndex`, `walkChain`, `WalkUnit`) is extracted from `timelineSelector.ts` into a new module `src/renderer/store/chainWalker.ts` — a blessed exception to hard rule #2 (no cross-import between selector modules), documented as design pattern 6.10. Mid-chain drops re-anchor at the dropped task and unschedule predecessors (no back-computation). Breaks are invisible on calendar (pure `plannedMin` sum) — divergent from ClockNode by design. Back-compat migration `migrateNormalizeChainAnchors` keeps the earliest anchor when an existing board violates the invariant. No `BoardSchema.version` bump; no new persisted fields. Full Q1–Q7 resolutions and file-by-file contract in ADR 0003.

---

## Decision 26 — Clock day-anchored rendering, concentric parallel rings, migration bug-fix, "Add next task" menu (2026-05-14)

**Date:** 2026-05-14
**Status:** Accepted
**Author:** architect
**ADR:** [adr/0004-clock-day-anchored-rendering.md](../adr/0004-clock-day-anchored-rendering.md)
**Cross-reference:** extends ADR 0001 (Calendar), ADR 0003 (cascade scheduling), Decision 24 (Timeline selector).

### Decision

Four user-reported issues from post-ADR-0003 testing, locked in one ADR.

1. **Bug — destructive migration deleted.** `migrateTaskChain` in `src/main/persistence/board.ts:146-186` is removed in full. It filters out every edge whose `to.nodeId` is a task id and rebuilds a linear chain by `createdAt` — silently destroying every parallel fork on every load. A regression test in `tests/unit/main/board.persistence.test.ts` locks parallel-fork survival across save/load. Gating the heuristic was rejected; the heuristic itself was never correct.

2. **UX — TaskNode context menu gains "Add next task".** New command `task.addNext` (handler in `commandDispatch.ts` alongside `task.addSubtask`) creates a sequential chain successor: `parentTaskId = source.parentTaskId` (same level), one `task.next` edge from source. Menu order: Edit text · Add subtask · Add next task · Add parallel task · Delete. "Add sibling task" is renamed to **"Add parallel task"** (UI label only — `insertSiblingTaskAfter` and the inline-mode name `'sibling'` stay internal). "Add subtask" semantics (roll-up into parent's `plannedMin`, invisible on timeline per Decision 24 Q1) are unchanged.

3. **Clock day-anchored rendering.** `ClockState` gains `selectedDate: string` (YYYY-MM-DD, independent of CalendarState). New commands: `clock.setSelectedDate`, `clock.advanceDay`, `clock.goToday`. ClockNode arc geometry consumes `selectScheduledTasksForRange(board, dayStartISO, dayEndISO)` for task placements (wall-clock positions on the dial) and `selectTimeline` for break-segment shapes only (dual-selector read — option A). Break arcs paint at `BREAK_R = R - 16 = 92` (inside the task ring) to avoid wall-clock collision with the immediately-following successor task (which begins at the predecessor's `endISO` per ADR 0003 §3.6). The documented Clock-vs-Calendar break-visibility divergence from ADR 0003 §4 is preserved. Tasks whose `endISO` spills past midnight clip at midnight (no wraparound — consistent with ADR 0003 forecloses). Unanchored todos render an empty dial + hint message; no fallback to relative-time rendering. Day-selector UI: `[←]  Wed YYYY-MM-DD  [TODAY]  [→]` above the dial. The existing 0h–12h / 12h–24h `viewWindow` toggle stays, repurposed from "chain minutes" to "day minutes," with no auto-flip when the selected half is empty.

4. **Concentric rings for parallel-group branches.** `ScheduledTaskPlacement` gains `parallelBranchIndex: number | null` (populated by `scheduleSelector` from `walkChain` branch order). ClockNode paints branch `i` at radius `R + i * PARALLEL_OFFSET` (R=108, PARALLEL_OFFSET=12). Outermost is `branch[0]`. Stroke width is reduced from 18 to 10 for parallel branches so concentric rings have a 2px gap. Branches with index ≥ 4 collapse onto the innermost concentric ring with `mixBlendMode: multiply` (degrade-only; no `+N` indicator in v1). Non-parallel tasks paint at base R with strokeWidth 18 (unchanged). Multiple parallel groups in one day lay out independently — each group has its own concentric stack within its own arc range.

### Files affected

- Modified: `src/main/persistence/board.ts` (delete migration + add `selectedDate` default in `STATE_DEFAULTS['clock']`), `src/renderer/components/nodes/TaskNode/index.tsx` (menu items), `src/renderer/components/Canvas/commandDispatch.ts` (`task.addNext` + 3 clock commands), `src/renderer/components/nodes/ClockNode/types.ts` (`selectedDate`), `src/renderer/components/nodes/ClockNode/index.tsx` (full render rewrite), `src/renderer/store/scheduleSelector.ts` (`parallelBranchIndex`).
- Tests: `tests/unit/main/board.persistence.test.ts` (fork-survival regression), `tests/unit/renderer/scheduleSelector.test.ts` (branch index ordering), `tests/unit/renderer/ClockNode.test.tsx` (day projection, concentric rings, empty-day hint, `advanceDay`), `commandDispatch.test.ts` (`task.addNext`), TaskNode menu test (label rename).
- Not modified: `src/renderer/components/nodes/CalendarNode/{WeekView,MonthView}.tsx` (`parallelBranchIndex` is additive), `src/renderer/store/chainWalker.ts`, `src/renderer/store/timelineSelector.ts`, `boardStore.insertSiblingTaskAfter` (internal name preserved).

### Slice ordering (binding for backend-dev)

1. Migration deletion + regression test (standalone PR).
2. `task.addNext` + menu rename (standalone PR).
3. `parallelBranchIndex` selector field (data-only).
4. ClockState `selectedDate` + day-selector commands (no render).
5. ClockNode render rewrite (dual-selector read + concentric rings + day-selector UI + empty hint).

Slices 1 & 2 are fully independent and may parallelise or interleave with 3–5. Slices 3 → 4 → 5 are strictly sequential.

Full Q-resolutions, alternatives, and file-line-level contract in ADR 0004.

---

## Decision 27 — Multi-anchor cascade scheduling (supersedes Decision 25 §invariant) (2026-05-15)

> **Superseded by Decision 63 (2026-11-22):** connections between cards are only drawn. A task is placed only at its own time; chains no longer place, push, unschedule, group or hold tasks. The rule below is kept only to give chain-placed tasks their time as their own, once, when a board opens (`src/renderer/store/chainTimes.ts`).

**Date:** 2026-05-15
**Status:** Accepted
**Author:** architect (post-user-feedback re-grilling on Decision 25)
**ADR:** [adr/0005-multi-anchor-cascade.md](../adr/0005-multi-anchor-cascade.md)
**Supersedes:** Decision 25 §"one anchor per chain" invariant, Decision 25 §mid-chain-drop predecessor-unscheduling, Decision 25 §`migrateNormalizeChainAnchors` healing migration. Other parts of Decision 25 (selector architecture, dual-selector pattern, shared `chainWalker.ts`, calendar-vs-clock break divergence, no new persisted fields) remain in force.

### The problem (user-reported, after one demo cycle)

> Created task1 → task2 → task3. Dropped task1 on calendar — all 3 cascaded back-to-back (good). Then dropped task3 elsewhere — task1 and task2 disappeared, only task3 remained on the calendar.

The one-anchor invariant from Decision 25 was technically working as designed: the dispatcher cleared every other anchor in the chain on every new schedule, then the selector walked forward from the surviving anchor only. But the design **conflated logical dependency** (`task.next` says "comes after") **with time placement** (`scheduledFor` says "happens at"). Users reach for the chain link to express dependency; they reach for the calendar drop to express time. The one-anchor invariant forced both into a single concept and the resulting UX was hostile.

### Options weighed

| | Idea | Reason rejected |
|---|---|---|
| A | Drop cascade entirely. `task.next` = pure dependency. | Loses the "drop one, fill my afternoon" workflow that was Decision 25's primary value. |
| B | Cascade only on the first drop; subsequent drops are independent. | "First" is hidden state with no UI affordance. Users would silently switch modes mid-flow. |
| C | **Multi-anchor cascade — every anchor is a fixpoint; gaps derive forward.** | Smallest conceptual change that fixes the bug. Generalises Decision 25 instead of replacing it. **Selected.** |
| D | Marquee → group → group cascades. Default = no cascade. | Adds a parallel scheduling concept (groups) when the existing one (chains) just needed relaxing. Two ways to express "these go together" is a worse design. |

### Decision

A chain may carry **any number of anchors**. The selector walks the chain forward and uses each anchor it encounters as the new cursor; gaps between anchors auto-derive from the previous unit's `plannedMin`. Anchored tasks set the cursor; unanchored tasks emit at the cursor and advance it. Predecessors of the first anchor stay unscheduled (no back-computation). Backwards-in-time anchors render as written — calendars don't enforce dependency-time alignment, and we shouldn't either. Overlapping derived intervals fall through to the calendar's existing column-layout (PR #122) and the clock's concentric-ring layout (Decision 26) for free.

`task.setSchedule` and `calendar.schedule` no longer fan out chain-wide clears. `clearOtherAnchorsInChain` and `migrateNormalizeChainAnchors` are deleted in full. `isAnchor` continues to mean "this task has its own `scheduledFor`," and the duration-override rule (anchor honours `scheduledDurationMin ?? plannedMin`; derived placements use `plannedMin`) carries over from Decision 25 §3.7 — it just now applies per-anchor instead of per-chain.

### Files affected

- Modified: `src/renderer/store/scheduleSelector.ts` (new multi-anchor walk in `build()` — anchors are not sorted/deduped; cursor resets at each anchor encountered in walk order).
- Modified: `src/renderer/components/Canvas/commandDispatch.ts` (deleted `clearOtherAnchorsInChain` and its two call sites in `calendar.schedule` + `task.setSchedule`).
- Modified: `src/main/persistence/board.ts` (deleted `migrateNormalizeChainAnchors` and its pipeline wrap).
- Tests: deleted `tests/unit/renderer/commandDispatch.cascadeAnchor.test.ts` and `tests/unit/main/board.adr0003-migration.test.ts`. Added `tests/unit/renderer/commandDispatch.multiAnchor.test.ts` (5 tests asserting siblings stay anchored). Added 5 new selector tests for mid-chain anchor, two-anchor gaps with correct `anchorTaskId`, anchored-parallel-branch group start, backwards-in-time anchors, unanchored-chain sanity.
- Not modified: WeekView, MonthView, ClockNode, MotherFrame — all read placements via the selector, so they pick up multi-anchor for free.

### Implementation notes the spec did not pin (chosen by backend-dev)

1. **`anchorTaskId` for an unanchored branch in a parallel group with an anchored sibling** — set to the anchored sibling that determined `groupStart` (earliest `scheduledFor` among anchored branches). Not the upstream sequential anchor.
2. **Tie-break for parallel anchored branches with identical `scheduledFor`** — first encountered in `walkChain` branch-enumeration order wins.
3. **`cursorAnchorId` after a parallel group with no anchored branch** — carries over from the previous sequential anchor unchanged.
4. **`cursorAnchorId` after a parallel group with ≥1 anchored branch** — becomes the anchored branch that won `groupStart`. Downstream sequential derived tasks attribute to it.

These are internals (not user-visible). They are documented here so future selector refactors don't accidentally regress them.

---

## Decision 28 — Task `kind` ('focus' | 'event') + break-aware scheduling (2026-05-16)

**Date:** 2026-05-16
**Status:** Accepted
**Author:** architect

### Context

Today every TaskNode is implicitly a pomodoro task. Two problems flow from that:

1. There is no honest way to express a calendar-only block ("go to university"); users either fake it with a 1-session pomo or skip the calendar entirely.
2. The schedule selector counts only work time. A 75-minute "focus" task with `sessionMin=25`, `shortBreakMin=5`, `longBreakEvery=4` actually consumes 75 + 5 + 5 = 85 wall-clock minutes. WeekView and ClockNode both under-report — the next task visually starts during a break that the FSM will actually take.

The fix is small but it touches three subsystems (TaskNode UX, scheduleSelector, two visualisations). The risk is parity drift: if the FSM and the visualisation walker disagree about *when a long break occurs* or *how the current session is clamped*, the calendar will lie. The contract below pins both predicates to one source.

### Decision

Add a discriminator on TaskState (`kind: 'focus' | 'event'`) and route every existing pomo-related code path through it. Extract two shared predicates so the FSM, the dispatcher, and the new schedule walker all consume the same rule. Make the schedule selector break-aware for focus tasks only.

Per-task `kind` toggle, no per-task PomoConfig override. `sessionMin`, `shortBreakMin`, `longBreakMin`, `longBreakEvery` remain global on PomoNode.

### Contract

#### 1. TaskState shape

```ts
// src/renderer/components/nodes/TaskNode/types.ts
export type TaskKind = 'focus' | 'event';

export interface TaskState {
  // ...existing fields...
  kind: TaskKind;  // NEW — default 'focus' for back-compat
}
```

Migration in `src/main/persistence/board.ts`: any task node whose `state.kind` is absent or not `'focus' | 'event'` is rewritten to `'focus'`. Migration is silent (no version bump required — string default is structural). Add a board migration test asserting load-of-pre-Decision-28 board.json yields all-focus tasks.

#### 2. Shared predicates (parity gates)

New file `src/renderer/components/nodes/PomoNode/pomoRules.ts`. **No other module is allowed to inline these rules.** This is the parity contract — the FSM and the visualisation walker MUST consume them.

```ts
import type { PomoConfig } from './types';

/** True iff the break taken AFTER `sessionsCompletedBefore + 1` work sessions
 *  is a long break. Used by both `pomoComplete` and `breakdownPomoTime`. */
export function isLongBreakAfter(
  sessionsCompletedBefore: number,
  cfg: PomoConfig,
): boolean {
  return (sessionsCompletedBefore + 1) % cfg.longBreakEvery === 0;
}

/** Clamp rule for the in-flight session's minutes.
 *  Mirrors the rule currently inlined at commandDispatch.ts:611-621.
 *  Used by `loadTaskIntoPomo` (commandDispatch) and `breakdownPomoTime`. */
export function computeCurrentSessionMin(
  plannedMin: number,
  pomoSessionsCompleted: number,
  cfg: PomoConfig,
): number {
  const remainder = plannedMin - pomoSessionsCompleted * cfg.sessionMin;
  return Math.max(1, Math.min(remainder > 0 ? remainder : cfg.sessionMin, cfg.sessionMin));
}
```

Required call-site changes:
- `pomoComplete` (PomoNode/commands.ts:117) replaces the inline `nextSessions % config.longBreakEvery === 0` with `isLongBreakAfter(state.sessionsCompleted, config)`.
- `commandDispatch.ts:611-621` (`loadTaskIntoPomo`) replaces the inline clamp with `computeCurrentSessionMin(...)`.

Parity test (required, table-driven): feed a deterministic `now()` stub through N iterations of `pomoComplete` and a single call to `breakdownPomoTime(plannedMin, 0, cfg)`. The sequence of `(kind, min)` segments MUST be byte-identical. This test is the gate.

#### 3. Break-math helper

New file `src/renderer/store/pomoSchedule.ts`. Pure, no store/IPC/Date.now.

```ts
import type { PomoConfig } from '../components/nodes/PomoNode/types';
import { isLongBreakAfter, computeCurrentSessionMin } from '../components/nodes/PomoNode/pomoRules';

export type PomoSegmentKind = 'work' | 'short' | 'long';

export interface PomoSegment {
  kind: PomoSegmentKind;
  min: number;
  /** 0-based index in the work-session stream this segment belongs to.
   *  For 'work', it is the index of this work session. For 'short'/'long',
   *  it is the index of the work session that PRECEDED this break. */
  sessionIdx: number;
}

export interface PomoBreakdown {
  workMin: number;
  breakMin: number;
  effectiveMin: number;        // workMin + breakMin
  segments: ReadonlyArray<PomoSegment>;
}

/** Walk forward from `alreadyCompletedSessions`, emitting work segments
 *  that consume `remainingMin` using `computeCurrentSessionMin`, with
 *  breaks interspersed between work segments (no trailing break). */
export function breakdownPomoTime(
  remainingMin: number,
  alreadyCompletedSessions: number,
  cfg: PomoConfig,
): PomoBreakdown;
```

Rules:
- `remainingMin <= 0` → empty breakdown (all zeros, no segments).
- The last segment is always `work` (no trailing break). If a single work segment exhausts `remainingMin`, no break is emitted.
- A break's kind is `'long'` iff `isLongBreakAfter(alreadyCompletedSessions + segmentNumber, cfg)`, where `segmentNumber` is 1-based for the work session that just finished.
- For each work segment, its `min` uses `computeCurrentSessionMin(remainingAtThisPoint + completedConsumed, completedSoFar, cfg)` semantics — i.e., the same clamp the runtime would apply when that session starts.

#### 4. Schedule selector

`selectSchedule(board: Board | null): ScheduleResult` signature is unchanged externally. Internally the selector:

1. Locates the single PomoNode on the board (board invariant). If absent, falls back to `defaultPomoConfig()`.
2. Extends the memoization cache key to `{ nodes, edges, pomoConfig }` where `pomoConfig` is captured by **reference identity** on `pomoNode.state.config`. Config edits already produce a new node array (immutable updates), so reference identity suffices.
3. For each task placement:
   - If `kind === 'event'`: cursor advances by `plannedMin`. No breakdown call.
   - If `kind === 'focus'`: compute `effectiveMin` via `breakdownPomoTime(plannedMin - secondsAccumulated/60, pomoSessionsCompleted, cfg)`; advance cursor by `effectiveMin`. The block's `endISO` uses the same `effectiveMin`. (Past immutability — already-completed sessions do not appear in the breakdown.)
4. `scheduledDurationMin` semantics under `kind: 'focus'`: **work-time override**. When set, the helper is called with `remainingMin = scheduledDurationMin - secondsAccumulated/60` instead of `plannedMin - ...`. Effective block height = work + breaks. Under `kind: 'event'`, `scheduledDurationMin` overrides plannedMin directly with no breaks. This is documented in the selector JSDoc.

Expose the per-placement breakdown to renderers. Extend `ScheduledTaskPlacement`:

```ts
export interface ScheduledTaskPlacement {
  // ...existing...
  kind: TaskKind;                          // mirror of task.kind for convenience
  breakdown: PomoBreakdown | null;         // null iff kind === 'event'
}
```

Renderers (WeekView, ClockNode) read `breakdown` directly — they MUST NOT recompute it. This is enforced by code review, not type system.

#### 5. UX gates on TaskNode

- `kind === 'focus'`: pip column rendered, START/PAUSE rendered, double-click loads into Pomo (existing behaviour at TaskNode/index.tsx:405-411).
- `kind === 'event'`: pip column hidden, START/PAUSE hidden, double-click on card surface is a no-op (no toast).
- A bread/tomato icon at the card's top-right toggles `kind` via a new command `task.toggleKind` dispatched to commandDispatch. The icon is the **only** kind-mutation gesture. Double-click remains a pure view gesture.
- The toggle button MUST be a real `<button>` (or `role="button"` with `tabIndex={0}` and Space/Enter handlers). No raw `<div onClick>`.
- Toggling `'focus' → 'event'`: if the task is the active pomo task, dispatcher calls `pomoCancel` first (clean handoff). If the task has `pomoSessionsCompleted > 0`, those fields are preserved (do not zero them) — toggling back to `'focus'` resumes from the same checkpoint.

#### 6. Calendar visualisation (WeekView)

Single block per scheduled task. Sub-regions:
- **Work region** (top): height proportional to `breakdown.workMin`, current tone-coloured background.
- **Break region** (bottom tail): height proportional to `breakdown.breakMin`, background `var(--paper-3)` with a 1px tone-coloured top border (visual: "this slot is reserved by this task but is not work").

Hide the tail when `breakdown.breakMin === 0` (1-session task: no DOM node, no border). Zero-height with border is forbidden — it produces a visible 1px hairline.

For `kind === 'event'`: no work/break decomposition, single solid block of height `plannedMin` (or `scheduledDurationMin` if set).

#### 7. Clock visualisation (ClockNode)

Replace the single-arc-per-task render at ClockNode/index.tsx:343-363 with N sub-arcs derived from `placement.breakdown.segments`. Work segments use the task tone (existing `TONE_VAR[t.tone]`). Break segments use `var(--ink-3)` (single neutral, no per-task tint — per-task tint on breaks would imply the break "belongs" to that task's work, which is semantically wrong).

For `kind === 'event'`: single solid arc as today, task tone.

Active-task highlight, ended-task dimming, and the "now notch" remain unchanged — they apply to the full task span, not per-segment.

#### 8. Edge cases (binding)

- 1-session focus task (`plannedMin ≤ sessionMin`): one work segment, no break. Calendar tail not rendered (no DOM). Clock: single arc.
- `done === true`: selector does not currently filter on `done`. This decision **does not change that.** Done tasks still appear on the calendar/clock with their breakdown.
- Task with `pomoSessionsCompleted > 0` still scheduled: `breakdownPomoTime` is called with the **remaining** minutes and the **completed** session count. The breakdown reflects what is still to come; past sessions are never re-drawn. Calendar/clock show the *plan from now forward*, not history.
- PomoConfig edited while tasks are scheduled: cache key changes (pomoConfig reference identity), selector recomputes all placements. In-flight FSM session retains its locked `durationMin` (Decision 9).
- `kind === 'event'` with `plannedMin > sessionMin`: nothing special. Plain block.

#### 9. PR phasing (binding)

- **PR-A:** Decision 28 §1 (data model + migration) + §5 (UX gates + icon toggle + `task.toggleKind`). No scheduling change. Safe, ships first.
- **PR-B:** Decision 28 §2 + §3 + §4 + §6 + §7 in one PR. Splitting §4 (longer blocks, no new viz) from §6+§7 (the viz) lands as a visible regression — calendar blocks silently grow with no explanation. They merge together or not at all.

#### 10. Test invariants (required)

1. Parity test (§2): N iterations of `pomoComplete` produce the same `(kind, min)` sequence as `breakdownPomoTime`.
2. Table-driven `breakdownPomoTime` test: empty, 1-session, mid-session resume, exact `longBreakEvery` boundary, longBreakEvery=1 (every break is long), `remainingMin <= 0`.
3. Schedule selector test: same chain rendered once with all-focus and once with all-event tasks; effective lengths differ by the expected break overhead.
4. Migration test: pre-Decision-28 `board.json` loads with all tasks `kind: 'focus'`.
5. UX test: `kind === 'event'` task — double-click on body fires no command; toggle icon dispatches `task.toggleKind`.
6. Toggle handoff test: toggling active pomo task `'focus' → 'event'` cancels the FSM; `pomoSessionsCompleted` is preserved.

### Consequences

**Enables:**
- Honest wall-clock visualisation: a 75-min focus task occupies 85 minutes on the calendar (with `25/5/15/4`), so the next task starts where it actually starts.
- Calendar-only blocks ("go to university") without a pomo timer fiction.
- A single source for the long-break and clamp rules — future tweaks (e.g. configurable mid-session break skipping) touch one file.
- Future `kind` values (`'habit'`, `'milestone'`) without re-migration.

**Forecloses:**
- Per-task PomoConfig overrides. Out of scope for this decision; if needed later, add an optional `pomoConfigOverride?: Partial<PomoConfig>` on TaskState and thread it through the helper signature.
- A second "kind-mutation" gesture. Only the corner icon toggles `kind`; double-click is sacrosanct as the view gesture.

**Rejected alternatives:**
- `pomoEnabled: boolean` — closes the door on `'habit'`/`'milestone'`. String union costs nothing.
- Tail viz as inline alternation (work/break/work/break stripes) — visually noisy at week-view density. Tail wins on clarity.
- Per-task-tinted break colour on the clock — implies the break belongs to the task's "work" semantic. Neutral `--ink-3` wins.
- Splitting PR-B into "selector first, viz later" — produces a visible regression in the middle PR.

### Files affected

- New: `src/renderer/components/nodes/PomoNode/pomoRules.ts` (predicates).
- New: `src/renderer/store/pomoSchedule.ts` (helper).
- Modified: `src/renderer/components/nodes/TaskNode/types.ts` (+`kind`).
- Modified: `src/main/persistence/board.ts` (migration default).
- Modified: `src/renderer/components/nodes/PomoNode/commands.ts` (use predicate in `pomoComplete`).
- Modified: `src/renderer/components/Canvas/commandDispatch.ts` (use `computeCurrentSessionMin` in `loadTaskIntoPomo`; new `task.toggleKind` command).
- Modified: `src/renderer/store/scheduleSelector.ts` (pomo config read, break-aware walk, breakdown in placement).
- Modified: `src/renderer/components/nodes/TaskNode/index.tsx` (icon toggle, gate START/pips/dblclick).
- Modified: `src/renderer/components/nodes/CalendarNode/WeekView.tsx` (tail sub-region).
- Modified: `src/renderer/components/nodes/ClockNode/index.tsx` (sub-arc render).

---

## Decision 29 — CLI extension surface: kind toggle, notes, habit lifecycle, frames, analytics, log (2026-05-17)

**Date:** 2026-05-17
**Status:** Accepted
**Author:** architect

### Context

Core philosophy: every UI action must be reachable from the `krnl` CLI so the in-app terminal and Claude can drive the canvas headlessly. An audit identified gaps: Decision 28 added `task.kind` and `task.note` with no CLI route; Decision 14 added habit rename/icon/note/schedule/pin with only color/done/streak/remove exposed; FrameNode shipped without any CLI; AnalyticsNode and the EventLog ring buffer have no CLI read surface. The plan submitted by pm-docs/inference proposed ~25 new subcommands across 8 groups plus inference-side docs.

This decision pins the contract before backend-dev writes any code. The biggest unresolved questions in the proposal were (a) `PomoConfig` scope (board vs task), (b) where new commands run when no renderer is attached, (c) whether `habit pin` duplicates renderer logic or routes through it, and (d) how strictly the weekly-schedule csv is parsed.

### Decision

Accept the proposal with five binding modifications and one rejection. Document the renderer-attached vs headless dispatch rule so backend-dev does not pick a path silently. Sequence the docs rewrite after the commands ship — not before.

### Contract

#### 1. Dispatch rule (binding for every new command)

CLI commands that mutate state route through the renderer's `cli:dispatch` IPC channel when a renderer is attached. Only the renderer path emits to the EventLog ring buffer and triggers the canvas re-render. When no renderer is attached, mutations fall back to the file-layer write path (`loadBoardFrom` → mutate → `saveBoardTo`) and **do not** emit EventLog entries (the buffer is in-renderer memory). Help text for renderer-only commands states "requires open renderer (exit 2)" explicitly.

Per-group renderer requirement:
- **Renderer-required (exit 2 if detached):** `habit pin`, `habit unpin`, `log tail`, `log stats`, `theme show` (read), plus every existing renderer-coupled command (`viewport`, `undo`, `redo`, `theme set`).
- **Both paths supported:** `task kind`, `task note`, `habit rename|icon|note|schedule|unschedule|archive|show`, `frame add|label|resize|tint|list|contents`, `pomo config`, `analytics show|totals|streaks`.

Pure read commands (`analytics`, `theme show`, `frame list`, `frame contents`, `habit show`) work file-only.

#### 2. PomoConfig is board-scoped (REJECT `task pomo-config`)

`PomoConfig` lives on the mother PomoNode (`{sessionMin, shortBreakMin, longBreakMin, longBreakEvery, face}`). It is **never** per-task. The proposed `krnl task pomo-config` is mis-scoped — REJECT.

Replacement command shape:
```
krnl pomo config [--session N] [--short N] [--long N] [--every N] [--face ascii|lcd|blocks|vapor]
```
Resolves the single mother PomoNode by `kind === 'pomo' && isMother === true`. Per-task duration override stays as the existing `task duration <id> <min>` (writes `plannedMin`, Decision 22).

#### 3. Task kind + note (NEW)

```
krnl task kind <ref> <focus|event>
krnl task note <ref> "<text>"
krnl task note <ref> --clear
```

Dispatch: routes `task.toggleKind` (already in `EventKind` union) and `task.setNote` through commandDispatch when renderer is attached. Headless path mutates `node.state.kind` / `node.state.note` directly. Empty-trimmed note drops the field (mirrors `habitSetNote` semantics). `task kind` MUST cancel an active pomo when toggling `'focus' → 'event'` on the active task (Decision 28 §5 binding) — backend-dev calls `pomoCancel` first when the renderer path is unavailable; if file-only, the command refuses with exit 1 ("cannot toggle kind on active pomo task — open the app or stop pomo first") rather than silently corrupting FSM state.

#### 4. Habit lifecycle (NEW — wires existing pure handlers)

```
krnl habit rename <ref> "<new>"
krnl habit icon <ref> <icon>
krnl habit icon <ref> --clear
krnl habit note <ref> "<text>"
krnl habit note <ref> --clear
krnl habit schedule <ref> --daily   --at HH:MM [--duration N]
krnl habit schedule <ref> --weekly  --days <csv> --at HH:MM [--duration N]
krnl habit schedule <ref> --weekdays --at HH:MM [--duration N]
krnl habit unschedule <ref>
krnl habit archive <ref>
krnl habit show <ref> [--json]
krnl habit pin <ref>                   # requires renderer (exit 2)
krnl habit unpin <ref>                 # requires renderer (exit 2)
```

`<ref>` accepts: exact id, ≥4-char id prefix, or exact-name (case-insensitive). Same as existing `resolveHabit` in `src/sys/commands/habit.ts`.

Schedule csv parsing (HIGH-RISK — binding):
- `--weekly` REQUIRES `--days` as a comma-separated list of ISO 1–7 integers (1=Mon … 7=Sun). String day names ("mon", "monday") are REJECTED with usage message + exit 1.
- Tokens MUST match `/^[1-7]$/`. "0", "8", "1,", trailing commas, whitespace tokens — all rejected up front in the parser.
- Duplicates are accepted by the CLI (the pure `habitSetSchedule` dedupes + sorts).
- Empty after dedupe == unschedule (already handled by pure handler).
- `--at HH:MM` is validated against `TIME_OF_DAY_RE` from `HabitNode/types.ts` BEFORE entering the pure handler. CLI exits 1 with the offending value if it fails. Note the format collision: `task schedule --at YYYY-MM-DDTHH:MM` and `habit schedule --at HH:MM` use the same flag with different formats. Help text for each MUST state the expected format explicitly.

`habit pin` and `habit unpin` are renderer-coupled (exit 2 if detached). Pin dispatches `habit.spawnLane` (existing handler at `commandDispatch.ts:1085`). Unpin removes the single `habit.lane` node whose `state.habitId === resolved.habit.id` (dedup invariant already enforced by `spawnLane`). If zero matches, exit 1 "habit not pinned". If multiple match (should be impossible), remove all and warn.

#### 5. Frame CRUD (NEW)

```
krnl frame add [--label "..."] [--at x,y] [--w N] [--h N] [--tint cyan|spine|rust|plum|neutral] [--near <ref>]
krnl frame label <ref> "<text>"
krnl frame resize <ref> --w N --h N
krnl frame tint <ref> <tint>
krnl frame list [--json]
krnl frame contents <ref> [--json]
```

Headless creation is permitted: FrameNode is pure data with `defaultFrameState()` / `defaultFrameConfig()`. Default placement when neither `--at` nor `--near` is given: viewport center if known (read from `settings.viewport`), else `(0, 0)`. Defaults: `w=360, h=240, tint='neutral', label=''`.

**`--near <ref>` for frame:** the frame is positioned such that the referenced node's center lies inside the frame bounds (frame's top-left = `srcCenter - (w/2, h/2)`). Additionally, `state.childIds` is seeded with `[sourceId]` at creation so the grouping is deterministic regardless of subsequent renderer-side spatial recomputation. This is the **only** create-time seeding of `childIds`; subsequent drift is handled by the renderer's existing center-containment recompute.

**`--near <ref>` for `text add` / `image add`:** place new node at `srcX + srcW + 24, srcY`. No special grouping behavior — these are not frame-aware.

`frame contents <ref>` reads `state.childIds` (the persisted soft-group). It does NOT recompute spatial containment; that is the renderer's job. Commits this as the contract: **read commands read state, never re-derive geometry**.

#### 6. Analytics + log reads (NEW)

```
krnl analytics show   [--view overview|calendar|patterns|sources] [--range 7|30|90|365] [--metric taskCount|habitCount|focusMin|sessions] [--json]
krnl analytics totals [--range N] [--json]
krnl analytics streaks [--json]
krnl log tail   [--limit N] [--json]      # renderer-only, exit 2 if detached
krnl log stats  [--json]                  # renderer-only, exit 2 if detached
```

Analytics dispatch: call `buildAnalytics(board)` from `src/renderer/analytics/engine.ts` directly. Engine is pure (`useAnalytics` is just a `useMemo` wrapper) so the CLI imports `buildAnalytics` + `registerBuiltinSources` and runs the same code path file-only. No React context dependency exists in `engine.ts` — confirmed.

`log tail` and `log stats` MUST be renderer-coupled. The EventLog (`EVENT_LOG_MAX = 200`) is an in-renderer ring buffer; it does not persist. Help text MUST state: "Reads in-memory ring buffer (200 entries max, cleared on reload)." Otherwise AI agents will trust stale-feeling data after restart.

#### 7. `theme show` (NEW)

```
krnl theme show [--json]
```
Read-only from `settings.theme`. Headless-capable.

#### 8. REJECT `krnl node kind <ref>`

Redundant. `krnl node read <ref> --json | jq .kind` already covers this. Rejecting prevents one-trick command bloat in the registry.

#### 9. Event emission map

CLI mutations that flow through the renderer dispatch path automatically emit the existing EventKind entry. Headless mutations do not emit. Required emissions when renderer is attached:

| Command            | EventKind                              |
| ------------------ | -------------------------------------- |
| `task kind`        | `task.toggleKind` (exists)             |
| `task note`        | (no kind yet — do not invent one)      |
| `habit rename|icon|note` | (no kind yet — do not invent one) |
| `habit schedule|unschedule` | (no kind yet — do not invent)   |
| `habit archive`    | `habit.deleted` (existing — re-used)   |
| `habit pin|unpin`  | `node.added` / `node.removed`          |
| `frame add`        | `frame.created` (exists)               |
| `frame resize`     | `frame.resized` (exists)               |
| `pomo config`      | `sys.cmd`                              |

Backend-dev does NOT add new EventKind values in this decision. If telemetry needs them later, that is a separate decision (extending the union touches analytics).

#### 10. Parser conventions (binding)

- `<ref>` is always the first positional after the subcommand, before any flags. Matches existing convention (`task schedule <ref> --at ...`).
- Habit refs accept `id|name`. Task refs accept `id|text-prefix`. This asymmetry is documented in CLAUDE.md, not "fixed" — the resolvers already differ.
- All new commands MUST add entries to `src/shared/cli/commandRegistry.ts` AND a parser case in `src/sys/parser.ts` AND a `SysCommand` union member. TNF8 (no hand-maintained HELP_TEXT) remains the rule.

#### 11. Docs sequencing (binding for pm-docs)

`claude/CLAUDE.md` and `claude/skills/*.md` are NOT updated in the same PR as the implementation. Sequence:
1. This decision (Decision 29) — done.
2. Backend-dev implements: parser + SysCommand union + registry entries + dispatch handlers + headless fallbacks + tests.
3. Tester verifies via `krnl help` + integration tests against an attached renderer + detached file-only mode.
4. pm-docs rewrites CLAUDE.md and authors new skill files referencing ONLY commands that shipped.

Documenting unbuilt commands is how AI agents learn to hallucinate them. The gate order is non-negotiable.

### Consequences

**Enables:**
- Every Decision 28 (task kind/note) and Decision 14 (habit lifecycle) feature becomes headless-drivable.
- Frames join the CLI surface; AI can spatially group nodes without a renderer.
- Analytics + EventLog reads close the "I don't know what the user just did" feedback gap for AI.
- A single, written rule for renderer-attached vs file-only dispatch — no silent path forks.

**Forecloses:**
- Per-task PomoConfig override via CLI. (Stays foreclosed by Decision 28 §1.)
- String day names in `--weekly --days`. ISO-1-7 only.
- Read commands re-deriving geometry. `frame contents` reads persisted `childIds`; never recomputes.
- New `EventKind` values in this slice.

**Rejected alternatives:**
- `krnl task pomo-config` — wrong scope (PomoConfig is board-scoped).
- `krnl node kind` — redundant with `node read --json`.
- Headless `habit pin` — would duplicate `commandDispatch.ts:1085` logic and drift; renderer-only keeps spawnLane single-sourced.
- Mixing the docs rewrite into the implementation PR — docs of unbuilt commands cause hallucination.

### Files affected (for backend-dev)

- Modified: `src/sys/parser.ts` (SysCommand union + parse cases for `task kind|note`, `habit rename|icon|note|schedule|unschedule|archive|show|pin|unpin`, `frame add|label|resize|tint|list|contents`, `pomo config`, `analytics show|totals|streaks`, `log tail|stats`, `theme show`, `text add --near`, `image add --near`).
- Modified: `src/shared/cli/commandRegistry.ts` (registry entries for every new command; remove `task pomo-config` if it was added prematurely).
- Modified: `src/sys/SysFacade.ts` (dispatch cases routing renderer vs file paths).
- Modified: `src/sys/commands/habit.ts` (new file-path handlers + renderer-path `cli:dispatch` calls).
- New: `src/sys/commands/task.ts` additions (kind/note handlers).
- New: `src/sys/commands/frame.ts` (file-path frame CRUD).
- New: `src/sys/commands/pomo.ts` additions (`config` handler).
- New: `src/sys/commands/analytics.ts` (calls `buildAnalytics`).
- New: `src/sys/commands/log.ts` (renderer-coupled tail/stats).
- New: `src/sys/commands/theme.ts` (read).
- Modified: `src/renderer/components/Canvas/commandDispatch.ts` (new `cli:dispatch` cases for `task.setNote`, `habit.unpinLane`).

---

---

## Decision 30 — Chains stay sequential: anchors are earliest-start constraints (#168) (2026-11-01)

> **Superseded by Decision 63 (2026-11-22):** connections between cards are only drawn. A task is placed only at its own time; chains no longer place, push, unschedule, group or hold tasks. The rule below is kept only to give chain-placed tasks their time as their own, once, when a board opens (`src/renderer/store/chainTimes.ts`).

**Status:** Accepted (maintainer choice, 2026-11-01). Amends Decision 27 / ADR 0005 and ADR 0003 §3.7.

**Problem (#168):** Lengthening task 1 in a chain made blocks overlap and render side by side. Two rules caused it:
1. The cursor for the next task advanced by `plannedMin`, while the block was drawn with the `scheduledDurationMin` override. A resized block therefore overlapped its successor.
2. Every task dropped on the calendar became an absolute fixpoint. Making task 1 longer never moved an anchored task 2.

**Decision:**
- An event task's cursor advance equals its drawn block length (`scheduledDurationMin` on an anchor, otherwise `plannedMin`). The successor starts where the block ends.
- Within a chain, an anchor (`scheduledFor`) is an **earliest-start constraint**. If the previous task ends after the anchor's time, the anchor and everything after it are pushed to that end. An anchor placed later than the predecessor's end keeps its own time, so gaps are allowed. This applies to anchored parallel branches too.
- `task duration` (UI and CLI) also writes `plannedMin` (and `scheduledDurationMin` when anchored), so editing the duration resizes the block.
- `task.next` edges that would close a loop are refused (canvas connect, `task chain`, `edge add`). A looped chain has no start task and disappeared from Calendar and Clock.

**Consequences:** A "backwards-in-time" anchor (Decision 27 test 15) no longer renders before its predecessor. It is pushed after it. The stored `scheduledFor` is not rewritten, so removing the predecessor restores the original time.

**Amendment (2026-11-18, UX review):** a **done** anchor is history and is never pushed: it renders at its own `scheduledFor`, and the chain after it continues from the later of its end and the cursor. Without this, moving an unfinished head forward (Welcome back "Today", a calendar drag) dragged its finished successors onto today and tomorrow.

---

## Decision 31 — Plan vs reality: the pomo tags, never plans (retires Decision 22 per-task accounting) (2026-11-01)

**Status:** Accepted (maintainer, 2026-11-01). Completes #180. Supersedes Decision 22 §5/F13 and Decision 22.1/22.2 per-task checkpoints.

**Problem:** After #180 every task is an event, but the dispatcher still treated the pomo as a planner:
- "Start pomo" on a task cancelled the running session, then returned early because the task was an event, so the session was simply lost.
- The session length came from the task's estimate.
- Time was credited onto the task (`secondsAccumulated`) only on some buttons, and checkpoints were juggled per task.

**Decision:**
- Three layers: estimate (`plannedMin`), plan (calendar block) and reality (pomo spans). See docs/06-requirements/time-model.md.
- The pomo's only link to tasks is a tag: `activeTaskId` on the live span, `taskId` on recorded spans. Tags can be changed at any time and retagged later.
- Tracked time per task = the sum of tagged work spans. It is derived, never stored.
- "Overrun" means tracked > planned. A block whose planned time passed while the task is still open is "missed".
- Task completion is always an explicit user action.

**Consequences:**
- The legacy per-task fields stay on old boards but are no longer written.
- Tests encoding the planner model were removed.
- Analytics gains "Plan vs actual" (docs/06-requirements/analytics-plan-vs-actual.md).

---

## Decision 32 — Analytics is the seventh fixed mother (2026-11-02)

**Status:** Accepted

### Context
Analytics (#134) was a free-floating child spawned with `A` or the Dock chart button. In Station mode it had no home: it floated inside the embedded canvas, which made it fight with tasks and frames.

### Decision
- Analytics becomes a mother: `mother-analytics`, kind `analytics`, new `StationSlot` value `'bottom-right-pre'`. `MOTHER_TOTAL` is now 7. Seed position is x 1960, right of the terminal.
- **Station mode:** its own panel in the bottom row beside the terminal (Canvas | Term | Analytics | Clock). Visibility is `config.stationHidden`, default shown; it swaps like any mother. (A first draft put it in place of the canvas; the maintainer asked for its own panel beside the terminal.)
- **Canvas mode:** a normal fixed window in the mother row.
- Hosting changes, not the dashboard: `AnalyticsNode/AnalyticsMother.tsx` wraps the existing `AnalyticsNode` in `MotherFrame`.
- Migration `migrateAddAnalyticsMother` injects the mother, adopts the first child's view state, and removes children and their edges.
- CLI: `analytics open | close | toggle`.

### Consequences
- Tests and docs that assumed 6 mothers now say 7.
- The Dock `A` button no longer creates or deletes nodes.

Requirements: [analytics-window.md](../06-requirements/analytics-window.md).



## Decision 33 — Multiple canvases for free content; mother data stays shared (2026-11-02)

**Status:** Accepted

### Context
The user wants several canvases for free-form content (images, drawings, text, media, frames). The mother nodes carry the real data: tasks, pomo history, habits and the completion ledger. Analytics reads that data, so it must never split or duplicate per canvas.

### Decision
- **One `board.json`.** The board gets `canvases: {id, name}[]` and `activeCanvasId`. Free nodes and pen strokes get a `canvasId`.
- **Shared vs free.** Mothers (`isMother`) and the mother-data kinds `todo.task`, `habit.lane`, `habit.day` and `pomo.session` are *shared*. They carry no `canvasId` and show on every canvas. Every other node is *free* and belongs to exactly one canvas. `completions` and pomo `history` are board-level, so they are untouched by canvases.
- **Visibility.** The canvas renders shared nodes, plus the free nodes and strokes of the active canvas. An edge renders only when both of its ends are visible. Store selectors and analytics keep reading all of `board.nodes`. The filter lives only in `CanvasFlow` and the pen eraser.
- **Migration** (`migrateCanvases`, every load, idempotent):
  - A board with no canvas list gets `canvas-main` / "Main".
  - A free node or stroke with a missing or unknown `canvasId` goes to the active canvas. Legacy content therefore lands on Main, and nodes the sys CLI pushes land where the user is.
  - A stray `canvasId` on a shared node is removed.
- **Store.**
  - `addNode` / `addStroke` always stamp the active canvas, which also covers pasted copies.
  - `addCanvas`, `renameCanvas` and `deleteCanvas` are undoable. `switchCanvas` is navigation, with no history entry.
  - Undo and redo keep the canvas you are on.
- **Delete** removes the canvas, its free nodes, its strokes, and any edge touching a removed node. Shared nodes are never removed. The last canvas cannot be deleted.
- **One implementation:** `src/shared/canvas.ts` is used by the migration, the store and the CLI.
- **CLI:** `canvas list | add | switch | rename | delete`. `draw clear` and the pen "Clear all" clear the active canvas only.
- **UI:** the top-bar breadcrumb ends in a canvas chip. It opens a `Popover` with the canvas list, inline rename, an in-popover delete confirm, and "+ New canvas".

### Consequences
- Viewports are not stored per canvas. Switching keeps the camera where it is.
- `node list` and other CLI listings show nodes from all canvases.

Requirements: [canvases.md](../06-requirements/canvases.md).
---

## Decision 34 — Concurrent writers: merge stale saves, one instance per data folder (2026-11-03)

### Context
The renderer saves the whole board, and the sys CLI (or the AI in the terminal) writes `board.json` directly. Until now a renderer save made from a board older than the file was refused and the renderer reloaded, so the user's edit survived only as an undo step. A transient read error (antivirus / OneDrive lock) was treated like corruption: the loader returned the seed and the next save wrote it over the real board. Two app instances on one board each had their own lost-update guard and kept reverting each other.

### Decision
- **Merge, don't refuse.** `board:save` remembers the board the renderer's next save is derived from. When the file changed since, main three-way merges (`src/shared/boardMerge.ts`) the save with the file on that base, writes the result and makes the renderer reload it. The merge recurses: objects merge field by field, arrays of items with an `id` / `taskId` (nodes, edges, strokes, canvases, completions, and inside a node's state the Todo rows, pomo spans, habits) merge item by item. A side that left a value as it was in base takes the other side's value. When both changed the very same value, **the file wins**: the CLI already reported success, and the user's version stays one undo step away (`reloadBoard` keeps it). Saves sent before the renderer reloaded merge against the renderer's own last save.
- **Never seed over an unreadable file.** Reads retry briefly on lock errors, then throw `BoardUnreadableError`. Only an unparseable file whose backup copy succeeded falls back to the seed. The renderer shows "board not loaded — Try again". Failed writes throw instead of being logged and swallowed; temp files are unique per writer.
- **One app instance per user-data folder** (`app.requestSingleInstanceLock()`); a second launch focuses the running window. `scripts/dev.mjs` gives each worktree its own folder, so worktrees still run side by side.

### Also recorded here
- **Time-model F2 overrides Decision 22's `secondsAccumulated` commit.** Finishing or deleting the task the pomo is on stops the pomo with `pomoStop` (the real span length, a break as a break) and writes nothing onto the task; tracked time is derived from the pomo history.
- **Decision 10, `maxVisible`:** the cap now trims done rows only. Open rows are never hidden (the list pages its rows).

---

## Decision 35 — Durable time log beside the board (2026-11-05)

**Status:** Accepted (maintainer, 2026-11-05). Issue #207. Requirements: docs/06-requirements/time-log.md. Builds on Decision 31.

### Context
Decision 31 made recorded pomo spans the only source of "time spent", and that rule stays (the maintainer confirmed it: the plan is what you intended, recorded time is what happened; scheduling is optional). But everything lives in `board.json` as *current state*: moving a plan overwrites it, deleting a task drops its plan, the completion ledger keeps one record per task, and nothing records corrections. Looking back over a month needs history, and `board.json` (saved whole, merged by Decision 34) is the wrong place to grow it forever.

### Decision
- **An append-only time log per month**: `<boardDir>/timelog/YYYY-MM.jsonl`, owned by main. Entries are events (`span.closed/edited/retagged/deleted`, `plan.set/cleared`, `task.created/renamed/completed/reopened`) with a text/tag snapshot. Lines are never rewritten; a correction is a new line.
- **The board stays the working set.** Pomo `history`, task plans and the completion ledger keep working exactly as today (Decision 31/34 unchanged). The log is written *beside* every mutation (renderer through IPC `timelog:append`, CLI in-process) and is what month views read. A failed append never blocks the user action.
- **Backfill once** from the board (marker file), so existing users start with their history.
- **Reads fold the log** into per-day summaries (spans with edits/retags/deletes, split at local midnight). Time per tag is booked on the days worked.
- **Sessions are never auto-stopped.** The user corrects where they really stopped (span start/end edit; "stop at" for a running session); corrections are logged.

### Consequences
- A second store means two writers per action; tests assert both for each mutation path (F3).
- Trimming old pomo history from `board.json` is possible later once every reader uses the log; not part of this decision.
- Each worktree's data folder has its own `timelog/` (scripts/dev.mjs isolation unchanged).

---

## Decision 36 — Updates ship through GitHub Releases; the app updates itself (2026-11-05)

**Status:** Accepted (maintainer, 2026-11-05). Requirements: docs/06-requirements/app-updates.md. Release process: docs/releases/RELEASING.md.

### Context
Every new version meant: open GitHub, download the installer, uninstall, reinstall. The release workflow already built on a `v*` tag, but its Windows job had been failing since the `windows-latest` runner moved to Visual Studio 2026 (node-gyp in `@electron/rebuild` rejects VS "18" while rebuilding node-pty), so installers were built by hand and v0.10.0 was re-released three times under the same version. Assets uploaded through `softprops/action-gh-release` also lost their spaces (`KRNL0 Setup 0.10.0.exe` → `KRNL0.Setup.0.10.0.exe`), which would break any update metadata that names the file.

### Decision
- **GitHub Releases is the update server.** `electron-builder.json` gets a `publish: github` block, so every build writes `app-update.yml` into the app and `latest.yml` / `latest-mac.yml` next to the installers. The workflow uploads those files with the installers and blockmaps. Artifact names have no spaces (`KRNL0-Setup-<v>.exe`, `KRNL0-<v>-<arch>.dmg|zip`).
- **Windows auto-installs** with `electron-updater` (NSIS): check → background download (differential via blockmap, sha512-verified) → "Restart to update"; otherwise installs on quit. No code signing is required for this; a certificate later only removes the SmartScreen prompt on first install.
- **macOS and Linux notify only.** Squirrel.Mac refuses to install an update into an app without an Apple Developer ID signature (ad-hoc signing is not enough), so those builds read GitHub's `releases/latest` API, compare SemVer, and open the release page. Switching macOS to full auto-update later = Apple Developer account + notarisation secrets + swapping the backend; the state machine and UI stay as they are.
- **One state machine in main** (`UpdateService`) with a pluggable backend (`auto` / `notify`). Main pushes the state to the window over `update:state`; the window pulls it on mount. The CLI (`krnl update …`) uses the same service through a port injected into `SysFacade`.
- **Publishing is the switch.** CI creates a *draft* release; `electron-updater` and `releases/latest` ignore drafts, so nobody is offered a build until the maintainer clicks Publish.
- **A version is never reused.** A tag must equal `package.json`'s version (CI fails otherwise). Re-releasing under the same number would never reach installed apps, because they compare versions, not files.
- **CI pins `windows-2022`** (Visual Studio 2022) until node-gyp supports VS 2026.
- **Off in development and isolated worktrees** (`app.isPackaged`, `KRNL0_USER_DATA`), so a dev build never downloads or installs anything (AGENTS.md rule 10).

### Consequences
- Users on v0.10.0 have no updater; they install the first updater-enabled version by hand once.
- Every release is a version bump: patch (`0.10.x`) for fixes, minor (`0.x.0`) for feature releases (RELEASING.md).
- A newer app must keep opening an older `board.json`; the board migrations already guarantee that and stay mandatory for every schema change.
- The update can't be proven end to end until two updater-enabled releases are published.

---

## Decision 37 — A floating "pocket" Pomo window, a view of the node, never a second timer (2026-11-06)

**Status:** Accepted (maintainer, 2026-11-06). Requirements: docs/06-requirements/pocket-timer.md.

### Context
Minimising KRNL0 hides the running timer. Users wanted the Pomo node visible over other apps, in both of its modes (Pomodoro and Observe). Electron can show a second, always-on-top window; the risk is a second copy of the timer logic and a second writer of `board.json`.

### Decision
- **A second `BrowserWindow`, same bundle.** Main opens a frameless, non-resizable, `alwaysOnTop('floating')`, `skipTaskbar` window that loads the renderer with `?pocket=1`. `index.tsx` mounts `PocketApp` for that URL instead of `App`, and skips everything that loads, saves or logs the board.
- **Snapshot in, commands out.** The main window's renderer sends a snapshot of the Pomo mother (state, config, tag colours, face, theme, easy, away) over `pocket:state`; main keeps the last one and forwards it. Pocket buttons send `pocket:command`; main accepts only `pomo.start|pause|resume|break|stop|discard|extend` and relays them to the main window, which runs them through `makeCommandHandler(pomoMotherId)` — the node's own path.
- **One derivation.** Live work time, remaining time, break time, the done prompt, today's cycle count and the control set per mode/status move into `PomoNode/derive.ts`, used by the node and the pocket.
- **Time is computed in the pocket** from the snapshot's timestamps, so it stays exact while the minimised main window is throttled. The main window keeps default background throttling: its board save and done notification may lag by up to a minute while minimised, which is acceptable for a save that is already debounced and a prompt the pocket shows on time.
- **Main window is explicit.** `src/main/mainWindow.ts` holds the main window; CLI dispatch, second-instance focus, `activate`, window-size queries and update broadcasts use it instead of `getAllWindows()[0]` / the focused window. Closing it closes the pocket.
- **Preferences outside the board** in `userData/pocket.json` (`enabled`, `x`, `y`, `collapsed`), per worktree in dev.
- **CLI** `krnl mini status|show|hide|on|off` through a `PocketPort` injected into `SysFacade`, like the updater.

### Consequences
- The pocket can never write the board or disagree with the node about time or controls.
- The Observe "what was this?" tagger and the menu bar / taskbar extras are follow-ups; the node still asks when KRNL0 is opened.

## Decision 38 — Launch experience: app state outside the board, a backup before every new version (2026-11-06)

**Status:** Accepted (maintainer, 2026-11-06). Requirements: docs/06-requirements/launch-experience.md.

### Context
The splash, What's new, the patch notice, Welcome back and milestone cards all need to know things about the *app* across launches: which version last opened this board, when KRNL0 was last used, which release notes were read, whether celebrations are on. None of it is board data. Separately, Windows now installs updates silently on quit (Decision 36), so a bad migration would reach every user with no copy of their board from before it ran.

### Decision
- **`userData/app-state.json`, owned by main** (`src/main/appState.ts`, pure rules in `src/shared/appState.ts`): `lastVersion`, `lastActiveAt`, `whatsNewSeen`, `celebrations`, `milestonesSeen`, `skippedVersion`. Not `localStorage`: the packaged renderer origin is `127.0.0.1:<random port>`, so origin storage is not guaranteed to survive a restart. Per worktree in dev (rule 10), like `pocket.json`.
- **Runs first.** `initAppState(boardDir)` is called at startup before the time-log backfill, the RPC handlers and the window, so the board is copied before any code path can load-and-save it. A changed version copies `board.json` to `<board dir>/backups/board-v<prev>-before-v<cur>.json` (never overwritten, newest 3 kept).
- **One read for the window.** `app:launch` returns `LaunchInfo` (version, previous version, update kind feature/patch/same/first-run/downgrade, backup file, backups, time away, system, prefs). The renderer asks once; prefs changes go through `app:prefs:set`, which only accepts the renderer-owned fields.
- **Last use** is written on main-window focus / blur, every 5 minutes while focused, and on quit — not on every board change.
- **Release notes are code** (`src/shared/whatsnew.ts`), keyed by major.minor; a feature release adds an entry in its release PR.
- **Outside links** (`app:open-external`) are limited to `https://github.com/theMindDeveloper/KRNL0…`.
- **Taskbar / menu bar** (`src/main/taskbar.ts`) are views of the same Pomo snapshot as the pocket (Decision 37), with the pure `systemTimerView`, and send only the node's control commands.
- **Previews** use `KRNL0_SIMULATE_UPDATE=feature|patch` and `KRNL0_SIMULATE_AWAY_DAYS=<n>`; they fake the launch info only.
- **CLI** `krnl whatsnew|feedback|catchup|share|app` through an `AppStatePort` injected into `SysFacade`; anything that opens a dialog goes to the window via `cliDispatch`.

### Consequences
- An update can always be rolled back by hand from `backups/`.
- Deleting `app-state.json` is harmless: the next launch treats the board as updated (one extra backup) and may show What's new again.
- Welcome back measures "away" from the last time the window was used, so a crash or a sleeping laptop with KRNL0 open still counts the days correctly from the last focus.

---

## Decision 39 — Routines: a repeating item you don't tick; habits may have no time (2026-11-08)

**Status:** Accepted (maintainer, 2026-11-08; node design "B · Two shelves" picked on the design canvas). Requirements: docs/06-requirements/routines.md. Issue: #217.

### Context
Only habits repeat, and a habit is always tickable and (ADR 0002) always timed. A class every Monday modelled as a habit gets a tick circle, a streak and reads "missed"; a habit like "No sugar" must invent an hour. People ask two questions of anything that repeats — *do I tick it?* and *is it at a time?* — and the model welded both answers together.

### Decision
- **One record, one editor.** A routine is a `Habit` with `kind: 'routine'` (absent = a habit). The Repeat editor's first control is the switch *Routine · it just happens / Habit · I tick it*. No new node, add row or object type; Todo stays one-off tasks.
- **Routines** always have days, a time and a length. They are never ticked, never "missed", never in streaks, repair prompts, Welcome back, milestones or habit analytics. Optional `endsOn` (YYYY-MM-DD, last day shown) ends one without deleting it; `exceptions: { date, skip?: true, at?: 'HH:MM' }[]` skips or moves one occurrence.
- **Habits** may repeat with no time: `schedule.timeOfDay` becomes optional for habits ("Any time"). An untimed habit is not drawn on the Calendar or the Clock dial; it is ticked in the Habit grid (and listed with today's items on the Clock).
- **Node:** two shelves — HABITS (the week grid, unchanged) above ROUTINES (one line each: icon, name, day letters, next/now/skipped or time range).
- **Calendar:** a routine is a soft band behind plans in its slot, every week, with its name and a repeat icon; a skipped occurrence is a dashed outline; a **Routines** layer switch sits beside Recorded and Habits. **Clock:** an outlined arc, no tick.
- **One guard:** `isRoutine(h)` (HabitNode/types.ts) — every consumer of habits that ticks, counts or flags checks it.
- **Data:** all new fields are optional and additive; board `schemaVersion` stays 2 (node state is not schema-validated field by field). Old boards load unchanged: every existing entry is a habit.
- **CLI** (rule 8): `krnl routine add|list|skip|move|end|restart`, `krnl habit kind <ref> routine|habit`, `krnl habit add` / `habit schedule` without `--at` = any time.

### Consequences
- Turning a habit into a routine (or back) is one switch and keeps its log.
- Ships in a minor release with its tour (AGENTS.md "Design and tutorial gates") and designed release notes.

---

## Decision 40 — Plans have one When and an optional Deadline; routines become repeating events on the Calendar (2026-11-08)

**Status:** Accepted (maintainer, 2026-11-08, after using the branch: "imagine yourself as someone using the app for the first time"). End design: canvas "KRNL0 launch designs", row "End design" (End-Plans, End-Calendar, End-Habits). Requirements: docs/06-requirements/plans-when-deadline.md. Issues: #219–#221. Supersedes the user-facing parts of Decision 39.

### Context
"Due" meant two things (a deadline from the row menu, and "on this day, no time" from quick add), so a plan could be "scheduled Sun 16:05, due Sat 21" with nothing saying which is which. There was no way to put a plan on a day with no time by hand, deadlines and plans looked the same on the Calendar, and routines (repeating events that are never ticked) lived in the Habits window next to things you tick, under a name that in English means a habit.

### Decision
- **A plan has one When**: a day + time (`task.scheduledFor`, a block in the hours) or a day at **any time** (`TodoItem.onDay`, the ANY TIME strip under the day names). Giving it a time clears `onDay`; moving a block into the strip unschedules it and sets `onDay`.
- **Deadline** is `TodoItem.dueOn` and means only that. Optional, drawn as a dashed flag mark on its day.
- **Migration** (on load, idempotent): an item with `dueOn` and no Calendar time had it as its day → `onDay = dueOn`, `dueOn` removed. An item with both keeps `dueOn` as its deadline.
- **Quick add**: a day alone ("fri", "15.11") → When, any time; "by / due / before / deadline <day>" → Deadline; "every …" → a hint, nothing read.
- **Habits window holds only habits** (things you tick). **Repeating events** (stored as before: `Habit` with `kind: 'routine'`) are created on the Calendar (drag on empty hours → Once / Repeats), managed from their band and the Calendar's Events list. The word "routine" leaves the UI; `krnl routine` stays and `krnl event` is added.
- Calendar shapes: timed plan = filled block; any-time plan = solid chip; deadline = dashed flag; timed habit = stadium with a ring; repeating event = hatched band.

### Consequences
- One editor (the When popover) replaces Edit time, Due date… and Reminder…; the Todo add flow has one step.
- Board data is additive (`onDay`) plus one load-time migration; schemaVersion unchanged.

---

## Decision 41 — The orb answers through the Claude CLI (2026-11-08)

**Status:** Accepted (maintainer, 2026-11-08: "when you go and ask anything, I want it to connect to the Claude CLI and take the output here as a text"). Requirements: docs/06-requirements/orb-ask.md. Issue: #224.

### Context
The orb's "ask anything" box answered with canned text (`submitMock`), and hold-Space-to-talk only animated the orb. The terminal already runs Claude Code inside the app's `claude/` folder (so it reads the in-app assistant instructions, `claude/CLAUDE.md`) with `krnl` on its PATH and the app's RPC credentials, so it can read and change the board.

### Decision
- A question typed in the orb runs **`claude -p`** in the main process, in the same folder and with the same environment as the terminal (`claude/`, `krnl` on PATH, RPC credentials). The answer streams back as text (`--output-format stream-json --include-partial-messages`) and is shown in the orb panel as it arrives.
- **Tools:** only `Bash(krnl:*)` is allowed: Claude can read and change the board through `krnl`, nothing else on the computer. Each `krnl` call shows as a quiet line ("krnl todo list") under the answer.
- **The prompt goes in on stdin**, never as a command-line argument (no quoting or shell-injection risk; on Windows `claude` is a `.cmd` and runs through the shell).
- **A conversation** continues with `--resume <session id>` until the user starts a new one (×). One question at a time; Stop cancels it. 3-minute limit.
- **Errors say what to do:** Claude Code not installed (link to install), not signed in (run `claude` once in the terminal), timed out, or failed (its last line).
- **Local flows first:** a message that names a built-in flow ("focus session") still starts it without Claude.
- Speech (hold Space) is a separate choice: no speech-to-text exists in the app yet (Whisper is a stub, Electron has no built-in recognition).

### Consequences
- The orb needs Claude Code installed and signed in; without it the orb says so instead of pretending to answer.
- Answers cost the user's Claude usage; the orb never sends anything on its own.

---

## Decision 42 — Habits and repeating events get board cards in the task-card style (2026-11-08)

**Status:** Accepted (maintainer picked draft A "Same card" on the canvas board "Board cards for habits and events · three drafts"). Requirements: docs/06-requirements/board-cards.md. Issue: #229.

### Context
Plans get a card on the board (TaskNode, CardParts: 220 × 120, name + box, kind + when, a meter). Habits had an older-style board card (`habit.lane`, LifeOS look, 280 wide) that appeared only on request; repeating events had none.

### Decision
- **One node kind, two faces.** `habit.lane` keeps pointing at a habit by id; it draws a **habit card** for a habit and an **event card** for a repeating event (`kind: 'routine'`). Both use the task card's frame (CardParts), size and ports, so they line up and read as one family.
- **Habit card:** the box ticks today (an amount: + adds one); row 2 is the kind and its days and time; the meter is the week (seven bars, today ringed) and the streak — for an amount, today's count filling to its goal.
- **Event card:** never ticked — a repeat mark instead of the box and the Calendar's faint hatch; row 2 is its days and time; the meter is the week's days (hatched) and when it is next — while it happens, how much is left (and the running border).
- **Cards appear on their own** when a habit or a repeating event is added (the Habits window, the Calendar, `+ Habit` on the board), next to the other habit cards; the board's `+ Habit` puts it where you clicked. Archiving or deleting removes the card, as before. "Put a card on the canvas" / `krnl habit pin|unpin` still add and remove it by hand.

### Consequences
- No new node kind and no migration: existing lanes redraw in the new style.
- Older habits get their card only when pinned (nothing is added to boards on load).

### Round two (2026-11-09)
The user found the cards unclear (a bare "0" in a circle, no clear click target, an event with nothing to do, a time tile without a day) and questioned the wire dots. Picked draft A of "Habit and event cards, round two": **no wire dots** on either card (wires mean "this plan, then that one"; a habit or an event never sits in that order — old wires are not drawn but kept); the **habit** keeps its week as seven lettered squares and **today's square is the button** (tick, or "+1 · 1/2" for an amount); the **event** carries a calendar page with the **next date** it happens, its time span and rule, and two buttons — **Skip this one** (`habit.lane.skip|unskip`) and **Show** (rings its block on the Calendar; `krnl show <event>`).

## Decision 44 — Chains give the order; they never move a plan that has its own time (2026-11-19)

**Amends Decision 30.** Decision 30 made a plan's own time an earliest start: when the plan before it in a chain ended later, the plan was pushed. That moved plans the owner had placed (the "tasks jumped to today and tomorrow" report, and overlaps resolved by silently shifting the later plan). The owner approved: keep the order, stop the pushing.

**Rule.**
- A plan with its own time (`scheduledFor`) is placed at that time. Nothing before it in its chain changes it.
- A plan in a chain with **no** time of its own is still placed by the chain: it starts after everything before it has ended (the later of the previous ends). The same holds for a parallel branch without its own time.
- Two chained plans may therefore overlap on the Calendar when their own times overlap. The app shows that as it is; it does not resolve it.

**Consequences.**
- Moving or lengthening one plan never moves another plan that has a time. The Calendar's "pushed" notice no longer fires for timed plans.
- No data change and no migration: only the derived placements differ.
- Tests: `scheduleSelector.chainPush.test.ts`, `scheduleSelector.test.ts` (Test 15), `WeekView.pushNotice.test.tsx`, `calendar.parallelDrop.test.ts` assert the new rule.

## Decision 45 — One frame for windows, one pattern for menus and cards (2026-11-19)

Every window uses the shared header, time row and footer (`docs/04-visual-system/window-frame.md`); every right-click menu has six rows at most with rarer rows behind More (`docs/04-visual-system/menus.md`); the plan card is short by default and its main button says Save. A new control gets a slot in these, not a new spot. `tests/unit/renderer/windowFrame.test.ts` guards it.

## Decision 46 — One name per window: the Timer (2026-11-19)

The timer window had five names (RECORD, TIME LOG, POMO, DEEP WORK · POMO.025, POMO / OBSERVE). It is now **Timer** everywhere a person reads it: the top bar, the window header, the floating timer, Settings, the tutorials, the status bar. Its two ways of working are **Sessions** (timed rounds with breaks) and **Stopwatch** (runs until you stop). A window's header says what its top-bar toggle says, and a mode never renames a window.

- Words only. The node kind (`pomo`), the config values (`mode: 'pomodoro' | 'observe'`), the commands (`krnl pomo …`) and every test id are unchanged, so no board migration and no CLI change.
- The Clock's header says "Clock" for the same reason (it said "Today · Schedule").
- Guard: `tests/unit/renderer/windowFrame.test.ts`.

## Decision 47 — Cards are a list you read; words get a reading font (2026-11-19)

The owner found the add cards "ugly, unreadable, not user friendly" after their sizes were unified (same width and gaps, but still rows of identical outlined boxes labelled in small capitals in the code font). Three redesigns were drafted (a list, questions, one sentence); the owner picked the list (A) and, for the Timer, "the time, and the one plan" (A).

- **Cards:** a name, one filled block with a line per setting, one main button. No outlined boxes. Rule and sizes: `docs/04-visual-system/window-frame.md`, "Cards"; code: `ui/addCard.tsx`.
- **Type:** a second font token, `--font-read` (Geist), for words; `--font-mono` keeps times and numbers. This is the first change to the app's type since the cyber theme; it applies only where a surface has been moved to the new design.
- **Timer:** the stopwatch face is the time, its state in words and today as one line; the three total tiles are gone (Analytics has them). A plan due now is one card with one button.
- No behaviour, command, test id or board field changed, so no migration and no CLI change.
- Guard: `tests/unit/renderer/windowFrame.test.ts`.

## Decision 48 — The window standard; Timer A (2026-11-20)

The owner asked for "a standard, a template so all are unified and simple", after pointing at three headers that each looked different. One sheet (H) drew the standard and three sheets drew full Timer redesigns; the owner picked the standard and Timer A, then corrected the built Timer twice (no stacked status line; no dimmed time, no crowded row).

- **Standard:** header 40 / time row 36 / footer 48, the reading font in normal letters, a filled view switch with the chosen view lifted, borderless 28 px icon buttons, filled 34 px footer buttons. It is one block of CSS on the classes every window already uses (`.kw-head`, `.kw-views`, `.kw-btn`, `.kw-range`, `.kw-foot`, `.kw-action`), so it reaches all windows at once. Rule: `docs/04-visual-system/window-frame.md`.
- **Timer A:** one clock for Sessions and Stopwatch; the state in the header; one rounded button for what you are on; today as one line. The Pro frame style no longer names the Blocks face, so "Standard" is the default; the other faces remain selectable.
- **Never:** underlined text links for actions; a line of state words under the time; dimming the time.
- No behaviour, command, test id or board field changed. Button and header words changed from capitals to normal letters.
- Guard: `tests/unit/renderer/windowFrame.test.ts`.

## Decision 49 — Separate boards; canvases no longer share data in the UI (2026-11-20)

Decision 33 made canvases half-shared: notes and drawings per canvas, plans, habits and the timer on all of them. The canvas menu needed a note to explain that, and the owner asked for the note to go and for a new canvas to be "a completely new board, analytics etc". Drafts (row 14 of the design board) showed the menu, the timer rule and the migration; the owner said Build.

- **Model:** a board is complete on its own (todos, habits, calendar, timer history, the time log, notes). Nothing is shared between boards.
- **Storage:** the open board stays `board.json` + `timelog/` in the board folder, so no reader of the board changes (window, CLI, reminders, floating timer). Other boards are parked in `boards/<id>/`; `boards.json` lists them. Switching swaps the files and reloads the window. Rejected: one file with per-board mother nodes (every `find(kind === 'todo' && isMother)` in the code would need a board id), and a path switch (every reader would need the active path).
- **Timer:** one at a time across boards. It keeps running in its board; `boards.json` remembers where; other boards show a chip and refuse to start a second one.
- **Migration:** canvases become boards once (requirement F8), with a copy of the old file kept.
- **CLI:** `krnl board list / new / switch / rename / delete` join `board show / summary / stats`.
- **Canvases:** still exist inside a board (`krnl canvas …`), but the app's UI no longer offers them.
- Requirements: `docs/06-requirements/boards.md`. Tests: `tests/unit/main/boards.test.ts`.

## Decision 50 — Only task cards have connectors (2026-11-20)

**Context.** Every card on the board (notes, images, frames, media) showed two connector dots, although a wire only means something between tasks ("this one comes after that one"). The dots read as clutter and invited wires that do nothing.

**Decision.** Connector dots are drawn on task cards only (`rfAdapters.tsx`). Windows, habit and event cards, notes, images, frames and media have none.

**Consequences.** Wires stored between other cards stay in `board.json` untouched but are no longer drawn. No migration is needed, and nothing is deleted.

## Decision 51 — Sync through the owner's own KRNL0 server: revisioned documents and the app's three-way merge (2026-11-20)

**Context.** The owner wants the desktop app and a website (phones included) to share boards in near real time through a self-hosted server (`theMindDeveloper/krnl0-server`), offline-safe, without conflicts or deadlocks. Requirements: `docs/06-requirements/server-sync.md`.

**Decision.** The server stores each board, the board list, the time log and assets as revisioned documents and pushes change notices over a WebSocket. Clients keep the last agreed version of each document (the base) and merge base / mine / server with `boardMerge` — the same merge main already uses for the CLI and the AI terminal. The sync core lives in `src/shared/sync/` without Node or Electron imports; the desktop runs it in main next to the single write path (`board.json`), the web build runs it in the browser with IndexedDB. Per-device keys (`viewport`, `savedAt`, `layoutMode`, `layoutGeometry`, `activeCanvasId`, and `activeId` / `recording` / `notice` in `boards.json`) are never uploaded.

**Not a CRDT.** A JSON↔CRDT bridge would merge next to `boardMerge` — two merge systems — and bridges lose data in exactly the places KRNL0 relies on (id-keyed lists, whole-board writes from the CLI, migrations). Full reasoning: krnl0-server Decision S11; state machine and failure table: krnl0-server `docs/architecture/sync.md`.

**Consequences.** Same-value conflicts resolve the way they already do for the CLI (first to the server wins, the other value one undo step away). Order comes from server revisions only, never from device clocks. *Amended by Decision 53 (2026-11-21): for sync, the later edit wins a same-value clash (server time, from edit stamps) and an edit beats a delete; the CLI keeps this rule.*

**The web app (2026-11-20).** `vite.web.config.ts` builds the same renderer into `dist-web/` with `__KRNL_WEB__` set (`src/renderer/platform.ts` → `IS_WEB`); `src/web/` replaces Electron: a `window.krnl` over the browser's own copy (`WebHost`, `WebSyncStore` in IndexedDB) and `WebTransport` (fetch + WebSocket with the session cookie and CSRF token; polling when a phone blocks the socket). Board migrations moved to `src/shared/boardMigrate.ts`, so both run the same code. Phones and iPads get `components/Mobile/MobileShell`: the board's own windows (`MotherWindow`, the Station cell without its drag handle) in views, so every tap runs the desktop's commands; `MothersElsewhereContext` makes the canvas show only free cards there. Pictures load through `utils/assetUrl.ts` (`krnl-asset://` on the desktop, a `blob:` of the browser's copy on the web). Sync status lives in the top bar's own **saved** badge (owner, 2026-11-20: one indicator, not a second chip). The KRNL0 release attaches `krnl0-web-<version>.tar.gz` (+ `.sha256`); the server release pins and checks it.

## Decision 52 — Server updates from the app; releases keep the server in step (2026-11-20)

**Context.** The desktop app updates itself (Decision 36); the KRNL0 server did not, and a newer app beside an older server leaves phones on the older website. The owner asked for one-click server updates from the app, a one-command Docker install with an updater, a check of version edge cases, and a release workflow every agent can follow, on GitHub's free plan.

**Decision.**
1. The server reports its update state in `GET /api/v1/server` (`update`: current, latest, channel `one-click`/`command`/`none`, the job, auto, `minApp`, `protocol`). The app shows a notice where the owner picks (draft A or B on the design board) and, for `one-click`, sends `POST /api/v1/server/update` with the owner password. The server's privileged helper does the update; the app never touches the server machine (server Decision S12).
2. An older KRNL0 must keep what it doesn't know (server-updates F9). The store and node commands already spread objects; a test over the real actions guards it. New code that rebuilds a node, state or item object from scratch breaks this rule.
3. Every KRNL0 release starts the server's follow workflow (server Decision S13); `scripts/release.mjs` and `docs/releases/RELEASING.md` describe the whole train.

**Requirements:** [server-updates.md](../06-requirements/server-updates.md).

## Decision 53 — A sync clash goes to the latest edit, an edit beats a delete (2026-11-21)

**Context.** Decision 51 let the first device to reach the server win when two devices changed the very same value while apart, and an item deleted on one device and changed on another survived or not depending on which device came back first. For someone who plans their day on a laptop and a phone, that is random: the change they made last can lose. The owner does not want a message about clashes either; the result has to be right by itself. Requirements: `server-sync.md` F4, F10, F21, F22 (issue #269).

**Decision.**
1. **Stamps travel with the board.** Each changed value gets a stamp `[t, h]` in a table keyed by its path (`syncStamps` at the top of the synced document; the same path scheme as the merge: object keys, `#id` for items of id lists, a whole list for other lists). `t` is the moment of the change in server time: the device's clock plus its offset to the server (hello and pong; the server's `Date` header when the web app polls), measured with the engine's own clock and kept in the sync store for an offline start. `h` is a fingerprint of the value. The engine stamps when it notices a local change (before each reconcile): a value whose fingerprint differs from its stamp, or that differs from the base and has none. The table is never written to `board.json`; the server stores it as part of the body (it checks only size and `schemaVersion`), so the server, the protocol and the board schema are unchanged.
2. **The merge asks the stamps.** `mergeBoards` takes options. Sync passes `resolve`, which replaces the final "the other side wins" for the same value: the later of two valid stamps wins when they are more than 3 s apart; otherwise, or when either is missing, untrusted (made before any clock measurement) or does not match its value, the server's version stays as before. Sync also passes `keepEdited`: an item one side deleted and the other changed stays. Both merge sites in the engine (an upload's conflict and a download during a local edit) use them.
3. **A stale stamp is harmless.** A KRNL0 without this keeps `syncStamps` as an unknown field but never updates it; its fingerprint then no longer matches the value, so the stamp is ignored and the old rule applies. Stamps that do not match the merged value, and stamps older than 30 days, are dropped before each upload.
4. **What stays.** The CLI's merge (renderer save vs a `krnl` write) keeps its rule, file wins and its delete wins, because `krnl` already reported success. A whole board deleted on one device still goes and is kept aside (F7). A document's first sync (no base yet) stamps nothing, so a new device's seed values never beat a server's real ones.

**Not chosen.** A CRDT (Decision 51's reasons still hold). Raw device clocks (a laptop an hour fast would win every clash). One stamp per item (an edit to one field would carry another field's old value along). A visible clash notice (the owner, 2026-11-21: not helpful for people who are not technical).

**Consequences.** Every board upload carries its stamp table (one entry per value changed in the last 30 days; gzip keeps it small). Automatic changes count as edits, so a plan being timed on one device is not lost to a delete on another. Order of documents still comes from server revisions; clocks only break a tie between two changes to the same value.

## Decision 54 — One layout menu: Classic, Grid, Planner and Free (2026-11-21)

**Context.** The owner liked the desktop-browser Station drawn for the KRNL0 server (Timer, Todos, Habits over Calendar and Clock) and asked for it as a layout to choose (the Grid preset, 2026-11-20, never merged). On 2026-11-21 they asked for one dropdown listing every layout instead of the Station / Free switch, with the arrangement from their screenshot (Timer, Todos and Clock on top, a full-width Calendar below) as one option. Their screenshot was Classic with Clock and Calendar swapped and Habits hidden, so a preset built on Classic's places would not reliably give it. Requirements: `docs/06-requirements/station-layouts.md`.

**Decision.**
1. `layoutGeometry.station.preset` is `classic` (default, absent, or unknown), `grid` or `planner`. The names, drawings and parsing live in `src/shared/stationLayouts.ts`, shared by the renderer and the CLI.
2. `StationLayout` renders `ClassicStationLayout` (unchanged) or `RowsStationLayout` (Grid, Planner), which places windows **by kind** in a fixed order; only Classic places them by slot and offers drag-to-swap. Each preset saves its own sizes (`station.grid`, `station.planner`). All Station geometry writes keep the fields they do not change.
3. The top bar's `LayoutMenu` replaces `LayoutModeToggle`: Classic, Grid, Planner (the Station) and Free (the canvas). Ctrl+Shift+L still flips Station and Free. The Station toolbar's own preset switch from the Grid draft is removed (one control for one setting).
4. CLI: `krnl settings layout [classic|grid|planner|free]` (also `station`, `canvas`); `krnl settings station-layout [classic|grid|planner]`. `krnl window swap` says when the swap shows only in Classic.

**Consequences.** No migration. In Grid and Planner the canvas, terminal and analytics have no Station panel (the canvas is one pick away: Free). `layoutGeometry` is per device, so each computer keeps its own layout (Decision 51). An older app opens `planner` as Classic.

## Decision 55 — A readable Calendar; the Orb off the windows (2026-11-21)

**Context.** The owner called the Week view "really ugly and bad": classes were yellow-green hatched bands with one line of small text cut with "…", every hour had a ":30" label, the grid lines and today were hard to read, and the Orb sat on the hour labels. Decision 40 had made events hatched so they never read as plans. Requirements: `calendar-clock-visuals.md` F32–F35, `routines.md` F6.

**Decision.**
1. A repeating event is a calm tinted card with a thin border (no hatching). It shows its whole name over the lines it has, then its time, then its place (`eventText.ts`: a room written after a long dash, or a short note). It stays distinct from a plan by its lighter tint, its missing shadow and its repeat icon.
2. The gutter labels hours only; half hours are a faint dashed line; hour and day lines are readable (ink 11 %, Pro dark #2c2c2c).
3. Day headers show the date large, today in an accent circle, past days grey. Today's column is a neutral lift. The now line is solid on today only, faint elsewhere, with no glow; the time now sits in the gutter.
4. Plans name themselves in the reading font and use every line a tall block has; they press in on pointer-down.
5. In a Station layout the Orb rests in the top bar at half size (`[data-orb-dock]`), not dragged there, with its full box ignoring clicks; in Free it keeps its saved place.

**Consequences.** Decision 40's "hatched = event" is replaced by the tint, border and icon. A narrow Station week still uses F28/F31 for plans. The Orb's saved position is untouched (used again in Free).

## Decision 56 — The phone website: Today first, touch that behaves (2026-11-21)

**Context.** On the phone the owner wanted big changes: a better structure, touch everywhere (the canvas above all), and no more long-press that opens the menu and also selects text. Requirements: `phone-web.md`.

**Decision.**
1. Today shows the date, a one-line summary and **Your day** (`dayAgenda.ts`, pure): today's timed plans, repeating events and habits in order, a now line, and the current or next item opened out with its action (Focus on it / Track it now). Then Timer, Plans, Habits and the Clock. The Calendar tab is the Calendar alone, full screen (an iPad keeps the Clock beside it). The canvas runs edge to edge.
2. Touch (`touch.ts`, `web.css`): a long-press dispatches one right-click at the finger; while a finger is down the phone's own right-click and any selection start are dropped, the selection is cleared when the menu opens, the lift's touchend is cancelled and a click at the lifted finger is dropped. On touch screens UI text is not selectable (fields, editable text and `data-selectable` are), and menu rows are 44 px. The shared ContextMenu gets `role="menu"`.
3. The tab bar marks the open view with a filled pill; controls press in; views fade in (none with reduced motion).

**Consequences.** Copying words from read-only UI text on a phone is no longer possible (fields and notes being edited still are). Checked with real touch events in headless Chromium: pan, pinch, card drag, long-press on a card, the canvas and a Clock number.

## Decision 57 — Analytics in plain charts that follow the theme (2026-11-21)

**Context.** The owner asked for Analytics to be heavily improved. It kept a fixed dark slate in Classic (even in the light theme), used gradient cards, tracked uppercase mono labels, a sparkline, rainbow palettes with violet, a radar, pies and a cramped scatter, and showed "+754 %" against a nearly empty month. Requirements: `analytics-window.md` F10–F12.

**Decision.**
1. Analytics takes the theme in every style (Classic gets the themed `--k-an-*` set). Card titles are words in the reading font. One hue per chart (the accent); unknown sources take neutral steps.
2. Summary: the headline, one divided KPI band with the change in its own unit ("+7 on the 30 days before", `SummaryStat.change`), Focus per day as a real chart (round-hour gridlines, dates, the average dashed and in words, weeks when the range is long), then the sentences, whose trends also use units.
3. The radar becomes a this-period-and-before list; the pies, the stacked mix, the cumulative lines and the scatter become labelled bar lists (where activity came from, best days, focus-span lengths, focus on days you finished something, each habit's check-ins); focus by weekday is seven bars; counts per day are bars.

**Consequences.** `krnl analytics summary` prints the same sentences with unit trends. The unused KPI tiles lose their left accent bar. The card catalogue and page layout (`guide.ts`) are unchanged, so saved hidden/pinned cards still apply.

## Decision 58 — Second review: a Calendar you scroll and pinch, presets you can rearrange, a bigger Clock, Analytics as one family (2026-11-21)

**Context.** The owner reviewed the dev version (Decisions 54–57) and listed what still felt wrong: the Calendar jumped a page of hours at a time, blocks and hours ran together, the now dot sat off its line, zoom was two menu buttons, the time chip and the first hour label touched edges, the recorded-time rail was disliked ("let's just not have it") and left wide gaps, habits were a ring with a dot, done tasks looked like events, wrapped names used another font, and adding on the Calendar started at the top while Todo starts at the bottom. The Clock was too small with a gap above its list; Grid and Planner could not be rearranged and hid windows; Analytics cut text at its edges, wrapped its header, and still looked like separate charts. Requirements: `calendar-clock-visuals.md` F36–F42, `station-layouts.md` F2/F4, `analytics-window.md` F13.

**Decision.**
1. **Calendar.** The hours scroll smoothly (the arrows glide by most of a screen). Zoom is a gesture: pinch, Ctrl/⌘ + wheel, two fingers, or dragging the hour gutter; it is live while you move and saved once it rests, the hour under the pointer staying put; the menu has no zoom buttons. The gutter is 48 px with the hours on their lines and 10 px of room above 00 and below 24. Every other hour is a shade deeper. Plans float (a soft shadow) with a tick box before the name; events lie flat. Habits are a tick box on their time line (filled with a check when done) with the name beside it when there is room. The recorded-time rail is not drawn and plans no longer leave room for it (the Clock still shows recorded time). Wrapped names use the reading font. The footer is a field like Todo's: a time in the words ("Gym fri 18:00 1h") adds the plan at once; without one the plan card opens with the name already in it.
2. **Clock.** The dial takes all the room the list does not need; the list sits at the bottom, as tall as about four rows, and scrolls beyond that. "Big clock" is a quiet icon at the header's end instead of a third view.
3. **Layouts.** Grid and Planner are starting arrangements: every window toggle is always there, a window the preset does not place joins the bottom row, dragging a window onto another swaps them in that preset's own order (`station.<preset>.order`, also `krnl window swap`), and each window keeps its width by name (`station.<preset>.sizes`). Planner now starts with the Clock in the middle of the top row.
4. **Analytics.** The pages scroll smoothly and settle on whole pages; the header stays on one line (the page name gives way first); every card is a surface one tone up; every chart uses the accent for its data and the theme's ink for labels (planned is grey, spent the accent); hours and weekdays are bars with the best one named; tables became lists; lists and the comparison never cut a row.

**Consequences.** The `recorded` layer no longer changes the Calendar. Old `station.grid.top/bottom` arrays are ignored (sizes start fresh in Grid). Tours that say "hatched band" or "click add a plan, pick Repeats, name it" need new lines and voice before release.


## Decision 59 — Third review: the recorded line back, events you drag, info on a click, ready-made layouts that come back, real minimum sizes (2026-11-21)

**Context.** The owner reviewed Decision 58 in the dev version. The recorded-time line had been removed by mistake: the complaint was its moving stripes and its wide gaps, not the line ("I did not ask you to remove it at all. It's important"). Repeating events could only be moved one at a time from a menu; a left click on a task opened the edit card; "Tomorrow" did not fit its chip; the day lines of the day names and ANY TIME row did not meet the grid's; zoom had no visible way in; a task's tick box looked tickable but was not; a narrow day hid which habit a box was; tomorrow's habit box looked broken (it is off until its day) and a double-click on a habit opened the new-plan card; a task's resize edge missed its drawn edge on a zoomed canvas; the Clock stayed small in Free; habits on the Clock were short straight bars. Analytics had lost its whole-page snap, three page icons did nothing, and its header did not match the other windows. Grid and Planner could not be brought back as designed and the names were confusing. The Calendar showed its add card only after Enter. The Habits view switch slid left in a narrow window, and a Station window could be squeezed to a sliver. The radio drafts were not wanted: keep the radio, only calmer. Requirements: `calendar-clock-visuals.md` F43–F52, `station-layouts.md` F8–F10, `analytics-window.md` F14–F15, `window-frame.md`.

**Decision.**
1. **Recorded line.** The recorded-time line is back (the `recorded` layer, shown by default, in the Calendar's menu again): 4 px (5 in a day view) at 3 px from the day line, plans 3 px after it; back-to-back spans touch; a running span is a calm solid fill (no stripes); the now line's own dot sits centred on it. Only the line itself (3 px either side) answers a click; a plan beside it keeps its own.
2. **Repeating events** are dragged like plans: move one to another time (or, weekly, another weekday) or pull its top or bottom edge, and the event changes for every week (`habit.setSchedule`). A drag shows a ghost with the new time; "Move this one…" is gone from the menu (a one-off moved earlier can still go back).
3. **A click shows, Details changes.** A left click on a plan or an event opens its info card (the one the Clock and the month use: time, length, recorded, Start / Done / Details); Details (or the right-click menu's Details) opens the card that changes it.
4. **Calendar details.** The day-name and ANY TIME rows leave room for the hours' scrollbar so every day line meets the grid's. The menu has "Bigger hours" / "Smaller hours" (it stays open; the gestures are named beside them). A task shows a small list mark at its top right (a repeating event shows ⟳) instead of a tick box. Day chips say "Tmrw". A narrow day's habit box shows the habit's icon or first letter; a habit on a day still ahead is faded with a dashed box; a double-click on a habit is never "add here". A task's top and bottom edges are found in screen pixels on the block itself, so they meet its drawn edge at any canvas zoom.
5. **Clock.** The dial grows with the window in Free as in the Station. A habit is a small tick box on its lane at its time (filled with a check when done; a click ticks it, not on a day still ahead), like the Calendar's.
6. **Analytics.** Whole pages snap again (PagedView). The header is the standard one: dot, name, the range switch at the right, settings; the page icons and the range's Done / Focus sit in the row below.
7. **One rule for adding.** The Calendar's field shows the plan card while you type (as Todo and Habits do), filled from the words; Enter adds what it shows; "every…" opens the repeating-event card.
8. **Layouts.** The menu groups them: *Yours* — My layout (`classic`), kept as you leave it, with Reset (every window back to its first place and size, all shown but the terminal); *Ready-made* — Calendar & Clock (`grid`) and Wide Calendar (`planner`), which come back exactly as designed each time you pick one (their own windows, places and sizes; picking the one in use resets it); Free canvas (`free`). A ready-made layout shows its own set of windows (`station.<preset>.windows`); the toolbar and `krnl window show|hide` change that set there. `krnl settings layout reset` resets the layout in use; the menu names work in the CLI (`mine`, `wide`, `calendar-clock`).
9. **Window frame.** A header's view switch always sits at the right. Station windows keep at least 240 × 150 px, never more than a fair share of their row (react-resizable-panels 4 reads a plain number as pixels, so the old "10 %" minimum was 10 px).
10. **Radio.** The radio stays as it is, in the app's colours: a warm dark shell (`--k-radio-bg`, `--k-radio-bar`, `--k-radio-line`), softer sound colours (Fire is the app's rust), no purple chrome, no text under 9.5 px.

**Consequences.** Boards gain optional `layoutGeometry.station.rev` (a reset re-lays the panels) and `station.<preset>.windows`; older boards open unchanged. Window visibility set in My layout (`config.stationHidden`) no longer applies inside a ready-made layout.

## Decision 60 — Fourth review: two layouts, no habits on the Clock, a steady Calendar, the radio in the app's style (2026-11-21)

**Context.** The owner used the Decision 59 build: habits on the Clock were not wanted at all, and a lone dot sat at the top of the dial; pointing at a Calendar task made every task shift a hair; the Free-canvas Calendar put a task's mark halfway down the block while the Station put it top right, and its names read bigger; the "fix overlap" tab over overlapping plans was unwanted ("if the user wants them overlapping, leave them"); the ready-made layouts confused more than they helped ("let's have the free canvas and my layout, with a reset"); the radio's colour change was not enough ("it looks ugly … fit the style of the app"). Requirements: `calendar-clock-visuals.md` F53–F57, `station-layouts.md`, `window-frame.md` (the radio drawn as a window).

**Decision.**
1. **Clock.** Habits are not drawn on the Clock (dial or list); repeating events still are. The outer "day done" ring (it fills as the day's planned blocks are ticked) draws its fill only once something is done — a zero-length round cap was the lone dot at 12.
2. **A steady Calendar.** Hover is a plain tint laid over the block (`.cal-block::after`), never a CSS `filter`: the filter moved the block onto its own GPU layer and the text re-rasterised, so blocks seemed to shift when pointed at.
3. **One block style everywhere.** A block's mark (list, check, replan) sits at its top right whenever it is at least ~22 px tall; names are a size bigger (13 px in a full block, 12.5 in a narrow one; events 13 px).
4. **Overlaps stay as placed.** No "Fix overlap" tab; overlapping plans keep their lanes and letters.
5. **Two layouts.** The menu offers My layout (with Reset) and Free canvas. The Grid / Planner presets are retired: a board saved on one opens as My layout (`presetOf` always answers `classic`); `krnl settings layout` takes `classic`, `free` or `reset`. Their code stays dormant.
6. **The radio in the app's style.** Same parts and behaviour, drawn like a window: the standard header (dot, "Radio", what is playing, two icon buttons), the particles on a small rounded dark screen, sounds as the app's filled buttons in sentence case (a dot in the sound's colour; a tint when on; no glows), the mix and the settings as labelled rows in the reading font with mono figures, the YouTube field and buttons as the app's, a real play / pause button (accent when playing), a speaker icon by the volume, quiet light thumbs. It follows the light and dark themes (`--paper`, `--ink` tokens).

7. **Blocks look the same at every size** (the owner's pick: the drag preview's look). A block at least 40 px tall shows its name first (up to three lines), then, small (mono 10 px), its time and, for an event, how often ("every week", "every day", "weekdays"), wrapping at the dash when narrow; then the rest of the name and the place. Only a short block centres its name.
8. **Reset** puts My layout as the owner arranged it: Timer, Clock and Todos across the top (row 45 %), the Calendar the full width below; Habits, Analytics, the terminal and the embedded canvas hidden (`CLASSIC_SLOTS`, `CLASSIC_HIDDEN`). `krnl settings layout reset` does the same.
9. **The radio's screen** is seen through a fine grille in the window's own colour (3.5 px holes, a soft inner shade), so the particles glow through it.
10. **Cards and menus.** The Calendar's add card hides on a click away (as Todo's and Habits' do; typing brings it back). Double-click a plan's name in its Details card to rename it (`todo.edit`; Enter keeps, Escape cancels). One card or menu at a time: opening a menu closes an info card and the other way round; a right-click on a card's backdrop just closes it. The info card shows only what is needed: name, when, category, planned and recorded, and its buttons — no history line ("moved 6×").

11. **Steady edits.** A resized plan keeps its new size on screen until the board has it (`resizeDraft.committing`), and a dragged event keeps its ghost until it is drawn at its new time — nothing flashes back to the old place. Letting go of a resize or a drag is not a click. While a plan is resized its tint holds and no other block lights up; a repeating event lights up under the pointer like a plan.
12. **The radio's sounds** are one row of seven icons (the name on hover and for screen readers); the particle canvas keeps its own shape and fills its frame exactly, so nothing pops out of the frame while the radio is dragged.
13. **A resizable Calendar on the Free canvas.** Its right edge, bottom edge and corner resize it (420 × 360 to 1800 × 1400, in 10 px steps); the size is on the node (`config.canvasSize`, synced like its position). The row of windows is laid out again after a resize, a swap or a move (`shared/motherLayout.ts`), so a wide window never covers a neighbour; notes right under a window that grew taller move down with it. Other windows keep 540 × 540. CLI: `krnl window size <name> [width height]`.
14. **Sync.** The layout choice, Reset sizes and everything under `layoutGeometry` stay on each device (never uploaded). Window places and visibility in My layout (`config.stationSlot`, `config.stationHidden`, written by swaps and Reset), the Calendar's size and the row's positions are board content and reach every device, merged field by field; older versions ignore `canvasSize` (the Calendar shows at 540 there).

**Consequences.** `layoutGeometry.station.preset` values `grid` / `planner` on older boards are ignored. Decision 59's ready-made layouts, Clock habit tick boxes and the purple-free colour-only radio are superseded.

## Decision 61 — One standard for the Calendar's parts: shared lanes, one drag look, per-device windows, a day that fits (2026-11-21)

**Context.** The owner found the Calendar's parts behaving as if built separately ("an architecture problem … differences between the front ends. This is critical"): a plan dropped on a repeating event covered it completely (plans and events were packed into lanes by two separate packers); there were four different drag looks (the browser's faded picture of a moved block, the top of a Todo row, a dashed preview for canvas cards, the event's solid ghost) and habits could not be dragged; resizing the Calendar on the canvas stuttered (every pointer move rewrote the board); a resized Calendar showed an empty band under 23:00, and small hours crowded into stripes of half-hour dashes; month cells and notes faded out at their edges ("a blur"); the row of windows jumped up whenever a note was placed beside a big Calendar; window sizes and My layout places synced to other devices. Requirements: `calendar-clock-visuals.md` F61–F66.

**Decision.**
1. **One lane plan per day.** Plans and repeating events are packed together (`routineLanes.sharedLanes`): anything that shares a time on a day sits side by side, events in the same plan area as plans (right of the recorded line). Plans that overlap only plans keep their own rules (letter bars when too narrow).
2. **One drag look** (`CalendarNode/DropGhost.tsx`), modelled on the repeating-event drag the owner picked: whatever is carried onto the Calendar — a Todo row, a task card's grip, a block on the Calendar, a canvas card, a repeating event, a habit, a plan's or event's edge being pulled — is drawn as **one ghost**, solid at the slot it would land on with its name and times, gliding from slot to slot; what is moved or resized on the Calendar steps back to 35 % (no tint, no press while an edge is pulled). **No browser drag pictures** anywhere (a preloaded transparent image; a hidden element was not reliable in Chromium and showed a faded copy of the block). Something carried from outside the Calendar is a **small box in its colour** just below-right of the pointer (`startCarry`); a canvas card shrinks into that box, toward the point it was grabbed by, while it is over the Calendar. A shared note of what is being dragged (`store/taskDrag.ts`) lets the Calendar draw the plan before the drop. Habits can be carried to another time (`habit.setSchedule`, every day it is on).
   - **The time line and a steady look:** what is carried shows a line across the hours to its top edge (its bottom edge while a bottom edge is pulled) with the exact time in the hour column; the ghost wraps its name like the block does (it no longer cut it to a few letters).
   - **The package:** what is carried from outside the Calendar is a small 3D parcel in its colour (three faces, a tape), not a square: it packs as it comes onto the Calendar (pops in, the lid comes down) and unpacks where it is let go (the lid lifts off and it gives way, the plan lands with its pop). Reduced motion: no motion.
   - **Out of the Calendar:** a plan carried out of the Calendar and let go anywhere else in the app comes off it (back to Todo with no time); let go outside the window, nothing happens.
   - **A habit moves as itself:** all of its boxes glide with the pointer (DOM transform), only the time line shows; let go, they stay there until the board has the new time and hand over in the same frame.
   - **The Clock follows:** the ghost carries what it is (`refId`, `refKind`); the Clock draws that task or event at the ghost's time on its day while it is carried (`dayModel.withCarried`), redrawing only when the slot changes.
   - **A small Calendar still reads:** a short event gets one small line of its name; a short or slim plan a small one-line name (only a sliver is bare).
   - **The canvas moves as one picture** while it pans or zooms (`will-change` on the viewport during the gesture, sharp again after; superseded by Decision 65: the canvas is one layer all the time); the card animation applies only to a card carried to the Calendar, not to every card.
   - **Moving keeps the grab spot:** a block moved on the Calendar keeps the point it was grabbed by under the pointer (`grabMin` in the drag note and payload), as an event does; something from outside starts where it is let go. Off the hours (over Todo, over ANY TIME) the ghost hides and the box stands in.
   - **Architecture:** one ghost element per Calendar grid and one box per page, moved by `transform` / `translate` in an animation frame from a tiny store (`setCalendarGhost`, `moveCarry`); the week is re-drawn only when a drag starts and ends. (Re-drawing the whole week on every slot change is what made drags stutter.) A guard test fails if a place that drags plans sets its own drag picture or skips `startCarry`.
3. **A canvas card onto the Calendar.** Let go over a day: planned there (or on that day, any time over ANY TIME); a planned card moves; the card glides back to its place on the canvas and the plan lands with a short pop.
4. **The day fits.** By default the whole day fits the Calendar's height (no scroll, no empty band, at any size); zooming in makes the hours taller from there ("Fit the day" in the menu goes back). Half-hour marks follow the drawn height (none when hours are small; every other label when tiny); snapping keeps its fineness.
5. **The Calendar on the Free canvas** starts at its largest size (1400 × 1400), keeps its square shape, never goes under the standard 540 and snaps to either end. Resizing is drawn on screen only (the frame and the windows to its right, by CSS translate) and written once on release (one undo step). The hours are sized by the browser, not by React: the hours box is a size container and one hour is `--rh: calc(100cqh / hours × zoom)`, so every row, block, event, habit, recorded span and the now line (`calc(var(--rh) × hours)`) follows the window in the same frame, at every pixel of the drag; React only refines which text fits, as a background (transition) update. (A stale measured height had left an empty band under 23:00, and an earlier "scale while dragging" could leave the inside frozen at its old size; both are gone.) On release the windows' 280 ms glide is off and their slide comes off in the same moment the canvas moves them (seen by a MutationObserver, before the screen is drawn), so nothing jumps back and forth.
   - **The wheel on the Free canvas:** while the hours do not scroll (measured, not guessed from the zoom), the plain wheel over the Calendar zooms or moves the canvas like anywhere else on it; when they scroll, it scrolls them. Ctrl + wheel and a pinch always zoom the hours. In My layout the Calendar keeps the wheel.
   - **Readable hours:** hour numbers stay at least 22 px apart (every 1, 2, 3, 4 or 6 hours from midnight), each on its own line; the time now hides only a number it really covers. The row of windows is drawn at each window's own width and stays at its saved height: notes may sit anywhere, the row never jumps.
6. **Per device, never synced:** a window's place and visibility in My layout and its canvas size (`config.stationSlot`, `config.stationHidden`, `config.canvasSize`). `sync/shape.ts` leaves them out of every comparison and merge (so changing only a place never uploads) and keeps this device's values over the server's; an upload still carries the uploader's own values (`withDeviceNodeKeys`) so a 0.14.x app, which syncs them, keeps a full layout. boardMigrate backfills a missing place.
7. **No fades.** Month cells, the month's plan strip and notes end crisply (no gradient masks, which read as a blur). The Year view grows with the window (day cells up to 56 px, dates in them once they fit).

**Consequences.** Decision 60's live store writes during a resize and the row lift above notes are gone. Boards saved with a `canvasSize` keep it on that device only.

---

## Decision 62 — Tasks and events: an event can happen once; the Calendar adds only events (2026-11-22)

**Status:** Accepted (owner, 2026-11-22: "calendar only adds events or repeating events NOT TASKS, tasks come from to do node"). Drafts on the canvas "KRNL0 one-time events"; the rule is draft D's (the Calendar makes events only) with the event card of draft A without its task button. Requirements: `docs/06-requirements/one-time-events.md`.

**Context.** The owner asked whether the Calendar should hold scheduled to-do tasks, events, or both, and why the Calendar's field adds tasks. Since Decisions 39/40 a one-time thing is a plan (a task: in Todo, ticked, can be "missed") and only repeating things are events; the field was made to add plans in Decision 58. So an appointment or an exam had to be a task.

**Decision (proposed).**
1. **Two kinds, one question:** *do I have to do it (task) or does it just happen (event)?* Tasks live in Todo and are placed on the Calendar by dragging or a When; events live on the Calendar and the Clock, are never ticked, and happen **once or repeat**.
2. **One-time events are the same record as repeating ones** (`Habit`, `kind: 'routine'`): `schedule: { kind: 'weekly', days: [its weekday], timeOfDay, durationMin }`, `endsOn` = its date and a new optional `startsOn` = its date. No new schedule kind: an older KRNL0's `isDayScheduled` assumes `days` on anything not daily or weekdays and would fail on a new kind; with this shape an older version reads it without error (it may show it on that weekday earlier in its first week until it updates).
3. **The Calendar adds only events.** Its field, double-click on empty hours and right-click "New here…" make an event: Once by default, Repeats one click away (or from "every …"). As in Todo, the field's card shows while you type (filled from the words, changed with the mouse, the field keeps the focus) and Enter adds what it shows. There is no way to make a task on the Calendar: **tasks come from the Todo node** (its field), and reach the Calendar by dragging a Todo row or a task card onto the hours.
4. A one-time event follows every rule of an event (shared lanes, the one drag ghost, info card, Clock arc) and is never counted as a plan. Editing one can make it repeat (and back).
5. CLI: `krnl event add "<name>" --on <date> --at HH:MM [--for]`; `krnl event list` shows both kinds.

**Consequences.** Decision 58's "the footer adds a plan" is replaced. Existing plans stay tasks (no migration). Tour lines that say "add a plan on the Calendar" change.

**Amended 2026-11-25 (owner: "what if I want to add a task, not an event there?").** Drag to add (F93/F94) asks the one question on its card: one row **Task · Event · Repeats** (canvas "KRNL0 Drag to add time", draft "Task or event B"). Task makes a plan in Todo at the dragged time (`todo.add` + `task.schedule`, the same as `krnl todo add` then `krnl task schedule --at --duration`); Event and Repeats are as before. The row remembers the last pick (per viewer). The add field, double-click and "New here…" still make events only.

## Decision 63 — One drag engine, one overlay at a time, kind marks, connections only drawn (2026-11-22)

**Status:** Accepted (owner, 2026-11-22). The owner's words: "why don't we have like one single source of truth for these things? … They all should share the same like mother animation … This needs an architecture, clean, solid change"; "opening one must close the other"; the icons "of what it is" in the top-right corner; and on connections, "I don't want them to have like a real logical reason … remove this logic if it exists … make them appear less, smaller". Requirements F80–F92 in `docs/06-requirements/calendar-clock-visuals.md`.

**Context.** A task moved on the Calendar was carried by the browser's drag-and-drop (it updates about every 50 ms and shows the system's grey box beside the pointer); a repeating event and a habit had their own pointer drags; canvas cards had a fourth path. Each drew its own ghost, so the four looked and felt different, and only tasks made the move sound. A right-click menu and an info card could stand on top of each other. One-time events had no mark of their kind. And connections between task cards were more than lines: they placed a task after the one before it, ran tasks side by side, took the next task off the Calendar with the one before it, kept chained cards on the board until all were done, and listed slipped tasks under their chain.

**Decision.**
1. **One drag engine** (`CalendarNode/calendarDrag.ts`) carries everything onto or on the Calendar: a task (from a Todo row, a task card's corner, a canvas card, the list and layer rows, a Month chip, or moved and resized on the Calendar), an event (once or repeating, moved, resized or its canvas card) and a habit (moved on the Calendar or its canvas card). One target rule (the step, the day, the edges, the spot it was grabbed by), one look (the ghost with its kind mark and time line, the package from outside, the original stepping back), one cursor, one "let go outside" rule, one hold until the board has the new place. Calendars register as surfaces (the slot under a point, what a drop does); the Week/Day and the Month are surfaces. The browser drag is not used for any of these. Every move changes the board, so the move sound plays for every kind.
2. **One overlay at a time** (`ui/oneOverlay.ts`): a right-click menu, an info card, the event card and the Calendar's own popups claim the screen; opening one closes the one that was open, anywhere in the app. Pickers inside a card are part of it. A right-click on a card's backdrop closes it and reaches what is under it.
3. **Kind marks** (`ui/kindIcons.tsx`): a task, a one-time event, a repeating event, a habit, and the red replan of a missed task, in the top-right corner of Calendar blocks and canvas cards and on the drag ghost. Blocks, events and the ghost start exactly on their time line; the small gap between blocks is at the bottom.
4. **The Calendar's menu button** belongs to the Calendar's header and is there in every view; each view gives its own items.
5. **Connections are only drawn.** A connection between cards is a line the user draws to show an order. It stays in the board as it is (an edge, `task.next` → `task.activate`, so older boards and apps read it) and it does nothing: a task is on the Calendar only at its own time; moving, unscheduling, finishing or "Won't do" of one task never changes another; done cards leave the board on their own; slipped tasks are listed one by one. Making a task after another (the card's "Add next", the CLI) gives it its own time where the one before ends.
6. **Nothing moves when this lands.** Tasks that had a time only through a chain are given that time as their own, once, when the board opens (computed by the old rule, kept only for this step); a board that has none is not changed.

**Consequences.** The separate drags of Decisions 58/60/61 and the "after …" line under chained blocks are replaced. The tours' lines about chains ("waits on chain", "after", "put plans in order") change with the next release's tour voice. The connection dots on cards are smaller and show on hover; dragging from them is as easy as before (the same reach).

**Addendum — performance (owner, 2026-11-22: "stuttery and laggy … search for the root cause and fix it from its roots").** Profiled in a real browser (the React development build the owner tests, at 4x CPU slowdown; CPU profiles, frame times and a browser trace). The causes and the rules that follow from them:
1. **No layout read while the pointer moves.** The engine hit-tested the page with `elementsFromPoint` on every pointer event and frame (a forced layout each time: 0.5 s per drag). Surfaces are measured once when a drag starts (`measure` / `release` on the surface), again only after a scroll, a wheel or a resize; the ghost layer reads its columns once per carry.
2. **No page-wide style change during a drag.** A cursor rule on `body` (and every element) during a drag restyled the whole page at its start and end (3,051 elements, 0.37 s). No style rule reads the drag marker: the element an item was picked up from keeps the pointer (pointer capture) and shows "grabbing"; `body` only turns text selection off (not inherited). A guard test reads the style sheets.
3. **A drop is drawn where it lands before the board changes.** The ghost stays in place and the original's place empties in the same frame; the board (which redraws every window) changes after that frame. Nothing flashes back to the old place.
4. **The step is 15 minutes whatever the zoom** (finer when zoomed in), like the old repeating-event drag the owner picked.
5. **A card is not redrawn by a move** (its React Flow wrapper ignores position-only props); the canvas's own layers (Dock, drawings, chassis) do not redraw with it; the Clock follows a carried item at low priority; the audio engine is made when the app is idle (it took 0.1 s inside the first drop).
6. **Pulling an edge redraws the block at its new times** (*superseded the same day:* a first version stretched the block by an attribute and drew its live times in a second style, which wrapped differently: "resizing is messing up the time"). The Calendar draws the pulled plan or event exactly as it will be after the drop (one drawing, redrawn only when the time changes by a step), so its text, size and times are already right while pulled and nothing changes on release; Esc puts it back. The pulled times count in the day's shared lanes too: an event pulled into the next one moves beside it while still pulled (it used to keep its full width and halve on release, its times wrapping onto a second line). Only the time line shows (no ghost box).
7. **The landed check reads the board as it is now.** For events and habits it read the board of an earlier render, so every event or habit drop waited for the 1.5 s fallback (and an event's edge pull then fell back). A drop is never left waiting on a paused frame (a short timer).
8. **Nothing has motion of its own when it lands** (owner, same day: the plan "getting bigger into the slot … buggy and annoying"; "the no-animation style of the repeating events"). No pop on landing and no press-in on a plan; the ghost stands where it lands and the block appears there.
9. **A canvas card moves like a repeating event** (owner, same day: carrying a canvas card onto the Calendar was "too slow" and its snap "too hard"). Causes: React Flow's edge auto-pan panned the canvas under the card while it was held over the Calendar (about 900 px a second: the docked Calendar in Classic is outside the canvas, the Free Calendar reaches past the window edge), so the card and the canvas were redrawn every frame and the hours slid away under the pointer; on the drop the card grew back to full size over the hours and flew across the canvas; the package popped in with a bounce and a spin and unpacked by growing (with a forced layout to restart its animation). Rules: while a card is carried toward a Calendar the canvas holds still over a Calendar and outside the canvas (auto-pan off, decided on pointermove before React Flow's own handler); a pan or zoom of the canvas during a carry re-measures the Calendars; the hidden card is not redrawn while it is over the Calendar (drawn at the pointer again the moment it leaves); the drop lands in the same moment as a move on the Calendar, the card goes back to its own place unseen and fades in there; its connection lines are hidden while it is in the box (they would end where it went in) and come back with it; the package fades in and fades into the slot (no bounce, no spin, no lid).
10. **The Clock follows a carried item with one small arc** (owner, same day: the task being moved on the Clock was "too slow and too stuttery"). The Clock window used to be drawn again on every step of the ghost (dial, lanes, the list and its measuring), at low priority (point 5), so under a steady drag it fell behind (57 ms, up to 0.3 s at 4x CPU) and jumped from step to step. Now the window is drawn again only when a drag starts and ends (which item is carried: its arc and list row step back, as on the Calendar), and `ClockCarriedArc` draws the carried item at the ghost's time in the lane it would take, gliding from step to step like the ghost (90 ms, from where it is drawn now, still for reduced motion). On a drop the carried arc hands over to the real one in the same frame.

Measured at 4x CPU in the development build, before → after: a plan moved on the Calendar lands in 0.47 s → 0.19 s; a canvas card dropped on the Calendar 0.73 s → 0.36 s; blocking work in a canvas card drag ~0.8 s → 0.19 s; slow frames while dragging a note 19% → 4%. What is left on a drop is the redraw of every window after a board change (development-build cost; a release build is several times faster).

## Decision 64 — Calendar sync with Google and Apple: one engine, run by the server or the app, never both (2026-11-22)

**Status:** Proposed. The owner asked on 2026-11-22 for free, open-source sync with Google Calendar and Apple Calendar, then asked: "is it better to do it in the app itself or on the server or on both? … not all people will have the server, and a lot of them will have the server and want to use it". The owner answered "Yes, write them" to the shape below. Requirements: [calendar-sync.md](../06-requirements/calendar-sync.md). Design drafts for the link screens come before any UI code.

**Context.** People keep appointments in Google Calendar or Apple's iCloud Calendar. They want them in KRNL0, and they want KRNL0's events and timed tasks on their phone's calendar. It must cost nothing. A paid middleman (Nylas, Cronofy, OneCal and the like) is out: it costs money and sees every event, against the privacy-first rule. Many owners run no KRNL0 server. Many do, and expect sync to keep working while the laptop is closed. Two copies of a sync running at once would send every event twice.

**Decision.**
1. **Three ways in, all free.**
   - **Calendar links (read-only).** An ICS address: Google's "secret address in iCal format", an iCloud public calendar, any `.ics` URL. No account and no sign-in. Plus Export and Import of a `.ics` file.
   - **Apple and any CalDAV calendar (two-way).** iCloud (`caldav.icloud.com`) with an app-specific password the owner makes at appleid.apple.com. The same code works for Nextcloud, Fastmail and others. Library: `tsdav` (MIT).
   - **Google (two-way).** The Google Calendar API (free, with high quotas), signed in through OAuth for installed apps (loopback redirect and PKCE).
     - Scope: the narrowest that works. To check before building: `calendar.app.created`, which gives access only to calendars KRNL0 made itself.
     - The Google Cloud project is the owner's. Until Google reviews the app, sign-in shows "unverified app" and at most 100 accounts can link.
     - The project is kept "In production": in "Testing", Google's tokens expire after 7 days.
   - ICS parsing and repeat expansion: `ical.js`. Writing ICS: `ical-generator`. Both are open source.
2. **No KRNL0 feed for Google or Apple to subscribe to.** Google fetches a subscribed feed from its own servers, so the home server would have to be on the public internet with a real certificate. Google also refreshes a feed only every 8–24 hours. KRNL0 writes through the API or CalDAV instead.
3. **One engine** in `src/shared/calsync/`, with no Node or Electron imports (like `src/shared/sync/`, server-sync NF2).
   - It turns KRNL0 events and timed tasks into calendar events and back.
   - It keeps the matching list, finds what changed on each side, and applies Decision 53's clash rules.
   - Each host gives it network access, a secret store, the clock and the board. On the desktop, changes take the `krnl` commands' own path: load the board file, change it, save it and tell the window (`notifyBoardChanged`), which merges it with its own unsaved edits (Decision 34). Nothing else writes `board.json` (hard rule 5).
4. **Two hosts.**
   - **The desktop app** runs it in the main process, next to the board's one write path, while the app is open. Changes made while the app was closed are caught up on the next start.
   - **The KRNL0 server** runs it as a built-in background device. This is a headless sync client: it reads and writes boards through the normal sync protocol like any other device, so the server gets no merge of its own (Decision 51 keeps merging in `boardMerge`).
   - The engine ships in the KRNL0 release beside the website bundle, and the server release pins it (Decision 52). App and server run the same code.
5. **One runner per link, chosen by a rule, never by who is online.**
   - The server runs a link when a server is connected and reports `calendarSync` in `GET /api/v1/server`. Otherwise the desktop that made the link runs it.
   - When the server is offline, the desktop does **not** take over: two runners would duplicate events. Changes wait on both sides and catch up.
   - A server too old to report the capability leaves the job to the desktop.
   - Without a server, two desktops have separate boards, so each runs its own links.
6. **Links and the matching list travel with the board; secrets never do.**
   - A board gets an optional `calendarLinks` list. Each link holds the provider, the remote calendar, which runner it has, and the owner's time zone. For each item it holds the remote event id, its version tag and a hash of what was last sent.
   - The list syncs like the rest of the board. A handover from desktop to server (or back) therefore knows what was already sent and sends nothing twice.
   - Passwords and tokens stay in the OS keychain (`safeStorage`) on the desktop and encrypted in the server's data folder. They are never in `board.json` and never logged. They go only to the provider and, once, from the app to its own pinned server.
7. **Handover is silent.** Connecting a server hands each link's secret to the server over the pinned connection and makes the server its runner. The desktop keeps its keychain copy. Disconnecting makes this desktop the runner again, from that copy; if it never had a copy, it asks to link again. No notice is shown (owner's rule: no technical notices).
8. **KRNL0 writes only into its own calendar.** Linking Google or Apple creates a calendar named "KRNL0" ("KRNL0 · <board>" when there are several boards), and KRNL0 writes only there. The owner's other calendars can be added as read-only. Unlinking leaves that calendar for the owner to keep or delete.
9. **What goes where.**
   - **Out:** events (once and repeating, with their skipped and moved days) and tasks that have a time (`scheduledFor` and their length). Never habits, the timer, the time log, or notes beyond an event's name and place.
   - **In:** changes to those. New events made in the KRNL0 calendar become events, never tasks (Decision 62). Editing a task's copy changes the task's time or name. Deleting a task's copy takes the task off the Calendar but never deletes it from Todo.
   - A repeat KRNL0 cannot express (monthly, every second week, a set count) is shown read-only and edited where it was made.
   - Read-only calendars are drawn as events on their own layer.
10. **Time zones.** KRNL0 keeps local dates and times. A link stores the IANA time zone of the device that made it, because a server in Docker usually runs in UTC. Every event is sent with that zone, so a server never shifts the owner's times.
11. **When it checks.**
    - After a KRNL0 change, it is sent within a few seconds.
    - From the provider: Google's sync token, and CalDAV's sync token or ctag, every 2 minutes while the runner is up.
    - Calendar links every 15 minutes, with `ETag` / `If-Modified-Since`.
    - No push from Google: its notifications need a public address.
12. **Google sign-in starts on a desktop.** Google sends an installed app's sign-in back to the user's own computer, not to a home server's private address. A server-run Google link is therefore made once from a desktop app and handed over. Apple's password is just a form and can be typed on the website. Linking Google from the website alone is left open.
13. **CLI** (hard rule 8): `krnl cal link ics <url>`, `krnl cal link apple`, `krnl cal link caldav <url>`, `krnl cal link google`, `krnl cal links`, `krnl cal sync [<link>]`, `krnl cal unlink <link>`, `krnl cal export [--out <file>]`, `krnl cal import <file>`.
14. **Order of work.**
    1. The engine with the desktop host: calendar links and `.ics` export/import.
    2. Apple and CalDAV, two-way.
    3. The server host (krnl0-server).
    4. Google, two-way.

**Built (2026-11-22, P1, P2, P4 on the desktop).** The two-way engine is `shared/calsync/mirror.ts`: a pure reconcile of the board's items (events, planned tasks), the KRNL0 calendar's entries and the matching list (UID, where it lives, ETag, a hash of each side at the last sync). It works on one neutral item (`ExportEvent` with its UID), so each account only needs an adapter (`main/calendars/remote.ts`): **iCloud and CalDAV** through `tsdav` 2.5.0 (entries as one VCALENDAR each), **Google** through its Calendar API in JSON (`events.import` keeps KRNL0's UID; repeats as RRULE/EXDATE lines; a moved day patches that instance). Google CalDAV was not used: it cannot make a calendar, and the API is better documented. A clash on the same item within one check goes to the calendar's version. Sign-in secrets (app password, Google refresh token) are sealed per account in `calendar-links.json` in the app's data folder; the window's card sends the password over its own IPC call, never as `krnl` argv. Google needs the owner's OAuth client (scope `calendar`, sensitive: Google's review), passed to the build.

**Rejected.**
- *Desktop only:* changes made on the phone website would wait until a laptop is opened, and website-only owners would get nothing.
- *Server only:* most owners have no server.
- *"Whoever is online runs it":* after a brief outage, two runners would each send the same events.
- *A paid sync service:* costs money and sees every event.
- *Native EventKit:* macOS only. iCloud CalDAV already reaches Apple Calendar on every Apple device.

**Consequences.**
- New work in krnl0-server: the headless device, its secret store, the capability flag, and pinning the engine.
- The board gets an optional field, with no schema bump. An older KRNL0 must keep `calendarLinks` it does not know (Decision 52, point 2).
- The Calendar's layers gain one for read-only calendars (`linked`). All-day events of other calendars are chips in the existing ANY TIME strip, not a new row.
- The owner creates and keeps the Google Cloud project.
- The feature ends with a tutorial ("Your other calendars") and designed release notes.

---

## Decision 65 — Smooth canvas: one steady GPU layer, a sliding grid, no page-wide style checks (2026-11-24)

**Context.** The owner (2026-11-23): moving around the Free canvas stuttered, and some windows (the Calendar, text) flickered while it moved, "like a VA monitor". Requirements: `docs/06-requirements/canvas-smoothness.md`. Four causes were found in the pan path:
1. Decision 61 turned `will-change: transform` on the viewport on at the first pan frame and off 160 ms after the last one. Each switch rebuilds the whole canvas picture (once into its own layer, once back), so every pause in a trackpad or wheel pan hitched twice. Text in its own layer is smoothed differently from text drawn on the page, so text-heavy windows visibly changed at each switch: the flicker.
2. React Flow's `<Background>` moves its dot pattern by changing the pattern's `x`/`y`: both full-screen dot layers were drawn again on every pan frame, and tiny dots at fractional offsets shimmer.
3. A trackpad pan moves the viewport by fractions of a pixel; a layer drawn between pixels is blurred a little differently every frame (text shimmer).
4. `CanvasFlow` and `useViewportPersistence` subscribed to the store's viewport, which is written at the end of every pan and zoom: the whole canvas component re-rendered there.
5. **The main cause of the lag when a pan starts (measured, 2026-11-24).** A trace of the built app on the owner's 240 Hz screen showed a 23 ms style recalculation of the whole page inside the mouse-down of every drag. The one-line rule for controls in `tokens.css` (`:where(button, …):where(:not(:has(div, p, [class*="hint"], [class*="desc"])))`, since v0.11.0) tests a class *substring* inside `:has()`, so Chromium re-checks the whole canvas on **any** class change anywhere: React Flow marking the pane `dragging`, a card becoming `selected`, Decision 61's `is-canvas-moving`. Removing only that rule took the cost from 25 ms to 0; no other rule mattered.
6. Hovering a window set `hoveredNodeId` (wires drawn bold), a ~4 ms React render; during a pan the windows slide under the pointer, so it fired mid-pan. And the `krnl-pointer-held` class on `<html>` (for embeds) made React Flow's layout read at pointer-down walk the page (~4 ms).

**Decision.**
1. **One layer, always.** `.krnl-canvas .react-flow__viewport { will-change: opacity }` for as long as the canvas is shown (Free and the Station cell that embeds it). A pan only moves that layer. The hint is opacity, never transform: a `will-change: transform` layer keeps the scale it was first drawn at, so a zoom stretched a soft picture and a timed redraw snapped it sharp after (the owner, same day: "a blur flickering effect when zooming"). Measured on the owner's board with screen captures mid-zoom: the opacity-hinted layer is as sharp mid-zoom as at rest (edge variance 675/708 vs 635/666), pans at p95 4.3 ms, and zoom frames stay under 13 ms. No class toggles and no timers.
2. **Whole pixels.** On every move the remainder of the viewport's translate to the next device pixel is taken back with the CSS `translate` property on the viewport (under half a pixel; React Flow keeps writing `transform`).
3. **The grid slides** (`Canvas/CanvasGrid.tsx`): the same two dot layers (32 / 160 flow units, same sizes, colours and phase) are drawn into one SVG one tile larger than the canvas on each side, drawn again only when the zoom changes, and moved by a GPU `translate3d` (snapped to device pixels) from a React Flow store subscription, with no React render on pan.
4. **No re-render at a move's end.** `CanvasFlow` reads the saved viewport once as React Flow's starting point; `useViewportPersistence` is a store subscription (same 500 ms debounce, Decision 7).
5. **`:has()` never tests a class substring.** The one-line rule names its wrap parts (`.hint`, `.desc`, `.col-desc`, `.st-row__hint`, …), the same list as `WRAP_PARTS` in the dev overflow guard; a test fails on `[class*=` / `[class^=` / `[class$=` inside any `:has()` in the renderer's CSS, and when the two lists differ. A new hint or description part inside a control is added to both.
6. **Nothing reacts to hover while a button is held** (windows do not set `hoveredNodeId` mid-drag), and `krnl-pointer-held` is set only when the page holds an iframe.

**Measured** (built app, the owner's board, middle-drag after 5 s idle, 240 Hz): installed v0.16.1 — first movement 26–59 ms after the press, 5–7 freezes over 20 ms per drag, longest 33–54 ms; with this decision — first movement 3–8 ms, no freeze over 20 ms, longest 8–12 ms, 95 % of frames at 4.3 ms. The probe and trace scripts drive the app over the Chrome DevTools Protocol (real input events), not the screen.

**Supersedes** Decision 61 §2's "the canvas moves as one picture while it pans or zooms (… sharp again after)": the picture is now kept, not switched per gesture.

**Rejected.**
- *Keep the per-gesture switch with a longer timeout:* fewer hitches, but each switch still flickers text.
- *No layer at all (before Decision 61):* every pan frame redraws every window on the canvas; a big Calendar made that slow.
- *Re-render React Flow's `<Background>` less often:* it owns its pattern position; it cannot slide without a redraw.

**Consequences.** Text on the canvas keeps one kind of smoothing at all times (the layer's), also at rest. A rested zoom costs one redraw. The viewport bus (`rfToScreen`) and drag geometry are unaffected (the pixel correction is under half a pixel).

**Amended 2026-12-08 (canvas-smoothness F13–F14).** Wheel notches glide (~60 ms, the first step inside the wheel event). Tried and taken out the same day: scaling every window as drawn while the zoom moves (`will-change: transform` on each window, sharp 200 ms after). It made zooming far cheaper (GPU raster ~7 → ~1 ms a frame, 4.2 ms frames on a 240 Hz screen: Chromium keeps far-apart windows on layers of their own, so only a hint on each window reaches them), but the owner saw blurred windows and asked to remove the blur. Sharp text stands (F2); nothing inside the canvas carries a transform hint (F14).

---

## Decision 66 — New cards find a free spot; Easy mode is retired (2026-11-25)

**Status:** Accepted (owner, 2026-11-25).

**Context.** Tasks added one after another step right along the canvas and ran into the Calendar window (1400 tall since Decision 60), drawn on top of it. Separately, the owner asked for Advanced to be the only mode, also for boards still set to Easy.

**Decision.**
1. *One placement rule* (`src/shared/spawnPlace.ts`, pure, used by the renderer and the sys CLI): when the app picks a card's place, it keeps the usual spot if free, else takes the nearest free spot right of, left of, under or above whatever is in the way (searched a few steps deep). Obstacles: the windows of the row at their **drawn** place and size (the same math as CanvasFlow: `motherRowXs`, the most common row y, Station-hidden windows left out), and every card on the same canvas except frames. A place the user picks (drop, paste, `--at`) is never moved. In the renderer it is `addNode(node, { clear: true })`.
2. *Easy is retired.* `migrateRetireEasy` (first step of `migrateBoard`) drops `uiMode: 'easy'` and keeps Easy's stopwatch (the Pomo window gets `config.mode = 'observe'` unless a timer mode was picked); the seed has no `uiMode` and its Pomo window starts on Stopwatch (`mode: 'observe'`, as Easy did; owner, 2026-11-25); Settings has no Mode card; the `modes` tour is Easy-only (never listed); `setUiMode('easy')` and `krnl settings mode easy` do nothing. No schema change: `uiMode` stays an optional field, so older versions still read the board.

**Consequences.** A board synced from an older version that still says Easy is migrated on load again. The Easy branches in components are dead code behind `isEasyBoard` and can be removed in a later clean-up.

## Decision 67 — A phone on its side is a dock; windows you place yourself; More is a popup (2026-11-25)

**Status:** Accepted (owner, 2026-11-25: design "KRNL0 phone sideways · Dock", direction D, "also on iPad").

**Context.** Turned sideways, a phone is 568–932 px wide and only ~320–430 px tall, so the web app took the iPad layout (side rail, a header, two columns built for ~700 px of height): half of it was off screen and most of it could not be reached. The phone's More opened a whole page for two rows.

**Decision.**
1. *A fourth form factor, `dock`* (`useFormFactor.ts`): a coarse pointer, landscape, at most 500 px tall. No header, no tab bar: a slim rail (Today, Todos, Week, Habits, More) and the views beside it. Today is two windows side by side (Todo | Clock by default).
2. *Windows you place yourself* (`Mobile/WindowSlots.tsx`): a slot holds one of the board's windows; the window's name (`nodes/WindowName.tsx`, the one `.kw-title` every window uses) becomes a button with a chevron only inside a slot (`WindowPickContext`), and opens a short list. A pick already shown elsewhere swaps places (`chooseSlot`, pure), so a window, above all the Timer, is never mounted twice. The choice is per device (`localStorage`), never synced. The iPad's four Today windows use the same slots.
3. *The Timer pill*: on the dock, while no slot holds the Timer, a corner pill shows Start, or the task, time and Stop; its reading opens Focus.
4. *More is a popup* (`Popover` in `WindowSlots.tsx`), above the tab on the phone and beside it on the dock (where it also holds Settings). The `more` view no longer exists as a page; a stored `more` opens Today.
5. *Readable hours on a short screen*: `CalendarMinHourContext` (0 by default) sets a floor for an hour when the Calendar fits the day (Decision 60); the dock sets 20 px, so the hours scroll there instead of shrinking. A time row's label never shrinks (`.kw-range__label { flex-shrink: 0 }`).

**Consequences.** The rail has no board switcher or saved badge on the dock (the upright phone has them). Two windows of the same kind cannot be shown at once by design.

## Decision 68 — One touch rule: hold to pick up; KRNL0 owns a held gesture; the first layout is Reset's (2026-11-25)

**Status:** Accepted (owner, 2026-11-25).

**Context.** On the iPad the windows did not work by touch: a finger on a plan moved the page or the canvas instead of the plan, a drawn box moved the canvas too (#305), a pinch zoomed the Calendar, the canvas and the page at once (#306), the Clock's drag could not be stretched, a 7 px edge could not be grabbed, and the long-press menu opened while a task was being carried (#307). Every drag started on the press, and the browser or the canvas took the finger as soon as it moved. Separately, a new iPad opened on an old first arrangement, not My layout as Reset makes it: the layout is per device and never synced.

**Decision.**
1. *Hold to pick up* (`holdToDraw.ts`): `beginCalendarDrag`, the one drag engine (Decision 63), waits for a still finger (450 ms) when the press is touch; then the box shows at once. A finger that moves first is a scroll. Mouse and pen are unchanged.
2. *A held gesture is KRNL0's* (`ui/touchGesture.ts`): `ownTouch()` while held; one window-level, capture, non-passive `touchmove` (and Safari `gesture*`) guard, installed at start, stops the page's scroll and pinch and keeps the event from React Flow's pane, so the canvas neither pans nor zooms.
3. *Finger-sized edges* (`edgeZonePx`): 16 px for a finger, 7 for a mouse; under 48 px the lower half stretches a block.
4. *Menu and hold agree*: a hold lifted in place dispatches the item's own `contextmenu`; the web long-press (`src/web/touch.ts`) does not fire while a gesture is owned, and closes its menu (`closeCurrentOverlay`) when the finger moves on after it opened.
5. *A pinch on the hours stops there* (WeekView: `stopPropagation`, `preventDefault`, `gesture*`).
6. *Spring-loaded Calendar tab* (MobileShell): while a Calendar drag runs, resting over a `data-spring-view` tab for 450 ms opens it; a Calendar registered mid-drag is measured on the next move.
7. *The on-screen keyboard* (`src/web/keyboard.ts`): `visualViewport` gives `--kb-inset` (the shell's bottom) and lifts a fixed card holding the focused field; `interactive-widget=resizes-content` for browsers that support it.
8. *First layout* (`withResetLayout`, `migrateFreshDeviceLayout`): a new board, and a schema-2 board with no layout mode, no geometry and no window places (a device's first copy), get My layout as Reset makes it.

**Consequences.** A touch drag now takes a short hold; a quick swipe always scrolls. The window-level non-passive listener makes touch scrolling wait for one cheap check. Desktop touch screens follow the same rule.


---

## Decision 69 — KRNL0 gives out views; other services show them (no screen code in KRNL0) (2026-12-03)

**Status:** Accepted (owner, 2026-12-03). Requirements: [views-api.md](../06-requirements/views-api.md); server side: krnl0-server Decision S14 and `docs/requirements/views-api.md`.

**Context.** The owner wants KRNL0 on TRMNL e-ink screens. A friend runs his own screen backend that also shows weather and stocks, and does not want KRNL0 as his screens' only backend. The first plan made the KRNL0 server the screens' backend and drew the pictures with app code (never committed). The owner and the friend chose **separation of concerns**: KRNL0 is a planner, not a screen dashboard; people without a screen should get no screen code and no screen updates.

**Decision.**
1. **KRNL0 offers data, not screens.** The KRNL0 server gets a read-only **Views API**: ready-to-show views (`today`, `week`, `timer`) for a scoped, read-only service key, with ETags, `nextChangeAt` and WebSocket notices. The screen's own backend — Terminus, TRMNL's service, a friend's backend — fetches a view, draws it with its own template and talks to its devices. KRNL0 has no device protocol, no rasteriser and no screen settings.
2. **The views are built by the app's own code.** A pure module `src/shared/views/` reads a board with the app's own rules (`selectSchedule`, `routineSpansOn`, `countOn`, `habitStreak`, the pomodoro state) and returns the views. It is built into the web bundle as `engine/views.mjs` (`VIEWS_API = 1`), which the server loads; so a board schema change and its views change ship together, and the server writes no board logic of its own (server Decision S1, amended by S14). The app can show the same views itself (`krnl view today`).
3. **Keys are managed in KRNL0.** A "Connected services" section in Settings (design drafts first) creates, lists and deletes service keys, and `krnl service-key …` does the same from the CLI (rule 8).
4. **Templates come later, outside KRNL0.** Starter templates for Terminus and TRMNL's service live in their own repository after the API exists (one per platform: they use different template variables and no shared import format).

**Not chosen.** The KRNL0 server as the screens' backend (screen code for everyone; cannot sit beside weather and stocks); a separate KRNL0 screens add-on (a second program, key, address and release train, rebuilding what Terminus already does); pictures from the API (the drawing code would return to KRNL0); raw board documents for services (every service would parse the board schema).

**Consequences.** The first plan's screen work (`src/shared/screens/`, `vite.screens.config.ts`, `scripts/screen-fonts.mjs`, `trmnl-screens*.md`, the `build:web` change) was never committed and is not part of this change; its board reading (`data.ts`) becomes the start of `src/shared/views/`. `build:web` gains only the views module: no fonts, no drawing code.

## Decision 70 — My layout is a split tree: drag onto an edge to split, onto the middle to swap (2026-12-03)

**Status:** Accepted (owner, 2026-12-03). Requirements: [split-layout.md](../06-requirements/split-layout.md). Issue #317. Supersedes the slot system of ADR 0008 § 4.2 and the two-row My layout of Decisions 54, 58–60 (Free canvas unchanged). Decision 69 is the Views API (another branch).

**Context.** The owner wants "the user to do the layout however he wants", and a new default where the Calendar runs from the very top to the bottom with Clock, Timer and Todos stacked beside it (draft A of three, picked on the layout drafts canvas; drafts B and C must be possible too). My layout today has fixed places (`stationSlot`: top-left … bottom-strip) in two rows of `react-resizable-panels` groups; windows can only swap places. None of the three drafts fits two rows.

**Decision.**
1. **A tree.** `layoutGeometry.station.tree` is `Split = { dir: 'row' | 'column'; parts: Array<{ share: number; item: Split | { window: StationWindow } }> }`. Rows are side by side, columns stacked; shares add up to 1. The leaves are the Station's windows (`pomo`, `todo`, `habit`, `calendar`, `clock`, `analytics`, `term`, `canvas`). Hidden windows are not in the tree; `station.hiddenAt` remembers each one's last neighbour and side, so showing it puts it back (F7).
2. **Pure model in `src/shared/splitLayout.ts`.** `defaultTree()`, `split(tree, window, target, side)`, `edge(tree, window, side)`, `swap`, `remove` (with close-up: a split left with one part is replaced by it; shares renormalised), `resize(tree, path, shares)`, `show/hide`, `fromRows(oldGeometry)` (migration), `isValid` and `print`. Every function returns a valid tree (NF3). The app and `krnl window …` both use it.
3. **Drawing.** A recursive `SplitView` renders a split as one `react-resizable-panels` `Group` (horizontal for a row, vertical for a column) with a `Panel` per part, nested as deep as the tree; the existing soft snap and minimum sizes apply per group. Each leaf is today's `StationCell` (window, handle, frame), looked up by kind, not by slot.
4. **Dragging.** The existing pick-up (`beginHold`, the handle) is kept. While a window is carried, the drop target under the pointer is found from rectangles measured once per drag (as the Calendar drag does, Decision 63): the window under the pointer and its zone (within a quarter of its size from an edge, at least 44 px; else the middle), or the Station's own edge band. Zones are not drawn: a see-through preview of exactly the area the window will take is (owner: "use the standard" — VS Code editor groups, browser tab docking; drafts D1–D3 on the layout canvas). It is drawn by the pointer handler on one overlay element: no React state per move (NF4). On release one model call changes the tree and one save writes it.
5. **Default and first layout.** `withResetLayout` and `migrateFreshDeviceLayout` (Decision 68) write `defaultTree()`: `row[ column[clock .37, pomo .27, todo .36] .31, calendar .69 ]`, with Habits, Analytics, Terminal and Canvas hidden, and set the Calendar mother's `zoom` to 2 (F9). `stationSlot` and `stationHidden` are no longer read; a board saved before keeps them (ignored) and gets its tree from `fromRows` on open (F10).
6. **Per device.** The tree lives in `layoutGeometry`, a per-device key (never synced, `shared/sync/shape.ts`).

**Not chosen.** (1) More fixed presets (drafts A, B, C as three more slot layouts): exactly what the owner did not want ("however he wants"), and Decision 60 retired presets for that reason. (2) A free grid (windows at x/y/w/h on a 12-column grid): overlaps and gaps need rules of their own, and resizing one window would not resize its neighbour. (3) A docking library (rc-dock, golden-layout, FlexLayout): tabs, floating panels and their own look and drag we would have to fight; `react-resizable-panels` is already in the app and nests.

**Consequences.** `SlotResolver`, the classic and the rows Station components and `stationSlot` go once the tree draws everything; `krnl window swap|show|hide|size` move onto the model; `krnl window move` and the tree print are new. The layout tour gains the edge drop. Free canvas, the phone shell and the window frames are unchanged.

## Decision 71 — Damaged, deleted and new are three different things; saves are durable; the server keeps history (2026-12-08)

**Status:** Accepted (owner, 2026-12-08: "make sure this never happens again ... we have a server, a local app and the terminal"). Requirements: [data-safety.md](../06-requirements/data-safety.md). Server side: krnl0-server Decision S15.

**Context.** A power cut right after a save left `board.json` as zero bytes (rename without `fsync`). The next start replaced the unreadable board with the seed, sync uploaded the seed as an edit, and the server, which keeps only the current revision and trusts every upload, handed the empty board to the phone. Reading the code for the fix found two worse paths of the same kind: an unreadable `board.json` or `boards.json` reads as `null` in the sync host, which the engine treats as "deleted here" and turns into a delete on the server.

**Decision.**
1. **Durable writes.** `writeFileAtomic` (and every other temp-and-rename in the app) flushes the temp file before the rename and the folder after it (best effort; Windows has no folder flush). Time log appends are flushed.
2. **Three states in every reader.** A board or list file is *missing* (ENOENT), *unreadable* (locked, damaged) or *a board*. Only *missing* may mean "deleted" or "new". The sync host throws `DocUnreadableError` for an unreadable document; the engine skips that document for the round and never deletes it.
3. **Recover, don't seed.** `loadBoardFrom` keeps a damaged file aside and loads the newest good candidate: `<board>.bak` (durable copy of the previous good file, at most every 10 min), `backups/daily/` (14 days), `backups/board-v*.json`, and for the open board the sync base. The result is written back and a `recovered` marker (`<board dir>/sync/recovered/<doc>.json` holding the recovered body) is left for sync. Only with no candidate is the seed used, and it is marked the same way.
4. **A recovered board merges, it does not upload.** When the engine finds a `recovered` marker it downloads the server's copy and merges with the recovered body as the base (`mergeBoards(recovered, local, server)`), so the server's newer content wins and only edits made after the recovery travel. Then the marker is removed.
5. **The server refuses a silent wipe.** A board upload that replaces a board with content by an empty board (only mother windows, nothing in them, no edges) is refused (`409 wipe`) unless the request says `X-KRNL0-Intent: reset` (Settings › Reset board, `krnl board reset`). Deleting the `boards` list is refused. New clients treat `wipe` like a recovered board (take the server's copy and merge); older clients see a conflict, merge, are refused again and pause, so they never apply it.
6. **The server keeps history.** Each document keeps its last 50 revisions (bodies `<doc>.r<rev>.json`; a delete keeps them too). `GET /api/v1/docs/<name>/history` and `POST /api/v1/docs/<name>/restore { rev }` (restore writes the old body as a **new** revision, so every device pulls it), `krnl0 docs history|restore` on the server and `krnl sync history|restore` in the app.

**Not chosen.** (1) A journal / write-ahead log for board.json: more moving parts for the same guarantee that `fsync` + `.bak` already give. (2) Refusing any upload that removes "a lot": a real clean-up would be refused; only the empty board is unambiguous. (3) Telling the user about the recovery (owner rule: no technical notices); `krnl board info` and the log say which copy was used. (4) Restoring a server backup with `krnl0 restore` for single-board mistakes: it moves every document's revision backwards, which clients ignore (`base.rev >= rev`).

**Consequences.** Sync engine gains the `recovered` path and the `wipe` reason; `SyncHost` gains `recovered(name)` / `clearRecovered(name)`; `DesktopHost.read` throws for unreadable files; the transport sends the reset intent. The server's `sweep()` keeps history bodies and removes only bodies newer than the meta (crash leftovers). Server backups grow by the history (about 50 × board size per board).

## Decision 72 — Analytics as posters: one big figure, one big chart, a colour per measure (2026-12-09)

**Status:** Accepted (owner, 2026-12-09: "complete overhaul of the UI, minimize the text and exaggerate the visuals … keep the same categories"; picked draft A "Poster" of four on the canvas "KRNL0 Analytics redesign — drafts", with "use more colors in it"). Requirements: [analytics-window.md](../06-requirements/analytics-window.md) F16–F21. Supersedes the composition parts of Decisions 57–58 (summary sentences, title rows, one hue per chart); the frame of Decision 59 stands.

**Context.** The Analytics pages were a grid of equal cards, each with a title row, and the Summary was a headline and a list of sentences. The owner found it outdated, wordy and out of place in the app.

**Decision.**
1. **A page is one element** (`[data-page-item][data-page-id]`, `Pages.tsx`), one per page in PagedView, so pages snap whole and a dropped page (Easy) or a hidden card leaves no gap. `guide.ts` gives each card a page and a role: lead, main or tile.
2. **Poster layout** (`analytics.css`, container queries on the page): the big figure (`Hero`) and its figures, the main chart filling the rest, small charts in tiles. Wide: a left column (figure, tiles) beside the main chart.
3. **Plain HTML charts** (`PosterCharts.tsx`): columns with round gridlines and a dashed average, a weekday × hour grid, a year of days, labelled rows, a band, bullet rows (plan outline, spent fill, over in rust), plan columns, stacked tag columns, now-and-before bars, habit days. No SVG sizing loops; every chart fills its box.
4. **A hue per measure** from theme colours pulled toward the theme's ink (`--an-focus`, `--an-tasks`, `--an-habits`, `--an-sessions`, `--an-plan`, `--an-over`, `--an-break`). No colour literals in the Analytics files, so the app-wide theme being designed elsewhere carries over.
5. **Lists never hide items.** A list that does not fit flips in pages of whole rows (an inner PagedView); no "+N more".
6. Same card ids, view names, commands, CLI and data; `summarizeAnalytics` also returns the facts behind its sentences (`best`).

**Not chosen.** B "Bento" (tiles of numbers, the Summary showing only shapes), C "Tracks" (one shared day axis for every metric), D "Instrument" (clock-face figures, counted blocks): the owner picked A. Donuts and radar stay out (Decision 57).

**Amended (owner, 2026-12-09, "there is no rule, no design").** One layout standard for every page (analytics-window F22): row 1 the answer with its figures, row 2 the main chart with the small charts at its right; one left edge; four text styles; figures in a band of equal cells, label above number; a chart's switch in its title row; nothing centred; a quiet sentence when there is no answer yet.

**Consequences.** `PlainCharts.tsx` and `SummaryHero.tsx` are gone; the analytics chart library under `src/renderer/analytics/charts/` is no longer used by the window but stays for other consumers. The Analytics tour gains four steps (the answer, the colours, the measure switch) and waits for its voice (`voicePending`).


---

## Decision 73 — Google Calendar data never reaches an AI tool (2026-12-10)

*Numbering (2026-12-12): `main` owns Decision 73 for this calendar decision; the study-biometrics decision written in parallel on the health branch was renumbered to Decision 76.*

**Status:** Accepted (owner, 2026-12-10: "prepare all of this … the calendar thing"). Requirement: [calendar-sync.md](../06-requirements/calendar-sync.md) F23, NF10, UC-C7.

**Context.** Google's OAuth review of the KRNL0 Cloud project asked whether Google user data reaches third-party AI services that may train on it. KRNL0's assistant runs Claude Code on the user's own Claude account, and consumer Claude plans (Free, Pro, Max) may be used for training when the user allows it. KRNL0 cannot see that setting. `krnl board show --json` printed the whole board, Google events included, and the assistant could also open `board.json` with Claude Code's read-only file tools, which need no permission in `-p` mode.

**Decision.**
1. **Google data is defined once.** `src/shared/calsync/googlePrivacy.ts`: a Google link's name and events, and the board events made on Google's side in the two-way KRNL0 calendar (a mirror match keyed `e:<habitId>` whose UID KRNL0 did not make), plus the Google calendar names a sign-in lists during the command.
2. **`krnl` leaves it out of every reply.** `SysFacade.run` reads the board as it is on disk before and after the command (never recovering or writing it) and filters the reply: JSON keeps its shape, a record carrying a Google event is dropped, a Google link keeps its row with no events, a calendar name reads "Google calendar", and a text line about a Google event is dropped with a one-line note. This covers the terminal, the RPC socket, the headless CLI and the assistant.
3. **The window sees everything.** Only the window's own `sys:run` IPC sets `showGoogleData` (the Other calendars card needs names).
4. **The assistant cannot go around it.** `askClaude` starts Claude Code with `--tools Bash`, `--permission-mode dontAsk`, `--setting-sources project`, `--strict-mcp-config`, `--allowedTools Bash(krnl:*)` and `--disallowedTools Read(//**) Read(~/**)`. A live check on 2026-12-10 showed why each is needed: with only the first and the krnl rule, the owner's own Claude settings ("auto" mode, auto-approved read-only commands such as `cat`) and connectors (Gmail, Drive) still let it read `board.json`; with all of them, `cat`, `type`, `python` and `Get-Content` were refused and `krnl` still ran. The shipped `claude/CLAUDE.md` says never to read board files; `claude/.claude/settings.json` denies reading the board folder to Claude started in KRNL0's terminal.
5. **What stays.** KRNL0's own events and plans, iCloud and calendar-address links are not Google API data and stay visible. A KRNL0 item edited on Google's side keeps showing (it is the owner's KRNL0 item; Google holds a copy).

**Not chosen.** (1) Sharing Google data only with AI accounts that do not train (API key, Team, Enterprise, local models): `claude auth status` reports the plan, but the rule would depend on a setting KRNL0 cannot audit, and most owners use a consumer plan. Possible later, with KRNL0-hosted AI under a business account. (2) Filtering per command: over 100 commands print board data, and a new one would leak. (3) Keeping Google events out of `board.json`: sync to the owner's server and the phone need them.

**Consequences.** An assistant answering "what do I have next week" sees KRNL0's plans but not Google's events, and says so. A KRNL0 item with the same title as a Google event is also left out of command output (the safe side). One-letter titles are not matched.

## Decision 74 — One read standard for Analytics, Health and the coach (2026-12-11)

**Status:** Proposed (2026-12-11), waiting for the owner's OK. Number to confirm at merge (parallel branches may take 74). Requirements: [analytics-cli.md](../06-requirements/analytics-cli.md). Amends Decision 29 §6 (analytics reads) and Decision 76 §7 (what the assistant reads); builds on Decision 35 (time log) and the JSON-or-human rule of [ai-full-visibility-cli.md](../06-requirements/ai-full-visibility-cli.md) §3.

**Context.** The owner wants the in-app assistant to do the pattern work the deterministic code cannot: across habits, timer sessions, plans, calendar events, finished tasks, sleep and heart-rate load. An audit (analytics-cli.md §1) found the Analytics CLI narrower than its own window and partly broken (`tasksDone` is always 0 because the CLI drops the completion ledger; `--view patterns|calendar` and `--metric` are ignored), no way to get rows from several sources joined on time, no definitions of any number, two span stores (Analytics reads the timer history in `board.json`, Health and `time report` read the time log), three answers for the tag of the same span, four different JSON shapes and default ranges, and JSON briefs three times the size of their text that grow with the range.

**Decision.**
1. **One command shape** for every analytics-style read: `krnl <analytics|health|coach> <read> [--range N | --from D --to D | --date D] [--compare] [--json | --csv] [--fields] [--limit] [--offset]`. Each area has `brief` (start here), `days`, `sessions`, `explain`; Analytics adds `patterns`, `tasks`, `habits`, `tags`, `series`, `timeline`; Health keeps `session`, `day`, `nights`, `tags`, `insights`.
2. **One JSON envelope**, `krnl.read/1`: `schema, command, range{from,to,days,tz}, generatedAt, sources, demo, data, units, notes, more, truncated`. Fields are only added within a version (as the Views API, Decision 69). Errors stay on stderr with exit codes 1 / 2 / 3.
3. **One text renderer** makes the human/AI text from the same object, so text and JSON never disagree. A brief is at most 60 lines and 4 KB (JSON 8 KB) at any range; lists default to 50 rows and are cut at 16 KB with a `next` command.
4. **One glossary** (`src/shared/insight/glossary.ts`, pure) defines every metric: unit, meaning, computation in words, thresholds imported from the algorithms' constants, store, caveats. `explain`, the envelope's `units` and the prompt's table are made from it, and a test fails when an output field has no entry or a threshold drifts from its constant.
5. **Joined rows on fixed rules.** `analytics series --by day|hour|span` and `timeline` join sources by: local days; one span source, the folded time log, with the span id as the join key (the same in the time log, the pomo history and Health); a span split at midnight by minutes and counted as a session on its end day; health minutes turned into local time first; a night belongs to the day it ends on; habit ticks have a date and no time; one tag resolver for every reader; every read covers the open board (its `board.json` and `timelog/`), while health data belongs to the person and is the same for every board. Linked calendars and health are sent only when the read names them.
6. **Consent covers every health-derived number**, not only `krnl health …`. Health columns appear only when asked for; without the user's OK they are left out with a note and exit 0, a "no" is never asked again, and coach suggestions that use health are held back the same way. `health export` (per-minute CSV) is refused for an assistant.
7. **Finest grain for the assistant:** a span (with 5-minute bins) or an hour of a day; never per-minute samples. This replaces Decision 76 §7's "a brief, not samples" with "a brief first, then spans and hours when the question needs them, never minutes" (owner question Q1).
8. **A slot for the coach.** Both briefs carry `data.suggestions` (`id, kind, text, why, evidence[{metric, value, unit, n, range, command}], confidence, usesHealth, status, actions`); every piece of evidence names a command that prints it again. `krnl coach …` uses the same envelope.
9. **The assistant's patterns are hypotheses.** Its prompt says to give n, say when a pattern could be chance, never claim a cause, and offer a small test instead of a rule.
10. **Compatibility.** `analytics show|totals|streaks|summary` keep their JSON keys; `show --view` gets the data its name promises as added keys. Health is unreleased, so its reads move to the envelope directly.
11. **Order.** Analytics first (foundation, then reads, then joined rows), then Health on the standard, then the coach slot, then the prompt (analytics-cli.md, Plan).

**Not chosen.**
- *Let the assistant read `board.json`, the time log and `health/` files itself:* every join rule (midnight, UTC minutes, nights, tags, edits) would be re-derived differently each time, and consent could not be enforced.
- *One giant `krnl export --all --json`:* too big for a model's context and no definitions; summaries first, rows on request.
- *Rename existing fields to the unit-suffix rule now:* breaks tests and prompts for no gain; `units` says the unit instead.
- *Ship per-minute health rows to the assistant:* thousands of numbers that the briefs and spans already summarize, sent to the AI provider.

**Consequences.** One span store means Analytics' engine moves from the timer history in `board.json` to the folded time log (owner question Q2), which Decision 35 anticipated; a parity test guards the switch. Time report and Health adopt Analytics' tag rule (Q3). Every future source (the coach, a journal) adds glossary entries and columns, not new formats.

---

## Decision 75 — A study coach: research rules on your own data, one offer a day, every offer checked (2026-12-11)

**Status:** Proposed (design only; waits for the owner's OK). Requirements: [study-coach.md](../06-requirements/study-coach.md). Science: [study-coach-science.md](../research/study-coach-science.md) (branch `research-study-coach`). Number 74 is drafted on two other branches (analytics redesign, analytics CLI standard); this one may be renumbered at merge.

**Context.** The owner wants KRNL0 to be proactive: a few well-grounded suggestions (block length, breaks, when to do hard work, sleep) that come from the user's own history and improve as it grows, without heavy machine learning, because everything runs on the user's computer. KRNL0 has the data: the time log (spans, plans, completions), the timer's settings, habits, events, and with a Fitbit Air sleep, readiness and effort (Decision 76). Advice is already given in three places that do not know about each other (`adviceOf`, the Now coach line, each health finding's `suggestion`), and some of it rests on weak ground: the research review finds that a heart-rate climb inside a session is not tiredness, that calm hours are not necessarily good hours, that one night's HRV does not predict thinking, and that no block length is best for everyone. Most users will have no watch.

**Decision.**
1. **Research rules on personal baselines, not a model.** Each kind of suggestion is an entry of the research catalogue (SC-03, SC-12, …): what it looks at, a threshold, a minimum history, and when it must stay silent. The thresholds compare the user with their own baselines, which are medians and rates over windows that can be said in words ("your last 20 blocks", "14 nights"). No training, no hidden state: every number can be shown and every threshold lives in one place (`COACH_PARAMS`, registered in the analytics CLI glossary).
2. **The first ten, no-watch first.** Phase A: a break after a long stretch (SC-03), tasks take longer than planned (SC-12), too much planned today (SC-14), a cue for a habit (SC-50), no day off / a heavy week (SC-41/40), late-night work (SC-23). Phase B: a lighter day after a short night (SC-20), a short week of sleep (SC-21), hard work in your good hours (SC-10), another block length (SC-02). Effort is only ever a second clause, never the reason; block length is only ever an experiment.
3. **Quiet by design.** Fourteen days of learning first; at most one proactive suggestion a day at a natural moment; the break nudge is the only one during a block and can be turned off; cooldowns, three dismissals switch a kind off for 30 days, five ignored in a row slow it down; quiet hours; silent on days off, in crunch periods, on demo data and with stale data. Never a sound, a notification or a pop-up. A list of words the coach may never use (conditions, "stress", body numbers, sleep stages, predictions, causes) is checked by a test.
4. **Every offer is checked.** Try it records an exposure with one outcome fixed in advance and the research's design: alternating weeks for settings, days chosen by lot for day-level suggestions, held-back nudges for the break nudge, before/after as the weakest fallback. The verdict (helped, no clear difference, seemed worse) needs an interval from a seeded bootstrap or exact permutation to exclude zero and a practical threshold to be passed; it decides what happens next (keep, quiet for 90 days, offer back). Adherence is always reported.
5. **Pure, shared, fast, deterministic.** `src/shared/coach/` holds all logic; `src/main/coach/` loads files for IPC and the CLI. A year of history runs in under 15 ms (ceiling 50 ms); the coach never reads health minute files (the health side keeps per-session summaries). All randomness is seeded by ids, so the same input gives the same output.
6. **Its own memory, with the board.** `<boardDir>/coach/log.jsonl`, append-only, each event marked when health fed it; user answers come from the window or the user's commands, derived events from the main process (idempotent). Part of `health export`; `health forget` blanks its health-fed events; sent only to the owner's own KRNL0 server (Decision 77), redacted there too on forget.
7. **One voice, one shape.** The coach replaces `adviceOf`'s advice and the Now coach line, and gives `krnl health brief` its "What to try"; health findings stay descriptions. Suggestions are the analytics CLI standard's shared `Suggestion` slot, so the window, the timer, `krnl coach` and both briefs read the same thing.
8. **The AI proposes, the engine decides.** The assistant reads `krnl coach brief` (under the health consent of Decision 76: without it, sleep and effort are left out of the computation and the reply says so), explains in words, and never states a pattern as a finding; testing its hypotheses with a false-discovery register comes later (SC-60).

**Not chosen.**
- *A learned model (boosting, a small neural net, reinforcement learning):* needs far more data than one person makes, cannot say why, and is hard to test.
- *Learning the best block length from history (a first draft of this decision):* in Pomodoro mode the length is chosen by the user, so history only shows the chosen length; comparing lengths a person picked on different days compares different days. Only an experiment can answer it.
- *Decaying counts with a half-life (also the first draft):* fine statistically, but "your last 20 blocks" can be said and checked; a weighted rate cannot.
- *A bandit that explores on its own:* changing someone's timer without asking breaks trust; exploring happens only in experiments the user starts.
- *Several suggestions a day, or breaks timed by the heart-rate climb:* against the research (one a day; a rise is not tiredness).
- *Each surface keeping its own advice:* the window, the brief and the timer would contradict each other.

**Consequences.** The time log may gain an optional `targetMin` on `span.closed` (additive; owner to decide). `adviceOf`'s break advice and the climb-based "break here" become descriptions; the Health window's own words ("best hours", "a good day for deep work") are for the owner to reconsider. New: a `krnl coach` command group (rule 8), IPC `coach:get` / `coach:act`, a crunch flag and a day-off mark if the owner wants them, a coach step in the Timer and Health tours, and `health/summaries.json`. The UI is designed as HTML drafts at the windows' true sizes before any code.

**Amendment — coach v2 built (2026-12-11, owner: "build it"; coach-v1 was rejected as "a small bubble at the bottom ... not enough").** The coach is a headline feature with a place of its own: a **Coach view** in the Health window (what it learned, with the comparison and how sure; what it is trying, an experiment as four week columns; what came of each idea), shown even without a watch. In **Now**, a time-on-task ring sits beside the watch and the coach line becomes a **coach box with one fixed height** in five states (break due, rate the block, an idea, an experiment's week, on track); its words come in several lengths and the longest that fits is shown, measured after every resize, so nothing is cut. A **main-process coach service** (`src/main/coach/`, IPC `coach:get`) writes what is due and what is shown; every answer goes through `krnl coach …` (sys:run), so the window and the terminal are one path (rule 8). New log event `rated` (one-tap Hard / Okay / Good, `krnl coach rate`). Decided without the owner, and written here: the Coach view asks at the "open" moment even while a block runs (looking at it is a natural moment); history keeps each idea's headline in its `shown` event; below 380 px wide the small header watch steps aside so four views fit. The timer's own coach line waits for its own draft.

---

## Decision 76 — Study biometrics: Google Health read into minutes, scored against your own calm (2026-12-10)

*Numbered 73 while it was written (2026-12-10); renumbered 76 on 2026-12-12 because `main` gave 73 to the Google Calendar decision. Older commit messages and notes call it Decision 73.*

**Status:** Accepted (backend 2026-12-10; the Health window 2026-12-11). Requirements: [health-biometrics.md](../06-requirements/health-biometrics.md).

**Context.** The owner wants a biometric tracker for study sessions: the Fitbit Air's heart, sleep and steps beside what KRNL0 knows about the work. The Fitbit Web API was turned off on 2026-11-02; its successor is the Google Health API (`health.googleapis.com/v4`). An unverified Google Cloud project is capped at 100 users for its whole life (Google: the cap "applies over the entire lifetime of the project, and it cannot be reset"), in Testing and in production; lifting the cap needs a paid third-party security review. In Testing, refresh tokens expire after 7 days. KRNL0 is open source and will not pay for verification now.

**Decision.**
1. **Two ways in.** *Shared*: the owner's client in the build (`KRNL0_HEALTH_CLIENT_ID` / `_SECRET`, a project apart from the calendar's so health never touches the calendar's verification or eats its 100 slots). *Own*: the user's own project, set up with `krnl health setup` and read from Google's downloaded client JSON (`installed` or `web`), sealed in the keychain. Both use the installed-app flow: system browser, loopback `127.0.0.1`, PKCE.
2. **Read-only, narrow scopes.** `googlehealth.health_metrics_and_measurements.readonly` is required; activity, sleep and settings are optional and each turns off only what needs it.
3. **One adapter file** (`src/main/health/googleHealth.ts`) holds every wire fact. `list` with a `filter` per UTC day, folded to minutes locally (the heart-rate roll-up's field names are not documented). Tolerant parsers. `krnl health probe` dumps the raw shapes of one day.
4. **Stored per minute, outside the board.** `<boardDir>/health/`: minutes per UTC day, daily values, state. Shared by every board of the folder, not in board backups. *Amended by Decision 77:* sent to the owner's own KRNL0 server when sync is connected. Tokens in `userData/health-auth.json`, sealed.
5. **Load, not stress.** The session score is heart rate only: still minutes (no steps, 8 settled minutes after walking) compared with your own calm still minutes outside work and sleep (median and MAD per 4-hour block, 28 days). Load 0–100 = 100 × (1 − e^(−bpm over calm / 12)); the share of calm minutes below the session (a percentile) is given beside it. A percentile alone was tried first and put nearly every session at 95–100. Fitbit's HRV is taken at night, so HRV is readiness only (log RMSSD, 7-day mean against a 28-day band, after HRV-guided training practice); daytime HRV, if a device ever gives it, is an extra.
6. **Pure analytics** (`src/shared/health/`), scored on read so late data is always counted. Findings need a minimum n, carry their effect size and confidence, never claim a cause, and are capped at 6.
7. **AI reads a brief, not samples.** `krnl health brief` is the assistant's entry point (about 60 lines, or JSON), with drill-down commands (`sessions`, `session`, `day`, `tags`, `insights`). The in-app assistant's prompt and a skill say when to use which.

**Not chosen.**
- *The KRNL0 server holds one client and proxies Google:* the same 100-user cap, plus everyone's health data passing through a server.
- *Paying for verification now:* $500–$5,000 a year for an open-source project not yet in production.
- *Live heart rate over Bluetooth* (the Fitbit Air broadcasts it): a later step for the live session view; it gives no HRV or history. *Taken up on 2026-12-12 as an addition, not a replacement: see the amendment "live heart rate over Bluetooth" below.*
- *A stress score sold as such:* heart rate rises with caffeine, heat and illness; "load" says what it measures.

**Privacy and Google's Limited Use rules.** Health data is stored on the device only. The in-app assistant reading `krnl health …` sends that text to the user's AI provider, which Google's User Data Policy counts as a transfer: allowed for a user-facing feature with the user's consent. So the assistant asks once (owner, 2026-12-10: "Yes, ask once"; F17): `bin/krnl.js` marks commands an AI assistant runs (Claude Code sets `CLAUDECODE`, other agents `AI_AGENT`), health reads from an assistant are refused until the user answers in the window or types `krnl health assistant allow`, and the answer is kept. A privacy guard, not a security wall. Still open: a privacy policy linked from the shared project's consent screen.

**Consequences.** The shared mode serves at most 100 people ever; everyone else uses the own-app path, so it must stay easy. A Testing-mode project re-asks for sign-in every 7 days, so the guide says "In production".

**Amendment — the Health window (2026-12-11).** Health is its own fixed window (`mother-health`), not Analytics pages: the Analytics frontend is being redesigned apart, and health needs its own states (not connected, own-project steps, the assistant's question).
- **Placement.** Free canvas 540 × 700 (fixed size, like the other mothers), My layout and Station (hidden by default, slot `bottom-right-pre`), phone window slot, toolbar toggle **Health**. Names: `health`, `watch`, `fitbit`. Older boards get it hidden by migration (`migrateAddHealthMother`).
- **Data.** One IPC call, `health:data(date, rangeDays)`, returns state, report, the day's 5-minute curve and the nights' stages (`src/main/health/report.ts`; the day maths in `src/shared/health/dayDetail.ts`, shared with the dev preview). The window reloads on `health:changed` (after a sync or sign-out) and every minute.
- **Views.** Day, Nights, Patterns. Container queries decide the layout from the window's own size: wide (760 px and up) puts the chart left and the device and sessions right; short windows fold the device strip, put the four stats in one compact row and let lists scroll inside their own panel; very short ones (400 px and under) give the chart the height, every session staying a clickable label on it. Cards (device, session, assistant, own project) fit whole at every size.
- **The device.** A Blender render of the Fitbit Air (`.design/health/blender/fitbit_air.py`), black Obsidian band on the KRNL0-lime stage (owner's pick), shipped as WebP turntable frames.
- **CLI.** `krnl health window [--view day|nights|patterns] [--range 14|30|90] [--stage lime|dark]` (rule 8).
- **Tour.** `health` in Help (desktop only), written to make sense connected or not.

**Amendment — meaning first (2026-12-11, owner).** "Why does the user need to see the HRV, resting, strained? What is important is their meaning ... for someone who wants to work, who wants to study." The window drops Day / Nights and its technical stat cards for **Today** (a verdict, session rows coloured by effort, one advice line) and **Patterns** (best hours, break after, what drains you, sleep you need, each with its chart). The answers come from one pure module, `src/shared/health/meaning.ts`, used by the window, the dev preview and `krnl health brief`, so the assistant and the window say the same thing. The device is one still render that zooms in once (no turntable: it lagged and the owner disliked the motion). Window data is cached in the main process until new data arrives, because scoring weeks of minutes blocked the app.

**Amendment — design v4 (2026-12-11, owner: "think from the use case ... if he's running it right now and monitoring his stress, what does he want to see?"; "Build v4").** Three views: **Now** (the running session), Today, Patterns. The renderer passes the running timer to `health:data`; the main process scores it as a span up to now (`LIVE_ID`) and syncs every 5 minutes while it runs (Google data still arrives only after the watch syncs, so Now says how old its reading is). The watch is back as a functional part: one head render in five light states (`.design/health/blender/fitbit_air.py --view head`, `AIR_LIGHT`), its light shows effort now and paces a one-minute breather. Answer cards open over the window in their colour (clip-path from the card's rectangle) with ink charts. All answers stay in `meaning.ts` (`liveOf`, `usualOf`, `weekGridOf`, `lastNightOf`, `sleepSpansOf`).

**Amendment — research corrections (2026-12-11, owner: "yes" to changing the window to the research).** `docs/research/study-coach-science.md` (section 3) found that four answers claimed more than the data can carry, so they changed:
- A rise in heart rate inside a session is not tiredness, so breaks follow time on task (`breakRuleOf`: 90 minutes, or 60 for short usual stretches; the climb is only a chart mark).
- The calmest hours are called calmest, not best.
- The verdict says how rested the body looks, with no deep-work claim.
- The sleep need is never under 7 hours and needs 5 days in each of 3 groups.

Sleep stages and the fixed "8 minutes" recovery line are gone, and the engine's band word "engaged" became "steady". These are the same rules the study coach (Decision 75, proposed) builds on. Requirements: health-biometrics F43.

**Amendment — live heart rate (2026-12-11, owner: "i want to see live heart rate too").** One number is now shown as a reading: the newest heart rate in bpm, in Now beside the watch (with or without a session), in the device card, and in `krnl health now`. It always carries its age ("4 min ago"), because Google has the minutes only after the watch syncs through the phone; nothing on screen pulses as if it were live. Everything else stays in effort words (F22), and the reading carries the same effort word. Requirement: health-biometrics F51.

**Amendment — sync after actions, fresh reads, health files at rest (2026-12-11, owner approved).** The delay is the phone, not Google's limit (300 requests a minute per user, no daily cap; a routine sync is about a dozen). So KRNL0 syncs at the moments that matter: a session start and end, a follow-up 10 minutes after the end, app focus and opening Health when the last sync is over 5 minutes old, never within 2 minutes of the last start (`src/main/health/autoSync.ts`; the renderer reports work-span edges over `health:trigger`). Health reads the assistant uses (`now`, `hr`, `day`, `brief`, `status`) sync through the running app first when the data is over 10 minutes old, and always say its age. A routine sync reads today from the last stored minute minus an hour. Each sync's duration and request count are kept. **Health files stay unencrypted, like board.json**: the CLI and the assistant read them directly, a keychain key is tied to the OS account (a new PC or reinstall would lose the coach log), and the Google sign-in is already sealed; users who want them protected at rest turn on Device encryption (Windows) or FileVault (Mac). Requirements: health-biometrics F57-F61.

**Amendment — live heart rate over Bluetooth (2026-12-12, owner: true live heart rate during study sessions; research in [live-heart-rate-bluetooth.md](../research/live-heart-rate-bluetooth.md)).** Google stays the record; Bluetooth adds a live reading while a session runs.
- **Transport.** The standard Bluetooth Heart Rate profile (`0x180D` / `0x2A37`), which the Fitbit Air shares once Share heart rate is on in Google Health. **Web Bluetooth** in the window, not a native module: nothing to install or rebuild, tested on the owner's laptop. `requestDevice` needs a user gesture, so the main process starts every request with `executeJavaScript(code, true)` and answers `select-bluetooth-device` itself (the remembered watch by id, else by name, since the address rotates; the setup's list in the app's own style). Pairing: "just works" is confirmed for the watch KRNL0 is connecting to; a PIN is refused. If Windows ever refuses this, the WinRT noble fork can take the same `Radio` interface in the main process.
- **One owner.** `src/main/health/liveHr.ts` (no Electron) holds the state: on/off and the watch (in `health/state.json`, `live`), whether the timer runs (the window reports it), the link, the readings of this session. Radios: `bleRadio.ts` (Web Bluetooth through the window's `src/renderer/store/healthLive.ts`) and `fakeRadio.ts` (`KRNL0_FAKE_HR`, development only). The window's half is installed for the whole app, not in the Health window, which can be hidden.
- **When.** Connected only while the timer runs; let go on pause, a break or stop (battery). Quiet reconnects (3, 5, 10, 20, then 30 s); 15 s of silence is a drop. While not live, the window shows Google's reading with its age, with no message.
- **Data.** Per-second readings stay in memory (at most 4 h). Finished minutes (at least 10 readings) are merged into `health/minutes/` as one value, marked `ble`, only where Google has none; Google's minute wins when it comes; the routine sync's resume point ignores `ble` minutes. No new store, nothing into demo data. A `ble` minute has no steps, so it counts as still in the session score until Google's steps come (the still mask treats missing steps as still).
- **Shown.** F51's "never live" now has one exception: the Bluetooth reading says "live" instead of an age. Effort now comes from the last 30 s; the live chart from 15-second steps. Only the readout, the card line and the chart listen to the readings, so the window does not redraw every second.
- **CLI.** `krnl health live [status|on|off|pick NAME]` through the running app (rule 8); `status` is a health read under the assistant's consent (F17).
- **Not chosen.** *A native BLE module* (`@abandonware/noble`): needs WinUSB/Zadig on Windows or a WinRT build per Electron version. *Always connected*: costs battery for readings nobody looks at. *Storing per-second data*: a new store for little gain; the minute is what the analytics use.
- **Untested on the real watch** (2026-12-12): a full session over Bluetooth, whether the Air asks to pair on Windows, whether the phone and the laptop can both hold it, the battery cost. The fake source and the browser preview tested the rest.

Requirements: health-biometrics F63-F69.

**Amendment — counting what was worked (2026-12-12, QA pass).** Health reads the time log, not only scored sessions: pieces of one paused block are joined (same task, gaps under 3 minutes) for scoring and rows; Focused is the time log's minutes in the day (short blocks and the part after midnight count; only scoring needs 10 minutes); the running timer is sent from its current segment and never overlaps logged work; a pause records its work at once (`pauseRecordId` on the timer), so every window sees it while paused; one stretch rule (`runningStretchStart`) serves Now and the coach. The 5-minute session sync moved from the window's data call into AutoSync. Requirements: health-biometrics F70-F72.

**Amendment — what an assistant may see and do (2026-12-12, privacy audit).** Four contract changes, decided without the owner and written here as the safe default until they decide otherwise. (1) **An assistant never deletes or replaces data itself.** `health forget`, `health demo`, `health disconnect` and `coach reset`, run by an assistant, only ask: the Health window shows a card ("The assistant asks to …", Yes, do it / No), and on yes the app runs the command as the user's own (`health:confirm`, IPC). A request lasts 10 minutes and runs once; with no app running the assistant is told only the user can do it. (2) **The assistant question has a lasting no and a "later".** "Not now" only closes the card; it may come back after 30 minutes, however often the assistant asks. "Don't allow" stores the no. (3) **The account stays the user's.** Every `krnl health` answer to an assistant leaves out the Google email (anywhere, error texts included), the Google user id, device ids and the text of a sync error; `status` never starts a sync for it. Before consent the coach does not even say how many nights it has ("not shared") and calls the user "not asked", not "denied" (F33). (4) **Decision 73 widened to the analytics reads.** A run that is not the window's own leaves Google-linked calendars out of `linked` (titles, times, counts); ICS and CalDAV stay. Calendar names stay hidden as before. `forget` now leaves nothing behind: every health file but the state, and the coach log's health-based headlines and verdict words. Requirement: health-biometrics F82.

**Amendment — live heart rate, second pass (2026-12-12, audit).** A session that resumes within 5 minutes (a pause, a window reload) keeps its readings and its unfinished minute; a minute cut by a pause is added to, never overwritten. A reading is never shown as current after the session ends, and the setup's test needs a reading after the choice. Two nearby watches with the same name: the remembered id wins; a name is trusted only when no other nearby watch has it (after 3 seconds), and a link never rewrites the remembered watch: only the setup does ("Change watch" on the device card). The setup lists watches without dropping a session's link. Requirement: health-biometrics F83.

---

## Decision 77 — Health and the coach's memory travel through the owner's own server, local first (2026-12-12)

**Context.** Health data lived only on the computer that synced it (Decision 76 point 4: "never synced to the server"). The owner studies on more than one computer and wants the same days everywhere, the website to show Health, and later the server to keep syncing Google while every computer is off. The owner also asked that all of it work offline and switch between server and no server without them noticing. The KRNL0 server is the owner's own, local and private (owner, 2026-12-12).

**Decision.**
1. **Local first.** Every device keeps its full copy (`<boardDir>/health/`, `coach/`) and works only from it. Sync runs beside it and never blocks a write, a session or a window. No message about health sync is ever shown (offline, switching, merges); `krnl sync status` reports it.
2. **Plain documents on the server.** Health is stored as the server's ordinary revisioned documents (`health:day:YYYY-MM-DD`, `health:daily`, `health:status`, `health:forgotten`, `coach:<boardId>:log:YYYY-MM`). The server reads none of them (krnl0-server S1 holds): auth, TLS, change notices, backups and the refusal of service keys come with them. Requirements: [health-server-sync.md](../06-requirements/health-server-sync.md).
3. **Merged by content, not by base.** Unlike boards (three-way merge with stamps, Decision 53), health and coach documents merge with a pure commutative, idempotent function (`shared/health/mirror.ts`): a minute from Google beats one from Bluetooth, more samples beat fewer, every coach event is kept by id and redaction wins. So no base copy is stored for them (13 MB a year would double), only the agreed revision and the file's size and time.
4. **Forget reaches every copy.** Forget deletes the documents on the server with a backup purge (krnl0-server S16), writes the `health:forgotten` marker, and every device drops its local copy written before it.
5. **Phases.** A: desktops share the data. B: the website shows Health from it, read only, built by the same pure builders as the desktop (`shared/health/windowData.ts`, `shared/coach/input.ts`; `main/health/report.ts` and `main/coach/load.ts` are now their file sources). C: the server syncs Google itself with the app's own sync core (`shared/health/syncCore.ts`, shipped as `engine/health.mjs`; krnl0-server S17, switch `healthSync`, off by default), after the owner hands the sign-in over on the device card; the computer steps back from its timed sync while the server's last sync is fresh and is the fallback otherwise. After a forget no syncer reads anything older (F25).

**Amends.** Decision 76 point 4 ("never synced to the server") and Decision 75 point 6 ("not sent to the KRNL0 server"): both now go to the owner's own server when sync is connected, never anywhere else.

**Not chosen.** (1) A health store with its own routes on the server: new routes, auth and backups to get right, for what the document store already does. (2) The board merge with stamps for minute files: a base per file doubles the data, and minute values have a natural winner. (3) One document per month of minutes: a session would re-send a month (about 1 MB) every minute.

## Decision 78 — Analytics in five chapters: solid cards, one picture each (2026-12-10)

**Status:** Accepted (owner, 2026-12-10: "complete overhaul … very good looking, very interactive, very structured … something creative"; design made as a working HTML page at the window's real sizes, `docs/design/analytics/index.html`, approved with "big improvement" and "yes, build it" after two rounds: solid colourful cards, less text). Requirements: [analytics-window.md](../06-requirements/analytics-window.md) F23–F31. Supersedes Decision 72's composition (posters, ten pages, the measure switch, ruled stat cells). Decision 59's frame stands.

**Context.** The poster pages were ten copies of one template behind small icons; colours were mixed toward grey (the dataviz checker measured tasks and sessions below the chroma floor, and two measures as the same near-black in the Mac theme); detail lived only in native hover titles; the same data repeated on several pages.

**Decision.**
1. **Five chapters** (`guide.ts`): Overview, Rhythm, Time, Plans, Habits, as worded tabs in the frame's second row. Every chart keeps a card id from before (`CHAPTER_CARDS`), so a board's hidden charts still apply; old view names map to chapters (`VIEW_CHAPTER`). Easy drops Time and Plans.
2. **One picture per chapter** (`charts.tsx`): day columns (focus at its hours), a board of lights (weekday × hour), a year of dots, the spread, a river from tags into tasks, planned-ring-to-spent-dot rows, plan days, habit beads. SVG drawn at the measured size; one tooltip per chart; pointer maths divides by the drawn size, so it holds at any canvas zoom. Labels that would collide are dropped, never stacked; long lists scroll, never "+N".
3. **Solid stat cards** (`kit.tsx`): four per chapter, filled with the theme's own vibrant colours (`--acid`, `--cyan`, `--purple`, `--amber`, `--rust`, `--teal`). The text colour is chosen per card from the fill's luminance (near-black or near-white), recomputed when the theme changes: the only colour literals in the window, by definition not theme colours.
4. **Day lines** (`analytics/days.ts`, pure): spans from the same Timer reality the tag breakdown and the Calendar read (`selectPomoReality`), split at midnight, plus ticks from the completion ledger and habit check-ins. `computeTagBreakdown` also returns minutes per task (`items`) for the river.
5. **State and commands**: `chapter`, `rhythmView`, `timeView`, `plansView`, `compare`, `offset`, `emphasis` (all optional; older boards open unchanged); commands `analytics.setChapter`, `setChapterView`, `setCompare`, `setOffset`, `setEmphasis`; CLI `analytics set --chapter --chart --offset --compare --emphasis`. A new range resets the offset.
6. **Sizes**: a short window (< 380 px) keeps cards without their lines and the picture only; a narrow one (< 470 px) puts the cards two by two, shortens titles and moves the period control out of the title row.

**Consequences.** `Pages.tsx`, `PosterCharts.tsx` and `PageNav.tsx` are gone, with the poster test. `TimeLogHeatmap` stays as the Time chapter's Log. A dev-only `?fixture=analytics` board (two months of sessions, tasks and habits) serves render checks in the browser preview.

## Decision 79 — My layout: two rows at most, good minimums, presets and a layout maker (2026-12-11)

**Context.** Decision 70 let My layout nest without limit; the owner found small windows "cheap" and asked for a maker: "maximum 2 rows", a big Calendar, presets (his laptop layout as default), smooth drag animations, every screen.

**Decision.** The split tree stays the one truth but is limited to one or two rows; a place in a row may be a stack (`layoutShape.ts`). Each window has good minimums in `shared/windowSizes.ts`; the Calendar has two (wide strip 960 × 260, or large 720 × 520). One pure gate (`layoutGate`) decides every change, from the app or the CLI: shape first, then room on this screen. Presets (`layoutPresets.ts`) are worked out per screen from the minimums; *Laptop* replaces draft A as default and Reset. Arranging happens in place (owner, same day: "not a whole pop-up"): My layout → Arrange empties the Station into a draft held in memory (`store/arrangeState.ts`), the top bar's window buttons are carried down into it (`Station/arrange/`), each drop is re-sized to the minimums with the Calendar first (`layoutFit.ts`), and Done saves once. Presets are always pickable. Supersedes F1, F4 (the screen edge makes a row only while a second row is free), F6 (240 px floor) and F8 (default) of split-layout.md. Requirements: [layout-maker.md](../06-requirements/layout-maker.md).

**Amendment (2026-12-13, the owner's sizes).** Presets carry the owner's own sizes, raised to the minimums only where a screen is too small: *Laptop* 27 / 21 / 52 % (Timer, Clock, Todos), the same numbers as `defaultTree()` (one constant, `LAPTOP_TOP_SHARES`); *Calendar first* a 20 % left column, Clock / Timer / Todos about a third each. The layout menu gets one row of quick buttons under My layout: Reset, Laptop, Calendar (the Arrange bar's pictures, `Station/arrange/PresetGlyph.tsx`). The Free canvas of a new board (`FREE_CANVAS_DEFAULT` in `boardMigrate.ts`): Timer, Clock, Todos, then the Calendar (1400), then Analytics over Health, both 540 × 690 so the pair is exactly the Calendar's height (`STACKED_BESIDE_CALENDAR_HEIGHT` in `motherLayout.ts`); Habits under the Timer, the Terminal under the Clock. Existing boards keep their order; only the two windows' drawn height changes (Health 700 → 690, Analytics 540 → 690).

## Decision 80 — One plan, many boards: the plan is shared, a board holds what you put on it (2026-12-12)

**Context.** Decision 49 made each board a separate world, so a student's day was cut in two: plans on "Uni" were not in "Main"'s calendar or analytics. The owner's rule: "the tasks all in the mother node stay as they are on all [boards]. The one difference is what you draw, what you put on the boards" — a card shows on the board it was made on, and can be shown on another board too.

**Decision.**
- **Storage:** back to one `board.json` with canvases (Decision 33). In the UI a canvas is called a board. `boards.json` keeps one entry, so sync and every reader stay valid.
- **Shared:** mothers and their data (todo items, habits, calendar, timer, time log, analytics).
- **Cards** (`todo.task`, `habit.lane`) have a home board (`canvasId`, at `position`) and optional spots on other boards (`shownOn`: board id → x, y). One node, so ticking or planning it from any board changes the one task; React Flow ids stay the task ids, because only one board is drawn at a time. All placement goes through `shared/canvas.ts` (`isOnCanvas`, `positionOn`, `withPositionOn`).
- **Free content** (notes, images, shapes, frames, drawings) belongs to one board, as in Decision 33.
- **Wires** carry the board they were drawn on (`edge.canvasId`); a wire shows there while both ends are there. Unstamped (older) wires show wherever both ends are.
- **Deleting a board** never deletes tasks or habits: cards homed there move home to a board they are shown on, else to the first board.
- **Migration:** separate boards are merged into the open one on start (boards.md F10), by id, so a second run adds nothing; the merged folders move to `boards/.merged-<date>/` and a copy of `board.json` is kept. Rejected: keeping separate files with a shared plan (every reader would need two files), and link nodes (a second node per extra card: menus, wires and ticks would all need mapping).
- Supersedes Decision 49. Requirements: [boards.md](../06-requirements/boards.md).

## Decision 81 — One floating surface: every popup, menu, picker, dialog, toast, scrollbar and slider follows the theme (2026-12-13)

- **Problem:** many popups painted themselves with the board's ground (`--paper`), a hairline box and the old shadow, with 4–8 px corners. In Tonal that is near-black and square on a soft grey window, and no theme could change them. The Calendar's hours had their own chunky grey scrollbar that ran into the window's 30 px corner.
- **Decision:** one surface contract in `ui/surface.ts`, read through tokens only: `--k-pop-bg`, `-line`, `-shadow`, `-radius`, `-radius-sm`, `-fill`, `-ctl`, `-sel`, `--k-ctl-radius`, plus `--k-pop-pad`, `--k-pop-row-radius` (the surface's corner minus the inset: concentric rows) and `--k-pop-scrim`. Helpers: `floatingSurface`, `menuSurface`, `dialogSurface`, `ROW`, `SCRIM`. A theme sets them in its manifest (Tonal, Digital); every other theme gets them from its own ramp in `styles/tokens.css` (one tonal step above the window, soft corners, no hairline box), so a new theme needs nothing. CSS surfaces (`.ln-dialog`, `.ln-toast`, `.ln-menu`, Settings) read the same tokens.
- **Scrollbars and sliders:** one standard in `tokens.css`. The slim thumb's track ends `--k-scroll-inset` from each end (`max(12px, 0.8 × --k-mother-radius)`), so it stops before a window's arc; no element styles its own bar. Every `input[type=range]` is a thin track in `--k-pop-ctl`, filled to `--st-fill` in `--range-fill` (the accent by default), with a thumb in the theme's control corner.
- **Guard:** `floatingSurfaceGuard.test.ts` fails when a file that floats something (portal or fixed position) paints with `--paper`, the old shadows, a hairline `--paper-3` box or a fixed colour, unless the file is on its list with a reason; and when a stylesheet gives a scroller a bar of its own.
- Rejected: a new "popup mode" per theme (more to keep in step), and CSS `!important` overrides of inline styles (fragile; the components now read the tokens directly).

### Popups on the canvas follow it in the same frame (2026-12-13)

- **Problem (owner):** a card opened on the Free canvas ("add event" under the Calendar's field) hung huge over a zoomed-out canvas, did not move while zooming and snapped into place when the zoom ended. Measured in the preview (wheel zoom and pan, sampled every frame just before paint): that card never followed at all (it read its field's box only when the Calendar re-rendered, which happens once the viewport is saved at the end of the gesture): median 99 px, up to 160 px off, drawn up to 2x its field's proportion. Popups on the old follower (a requestAnimationFrame loop that measured its anchor) trailed the camera: up to 18 px off (p95 13.5 px) during a zoom; the likely reason is that its frame callback can run before the zoom glide's in the same frame (not isolated). About half the canvas popups did not call the follower at all, and `Popover` chased its field with its own loop and a React re-render each frame. React Flow does not report the first wheel event of a trackpad pan through `onMove`.
- **Decision:** `ui/followAnchor.ts`. The follower listens to the camera itself (`utils/viewportBus` `onViewportChange`, fed from React Flow's store subscription in `CanvasFlow`, so every camera change, synchronously). The followed point is kept in canvas units and the popup's transform is pure arithmetic (`origin + camera + point × zoom`): no layout read, no React render, no loop, while zooming or panning. The anchor is measured again only on events that can move it without the camera (scroll, resize, a drag of its window, a ResizeObserver on anchor and popup); a `left`/`top` change by React or `keepInView` is read back through a MutationObserver (so the two never fight: `keepInView` owns layout, the follower owns `transform`). No popup open: no listener, no work. A popup opened from a field inside a following popup (a time picker in a card) follows that popup's frame. `Popover` now only lays out on open and on those events; the follower draws it.
- **Size:** drawn at exactly the canvas zoom, between 0.5 and 1 (`READABLE`): never larger than its own size, proportional to what it was opened on from zoom 0.5 to 1, and at most 2x that proportion at the canvas floor (0.25) so 12 px text stays legible. No upscaling above zoom 1 (text stays at its own size, crisp); no `will-change`.
- **Anchor off screen:** kept tied. The popup slides back inside the window only while its point is on screen, and never off that point, so when the point leaves, the popup leaves with it and comes back with it; it is never left at the edge looking unrelated. It still closes when its anchor element is removed.
- **Cards with a backdrop** (the right-click "New here…" card, pickers): the backdrop takes the wheel, so the canvas does not zoom under them, as before; they follow every other camera change (the zoom buttons, Fit, focusing a window) the same way.
- **Measured after:** the add-event card median 0.1 to 0.4 px, max 1.5 px; a right-click menu max 1.5 px; a time picker inside the card max 0.9 px (sub-pixel: the canvas layer's whole-pixel correction).
- **Guard:** `popupFollowGuard.test.ts` fails when a file adds a portal that neither follows nor is listed with a reason; `followAnchor.test.tsx` steps a zoom and a pan through the camera with frames frozen and fails if the popup is off its anchor after any step, or if a layout read happens while it moves. Not yet covered: the Analytics heat map's merge card (another session's area).
- Rejected: a per-frame loop (one frame late, layout reads every frame), closing the popup when its anchor leaves the screen (loses what was typed in it), and rendering popups inside the viewport (clipped by windows' overflow, and they would shrink to nothing at low zoom).

## Decision 82 — The assistant: one home beside the zoom controls, a calm bubble, a quiet chat card, guided Claude Code setup (2026-12-13)

**Status:** Accepted (owner, 2026-12-13: "it always changes its position … the panel with the glowing is not that great … the tutorials should be hidden"; then "minimize it … next to the plus/minus zoom buttons, on the minus sign level … the AI should be like the app logo, the cube moving"; then "remove the plan a session / commander thing"; then "the AI box was a really bad idea … bring the bubble back without the shine"). Replaces Decision 55 item 5 (the Orb in the Station's top bar). Code: `src/renderer/components/Orb/` (`orbPosition.ts`, `OrbBall.tsx`, `tourIcons.tsx`, `assistant.css`), `store/revealWindow.ts`, `store/claudeLaunch.ts` (`showTerminal`, `typeInTerminal`), `main/ipc/handlers.ts` (PATH). Requirements: `orb-ask.md` F9–F11, `calendar-clock-visuals.md` F35. Tests: `tests/unit/renderer/orbPosition.test.ts`, `claudeLaunch.test.ts`.

**Context.** The orb moved by itself. Two causes found in the code: (1) in a Station layout it jumped into the top bar's dock (`[data-orb-dock]`, Decision 55), so every Free / Station switch moved it; (2) the resize handler saved a new position on every resize, guessing the nearest edge, so an app-chosen spot was then kept as if the user had chosen it. A third is likely but not reproduced: a hidden or minimised window reporting a tiny size to that handler. The panel glowed in the accent, had fixed dark colours in every theme and always showed a tutorials grid and a Commander entry.

**Decision.**
1. **One home, never stored.** Home is just right of the Free canvas's zoom controls, centred on their minus button (60 px from the left, its middle 97 px above the bottom), the same screen spot in Free and every Station layout. It is computed from the window size on each render; a tiny (hidden / minimised) size is ignored.
2. **Only the user moves it.** A drag stores the spot (`krnl0-orb-place-v5`) as offsets from its nearest window corner; dropping it near home clears it. Nothing else writes it. The old keys (v1–v4) are deleted on load, because some were written by the app.
3. **The bubble, calm.** The round orb comes back (a cube mark was tried and dropped), without glow, halo or glossy highlight: a softly shaded sphere in the theme's accent with its slow inner swirl and its float. Thinking turns the swirl fast; speaking spreads thin rings; running turns it violet with one ring. Reduced motion stops all of it.
4. **A quiet chat card.** One card over the bubble (under it, if dragged high), on the side with room, sized from the window, reading the floating-surface tokens (Decision 81). Header: a small still sphere, and icon buttons only (claude code, Tutorials, New chat, Close). Body: one calm line, or the conversation (questions as tone-step bubbles, answers as plain text), or the tutorials as a one-line list with an icon each. One input pill at the foot. No boxes, captions or coloured buttons. The Commander ("Plan a session") is no longer offered; `Assistant/Commander.tsx` and its flow stay in the tree, unused.
5. **Claude Code setup in the card.** The assistant answers only through Claude Code (Decision 41; the `src/brain` API / Ollama providers are not wired to it anywhere). Each state is one line and one action: *not installed* → "Set up Claude Code" (step 1: Anthropic's official installer, run in the Terminal or copied; step 2: Sign in); *not signed in* → "Sign in" (runs `claude` in the Terminal, where Claude Code signs in by itself); *unknown* → "Check again"; *no bridge* (browser) → says it works in the desktop app. While setup is open it re-checks every 4 s and moves on by itself. `~/.local/bin` (the native installer's folder) is added to the assistant's PATH, so a fresh install is found without restarting KRNL0. KRNL0 never asks for or stores a password or a token.
6. **Going to the Terminal.** Every path that goes there (claude code, Install, Sign in, `krnl term claude`, the terminal tour) first shows the window the way its toggle does (`revealWindow.ts`: put back into the layout, hidden flag cleared) and, on the Free canvas, centres it only once it is drawn. Where it can't be shown (Easy, the web app, a layout that refuses it) the card says so in one line and nothing moves. The camera used to go to a hidden terminal's stored spot, where nothing was drawn.
7. **Tours.** Closing the card leaves the tutorials and setup; while a tour runs the card always opens on the chat (the terminal tour points at its claude code button), and it sits under the tour's card.

**Consequences.** The bubble may sit over a Station window's lower-left area; the owner chose the fixed spot. Tour lines that say "the orb" and "my menu" are recorded voice and were left as they are.

## Decision 83 — No :has() in the app's CSS (2026-12-13)

**Context.** The owner, on the built app: clicks on Analytics and Health cards, chapter switches, Habit week/month/year and the start of a pan or zoom all lagged, and earlier fixes kept coming back. Measured in a separate Electron instance of the build on a copy of the owner's board (2560x1392, zoom 1.53): with the app's 43 `:has()` rules on the page, adding or removing any element named inside one of them (a `div`, `p`, `svg`, `button`, or a class such as `an-seg`, `kw-views`, `hw-read`) anywhere on the board made Chromium restyle the whole board, 2054 elements, 45 to 100 ms each time. Rules that were cheap alone were expensive together, so fixing them one by one never held. With every `:has()` rule removed the same change cost under 1 ms. Live, with the rules removed: chapter switch 120-176 ms → 32-64 ms to the next paint, card open 144-160 → 40-80, Habit view switch 88-128 → 40-64. The clock's hand being redrawn also cost one full restyle (44 ms) each time.

**Decision.** No `:has()` in any renderer CSS or component style. A parent that looks different because of what it holds gets a class from the component that renders it (`kw-head--views`, `kw-btn--word`, `pomo-btn--word`, `m-body--*`, `m-shell--add`, `hw-mr--best`, `ar-bar__opt--glyph`, `is-streak`, `ln-scrim--wn`, `.react-flow.krnl-wiring` while a line is drawn), or the markup puts the deciding element first so a sibling rule (`~`, `+`) reaches the rest (the planned-now card, the stat card's note, the view icon, the pulse in the Health strip). The controls' one-line rule is now: controls `nowrap`, their `div`/`p`/hint parts `normal` inside them.

**Guard.** `tests/unit/renderer/canvasSmoothness.test.tsx`: no `:has(` in any renderer CSS file, nor in a renderer component's code outside comments.

## Decision 84 — AI tools on this computer can use KRNL0 from any folder, on by default (2026-12-13)

**Context.** The public KRNL0 skill lets Claude Code, Codex and other agents plan a person's day from inside their own project. But `krnl` only worked in KRNL0's own Terminal: the socket and token are given only to its terminal processes. The owner (2026-12-13): "I want the skill to be actually supported ... the Claude Code should actually have access. You can switch it off, but ... it should be on by default."

**Decision.**
1. **Settings › AI tools**, on by default (`aiTools` in the app's settings file; `krnl app ai-tools [on|off]`). Not offered on the website.
2. **Connection file.** While it is on, the running installed app writes `~/.krnl0/connection.json` (socket, this launch's token, pid, version, path of the stable `krnl`). It is removed when the app quits or the switch goes off. The token is still new on every launch. POSIX: mode 0600; Windows: the user profile is already this account's only. Dev runs and worktrees write none unless `KRNL0_CONNECT_FILE` is set, so they never take over the installed app's.
3. **A stable `krnl`.** `~/.krnl0/bin/krnl` (`krnl.cmd` on Windows) beside `krnl.js`, run by KRNL0's own executable as Node (`ELECTRON_RUN_AS_NODE`), so no Node install is needed. Nothing is added to PATH; agents call it by its path (the skill knows it).
4. **`krnl` falls back to the file** when it is not in KRNL0's Terminal, and ignores a file whose app is no longer running. The privacy rules are unchanged: an assistant still has to be allowed once before it reads health data (Decision 76), and Google account and calendar names never reach it (Decision 73).

**Consequences.** Any program running as this person on this computer can use KRNL0 while it is open and the switch is on, as it could already read the board file. Turning the switch off removes the file; a tool that copied the token keeps it until KRNL0 quits. Terminal-finish TNF2 is narrowed accordingly.

## Decision 85 — A task's colour is its kind's (2026-12-17)

**Context.** Every task had one of 18 automatic colours, the same on the Clock, Calendar and Todo, so a task could be followed but its colour said nothing. Its kind (Study, Chores) had a second colour, shown as a second dot, and cards on the canvas had none. The owner asked what would be smartest for the user, and chose one rule for everywhere.

**Decision.**
1. **One rule** (`utils/taskColor.ts`): the colour given to the task, else its kind's, else an automatic one of its own (twelve, `--task-1..12`, no two alike until all are used). Every surface asks `toneVarForTask(id)`; `store/taskColors.ts` works the colours out from the board and `useTaskColors()` draws a component again when one changes.
2. **The kind is the one the Todo row has,** else the one its words say: what the list would give it. The colours do not wait for the Todo list to be drawn (on a phone's Canvas it may never be).
3. **A kind's colour can be changed**, built-in or not, and all its tasks follow. A built-in's new colour is an entry with its id in `tagLibrary`; no migration, and an older KRNL0 ignores it.
4. **Side by side, shades.** Two plans of one kind next to each other differ in shade, never in colour.
5. **No kind is not no colour.** For a few hours a task without a kind was grey. The owner: "you can't even see it on the calendar, and most newbies will just create tasks with no category". A first week must look alive, so these tasks keep a colour of their own; the Todo row shows it as a ring instead of a dot, which says a kind is still to be picked. Missed plans keep more of their colour for the same reason.
6. Health's own colours for four kinds are gone.

**Consequences.** The Calendar shows what a week is made of. Tasks of one kind are told apart by name and shade, so a student gives each course a kind of its own. Colours given by hand are kept.

## Decision 86 — You say what belongs together, the engine says where it goes (2026-12-17)

**Context.** Cards were placed one at a time by whoever made them: a fixed step to the right or down in six places (252, 300, 240, 260, 160, 1300 px), each with its own idea of what is free. An assistant had to give coordinates and had no way to know what the board looked like. The owner: it "adds nodes without actually having a spatial recognition about how to visualize them ... the AI knows where to draw the nodes and the engine draws them in a way that makes sense".

**Decision.**
1. **One pure engine** (`src/shared/arrange/`) places everything, in the app and in `krnl`, from the same boxes (`spawnPlace.boxOf`, now the cards' real size). Nobody gives coordinates. Requirements: docs/06-requirements/canvas-arrange.md.
2. **Topics are bars** under the windows: frames with one left edge and one width, room left at the right. **Steps are columns**: the longest way through the wires gives the column, the middle of their neighbours orders the cards in it, and each column is centred on what it waits for. A long wire gets a lane and the cards in its way give way, measured on the very curve that is drawn.
3. **Adding never disturbs.** Nothing inside a frame changes its place. A frame that grows down sends what is below it down, whole, by as much as that takes (`room.ts`). Only a tidy sets cards again, only where asked, as one undo step, and a second tidy moves nothing.
4. **An assistant talks in structure**: `krnl arrange show` is the board in words, `plan` makes a whole structure in one write and can be run twice, `check` names each problem with the command that fixes it.
5. **Boards stay plain data.** Frames, cards and wires as before, no schema change. A frame's `childIds` are right as soon as the CLI has written.

**Consequences.** New cards land elsewhere than before (a step is 300 to the right; a parallel one 160 below). `task parallel` in the CLI now draws the source's direct wires only, as the app always did (it wired the twin to every later step, and those wires ran behind cards). In a tangle the lanes are a best effort: a wire may still pass a card, and `check` says so. A step added to the app's canvas by hand (drop, right-click) keeps the place it was given.

## Decision 87 — All-day events are events without a schedule (2026-12-17)

**Context:** KRNL0's events needed a clock time, so a holiday or an exam period became a made-up hour at 08:00, with its dates written into the name.

**Decision:** An all-day event is a `kind: 'routine'` habit record with `startsOn` and `endsOn` (inclusive) and **no `schedule`**. No new field and no board version. `isAllDayEvent`, `allDayEventOn` and `nextEventDay` (HabitNode/types.ts) are the only readers. `routineOccurrence` stays null for it, so everything that counts hours (Clock, timer, focus, coach, lanes) never sees one, and an older KRNL0 simply does not draw it.

**Consequences:** They are drawn in the Calendar's any-time band (week: one bar over its days), in the month and on cards. They are not sent to a two-way Google calendar yet. A line to an event's card is an edge `link → link`: drawn only, it starts nothing.
