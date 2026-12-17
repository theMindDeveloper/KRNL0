// krnl arrange — the board in words, and cards put where they belong
// (docs/06-requirements/canvas-arrange.md, Decision 86).
//   arrange show                     the board as an assistant can understand it
//   arrange plan <json>|-|--file     makes and places a whole structure
//   arrange put <ref>... --frame     existing cards into a frame
//   arrange tidy [<frame>...]        lays out again what is there
//   arrange check                    what is wrong, each with the command that fixes it
// Headless: board.json is read and written once per command, which makes it one
// undo step in an open window.

import { readFileSync } from 'fs';
import { loadBoardFrom, saveBoardTo } from '../../main/persistence/board';
import type { SysResult } from '../SysFacade';
import {
  applyPlan, boardWords, checkBoard, findFrame, frameLines, parsePlan, problemLines, putInFrame, readBoard, roomWords, tidyBoard,
  type ABoard, type ANode, type ArrangeOpts, type PlanReport, type Problem, type ReadFrame,
} from '../../shared/arrange';
import { activeCanvasOf, isOnCanvas, normalizeCanvases, resolveCanvas } from '../../shared/canvas';
import { resolutionError, resolveHabitRef, resolveNodeRef, uniquePrefixes } from '../../shared/dispatch/resolveRef';
import type { BoardShape } from '../../shared/dispatch/types';
import { arrangeOpts } from '../place';

export interface ArrangeCtx { boardPath: string; onBoardChanged?: () => void }

interface Open { board: ABoard; opts: ArrangeOpts; canvasId: string; name: string }

function open(ctx: ArrangeCtx, ref: string | undefined): Open | string {
  const raw = loadBoardFrom(ctx.boardPath) as Partial<ABoard> | null;
  if (!raw || !Array.isArray(raw.nodes)) return 'No board found';
  const board = normalizeCanvases({ ...raw, nodes: raw.nodes, edges: raw.edges ?? [] } as never) as ABoard;
  const list = board.canvases ?? [];
  let c = list.find((x) => x.id === activeCanvasOf(board))!;
  if (ref !== undefined) {
    const hit = resolveCanvas(list, ref);
    if (!hit || hit === 'ambiguous') return hit ? `board "${ref}" is ambiguous` : `no board "${ref}" (krnl board list)`;
    c = hit;
  }
  return { board, opts: { ...arrangeOpts(board), canvasId: c.id }, canvasId: c.id, name: c.name };
}

function save(ctx: ArrangeCtx, before: ABoard, after: ABoard): void {
  if (after === before) return;
  saveBoardTo(ctx.boardPath, { ...(after as unknown as Record<string, unknown>), savedAt: new Date().toISOString() });
  ctx.onBoardChanged?.();
}

const fail = (message: string): SysResult => ({ ok: false, message });
const out = (json: boolean, data: unknown, words: string): SysResult => ({ ok: true, message: json ? JSON.stringify(data) : words, data });

/** Short ids that can be typed back; "new" for what a dry run only imagines. */
function shortIds(board: ABoard, imagined: ReadonlySet<string> = new Set()): (id: string) => string {
  const ids = board.nodes.map((n) => n.id);
  const short = uniquePrefixes(ids);
  return (id) => (imagined.has(id) ? 'new' : short.get(id) ?? id);
}

const leftOver = (problems: readonly Problem[]): string[] => (problems.length ? ['', 'Still wrong with the layout:', ...problemLines(problems)] : []);

export function arrangeShow(ctx: ArrangeCtx, boardRef: string | undefined, json: boolean): SysResult {
  const o = open(ctx, boardRef);
  if (typeof o === 'string') return fail(o);
  const read = readBoard(o.board, o.opts);
  return out(json, read, boardWords(read, shortIds(o.board)));
}

export function arrangeCheck(ctx: ArrangeCtx, boardRef: string | undefined, json: boolean): SysResult {
  const o = open(ctx, boardRef);
  if (typeof o === 'string') return fail(o);
  const problems = checkBoard(o.board, o.opts);
  const words = problems.length
    ? [`${problems.length} ${problems.length === 1 ? 'problem' : 'problems'} on "${o.name}":`, ...problemLines(problems)].join('\n')
    : `Nothing wrong with the layout of "${o.name}".`;
  // `answer`: printed as the answer it is, also when the exit code is 1.
  return { ok: problems.length === 0, message: json ? JSON.stringify({ problems }) : words, data: { problems, answer: true } };
}

