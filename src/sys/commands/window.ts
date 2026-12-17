// Audit 2026-11-09 #52 (AGENTS.md rule 8) — the window actions the app had
// with no krnl command: show / hide / swap the main windows, the timer's live
// label, the Analytics window's page and range, a media title, an image's alt
// text. Each one writes the board the way the window does it.

import { RESIZABLE_MOTHERS, dockMotherIn, motherColumns, motherSizeOf, resizeMotherIn, swapMothersIn, type DockSide } from '../../shared/motherLayout';
import { pushItemsOffWindows } from '../../shared/pushAside';
import { defaultHidden } from '../../shared/spawnPlace';
import type { CanvasMeta } from '../../shared/canvas';
import { splitLayoutOf, withPreset } from '../../shared/stationLayouts';
import type { StationGeometry } from '../../shared/types/board';
import { contains, hideWindow, isWindow, moveBeside, moveToEdge, parseWindow, printTree, showWindow, swapWindows, windowName, type LayoutWindow, type Side, type SplitLayout } from '../../shared/splitLayout';
import { loadBoardFrom, saveBoardTo } from '../../main/persistence/board';
import { layoutGate } from '../../shared/layoutShape';
import { holdMins } from '../../shared/layoutFit';
import { LAYOUT_PRESETS, presetOf } from '../../shared/layoutPresets';
import type { SysResult } from '../SysFacade';
import type { Board } from '../../shared/types';
import { pomoSetLiveLabel } from '../../renderer/components/nodes/PomoNode/commands';
import { defaultPomoState, type PomoState } from '../../renderer/components/nodes/PomoNode/types';
import { spanTagFor } from '../../renderer/store/spanTags';
import { ANALYTICS_VIEWS, CHAPTER_IDS, CHAPTER_VIEWS } from '../../renderer/components/nodes/AnalyticsNode/types';
import { VIEW_CHAPTER } from '../../renderer/components/nodes/AnalyticsNode/guide';

export interface WindowCtx {
  boardPath: string;
  onBoardChanged?: () => void;
}

type AnyNode = Record<string, unknown> & { id: string; kind: string; isMother?: boolean; config?: Record<string, unknown>; state?: Record<string, unknown>; position?: { x: number; y: number } };
type RawBoard = Record<string, unknown> & { nodes: AnyNode[] };

function load(ctx: WindowCtx): RawBoard | null {
  const raw = loadBoardFrom(ctx.boardPath);
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as RawBoard).nodes)) return null;
  return raw as RawBoard;
}

function save(ctx: WindowCtx, board: RawBoard): void {
  saveBoardTo(ctx.boardPath, { ...board, savedAt: new Date().toISOString() });
  ctx.onBoardChanged?.();
}

/** The names people use for the main windows → their node kind. */
const WINDOW_KINDS: Record<string, string> = {
  todo: 'todo', todos: 'todo', plans: 'todo',
  pomo: 'pomo', timer: 'pomo', record: 'pomo', observe: 'pomo',
  habit: 'habit', habits: 'habit',
  calendar: 'calendar', cal: 'calendar',
  clock: 'clock',
  terminal: 'term', term: 'term',
  analytics: 'analytics',
  health: 'health', watch: 'health', fitbit: 'health',
};
const WINDOW_NAMES = 'todo, timer, habits, calendar, clock, terminal, analytics, health';

function motherOf(board: RawBoard, name: string | undefined): AnyNode | string {
  const kind = name ? WINDOW_KINDS[name.toLowerCase()] : undefined;
  if (!kind) return `"${name ?? ''}" is not a window (${WINDOW_NAMES})`;
  const m = board.nodes.find((n) => n.kind === kind && n.isMother === true);
  return m ?? `No ${name} window on the board`;
}

// ── My layout's split tree (Decision 70), the same model as the app ──────────

/** No screen is known here: on a huge one only the shares count (Calendar and Canvas keep a quarter). */
const SHARES_ONLY = { width: 100_000, height: 100_000 };
const held = (l: SplitLayout): SplitLayout => ({ ...l, tree: holdMins(l.tree, SHARES_ONLY) });

function geoOf(board: RawBoard): StationGeometry | undefined {
  return (board['layoutGeometry'] as { station?: StationGeometry } | undefined)?.station;
}

