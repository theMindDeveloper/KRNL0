/**
 * Owner, 2026-12-12: in a narrow Health window the header's view switch was an
 * empty pill holding only the live dot, and the sync button was gone. At
 * every width down to the frame's minimum (240 px) the four views stay
 * reachable and readable (their names, or their icons with the name in the
 * tooltip and label), the live dot sits beside the view, and the sync and
 * settings buttons stay. jsdom has no container queries, so this reads the
 * rules and the markup; the widths were measured in the preview (780 to 240).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { MIN_WINDOW } from '../../../src/renderer/components/Station/minSize';

const DIR = join(__dirname, '../../../src/renderer/components/nodes/HealthNode');
const css = readFileSync(join(DIR, 'health.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tsx = readFileSync(join(DIR, 'index.tsx'), 'utf8');

describe('the Health header at every width', () => {
  it('no rule hides the views, a view button, the sync button or the settings button', () => {
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sel = m[1]!, body = m[2]!;
      if (!/display\s*:\s*none/.test(body)) continue;
      expect(sel, sel).not.toMatch(/\.hw-syncbtn|\.kw-views\s*(>\s*)?button\s*($|,)|\.kw-views\s*$|health-device/);
    }
  });

  it('a narrow window swaps each name for its icon (never neither); the buttons never shrink', () => {
    expect(css).toMatch(/\.hw-head \.kw-views > button \{ flex: none;/);
    const narrow = /@container hw \(max-width: (\d+)px\) \{([^@]*?\.hw-vt \{ display: none; \}[^@]*?)\n\}/.exec(css);
    expect(narrow, 'the narrow rule').not.toBeNull();
    expect(narrow![2]).toMatch(/> \.hw-i \{ display: block; \}/);
    expect(Number(narrow![1])).toBeGreaterThan(MIN_WINDOW.width);
  });

  it('each of the four views has its icon, its name, a tooltip and a label; the live dot sits beside it', () => {
    expect(tsx).toMatch(/VIEW_ICON: Record<HealthView, HealthIconName> = \{ now: '\w+', today: '\w+', patterns: '\w+', coach: '\w+' \}/);
    expect(tsx).toMatch(/aria-label=\{v === 'now' && liveIn \? `\$\{label\}, a session is running` : label\} title=\{label\}/);
    expect(tsx).toMatch(/<span className="hw-livedot" aria-hidden \/> : null\}<HIcon name=\{VIEW_ICON\[v\]\} size=\{14\} \/><span className="hw-vt">\{label\}<\/span>/);
    expect(tsx).not.toMatch(/\+\{?\w*\}? more|`\+\$\{/);
  });
});
