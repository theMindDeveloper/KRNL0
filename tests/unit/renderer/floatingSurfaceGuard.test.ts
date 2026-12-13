/**
 * One look for everything that floats (Decision 81; owner, 2026-12-13: "a lot
 * of pop-up windows still have the older design ... themes should apply to
 * them too ... the theme should also apply on sliders, as a standard").
 *
 * Popovers, context menus, submenus, dropdown lists, date/time pickers,
 * dialogs and toasts read the --k-pop-* tokens (ui/surface.ts), which every
 * theme sets (its manifest, or its own ramp in tokens.css). A surface that
 * paints itself with the board's ground (--paper), an old hairline box, the
 * old shadows or a fixed colour stays black and square in every theme, so
 * this test fails on those in any file that floats something (a portal or a
 * fixed position). Scrollbars and sliders have one standard in tokens.css.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';
import { SURFACE_TOKENS } from '../../../src/renderer/components/ui/surface';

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
const rel = (p: string) => relative(R(''), p).replace(/\\/g, '/');
const stripCss = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');

/** A floating surface's own colours, the way the old popups set them. */
const HARD_CODED: ReadonlyArray<[RegExp, string]> = [
  [/background: 'var\(--paper\)'/, "the board's ground as a surface (use SURFACE.bg / floatingSurface)"],
  [/var\(--shadow-[12]\)/, 'the old shadow (use SURFACE.shadow)'],
  [/border: '1px solid var\(--paper-3\)'/, 'a hairline box (use floatingSurface, or no border)'],
  [/background: 'rgba?\(/, 'a fixed colour (use SURFACE.* or SCRIM)'],
];

/** Files that float something but keep a look of their own, each for a reason. */
const ALLOW: Record<string, string> = {
  'components/Mobile/': 'the phone shell: its own sheets in mobile.css (phone top system)',
  'components/Canvas/CanvasFlow.tsx': 'the canvas itself and its loading screen paint the ground',
  'components/Assistant/Commander.tsx': 'the command bar is a dark console like the Terminal, in every theme',
  'components/AmbientRadio/index.tsx': 'a window of its own (Decision 60), not a popup',
  'components/nodes/MotherFrame/index.tsx': 'the window frame, not a popup',
  'components/nodes/MediaNode/index.tsx': 'a canvas card, not a popup',
  'components/nodes/CalendarNode/OtherCalendars.tsx': 'brand marks of calendar services inside a card',
  'components/Launch/ShareDialog.tsx': 'the shared picture keeps its own frame',
  'components/Tour/TourHost.tsx': 'the tour highlight ring and its label',
  'components/Dock/index.tsx': 'the dock bar is a toolbar; its menus use menuSurface',
  'dev/': 'developer previews',
  // Its popups (layer menu, recorded-time card, routine move) read menuSurface /
  // floatingSurface; what is left are chips inside the hour grid, a window.
  'components/nodes/CalendarNode/WeekView.tsx': 'the hour grid (a window); its popups read the surface',
};
const allowed = (r: string) => Object.keys(ALLOW).some((k) => (k.endsWith('/') ? r.startsWith(k) : r === k));

describe('floating surfaces read the theme (Decision 81)', () => {
  const files = walk(R(''), /\.tsx$/).filter((p) => {
    const s = readFileSync(p, 'utf8');
    return /createPortal\(|position: 'fixed'/.test(s);
  });

  it('finds the floating surfaces (the scan sees the app)', () => {
    const names = files.map(rel);
    for (const must of ['components/ContextMenu/index.tsx', 'components/ui/Popover.tsx', 'components/nodes/ClockNode/index.tsx', 'components/ui/HabitSwapModal.tsx']) {
      expect(names).toContain(must);
    }
  });

  it('no floating surface hard-codes its own colours', () => {
    const bad: string[] = [];
    for (const p of files) {
      const r = rel(p);
      if (allowed(r)) continue;
      readFileSync(p, 'utf8').split(/\r?\n/).forEach((line, i) => {
        if (/^\s*(\/\/|\*)/.test(line)) return;
        for (const [re, why] of HARD_CODED) if (re.test(line)) bad.push(`${r}:${i + 1} — ${why}`);
      });
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('the dialog, toast and menu styles in launch.css read the tokens', () => {
    const css = stripCss(readFileSync(R('styles/launch.css'), 'utf8'));
    for (const sel of ['.ln-scrim', '.ln-dialog', '.ln-toast', '.ln-menu__item:hover']) {
      const at = css.indexOf(`${sel} {`) >= 0 ? css.indexOf(`${sel} {`) : css.indexOf(`${sel},`);
      expect(at, sel).toBeGreaterThanOrEqual(0);
      const body = css.slice(css.indexOf('{', at), css.indexOf('}', at));
      expect(body, sel).toMatch(/var\(--k-pop-/);
      expect(body, sel).not.toMatch(/var\(--paper\)|rgba\(/);
    }
  });

  it('every theme gets every surface token (tokens.css defaults, from its own ramp)', () => {
    const css = stripCss(readFileSync(R('styles/tokens.css'), 'utf8'));
    // --k-ctl-radius is left to each theme: windows' own small keys read it with their own fallbacks.
    for (const t of [...SURFACE_TOKENS.filter((t) => t !== '--k-ctl-radius'), '--k-pop-pad', '--k-pop-row-radius', '--k-pop-scrim', '--k-scroll-inset']) {
      expect(css, t).toMatch(new RegExp(`${t}:\\s*[^;]+;`));
    }
  });
});

describe('scrollbars and sliders: one themed standard (Decision 81)', () => {
  const tokens = stripCss(readFileSync(R('styles/tokens.css'), 'utf8'));

  it('the scrollbar track stops before a window corner', () => {
    expect(tokens).toMatch(/\.mother-frame \*::-webkit-scrollbar-track\s*\{[^}]*margin:\s*var\(--k-scroll-inset/);
    expect(tokens).toMatch(/--k-scroll-inset:\s*max\(12px, calc\(var\(--k-mother-radius/);
  });

  it('no stylesheet gives a scroller a bar of its own (only the Terminal and hidden bars)', () => {
    const bad: string[] = [];
    for (const p of walk(R(''), /\.css$/)) {
      const r = rel(p);
      if (r === 'styles/tokens.css') continue;
      const css = stripCss(readFileSync(p, 'utf8'));
      for (const m of css.matchAll(/([^{}]*::-webkit-scrollbar[^{]*)\{([^}]*)\}/g)) {
        const [, sel, body] = m as unknown as [string, string, string];
        if (/display:\s*none|width:\s*0/.test(body) || /xterm|term-/.test(sel)) continue;
        bad.push(`${r}: ${sel.trim()}`);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('every range input shares one slider that follows the theme', () => {
    expect(tokens).toMatch(/input\[type="range"\]\s*\{[^}]*var\(--k-pop-ctl\)/);
    expect(tokens).toMatch(/input\[type="range"\]::-webkit-slider-thumb\s*\{[^}]*var\(--k-ctl-radius/);
    const launch = stripCss(readFileSync(R('styles/launch.css'), 'utf8'));
    expect(launch).not.toMatch(/\.st-range::-webkit-slider-thumb/);
  });
});