export function arrangePlan(ctx: ArrangeCtx, text: string | undefined, file: string | undefined, dry: boolean, boardRef: string | undefined, json: boolean): SysResult {
  let source = text;
  if (file !== undefined) {
    try { source = readFileSync(file, 'utf8'); } catch { return fail(`cannot read ${file}`); }
  }
  if (source === '-') return fail('arrange plan -: the plan is read from stdin by krnl in a terminal; here, give the JSON itself');
  if (!source?.trim()) return fail('arrange plan needs the plan as JSON: arrange plan \'<json>\', --file <path>, or - for stdin (krnl help arrange has an example)');
  let raw: unknown;
  try { raw = JSON.parse(source.replace(/^﻿/, '')); } catch (e) {
    return fail(`arrange plan: that is not valid JSON (${e instanceof Error ? e.message : String(e)}). In PowerShell, pass it through stdin: ... | krnl arrange plan -`);
  }
  const parsed = parsePlan(raw);
  if (!parsed.ok) return fail(['arrange plan: nothing was made.', ...parsed.errors.map((e) => `  - ${e}`)].join('\n'));
  const o = open(ctx, boardRef);
  if (typeof o === 'string') return fail(o);
  const r = applyPlan(o.board, parsed.plan, o.opts);
  if (!r.ok) return fail(['arrange plan: nothing was made.', ...r.errors.map((e) => `  - ${e}`)].join('\n'));
  const read = readBoard(r.board, o.opts);
  if (!dry && r.report.changed) save(ctx, o.board, r.board);
  const had = new Set(o.board.nodes.map((n) => n.id));
  const imagined = new Set(dry ? r.board.nodes.filter((n) => !had.has(n.id)).map((n) => n.id) : []);
  const frames = r.report.frames.map((f) => read.frames.find((x) => x.id === f.id)).filter((f): f is ReadFrame => !!f);
  const data = { dry, changed: r.report.changed, made: r.report, frames, problems: read.problems };
  return out(json, data, planWords(r.report, frames, read.problems, shortIds(r.board, imagined), dry));
}

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const and = (xs: readonly string[]): string => xs.join(', ').replace(/, (?=[^,]*$)/, ' and ');

function planWords(r: PlanReport, frames: readonly ReadFrame[], problems: readonly Problem[], short: (id: string) => string, dry: boolean): string {
  if (!r.changed) return 'Everything in the plan is there already. Nothing changed.';
  const made = [
    [r.frames.filter((f) => f.made).length, 'frame'], [r.tasks.filter((t) => t.made).length, 'task'], [r.wires, 'wire'], [r.notes, 'note'],
    [r.events.filter((e) => e.made).length, 'event card'], [r.habits.filter((h) => h.made).length, 'habit card'],
  ].filter(([n]) => (n as number) > 0).map(([n, w]) => count(n as number, w as string));
  const L = [`${dry ? 'Would make' : 'Made'}: ${made.length ? and(made) : 'nothing new, only changes to what is there'}.${dry ? ' Nothing has changed yet.' : ''}`];
  const used = [...r.tasks.filter((t) => !t.made).map((t) => t.text), ...r.events.filter((e) => !e.made).map((e) => e.name)];
  if (used.length) L.push(`${dry ? 'Uses' : 'Used'} what was there already:`, ...used.map((u) => `  - "${u}"`));
  if (frames.length) {
    L.push('', dry ? 'The frames would be, top to bottom under the windows:' : 'The frames, top to bottom:');
    for (const f of frames) L.push(...frameLines(f, short));
  }
  if (r.habits.length) L.push('', 'Under the Habits window:', ...r.habits.map((h) => `  - "${h.name}"`));
  const room = roomWords(r.room);
  if (room) L.push('', room);
  if (problems.length) L.push(...leftOver(problems));
  return L.join('\n');
}

