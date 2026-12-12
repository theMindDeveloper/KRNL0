// One tag rule (analytics-cli §2.6 rule 8): the todo item's tag, else the
// span's stored tag, else the finished task's, else the classifier on the task
// text, else "untagged". Analytics, `krnl time`, Health, the coach and the
// running timer all use it, so a block has one tag everywhere (audit 2026-12-12).

import { classifyTask, mergeTagLibrary } from './classify';
import { tagExamples } from '../../renderer/components/nodes/TodoNode/commands';
import type { TodoState } from '../../renderer/components/nodes/TodoNode/types';

export const UNTAGGED = 'untagged';

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);

function motherState<T>(nodes: readonly Loose[], kind: string): T | undefined {
  const n = nodes.find((x) => x['kind'] === kind && x['isMother'] === true) ?? nodes.find((x) => x['kind'] === kind);
  return n && isObj(n['state']) ? (n['state'] as T) : undefined;
}

/** The completion ledger's rows the rule reads. */
export interface TagCompletion { taskId: string; tag?: string }

/** The board's completion ledger, read defensively (only what the tag rule needs). */
export function tagCompletionsOf(board: unknown): TagCompletion[] {
  const raw = isObj(board) && Array.isArray(board['completions']) ? (board['completions'] as unknown[]) : [];
  return raw.filter(isObj).filter((c) => typeof c['taskId'] === 'string').map((c) => ({ taskId: c['taskId'] as string, ...(typeof c['tag'] === 'string' ? { tag: c['tag'] } : {}) }));
}

export function makeTagResolver(nodes: readonly Loose[], completions: readonly TagCompletion[]): (taskId: string | null, text: string, stored: string | null) => string {
  const todoState = motherState<TodoState>([...nodes], 'todo');
  const todoItems = (todoState?.items ?? []).filter((i) => isObj(i));
  const library = mergeTagLibrary(todoState?.tagLibrary);
  const examples = todoState ? tagExamples(todoState) : [];
  const itemTag = new Map<string, string>();
  for (const it of todoItems) if (it.taskNodeId && it.tag) itemTag.set(it.taskNodeId, it.tag);
  const ledgerTag = new Map<string, string>();
  for (const c of completions) if (c.tag) ledgerTag.set(c.taskId, c.tag);
  const taskText = new Map<string, string>();
  for (const n of nodes) if (n['kind'] === 'todo.task' && isObj(n['state'])) taskText.set(n['id'] as string, String((n['state'] as Loose)['text'] ?? ''));
  const classified = new Map<string, string | null>();
  const classify = (text: string): string | null => {
    const k = text.trim().toLowerCase();
    if (!k) return null;
    if (!classified.has(k)) classified.set(k, classifyTask(text, library, examples));
    return classified.get(k) ?? null;
  };
  return (taskId, text, stored) =>
    (taskId ? itemTag.get(taskId) : undefined) ?? stored ?? (taskId ? ledgerTag.get(taskId) : undefined) ?? classify((taskId ? taskText.get(taskId) : undefined) || text) ?? UNTAGGED;
}


/** The same rule with no tag as null (Health and the coach keep "untagged" as null). */
export function makeTagOrNull(nodes: readonly Loose[], completions: readonly TagCompletion[]): (taskId: string | null, text: string, stored: string | null) => string | null {
  const r = makeTagResolver(nodes, completions);
  return (taskId, text, stored) => { const t = r(taskId, text, stored); return t === UNTAGGED ? null : t; };
}
