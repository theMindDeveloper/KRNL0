/**
 * The standard for window settings (windowSettings.ts): opening a sheet writes
 * nothing to the board. Owner, 2026-12-12: Analytics' settings opened slowly
 * because it did; "set a standard so this never happens again".
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const NODES = join(process.cwd(), 'src/renderer/components/nodes');
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []));

describe('window settings open at once', () => {
  it('no window opens its settings through a board command', () => {
    for (const f of files(NODES)) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/setSettingsOpen'\s*,\s*\{\s*open:\s*(true|!)/);
      expect(src, f).not.toMatch(/\bset\(\{\s*settingsOpen:/);
    }
  });

  it('Analytics uses the shared hook, and its charts are not redrawn for the sheet', () => {
    const an = readFileSync(join(NODES, 'AnalyticsNode/index.tsx'), 'utf8');
    expect(an).toContain('useWindowSettings(state.settingsOpen');
    expect(an).toContain('const page = useMemo(() => <AnalyticsChapter ctx={ctx} />');
  });
});
