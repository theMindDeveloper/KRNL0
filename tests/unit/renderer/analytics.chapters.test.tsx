// @vitest-environment jsdom
/**
 * Decision 78 — Analytics in five chapters (analytics-window F23–F31).
 * Solid stat cards, one picture per chapter, the day lines behind them,
 * the new commands, nothing hidden, Easy drops Time and Plans.
 */
import { describe, it, expect, afterEach, vi, beforeAll } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, cleanup, fireEvent, act, createEvent } from '@testing-library/react';
import { useBoardStore } from '../../../src/renderer/store/boardStore';
import { AnalyticsNode } from '../../../src/renderer/components/nodes/AnalyticsNode';
import { CHAPTERS } from '../../../src/renderer/components/nodes/AnalyticsNode/guide';
import { defaultAnalyticsState, type AnalyticsState } from '../../../src/renderer/components/nodes/AnalyticsNode/types';
import {
  analyticsSetChapter, analyticsSetChapterView, analyticsSetCompare, analyticsSetEmphasis, analyticsSetOffset, analyticsSetRangeDays, analyticsSetView,
} from '../../../src/renderer/components/nodes/AnalyticsNode/commands';
import { dayLines, hourWindow, median, runs, weekBoard } from '../../../src/renderer/analytics/days';
import { buildAnalytics } from '../../../src/renderer/analytics/engine';
import { registerBuiltinSources } from '../../../src/renderer/analytics/sources';
import { computeTagBreakdown } from '../../../src/renderer/analytics/tags';
import type { Board } from '../../../src/shared/types';

