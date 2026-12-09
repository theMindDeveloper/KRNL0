// Board persistence — pure load/save with migrations.
// Both the Electron main process (handlers.ts) and the sys CLI
// (sys/commands/*.ts) read/write through this module.

import { closeSync, copyFileSync, existsSync, fsyncSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { fileWritten } from '../sync/observers';
import { migrateBoard, seedBoard } from '../../shared/boardMigrate';
import { keepLastGood, markRecovered, noteRecovery, recoverBoard } from './recovery';

// The migrations live in shared/ so the web app runs the very same code.
export { migrateBoard, migrateCanvases, migrateWhenModel, seedBoard } from '../../shared/boardMigrate';
export type { PartialBoard } from '../../shared/boardMigrate';

export class BoardUnreadableError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = 'BoardUnreadableError';
  }
}

/**
 * board.json exists but is not a board (bad JSON). It has been copied aside
 * (`.corrupt-<time>`). Writers that hold no good copy of their own must not
 * write a fresh board over it; the open window, which does, rewrites it.
 */
export class BoardCorruptError extends BoardUnreadableError {
  constructor(message: string, cause?: unknown) {
    super(message, cause);
    this.name = 'BoardCorruptError';
  }
}

/** True when board.json exists and reads, but is not valid JSON. */
export function boardFileIsCorrupt(boardPath: string): boolean {
  let raw: string | null;
  try { raw = existsSync(boardPath) ? readFileSync(boardPath, 'utf8') : null; } catch { return false; }
  if (raw === null) return false;
  try { JSON.parse(raw); return false; } catch { return true; }
}

const TRANSIENT_READ_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'EMFILE', 'ENFILE', 'EAGAIN']);

/**
 * Read board.json as text. Returns null when the file does not exist. A read
 * blocked by antivirus / OneDrive is retried briefly; if it still fails this
 * throws BoardUnreadableError instead of pretending the board is empty.
 */
export function readBoardText(boardPath: string): string | null {
  for (let attempt = 0; ; attempt++) {
    try {
      return readFileSync(boardPath, 'utf-8');
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? '';
      if (code === 'ENOENT') return null;
      if (TRANSIENT_READ_CODES.has(code) && attempt < 5) {
        sleepSync(40 * (attempt + 1));
        continue;
      }
      throw new BoardUnreadableError(`board.json could not be read (${code || 'error'}) — is another program holding it?`, err);
    }
  }
}

/**
 * Every load-time migration and invariant fix, in order, on an already
 * parsed board. Idempotent: a settled board comes back unchanged in content.
 * Also used to put boards from different sources into one shape before
 * comparing them (the stale-save merge).
 */
export function loadBoardFrom(boardPath: string, opts: { seedIfCorrupt?: boolean } = {}): unknown {
  try {
    const raw = existsSync(boardPath) ? readBoardText(boardPath) : null;
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      return migrateBoard(parsed);
    }
  } catch (err) {
    if (err instanceof BoardUnreadableError) throw err;
    // The file exists but cannot be parsed/migrated. Keep a copy before we
    // hand back the seed — the next save would otherwise overwrite the user's
    // only copy of their board. No copy, no seed.
    if (!backupCorruptBoard(boardPath, err)) {
      throw new BoardUnreadableError('board.json is unreadable and could not be backed up; it was left untouched', err);
    }
    // Callers that would merge with or write over this file get an error, not
    // an empty board: merging against the seed reads as "everything deleted".
    if (opts.seedIfCorrupt === false) throw new BoardCorruptError('board.json is damaged (a copy was kept as board.json.corrupt-…)', err);
    // Decision 71 F3: the newest good copy, never a fresh board while one exists.
    return recoverInPlace(boardPath);
  }
  return seedBoard();
}

/**
 * F3/F4 — replace a damaged board file by its newest good copy: tell sync it
 * was recovered (marker first, so the write below is never taken for an
 * edit), write it back so the next start is normal, and note it for this run.
 */
export function recoverInPlace(boardPath: string): unknown {
  const rec = recoverBoard(boardPath);
  markRecovered(boardPath, rec.board, rec.source);
  try {
    saveBoardTo(boardPath, rec.board, { keepCopy: false });
  } catch (err) {
    console.error('[board] recovered board not written back', err);
  }
  noteRecovery({ path: boardPath, source: rec.source, at: new Date().toISOString() });
  console.warn(`[board] ${boardPath} was damaged; recovered from ${rec.source}`);
  return rec.board;
}

