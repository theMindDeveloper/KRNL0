// Analytics and Health: one layout standard (owner, 2026-12-12: "fix the gap or padding, it's
// different from analytics"; "the outline is clipping to the edge"; "in settings you still see the
// overview and can click it"; "a huge gap in health settings"; "the switch is harsh, the layout is
// changing"; "two similar colours, one with black and the other with white text").
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CARD_PALETTE, distinctFills, paletteOf } from '../../../src/renderer/components/nodes/cardPalette';

const root = join(__dirname, '../../../src/renderer');
const read = (p: string): string => readFileSync(join(root, p), 'utf8');
const frame = read('styles/window-frame.css');
const anCss = read('components/nodes/AnalyticsNode/analytics.css');
const hwCss = read('components/nodes/HealthNode/health.css');
const anTsx = read('components/nodes/AnalyticsNode/index.tsx');
const anKit = read('components/nodes/AnalyticsNode/kit.tsx');
const anSet = read('components/nodes/AnalyticsNode/AnalyticsSettings.tsx');
const anCh = read('components/nodes/AnalyticsNode/Chapters.tsx');
const hwTsx = read('components/nodes/HealthNode/index.tsx');
const hwCoach = read('components/nodes/HealthNode/CoachParts.tsx');

describe('the card palette: no colour twice in a row', () => {
  it('reads the windows’ names for palette colours', () => {
    expect(paletteOf('var(--card-violet)')).toBe('violet');
    expect(paletteOf('var(--an-card-break)')).toBe('cyan');
    expect(paletteOf('var(--hw-c-peri)')).toBe('violet');
    expect(paletteOf('#7c5cff')).toBeNull();
    expect(paletteOf('var(--paper-3)')).toBeNull();
  });

  it('keeps distinct palette fills and gives a repeat or a foreign colour the first free one', () => {
    // Habits before: the habit's own violet beside Check-ins' violet
    expect(distinctFills(['#7c5cff', 'var(--an-card-habits)', 'var(--an-card-break)', 'var(--an-card-sessions)']))
      .toEqual(['var(--card-lime)', 'var(--card-violet)', 'var(--card-cyan)', 'var(--card-cream)']);
    // Coach before: sand and peri were both violet
    expect(distinctFills(['var(--hw-c-lime)', 'var(--hw-c-teal)', 'var(--hw-c-sand)', 'var(--hw-c-peri)']))
      .toEqual(['var(--card-lime)', 'var(--card-cyan)', 'var(--card-violet)', 'var(--card-coral)']);
    const many = distinctFills(Array.from({ length: CARD_PALETTE.length }, () => 'var(--card-lime)'));
    expect(new Set(many).size).toBe(CARD_PALETTE.length);
  });

  it('every card slot keeps one colour in every section of both windows (a switch changes words, not colours)', () => {
    expect(anKit).toContain('const fills = slotFills(cards.length);');
    expect(hwTsx).toContain('const fills = slotFills(cards.length);');
    expect(anCh).not.toMatch(/fill: (top \? top\.color|tagColor\(|longest \? longest\.h\.color)/);
    expect(anCh).not.toContain('swatch');
    expect(hwCoach).not.toMatch(/card\('var\(--hw-c-(sand|peri)\)'/);
  });
});

describe('one card standard', () => {
  it('both windows draw their cards with window-frame.css .kw-stat only', () => {
    // owner, 2026-12-12: corners concentric with the window (30px - 14px inset = 16px), even padding
    // KRNL0's own card: the number set narrow and heavy in Roboto Flex, its units small beside it
    expect(frame).toMatch(/\.kw-stat \{ container: kwstat \/ inline-size; position: relative;[^}]*border-radius: 16px;[^}]*display: grid;/);
    expect(frame).toMatch(/\.kw-stat__v \{[^}]*font-stretch: 30%;[^}]*font-variation-settings: 'wdth' 30/);
    expect(read('components/nodes/StatValue.tsx')).toContain("import '@fontsource-variable/roboto-flex/wdth.css';");
    // the icon stands large in the top right corner; the note sits under it, so no card keeps an empty line
    expect(frame).toMatch(/\.kw-stat__ic \{ grid-area: 1 \/ 2 \/ 3 \/ 3; align-self: start; width: var\(--ic\);/);
    expect(frame).toContain('grid-template-columns: minmax(0, 1fr) fit-content(32px);');
    expect(frame).toMatch(/\.kw-stat__c \{ position: absolute; right: 14px; bottom: 12px;/);
    expect(anKit).toContain('{!compact && (c.change || c.note) && <span className="kw-stat__c">');
    expect(hwTsx).toContain('{c.pic ? <span className="kw-stat__c">{c.pic}</span> : null}');
    expect(anKit).toContain('className="an-cards kw-stats"');
    expect(hwTsx).toContain('className="hw-cards kw-stats"');
    expect(hwCoach).toContain('className="hw-cards kw-stats"');
    // no second copy of the numbers to drift
    expect(anCss).not.toMatch(/^\.an-card \{/m);
    expect(anCss).not.toMatch(/^\.an-tabs button/m);
    expect(hwCss).not.toMatch(/^\.hw-card4 \{/m);
    expect(hwCss).not.toMatch(/^\.hw-cards \{ display: grid/m);
  });

  it('a picked card has one clean ring in the body’s inset; focus rings sit inside', () => {
    expect(frame).toContain(".kw-stat[aria-pressed='true'] { outline: 2px solid var(--k-an-ink, var(--ink)); outline-offset: 2px; }");
    expect(frame).toContain('.kw-stat:focus-visible { outline: 2px solid currentColor; outline-offset: -5px; }');
    expect(hwCss).not.toMatch(/\.hw-ctab\[aria-pressed="true"\] \{ box-shadow/);
  });

  it('the body under the tabs has one inset, and Analytics’ scrollbar never narrows its cards', () => {
    expect(frame).toContain('.kw-pad { padding: 12px 14px; box-sizing: border-box; }');
    expect(anTsx).toContain('<div className="kw-pad"');
    expect(hwCss).toMatch(/\.hw-body \{ flex: 1; min-height: 0; padding: 12px 14px;/);
    expect(anCss).toContain('.an-chapter { scrollbar-gutter: stable; margin-right: -10px; }');
  });
});

describe('settings', () => {
  it('the sheet comes over the tabs and the body; the header’s time fades in its place, never reflows', () => {
    expect(frame).toContain('.kw-under > .kw-sheet { position: absolute; inset: 0; z-index: 10; }');
    expect(frame).toMatch(/\.kw-away\[data-away\] \{ --m-fade: 0; visibility: hidden;/);
    expect(anTsx).toContain('<span className="kw-views kw-away nodrag" role="group" aria-label="Range" data-testid="analytics-range-switch" data-away={settingsOpen || undefined}');
    expect(anTsx).toContain('<div className="kw-under">');
    expect(hwTsx).toContain('<div className="kw-under">');
  });

  it('one sheet with a foot pinned to the bottom', () => {
    expect(frame).toMatch(/\.kw-sheet__foot \{ position: sticky; bottom: 0;[^}]*margin: auto -14px 0;/);
    expect(anSet).toContain('className="an-set kw-sheet nodrag"');
    expect(anSet).toContain('<div className="an-set__foot kw-sheet__foot">');
    expect(hwTsx).toContain('className="hw-setsheet kw-sheet nodrag"');
    expect(hwTsx).toContain('<div className="kw-sheet__foot hw-setfoot">');
    // the watch takes the height the rows leave, or stands beside them: never a hole
    expect(hwTsx).toContain("grid.dataset['layout'] = room - rows - 12 >= 100 ? 'stack' : sheet.clientWidth >= 560 ? 'side' : 'scroll';");
  });
});

describe('switching sections', () => {
  it('a switch has no animation at all (owner: "at best no animation"); tabs keep one weight', () => {
    expect(frame).not.toMatch(/\.kw-sec[^{]*\{[^}]*animation/);
    expect(frame).not.toMatch(/\.kw-tabs\[data-pill\]::before/);
    expect(frame).not.toMatch(/\.kw-tabs button\[aria-selected='true'\] \{[^}]*font-weight/);
  });

  it('both windows mark their section and its direction', () => {
    expect(anCh).toContain('<section className="an-chapter kw-sec"');
    expect(anTsx).toContain('data-sec-dir={secDir}');
    expect(hwTsx).toContain('data-sec-dir={secDir}');
    for (const v of ['now', 'idle', 'today', 'pat']) expect(hwTsx).toMatch(new RegExp(`key="${v}" className="hw-body hw-v-\\w+ kw-pad kw-sec"`));
  });

  it('Health starts every view with its card row; Now’s strip sits under it', () => {
    expect(hwCss).toContain(".hw-root :is(.hw-v-now, .hw-v-idle) { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto minmax(0, 1fr) auto; grid-template-areas: 'cards' 'strip' 'main' 'foot'; }");
    expect(hwTsx).not.toMatch(/rangeRow = strip\(/);
  });
});

describe('panels on both windows', () => {
  it('Analytics’ picture sits in the same grey panel as Health’s, one head standard', () => {
    expect(frame).toContain('.kw-panel, .hw-root :is(.hw-pan, .hw-idea, .hw-cb, .hw-coach) { background: var(--paper-2); border-radius: 16px; }');
    expect(anCh).toContain('<div className="an-panel kw-panel">');
    expect(frame).toContain(':is(.an-panel > .an-head, .hw-root .hw-pan > .hw-ph) { height: 40px; min-height: 40px; gap: 10px; }');
    expect(hwCss).not.toMatch(/background: transparent; border-radius: 0;/);
  });

  it('the Coach view scrolls as one page, never a list in a small window of its own', () => {
    expect(hwCss).toContain('.hw-root .hw-v-coach .hw-clist { overflow: visible; min-height: max-content; }');
    expect(hwCss).toContain('.hw-root .hw-v-coach > :not(.kw-stats) { min-height: max-content; }');
  });

  it('the week map names every other day when its rows are short', () => {
    expect(hwCss).toMatch(/@container hwmap \(height < 150px\) \{[\s\S]*?:nth-child\(3\), :nth-child\(5\), :nth-child\(7\)\) > \.hw-dl \{ visibility: hidden; \}/);
  });
});

describe('motion budgets (plans/001-005)', () => {
  it('a card opens in 220 ms and closes in 150 ms, with no ease-in', () => {
    expect(anCss).toContain('transition: clip-path 220ms cubic-bezier(0.32, 0.72, 0, 1), --m-fade 100ms linear; }');
    expect(hwCss).toContain('.hw-xo.open { clip-path: inset(0 round 14px); --m-fade: 1; transition: clip-path 220ms cubic-bezier(0.32, 0.72, 0, 1), --m-fade 100ms linear; }');
    expect(anKit).toContain('export const SHEET_MS = 220;');
    for (const css of [anCss, hwCss, frame]) expect(css).not.toMatch(/ease-in[^-]/);
  });

  it('the pill moves on the press; the settings slide away when they close', () => {
    expect(anTsx).toContain('movePill(e.currentTarget); cmd(\'analytics.setChapter\'');
    expect(hwTsx).toContain('movePill(e.currentTarget); switchView(v);');
    expect(frame).toContain(".kw-sheet[data-leaving] { animation: k-sheet-out 100ms cubic-bezier(0.23, 1, 0.32, 1) forwards; pointer-events: none; }");
  });

  it('a chart knows its size before the first paint, so it never pops in after the slide', () => {
    expect(read('analytics/useElementSize.ts')).toMatch(/useLayoutEffect\(\(\) => \{\s*const el = ref\.current;\s*if \(!el \|\| el\.clientWidth === 0\) return;/);
  });
});

describe('settings close without a flicker', () => {
  it('the sheet turns to leaving in the same render it closes in (never unmounts for a frame)', () => {
    const sm = read('components/nodes/sectionMotion.ts');
    expect(sm).toMatch(/if \(prev !== open\) \{\s*setPrev\(open\);\s*setLeaving\(prev && !open/);
  });
});

describe('no latency on a switch', () => {
  it('both windows show their own choices at once and let the board catch up after the frame', () => {
    const q = read('components/nodes/quickState.ts');
    expect(q).toContain('const r = previewCommand({ ...n, state: shownRef.current } as Node, cmd, args);');
    expect(q).toContain('requestAnimationFrame(() => { window.setTimeout(() => onCommand(cmd, args), 0); });');
    expect(anTsx).toContain('const [quick, cmd] = useQuickNode(node as never, onCommand as never);');
    expect(hwTsx).toContain("const set = useCallback((patch: Partial<HealthNodeState>) => cmd('health.set', patch as Record<string, unknown>), [cmd]);");
  });
});

describe('the icon stays in the top right corner', () => {
  it('no narrow rule moves it; four across stay at the old sizes; a long label word breaks with a hyphen; short windows compact them', () => {
    expect(frame).not.toMatch(/\.kw-stat > \.kw-stat__ic \{ grid-area: 3 \/ 2;/);
    expect(anTsx).toContain('cardsTwo: rootSize.width > 0 && rootSize.width < 470,');
    expect(read('components/nodes/StatValue.tsx')).toContain('export function statLabel(label: string): string {');
    expect(frame).toContain(":is(.an-seg, .hw-root .hw-sw, .hw-root .hw-psw) { display: inline-flex; flex-shrink: 0; gap: 0; padding: 2px; border-radius: 999px;");
    expect(frame).toMatch(/@container anw \(height < 470px\) \{ \.kw-stat \{ --ic: min\(24px, 20cqi\);/);
  });
});

describe('one way out of the settings', () => {
  it('the header gear turns into a green check; the sheet has no second Done (a phone keeps one)', () => {
    expect(frame).toContain('html .kw-head .kw-btn.kw-gear[data-on] { background: var(--acid); color: var(--ink-on-bright);');
    expect(hwTsx).not.toContain('health-settings-done');
    expect(anSet).toContain('{done && <button type="button" data-testid="analytics-settings-done"');
    expect(anTsx).toContain('done={!!phoneTop}');
  });
  it('a switch in a panel head sits as far from the side as from the top', () => {
    expect(frame).toContain('.hw-root .hw-pan > .hw-ph:has(> :first-child:is(.hw-psw, .hw-sw)) { padding-left: 7px; }');
    expect(frame).toContain('.an-panel > .an-head:has(> .an-seg:last-child) { margin-right: -7px; }');
  });
});
