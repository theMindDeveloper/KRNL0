// theme-engine.md F20–F24 — the four 2026 themes (owner, 2026-12-09: "four
// dark themes, be creative, no ugly gradients"). Each keeps the chrome quiet:
// no wash on the windows, no shadow, dark only, picked in Settings and by
// `krnl theme frame <id>`; plain dark grounds (owner: "just the dark background with the text").
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FRAME_STYLES } from '../../../src/shared/frameStyles';
import { MANIFESTS } from '../../../src/renderer/themes/manifests';
import { VISIBLE_DOCK_STYLES, isDarkOnly } from '../../../src/renderer/components/ChassisLayer/dockRegistry';
import { onAccent } from '../../../src/renderer/themes/accent';

const IDS = ['cinema', 'tonal', 'lagoon', 'studio', 'ink'] as const;
const css = readFileSync(join(process.cwd(), 'src/renderer/styles/themes-2026.css'), 'utf8');

describe('the 2026 themes', () => {
  it('are frame styles, offered in Settings, dark only', () => {
    for (const id of IDS) {
      expect(FRAME_STYLES.some((f) => f.id === id)).toBe(true);
      expect(VISIBLE_DOCK_STYLES).toContain(id);
      expect(isDarkOnly(id)).toBe(true);
    }
  });
  it('quiet chrome: no wash on the windows, no shadow except the Cinema edge, no code font in the UI', () => {
    for (const id of IDS) {
      const t = MANIFESTS[id].tokens.dark!;
      expect(t['--k-mother-wash']).toBe('none');
      if (id !== 'cinema') expect(t['--k-mother-shadow']).toBe('none');
      expect(t['--font-mono']).toBe(t['--font-sans']);
    }
  });
  it('plain dark grounds: no starfield or pictures behind the windows, nothing moves on its own', () => {
    expect(css).not.toMatch(/radial-gradient|background-image/);
    expect(css).not.toMatch(/animation\s*:/);
    expect(css).not.toMatch(/box-shadow:[^;]*\d+px \d+px [1-9]\d*px[^;]*rgba\([^)]*,\s*0\.[3-9]/);
  });
  it('text on an accent fill stays readable for any accent', () => {
    expect(onAccent('#f2c46d')).toBe('#0b0b0c');
    expect(onAccent('#0a3d91')).toBe('#ffffff');
  });
});
