// Separate boards (Decision 49, docs/06-requirements/boards.md). Main process
// and sys CLI only; pure fs, no Electron.
//
// A board is complete on its own: todos, habits, calendar, timer history,
// analytics (the time log), notes and drawings. Nothing is shared between
// boards.
//
// How it is stored, so that nothing else in the app has to change:
//
//   <dir>/board.json, <dir>/timelog/     the ACTIVE board (as before)
//   <dir>/boards.json                    the list of boards and which is active
//   <dir>/boards/<id>/board.json, …/timelog/   every other board, parked
//
// Switching parks the active board's files in its folder and brings the
// target's files back to <dir>. Every reader of board.json (the window, the
// CLI, reminders, the floating timer) therefore always sees the active board.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'fs';
import { join } from 'path';
import { activeCanvasOf, isCard, normalizeCanvases, type CanvasBoardLike } from '../../shared/canvas';
import { parseTimeLogText, serializeEntry, sortEntries, type TimeLogEntry } from '../../shared/timelog';
import { randomUUID } from 'crypto';
import { readBoardText, saveBoardTo, seedBoard, sleepSync, writeFileAtomic } from './board';
import { TIMELOG_DIRNAME } from './timelog';
import { mergeCoachLogInto } from '../coach/store';

/** The coach's log folder beside a board (study-coach F28): parked and brought back with it. */
const COACH_DIRNAME = 'coach';

export const BOARDS_INDEX = 'boards.json';
export const BOARDS_DIRNAME = 'boards';
export const BOARD_FILE = 'board.json';

export interface BoardMeta { id: string; name: string }
export interface BoardRecording { boardId: string; startedAt: string; label: string }
export interface BoardsIndex {
  version: 1;
  activeId: string;
  boards: BoardMeta[];
  /** A timer left running (or on a break) in a board that is not the active one. */
  recording?: BoardRecording | null;
  /** Set once by a migration (now: separate boards → one plan); cleared when the owner has read it. */
  notice?: { kept: string; others: string[] } | null;
  /** Decision 80: the one-time move to one plan has run (boards.md F10). */
  onePlan?: true;
}
export interface BoardRow extends BoardMeta { active: boolean; plans: number; habits: number }
export interface BoardsList { activeId: string; boards: BoardRow[]; recording: BoardRecording | null; notice: BoardsIndex['notice'] }

type Raw = Record<string, unknown> & { nodes: Array<Record<string, unknown>>; edges: Array<Record<string, unknown>> };

const indexPath = (dir: string): string => join(dir, BOARDS_INDEX);
const parkedDir = (dir: string, id: string): string => join(dir, BOARDS_DIRNAME, id);
const activeBoardPath = (dir: string): string => join(dir, BOARD_FILE);

