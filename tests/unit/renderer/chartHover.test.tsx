// @vitest-environment jsdom
/**
 * Owner, 2026-12-13, on Health's and Analytics' charts: "extremely slow, not
 * following the cursor, about 1 second behind most of the time"; on their
 * stat cards: "the cursor does not change" and "you click, and there is like
 * 1 second until the animation actually activates".
 *
 * What was found and is guarded here (measured in the browser preview, not in
 * Electron; the full 1 s was not reproduced there):
 *  - a stray `}` in window-frame.css swallowed the `button.kw-stat` rule (its
 *    pointer cursor and press feedback): every stylesheet must balance;
 *  - a readout and hover marks held in React state: each cell re-rendered the
 *    whole chart and mounted/unmounted the readout, which makes Chromium
 *    re-check app-wide :has() rules over the page. Now pointing adds and
 *    removes no element (readout.tsx);
 *  - an opened card held in the window's state: Health rendered the whole
 *    window twice (mount, then a "shown" two frames later) and Analytics the
 *    chapter plus a 30 ms timer before the card began to grow. Now it grows
 *    in the frame of the click (OverLayer.tsx, kit.tsx CardSheet).
 * Analytics' own guards are in analytics.chapters.test.tsx (F34, F27).
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ChartPane, SleepBars, UsualChart, WeekMap } from '../../../src/renderer/components/nodes/HealthNode/V4Charts';
import { OverLayer } from '../../../src/renderer/components/nodes/HealthNode/OverLayer';
import { OverStore } from '../../../src/renderer/components/nodes/overStore';
import type { WeekGrid } from '../../../src/shared/health/meaning';
import { createRef } from 'react';

beforeAll(() => {
  global.ResizeObserver = class {
    private cb: ResizeObserverCallback;
    constructor(cb: ResizeObserverCallback) { this.cb = cb; }
    observe(el: Element) { this.cb([{ target: el, contentRect: { width: 480, height: 220 } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver); }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  // jsdom has no layout: the measured box (useElementSize reads client sizes) and the pointer's box
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 480 });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 220 });
});
afterEach(() => cleanup());

/** Every added or removed node under `root` while `fn` runs. */
function childListDuring(root: Node, fn: () => void): number {
  const mo = new MutationObserver(() => undefined);
  mo.observe(root, { childList: true, subtree: true });
  fn();
  const n = mo.takeRecords().filter((r) => r.type === 'childList').length;
  mo.disconnect();
  return n;
}
/** The readout as it shows (hidden parts do not count). */
const shown = (el: Element | null): string | null => (!el || el.hasAttribute('hidden') ? null : [...el.children].filter((c) => !c.hasAttribute('hidden')).map((c) => c.textContent ?? '').join(' ').trim());

const GRID: WeekGrid = { days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], hours: [8, 9, 10, 11, 12, 13], load: Array.from({ length: 7 }, (_, d) => [10, 30, null, 55, 80, d * 10]) } as unknown as WeekGrid;

describe('a stylesheet never loses a rule to a stray brace', () => {
  const root = join(__dirname, '../../../src/renderer');
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : n.endsWith('.css') ? [p] : []; });
  it('every renderer stylesheet balances its braces (a lone `}` drops the next rule)', () => {
    for (const f of walk(root)) {
      const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
      let depth = 0, line = 1;
      for (const ch of src) {
        if (ch === '\n') line++;
        if (ch === '{') depth++;
        if (ch === '}') { depth--; expect(depth, `${f}:${line} closes a brace that was never opened`).toBeGreaterThanOrEqual(0); }
      }
      expect(depth, `${f} leaves a brace open`).toBe(0);
    }
  });
  it('a clickable stat card shows the pointer', () => {
    const wf = readFileSync(join(root, 'styles/window-frame.css'), 'utf8');
    expect(wf).toMatch(/\nbutton\.kw-stat \{ cursor: pointer;/);
  });
});

