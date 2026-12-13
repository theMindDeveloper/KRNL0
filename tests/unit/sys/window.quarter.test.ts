// `krnl window` keeps the Calendar and the Canvas at a quarter (owner, 2026-12-13).
import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

vi.mock('electron', () => ({ app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), on: vi.fn() } }));

import { seedBoard } from '../../../src/shared/boardMigrate';
import { windowList, windowSwap } from '../../../src/sys/commands/window';

describe('krnl window and the quarter rule', () => {
  it('a Calendar swapped into the top row gets its quarter; the others give way', () => {
    const dir = mkdtempSync(join(tmpdir(), 'krnl0-quarter-'));
    const ctx = { boardPath: join(dir, 'board.json') };
    writeFileSync(ctx.boardPath, JSON.stringify(seedBoard()));
    expect(windowSwap(ctx, 'todos', 'calendar').ok).toBe(true);
    const layout = (windowList(ctx, true).data as { layout: string }).layout;
    expect(layout).toBe('column 45/55 [ row 21/19/60 [ timer, clock, calendar ], todos ]');
  });
});
