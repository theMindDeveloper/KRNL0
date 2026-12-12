// @vitest-environment jsdom
/**
 * health-biometrics F62, canvas-smoothness F14 (Decision 65): the Health window
 * sits inside the zoomed Free canvas, so nothing in it may run a compositor
 * animation. An animated opacity, transform or filter gets its own GPU layer,
 * drawn at the zoom of that moment, and the window turns soft after a zoom
 * (owner, 2026-12-12: "the Health window goes blurry", and it kept coming back
 * with every sync's blink and spin). Motion animates registered custom
 * properties instead; opacity and transform only read them.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { playSwitch, snapOf } from '../../../src/renderer/components/nodes/HealthNode/viewMotion';

const DIR = join(process.cwd(), 'src/renderer/components/nodes/HealthNode');
const css = readFileSync(join(DIR, 'health.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** Properties Chromium animates on the compositor (each gets a layer). */
const COMPOSITED = /^(opacity|transform|rotate|scale|translate|filter|backdrop-filter|all)$/;

/** Every @keyframes block's body, nested braces included. */
function keyframeBodies(src: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const re = /@keyframes\s+([\w-]+)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 1, i = re.lastIndex;
    for (; i < src.length && depth > 0; i++) { if (src[i] === '{') depth++; else if (src[i] === '}') depth--; }
    out.push([m[1]!, src.slice(re.lastIndex, i - 1)]);
  }
  return out;
}

describe('F62 the Health window never gets a GPU layer', () => {
  it('the stylesheet parses: no comment opens inside another, and the window is still a size container', () => {
    const raw = readFileSync(join(DIR, 'health.css'), 'utf8');
    let at = 0;
    for (;;) {
      const open = raw.indexOf('/*', at);
      if (open < 0) break;
      const close = raw.indexOf('*/', open + 2);
      expect(close, 'a comment is never closed').toBeGreaterThan(open);
      expect(raw.slice(open + 2, close).includes('/*'), `a comment opens inside another near: ${raw.slice(open, open + 60)}`).toBe(false);
      at = close + 2;
    }
    expect(css).toMatch(/\.hw-root \{[^}]*container: hw \/ size;/);
  });

  it('keyframes animate custom properties only', () => {
    const bodies = keyframeBodies(css);
    expect(bodies.length).toBeGreaterThan(3);
    for (const [name, body] of bodies) {
      const props = [...body.matchAll(/([a-z-]+)\s*:/gi)].map((x) => x[1]!);
      const bad = props.filter((p) => !p.startsWith('--'));
      expect(bad, `@keyframes ${name} animates ${bad.join(', ')}`).toEqual([]);
    }
  });

  it('transitions never name opacity, transform, rotate, scale, translate, filter or all', () => {
    const decls = [...css.matchAll(/transition(?:-property)?\s*:\s*([^;}]+)/g)].map((x) => x[1]!.trim());
    expect(decls.length).toBeGreaterThan(3);
    for (const d of decls) {
      if (d === 'none') continue;
      for (const part of d.split(',')) {
        const prop = part.trim().split(/\s+/)[0]!;
        expect(COMPOSITED.test(prop), `transition: ${d}`).toBe(false);
      }
    }
  });

  it('no layer hints: no will-change, translateZ, translate3d or backdrop-filter', () => {
    expect(css).not.toMatch(/will-change|translateZ|translate3d|backdrop-filter/);
  });

  it('the custom properties the motion uses are registered (an unregistered one does not interpolate)', () => {
    const used = new Set([...css.matchAll(/(--hw-(?:a|s|ty|tx|r|fx|fy))\b/g)].map((x) => x[1]!));
    for (const p of used) expect(css, p).toMatch(new RegExp(`@property ${p} \\{`));
  });

  it('only the view switch animates from script', () => {
    for (const f of readdirSync(DIR).filter((n) => /\.tsx?$/.test(n) && n !== 'viewMotion.ts')) {
      expect(readFileSync(join(DIR, f), 'utf8'), f).not.toMatch(/\.animate\(|willChange|will-change/);
    }
  });
});

describe('F62 the view switch: the content at once, only the watch flies, nothing left behind', () => {
  const real = HTMLElement.prototype.animate;
  afterEach(() => { HTMLElement.prototype.animate = real; document.body.innerHTML = ''; });
  const rect = (x: number, y: number, w: number, h: number): DOMRect => ({ left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, x, y, toJSON: () => ({}) }) as DOMRect;
  function rig() {
    const played: Array<{ el: HTMLElement; keys: string[]; cancelled: boolean }> = [];
    HTMLElement.prototype.animate = function (this: HTMLElement, frames: Keyframe[] | PropertyIndexedKeyframes | null) {
      const rec = { el: this, keys: [...new Set((frames as Keyframe[]).flatMap((f) => Object.keys(f)))], cancelled: false };
      played.push(rec);
      return { cancel: () => { rec.cancelled = true; } } as unknown as Animation;
    } as typeof HTMLElement.prototype.animate;
    const root = document.createElement('div');
    root.innerHTML = '<div class="hw-strip"><span class="hw-head-air hw-strip-air"></span><span class="hw-who">Now</span></div><div class="hw-body"><p>content</p></div>';
    document.body.appendChild(root);
    Object.defineProperty(root, 'offsetWidth', { value: 540 });
    root.getBoundingClientRect = () => rect(0, 0, 540, 700);
    const watch = root.querySelector<HTMLElement>('.hw-strip-air')!;
    return { played, root, watch };
  }

  it('Now to another view: only the watch animates, custom properties only; the content is never animated or hidden', () => {
    const { played, root, watch } = rig();
    watch.getBoundingClientRect = () => rect(10, 60, 148, 81);
    const from = snapOf(root);
    watch.getBoundingClientRect = () => rect(8, 8, 54, 30); // now in the header, smaller
    const stop = playSwitch(root, root.querySelector<HTMLElement>('.hw-body'), from);
    expect(played).toHaveLength(1);
    expect(played[0]!.el).toBe(watch);
    expect(played[0]!.keys.filter((k) => !k.startsWith('--') && k !== 'offset' && k !== 'easing' && k !== 'composite')).toEqual([]);
    for (const el of root.querySelectorAll<HTMLElement>('.hw-body, .hw-body *, .hw-who')) expect(el.style.opacity).toBe('');
    expect(root.querySelector('.hw-ghost')).toBeNull();
    stop();
    expect(played[0]!.cancelled).toBe(true);
    for (const el of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
      expect(el.style.opacity, el.className).toBe('');
      expect(el.style.transform, el.className).toBe('');
    }
  });

  it('Today to Patterns (the watch stays in the header corner): no motion at all', () => {
    const { played, root, watch } = rig();
    watch.getBoundingClientRect = () => rect(8, 8, 54, 30);
    const from = snapOf(root);
    playSwitch(root, root.querySelector<HTMLElement>('.hw-body'), from)();
    expect(played).toHaveLength(0);
  });
});