export function arrangeTidy(ctx: ArrangeCtx, refs: readonly string[], opts: { all: boolean; topics: boolean; dry: boolean; json: boolean; board: string | undefined }): SysResult {
  const o = open(ctx, opts.board);
  if (typeof o === 'string') return fail(o);
  if (refs.length && (opts.all || opts.topics)) return fail(`arrange tidy: name frames, or use --${opts.all ? 'all' : 'topics'} for the whole board, not both`);
  const frames: string[] = [];
  for (const ref of refs) {
    const f = findFrame(o.board, ref, o.canvasId);
    if ('error' in f) return fail(f.error);
    frames.push(f.id);
  }
  const r = tidyBoard(o.board, { ...o.opts, ...(frames.length ? { frames } : {}), ...(opts.topics ? { topics: true } : {}) });
  const before = checkBoard(o.board, o.opts);
  const read = readBoard(r.board, o.opts);
  if (!opts.dry) save(ctx, o.board, r.board);
  const nodes = new Map<string, ANode>(r.board.nodes.map((n) => [n.id, n]));
  const isFrame = (id: string): boolean => nodes.get(id)?.kind === 'frame';
  const data = { dry: opts.dry, changed: r.board !== o.board, moved: r.moved, made: r.made, fixed: before.length - read.problems.length, problems: read.problems };
  const what = and([
    ...(r.moved.some((id) => !isFrame(id)) ? [count(r.moved.filter((id) => !isFrame(id)).length, r.moved.every((id) => isFrame(id) || ['todo.task', 'habit.lane'].includes(nodes.get(id)?.kind ?? '')) ? 'card' : 'item')] : []),
    ...(r.moved.some(isFrame) ? [count(r.moved.filter(isFrame).length, 'frame')] : []),
  ]);
  const L = r.board === o.board ? ['Everything is in its place already. Nothing changed.']
    : [`${opts.dry ? 'Would move' : 'Moved'} ${what || 'nothing'}${r.made.length ? ` and ${opts.dry ? 'make' : 'made'} ${count(r.made.length, 'frame')}` : ''}.${opts.dry ? ' Nothing has changed yet.' : ' One undo brings it back.'}`];
  if (r.made.length) L.push(...read.frames.filter((f) => r.made.includes(f.id)).flatMap((f) => frameLines(f, shortIds(r.board, new Set(opts.dry ? r.made : [])))));
  if (before.length > read.problems.length) L.push(`${count(before.length - read.problems.length, 'problem')} ${opts.dry ? 'would be' : ''} fixed.`.replace('  ', ' '));
  L.push(...leftOver(read.problems));
  return out(opts.json, data, L.join('\n'));
}

/** A card by task ref, habit or event name, or the id of anything on the board. */
function findCard(o: Open, ref: string): { id: string } | string {
  const shape = o.board as unknown as BoardShape;
  const t = resolveNodeRef(shape, ref, 'todo.task');
  let id = t.ok ? t.id : null;
  if (!id) {
    const h = resolveHabitRef(shape, ref);
    const lane = h.ok ? o.board.nodes.find((n) => n.kind === 'habit.lane' && (n.state as { habitId?: unknown } | null)?.habitId === h.id.habitId) : undefined;
    if (h.ok && !lane) return `"${ref}" has no card on the canvas yet: name it in arrange plan (habits, or events.refs)`;
    id = lane?.id ?? null;
  }
  if (!id && !t.ok && t.reason === 'ambiguous') return resolutionError('card', ref, t);
  if (!id) {
    const any = resolveNodeRef(shape, ref);
    if (!any.ok) return resolutionError('card', ref, any);
    id = any.id;
  }
  const n = o.board.nodes.find((x) => x.id === id)!;
  if (n.isMother) return `"${ref}" is a window: windows never move`;
  if (n.kind === 'frame') return `"${ref}" is a frame: arrange put moves cards`;
  if (!isOnCanvas(n, o.canvasId)) return `"${ref}" is not on the board "${o.name}" (krnl card show <ref>)`;
  return { id };
}

export function arrangePut(ctx: ArrangeCtx, refs: readonly string[], frameRef: string | undefined, boardRef: string | undefined, json: boolean): SysResult {
  if (!refs.length || !frameRef) return fail('arrange put requires <ref>... and --frame <frame>');
  const o = open(ctx, boardRef);
  if (typeof o === 'string') return fail(o);
  const f = findFrame(o.board, frameRef, o.canvasId);
  if ('error' in f) return fail(f.error);
  const ids: string[] = [];
  for (const ref of refs) {
    const c = findCard(o, ref);
    if (typeof c === 'string') return fail(c);
    if (!ids.includes(c.id)) ids.push(c.id);
  }
  const r = putInFrame(o.board, f.id, ids, o.opts);
  save(ctx, o.board, r.board);
  const frame = readBoard(r.board, o.opts).frames.find((x) => x.id === f.id);
  const room = roomWords(r.room);
  return out(json, { frame: f.id, put: ids, changed: r.board !== o.board, room: r.room },
    [r.board === o.board ? 'They are in that frame already. Nothing changed.' : `Put ${count(ids.length, 'card')} into the frame.${room ? ` ${room}` : ''}`,
      ...(frame ? frameLines(frame, shortIds(r.board)) : [])].join('\n'));
}

