// The one place where the evaluation set calls the arrange engine
// (src/shared/arrange/index.ts). Its names are the ones the engine's author
// gave: parsePlan, applyPlan, tidyBoard, checkBoard. If they differ after the merge,
// change them here.

import { existsSync } from 'fs';
import { dirname, resolve } from 'path';
import { pathToFileURL } from 'url';
import { ROOT } from './docCommands';
import type { Plan } from './arrangeContract';
import type * as SpawnPlace from '../../../src/shared/spawnPlace';

/** ARRANGE_ENGINE=<path to an index.ts> tries an engine from somewhere else, such as another worktree. */
const ENTRY = resolve(process.env['ARRANGE_ENGINE'] ?? resolve(ROOT, 'src/shared/arrange/index.ts'));
export const engineIsThere = existsSync(ENTRY);

/** Card sizes and windows as the engine under test sees them: from its own checkout. */
export const loadPlaces = async (): Promise<typeof SpawnPlace> =>
  (await import(/* @vite-ignore */ pathToFileURL(resolve(engineIsThere ? dirname(ENTRY) : resolve(ROOT, 'src/shared/arrange'), '../spawnPlace.ts')).href)) as typeof SpawnPlace;

export interface EvalNode { id: string; kind: string; isMother?: boolean; position: { x: number; y: number }; canvasId?: string; state: Record<string, unknown>; config?: Record<string, unknown> }
export interface EvalEdge { id: string; from: { nodeId: string; event: string }; to: { nodeId: string; command: string } }
export interface EvalBoard { nodes: EvalNode[]; edges: EvalEdge[]; [k: string]: unknown }

export interface Engine {
  plan(board: EvalBoard, plan: Plan): EvalBoard;
  tidy(board: EvalBoard, opts: { frames?: string[]; topics?: boolean }): EvalBoard;
  /** Every problem it sees, in words. */
  check(board: EvalBoard): string[];
}

type Fn = (...args: unknown[]) => unknown;

/** Fails loudly when the engine is there but has other names: a skipped evaluation must never look like a passed one. */
export async function loadEngine(): Promise<Engine> {
  const href = pathToFileURL(ENTRY).href;
  const mod = (await import(/* @vite-ignore */ href)) as Record<string, unknown>;
  const fn = (name: string): Fn => {
    const f = mod[name];
    if (typeof f !== 'function') throw new Error(`${ENTRY} has no ${name}(); it has: ${Object.keys(mod).join(', ')}. Set the names in tests/unit/assistant/arrangeEngine.ts`);
    return f as Fn;
  };
  const [parsePlan, applyPlan, tidyBoard, checkBoard] = [fn('parsePlan'), fn('applyPlan'), fn('tidyBoard'), fn('checkBoard')];
  return {
    plan(board, plan) {
      const read = parsePlan(plan) as { ok: true; plan: unknown } | { ok: false; errors: string[] };
      if (!read.ok) throw new Error(`the engine cannot read the plan: ${read.errors.join('; ')}`);
      const r = applyPlan(board, read.plan) as { ok: true; board: EvalBoard } | { ok: false; errors: string[] };
      if (!r.ok) throw new Error(`the engine refused the plan: ${r.errors.join('; ')}`);
      return r.board;
    },
    tidy: (board, opts) => (tidyBoard(board, opts) as { board: EvalBoard }).board,
    check: (board) => (checkBoard(board) as { kind: string; text: string }[]).map((p) => `${p.kind}: ${p.text}`),
  };
}
