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

  it('the layout standard (owner, 2026-12-12): the time in the header, the views as worded tabs under it (icons in a narrow window, F91), the live dot beside Now', () => {
    expect(tsx).toContain('<div className="kw-range kw-toolbar hw-toolbar">');
    expect(tsx).toContain('<div ref={tabsRef} className="kw-tabs nodrag" role="tablist" aria-label="Views" data-testid="health-views">');
    expect(tsx).toMatch(/aria-label=\{v === 'now' && liveIn \? `\$\{label\}, a session is running` : label\}/);
    expect(tsx).toMatch(/<span className="hw-livedot" aria-hidden \/> : null\}<span className="hw-tab-ic"[^\n]*<span className="hw-tab-w">\{label\}/);
    // owner, 2026-12-12: the header is the same in every view; a view's own time (Today's day,
    // Patterns' range) sits at the right of the tabs row; in the settings the sync fades in its place
    expect(tsx).toMatch(/view === 'today' && !unavailable && !plain \? <span className="kw-tctl"><DateNav/);
    expect(tsx).toMatch(/view === 'patterns' && !unavailable && !plain \? <span className="kw-tctl"><span className="kw-views nodrag" role="group" aria-label="Range"/);
    expect(tsx).toContain("className=\"hw-synctext kw-away\" aria-live=\"polite\" data-away={overlay === 'device' || undefined}");
    expect(tsx).not.toMatch(/\+\{?\w*\}? more|`\+\$\{/);
  });
});
