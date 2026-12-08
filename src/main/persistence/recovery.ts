// Decision 71 — last good copies and recovery of a damaged board.
//
// Copies are filed by board id, never by folder: switching boards moves the
// board files between `<root>/board.json` and `<root>/boards/<id>/board.json`,
// so a copy kept next to a file could belong to another board a minute later.
//
//   <root>/backups/boards/<id>/last.json             the previous good board (F2), at most every 10 min
//   <root>/backups/boards/<id>/daily-YYYY-MM-DD.json one a day, the last 14 kept
//   <root>/sync/recovered/<doc>.json                 { at, source, body } — tells sync a board was recovered (F4)
//
// Every copy's modification time is set to the time of its content, so the
// newest good candidate can be chosen across kinds of copy.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync } from 'fs';
import { basename, dirname, join } from 'path';
import { migrateBoard, seedBoard, writeFileAtomic } from './board';

const INDEX_FILE = 'boards.json';
const PARKED_DIR = 'boards';
const COPY_EVERY_MS = 10 * 60 * 1000;
export const DAILY_KEEP = 14;

export interface BoardLocation {
  /** The board folder root (where boards.json lives). */
  root: string;
  /** The board's id, or null when it cannot be known (damaged board list). */
  id: string | null;
}

/** Where a board file sits: the root folder and the board's id. */
export function locateBoard(boardPath: string): BoardLocation {
  const dir = dirname(boardPath);
  if (basename(dirname(dir)) === PARKED_DIR) {
    const id = basename(dir);
    return { root: dirname(dirname(dir)), id: id.startsWith('.') ? null : id };
  }
  const indexPath = join(dir, INDEX_FILE);
  if (!existsSync(indexPath)) return { root: dir, id: 'main' }; // before separate boards: one board
  try {
    const idx = JSON.parse(readFileSync(indexPath, 'utf-8')) as { activeId?: unknown };
    return { root: dir, id: typeof idx.activeId === 'string' && idx.activeId ? idx.activeId : null };
  } catch {
    return { root: dir, id: null };
  }
}

const safeId = (id: string): string => id.replace(/[^A-Za-z0-9_-]/g, '_');
export const copiesDir = (loc: { root: string; id: string }): string => join(loc.root, 'backups', 'boards', safeId(loc.id));

/** A board, as the loader returns it, or null when the text is not one. */
export function parseBoard(text: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    if (!Array.isArray((parsed as { nodes?: unknown }).nodes)) return null;
    return migrateBoard(parsed);
  } catch {
    return null;
  }
}

const dayOf = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function copyWithTime(text: string, to: string, contentMs: number): void {
  writeFileAtomic(to, text, { notify: false });
  const t = new Date(contentMs);
  try { utimesSync(to, t, t); } catch { /* the copy is still good */ }
}

const lastCopyAt = new Map<string, number>();

/**
 * F2 — called before a save replaces `boardPath`: keep the file as it is now,
 * if it is a good board, as the board's last good copy (at most every 10 min)
 * and as today's daily copy. Never throws: a copy must not stop a save.
 */
export function keepLastGood(boardPath: string, now = Date.now()): void {
  try {
    const prev = lastCopyAt.get(boardPath);
    if (prev !== undefined && now - prev < COPY_EVERY_MS) return;
    if (!existsSync(boardPath)) return;
    const loc = locateBoard(boardPath);
    if (!loc.id) return;
    const text = readFileSync(boardPath, 'utf-8');
    if (parseBoard(text) === null) return; // never replace a good copy with a damaged one
    const contentMs = statSync(boardPath).mtimeMs;
    const dir = copiesDir({ root: loc.root, id: loc.id });
    mkdirSync(dir, { recursive: true });
    copyWithTime(text, join(dir, 'last.json'), contentMs);
    const daily = join(dir, `daily-${dayOf(now)}.json`);
    if (!existsSync(daily)) copyWithTime(text, daily, contentMs);
    pruneDaily(dir);
    lastCopyAt.set(boardPath, now);
  } catch (err) {
    console.warn('[board] last good copy not kept:', err instanceof Error ? err.message : err);
  }
}

