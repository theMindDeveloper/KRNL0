// @vitest-environment jsdom
// Owner, 2026-12-08: "it has always this lag or stutter when you point it at
// other windows" (carrying a window in My layout). Measured in a 5 s drag:
// a rotation on the held window changed every frame made Chromium re-decide
// every GPU layer each frame (4.1-4.4 s of layer work, 0.8 s without); the
// drop preview animated left/top/width/height (layout every frame); its label
// change re-checked a body :has() rule against the whole page.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { previewEl, showPreview } from '../../../src/renderer/components/Station/dropPreview';

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.(css|tsx?)$/.test(n) ? [p] : []; });

describe('carrying a window stays on the GPU', () => {
  it('the held window only moves and scales: no rotate, no perspective', () => {
    const src = readFileSync('src/renderer/components/nodes/MotherFrame/motherDrag.ts', 'utf8');
    const code = src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(code).not.toMatch(/rotate[XYZ]?\(|perspective\(/);
    expect(code).toMatch(/`translate\(\$\{dx\}px, \$\{dy\}px\) scale\(\$\{s\}\)`/);
  });

  it('the drop preview is slid by transform and never animates layout', () => {
    const el = previewEl();
    showPreview(el, { kind: 'swap', target: 'calendar', preview: { left: 120, top: 80, width: 400, height: 300 } } as never);
    expect(el.style.transform).toBe('translate(120px, 80px)');
    expect(el.style.left).toBe('');
    const css = readFileSync('src/renderer/styles/chassis.css', 'utf8');
    const rule = css.slice(css.indexOf('.krnl-split-preview {'), css.indexOf('}', css.indexOf('.krnl-split-preview {')));
    expect(rule).toMatch(/transition: transform 90ms/);
    expect(rule).not.toMatch(/transition:[^;]*(left|top|width|height)/);
  });

  it('no :has() on body or html (a text change anywhere re-checked the whole page)', () => {
    const offenders: string[] = [];
    for (const f of files('src/renderer')) if (/(^|[\s,}])(body|html|:root):has\(/m.test(readFileSync(f, 'utf8'))) offenders.push(f);
    expect(offenders).toEqual([]);
  });
});
