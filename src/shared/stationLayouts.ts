// The layouts you pick from the top bar's layout menu and with
// `krnl settings layout` (Decisions 54, 59, 60; docs/06-requirements/station-layouts.md).
//
// Decision 60 — the owner kept two: My layout (with Reset) and Free canvas.
// The ready-made Grid / Planner arrangements below are no longer offered; a
// board saved on one opens as My layout (presetOf). Their code stays dormant.
//
//   My layout         (id classic) yours to arrange: drag, resize, show and
//                     hide windows; it stays as you leave it. Reset puts it back.
//   Calendar & Clock  (id grid)    ready-made: Timer, Todos, Habits over
//                     Calendar and Clock.
//   Wide Calendar     (id planner) ready-made: Timer, Clock, Todos, Habits over
//                     a full-width Calendar.
//   Free canvas       (id free)    put anything anywhere.
//
// A ready-made layout can be changed while you use it, and comes back exactly
// as designed each time you pick it (Decision 59).
//
// Classic, Grid and Planner are the Station (`layoutMode: 'station'`) with a
// preset (`layoutGeometry.station.preset`); Free is `layoutMode: 'canvas'`.
// Shared by the renderer and the `krnl` CLI so both speak the same names.

import type { StationGeometry, StationPreset } from './types/board';
import { defaultLayout, fromRows, isValidLayout, isWindow, type LayoutWindow, type OldRows, type SplitLayout } from './splitLayout';

export type LayoutChoice = StationPreset | 'free';

/** The window kinds a fixed preset arranges, in rows (Grid and Planner). */
export interface RowsPreset {
  id: Exclude<StationPreset, 'classic'>;
  top: readonly RowsKind[];
  bottom: readonly RowsKind[];
  /** Default widths in percent, one per kind (the visible ones are scaled to fill the row). */
  topSizes: readonly number[];
  bottomSizes: readonly number[];
  /** Default height of the top row in percent. */
  rowPercent: number;
}

export type RowsKind = 'pomo' | 'todo' | 'habit' | 'calendar' | 'clock';

/** Every window a Station can hold; 'canvas' is the embedded canvas (not a node). */
export const STATION_WINDOWS = ['pomo', 'todo', 'habit', 'calendar', 'clock', 'analytics', 'health', 'term', 'canvas'] as const;
export type StationWindow = (typeof STATION_WINDOWS)[number];

export const ROWS_PRESETS: Record<RowsPreset['id'], RowsPreset> = {
  grid: {
    id: 'grid',
    top: ['pomo', 'todo', 'habit'],
    bottom: ['calendar', 'clock'],
    topSizes: [100 / 3, 100 / 3, 100 / 3],
    bottomSizes: [66.67, 33.33],
    rowPercent: 52,
  },
  // Owner, 2026-11-21: the clock in the middle of the top row.
  planner: {
    id: 'planner',
    top: ['pomo', 'clock', 'todo', 'habit'],
    bottom: ['calendar'],
    topSizes: [26, 24, 28, 22],
    bottomSizes: [100],
    rowPercent: 36,
  },
};

export interface LayoutOption {
  id: LayoutChoice;
  /** Decision 59 — yours (kept as you leave it), ready-made (back as designed each time), or the canvas. */
  group: 'yours' | 'ready' | 'canvas';
  label: string;
  /** One line under the name in the menu, and the CLI's description. */
  hint: string;
  /** A line drawing of the arrangement: rectangles [x, y, w, h] in a 20 × 14 box. */
  glyph: ReadonlyArray<readonly [number, number, number, number]>;
}

export const LAYOUT_OPTIONS: readonly LayoutOption[] = [
  {
    id: 'classic',
    group: 'yours',
    label: 'My layout',
    hint: 'Arrange it your way — it stays as you leave it',
    glyph: [[1, 1, 4, 6], [5.5, 1, 4, 6], [10, 1, 4, 6], [14.5, 1, 4.5, 6], [1, 7.5, 11, 5.5], [12.5, 7.5, 6.5, 5.5]],
  },
  {
    id: 'free',
    group: 'canvas',
    label: 'Free canvas',
    hint: 'Put anything anywhere on the canvas',
    glyph: [[2, 2, 6, 4], [11, 4, 7, 4], [4, 9, 6, 3.5]],
  },
];

export const STATION_PRESETS: readonly StationPreset[] = ['classic'];

export function isStationPreset(v: unknown): v is StationPreset {
  return v === 'classic' || v === 'grid' || v === 'planner';
}

/** The Station's arrangement: My layout (Decision 60 — Grid and Planner were retired; a board saved on one opens as My layout). */
export function presetOf(geo: StationGeometry | undefined): StationPreset {
  void geo;
  return 'classic';
}

