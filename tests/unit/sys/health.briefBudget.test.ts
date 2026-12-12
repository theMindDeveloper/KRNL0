/**
 * Decision 74 F20 (health-biometrics F12): the health brief stays inside its
 * budget on any day. It once passed or failed by the date (the demo's findings
 * grow on some days), so it is built here on 60 consecutive dates.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { SysFacade } from '../../../src/sys/SysFacade';
import { BRIEF_JSON_MAX_CHARS, BRIEF_MAX_CHARS, BRIEF_MAX_LINES } from '../../../src/shared/insight/envelope';

vi.mock('electron', () => ({
  app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), getPath: vi.fn(() => tmpdir()), on: vi.fn() },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

afterEach(() => { vi.useRealTimers(); });

describe('F20 the health brief fits on every date', () => {
  it('60 consecutive days of demo data: --json within its budget, text within 60 lines and 4 KB', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'krnl0-hbudget-'));
    const boardPath = join(dir, 'board.json');
    writeFileSync(boardPath, '{"nodes":[],"edges":[]}');
    const sys = new SysFacade({ boardPath, hasOpenRenderer: () => false });
    vi.useFakeTimers({ toFake: ['Date'] });
    const day = 86_400_000;
    const start = new Date(2026, 9, 20, 0, 30).getTime();
    // one demo history long enough for every date, then the clock walks through 60 days
    vi.setSystemTime(start + 60 * day);
    expect((await sys.run(['health', 'demo', '--range', '90'])).ok).toBe(true);
    const over: string[] = [];
    for (let d = 0; d < 60; d++) {
      vi.setSystemTime(start + d * day + (d % 3) * 7 * 3_600_000);
      const j = await sys.run(['health', 'brief', '--json']);
      if (j.message.length > BRIEF_JSON_MAX_CHARS) over.push(`${new Date().toDateString()}: json ${j.message.length}`);
      const t = await sys.run(['health', 'brief']);
      if (t.message.length > BRIEF_MAX_CHARS || t.message.split('\n').length > BRIEF_MAX_LINES) over.push(`${new Date().toDateString()}: text ${t.message.length} chars, ${t.message.split('\n').length} lines`);
    }
    expect(over).toEqual([]);
  }, 240_000);
});