describe('pointing at a Health chart: at once, nothing added or removed', () => {
  it('the week map moves its ring and writes the header readout without adding an element', () => {
    const { container } = render(<ChartPane className="hw-p-map" title={<b>When work is calmest</b>} aside={<span className="hw-ramp">calm</span>}>{(read) => <WeekMap grid={GRID} best={null} onRead={read} />}</ChartPane>);
    const head = container.querySelector('.hw-ph')!;
    const slot = container.querySelector('[data-testid="health-readout"]');
    expect(shown(slot)).toBeNull();
    const cells = [...container.querySelectorAll('.hw-cell')];
    const added = childListDuring(container, () => {
      for (const i of [0, 1, 7, 8, 20, 21, 40]) fireEvent.pointerEnter(cells[i]!);
    });
    expect(added).toBe(0);
    expect(shown(slot)).toMatch(/^Mon|^Tue|^Wed|^Thu|^Fri|^Sat|^Sun/);
    expect(head.hasAttribute('data-reading')).toBe(true);
    expect(container.querySelectorAll('.hw-cell.on')).toHaveLength(1);
    expect(container.querySelectorAll('.hw-dl.on')).toHaveLength(1);
    expect(container.querySelectorAll('.hw-hl.on')).toHaveLength(1);
    const leave = childListDuring(container, () => fireEvent.pointerLeave(container.querySelector('.hw-map')!));
    expect(leave).toBe(0);
    expect(shown(slot)).toBeNull();
    expect(head.hasAttribute('data-reading')).toBe(false);
    expect(container.querySelectorAll('.on')).toHaveLength(0);
  });

  it('a line chart snaps its always-mounted guide and dot by their attributes', () => {
    const usual = Array.from({ length: 19 }, (_, i) => ({ at: i * 5, lo: 10 + i, mid: 20 + i, hi: 30 + i }));
    const { container } = render(<ChartPane className="hw-p-small" title={<b>Through a session</b>}>{(read) => <UsualChart usual={usual as never} climbAt={45} onRead={read} />}</ChartPane>);
    const hit = container.querySelector('svg > rect:last-of-type')!;
    hit.getBoundingClientRect = () => ({ left: 0, top: 0, right: 480, bottom: 220, width: 480, height: 220, x: 0, y: 0, toJSON: () => ({}) });
    const spot = container.querySelector('.hw-spot')!;
    expect(spot.getAttribute('display')).toBe('none');
    const added = childListDuring(container, () => {
      for (const x of [20, 90, 160, 240, 300, 410]) fireEvent.pointerMove(hit, { clientX: x, clientY: 100 });
    });
    expect(added).toBe(0);
    expect(spot.hasAttribute('display')).toBe(false);
    expect(Number(spot.querySelector('line')!.getAttribute('x1'))).toBeGreaterThan(300);
    expect(container.querySelector('.hw-plot')!.hasAttribute('data-spot')).toBe(true);
    expect(shown(container.querySelector('[data-testid="health-readout"]'))).toMatch(/min/);
    // leaving hides the whole group by display (a `visibility="visible"` child would still paint)
    fireEvent.pointerLeave(hit);
    expect(spot.getAttribute('display')).toBe('none');
    expect([...spot.querySelectorAll('*')].some((c) => c.getAttribute('visibility') === 'visible')).toBe(false);
  });

  it('the sleep bars dim the others by an attribute, not by re-rendering', () => {
    const buckets = [{ label: 'under 6 h', load: 60, days: 4 }, { label: '6 to 7 h', load: 40, days: 6 }, { label: '7 h or more', load: null, days: 1 }];
    const { container } = render(<ChartPane className="hw-p-small" title={<b>Sleep</b>}>{(read) => <SleepBars buckets={buckets as never} onRead={read} />}</ChartPane>);
    const bars = [...container.querySelectorAll('.hw-sbar')];
    const added = childListDuring(container, () => { fireEvent.pointerEnter(bars[0]!); fireEvent.pointerEnter(bars[1]!); });
    expect(added).toBe(0);
    expect(container.querySelector('.hw-plot')!.hasAttribute('data-spot')).toBe(true);
    expect(bars.map((b) => b.classList.contains('on'))).toEqual([false, true, false]);
  });

  it('no readout fades in and nothing trails the pointer (health.css, analytics.css)', () => {
    const hw = readFileSync(join(__dirname, '../../../src/renderer/components/nodes/HealthNode/health.css'), 'utf8');
    const an = readFileSync(join(__dirname, '../../../src/renderer/components/nodes/AnalyticsNode/analytics.css'), 'utf8');
    for (const [sel, css] of [['.hw-ph > .hw-read', hw], ['.hw-sbar', hw], ['.an-read', an]] as const) {
      const rule = new RegExp(`(^|\\n)${sel.replace(/[.>]/g, (c) => `\\${c}`)} \\{([^}]*)\\}`).exec(css);
      expect(rule, sel).toBeTruthy();
      expect(rule![2], sel).not.toMatch(/animation|transition/);
    }
  });
});

describe('an opened card grows in the frame of the click', () => {
  it('OverLayer: the open class is on as soon as the card mounts, with no timer or second render', () => {
    const store = new OverStore<{ id: string }>();
    const overRef = createRef<HTMLElement>();
    const renders: string[] = [];
    const { container } = render(<OverLayer store={store} overRef={overRef} openFrom={{ current: null }} onClose={() => store.set(null)}
      render={(o) => { renders.push(o.id); return <section ref={overRef} className="hw-xo" data-testid="over">{o.id}</section>; }} />);
    expect(container.querySelector('[data-testid="over"]')).toBeNull();
    act(() => store.set({ id: 'ready' }));
    const el = container.querySelector('[data-testid="over"]')!;
    expect(el.classList.contains('open')).toBe(true);
    expect(renders).toEqual(['ready']); // one render: no "shown" round trip
  });

  it('the Health window keeps no open-card state of its own (opening must not re-render its charts)', () => {
    const src = readFileSync(join(__dirname, '../../../src/renderer/components/nodes/HealthNode/index.tsx'), 'utf8');
    expect(src).not.toMatch(/useState<[^>]*shown/);
    expect(src).not.toMatch(/requestAnimationFrame\(\(\) => \{ raf2 = requestAnimationFrame/);
    expect(src).toMatch(/<OverLayer /);
  });
});
