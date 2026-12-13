// The web app draws the same themes as the desktop: its entry imports every
// app style sheet the desktop entry imports, in the same order (0.21.1: the
// 2026 themes and My layout's arranging were missing, so a theme chosen in
// the web app was named but never drawn).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string): string => readFileSync(resolve(__dirname, '../../..', p), 'utf8');
/** The app's own style sheets an entry imports, by file name, in order. */
const sheets = (src: string): string[] =>
  [...src.matchAll(/^import '([^']*\/styles\/[^']+\.css)';/gm)].map((m) => m[1]!.split('/').pop()!);

describe('web app styles (0.21.1)', () => {
  it('imports every style sheet the desktop does, in the same order', () => {
    const desktop = sheets(read('src/renderer/index.tsx'));
    const web = sheets(read('src/web/main.tsx'));
    expect(desktop.length).toBeGreaterThan(4);
    expect(web).toEqual(desktop);
  });
});
