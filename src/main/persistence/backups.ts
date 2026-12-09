// Backups you can see, make and load (Settings › Backups, `krnl backup`;
// owner, 2026-12-08: "a UI for the backups so the user could click to add a
// backup, or load a backup, see how many backups he has").
//
// The copies are the ones Decision 71 keeps per board id under
// `<root>/backups/boards/<id>/` (last.json, daily-*.json), plus the ones made
// here (manual-*.json, and restore-*.json: the board as it was before a copy
// was loaded), plus the copies made before an app update (`backups/board-v*`,
// shown only when there is one board: they are of the board that was open).
// Pure fs: the app and the terminal use the same code.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'fs';
import { join, relative, sep } from 'path';
import { saveBoardTo, writeFileAtomic } from './board';
import { copiesDir, locateBoard, parseBoard } from './recovery';

export type BackupKind = 'manual' | 'restore' | 'daily' | 'last' | 'update';

export interface BackupEntry {
  /** Path under the board folder root, with '/' — the id `restore` takes. */
  id: string;
  kind: BackupKind;
  /** When its content was saved (ms). */
  at: number;
  size: number;
  windows: number;
  items: number;
  /** "Made by you", "Daily copy", "Before update 0.19.0"… */
  label: string;
}

const MANUAL_KEEP = 30;

const stamp = (ms: number): string => {
  const d = new Date(ms);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

function summary(board: unknown): { windows: number; items: number } {
  const nodes = ((board as { nodes?: Array<{ isMother?: boolean; kind?: string; state?: Record<string, unknown> }> }).nodes) ?? [];
  let items = 0;
  for (const n of nodes) {
    if (!n.isMother) continue;
    const st = n.state ?? {};
    for (const k of ['items', 'habits', 'events']) if (Array.isArray(st[k])) items += (st[k] as unknown[]).length;
  }
  return { windows: nodes.length, items };
}

function kindOf(file: string): { kind: BackupKind; label: string } | null {
  if (file === 'last.json') return { kind: 'last', label: 'Last good copy' };
  if (/^daily-\d{4}-\d{2}-\d{2}\.json$/.test(file)) return { kind: 'daily', label: 'Daily copy' };
  if (/^manual-\d{8}-\d{6}\.json$/.test(file)) return { kind: 'manual', label: 'Made by you' };
  if (/^restore-\d{8}-\d{6}\.json$/.test(file)) return { kind: 'restore', label: 'Before a copy was loaded' };
  const up = /^board-(?:v?([\w.]+)-)?before-v([\w.]+)\.json$/.exec(file);
  if (up) return { kind: 'update', label: `Before update ${up[2]}` };
  if (/^board-.*\.json$/.test(file)) return { kind: 'update', label: 'Before an update' };
  return null;
}

function entry(root: string, path: string, kind: BackupKind, label: string): BackupEntry | null {
  try {
    const st = statSync(path);
    const board = parseBoard(readFileSync(path, 'utf-8'));
    if (board === null) return null;
    return { id: relative(root, path).split(sep).join('/'), kind, label, at: st.mtimeMs, size: st.size, ...summary(board) };
  } catch {
    return null;
  }
}

function onlyOneBoard(root: string): boolean {
  try {
    const idx = JSON.parse(readFileSync(join(root, 'boards.json'), 'utf-8')) as { boards?: unknown[] };
    return !Array.isArray(idx.boards) || idx.boards.length <= 1;
  } catch {
    return true;
  }
}

/** Every copy of the board at `boardPath`, newest first. */
export function listBoardBackups(boardPath: string): BackupEntry[] {
  const loc = locateBoard(boardPath);
  if (!loc.id) return [];
  const out: BackupEntry[] = [];
  const dir = copiesDir({ root: loc.root, id: loc.id });
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) {
      const k = kindOf(f);
      if (!k || k.kind === 'update') continue;
      const e = entry(loc.root, join(dir, f), k.kind, k.label);
      if (e) out.push(e);
    }
  }
  const updates = join(loc.root, 'backups');
  if (boardPath === join(loc.root, 'board.json') && onlyOneBoard(loc.root) && existsSync(updates)) {
    for (const f of readdirSync(updates)) {
      const k = kindOf(f);
      if (k?.kind !== 'update') continue;
      const e = entry(loc.root, join(updates, f), 'update', k.label);
      if (e) out.push(e);
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Copy the board as it is now. `restore` marks the copy kept before loading another. */
export function backupNow(boardPath: string, why: 'manual' | 'restore' = 'manual', now = Date.now()): BackupEntry | string {
  const loc = locateBoard(boardPath);
  if (!loc.id) return 'The list of boards could not be read, so the copy would not know which board it is.';
  let text: string;
  try { text = readFileSync(boardPath, 'utf-8'); } catch { return 'There is no board to copy yet.'; }
  const board = parseBoard(text);
  if (board === null) return 'The board file is damaged, so it was not copied. Load a good copy instead.';
  const dir = copiesDir({ root: loc.root, id: loc.id });
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${why}-${stamp(now)}.json`);
  writeFileAtomic(path, text, { notify: false });
  // Keep the newest few made this way; daily and last copies keep their own rules.
  const mine = readdirSync(dir).filter((f) => f.startsWith(`${why}-`)).sort();
  for (const f of mine.slice(0, Math.max(0, mine.length - MANUAL_KEEP))) rmSync(join(dir, f), { force: true });
  return entry(loc.root, path, why, why === 'manual' ? 'Made by you' : 'Before a copy was loaded') ?? 'The copy could not be read back.';
}

/**
 * Load a copy: the board as it is now is kept as a copy first, then the copy
 * becomes the board (and syncs like any change). `id` must be one of the
 * board's own copies (as `listBoardBackups` gives it).
 */
export function restoreBoardBackup(boardPath: string, id: string, now = Date.now()): { ok: true; entry: BackupEntry; kept: BackupEntry | null } | { ok: false; message: string } {
  const hit = listBoardBackups(boardPath).find((b) => b.id === id);
  if (!hit) return { ok: false, message: `No copy "${id}" of this board. See: krnl backup list` };
  const loc = locateBoard(boardPath);
  const board = parseBoard(readFileSync(join(loc.root, ...hit.id.split('/')), 'utf-8'));
  if (board === null) return { ok: false, message: 'That copy is damaged and was not loaded.' };
  const kept = existsSync(boardPath) ? backupNow(boardPath, 'restore', now) : null;
  saveBoardTo(boardPath, board, { keepCopy: false });
  return { ok: true, entry: hit, kept: typeof kept === 'string' ? null : kept };
}
