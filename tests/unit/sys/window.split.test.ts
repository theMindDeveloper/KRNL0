// Decision 70 — `krnl window move|list|swap|show|hide` on My layout's split tree (split-layout F12).
import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

vi.mock('electron', () => ({ app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), on: vi.fn() } }));

import { seedBoard } from '../../../src/shared/boardMigrate';
import { windowList, windowMove, windowSetShown, windowSwap } from '../../../src/sys/commands/window';

function fresh(): { boardPath: string } {
  const dir = mkdtempSync(join(tmpdir(), 'krnl0-split-'));
  const boardPath = join(dir, 'board.json');
  writeFileSync(boardPath, JSON.stringify(seedBoard()));
  return { boardPath };
}
const layoutOf = (ctx: { boardPath: string }): string => (windowList(ctx, true).data as { layout: string }).layout;

describe('krnl window on the split tree', () => {
  it('a new board is the default: Calendar top to bottom, three stacked on the left, zoomed in', () => {
    const ctx = fresh();
    expect(layoutOf(ctx)).toBe('row 31/69 [ column 37/27/36 [ clock, timer, todos ], calendar ]');
    const board = JSON.parse(readFileSync(ctx.boardPath, 'utf8')) as { nodes: Array<{ kind: string; isMother?: boolean; state?: { zoom?: number } }> };
    expect(board.nodes.find((n) => n.kind === 'calendar' && n.isMother)?.state?.zoom).toBe(2);
  });

  it('move beside another window, and along the screen edge', () => {
    const ctx = fresh();
    expect(windowMove(ctx, 'habits', 'bottom', 'todos').ok).toBe(true);
    expect(layoutOf(ctx)).toContain('habits');
    expect(windowMove(ctx, 'todos', 'left', 'screen').ok).toBe(true);
    expect(layoutOf(ctx)).toMatch(/^row 30\//);
    expect(windowMove(ctx, 'todos', 'sideways', 'clock').ok).toBe(false);
  });

  it('swap, hide and show again where it was', () => {
    const ctx = fresh();
    windowSwap(ctx, 'todos', 'calendar');
    expect(layoutOf(ctx)).toBe('row 31/69 [ column 37/27/36 [ clock, timer, calendar ], todos ]');
    windowSetShown(ctx, 'clock', false);
    expect(layoutOf(ctx)).not.toContain('clock');
    windowSetShown(ctx, 'clock', true);
    expect(layoutOf(ctx)).toBe('row 31/69 [ column 37/27/36 [ clock, timer, calendar ], todos ]');
  });
});
