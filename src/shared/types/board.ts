import type { SplitLayout } from '../splitLayout';
import type { Node } from './node';
import type { Edge } from './edge';
import type { CanvasMeta } from '../canvas';

export type { CanvasMeta };

export interface BoardViewport {
  x: number;
  y: number;
  zoom: number;
}

// ADR 0008 — Station Mode layout type. Per-board, persisted to board.json.
export type LayoutMode = 'canvas' | 'station';

// ADR 0008 § 4.2 / § 9.1 (OQ-1.A decision A): Habit gets its own column
// ('top-right-pre') between Todo and the Calendar/Clock right-rail.
// Slot order in the station shell:
//   top-left        → Pomo
//   top-center      → Todo
//   top-right-pre   → Habit   (OQ-1.A, 5-column layout)
//   top-right-upper → Calendar
//   top-right-lower → Clock
//   bottom-strip    → Term
//   bottom-right-pre → Analytics (bottom row, beside the terminal — Decision 32)
export type StationSlot =
  | 'top-left'
  | 'top-center'
  | 'top-right-pre'
  | 'top-right-upper'
  | 'top-right-lower'
  | 'bottom-strip'
  | 'bottom-right-pre';

/** Decision 54 — Classic: four windows over canvas, terminal, analytics, clock.
 *  Grid: Timer, Todos, Habits over Calendar and Clock. Planner: Timer, Todos,
 *  Habits, Clock over a full-width Calendar. The names live in shared/stationLayouts.ts. */
export type StationPreset = 'classic' | 'grid' | 'planner';

export interface StationGridGeometry {
  /** Top row height as a fraction. */
  rowFraction?: number;
  /** Top-row window widths as fractions, in the preset's order (shared/stationLayouts.ts). */
  top?: number[];
  /** Bottom-row window widths as fractions, in the preset's order. */
  bottom?: number[];
  /** Decision 58 — where each window sits (window kinds, 'canvas' for the canvas); dragging rearranges it. */
  order?: { top: string[]; bottom: string[] };
  /** Decision 58 — each window's share of its row, by window. */
  sizes?: Record<string, number>;
  /** Decision 59 — the windows this ready-made layout shows (absent = its own set). */
  windows?: string[];
}

// ADR 0008 § 2.4 — station geometry (rowFraction, columnFractions,
// rightColumnSplit) persisted per-board only when user resizes panels.
// Defaults are applied at render-time if absent.
export interface StationGeometry {
  rowFraction: number;         // [0..1] mother-row height as fraction of viewport
  columnFractions: number[];   // length matches station column count (4 columns)
  rightColumnSplit: number;    // [0..1] split between Calendar (upper) and Clock (lower)
  // Whether the embedded canvas panel is hidden (toggled via StationToolbar).
  // Mother visibility is stored per-node on config.stationHidden; canvas isn't
  // a node so it lives on the geometry object instead.
  canvasHidden?: boolean;
  // Bottom-row panel widths by panel id, as fractions — canvas, terminal,
  // analytics and clock each keep the width the user dragged them to.
  bottomFractions?: Record<string, number>;
  // Decision 54 — which arrangement the Station uses; absent = classic.
  preset?: StationPreset;
  // Panel sizes of the Grid and Planner presets, each kept apart so switching
  // never disturbs another preset.
  grid?: StationGridGeometry;
  planner?: StationGridGeometry;
  /** Decision 59 — bumped by a reset, so the panels lay out afresh. */
  rev?: number;
  /** Decision 70 — My layout as a split tree (shared/splitLayout.ts); absent = carried over from the rows above. */
  split?: SplitLayout;
}

// Structural mixin for mother-node config objects.
// Step 4 (StationCell rendering) will rely on this contract to read stationSlot.
export interface MotherNodeConfig {
  stationSlot?: StationSlot;
  // When true, StationCell renders a small "show" placeholder instead of the
  // mother UI — user-toggleable via right-click → Hide on the drag handle.
  // Hidden mothers still exist on the canvas; only the station-mode
  // rendering is suppressed.
  stationHidden?: boolean;
}

// #169 — completion ledger entry. Written the moment a task is marked done,
// independent of the task node, so deleting the node never erases the record
// of work actually completed. Keyed by taskId (upsert). Removed when the task
// is reopened (done → undone). Analytics reads this ledger, not live nodes, so:
//   - created + done + deleted   → retained (entry survives node removal)
//   - created + undone + deleted → dropped (no entry was ever written)
//   - created by mistake, deleted → dropped (never completed)
export interface CompletionRecord {
  taskId: string;       // the todo.task node id this completion came from
  text: string;         // task text at completion time (node may be gone later)
  plannedMin: number;   // budgeted minutes at completion time
  completedAt: string;  // ISO 8601
  // ADR 0016 — tag id the task was filed under at completion time (refreshed
  // if the user re-tags it later). Absent = untagged ("Other").
  tag?: string;
}

// Pen tool — one freehand stroke drawn on the canvas, in flow coordinates.
// Points are [x, y, pressure]; the outline is rebuilt with perfect-freehand.
export type DrawTool = 'pen' | 'marker' | 'highlighter' | 'arrow';
export interface DrawStroke {
  id: string;
  tool: DrawTool;
  color: string;   // CSS colour
  size: number;    // base width in flow px
  points: Array<[number, number, number]>;
  createdAt: string;
  // Decision 33 — canvas this stroke belongs to (stamped on load / add).
  canvasId?: string;
}

export interface Board {
  version: 1;
  schemaVersion: 2;            // bumped from 1 (ADR 0008 § 4.1)
  savedAt: string;             // ISO 8601
  viewport: BoardViewport;
  nodes: Node[];
  edges: Edge[];
  // #169 — durable completion ledger (see CompletionRecord). Optional so legacy
  // boards load unchanged; migration backfills from existing done tasks.
  completions?: CompletionRecord[];
  /** When "Clear focus history" last ran: tasks finished before it are not
   *  put back in the ledger by the load-time backfill. */
  completionsClearedAt?: string;
  // Pen tool strokes (canvas annotations). Optional — absent until drawn.
  drawings?: DrawStroke[];
  // Decision 33 — free-content canvases. Optional so legacy fixtures type-check;
  // loadBoardFrom always fills them (default canvas 'canvas-main').
  canvases?: CanvasMeta[];
  activeCanvasId?: string;
  // Easy / Advanced (docs/06-requirements/easy-mode.md). UI only — Easy hides
  // the links between features; data is identical. Absent = advanced.
  uiMode?: 'easy' | 'advanced';
  // Align to grid: what you drop on the canvas settles on an invisible 80 px
  // grid, never on top of something (Canvas/alignGrid.ts). Absent = off.
  // 'cards' = plan, habit and event cards; 'all' = also notes, shapes,
  // images and frames.
  alignGrid?: 'cards' | 'all';
  // The Clock's second hand (owner, 2026-12-08): 'sweep' moves smoothly; absent = ticks once a second.
  clockSeconds?: 'tick' | 'sweep';
  // ADR 0008 § 2.1 / § 4.1: layout mode, required (migration sets to 'canvas' for legacy)
  layoutMode: LayoutMode;
  // ADR 0008 § 4.1: station geometry; absent until user resizes panels
  layoutGeometry?: {
    station?: StationGeometry;
  };
}