// Charts draw at their measured size: give every measured box a real one.
beforeAll(() => {
  global.ResizeObserver = class {
    private cb: ResizeObserverCallback;
    constructor(cb: ResizeObserverCallback) { this.cb = cb; }
    observe(el: Element) { this.cb([{ target: el, contentRect: { width: 512, height: 420 } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver); }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  registerBuiltinSources();
});

const at = (daysAgo: number, hour: number, min = 0): Date => { const d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(hour, min, 0, 0); return d; };
const ymd = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const HABITS = ['Read', 'Spanish', 'Meditate', 'No sugar', 'Journal', 'Run', 'Stretch'];

function board(opts: { empty?: boolean; easy?: boolean; hiddenCards?: string[]; state?: Partial<AnalyticsState> } = {}): Board {
  const history = opts.empty ? [] : Array.from({ length: 21 }, (_, i) => {
    const end = at(i + 1, 10 + (i % 3));
    return { id: `s${i}`, startedAt: new Date(end.getTime() - 50 * 60_000).toISOString(), endedAt: end.toISOString(), durationMin: 50, completed: true, kind: 'work', taskId: `t${i % 3}` };
  });
  const habits = [
    ...HABITS.map((name, h) => ({ id: `h${h}`, name, createdAt: at(60, 9).toISOString(), archived: false, color: 'acid', log: opts.empty ? [] : Array.from({ length: 12 - h }, (_, k) => ymd(at(k + 1, 9))) })),
    { id: 'h-floss', name: 'Floss', createdAt: at(60, 9).toISOString(), archived: false, color: 'acid', log: [] },
    { id: 'h-old', name: 'Old habit', createdAt: at(90, 9).toISOString(), archived: true, color: 'acid', log: [] },
  ];
  const completions = opts.empty ? [] : Array.from({ length: 12 }, (_, i) => ({ taskId: `t${i}`, text: `Task ${i}`, plannedMin: 30, completedAt: at(i + 1, 15).toISOString() }));
  return {
    version: 1, schemaVersion: 2, savedAt: new Date().toISOString(), layoutMode: 'station',
    viewport: { x: 0, y: 0, zoom: 1 }, edges: [], completions,
    ...(opts.easy ? { uiMode: 'easy' } : {}),
    nodes: [
      { id: 'mother-pomo', kind: 'pomo', position: { x: 0, y: 0 }, isMother: true, state: { history }, config: {} },
      { id: 'mother-habit', kind: 'habit', position: { x: 0, y: 0 }, isMother: true, state: { habits }, config: {} },
      ...[0, 1, 2].map((i) => ({ id: `t${i}`, kind: 'todo.task', position: { x: 0, y: 0 }, state: { text: `Task ${i}` }, config: {} })),
      { id: 'mother-analytics', kind: 'analytics', position: { x: 0, y: 0 }, isMother: true, state: { view: 'overview', rangeDays: 30, metric: 'focusMin', hiddenCards: opts.hiddenCards ?? [], ...(opts.state ?? {}) }, config: {} },
    ],
  } as unknown as Board;
}

function show(b: Board) {
  useBoardStore.setState({ board: b });
  const node = b.nodes.find((n) => n.id === 'mother-analytics')!;
  const onCommand = vi.fn();
  render(<AnalyticsNode {...({ node, onCommand } as unknown as React.ComponentProps<typeof AnalyticsNode>)} />);
  return { onCommand };
}
afterEach(() => { cleanup(); useBoardStore.setState({ board: null }); });

describe('F23 — five chapters as worded tabs', () => {
  it('shows the five chapters and switches with a command', () => {
    const { onCommand } = show(board());
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(CHAPTERS.map((c) => c.label));
    expect(screen.getByTestId('analytics-chapter-overview').getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByTestId('analytics-chapter-rhythm'));
    expect(onCommand).toHaveBeenCalledWith('analytics.setChapter', { chapter: 'rhythm' });
  });
  it('an older view name opens its chapter', () => {
    show(board({ state: { view: 'estimates' } }));
    expect(screen.getByTestId('analytics-plans')).toBeTruthy();
  });
  it('Easy mode drops Time and Plans', () => {
    useBoardStore.setState({ board: board({ easy: true }) });
    show(board({ easy: true, state: { chapter: 'plans' } }));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Overview', 'Rhythm', 'Habits']);
    expect(screen.getByTestId('analytics-overview')).toBeTruthy();
  });
});

describe('F24 — solid stat cards', () => {
  it('the Overview opens with Focus, Tasks done, Check-ins and Sessions, each in its slot colour', () => {
    show(board());
    // 21 spans of 50 minutes, all inside the last 30 days; 12 tasks; 21 sessions.
    expect(screen.getByTestId('analytics-card-focus').textContent).toContain('17h 30m');
    expect(screen.getByTestId('analytics-card-tasks').textContent).toContain('12');
    expect(screen.getByTestId('analytics-card-sessions').textContent).toContain('21');
    expect(screen.getByTestId('analytics-card-focus').getAttribute('style')).toContain('var(--card-lime)'); // the KRNL0 palette (cardPalette.ts)
    expect(screen.getByTestId('analytics-card-tasks').getAttribute('style')).toContain('var(--card-cyan)');
    expect(screen.getByTestId('analytics-card-habits').getAttribute('style')).toContain('var(--card-coral)');
    expect(screen.getByTestId('analytics-card-sessions').getAttribute('style')).toContain('var(--card-violet)');
  });
  it('a change carries an arrow; a plain note does not', () => {
    show(board({ state: { chapter: 'rhythm' } }));
    expect(screen.getByTestId('analytics-card-no-focus').querySelector('.kw-stat__c svg')).toBeNull();
  });
});

describe('F25 — Overview: every day a column of light', () => {
  it('draws the days and the fact row; an empty board says how to start', () => {
    show(board());
    expect(screen.getByTestId('analytics-day-columns')).toBeTruthy();
    expect(screen.getByTestId('analytics-facts').textContent).toContain('Best day');
    cleanup();
    show(board({ empty: true }));
    expect(screen.getByTestId('analytics-summary-hint').textContent).toContain('Start the Timer');
  });
  it('the measure keys bring one measure forward', () => {
    const { onCommand } = show(board());
    fireEvent.click(screen.getByTestId('analytics-emphasis-tasks'));
    expect(onCommand).toHaveBeenCalledWith('analytics.setEmphasis', { emphasis: 'tasks' });
  });
  it('the period steps back by whole ranges', () => {
    const { onCommand } = show(board());
    fireEvent.click(screen.getByLabelText('Earlier 30 days'));
    expect(onCommand).toHaveBeenCalledWith('analytics.setOffset', { offset: 1 });
    // the window shows the step at once (quickState.ts), so the way forward opens at once too
    expect((screen.getByLabelText('Later 30 days') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('F26–F29 — one picture per chapter', () => {
  it('Rhythm: the week board, the year and the spread', () => {
    show(board({ state: { chapter: 'rhythm' } }));
    expect(screen.getByTestId('analytics-light-board')).toBeTruthy();
    cleanup();
    show(board({ state: { chapter: 'rhythm', rhythmView: 'year' } }));
    expect(screen.getByTestId('analytics-year-dots')).toBeTruthy();
    cleanup();
    show(board({ state: { chapter: 'rhythm', rhythmView: 'spread' } }));
    expect(screen.getByTestId('analytics-spread')).toBeTruthy();
  });
  it('Habits: every habit you tick has its row (one never ticked too, not the archived one)', () => {
    show(board({ state: { chapter: 'habits' } }));
    const text = screen.getByTestId('analytics-habit-beads').textContent ?? '';
    for (const h of [...HABITS, 'Floss']) expect(text).toContain(h);
    expect(text).not.toContain('Old habit');
  });
  it('a hidden chart says where to show it again; the chapter keeps its cards', () => {
    show(board({ hiddenCards: ['overview.activity'] }));
    expect(screen.queryByTestId('analytics-day-columns')).toBeNull();
    expect(screen.getByTestId('analytics-overview').textContent).toContain('is hidden');
    expect(screen.getByTestId('analytics-card-focus')).toBeTruthy();
  });
});

describe('F33 — a stat card opens into the window in its colour', () => {
  it('every Overview card opens its detail; Close and Esc shut it', () => {
    vi.useFakeTimers();
    show(board());
    for (const id of ['focus', 'tasks', 'habits', 'sessions']) {
      const card = screen.getByTestId(`analytics-card-${id}`);
      expect(card.tagName).toBe('BUTTON');
      fireEvent.click(card);
      const sheet = screen.getByTestId(`analytics-sheet-${id}`);
      expect(sheet.getAttribute('role')).toBe('dialog');
      act(() => { vi.advanceTimersByTime(50); });
      fireEvent.keyDown(window, { key: 'Escape' });
      act(() => { vi.advanceTimersByTime(500); });
      expect(screen.queryByTestId(`analytics-sheet-${id}`)).toBeNull();
    }
    vi.useRealTimers();
  });
  it('the other chapters\' cards open too', () => {
    vi.useFakeTimers();
    for (const [chapter, id] of [['rhythm', 'typical'], ['time', 'tasks-worked'], ['plans', 'planned'], ['habits', 'checkins']] as const) {
      cleanup();
      show(board({ state: { chapter } }));
      fireEvent.click(screen.getByTestId(`analytics-card-${id}`));
      expect(screen.getByTestId(`analytics-sheet-${id}`)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      act(() => { vi.advanceTimersByTime(500); });
      expect(screen.queryByTestId(`analytics-sheet-${id}`)).toBeNull();
    }
    vi.useRealTimers();
  });
});

describe('F33 — a card opens in the frame of the click (owner, 2026-12-13: "like 1 second until the animation")', () => {
  it('the sheet is open at once, with no timer, and the chapter and its picture are not drawn again', () => {
    vi.useFakeTimers();
    show(board());
    const body = screen.getByTestId('analytics-overview').querySelector('.an-body')!;
    const mo = new MutationObserver(() => undefined);
    mo.observe(body, { childList: true, subtree: true, attributes: true, characterData: true });
    fireEvent.click(screen.getByTestId('analytics-card-focus'));
    // no timer advanced: the growth has already started
    expect(screen.getByTestId('analytics-sheet-focus').hasAttribute('data-open')).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByTestId('analytics-sheet-focus').hasAttribute('data-open')).toBe(false); // it starts closing at once too
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.queryByTestId('analytics-sheet-focus')).toBeNull();
    expect(mo.takeRecords()).toHaveLength(0); // the picture was not touched while the card opened and closed
    mo.disconnect();
    vi.useRealTimers();
  });
});

describe('F34 — pointing at a picture adds and removes nothing (owner, 2026-12-13: "about 1 second behind")', () => {
  it('moving over the week board moves one ring and writes the readout: no element added or removed', () => {
    show(board({ state: { chapter: 'rhythm', rhythmView: 'week' } }));
    const svg = screen.getByTestId('analytics-light-board');
    const W = Number(svg.getAttribute('width')), H = Number(svg.getAttribute('height'));
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: W, bottom: H, width: W, height: H, x: 0, y: 0, toJSON: () => ({}) });
    const root = screen.getByTestId('analytics-rhythm');
    const mo = new MutationObserver(() => undefined);
    mo.observe(root, { childList: true, subtree: true });
    for (let i = 1; i < 9; i++) fireEvent.pointerMove(svg, { clientX: (W * i) / 10, clientY: (H * (i % 7 + 1)) / 9 });
    expect(mo.takeRecords().filter((r) => r.type === 'childList')).toHaveLength(0);
    mo.disconnect();
    expect(screen.getByTestId('analytics-readout').hasAttribute('hidden')).toBe(false);
  });
});

describe('F33 — closing a card leaves no ring behind a click (window-frame: nothing is cut at an edge)', () => {
  it('a click or tap on Close: the card does not take the focus; Esc: it does', () => {
    vi.useFakeTimers();
    show(board());
    fireEvent.click(screen.getByTestId('analytics-card-focus'));
    act(() => { vi.advanceTimersByTime(50); });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }), { detail: 1 });
    act(() => { vi.advanceTimersByTime(500); });
    expect(document.activeElement).not.toBe(screen.getByTestId('analytics-card-focus'));
    fireEvent.click(screen.getByTestId('analytics-card-focus'));
    act(() => { vi.advanceTimersByTime(50); });
    fireEvent.keyDown(window, { key: 'Escape' });
    act(() => { vi.advanceTimersByTime(500); });
    expect(document.activeElement).toBe(screen.getByTestId('analytics-card-focus'));
    vi.useRealTimers();
  });
  it('with reduced motion a closed card goes at once (no sheet held in the card\'s box)', () => {
    vi.useFakeTimers();
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    show(board());
    fireEvent.click(screen.getByTestId('analytics-card-focus'));
    act(() => { vi.advanceTimersByTime(50); });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }), { detail: 1 });
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.queryByTestId('analytics-sheet-focus')).toBeNull();
    window.matchMedia = mm;
    vi.useRealTimers();
  });
  it('a field you go to while the card closes keeps its focus', () => {
    vi.useFakeTimers();
    show(board());
    const field = document.body.appendChild(document.createElement('input'));
    fireEvent.click(screen.getByTestId('analytics-card-focus'));
    act(() => { vi.advanceTimersByTime(50); });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }), { detail: 1 });
    field.focus();
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.queryByTestId('analytics-sheet-focus')).toBeNull();
    expect(document.activeElement).toBe(field);
    field.remove();
    vi.useRealTimers();
  });
});