/** The board's split layout (carried over from the old rows when it has none yet). */
function splitOfBoard(board: RawBoard): SplitLayout {
  const places = board.nodes.filter((n) => n.isMother === true).map((n) => ({
    kind: n.kind,
    slot: n.config?.['stationSlot'] as string | undefined,
    hidden: (n.config?.['stationHidden'] as boolean | undefined) ?? n.kind === 'term',
  }));
  return splitLayoutOf(geoOf(board), places);
}

/** Saves the layout, keeping each mother's stationHidden and the canvasHidden flag in step. */
function saveSplitTo(ctx: WindowCtx, board: RawBoard, next: SplitLayout, andThen?: () => void): void {
  for (const n of board.nodes) {
    if (n.isMother !== true || !isWindow(n.kind)) continue;
    n.config = { ...(n.config ?? {}), stationHidden: !contains(next.tree, n.kind) };
  }
  // (A change that needs the windows' new shown state, written in the same save.)
  andThen?.();
  board['layoutGeometry'] = {
    ...(board['layoutGeometry'] as object | undefined),
    station: { ...withPreset(geoOf(board), 'classic'), canvasHidden: !contains(next.tree, 'canvas'), split: next },
  };
  save(ctx, board);
}

/** A window from a person's word (canvas included), or a message saying which words work. */
function windowOf(name: string | undefined): LayoutWindow | string {
  return parseWindow(name) ?? `"${name ?? ''}" is not a window (${WINDOW_NAMES}, canvas)`;
}

const label = (kind: string): string => (isWindow(kind) ? windowName(kind) : kind);

/** After a window moved or grew on the Free canvas: whatever it now covers moves
 *  aside, as in the app (pushAside.ts). My layout draws windows as panels. */
function clearUnderWindows(board: RawBoard): void {
  if (board['layoutMode'] === 'station') return;
  const canvases = Array.isArray(board['canvases']) ? (board['canvases'] as CanvasMeta[]) : undefined;
  const out = pushItemsOffWindows({ nodes: board.nodes, ...(canvases ? { canvases } : {}) });
  if (out !== board.nodes) board.nodes = [...out];
}

/** The Free canvas's columns, left to right, each top first: "timer | todos / habits | calendar". */
function freeColumns(board: RawBoard): string {
  const mothers = board.nodes.filter((n) => n.isMother === true);
  const shown = mothers.filter((n) => !defaultHidden(n));
  return motherColumns(shown, mothers).map((c) => c.map((n) => label(n.kind)).join(' / ')).join(' | ');
}

/** `move`'s side words on the Free canvas: beside the column, above or under the window. */
function dockOnCanvas(board: RawBoard, w: LayoutWindow, t: LayoutWindow, side: Side): string {
  const a = board.nodes.find((n) => n.kind === w && n.isMother === true);
  const b = board.nodes.find((n) => n.kind === t && n.isMother === true);
  if (!a || !b) return '';
  board.nodes = [...dockMotherIn(board.nodes, a.id, b.id, side satisfies DockSide)];
  clearUnderWindows(board);
  return ` — Free canvas: ${freeColumns(board)}`;
}
const SIDES: readonly Side[] = ['left', 'right', 'top', 'bottom'];

/** `krnl window list [--json]` — every window, shown or hidden, and the layout as a tree (F12). */
export function windowList(ctx: WindowCtx, json = false): SysResult {
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const split = splitOfBoard(board);
  const rows = board.nodes.filter((n) => n.isMother === true && Object.values(WINDOW_KINDS).includes(n.kind))
    .map((n) => ({ window: label(n.kind), kind: n.kind, id: n.id, shown: isWindow(n.kind) && contains(split.tree, n.kind) && !(board['uiMode'] === 'easy' && n.kind === 'term') }));
  rows.push({ window: 'canvas', kind: 'canvas', id: 'canvas', shown: contains(split.tree, 'canvas') });
  const layout = printTree(split.tree);
  const free = freeColumns(board);
  if (json) return { ok: true, message: JSON.stringify({ layout, tree: split.tree, windows: rows, free }), data: { layout, tree: split.tree, windows: rows, free } };
  return { ok: true, message: [`layout: ${layout}`, `free canvas: ${free}`, ...rows.map((r) => `${r.window.padEnd(10)} ${r.shown ? 'shown' : 'hidden'}`)].join('\n'), data: { layout, windows: rows } };
}