/**
 * Copy an unreadable board.json aside as `board.json.corrupt-<timestamp>`.
 * True when the data is safe to replace (copied, or there was no file).
 */
const backedUp = new Map<string, string>();

export function backupCorruptBoard(boardPath: string, err: unknown): boolean {
  try {
    if (!existsSync(boardPath)) return true;
    // One copy per version of the broken file: readers that retry (the
    // reminder check every 30 s) must not fill the disk with copies.
    const st = statSync(boardPath);
    const version = `${st.size}:${st.mtimeMs}`;
    if (backedUp.get(boardPath) === version) return true;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    copyFileSync(boardPath, `${boardPath}.corrupt-${stamp}`);
    backedUp.set(boardPath, version);
    console.error(`[board] could not read ${boardPath}; backed up as .corrupt-${stamp}`, err);
    return true;
  } catch (backupErr) {
    console.error('[board] failed to back up corrupt board', backupErr);
    return false;
  }
}

export function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Write `data` to `file` and flush it to the disk before returning (Decision 71).
 * Without the flush, a power cut can leave a file whose size was recorded but
 * whose bytes never reached the disk: all zeros.
 */
export function writeFileDurable(file: string, data: string | Uint8Array): void {
  const fd = openSync(file, 'w');
  try {
    if (typeof data === 'string') writeSync(fd, data, null, 'utf-8');
    else writeSync(fd, data);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** Flush a folder's entries (the rename) where the OS allows it; Windows does not. */
export function fsyncDir(dir: string): void {
  if (process.platform === 'win32') return;
  let fd: number | null = null;
  try {
    fd = openSync(dir, 'r');
    fsyncSync(fd);
  } catch { /* not supported on this file system */ } finally {
    if (fd !== null) try { closeSync(fd); } catch { /* ignore */ }
  }
}

/** Test hook: counts flushes, so tests can prove a write was durable. */
export const durability = { flushes: 0 };

/**
 * Write `text` to `path` atomically and durably: write a sibling temp file,
 * flush it to disk, then rename it over the target. A crash mid-write leaves
 * the old file intact instead of a truncated or zero-filled one. On Windows,
 * rename can fail transiently (EPERM/EBUSY) while antivirus or another reader
 * holds the file, so it is retried briefly.
 */
export function writeFileAtomic(path: string, text: string | Uint8Array, opts: { notify?: boolean } = {}): void {
  const dir = dirname(path);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  // Unique per writer: two processes (a second app instance, a CLI) must
  // never truncate each other's half-written temp file.
  const tmp = `${path}.${process.pid}-${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    writeFileDurable(tmp, text);
    durability.flushes++;
  } catch (err) {
    try { unlinkSync(tmp); } catch { /* never created */ }
    throw err;
  }
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(tmp, path);
      fsyncDir(dir);
      if (opts.notify !== false) fileWritten(path); // Decision 51: the sync service learns about every board / board-list write
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if ((code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') && attempt < 5) {
        sleepSync(20 * (attempt + 1));
        continue;
      }
      try { unlinkSync(tmp); } catch { /* ignore */ }
      throw err;
    }
  }
}

/** Revision of board.json on disk (mtime in ms), or null when it doesn't exist. */
export function boardFileRev(boardPath: string): number | null {
  try {
    return statSync(boardPath).mtimeMs;
  } catch {
    return null;
  }
}

/**
 * Tracks the board.json revision the renderer last loaded or wrote, so a
 * renderer save that would overwrite a newer write (sys CLI, Codex) is
 * refused instead of silently reverting it.
 */
export class RendererRevGuard {
  private rev: number | null = null;

  constructor(private readonly boardPath: string) {}

  /** Call after the renderer loaded the board or after it saved successfully. */
  sync(): void {
    this.rev = boardFileRev(this.boardPath);
  }

  /** True iff someone else wrote board.json since the renderer last synced. */
  isStale(): boolean {
    const current = boardFileRev(this.boardPath);
    return this.rev !== null && current !== null && current !== this.rev;
  }
}

/** Throws when the write fails, so callers never report a save that didn't happen. */
export function saveBoardTo(boardPath: string, data: unknown, opts: { keepCopy?: boolean } = {}): void {
  if (opts.keepCopy !== false) keepLastGood(boardPath);
  try {
    writeFileAtomic(boardPath, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error(`[board] failed to save ${boardPath}`, err);
    const code = (err as NodeJS.ErrnoException).code;
    throw new Error(`board.json could not be saved${code ? ` (${code})` : ''}`);
  }
}
