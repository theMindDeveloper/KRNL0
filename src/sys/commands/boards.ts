// sys board / card — CLI twin of the top-bar board menu and the card menus
// (Decision 74, boards.md F11). One plan, many boards: the boards are the
// canvases of the one board.json.
//   board list [--json]              list boards (* = the open one) with their cards and notes
//   board new <name>                 create a board and open it
//   board switch <ref>               open a board (id, name or the start of one)
//   board rename <ref> <name>        rename a board
//   board delete <ref>               delete a board's notes and drawings (tasks stay; not the last board)
//   card show <task|habit> [board]   show a card on a board too (default: the open board)
//   card hide <task|habit> [board]   take a card off a board (it stays on its other boards)

import { loadBoardFrom, saveBoardTo } from '../../main/persistence/board';
import type { SysResult } from '../SysFacade';
import {
  activeCanvasOf,
  addCanvas,
  boardsOfCard,
  deleteCanvas,
  hideCardFrom,
  isCard,
  isEverywhere,
  isOnCanvas,
  newCanvasId,
  normalizeCanvases,
  positionOn,
  renameCanvas,
  resolveCanvas,
  showCardOn,
  switchCanvas,
  type CanvasBoardLike,
  type CanvasMeta,
  type Spot,
} from '../../shared/canvas';
import { resolveNodeRef } from '../../shared/dispatch/resolveRef';
import type { BoardShape } from '../../shared/dispatch/types';

export interface BoardCtx {
  boardPath: string;
  onBoardChanged?: () => void;
}

type Raw = CanvasBoardLike<{ id: string; kind: string; isMother?: boolean; canvasId?: string; shownOn?: Record<string, Spot>; position: Spot; state?: unknown }> & Record<string, unknown>;

function load(ctx: BoardCtx): Raw | null {
  const raw = loadBoardFrom(ctx.boardPath);
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as { nodes?: unknown }).nodes)) return null;
  if (!Array.isArray((raw as { edges?: unknown }).edges)) (raw as { edges: unknown[] }).edges = [];
  return normalizeCanvases(raw as Raw);
}

function save(ctx: BoardCtx, board: Raw): void {
  saveBoardTo(ctx.boardPath, { ...board, savedAt: new Date().toISOString() });
  ctx.onBoardChanged?.();
}

function findBoard(board: Raw, ref: string | undefined): CanvasMeta | string {
  if (!ref) return 'missing board name';
  const hit = resolveCanvas(board.canvases ?? [], ref);
  if (hit === 'ambiguous') return `board "${ref}" is ambiguous`;
  if (hit) return hit;
  // The start of a name, as the menu's search would.
  const lower = ref.toLowerCase();
  const loose = (board.canvases ?? []).filter((c) => c.name.toLowerCase().startsWith(lower));
  if (loose.length === 1) return loose[0]!;
  return loose.length > 1 ? `board "${ref}" is ambiguous` : `no board "${ref}"`;
}

function nameTaken(board: Raw, name: string, except?: string): boolean {
  return (board.canvases ?? []).some((c) => c.id !== except && c.name.toLowerCase() === name.toLowerCase());
}

function countsOn(board: Raw, id: string): { cards: number; notes: number } {
  let cards = 0; let notes = 0;
  for (const n of board.nodes) {
    if (isEverywhere(n) || !isOnCanvas(n, id)) continue;
    if (isCard(n)) cards++; else notes++;
  }
  return { cards, notes };
}

export function boardList(ctx: BoardCtx, json: boolean): SysResult {
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const active = activeCanvasOf(board);
  const rows = (board.canvases ?? []).map((c) => ({ id: c.id, name: c.name, active: c.id === active, ...countsOn(board, c.id) }));
  if (json) return { ok: true, message: JSON.stringify(rows), data: rows };
  const lines = rows.map((r) => `${r.active ? '*' : ' '} ${r.id}  ${r.name}  (${r.cards} card${r.cards === 1 ? '' : 's'}, ${r.notes} other item${r.notes === 1 ? '' : 's'})`);
  lines.push('  the plan (todos, habits, calendar, timer, analytics) is the same on every board');
  return { ok: true, message: lines.join('\n'), data: rows };
}

export function boardNew(ctx: BoardCtx, name: string | undefined): SysResult {
  const trimmed = name?.trim();
  if (!trimmed) return { ok: false, message: 'a board needs a name' };
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  if (nameTaken(board, trimmed)) return { ok: false, message: `there is already a board called "${trimmed}"` };
  const id = newCanvasId();
  save(ctx, switchCanvas(addCanvas(board, trimmed, id), id));
  return { ok: true, message: `created board ${id} "${trimmed}" and opened it`, data: { id, name: trimmed } };
}

export function boardSwitch(ctx: BoardCtx, ref: string | undefined): SysResult {
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const c = findBoard(board, ref);
  if (typeof c === 'string') return { ok: false, message: c };
  save(ctx, switchCanvas(board, c.id));
  return { ok: true, message: `switched to board "${c.name}"`, data: c };
}

