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

const IDS = ['tonal', 'cinema'] as const;
const css = readFileSync(join(process.cwd(), 'src/renderer/styles/themes-2026.css'), 'utf8');
const tokensCss = readFileSync(join(process.cwd(), 'src/renderer/styles/tokens.css'), 'utf8');

describe('the 2026 themes', () => {
  it('are frame styles, offered in Settings, dark only; Tonal is the default', () => {
    for (const id of IDS) {
      expect(FRAME_STYLES.some((f) => f.id === id)).toBe(true);
      expect(VISIBLE_DOCK_STYLES).toContain(id);
      expect(isDarkOnly(id)).toBe(true);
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
    for (const id of IDS) {
      const t = MANIFESTS[id].tokens.dark!;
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
