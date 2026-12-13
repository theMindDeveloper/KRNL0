// The coach's input from this computer's files (Decision 75). The building is
// shared (shared/coach/input.ts) so the website reads its synced copy the same way.

import { existsSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { loadBoardFrom } from '../persistence/board';
import { asBackfillBoard, ensureTimeLogBackfilled, queryTimeLog } from '../persistence/timelog';
import { HealthStore, healthDirOf } from '../health/store';
import { coachInputOf, type CoachLoadOpts } from '../../shared/coach/input';
import type { CoachInput } from '../../shared/coach';
import { CoachStore, coachDirOf } from './store';

export type { CoachLoadOpts } from '../../shared/coach/input';

export interface LoadedCoach { input: CoachInput; store: CoachStore; coverage: Record<string, number | string> }

export function loadCoachInput(boardPath: string, opts: CoachLoadOpts = {}): LoadedCoach {
  const board = loadBoardFrom(boardPath);
  // One span store (Decision 74): the folded time log, filled once from the board's timer history.
  try { ensureTimeLogBackfilled(dirname(boardPath), () => asBackfillBoard(board as Record<string, unknown>)); } catch { /* answer from what the log holds */ }
  const hs = new HealthStore(healthDirOf(boardPath));
  const store = new CoachStore(coachDirOf(boardPath));
  const sumPath = join(healthDirOf(boardPath), 'summaries.json');
  const { input, coverage } = coachInputOf({
    board: () => board,
    timeLog: (from, to) => queryTimeLog(dirname(boardPath), from, to),
    healthState: () => hs.readState(),
    daily: () => hs.readDaily(),
    summaries: () => {
      if (!existsSync(sumPath)) return null;
      try { return (JSON.parse(readFileSync(sumPath, 'utf8')) as { sessions?: Array<{ start: string; end: string; tag: string | null; load: number | null }> }).sessions ?? []; } catch { return null; }
    },
    log: () => store.read(),
  }, opts);
  return { input, store, coverage };
}