function pruneDaily(dir: string): void {
  const days = readdirSync(dir).filter((f) => /^daily-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  for (const f of days.slice(0, Math.max(0, days.length - DAILY_KEEP))) rmSync(join(dir, f), { force: true });
}

/** Test hook: forget when copies were last made. */
export function resetCopyClock(): void { lastCopyAt.clear(); }

interface Candidate { source: string; mtimeMs: number; read: () => unknown }

const fileCandidate = (path: string, source: string, read: (text: string) => unknown = parseBoard): Candidate | null => {
  try {
    const st = statSync(path);
    return { source, mtimeMs: st.mtimeMs, read: () => read(readFileSync(path, 'utf-8')) };
  } catch {
    return null;
  }
};

/** Every copy that could stand in for `boardPath`, any order. */
export function recoveryCandidates(boardPath: string): Candidate[] {
  const loc = locateBoard(boardPath);
  if (!loc.id) return [];
  const out: Array<Candidate | null> = [];
  const dir = copiesDir({ root: loc.root, id: loc.id });
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) if (/^(last|daily-\d{4}-\d{2}-\d{2})\.json$/.test(f)) out.push(fileCandidate(join(dir, f), `backups/boards/${safeId(loc.id)}/${f}`));
  }
  // What sync last agreed with the server for this board.
  const doc = `board:${loc.id}`;
  out.push(fileCandidate(join(loc.root, 'sync', 'base', `${encodeURIComponent(doc)}.json`), 'sync base', (text) => {
    try {
      const b = JSON.parse(text) as { body?: unknown };
      return b.body ? parseBoard(JSON.stringify(b.body)) : null;
    } catch { return null; }
  }));
  // The copies taken before an app update are of the open board; only safe
  // when there is just one board (otherwise it may be another board's).
  if (dirname(boardPath) === loc.root && onlyOneBoard(loc.root)) {
    const backups = join(loc.root, 'backups');
    if (existsSync(backups)) {
      for (const f of readdirSync(backups)) if (/^board-v.*\.json$/.test(f)) out.push(fileCandidate(join(backups, f), `backups/${f}`));
    }
  }
  return out.filter((c): c is Candidate => c !== null);
}

function onlyOneBoard(root: string): boolean {
  try {
    const idx = JSON.parse(readFileSync(join(root, INDEX_FILE), 'utf-8')) as { boards?: unknown[] };
    return !Array.isArray(idx.boards) || idx.boards.length <= 1;
  } catch {
    return false;
  }
}

export interface Recovery { board: unknown; source: string }

/** F3 — the newest good copy of the board at `boardPath`, or the first layout. */
export function recoverBoard(boardPath: string): Recovery {
  const sorted = recoveryCandidates(boardPath).sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const c of sorted) {
    const board = c.read();
    if (board !== null && Array.isArray((board as { nodes?: unknown }).nodes) && ((board as { nodes: unknown[] }).nodes.length > 0)) {
      return { board, source: c.source };
    }
  }
  return { board: seedBoard(), source: 'first layout' };
}

// ── The recovered marker (F4) ──────────────────────────────────────────────

const markerPath = (root: string, doc: string): string => join(root, 'sync', 'recovered', `${encodeURIComponent(doc)}.json`);

/** Tell sync this board was recovered, not edited. Only where sync has been used. */
export function markRecovered(boardPath: string, board: unknown, source: string, now = Date.now()): void {
  const loc = locateBoard(boardPath);
  if (!loc.id || !existsSync(join(loc.root, 'sync'))) return;
  try {
    writeFileAtomic(markerPath(loc.root, `board:${loc.id}`), JSON.stringify({ at: new Date(now).toISOString(), source, body: board }), { notify: false });
  } catch (err) {
    console.warn('[board] recovered marker not written:', err instanceof Error ? err.message : err);
  }
}

export function readRecovered(root: string, doc: string): unknown {
  try {
    const m = JSON.parse(readFileSync(markerPath(root, doc), 'utf-8')) as { body?: unknown };
    return m.body ?? null;
  } catch {
    return null;
  }
}

export function clearRecovered(root: string, doc: string): void {
  rmSync(markerPath(root, doc), { force: true });
}

// ── What happened this run (krnl board info, the tour guard) ───────────────

export interface RecoveryNote { path: string; source: string; at: string }
const notes: RecoveryNote[] = [];
export function noteRecovery(n: RecoveryNote): void { notes.push(n); }
export function recoveriesThisRun(): RecoveryNote[] { return [...notes]; }