/** `krnl window show|hide <name>` — the Station toolbar's buttons (F7). */
export function windowSetShown(ctx: WindowCtx, name: string | undefined, show: boolean): SysResult {
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const w = windowOf(name);
  if (!isWindow(w)) return { ok: false, message: w };
  if (w !== 'canvas' && !board.nodes.some((n) => n.kind === w && n.isMother === true)) return { ok: false, message: `No ${name} window on the board` };
  if (show && w === 'term' && board['uiMode'] === 'easy') {
    return { ok: false, message: 'Easy mode has no terminal; switch to Advanced first (krnl settings mode advanced)' };
  }
  const split = splitOfBoard(board);
  const next = held(show ? showWindow(split, w) : hideWindow(split, w));
  if (show && !layoutGate(split.tree, next.tree, null).ok) return { ok: false, message: TWO_ROWS };
  saveSplitTo(ctx, board, next);
  const note = board['layoutMode'] === 'station' ? '' : ' (applies in My layout; the canvas always shows every window)';
  return { ok: true, message: `${label(w)} ${show ? 'shown' : 'hidden'}${note}`, data: { window: w, shown: show } };
}

/** `krnl window move <window> <left|right|top|bottom> <other|screen>` — beside another window, or along the screen's edge (F2, F4, F12).
 *  With another window, the Free canvas follows: beside its column, above it or under it. */
export function windowMove(ctx: WindowCtx, name: string | undefined, side: string | undefined, target: string | undefined): SysResult {
  const usage = 'Usage: krnl window move <window> <left|right|top|bottom> <other window|screen>   e.g. krnl window move habits bottom todos';
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const w = windowOf(name);
  if (!isWindow(w)) return { ok: false, message: `${w}\n${usage}` };
  if (!side || !(SIDES as readonly string[]).includes(side)) return { ok: false, message: usage };
  const split = splitOfBoard(board);
  if (target === 'screen' || target === 'edge') {
    const next = held(moveToEdge(split, w, side as Side));
    if (!layoutGate(split.tree, next.tree, null).ok) return { ok: false, message: TWO_ROWS };
    saveSplitTo(ctx, board, next);
    return { ok: true, message: `${label(w)} along the ${side} edge — layout: ${printTree(next.tree)}`, data: { layout: printTree(next.tree) } };
  }
  const t = windowOf(target);
  if (!isWindow(t)) return { ok: false, message: `${t}\n${usage}` };
  if (t === w) return { ok: false, message: 'Pick another window to move it beside' };
  if (!contains(split.tree, t)) return { ok: false, message: `${label(t)} is hidden; show it first (krnl window show ${label(t)}) or move beside a shown window` };
  const next = held(moveBeside(split, w, t, side as Side));
  if (!layoutGate(split.tree, next.tree, null).ok) {
    // My layout has no room for it there; the Free canvas has (its columns grow down).
    const free = dockOnCanvas(board, w, t, side as Side);
    if (!free) return { ok: false, message: TWO_ROWS };
    save(ctx, board);
    return { ok: true, message: `${label(w)} ${side === 'top' ? 'above' : side === 'bottom' ? 'under' : `on the ${side} of`} the ${label(t)} on the Free canvas${free}. My layout unchanged: ${TWO_ROWS}`, data: { layout: printTree(split.tree), free: freeColumns(board) } };
  }
  // The Free canvas follows: beside the other window's column, above or under it.
  let free = '';
  saveSplitTo(ctx, board, next, () => { free = dockOnCanvas(board, w, t, side as Side); });
  return { ok: true, message: `${label(w)} ${side === 'top' ? 'above' : side === 'bottom' ? 'below' : `on the ${side} of`} the ${label(t)} — layout: ${printTree(next.tree)}${free}`, data: { layout: printTree(next.tree), free: freeColumns(board) } };
}

/** Decision 79 — what `move` / `show` say when the change would need a third row or a deeper nesting. */
const TWO_ROWS = 'My layout has two rows at most, and a place in a row holds one window or a stack: put it beside a window in a row, or above / below one.';