describe('F34 — the readout: what is under the pointer, said in the title row', () => {
  /** The readout as it shows: its slot always exists (readout.tsx); hidden parts do not count. */
  const shown = (el: Element | null): string | null => {
    if (!el || el.hasAttribute('hidden')) return null;
    return [...el.children].filter((c) => !c.hasAttribute('hidden')).map((c) => c.textContent ?? '').join('');
  };
  it('pointing at a mark puts its words in place of the title; leaving brings the title back', () => {
    show(board({ state: { chapter: 'rhythm', rhythmView: 'year' } }));
    const chapter = screen.getByTestId('analytics-rhythm');
    const head = chapter.querySelector('.an-head')!;
    expect(chapter.querySelector('.an-head__t')?.textContent).toBe('Your year, day by day');
    const mark = chapter.querySelector('[data-read]');
    expect(mark).toBeTruthy();
    fireEvent.pointerOver(mark!);
    const readout = screen.getByTestId('analytics-readout');
    expect(shown(readout)).toBe((mark!.getAttribute('data-read') ?? '').replace(': ', ''));
    expect(head.hasAttribute('data-reading')).toBe(true); // the title steps aside (analytics.css)
    fireEvent.pointerLeave(chapter.querySelector('.an-body')!);
    expect(shown(screen.getByTestId('analytics-readout'))).toBeNull();
    expect(head.hasAttribute('data-reading')).toBe(false);
    expect(chapter.querySelector('.an-head__t')?.textContent).toBe('Your year, day by day');
  });
  /** A finger in the middle of a picture: a press (a tap sends no move), then the lift's leave. */
  const tapMiddle = (svg: HTMLElement): (() => void) => {
    const W = Number(svg.getAttribute('width')), H = Number(svg.getAttribute('height'));
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: W, bottom: H, width: W, height: H, x: 0, y: 0, toJSON: () => ({}) });
    const touch = (type: 'pointerDown' | 'pointerLeave'): void => {
      const ev = createEvent[type](svg);
      for (const [k, v] of Object.entries({ pointerType: 'touch', clientX: W / 2, clientY: H / 2 })) Object.defineProperty(ev, k, { value: v });
      fireEvent(svg, ev);
    };
    touch('pointerDown');
    return () => touch('pointerLeave');
  };
  it('a tap on the week board (a press, no move) reads out that light, and it stays when the finger lifts', () => {
    show(board({ state: { chapter: 'rhythm', rhythmView: 'week' } }));
    const lift = tapMiddle(screen.getByTestId('analytics-light-board'));
    expect(shown(screen.getByTestId('analytics-readout'))).toMatch(/^[A-Z][a-z]+days \d\d:00/);
    lift();
    expect(shown(screen.getByTestId('analytics-readout'))).toBeTruthy();
  });
  it('a tap on a year of weeks (no day to open) reads out that week', () => {
    show(board({ state: { rangeDays: 365 } }));
    tapMiddle(screen.getByTestId('analytics-day-columns'));
    expect(shown(screen.getByTestId('analytics-readout'))).toMatch(/^Week of /);
  });
  it('no tooltip box follows the pointer any more', () => {
    const src = readFileSync(join(__dirname, '../../../src/renderer/components/nodes/AnalyticsNode/charts.tsx'), 'utf8');
    expect(src).not.toMatch(/<Tip\b|<title>/);
  });
});

