// Works out every task's colour from the board (utils/taskColor.ts has the
// rule) and keeps it in step. Installed once before React renders, so the
// colours are there before components read them.

import { useSyncExternalStore } from 'react';
import type { Board } from '../../shared/types';
import { classifyTask, findTag, fixedTagColor } from '../../shared/tags/classify';
import { tagCompletionsOf } from '../../shared/tags/resolver';
import { tagExamples, todoTagLibrary } from '../components/nodes/TodoNode/commands';
import type { TodoState } from '../components/nodes/TodoNode/types';
import { autoColours, isBlockColor, onTaskTones, setTaskTones, taskTonesVersion, type TaskKind } from '../utils/taskColor';
import { useBoardStore } from './boardStore';

type Nodes = Pick<Board, 'nodes'>;

/** Pure: the tasks given a colour by hand (`state.color`, one of BLOCK_COLORS). */
export function taskColorOverridesOf(board: Nodes | null | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const n of board?.nodes ?? []) {
    if (n.kind !== 'todo.task') continue;
    const c = (n.state as { color?: unknown }).color;
    if (isBlockColor(c)) out.set(n.id, c);
  }
  return out;
}

const todoOf = (board: Nodes | null | undefined): TodoState | undefined =>
  (board?.nodes.find((n) => n.kind === 'todo' && n.isMother) ?? board?.nodes.find((n) => n.kind === 'todo'))?.state as TodoState | undefined;

/**
 * Pure: each task's kind, its name and colour: the one its Todo row has, else
 * the one it was finished with, else the one its words say. The last is what
 * the Todo list gives a row, but only once that list has been drawn; the
 * colours must not wait for it. Finished tasks that left the board keep their
 * kind, for the time spent on them.
 */
export function taskKindsOf(board: (Nodes & { completions?: unknown }) | null | undefined): Map<string, TaskKind> {
  const out = new Map<string, TaskKind>();
  if (!board) return out;
  const todo = todoOf(board);
  const state: TodoState = todo ?? { items: [] };
  const library = todoTagLibrary(state);
  const put = (id: string, tag: string | null | undefined): void => {
    const def = tag ? findTag(library, tag) : undefined;
    if (def) out.set(id, { id: def.id, label: def.label, color: fixedTagColor(def.color) });
  };
  for (const c of tagCompletionsOf(board)) put(c.taskId, c.tag);
  const rows = new Map<string, string | undefined>();
  for (const it of state.items ?? []) if (it.taskNodeId) rows.set(it.taskNodeId, it.tag);
  let examples: ReturnType<typeof tagExamples> | null = null;
  for (const n of board.nodes) {
    if (n.kind !== 'todo.task') continue;
    const tag = rows.get(n.id);
    if (tag) { out.delete(n.id); put(n.id, tag); continue; }
    if (out.has(n.id)) continue;
    examples ??= tagExamples(state);
    put(n.id, classifyTask(String((n.state as { text?: unknown }).text ?? ''), library, examples));
  }
  // A finished task whose node is gone but whose row is in the Archive.
  for (const [id, tag] of rows) if (!out.has(id)) put(id, tag);
  return out;
}

/** Pure: the tasks that need an automatic colour: still around, no kind (one with a colour of its own keeps a slot, for when that is taken off). */
export function tasksWithoutKind(board: Nodes | null | undefined, kinds: ReadonlyMap<string, unknown>): Array<{ id: string; createdAt?: string }> {
  const archived = new Set((todoOf(board)?.items ?? []).filter((i) => i.taskNodeId && i.archivedAt).map((i) => i.taskNodeId));
  return (board?.nodes ?? []).filter((n) => n.kind === 'todo.task' && !kinds.has(n.id) && !archived.has(n.id)).map((n) => {
    const createdAt = (n.state as { createdAt?: string }).createdAt;
    return createdAt ? { id: n.id, createdAt } : { id: n.id };
  });
}

/** What the colours are made of; the same parts mean the same colours (a drag changes none of them). */
let parts: readonly unknown[] = [];
let lastKey = '';
function update(board: Board | null): void {
  const next: unknown[] = [(board as { completions?: unknown } | null)?.completions];
  for (const n of board?.nodes ?? []) if (n.kind === 'todo.task' || n.kind === 'todo') next.push(n.state);
  if (next.length === parts.length && next.every((x, i) => x === parts[i])) return;
  parts = next;
  const own = taskColorOverridesOf(board);
  const kinds = taskKindsOf(board);
  const auto = autoColours(tasksWithoutKind(board, kinds));
  const key = JSON.stringify([[...own], [...kinds], [...auto]]);
  if (key === lastKey) return;
  lastKey = key;
  setTaskTones({ own, kinds, auto });
}

/** Call once at renderer start. Returns an unsubscribe. */
export function installTaskColors(): () => void {
  update(useBoardStore.getState().board);
  return useBoardStore.subscribe((s) => update(s.board));
}

/** For a component that draws task colours: draws it again when one changes. The number is for memo lists. */
export const useTaskColors = (): number => useSyncExternalStore(onTaskTones, taskTonesVersion, taskTonesVersion);