/** What the layout menu shows as chosen. */
export function layoutChoiceOf(layoutMode: string | undefined, geo: StationGeometry | undefined): LayoutChoice {
  return layoutMode === 'station' ? presetOf(geo) : 'free';
}

/**
 * A name typed in the CLI: the four options, plus the older words
 * `station` (the Station with its current preset) and `canvas` (Free).
 */
export function parseLayoutChoice(raw: string, current: StationPreset): LayoutChoice | null {
  const v = raw.trim().toLowerCase().replace(/[\s_&]+/g, '-').replace(/-+/g, '-');
  if (v === 'free' || v === 'canvas' || v === 'free-canvas') return 'free';
  if (v === 'station') return current;
  // Decision 59 — the menu's names work too.
  if (v === 'mine' || v === 'my' || v === 'my-layout' || v === 'yours' || v === 'custom') return 'classic';
  return v === 'classic' ? 'classic' : null;
}

/** The menu's name for a layout id. */
export function layoutLabel(id: LayoutChoice): string {
  return LAYOUT_OPTIONS.find((o) => o.id === id)?.label ?? id;
}

/** Decision 59 — the windows a ready-made layout shows: its own set until you change it. */
export function presetWindows(preset: RowsPreset['id'], saved?: { windows?: readonly string[] }): Set<string> {
  const def = ROWS_PRESETS[preset];
  return new Set<string>(saved?.windows ?? [...def.top, ...def.bottom]);
}

/** The Station geometry with one window shown or hidden in a ready-made layout. */
export function withPresetWindow(geo: StationGeometry | undefined, preset: RowsPreset['id'], kind: string, show: boolean): StationGeometry {
  const set = presetWindows(preset, geo?.[preset]);
  if (show) set.add(kind); else set.delete(kind);
  return { ...withPreset(geo, preset), [preset]: { ...geo?.[preset], windows: [...set] } };
}

/**
 * Decision 59 — picking a ready-made layout: it comes back exactly as designed
 * (its own windows, places and sizes); My layout keeps what you left.
 */
export function freshLayout(geo: StationGeometry | undefined, preset: StationPreset): StationGeometry {
  const next = withPreset(geo, preset);
  if (preset === 'classic') return next;
  const { [preset]: _dropped, ...rest } = next;
  void _dropped;
  return { ...rest, rev: (geo?.rev ?? 0) + 1 };
}

/**
 * Decision 60 — My layout as Reset makes it (the owner's own arrangement):
 * Timer, Clock and Todos across the top, the Calendar the full width below.
 * Habits, Analytics, the terminal and the embedded canvas start hidden (the
 * toolbar shows them; Free canvas is the canvas).
 */
export const CLASSIC_SLOTS: Readonly<Record<string, string>> = {
  pomo: 'top-left', clock: 'top-center', todo: 'top-right-pre', habit: 'top-right-upper',
  calendar: 'top-right-lower', term: 'bottom-strip', analytics: 'bottom-right-pre', health: 'bottom-right-pre',
};
/** The windows Reset hides (the rest are shown). */
export const CLASSIC_HIDDEN: ReadonlySet<string> = new Set(['habit', 'term', 'analytics', 'health']);

/** My layout's sizes back to the Reset arrangement (window places come from CLASSIC_SLOTS). */
export function resetClassicGeometry(geo: StationGeometry | undefined): StationGeometry {
  const { bottomFractions: _b, ...rest } = geo ?? ({} as Partial<StationGeometry>);
  void _b;
  // Decision 70 — the arrangement itself is the split tree's default (draft A).
  return { ...rest, rowFraction: 0.45, columnFractions: [], rightColumnSplit: 0.6, canvasHidden: true, preset: 'classic', split: defaultLayout(), rev: (geo?.rev ?? 0) + 1 };
}

/** The Calendar's zoom on a new board and after Reset (split-layout F9): 56 px an hour, about twelve hours on a laptop. */
export const RESET_CALENDAR_ZOOM = 2;

/** The nodes with the Calendar window at the Reset zoom (its other state kept). */
export function withResetCalendarZoom<N extends { kind?: unknown; isMother?: unknown; state?: unknown }>(nodes: readonly N[]): N[] {
  return nodes.map((n) => (n.kind === 'calendar' && n.isMother === true && typeof n.state === 'object' && n.state !== null
    ? { ...n, state: { ...(n.state as Record<string, unknown>), zoom: RESET_CALENDAR_ZOOM } }
    : n));
}