describe('F30 — settings: Compare and the charts of each chapter', () => {
  it('Compare is a switch in the settings', () => {
    const { onCommand } = show(board({ state: { settingsOpen: true } }));
    fireEvent.click(screen.getByTestId('analytics-setting-compare'));
    expect(onCommand).toHaveBeenCalledWith('analytics.setCompare', { on: true });
    expect(screen.getByTestId('analytics-setting-overview.activity')).toBeTruthy();
  });
  it('a card per chapter, each chart a switch that says if it is shown', () => {
    const { onCommand } = show(board({ state: { settingsOpen: true, hiddenCards: ['calendar.heatmap'] } }));
    for (const c of CHAPTERS) expect(screen.getByTestId(`analytics-settings-${c.id}`)).toBeTruthy();
    expect(screen.getByTestId('analytics-settings-rhythm').textContent).toContain('2 of 3');
    const year = screen.getByTestId('analytics-setting-calendar.heatmap');
    expect(year.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByTestId('analytics-setting-overview.activity').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(year);
    expect(onCommand).toHaveBeenCalledWith('analytics.toggleCardHidden', { cardId: 'calendar.heatmap' });
  });
});

describe('F31 — commands', () => {
  const base = defaultAnalyticsState();
  it('setChapter, setChapterView, setCompare, setEmphasis', () => {
    expect(analyticsSetChapter(base, { chapter: 'habits' }).chapter).toBe('habits');
    expect(analyticsSetChapter(base, { chapter: 'nope' as never })).toBe(base);
    expect(analyticsSetChapterView(base, { chapter: 'rhythm', view: 'year' }).rhythmView).toBe('year');
    expect(analyticsSetChapterView(base, { chapter: 'time', view: 'year' })).toBe(base);
    expect(analyticsSetCompare(base, { on: true }).compare).toBe(true);
    expect(analyticsSetEmphasis(base, { emphasis: 'tasks' }).emphasis).toBe('tasks');
    expect(analyticsSetEmphasis({ ...base, emphasis: 'tasks' }, { emphasis: null }).emphasis).toBeNull();
  });
  it('setOffset never goes into the future; a new range starts at now', () => {
    expect(analyticsSetOffset(base, { offset: -3 }).offset ?? 0).toBe(0);
    expect(analyticsSetOffset(base, { offset: 2 }).offset).toBe(2);
    expect(analyticsSetRangeDays({ ...base, offset: 4 }, { days: 7 }).offset).toBe(0);
  });
  it('setView opens the view\'s chapter', () => {
    expect(analyticsSetView(base, { view: 'calendar' })).toMatchObject({ chapter: 'rhythm', rhythmView: 'year' });
  });
});

describe('the day lines behind the chapters', () => {
  it('places each span at its hours, splits one over midnight, and lists ticks and habits', () => {
    const b = board();
    const late = { id: 'late', startedAt: at(2, 23, 30).toISOString(), endedAt: at(1, 0, 30).toISOString(), durationMin: 60, completed: true, kind: 'work' };
    (b.nodes[0]!.state as { history: unknown[] }).history.push(late);
    const events = buildAnalytics(b as never).events();
    const range = { start: ymd(at(3, 12)), end: ymd(at(0, 12)) };
    const lines = dayLines(b, events, range, Date.now());
    expect(lines.map((l) => l.date)).toEqual([3, 2, 1, 0].map((d) => ymd(at(d, 12))));
    const two = lines[1]!, one = lines[2]!;
    expect(two.spans.some((s) => Math.abs(s.a - 23.5) < 1e-6 && Math.abs(s.b - 24) < 1e-6)).toBe(true);
    expect(one.spans.some((s) => s.a === 0 && Math.abs(s.b - 0.5) < 1e-6)).toBe(true);
    expect(one.done.map((d) => d.text)).toContain('Task 0');
    expect(one.habits).toContain('h0');
    expect(one.spans.find((s) => s.taskId === 't0')?.label).toBe('Task 0');
  });
  it('the day columns and the Focus card agree on the minutes (F17)', () => {
    const b = board();
    const range = { start: ymd(at(29, 12)), end: ymd(at(0, 12)) };
    const engine = buildAnalytics(b as never);
    const lines = dayLines(b, engine.events(), range, Date.now());
    const drawn = lines.reduce((a, l) => a + l.focusMin, 0);
    expect(Math.abs(drawn - engine.totals(range).focusMin)).toBeLessThan(1);
  });
  it('hourWindow fits the hours used; weekBoard, runs and median', () => {
    const line = (spans: Array<[number, number]>, dow = 0) => ({ date: '2026-12-07', dow, spans: spans.map(([a, b]) => ({ a, b, taskId: null, label: '' })), done: [], habits: [], focusMin: 0 });
    expect(hourWindow([line([[9, 10.5], [14, 15]])])).toEqual({ h0: 9, h1: 19 });
    expect(hourWindow([line([[7.5, 9], [20, 22.2]])])).toEqual({ h0: 7, h1: 23 });
    const wb = weekBoard([line([[9, 10.5]], 1)]);
    expect(wb.focus[1]![9]).toBe(60);
    expect(wb.focus[1]![10]).toBe(30);
    expect(wb.days[1]).toBe(1);
    expect(runs([true, true, false, true, true, true])).toEqual({ current: 3, best: 3 });
    expect(runs([true, true, true, false])).toEqual({ current: 0, best: 3 });
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });
  it('the tag breakdown gives each task\'s minutes under its tag', () => {
    const b = board();
    const range = { start: ymd(at(30, 12)), end: ymd(at(0, 12)) };
    const res = computeTagBreakdown(b, range, Date.now());
    expect(res.items.length).toBeGreaterThan(0);
    expect(res.items.reduce((a, i) => a + i.minutes, 0)).toBe(res.totalMin);
    expect(res.items.find((i) => i.key === 't0')?.label).toBe('Task 0');
  });
});

describe('colour from the theme', () => {
  it('the Analytics files carry no colour of their own, except the black or white set on a card by its fill', () => {
    const dir = join(process.cwd(), 'src/renderer/components/nodes/AnalyticsNode');
    for (const f of ['index.tsx', 'Chapters.tsx', 'charts.tsx', 'analytics.css', 'AnalyticsSettings.tsx']) {
      const s = readFileSync(join(dir, f), 'utf8');
      expect(s, f).not.toMatch(/#[0-9a-fA-F]{6}\b/);
    }
    const kit = readFileSync(join(dir, 'kit.tsx'), 'utf8');
    expect(kit.match(/#[0-9a-fA-F]{6}\b/g)?.sort()).toEqual(['#141414', '#141414', '#fafafa']);
  });
});
