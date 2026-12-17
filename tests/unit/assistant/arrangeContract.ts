// `krnl arrange` as docs/06-requirements/canvas-arrange.md describes it: its
// commands and flags, and the plan's JSON. The instructions in claude/ and the
// evaluation set are held against this.

import { applyPlan, parsePlan, type ABoard } from '../../../src/shared/arrange';

/** Used until the `arrange` group is in the command registry; then the registry is asked, and must say the same. (`--board <ref>`, which every one takes, is not taught.) */
export const ARRANGE_COMMANDS: Readonly<Record<string, readonly string[]>> = {
  show: ['positions', 'json'],
  picture: ['frame', 'json'],
  plan: ['file', 'dry', 'json'],
  tidy: ['all', 'topics', 'dry', 'json'],
  check: ['json'],
  put: ['frame', 'out', 'json'],
};
/** Flags the contract adds to commands that are there already. */
export const ADDED_FLAGS: Readonly<Record<string, readonly string[]>> = { 'task add': ['frame'] };

export interface PlanTask { text?: string; ref?: string; min?: number; kind?: string; after?: string[]; when?: string }
export interface PlanTopic { title: string; color?: string; note?: string; tasks?: PlanTask[] }
export interface Plan { topics?: PlanTopic[]; events?: { title?: string; refs?: string[] }; habits?: string[] }

/** What is wrong with a plan, in words, as the engine itself reads it. Empty = fine. */
export function validatePlan(v: unknown): string[] {
  const r = parsePlan(v);
  if (!r.ok) return r.errors;
  // A circle only shows once the steps are put in order. Names it cannot find are the board's business, not the plan's.
  const tried = applyPlan({ nodes: [{ id: 'mother-todo', kind: 'todo', isMother: true, canvasId: 'canvas-main', position: { x: 0, y: 0 }, config: {}, state: { items: [] } }], edges: [] } as unknown as ABoard, r.plan);
  return tried.ok ? [] : tried.errors.filter((e) => /circle/i.test(e));
}

export const nameOf = (t: PlanTask): string => (t.text ?? t.ref ?? '').trim();
export const tasksOf = (p: Plan): PlanTask[] => (p.topics ?? []).flatMap((t) => t.tasks ?? []);

/** Names in `after` that are no task of this plan: they have to exist on the board. */
export function outsideRefs(p: Plan): string[] {
  const own = new Set(tasksOf(p).map(nameOf));
  return [...new Set(tasksOf(p).flatMap((t) => t.after ?? []).filter((a) => !own.has(a)))];
}

function circleIn(p: Plan): string[] | null {
  const after = new Map(tasksOf(p).map((t) => [nameOf(t), t.after ?? []]));
  const done = new Set<string>();
  const walk = (n: string, path: string[]): string[] | null => {
    if (path.includes(n)) return [...path.slice(path.indexOf(n)), n];
    if (done.has(n)) return null;
    for (const a of after.get(n) ?? []) { const c = walk(a, [...path, n]); if (c) return c; }
    done.add(n);
    return null;
  };
  for (const n of after.keys()) { const c = walk(n, []); if (c) return c; }
  return null;
}