/** `krnl window preset <laptop|calendar-first>` — a ready-made layout (Decision 79, layout-maker F4, F10). */
export function windowPreset(ctx: WindowCtx, name: string | undefined): SysResult {
  const names = LAYOUT_PRESETS.map((p) => p.id).join('|');
  const p = presetOf(name);
  if (!p) return { ok: false, message: `Usage: krnl window preset <${names}>` };
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  // The CLI does not know the screen: the preset's own shares (the app fits them to the screen when it opens).
  const next = held(p.build(null));
  saveSplitTo(ctx, board, next);
  const note = board['layoutMode'] === 'station' ? '' : ' (applies in My layout)';
  return { ok: true, message: `${p.label}: ${p.hint}${note} — layout: ${printTree(next.tree)}`, data: { preset: p.id, layout: printTree(next.tree) } };
}

/** `krnl window size <name> [width height]` — a window's size on the Free canvas (Decision 60: the Calendar). */
export function windowSize(ctx: WindowCtx, name: string | undefined, width: number | undefined, height: number | undefined): SysResult {
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const m = motherOf(board, name);
  if (typeof m === 'string') return { ok: false, message: m };
  const cur = motherSizeOf(m as never);
  if (width === undefined && height === undefined) return { ok: true, message: `${label(m.kind)}: ${cur.width} × ${cur.height}`, data: cur };
  if (!RESIZABLE_MOTHERS.has(m.kind)) return { ok: false, message: `${label(m.kind)} keeps its size; only the calendar can be resized` };
  const side = Math.max(width ?? 0, height ?? 0);
  if (!Number.isFinite(side) || side <= 0) return { ok: false, message: 'window size: give a size in px (e.g. krnl window size calendar 900)' };
  board.nodes = resizeMotherIn(board.nodes as never, m.id, side) as never;
  clearUnderWindows(board);
  save(ctx, board);
  const now = motherSizeOf(board.nodes.find((n) => n.id === m.id) as never);
  return { ok: true, message: `${label(m.kind)}: ${now.width} × ${now.height} on the Free canvas (it keeps its shape; 540 is the smallest; this device only)`, data: now };
}

/** `krnl window swap <a> <b>` — the two windows trade places and sizes (F3), as dragging one onto the other's middle. */
export function windowSwap(ctx: WindowCtx, a: string | undefined, b: string | undefined): SysResult {
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const wa = windowOf(a);
  if (!isWindow(wa)) return { ok: false, message: wa };
  const wb = windowOf(b);
  if (!isWindow(wb)) return { ok: false, message: wb };
  if (wa === wb) return { ok: false, message: 'Pick two different windows' };
  // On the Free canvas the two windows trade places too (their places in columns
  // included), and what they now cover moves aside.
  const ma = board.nodes.find((n) => n.kind === wa && n.isMother === true);
  const mb = board.nodes.find((n) => n.kind === wb && n.isMother === true);
  if (ma && mb) {
    board.nodes = [...swapMothersIn(board.nodes, ma.id, mb.id)];
    clearUnderWindows(board);
  }
  const split = splitOfBoard(board);
  const next = held(swapWindows(split, wa, wb));
  saveSplitTo(ctx, board, next);
  return { ok: true, message: `${label(wa)} and ${label(wb)} swapped places — layout: ${printTree(next.tree)}` };
}

/** `krnl pomo label "<what you are doing>" [--tag <id>]` — the timer's free-text label (Observe). */
export function pomoLabel(ctx: WindowCtx, text: string | undefined, tag: string | undefined): SysResult {
  if (text === undefined) return { ok: false, message: 'pomo label requires "<text>" (use "" to clear)' };
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const node = board.nodes.find((n) => n.kind === 'pomo');
  if (!node) return { ok: false, message: 'No timer on the board' };
  const prev = { ...defaultPomoState(), ...((node.state ?? {}) as Partial<PomoState>) } as PomoState;
  const spanTag = text.trim() ? spanTagFor(board as unknown as Board, text, tag ?? null) : null;
  node.state = pomoSetLiveLabel(prev, { label: text, tag: spanTag }) as unknown as Record<string, unknown>;
  save(ctx, board);
  return { ok: true, message: text.trim() ? `Timer label: "${text.trim()}"${spanTag ? ` (${spanTag})` : ''}` : 'Timer label cleared' };
}

