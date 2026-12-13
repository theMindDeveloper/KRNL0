/**
 * No GPU layers in a window (owner, 2026-12-12: "this blur that comes when
 * zooming out ... make sure once and for all this never ever happens again";
 * canvas-smoothness F14, health-biometrics F62).
 *
 * Windows sit inside the zoomed Free canvas. Chromium runs an animated
 * opacity, transform (rotate, scale, translate) or filter on the compositor,
 * on a layer of its own drawn at the zoom of that moment: the window turns
 * soft after a zoom, and a layer that keeps running (a blink, a sweep) also
 * pulls whatever is drawn over it onto layers. So motion in a window animates
 * registered custom properties (window-frame.css) that those only read.
 *
 * This test covers every stylesheet that reaches a window and every window's
 * own code. The only motion of a compositor property left is React Flow
 * moving a node by its own inline position (a swap, a settle, a drag glide),
 * which runs for a moment and stops.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

const ROOT = process.cwd();
const R = (p: string) => join(ROOT, 'src/renderer', p);
function walk(dir: string, ext: RegExp): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...walk(p, ext));
    else if (ext.test(n)) out.push(p);
  }
  return out;
}
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const COMPOSITED = /^(opacity|transform|rotate|scale|translate|filter|backdrop-filter|all)$/;

/** Every stylesheet whose rules reach a window on the canvas. */
const WINDOW_CSS = [
  ...walk(R('components/nodes'), /\.css$/),
  R('styles/window-frame.css'), R('styles/themes-2026.css'), R('styles/reactflow-theme.css'),
];
/** Every window's own code. */
const WINDOW_CODE = [...walk(R('components/nodes'), /\.tsx?$/), ...walk(R('components/Canvas'), /\.tsx?$/)]
  // The Station's window drag (a ghost in <body>, outside the canvas) and Health's switch (it cancels its animations; healthNoLayers.test.ts).
  .filter((f) => !/MotherFrame[\\/]motherDrag\.ts$|HealthNode[\\/]viewMotion\.ts$/.test(f));

/** React Flow moves a node through its own inline position: these may ease it, briefly. */
const NODE_MOVES = [
  '.react-flow__node.krnl-mother',
  '.react-flow__node[data-settling]',
  '.cal-habit.is-moving',
  '.react-flow__node[data-calendar-carry] > *',
];

