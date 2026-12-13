// Decision 70 — `krnl window move|list|swap|show|hide` on My layout's split tree (split-layout F12).
import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

vi.mock('electron', () => ({ app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), on: vi.fn() } }));

import { seedBoard } from '../../../src/shared/boardMigrate';
import { windowList, windowMove, windowPreset, windowSetShown, windowSwap } from '../../../src/sys/commands/window';

function fresh(): { boardPath: string } {
  const dir = mkdtempSync(join(tmpdir(), 'krnl0-split-'));
  const boardPath = join(dir, 'board.json');
  writeFileSync(boardPath, JSON.stringify(seedBoard()));
  return { boardPath };
}
const layoutOf = (ctx: { boardPath: string }): string => (windowList(ctx, true).data as { layout: string }).layout;

describe('krnl window on the split tree', () => {
  it('a new board is the default (Decision 79): Laptop, zoomed in', () => {
    const ctx = fresh();
    expect(layoutOf(ctx)).toBe('column 45/55 [ row 27/21/52 [ timer, clock, todos ], calendar ]');
    const board = JSON.parse(readFileSync(ctx.boardPath, 'utf8')) as { nodes: Array<{ kind: string; isMother?: boolean; state?: { zoom?: number } }> };
    expect(board.nodes.find((n) => n.kind === 'calendar' && n.isMother)?.state?.zoom).toBe(2);
  });

  it('move beside another window; a third row is refused (two rows at most)', () => {
    const ctx = fresh();
    expect(windowMove(ctx, 'habits', 'bottom', 'todos').ok).toBe(true);
    expect(layoutOf(ctx)).toContain('habits');
    const third = windowMove(ctx, 'clock', 'bottom', 'screen');
    expect(third.ok).toBe(false);
    expect(third.message).toMatch(/two rows at most/);
    expect(windowMove(ctx, 'todos', 'sideways', 'clock').ok).toBe(false);
  });

  it('move under another window: the Free canvas puts it in that window\'s column', () => {
    const ctx = fresh();
    const res = windowMove(ctx, 'habits', 'bottom', 'todos');
    expect(res.ok).toBe(true);
    expect(res.message).toMatch(/Free canvas: .*Todos \/ Habits/i);
    expect((windowList(ctx, true).data as { free: string }).free).toMatch(/Todos \/ Habits/i);
    const board = JSON.parse(readFileSync(ctx.boardPath, 'utf8')) as { nodes: Array<{ id: string; kind: string; isMother?: boolean; config?: { canvasUnder?: string } }> };
    const todo = board.nodes.find((n) => n.kind === 'todo' && n.isMother)!;
    expect(board.nodes.find((n) => n.kind === 'habit' && n.isMother)?.config?.canvasUnder).toBe(todo.id);
  });

  it('under a window where My layout has no room: the Free canvas still takes it', () => {
    const ctx = fresh();
    const res = windowMove(ctx, 'todos', 'bottom', 'calendar');
    expect(res.ok).toBe(true);
    expect((windowList(ctx, true).data as { free: string }).free).toMatch(/Calendar \/ Todos/i);
  });

  it('a preset: Calendar first, then Laptop again', () => {
    const ctx = fresh();
    expect(windowPreset(ctx, 'calendar first').ok).toBe(true);
    expect(layoutOf(ctx)).toBe('row 20/80 [ column 33/33/34 [ clock, timer, todos ], calendar ]');
    expect(windowPreset(ctx, 'laptop').ok).toBe(true);
    expect(layoutOf(ctx)).toMatch(/^column 45\/55/);
    expect(windowPreset(ctx, 'nope').ok).toBe(false);
  });

  it('swap, hide and show again where it was', () => {
    const ctx = fresh();
    windowSwap(ctx, 'todos', 'calendar');
    expect(layoutOf(ctx)).toBe('column 45/55 [ row 22/18/60 [ timer, clock, calendar ], todos ]'); // the Calendar keeps a quarter
    windowSetShown(ctx, 'clock', false);
    expect(layoutOf(ctx)).not.toContain('clock');
    windowSetShown(ctx, 'clock', true);
    expect(layoutOf(ctx)).toBe('column 45/55 [ row 22/18/60 [ timer, clock, calendar ], todos ]'); // the Calendar keeps a quarter
  });
});