/** `krnl analytics set [--view v] [--range 7|30|90|365] [--metric m] [--year YYYY]` — the Analytics window's page and range. */
export function analyticsSet(ctx: WindowCtx, opts: { view?: string; range?: number; metric?: string; year?: number; chapter?: string; chart?: string; compare?: string; offset?: number; emphasis?: string }): SysResult {
  // Decision 78 — the chapter, its chart view, Compare, the period and the measure brought forward.
  if (opts.chapter !== undefined && !(CHAPTER_IDS as readonly string[]).includes(opts.chapter)) return { ok: false, message: `--chapter must be one of ${CHAPTER_IDS.join(', ')}` };
  const chartChapter = opts.chapter ?? undefined;
  if (opts.chart !== undefined) {
    const views = chartChapter === 'rhythm' || chartChapter === 'time' || chartChapter === 'plans' ? (CHAPTER_VIEWS[chartChapter] as readonly string[]) : null;
    if (!views) return { ok: false, message: '--chart needs --chapter rhythm, time or plans' };
    if (!views.includes(opts.chart)) return { ok: false, message: `--chart for ${chartChapter} must be one of ${views.join(', ')}` };
  }
  if (opts.compare !== undefined && opts.compare !== 'on' && opts.compare !== 'off') return { ok: false, message: '--compare must be on or off' };
  if (opts.offset !== undefined && !(Number.isInteger(opts.offset) && opts.offset >= 0)) return { ok: false, message: '--offset must be 0 or more whole periods back' };
  if (opts.emphasis !== undefined && !['focus', 'tasks', 'none'].includes(opts.emphasis)) return { ok: false, message: '--emphasis must be focus, tasks or none' };
  const METRICS = ['taskCount', 'habitCount', 'focusMin', 'sessions'];
  if (opts.view !== undefined && !(ANALYTICS_VIEWS as readonly string[]).includes(opts.view)) return { ok: false, message: `--view must be one of ${ANALYTICS_VIEWS.join(', ')}` };
  if (opts.range !== undefined && ![7, 30, 90, 365].includes(opts.range)) return { ok: false, message: '--range must be 7, 30, 90 or 365' };
  if (opts.metric !== undefined && !METRICS.includes(opts.metric)) return { ok: false, message: `--metric must be one of ${METRICS.join(', ')}` };
  if (opts.year !== undefined && !(Number.isInteger(opts.year) && opts.year >= 2000 && opts.year <= 2100)) return { ok: false, message: '--year must be a year like 2026' };
  if ([opts.view, opts.range, opts.metric, opts.year, opts.chapter, opts.chart, opts.compare, opts.offset, opts.emphasis].every((v) => v === undefined)) {
    return { ok: false, message: 'analytics set needs --chapter, --chart, --range, --compare, --offset, --emphasis, --view, --metric or --year' };
  }
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const node = board.nodes.find((n) => n.kind === 'analytics' && n.isMother === true) ?? board.nodes.find((n) => n.kind === 'analytics');
  if (!node) return { ok: false, message: 'No Analytics window on the board' };
  node.state = {
    ...(node.state ?? {}),
    ...(opts.view !== undefined ? { view: opts.view } : {}),
    ...(opts.range !== undefined ? { rangeDays: opts.range } : {}),
    ...(opts.metric !== undefined ? { metric: opts.metric } : {}),
    ...(opts.year !== undefined ? { year: opts.year } : {}),
    ...(opts.view !== undefined ? { chapter: VIEW_CHAPTER[opts.view as keyof typeof VIEW_CHAPTER] } : {}),
    ...(opts.range !== undefined ? { offset: 0 } : {}),
    ...(opts.chapter !== undefined ? { chapter: opts.chapter } : {}),
    ...(opts.chart !== undefined && chartChapter === 'rhythm' ? { rhythmView: opts.chart } : {}),
    ...(opts.chart !== undefined && chartChapter === 'time' ? { timeView: opts.chart } : {}),
    ...(opts.chart !== undefined && chartChapter === 'plans' ? { plansView: opts.chart } : {}),
    ...(opts.compare !== undefined ? { compare: opts.compare === 'on' } : {}),
    ...(opts.offset !== undefined ? { offset: opts.offset } : {}),
    ...(opts.emphasis !== undefined ? { emphasis: opts.emphasis === 'none' ? null : opts.emphasis } : {}),
  };
  save(ctx, board);
  const s = node.state;
  const chapter = String(s['chapter'] ?? VIEW_CHAPTER[(s['view'] as keyof typeof VIEW_CHAPTER) ?? 'overview'] ?? 'overview');
  const off = Number(s['offset'] ?? 0);
  return { ok: true, message: `Analytics: ${chapter}, ${String(s['rangeDays'] ?? 30)} days${off > 0 ? `, ${off} ${off === 1 ? 'period' : 'periods'} back` : ''}${s['compare'] ? ', comparing' : ''}` };
}