export function boardRename(ctx: BoardCtx, ref: string | undefined, name: string | undefined): SysResult {
  const trimmed = name?.trim();
  if (!trimmed) return { ok: false, message: 'a board needs a name' };
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const c = findBoard(board, ref);
  if (typeof c === 'string') return { ok: false, message: c };
  if (nameTaken(board, trimmed, c.id)) return { ok: false, message: `there is already a board called "${trimmed}"` };
  save(ctx, renameCanvas(board, c.id, trimmed));
  return { ok: true, message: `renamed the board to "${trimmed}"`, data: { id: c.id, name: trimmed } };
}

export function boardDelete(ctx: BoardCtx, ref: string | undefined): SysResult {
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const c = findBoard(board, ref);
  if (typeof c === 'string') return { ok: false, message: c };
  const next = deleteCanvas(board, c.id);
  if (!next) return { ok: false, message: 'cannot delete the last board' };
  const removed = board.nodes.length - next.nodes.length;
  save(ctx, next);
  return { ok: true, message: `deleted board "${c.name}" (${removed} note${removed === 1 ? '' : 's'} and item${removed === 1 ? '' : 's'} removed; tasks and habits stay)`, data: { id: c.id, removed } };
}

/** A task by id or name, or a habit card by its habit's name. */
function findCard(board: Raw, ref: string | undefined): { id: string; label: string } | string {
  if (!ref) return 'missing task or habit';
  const t = resolveNodeRef(board as unknown as BoardShape, ref, 'todo.task');
  if (t.ok) {
    const n = board.nodes.find((x) => x.id === t.id);
    return { id: t.id, label: ((n?.state as { text?: string } | undefined)?.text) ?? t.id };
  }
  if (t.reason === 'ambiguous') return `"${ref}" matches several tasks: ${(t.matches ?? []).join(', ')}`;
  const habits = ((board.nodes.find((n) => n.kind === 'habit' && n.isMother)?.state as { habits?: Array<{ id: string; name: string }> } | undefined)?.habits) ?? [];
  const lower = ref.toLowerCase();
  const lanes = board.nodes.filter((n) => n.kind === 'habit.lane' && (n.id.startsWith(ref)
    || habits.some((h) => h.id === (n.state as { habitId?: string } | undefined)?.habitId && h.name.toLowerCase() === lower)));
  if (lanes.length === 1) {
    const hid = (lanes[0]!.state as { habitId?: string } | undefined)?.habitId;
    return { id: lanes[0]!.id, label: habits.find((h) => h.id === hid)?.name ?? lanes[0]!.id };
  }
  if (lanes.length > 1) return `"${ref}" matches several habit cards`;
  return `no task or habit card "${ref}"`;
}

export function cardShow(ctx: BoardCtx, ref: string | undefined, boardRef: string | undefined): SysResult {
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const card = findCard(board, ref);
  if (typeof card === 'string') return { ok: false, message: card };
  const target = boardRef ? findBoard(board, boardRef) : (board.canvases ?? []).find((c) => c.id === activeCanvasOf(board))!;
  if (typeof target === 'string') return { ok: false, message: target };
  const node = board.nodes.find((n) => n.id === card.id)!;
  if (isOnCanvas(node, target.id)) return { ok: true, message: `"${card.label}" is already on "${target.name}"`, data: { id: card.id, board: target.id } };
  // At its spot on the open board: the view is the same on every board.
  const at = positionOn(node, activeCanvasOf(board));
  save(ctx, showCardOn(board, card.id, target.id, at));
  return { ok: true, message: `"${card.label}" is now on "${target.name}" too`, data: { id: card.id, board: target.id } };
}

export function cardHide(ctx: BoardCtx, ref: string | undefined, boardRef: string | undefined): SysResult {
  const board = load(ctx);
  if (!board) return { ok: false, message: 'No board found' };
  const card = findCard(board, ref);
  if (typeof card === 'string') return { ok: false, message: card };
  const target = boardRef ? findBoard(board, boardRef) : (board.canvases ?? []).find((c) => c.id === activeCanvasOf(board))!;
  if (typeof target === 'string') return { ok: false, message: target };
  const node = board.nodes.find((n) => n.id === card.id)!;
  if (!isOnCanvas(node, target.id)) return { ok: false, message: `"${card.label}" is not on "${target.name}"` };
  const next = hideCardFrom(board, card.id, target.id);
  if (!next) return { ok: false, message: `"${card.label}" is only on "${target.name}": delete the task to remove its card` };
  save(ctx, next);
  const left = boardsOfCard(next.nodes.find((n) => n.id === card.id)!).map((id) => (board.canvases ?? []).find((c) => c.id === id)?.name ?? id);
  return { ok: true, message: `"${card.label}" is off "${target.name}" (still on ${left.join(', ')})`, data: { id: card.id, board: target.id } };
}