function rules(src: string): Array<{ sel: string; body: string }> {
  return [...strip(src).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1]!.trim(), body: m[2]! }));
}
function keyframes(src: string): Map<string, string> {
  const out = new Map<string, string>();
  const s = strip(src);
  const re = /@keyframes\s+([\w-]+)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    let depth = 1, i = re.lastIndex;
    for (; i < s.length && depth > 0; i++) { if (s[i] === '{') depth++; else if (s[i] === '}') depth--; }
    out.set(m[1]!, s.slice(re.lastIndex, i - 1));
  }
  return out;
}
const compositedIn = (body: string) => [...body.matchAll(/(^|[;{\s])([a-z-]+)\s*:/gi)].map((x) => x[2]!).filter((p) => !p.startsWith('--') && COMPOSITED.test(p));

/** Every keyframe the app defines: in stylesheets and in <style> strings in code. */
const ALL_KEYFRAMES = new Map<string, string>();
for (const f of [...walk(R(''), /\.css$/), ...walk(R(''), /\.tsx$/)]) {
  for (const [k, v] of keyframes(readFileSync(f, 'utf8'))) ALL_KEYFRAMES.set(k, v);
}
const name = (f: string) => relative(ROOT, f).replace(/\\/g, '/');

describe('windows never get a GPU layer (the zoom blur)', () => {
  it('keyframes in window stylesheets animate custom properties, never opacity, transform or filter', () => {
    for (const f of WINDOW_CSS) {
      for (const [k, body] of keyframes(readFileSync(f, 'utf8'))) {
        expect(compositedIn(body), `${name(f)} @keyframes ${k}`).toEqual([]);
      }
    }
  });

  it('transitions in window stylesheets never name opacity, transform or filter (React Flow node moves aside)', () => {
    for (const f of WINDOW_CSS) {
      for (const { sel, body } of rules(readFileSync(f, 'utf8'))) {
        for (const m of body.matchAll(/transition(?:-property)?\s*:\s*([^;]+)/g)) {
          const bad = m[1]!.split(',').map((x) => x.trim().split(/\s+/)[0]!).filter((p) => COMPOSITED.test(p));
          if (!bad.length) continue;
          expect(NODE_MOVES.some((s) => sel.split(',').map((x) => x.trim()).includes(s)), `${name(f)} "${sel}" transitions ${bad.join(', ')}`).toBe(true);
        }
      }
    }
  });

  it('no will-change in a window, except the canvas being one layer (opacity, Decision 65)', () => {
    for (const f of WINDOW_CSS) {
      for (const { sel, body } of rules(readFileSync(f, 'utf8'))) {
        const m = /will-change\s*:\s*([^;]+)/.exec(body);
        if (!m || m[1]!.trim() === 'auto') continue;
        expect(`${sel} → ${m[1]!.trim()}`, name(f)).toBe('.krnl-canvas .react-flow__viewport → opacity');
      }
    }
  });

  it('every animation a window runs (in its stylesheets or inline) uses a keyframe without opacity, transform or filter', () => {
    const used = new Set<string>();
    for (const f of WINDOW_CSS) {
      for (const m of strip(readFileSync(f, 'utf8')).matchAll(/animation(?:-name)?\s*:\s*([^;}]+)/g)) for (const w of m[1]!.split(/[\s,]+/)) if (ALL_KEYFRAMES.has(w)) used.add(w);
    }
    for (const f of WINDOW_CODE) {
      for (const m of readFileSync(f, 'utf8').matchAll(/animation(?:Name)?\s*:\s*[^,}\n]*?['`"]([\w-]+)/g)) used.add(m[1]!);
    }
    expect(used.size).toBeGreaterThan(5);
    for (const k of used) {
      const body = ALL_KEYFRAMES.get(k);
      if (body === undefined) continue; // a CSS keyword (none, inherit) or a name built at run time
      expect(compositedIn(body), `@keyframes ${k} (used in a window)`).toEqual([]);
    }
  });

  it("a window's own code never eases opacity, transform or filter inline", () => {
    for (const f of WINDOW_CODE) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/transition\s*:\s*['`"]([^'`"]+)['`"]/g)) {
        const bad = m[1]!.split(',').map((x) => x.trim().split(/\s+/)[0]!).filter((p) => COMPOSITED.test(p));
        expect(bad, `${name(f)}: transition '${m[1]}'`).toEqual([]);
      }
    }
  });

  // The blur when a card scrolls (owner, 2026-12-13: "when you scroll down, there is a huge blur ...
  // this always comes back"). The tests above only looked at motion; this one came back through a
  // still property: a mask on a scroll box (Analytics' opened card, .an-sheet__b). A scroller in the
  // zoomed canvas is scrolled by the compositor; with a mask (or a backdrop filter) on it Chromium
  // draws the scrolled text into a texture of its own and stretches it onto the zoomed window. The
  // same came from Tonal's curved corners, a mask on every whole window (.mother-frame): now the
  // curve is a mask on the window's ::before, which holds nothing. A pseudo-element may carry one.
  it('no mask or backdrop filter in a window stylesheet, except on a pseudo-element (a scrolled card goes soft)', () => {
    for (const f of WINDOW_CSS) {
      for (const { sel, body } of rules(readFileSync(f, 'utf8'))) {
        if (sel.split(',').every((s) => /::(before|after)\s*$/.test(s.trim()))) continue;
        const bad = [...body.matchAll(/(^|[;{\s])((?:-webkit-)?(?:mask(?:-[a-z]+)*|backdrop-filter))\s*:\s*([^;]+)/gi)]
          .filter((m) => m[3]!.trim() !== 'none').map((m) => m[2]!);
        expect(bad, `${name(f)} "${sel}"`).toEqual([]);
      }
    }
  });

  it('a scroll box in a window carries nothing that lifts it onto a layer of its own', () => {
    // Every selector that scrolls, then every rule that names one of those selectors (the mask that
    // blurred .an-sheet__b sat in a second rule for the same selector, fifteen lines below its overflow).
    for (const f of WINDOW_CSS) {
      const all = rules(readFileSync(f, 'utf8'));
      const scrollers = new Set<string>();
      for (const { sel, body } of all) {
        if (/overflow(?:-[xy])?\s*:\s*[^;]*\b(auto|scroll)\b/.test(body)) for (const s of sel.split(',')) scrollers.add(s.trim());
      }
      for (const { sel, body } of all) {
        if (!sel.split(',').some((s) => scrollers.has(s.trim()))) continue;
        const bad = [...body.matchAll(/(^|[;{\s])(filter|will-change|isolation|perspective|transform-style|backface-visibility|contain)\s*:\s*([^;]+)/gi)]
          .filter((m) => !/^(none|auto|initial|unset|flat|visible)$/.test(m[3]!.trim())).map((m) => `${m[2]}: ${m[3]!.trim()}`);
        expect(bad, `${name(f)} "${sel}" scrolls`).toEqual([]);
      }
    }
  });

  it('the readers exist: registered properties, and inline keyframes read through them', () => {
    const wf = readFileSync(R('styles/window-frame.css'), 'utf8');
    for (const p of ['--m-in', '--m-fade', '--m-blink', '--m-press', '--m-lit', '--m-rise', '--m-bar', '--m-hop', '--m-turn']) {
      expect(wf, p).toMatch(new RegExp(`@property ${p} \\{[^}]*inherits: false`));
    }
    expect(wf).toContain('[style*="pomo-blink"]');
    expect(wf).toMatch(/\.clock-sweep \{[^}]*rotate: var\(--m-turn\)/);
  });
});

// Owner, 2026-12-13: the Analytics window blurred and sharpened while zooming. Its four stat
// cards carried `filter: brightness(var(--m-lit))` and `scale: var(--m-press)` at rest, so the
// window's content sat under effects and was split onto GPU layers of its own on the zoomed canvas.
describe('a stat card has no filter or scale at rest', () => {
  it('button.kw-stat sets filter and scale only while pointed at or pressed', () => {
    const css = strip(readFileSync(R('styles/window-frame.css'), 'utf8'));
    const rest = css.match(/(^|\n)button\.kw-stat \{[^}]*\}/)?.[0] ?? '';
    expect(rest).not.toBe('');
    expect(rest).not.toMatch(/\b(filter|scale)\s*:/);
    expect(css).toContain('button.kw-stat:is(:hover, :active) { scale: var(--m-press); filter: brightness(var(--m-lit)); }');
  });
});