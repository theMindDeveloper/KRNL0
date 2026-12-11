// The coach's memory on disk (study-coach F28): `<boardDir>/coach/log.jsonl`,
// append-only. Parked boards keep theirs in `boards/<id>/coach/` (Decision 49).
// Each worktree has its own board dir (KRNL0_BOARD_DIR), so its own log.

import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { makeCoachEvent, parseCoachLog, serializeCoachEvent, type CoachLogEvent, type CoachLogPayload } from '../../shared/coach';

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
    appendFileSync(logPathOf(this.dir), out.map(serializeCoachEvent).join('\n') + '\n', 'utf8');
    return out;
  }
}

/** Every board's coach store in this folder: the open board and the parked ones (for `health forget`). */
export function allCoachStores(boardPath: string): CoachStore[] {
  const root = dirname(boardPath);
  const out = [new CoachStore(coachDirOf(boardPath))];
  const parked = join(root, 'boards');
  if (existsSync(parked)) {
    for (const d of readdirSync(parked, { withFileTypes: true })) if (d.isDirectory()) out.push(new CoachStore(join(parked, d.name, 'coach')));
  }
  return out;
}

/** `krnl health forget` reaches the coach too (F28): health-fed words and numbers are dropped from then on. */
export function forgetHealthInCoach(boardPath: string, at: number = Date.now()): void {
  for (const s of allCoachStores(boardPath)) if (existsSync(s.dir)) s.append([{ type: 'healthForgotten' }], at);
}
