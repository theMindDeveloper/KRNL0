// Keeps the task-colour assignment (utils/taskColor.ts) in step with the board:
// every task that is not archived gets its own colour. Installed once before
// React renders, so the map is updated before components read it.

import type { Board } from '../../shared/types';
import { assignTaskColors, isBlockColor, setTaskColorAssignments, setTaskColorOverrides } from '../utils/taskColor';
import { useBoardStore } from './boardStore';

/** Pure: the tasks that hold a colour — task nodes whose Todo row isn't archived. */
export function activeTasksForColor(board: Pick<Board, 'nodes'> | null | undefined): Array<{ id: string; createdAt?: string }> {
  if (!board) return [];
  const archived = new Set<string>();
  for (const n of board.nodes) {
    if (n.kind !== 'todo') continue;
    for (const it of ((n.state as { items?: Array<{ taskNodeId?: string | null; archivedAt?: string }> }).items ?? [])) {
      if (it.taskNodeId && it.archivedAt) archived.add(it.taskNodeId);
    }
  }
  return board.nodes
    .filter((n) => n.kind === 'todo.task' && !archived.has(n.id))
    .map((n) => {
      const createdAt = (n.state as { createdAt?: string }).createdAt;
      return createdAt ? { id: n.id, createdAt } : { id: n.id };
    });
}

let lastKey = '';
let lastOwnKey = '';

/** Pure: the tasks given a colour by hand (`state.color`, one of BLOCK_COLORS). */
export function taskColorOverridesOf(board: Pick<Board, 'nodes'> | null | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const n of board?.nodes ?? []) {
    if (n.kind !== 'todo.task') continue;
    const c = (n.state as { color?: unknown }).color;
    if (isBlockColor(c)) out.set(n.id, c);
  }
  return out;
}

function update(board: Board | null): void {
  const own = taskColorOverridesOf(board);
  const ownKey = [...own].map(([id, c]) => `${id}:${c}`).sort().join('|');
  if (ownKey !== lastOwnKey) { lastOwnKey = ownKey; setTaskColorOverrides(own); }
  const tasks = activeTasksForColor(board);
  const key = tasks.map((t) => t.id).sort().join('|');
  if (key === lastKey) return;
  lastKey = key;
  setTaskColorAssignments(assignTaskColors(tasks));
}

/** Call once at renderer start. Returns an unsubscribe. */
export function installTaskColors(): () => void {
  update(useBoardStore.getState().board);
  return useBoardStore.subscribe((s) => update(s.board));
}
