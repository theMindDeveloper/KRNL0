// The coach's memory on disk (study-coach F28): `<boardDir>/coach/log.jsonl`,
// append-only. Parked boards keep theirs in `boards/<id>/coach/` (Decision 49).
// Each worktree has its own board dir (KRNL0_BOARD_DIR), so its own log.

import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { makeCoachEvent, parseCoachLog, serializeCoachEvent, type CoachLogEvent, type CoachLogPayload } from '../../shared/coach';
import { fileWritten } from '../sync/observers';

/** The file's last byte is not a newline (a write cut short). */
function endsTorn(path: string): boolean {
  if (!existsSync(path)) return false;
  const size = statSync(path).size;
  if (size === 0) return false;
  const fd = openSync(path, 'r');
  try { const b = Buffer.alloc(1); readSync(fd, b, 0, 1, size - 1); return b[0] !== 0x0a; } finally { closeSync(fd); }
}

export const coachDirOf = (boardPath: string): string => join(dirname(boardPath), 'coach');
const logPathOf = (dir: string): string => join(dir, 'log.jsonl');

export class CoachStore {
  constructor(readonly dir: string) {}

  read(): CoachLogEvent[] {
    const p = logPathOf(this.dir);
    if (!existsSync(p)) return [];
    try { return parseCoachLog(readFileSync(p, 'utf8')); } catch { return []; }
  }

  /** Append events; one whose id is already in the log is skipped (derived events are idempotent). */
  append(payloads: readonly CoachLogPayload[], at: number = Date.now()): CoachLogEvent[] {
    if (!payloads.length) return [];
    const have = new Set(this.read().map((e) => e.id));
    const out = payloads.map((p) => makeCoachEvent(p, at)).filter((e) => !have.has(e.id));
    if (!out.length) return [];
    mkdirSync(this.dir, { recursive: true });
    // F81: a line cut short by a crash is closed first, so the next event starts on its own line (the torn one is skipped on read)
    const path = logPathOf(this.dir);
    const torn = endsTorn(path);
    appendFileSync(path, (torn ? '\n' : '') + out.map(serializeCoachEvent).join('\n') + '\n', 'utf8');
    fileWritten(path); // Decision 77: the coach's log travels through the owner's server
    return out;
  }
}

/** Every board's coach store in this folder: the open board, the parked ones, and the
 *  folders Decision 80's one-time merge put aside in `boards/.merged-<day>/` (for `health forget`). */
export function allCoachStores(boardPath: string): CoachStore[] {
  const root = dirname(boardPath);
  const out = [new CoachStore(coachDirOf(boardPath))];
  const parked = join(root, 'boards');
  if (existsSync(parked)) {
    for (const d of readdirSync(parked, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      if (d.name.startsWith('.merged-')) {
        for (const m of readdirSync(join(parked, d.name), { withFileTypes: true })) if (m.isDirectory()) out.push(new CoachStore(join(parked, d.name, m.name, 'coach')));
      } else out.push(new CoachStore(join(parked, d.name, 'coach')));
    }
  }
  return out;
}

/**
 * Decision 80 (boards.md F10): when the separate boards become one plan, a
 * merged board's coach memory joins the open board's. Lines are copied as
 * they are, skipping any whose id the open log has, so a second run adds
 * nothing; the log is read sorted by time, so the order of lines is free.
 * Returns how many events were added.
 */
export function mergeCoachLogInto(fromDir: string, intoDir: string): number {
  const src = logPathOf(fromDir);
  if (!existsSync(src)) return 0;
  const idOf = (line: string): string | null => {
    try { const id = (JSON.parse(line) as { id?: unknown }).id; return typeof id === 'string' ? id : null; } catch { return null; }
  };
  const lines = (p: string): string[] => (existsSync(p) ? readFileSync(p, 'utf8').split(/\r?\n/).filter((l) => l.trim() !== '') : []);
  // Every id the open log holds, also lines this version cannot read (a newer event kind).
  const have = new Set(lines(logPathOf(intoDir)).map(idOf).filter((x): x is string => x !== null));
  const add: string[] = [];
  for (const line of lines(src)) {
    const id = idOf(line);
    if (id === null || have.has(id)) continue;
    have.add(id);
    add.push(line);
  }
  if (!add.length) return 0;
  mkdirSync(intoDir, { recursive: true });
  const path = logPathOf(intoDir);
  const torn = endsTorn(path);
  appendFileSync(path, (torn ? '\n' : '') + add.join('\n') + '\n', 'utf8');
  fileWritten(path); // Decision 77: the merged memory travels like any other
  return add.length;
}

/** `krnl health forget` reaches the coach too (F28): health-fed words and numbers are dropped from then on. */
export function forgetHealthInCoach(boardPath: string, at: number = Date.now()): void {
  for (const s of allCoachStores(boardPath)) {
    if (!existsSync(s.dir)) continue;
    blankHealthText(logPathOf(s.dir));
    s.append([{ type: 'healthForgotten' }], at);
  }
}

/**
 * F82: forget leaves no health numbers in the coach's log: a health-based
 * headline (`shown.text`) is blanked and a health-based verdict keeps only
 * its result. Rewritten whole through a temp file, so a crash leaves either
 * the old log or the new one.
 */
function blankHealthText(path: string): void {
  if (!existsSync(path)) return;
  const lines = readFileSync(path, 'utf8').split('\n');
  let changed = false;
  const out = lines.map((line) => {
    if (!line.trim()) return line;
    let o: Record<string, unknown>;
    try { o = JSON.parse(line) as Record<string, unknown>; } catch { return line; }
    if (o['usesHealth'] !== true) return line;
    if (o['type'] === 'shown' && o['text'] !== '') { changed = true; return JSON.stringify({ ...o, text: '' }); }
    if (o['type'] === 'verdict') { changed = true; return JSON.stringify({ ...o, words: 'Based on health data that was deleted.', effect: 0, interval: [0, 0] }); }
    return line;
  });
  if (!changed) return;
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, out.join('\n'), 'utf8');
  renameSync(tmp, path);
  fileWritten(path);
}
