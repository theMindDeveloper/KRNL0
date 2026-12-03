// Frames are just an outline in every frame style and mode (owner,
// 2026-12-03): no glassy fill and no shadow. A style that sets its own
// --frame-bg or --frame-shadow must keep them plain, or it brings the
// glass back over the base tokens (the 0.18.0 slip in Pro).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MANIFESTS } from '../../../src/renderer/themes/manifests';

describe('frames are an outline', () => {
  for (const [style, m] of Object.entries(MANIFESTS)) {
    for (const [mode, tokens] of Object.entries(m.tokens)) {
      it(`${style} ${mode}: no fill, no shadow`, () => {
        const t = tokens as Record<string, string>;
        if ('--frame-bg' in t) expect(t['--frame-bg']).toBe('transparent');
        if ('--frame-shadow' in t) expect(t['--frame-shadow']).toBe('none');
      });
    }
  }
  it('the base tokens are plain too', () => {
    const css = readFileSync(join(__dirname, '../../../src/renderer/styles/tokens.css'), 'utf8');
    for (const m of css.matchAll(/--frame-bg:\s*([^;]+);/g)) expect(m[1]!.trim()).toBe('transparent');
    for (const m of css.matchAll(/--frame-shadow:\s*([^;]+);/g)) expect(m[1]!.trim()).toBe('none');
  });
});