export function newBoardId(now = Date.now()): string {
  return `board-${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function readRaw(path: string): Raw | null {
  if (!existsSync(path)) return null;
  const text = readBoardText(path);
  if (text === null) return null;
  try {
    const parsed = JSON.parse(text) as Raw;
    if (!Array.isArray(parsed.nodes)) parsed.nodes = [];
    if (!Array.isArray(parsed.edges)) parsed.edges = [];
    return parsed;
  } catch {
    return null;
  }
}

function writeIndex(dir: string, index: BoardsIndex): void {
  mkdirSync(dir, { recursive: true });
  writeFileAtomic(indexPath(dir), JSON.stringify(index, null, 2));
}

function mother(board: Raw | null, kind: string): Record<string, unknown> | undefined {
  return board?.nodes.find((n) => n.kind === kind && n.isMother === true);
}

/** One fact per board for the menu: open plans and habits. */
function factsOf(board: Raw | null): { plans: number; habits: number } {
  const items = (mother(board, 'todo')?.state as { items?: Array<{ done?: boolean }> } | undefined)?.items ?? [];
  const habits = (mother(board, 'habit')?.state as { habits?: Array<{ archived?: boolean }> } | undefined)?.habits ?? [];
  return { plans: items.filter((i) => !i.done).length, habits: habits.filter((h) => !h.archived).length };
}

/** A timer that is running, paused or on a break in this board. */
function recordingOf(board: Raw | null, boardId: string): BoardRecording | null {
  const st = mother(board, 'pomo')?.state as { status?: string; startedAt?: string | null; label?: string } | undefined;
  if (!st || !['running', 'paused', 'break'].includes(st.status ?? '')) return null;
  return { boardId, startedAt: st.startedAt ?? new Date().toISOString(), label: st.label ?? '' };
}

/**
 * The list for a folder that has none yet. Decision 80: boards are the
 * canvases of the one board.json, so the list always has the one entry
 * (Decision 49 split canvases into separate boards here; that is over).
 */
function firstIndex(dir: string): BoardsIndex {
  const board = readRaw(activeBoardPath(dir));
  const first = (board?.canvases as BoardMeta[] | undefined)?.find((c) => c && typeof c.id === 'string');
  const id = first?.id ?? 'board-main';
  return { version: 1, activeId: id, boards: [{ id, name: first?.name ?? 'Main' }], recording: null, notice: null };
}

/**
 * A list that had to be rebuilt (missing or unreadable) must not forget the
 * boards parked in boards/: each folder with a board.json is listed again,
 * under the name its board carries.
 */
function adoptParked(dir: string, index: BoardsIndex): BoardsIndex {
  const root = join(dir, BOARDS_DIRNAME);
  if (!existsSync(root)) return index;
  const boards = [...index.boards];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === index.activeId) continue;
    if (boards.some((b) => b.id === entry.name) || !existsSync(join(root, entry.name, BOARD_FILE))) continue;
    const own = (readRaw(join(root, entry.name, BOARD_FILE))?.canvases as BoardMeta[] | undefined)?.[0]?.name;
    let name = typeof own === 'string' && own.trim() ? own.trim() : `Board ${boards.length + 1}`;
    while (boards.some((b) => b.name.toLowerCase() === name.toLowerCase())) name = `${name} (found)`;
    boards.push({ id: entry.name, name });
  }
  return { ...index, boards };
}

/** The list of boards. Created on first use (with the one-time migration). */
export function readBoardsIndex(dir: string): BoardsIndex {
  const path = indexPath(dir);
  if (existsSync(path)) {
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as BoardsIndex;
      if (Array.isArray(parsed.boards) && parsed.boards.length > 0 && parsed.boards.some((b) => b.id === parsed.activeId)) return parsed;
    } catch { /* rebuilt below */ }
  }
  const index = adoptParked(dir, firstIndex(dir));
  writeIndex(dir, index);
  return index;
}

export function resolveBoard(index: BoardsIndex, ref: string | undefined): BoardMeta | string {
  const r = ref?.trim();
  if (!r) return 'missing board name';
  const exact = index.boards.filter((b) => b.id === r || b.name.toLowerCase() === r.toLowerCase());
  if (exact.length === 1) return exact[0]!;
  const loose = index.boards.filter((b) => b.id.startsWith(r) || b.name.toLowerCase().startsWith(r.toLowerCase()));
  if (loose.length === 1) return loose[0]!;
  return loose.length > 1 || exact.length > 1 ? `board "${r}" is ambiguous` : `no board "${r}"`;
}

export function listBoards(dir: string): BoardsList {
  const index = readBoardsIndex(dir);
  const boards = index.boards.map((b) => {
    const active = b.id === index.activeId;
    const raw = readRaw(active ? activeBoardPath(dir) : join(parkedDir(dir, b.id), BOARD_FILE));
    return { ...b, active, ...factsOf(raw) };
  });
  const rec = index.recording && index.recording.boardId !== index.activeId && index.boards.some((b) => b.id === index.recording!.boardId)
    ? index.recording : null;
  return { activeId: index.activeId, boards, recording: rec, notice: index.notice ?? null };
}

/** The folder of each board that is not open (for the safety copy before an update). */
export function parkedBoardDirs(dir: string): string[] {
  const root = join(dir, BOARDS_DIRNAME);
  if (!existsSync(root)) return [];
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && existsSync(join(root, e.name, BOARD_FILE)))
      .map((e) => join(root, e.name));
  } catch {
    return [];
  }
}

/** Every board that is not open, as stored (for reminders: a plan in a parked board still reminds). */
export function parkedBoards(dir: string): Array<BoardMeta & { board: unknown }> {
  const index = readBoardsIndex(dir);
  const out: Array<BoardMeta & { board: unknown }> = [];
  for (const b of index.boards) {
    if (b.id === index.activeId) continue;
    const board = readRaw(join(parkedDir(dir, b.id), BOARD_FILE));
    if (board) out.push({ ...b, board });
  }
  return out;
}

export function ackBoardsNotice(dir: string): void {
  const index = readBoardsIndex(dir);
  if (!index.notice) return;
  writeIndex(dir, { ...index, notice: null });
}

/** A new, parked board: empty, or with the active board's habits (their history starts at zero). */
export function createBoard(dir: string, name: string | undefined, opts: { copyHabits?: boolean } = {}): BoardMeta | string {
  const trimmed = name?.trim();
  if (!trimmed) return 'a board needs a name';
  const index = readBoardsIndex(dir);
  if (index.boards.some((b) => b.name.toLowerCase() === trimmed.toLowerCase())) return `there is already a board called "${trimmed}"`;
  const id = newBoardId();
  const seed = seedBoard() as unknown as Raw;
  const active = readRaw(activeBoardPath(dir));
  // The app-wide choices come along: Easy or Advanced, the layout.
  if (active?.uiMode) seed.uiMode = active.uiMode;
  if (active?.layoutMode) seed.layoutMode = active.layoutMode;
  if (opts.copyHabits) {
    const from = (mother(active, 'habit')?.state as { habits?: Array<Record<string, unknown>> } | undefined)?.habits ?? [];
    const target = mother(seed, 'habit');
    if (target) {
      const state = (target.state ?? {}) as Record<string, unknown>;
      target.state = {
        ...state,
        habits: from.filter((h) => !h.archived).map((h) => {
          // History stays behind: ticks, counts, rest days, pauses, moved times.
          // The habit starts today here, so no earlier day reads as missed.
          const { log: _l, counts: _c, exceptions: _e, rest: _r, pauses: _p, ...keep } = h;
          void _l; void _c; void _e; void _r; void _p;
          // A new id too: nothing remembered about the original (a dismissed hint) applies here.
          return { ...keep, id: randomUUID(), log: [], createdAt: new Date().toISOString() };
        }),
      };
    }
  }
  mkdirSync(parkedDir(dir, id), { recursive: true });
  saveBoardTo(join(parkedDir(dir, id), BOARD_FILE), seed);
  const meta = { id, name: trimmed };
  writeIndex(dir, { ...index, boards: [...index.boards, meta] });
  return meta;
}

export function renameBoard(dir: string, ref: string | undefined, name: string | undefined): BoardMeta | string {
  const trimmed = name?.trim();
  if (!trimmed) return 'a board needs a name';
  const index = readBoardsIndex(dir);
  const hit = resolveBoard(index, ref);
  if (typeof hit === 'string') return hit;
  if (index.boards.some((b) => b.id !== hit.id && b.name.toLowerCase() === trimmed.toLowerCase())) return `there is already a board called "${trimmed}"`;
  const meta = { id: hit.id, name: trimmed };
  writeIndex(dir, { ...index, boards: index.boards.map((b) => (b.id === hit.id ? meta : b)) });
  return meta;
}

/** Deletes a parked board. Its files are kept in boards/.deleted/ (never the active or the last board). */
export function deleteBoard(dir: string, ref: string | undefined): BoardMeta | string {
  const index = readBoardsIndex(dir);
  const hit = resolveBoard(index, ref);
  if (typeof hit === 'string') return hit;
  if (index.boards.length <= 1) return 'cannot delete the last board';
  if (hit.id === index.activeId) return 'switch to another board first: the open board cannot be deleted';
  const from = parkedDir(dir, hit.id);
  if (existsSync(from)) {
    const bin = join(dir, BOARDS_DIRNAME, '.deleted');
    mkdirSync(bin, { recursive: true });
    renameSync(from, join(bin, `${hit.id}-${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}`));
  }
  writeIndex(dir, {
    ...index,
    boards: index.boards.filter((b) => b.id !== hit.id),
    recording: index.recording?.boardId === hit.id ? null : index.recording ?? null,
  });
  return hit;
}

function moveInto(from: string, to: string): void {
  if (!existsSync(from)) return;
  if (existsSync(to)) rmSync(to, { recursive: true, force: true });
  // On Windows a scanner or a sync client can hold a file for a moment: wait
  // it out, as every board write does, before calling the switch failed.
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if ((code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') && attempt < 5) { sleepSync(30 * (attempt + 1)); continue; }
      throw err;
    }
  }
}

/**
 * Makes `ref` the active board: parks the active board's files, brings the
 * target's back. If the second half fails, the first is undone, so there is
 * always a board.json. The caller reloads the window afterwards.
 */
export function switchBoard(dir: string, ref: string | undefined): BoardMeta | string {
  const index = readBoardsIndex(dir);
  const hit = resolveBoard(index, ref);
  if (typeof hit === 'string') return hit;
  if (hit.id === index.activeId) return hit;

  const here = activeBoardPath(dir);
  const hereLog = join(dir, TIMELOG_DIRNAME);
  // study-coach F28 (Decision 49): the coach's memory belongs to its board and moves with it
  const hereCoach = join(dir, COACH_DIRNAME);
  const park = parkedDir(dir, index.activeId);
  const target = parkedDir(dir, hit.id);
  const leaving = recordingOf(readRaw(here), index.activeId);

  // Every move is remembered, so a failure at any point (a locked file, a full
  // disk, the list that cannot be written) is undone in reverse: the folder
  // never ends up without its board, or with one board's files under
  // another board's name (NF2).
  const done: Array<[from: string, to: string]> = [];
  const move = (from: string, to: string): void => {
    if (!existsSync(from)) return;
    moveInto(from, to);
    done.push([from, to]);
  };
  try {
    mkdirSync(park, { recursive: true });
    move(here, join(park, BOARD_FILE));
    move(hereLog, join(park, TIMELOG_DIRNAME));
    move(hereCoach, join(park, COACH_DIRNAME));
    if (existsSync(join(target, BOARD_FILE))) move(join(target, BOARD_FILE), here);
    else saveBoardTo(here, seedBoard());
    move(join(target, TIMELOG_DIRNAME), hereLog);
    move(join(target, COACH_DIRNAME), hereCoach);

    // One timer at a time: remember where one is still running.
    const arriving = recordingOf(readRaw(here), hit.id);
    const recording = leaving ?? (index.recording && index.recording.boardId !== hit.id ? index.recording : null);
    writeIndex(dir, { ...index, activeId: hit.id, recording: arriving ? null : recording });
  } catch (err) {
    for (const [from, to] of done.reverse()) {
      try { moveInto(to, from); } catch { /* keep undoing the rest */ }
    }
    return `could not switch board (${err instanceof Error ? err.message : String(err)})`;
  }
  return hit;
}


// ── Decision 80: separate boards become one plan (boards.md F10) ───────────

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const arr = (x: unknown): Obj[] => (Array.isArray(x) ? x.filter(isObj) : []);
const idOf = (x: Obj): string | undefined => (typeof x.id === 'string' ? x.id : undefined);

function motherState(board: Raw, kind: string): Obj | null {
  const m = mother(board, kind);
  if (!m) return null;
  if (!isObj(m.state)) m.state = {};
  return m.state as Obj;
}

/** Append the entries of `from` that `into` does not have yet (by id). */
function unionById(into: Obj[], from: Obj[]): Obj[] {
  const have = new Set(into.map(idOf).filter(Boolean));
  return [...into, ...from.filter((x) => { const id = idOf(x); return id !== undefined && !have.has(id); })];
}

function mergeTimeLog(fromDir: string, intoDir: string): void {
  const src = join(fromDir, TIMELOG_DIRNAME);
  if (!existsSync(src)) return;
  const dst = join(intoDir, TIMELOG_DIRNAME);
  mkdirSync(dst, { recursive: true });
  for (const f of readdirSync(src)) {
    if (!/^\d{4}-\d{2}\.jsonl$/.test(f)) continue;
    const theirs = parseTimeLogText(readFileSync(join(src, f), 'utf8'));
    const mine = existsSync(join(dst, f)) ? parseTimeLogText(readFileSync(join(dst, f), 'utf8')) : [];
    const seen = new Set(mine.map((e) => e.id));
    const added: TimeLogEntry[] = theirs.filter((e) => !seen.has(e.id));
    if (added.length === 0) continue;
    writeFileAtomic(join(dst, f), sortEntries([...mine, ...added]).map(serializeEntry).join('\n') + '\n');
  }
}

/**
 * Pull one separate board into the open one, by id (so a second run adds
 * nothing): its canvases become boards, its cards and free content go on
 * them, its plans, habits, timer history and completions join the shared
 * ones. Returns the names of the boards it became.
 */
function mergeOneInto(into: Raw, from: Raw, meta: BoardMeta): string[] {
  const own = normalizeCanvases(from as unknown as CanvasBoardLike) as unknown as Raw;
  const fromCanvases = (own.canvases as BoardMeta[] | undefined) ?? [];
  const intoCanvases = ((into.canvases as BoardMeta[] | undefined) ?? []).slice();
  const canvasMap = new Map<string, string>();
  const names: string[] = [];
  fromCanvases.forEach((c, i) => {
    // Its own id space: every board's canvas was the seed's "canvas-main", and
    // an old board's id may be that too. Deterministic, so a rerun adds nothing.
    const id = i === 0 ? `merged-${meta.id}` : `merged-${meta.id}-${i}`;
    canvasMap.set(c.id, id);
    const existing = intoCanvases.find((x) => x.id === id);
    if (existing) { names.push(existing.name); return; }
    let name = i === 0 ? meta.name : `${meta.name} ${c.name}`;
    const base = name;
    for (let k = 2; intoCanvases.some((x) => x.name.toLowerCase() === name.toLowerCase()); k++) name = `${base} ${k}`;
    intoCanvases.push({ id, name });
    names.push(name);
  });
  const fromActive = activeCanvasOf(own as { canvases?: BoardMeta[]; activeCanvasId?: string });
  const mapCanvas = (c: unknown): string => canvasMap.get(typeof c === 'string' ? c : fromActive) ?? `merged-${meta.id}`;

  // Plans: the todo items and the tasks' completion record.
  const tIn = motherState(into, 'todo');
  const tFrom = motherState(own, 'todo');
  if (tIn && tFrom) {
    tIn.items = unionById(arr(tIn.items), arr(tFrom.items));
    tIn.tagLibrary = unionById(arr(tIn.tagLibrary), arr(tFrom.tagLibrary));
  }
  const doneIds = new Set(arr(into.completions).map((c) => c.taskId));
  into.completions = [...arr(into.completions), ...arr(own.completions).filter((c) => !doneIds.has(c.taskId))];

  // Habits: a habit with the same name joins the existing one, ticks combined.
  const hIn = motherState(into, 'habit');
  const hFrom = motherState(own, 'habit');
  const habitMap = new Map<string, string>();
  if (hIn && hFrom) {
    const mine = arr(hIn.habits);
    for (const h of arr(hFrom.habits)) {
      const id = idOf(h);
      if (!id || mine.some((m) => idOf(m) === id)) continue;
      const same = mine.find((m) => !m.archived && !h.archived && m.kind === h.kind
        && typeof m.name === 'string' && typeof h.name === 'string' && m.name.trim().toLowerCase() === h.name.trim().toLowerCase());
      if (same) {
        const log = new Set([...(Array.isArray(same.log) ? same.log : []), ...(Array.isArray(h.log) ? h.log : [])].filter((d): d is string => typeof d === 'string'));
        same.log = [...log].sort().reverse();
        habitMap.set(id, idOf(same)!);
      } else {
        mine.push(h);
      }
    }
    hIn.habits = mine;
  }

  // Timer history.
  const pIn = motherState(into, 'pomo');
  const pFrom = motherState(own, 'pomo');
  if (pIn && pFrom) pIn.history = unionById(arr(pIn.history), arr(pFrom.history));

  // Cards and free content, on the boards they become.
  const have = new Set(into.nodes.map((n) => n.id as string));
  for (const n of own.nodes) {
    if (n.isMother === true || typeof n.id !== 'string' || have.has(n.id)) continue;
    const kind = n.kind as string;
    if (kind === 'habit.lane' && isObj(n.state) && typeof n.state.habitId === 'string' && habitMap.has(n.state.habitId)) {
      // Its habit joined one that may already have a card: show that card here.
      const habitId = habitMap.get(n.state.habitId)!;
      const lane = into.nodes.find((x) => x.kind === 'habit.lane' && isObj(x.state) && x.state.habitId === habitId);
      const here = mapCanvas(n.canvasId);
      if (lane) {
        if (lane.canvasId !== here) lane.shownOn = { ...(isObj(lane.shownOn) ? lane.shownOn : {}), [here]: n.position };
        continue;
      }
      into.nodes.push({ ...n, state: { ...n.state, habitId }, canvasId: here });
      have.add(n.id);
      continue;
    }
    // Cards and free content are placed on a board; habit.day / pomo.session are plain data.
    const isPlaced = isCard({ kind, isMother: false }) || (kind !== 'habit.day' && kind !== 'pomo.session');
    const copy: Obj = { ...n };
    delete copy.shownOn;
    if (isPlaced) copy.canvasId = mapCanvas(n.canvasId);
    if (isObj(n.shownOn)) {
      const spots = Object.fromEntries(Object.entries(n.shownOn).filter(([k]) => canvasMap.has(k)).map(([k, v]) => [canvasMap.get(k)!, v]));
      delete spots[copy.canvasId as string];
      if (Object.keys(spots).length) copy.shownOn = spots;
    }
    into.nodes.push(copy as Raw['nodes'][number]);
    have.add(n.id);
  }

  // Wires: on the board they were drawn on, while both ends exist.
  const edgeIds = new Set(into.edges.map((e) => e.id as string));
  for (const e of own.edges) {
    const from = (e.from as { nodeId?: string } | undefined)?.nodeId;
    const to = (e.to as { nodeId?: string } | undefined)?.nodeId;
    if (typeof e.id !== 'string' || edgeIds.has(e.id) || !from || !to || !have.has(from) || !have.has(to)) continue;
    into.edges.push({ ...e, canvasId: mapCanvas(e.canvasId) });
    edgeIds.add(e.id);
  }

  // Drawings.
  const strokes = arr(into.drawings);
  const strokeIds = new Set(strokes.map(idOf));
  for (const d of arr(own.drawings)) {
    if (strokeIds.has(idOf(d))) continue;
    strokes.push({ ...d, canvasId: mapCanvas(d.canvasId) });
  }
  into.drawings = strokes;
  into.canvases = intoCanvases;
  return names;
}

/**
 * boards.md F10: the separate boards of the Decision 49 version are merged
 * into the open board, once. The open board.json is copied first; each merged
 * board's folder moves to boards/.merged-<date>/ (never deleted). A folder
 * that cannot be read stays where it is. Safe to call on every start.
 */
export function mergeSeparateBoards(dir: string): { merged: string[] } {
  const index = readBoardsIndex(dir);
  const others = index.boards.filter((b) => b.id !== index.activeId);
  const firstRun = index.onePlan !== true;
  if (others.length === 0 && !firstRun) return { merged: [] };
  const path = activeBoardPath(dir);
  const raw = readRaw(path);
  if (!raw) return { merged: [] };
  const into = normalizeCanvases(raw as unknown as CanvasBoardLike) as unknown as Raw;
  const active = index.boards.find((b) => b.id === index.activeId)!;

  // Once: the open board is named as its list called it (Decision 49 kept a
  // board's name in boards.json; its canvas still had the seed's name).
  const own = into.canvases as BoardMeta[];
  const renamed = firstRun && own.length === 1 && active.name.trim() !== '' && own[0]!.name !== active.name;
  if (renamed) into.canvases = [{ ...own[0]!, name: active.name }];
  if (others.length === 0) {
    if (renamed) saveBoardTo(path, { ...into, savedAt: new Date().toISOString() });
    writeIndex(dir, { ...index, onePlan: true });
    return { merged: [] };
  }

  const day = new Date().toISOString().slice(0, 10);
  const backup = join(dir, `board.json.before-one-plan-${day}`);
  if (!existsSync(backup)) copyFileSync(path, backup);

  const merged: string[] = [];
  const done: BoardMeta[] = [];
  const kept: BoardMeta[] = [];
  for (const b of others) {
    const from = readRaw(join(parkedDir(dir, b.id), BOARD_FILE));
    if (!from) {
      // Listed but nothing there (or unreadable): a missing folder is dropped
      // from the list, an unreadable one stays listed and in place.
      if (existsSync(join(parkedDir(dir, b.id), BOARD_FILE))) kept.push(b);
      continue;
    }
    merged.push(...mergeOneInto(into, from, b));
    done.push(b);
  }
  if (done.length > 0 || renamed) {
    saveBoardTo(path, { ...into, savedAt: new Date().toISOString() });
    for (const b of done) {
      mergeTimeLog(parkedDir(dir, b.id), dir);
      // The coach's memory (study-coach F28) is one plan's too: it joins the open board's.
      mergeCoachLogInto(join(parkedDir(dir, b.id), COACH_DIRNAME), join(dir, COACH_DIRNAME));
      const bin = join(dir, BOARDS_DIRNAME, `.merged-${day}`);
      mkdirSync(bin, { recursive: true });
      try { moveInto(parkedDir(dir, b.id), join(bin, b.id)); } catch { /* left in place: merging it again adds nothing */ }
    }
  }
  writeIndex(dir, {
    version: 1,
    activeId: active.id,
    boards: [active, ...kept],
    recording: null,
    notice: done.length > 0 ? { kept: (into.canvases as BoardMeta[])[0]?.name ?? active.name, others: merged } : index.notice ?? null,
    onePlan: true,
  });
  return { merged };
}