/** `krnl health window [--view now|today|patterns] [--range 14|30|90] [--stage lime|dark]` — the Health window's view (Decision 76). */
export function healthWindowSet(ctx: WindowCtx, args: readonly string[]): SysResult {
  const flag = (name: string): string | undefined => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
  const rawView = flag('view');
  const view = rawView === 'day' ? 'today' : rawView;
  const rangeRaw = flag('range');
  const range = rangeRaw !== undefined ? Number(rangeRaw) : undefined;
  const stage = flag('stage');
  if (view !== undefined && !['now', 'today', 'sleep', 'patterns', 'coach'].includes(view)) return { ok: false, message: '--view must be now, today, sleep, patterns or coach' };
  if (range !== undefined && ![14, 30, 90].includes(range)) return { ok: false, message: '--range must be 14, 30 or 90' };
  if (stage !== undefined && !['lime', 'dark'].includes(stage)) return { ok: false, message: '--stage must be lime or dark' };
  if (view === undefined && range === undefined && stage === undefined) return { ok: false, message: 'health window needs --view, --range or --stage' };
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const node = board.nodes.find((n) => n.kind === 'health' && n.isMother === true);
  if (!node) return { ok: false, message: 'No Health window on the board' };
  node.state = {
    ...(node.state ?? {}),
    ...(view !== undefined ? { view } : {}),
    ...(range !== undefined ? { rangeDays: range } : {}),
    ...(stage !== undefined ? { stage } : {}),
  };
  save(ctx, board);
  const s = node.state;
  return { ok: true, message: `Health: ${String(s['view'] ?? 'today')}, ${String(s['rangeDays'] ?? 30)} days, ${String(s['stage'] ?? 'lime')} stage` };
}

function findByRef(board: RawBoard, kind: string, ref: string | undefined): AnyNode | string {
  if (!ref) return `needs a ${kind} id`;
  const exact = board.nodes.find((n) => n.kind === kind && n.id === ref);
  if (exact) return exact;
  const hits = ref.length >= 4 ? board.nodes.filter((n) => n.kind === kind && n.id.startsWith(ref)) : [];
  if (hits.length === 1) return hits[0]!;
  return hits.length > 1 ? `"${ref}" matches ${hits.length} ${kind} nodes; use more of the id` : `No ${kind} node "${ref}" (krnl ${kind} list)`;
}

/** `krnl media title <id> "<title>"` */
export function mediaTitle(ctx: WindowCtx, ref: string | undefined, title: string | undefined): SysResult {
  if (title === undefined) return { ok: false, message: 'media title <id> "<title>"' };
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const n = findByRef(board, 'media', ref);
  if (typeof n === 'string') return { ok: false, message: n };
  n.state = { ...(n.state ?? {}), title: title.trim() };
  save(ctx, board);
  return { ok: true, message: `Media ${n.id.slice(0, 8)} titled "${title.trim()}"` };
}

/** `krnl image alt <id> "<text>"` — what the picture shows, for screen readers. */
export function imageAlt(ctx: WindowCtx, ref: string | undefined, alt: string | undefined): SysResult {
  if (alt === undefined) return { ok: false, message: 'image alt <id> "<text>"' };
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const n = findByRef(board, 'image', ref);
  if (typeof n === 'string') return { ok: false, message: n };
  n.state = { ...(n.state ?? {}), alt: alt.trim() };
  save(ctx, board);
  return { ok: true, message: `Image ${n.id.slice(0, 8)} alt text set` };
}