// The old two-row places (ADR 0008 § 4.2), read only to carry a layout over (F10).
const OLD_TOP: readonly string[] = ['top-left', 'top-center', 'top-right-pre', 'top-right-upper'];
const OLD_BOTTOM: ReadonlyArray<{ slot: string | 'canvas'; panel: string; fallback: number }> = [
  { slot: 'canvas', panel: 'station-bottom-canvas', fallback: 0.6 },
  { slot: 'bottom-strip', panel: 'station-bottom-terminal', fallback: 0.15 },
  { slot: 'bottom-right-pre', panel: 'station-bottom-analytics', fallback: 0.25 },
  { slot: 'top-right-lower', panel: 'station-bottom-clock', fallback: 0.25 },
];

/** The mother windows' old places and visibility, as the board's nodes keep them. */
export interface OldPlace { kind: string; slot?: string | undefined; hidden?: boolean | undefined }

/**
 * Decision 70 — My layout as a split tree: the saved one when it is valid,
 * else the two-row layout it replaces, carried over (F10), else the default.
 */
export function splitLayoutOf(geo: StationGeometry | undefined, places: readonly OldPlace[]): SplitLayout {
  if (geo?.split && isValidLayout(geo.split)) return geo.split;
  const bySlot = new Map<string, OldPlace>();
  for (const p of places) if (p.slot && isWindow(p.kind)) bySlot.set(p.slot, p);
  if (bySlot.size === 0) return defaultLayout();
  const hidden: LayoutWindow[] = [];
  const top: OldRows['top'] = [];
  OLD_TOP.forEach((slot, i) => {
    const p = bySlot.get(slot);
    if (!p) return;
    if (p.hidden) { hidden.push(p.kind as LayoutWindow); return; }
    top.push({ window: p.kind as LayoutWindow, share: geo?.columnFractions?.length === OLD_TOP.length ? geo.columnFractions[i] ?? 0.25 : 0.25 });
  });
  const bottom: OldRows['bottom'] = [];
  for (const b of OLD_BOTTOM) {
    const share = geo?.bottomFractions?.[b.panel] ?? b.fallback;
    if (b.slot === 'canvas') {
      if (geo?.canvasHidden) hidden.push('canvas'); else bottom.push({ window: 'canvas', share });
      continue;
    }
    const p = bySlot.get(b.slot);
    if (!p) continue;
    if (p.hidden) hidden.push(p.kind as LayoutWindow); else bottom.push({ window: p.kind as LayoutWindow, share });
  }
  const carried = fromRows({ top, bottom, rowFraction: geo?.rowFraction ?? 0.45, hidden });
  return carried.tree ? carried : defaultLayout();
}


/** The Station geometry with `preset` set, keeping every other saved field (NF1). */
export function withPreset(geo: StationGeometry | undefined, preset: StationPreset): StationGeometry {
  return {
    ...geo,
    rowFraction: geo?.rowFraction ?? 0.35,
    columnFractions: geo?.columnFractions ?? [],
    rightColumnSplit: geo?.rightColumnSplit ?? 0.6,
    preset,
  };
}

/**
 * The windows the toolbar can show or hide in a preset: every one, always
 * (Decision 58 — a preset is a starting arrangement, never a cage).
 */
export function presetKinds(_preset: StationPreset): ReadonlySet<string> | null {
  return null;
}

export interface PresetRows { top: StationWindow[]; bottom: StationWindow[] }

/**
 * A preset's arrangement (Decision 58): the saved order when there is one,
 * else the preset's own; any window it does not place yet joins the end of
 * the bottom row (it shows there once you show it).
 */
export function presetRows(preset: RowsPreset['id'], saved?: { top?: readonly string[]; bottom?: readonly string[] }): PresetRows {
  const def = ROWS_PRESETS[preset];
  const isWin = (k: string): k is StationWindow => (STATION_WINDOWS as readonly string[]).includes(k);
  const seen = new Set<string>();
  const clean = (xs: readonly string[]): StationWindow[] => xs.filter((k) => isWin(k) && !seen.has(k) && (seen.add(k), true)) as StationWindow[];
  const top = clean(saved?.top ?? def.top);
  const bottom = clean(saved?.bottom ?? def.bottom);
  for (const k of STATION_WINDOWS) if (!seen.has(k)) { seen.add(k); bottom.push(k); }
  return { top, bottom };
}

/** The arrangement with two windows trading places (dragging one onto the other, or `krnl window swap`). */
export function swapInRows(rows: PresetRows, a: string, b: string): PresetRows {
  const swap = (xs: StationWindow[]): StationWindow[] => xs.map((k) => (k === a ? (b as StationWindow) : k === b ? (a as StationWindow) : k));
  return { top: swap(rows.top), bottom: swap(rows.bottom) };
}
