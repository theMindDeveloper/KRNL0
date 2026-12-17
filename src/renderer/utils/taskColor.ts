// A task's colour: one rule, the same on its card, the Calendar, the Clock, the
// Todo list and every picker (Decision 85, owner, 2026-12-17):
//
//   1. the colour you gave this task;
//   2. else its kind's colour (Study, Chores, a kind of your own);
//   3. else a lively one of its own, so a new user's first tasks, made before
//      any kind, are in colour too (owner, 2026-12-17: grey, "you can't even see
//      it on the calendar"). Todo shows these as a ring, not a dot.
//
// store/taskColors.ts works the colours out from the board and hands them in
// here, so toneVarForTask(id) stays a plain function; a component that draws
// task colours also calls useTaskColors() there, to draw again when they change.

export { BLOCK_COLORS, isBlockColor } from '../../shared/blockColors';

/** How many automatic colours there are (`--task-1` … in tokens.css). */
export const AUTO_COLORS = 12;
/** A task that is gone, with nothing known about it. */
export const NO_KIND_TONE = 'var(--task-none)';

/** A task's kind (a tag): its id, name and colour. */
export interface TaskKind { id: string; label: string; color: string }

let kinds: ReadonlyMap<string, TaskKind> = new Map();
let overrides: ReadonlyMap<string, string> = new Map();
let auto: ReadonlyMap<string, number> = new Map();
let version = 0;
const listeners = new Set<() => void>();

/** Set by store/taskColors.ts: each task's kind, the tasks with a colour of their own (palette ids), and the automatic slots of the rest. */
export function setTaskTones(next: { kinds?: ReadonlyMap<string, TaskKind>; own?: ReadonlyMap<string, string>; auto?: ReadonlyMap<string, number> }): void {
  if (next.kinds) kinds = next.kinds;
  if (next.own) overrides = next.own;
  if (next.auto) auto = next.auto;
  version++;
  listeners.forEach((f) => f());
}
export const taskTonesVersion = (): number => version;
export function onTaskTones(f: () => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

/** CSS colour of a task that has one (its own or its kind's), else null. */
export function knownTaskTone(taskId: string): string | null {
  const own = overrides.get(taskId);
  return own ? `var(--pick-${own})` : kinds.get(taskId)?.color ?? null;
}
/** A task's kind, or null: the word that goes with its colour. */
export const taskKindOf = (taskId: string): TaskKind | null => kinds.get(taskId) ?? null;
/** CSS colour of a task. */
export function toneVarForTask(taskId: string): string {
  const known = knownTaskTone(taskId);
  if (known) return known;
  const slot = auto.get(taskId);
  return slot === undefined ? NO_KIND_TONE : `var(--task-${slot + 1})`;
}

/**
 * Pure: automatic colours for the tasks without a kind, oldest first. Each
 * starts at a slot picked from its id and moves on to the next free one, so no
 * two share until all are taken, and a new task never changes an older one's.
 */
export function autoColours(tasks: ReadonlyArray<{ id: string; createdAt?: string }>): Map<string, number> {
  const used = new Set<number>();
  const out = new Map<string, number>();
  for (const t of [...tasks].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id.localeCompare(b.id))) {
    let h = 0x811c9dc5;
    for (let i = 0; i < t.id.length; i++) h = Math.imul(h ^ t.id.charCodeAt(i), 0x01000193);
    h ^= h >>> 15;
    if (used.size === AUTO_COLORS) used.clear();
    let slot = (h >>> 0) % AUTO_COLORS;
    while (used.has(slot)) slot = (slot + 1) % AUTO_COLORS;
    used.add(slot);
    out.set(t.id, slot);
  }
  return out;
}

/** The colour a task was given by hand, or null (automatic). */
export function taskColorOverride(taskId: string): string | null {
  return overrides.get(taskId) ?? null;
}

/**
 * Tasks of one kind share a colour, so where two of them stand side by side
 * (at the same time, or one right after the other) the later one takes another
 * shade of it: 0, 1 or 2. `near` is the gap that still counts as side by side,
 * in the unit of `start` and `end`.
 */
export function neighbourShades(items: ReadonlyArray<{ id: string; start: number; end: number; tone: string }>, near: number): Map<string, number> {
  const out = new Map<string, number>();
  const placed: Array<{ id: string; start: number; end: number; tone: string }> = [];
  for (const it of [...items].sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id))) {
    const taken = new Set(placed.filter((p) => p.tone === it.tone && p.end + near >= it.start).map((p) => out.get(p.id)));
    out.set(it.id, [0, 1, 2].find((n) => !taken.has(n)) ?? 0);
    placed.push(it);
  }
  return out;
}
/** A solid colour in one of those shades: itself, lighter, deeper. */
export const shadeOf = (tone: string, shade: number): string => (shade === 1 ? `color-mix(in oklab, ${tone} 68%, #fff)` : shade === 2 ? `color-mix(in oklab, ${tone} 72%, #000)` : tone);
