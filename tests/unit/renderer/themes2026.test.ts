// theme-engine.md F20–F27 — the 2026 themes (owner, 2026-12-09): Tonal, the
// default, and Cinema. Each is a whole look, the accent is yours, and your
// colours (tasks, events, habits, tags) never change with the theme.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FRAME_STYLES } from '../../../src/shared/frameStyles';
import { MANIFESTS } from '../../../src/renderer/themes/manifests';
import { DEFAULT_DOCK_STYLE, VISIBLE_DOCK_STYLES, isDarkOnly } from '../../../src/renderer/components/ChassisLayer/dockRegistry';
import { onAccent } from '../../../src/renderer/themes/accent';
import { fixedTagColor } from '../../../src/shared/tags/classify';
import { nextColor } from '../../../src/renderer/components/nodes/HabitNode/commands';
import { SURFACE_TOKENS } from '../../../src/renderer/components/ui/surface';

const IDS = ['tonal', 'cinema'] as const;
const css = readFileSync(join(process.cwd(), 'src/renderer/styles/themes-2026.css'), 'utf8');
const tokensCss = readFileSync(join(process.cwd(), 'src/renderer/styles/tokens.css'), 'utf8');

describe('the 2026 themes', () => {
  it('are frame styles, offered in Settings, in light and dark; Tonal is the default', () => {
    for (const id of IDS) {
      expect(FRAME_STYLES.some((f) => f.id === id)).toBe(true);
      expect(VISIBLE_DOCK_STYLES).toContain(id);
      expect(isDarkOnly(id)).toBe(false);
      expect(MANIFESTS[id].tokens.light).toBeDefined();
      expect(MANIFESTS[id].tokens.dark).toBeDefined();
    }
    expect(DEFAULT_DOCK_STYLE).toBe('tonal');
  });
  it('Lagoon, Studio and Ink are gone (a saved one opens as the default)', () => {
    for (const id of ['lagoon', 'studio', 'ink']) {
      expect(FRAME_STYLES.some((f) => f.id === id)).toBe(false);
      expect(css).not.toContain(`data-dock="${id}"`);
    }
  });
  it('quiet chrome: no wash on the windows, no code font in the UI', () => {
    for (const id of IDS) for (const mode of ['light', 'dark'] as const) {
      const t = MANIFESTS[id].tokens[mode]!;
      expect(t['--k-mother-wash']).toBe('none');
      expect(t['--font-mono']).toBe(t['--font-sans']);
    }
  });
  it('no colour of their own: the accent starts as KRNL0 green and yours wins', () => {
    for (const id of IDS) expect(MANIFESTS[id].tokens.dark!['--acid']).toBe('#c9f158');
  });
  it('plain dark grounds: no pictures behind the windows, nothing moves on its own', () => {
    expect(css).not.toMatch(/radial-gradient|background-image/);
    expect(css).not.toMatch(/animation\s*:/);
  });
  it('blocks are drawn from their own colour, so a theme never recolours them', () => {
    expect(css).toMatch(/\.cal-event[^{]*\{[^}]*var\(--tone\)/);
    expect(css).toMatch(/\.cal-block[^{]*\{[^}]*var\(--tone\)/);
  });
  it('text on an accent fill stays readable for any accent', () => {
    expect(onAccent('#f2c46d')).toBe('#0b0b0c');
    expect(onAccent('#0a3d91')).toBe('#ffffff');
  });
});

describe('colours you pick stay the same in every theme', () => {
  it('every pickable colour has a fixed token no theme sets', () => {
    for (const c of ['acid', 'moss', 'teal', 'cyan', 'lilac', 'plum', 'rose', 'rust', 'amber', 'spine', 'sand', 'ink']) {
      expect(tokensCss).toContain(`--pick-${c}:`);
    }
    for (const m of Object.values(MANIFESTS)) {
      for (const mode of ['light', 'dark'] as const) {
        for (const k of Object.keys(m.tokens[mode] ?? {})) expect(k.startsWith('--pick-')).toBe(false);
      }
    }
  });
  it('a tag saved with a theme colour reads the fixed one', () => {
    expect(fixedTagColor('var(--rust)')).toBe('var(--pick-rust)');
    expect(fixedTagColor('var(--acid)')).toBe('var(--pick-acid)');
    expect(fixedTagColor('#8a7bff')).toBe('#8a7bff');
    expect(fixedTagColor('var(--k-an-warm, #ff8e64)')).toBe('#ff8e64');
  });
  it('a new event takes the colour used least, so a calendar is not all one colour', () => {
    expect(nextColor([])).toBe('acid');
    expect(nextColor([{ color: 'acid' }])).toBe('lilac');
    expect(nextColor([{ color: 'acid' }, { color: 'lilac' }])).toBe('amber');
    expect(nextColor([{ color: 'acid', archived: true }])).toBe('acid');
  });
});

describe('light and dark, nothing fixed to one mode (owner, 2026-12-09: "white on white")', () => {
  it('the theme stylesheet uses tokens for its colours, not fixed greys', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
  it('every token the stylesheet reads exists in both modes', () => {
    // Each rule names the theme(s) it is for; a token it reads must exist in that theme's light and dark.
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}');
    for (const rule of rules) {
      const ids = IDS.filter((id) => rule.includes(`data-dock="${id}"`));
      for (const m of rule.matchAll(/var\((--k-[a-z0-9-]+)\)/g)) {
        for (const id of ids) for (const mode of ['light', 'dark'] as const) {
          expect(MANIFESTS[id].tokens[mode]![m[1] as `--${string}`], `${id} ${mode} ${m[1]}`).toBeDefined();
        }
      }
    }
  });
  it('the time-now label has its own text colour in each mode', () => {
    for (const id of IDS) for (const mode of ['light', 'dark'] as const) expect(MANIFESTS[id].tokens[mode]!['--k-now-ink']).toBeDefined();
  });
  it('Cinema is shown as Digital, every corner square', () => {
    expect(FRAME_STYLES.find((f) => f.id === 'cinema')!.label).toBe('Digital');
    expect(css).toMatch(/data-dock="cinema"\][^{]*\.mother-frame,[^{]*\{ border-radius: 0 !important/);
  });
  it('each theme has its own Timer', () => {
    expect(MANIFESTS.tonal.components.pomo.digits).toBe('pill');
    expect(MANIFESTS.cinema.components.pomo.digits).toBe('segments');
  });
});
describe('popups follow the theme through one contract (ui/surface.ts; owner: "make it clean and SOLID")', () => {
  it('each 2026 theme sets every surface token in light and dark', () => {
    for (const id of IDS) for (const mode of ['light', 'dark'] as const) {
      for (const k of SURFACE_TOKENS) expect(MANIFESTS[id].tokens[mode]![k], `  `).toBeDefined();
    }
  });
  it('the shared card, menu and pickers read the contract, not fixed colours, corners or shadows', () => {
    for (const file of ['ui/addCard.tsx', 'ui/Popover.tsx', 'ui/DuePicker.tsx', 'ui/RemindPicker.tsx', 'ui/TaskInfoPopup.tsx', 'nodes/CalendarNode/TaskPopup.tsx', 'nodes/HabitNode/HabitPopovers.tsx']) {
      const src = readFileSync(join(process.cwd(), 'src/renderer/components', file), 'utf8');
      expect(src, file).toMatch(/floatingSurface\(/);
      expect(src, file).not.toMatch(/boxShadow: '0 1\d+px \d+px rgba\(0,\s*0,\s*0/);
    }
  });
});