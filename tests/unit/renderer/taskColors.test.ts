// Decision 85: a task has the colour of its kind, the same everywhere.
import { describe, expect, it } from 'vitest';
import { taskKindsOf, tasksWithoutKind } from '../../../src/renderer/store/taskColors';
import { AUTO_COLORS, autoColours, neighbourShades } from '../../../src/renderer/utils/taskColor';
import { todoRemoveTag, todoSetTagColor, todoTagLibrary } from '../../../src/renderer/components/nodes/TodoNode/commands';
import type { TodoState } from '../../../src/renderer/components/nodes/TodoNode/types';
import type { Board } from '../../../src/shared/types';

const task = (id: string, text: string) => ({ id, kind: 'todo.task', state: { text } });
const row = (taskNodeId: string, text: string, tag?: string) => ({ id: `i-${taskNodeId}`, text, done: false, taskNodeId, ...(tag ? { tag } : {}) });
const board = (items: unknown[], extra: Record<string, unknown> = {}, tagLibrary?: unknown[]): Board =>
  ({ nodes: [{ id: 'todo', kind: 'todo', isMother: true, state: { items, ...(tagLibrary ? { tagLibrary } : {}) } }, task('a', 'Physics exercises'), task('b', 'Zzz'), task('c', 'Laundry')], ...extra }) as unknown as Board;

describe('the colour of a kind', () => {
  it('is the one the Todo row has; without one, or without a row, the one its words say; else none', () => {
    const t = taskKindsOf(board([row('a', 'Physics exercises', 'study'), row('b', 'Zzz')]));
    expect(t.get('a')).toEqual({ id: 'study', label: 'Study', color: '#8a7bff' });
    expect(t.has('b')).toBe(false);
    expect(t.get('c')?.color).toBe('#ffa245');
    // Not waiting for the Todo list to be drawn and to tag its rows.
    expect(taskKindsOf(board([row('a', 'Physics exercises')])).get('a')?.id).toBe('study');
    expect(taskKindsOf(null).size).toBe(0);
  });
  it('stays for finished tasks that left the board', () => {
    expect(taskKindsOf(board([], { completions: [{ taskId: 'gone', tag: 'code' }] })).get('gone')?.color).toBe('var(--pick-cyan)');
  });
  it('can be changed, for a built-in and for a kind of your own, and every task of it follows', () => {
    const own = { id: 'maths', label: 'Maths', color: '#e8a33d' };
    let s = { items: [row('a', 'x', 'study'), row('b', 'y', 'maths')], tagLibrary: [own] } as unknown as TodoState;
    s = todoSetTagColor(todoSetTagColor(s, { id: 'study', color: 'teal' }), { id: 'maths', color: 'rose' });
    const t = taskKindsOf(board(s.items, {}, s.tagLibrary));
    expect([t.get('a')?.color, t.get('b')?.color]).toEqual(['var(--pick-teal)', 'var(--pick-rose)']);
    expect(todoTagLibrary(s).filter((x) => x.id === 'study')).toHaveLength(1);
    // Still a built-in: it cannot be removed, and it keeps the words it knows.
    expect(todoRemoveTag(s, { id: 'study' })).toBe(s);
    expect(todoTagLibrary(s).find((x) => x.id === 'study')?.strong).toContain('homework');
    // Automatic: its first colour. Nonsense changes nothing.
    expect(todoTagLibrary(todoSetTagColor(s, { id: 'study', color: null })).find((x) => x.id === 'study')?.color).toBe('#8a7bff');
    expect(todoSetTagColor(s, { id: 'study', color: 'chartreuse' })).toBe(s);
    expect(todoSetTagColor(s, { id: 'nope', color: 'teal' })).toBe(s);
  });
});

describe('a task without a kind', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `task-${i}`, createdAt: `2026-12-${String(i + 1).padStart(2, '0')}T08:00:00Z` }));
  it('has a colour of its own: no two alike until all are used, and a new task changes no older one', () => {
    expect(new Set(autoColours(many(AUTO_COLORS)).values()).size).toBe(AUTO_COLORS);
    const before = autoColours(many(5));
    const after = autoColours(many(6));
    for (const [id, slot] of before) expect(after.get(id)).toBe(slot);
    expect(autoColours(many(30)).size).toBe(30);
  });
  it('is one whose words say nothing ("task 2"); one with a kind, or in the Archive, needs none', () => {
    const b = board([row('a', 'Physics exercises', 'study'), row('b', 'Zzz'), { ...row('c', 'Laundry'), archivedAt: 'x' }]);
    expect(tasksWithoutKind(b, taskKindsOf(b)).map((t) => t.id)).toEqual(['b']);
    expect(tasksWithoutKind(null, new Map())).toEqual([]);
  });
});

describe('two of a kind side by side', () => {
  it('take different shades; apart, or of other kinds, they do not', () => {
    const at = (id: string, start: number, end: number, tone = 'x') => ({ id, start, end, tone });
    expect([...neighbourShades([at('a', 0, 60), at('b', 60, 90), at('c', 30, 50, 'y'), at('d', 200, 230)], 10)].sort()).toEqual([['a', 0], ['b', 1], ['c', 0], ['d', 0]]);
    expect(neighbourShades([at('a', 0, 60), at('b', 0, 60), at('c', 0, 60)], 10)).toEqual(new Map([['a', 0], ['b', 1], ['c', 2]]));
  });
});
