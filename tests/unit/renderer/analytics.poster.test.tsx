// @vitest-environment jsdom
/**
 * Decision 72 — Analytics in the Poster layout (owner pick A, "with more colour").
 * analytics-window F16–F21: one big figure per page, the main chart, the tiles;
 * every card on its page in its role; a hue per measure from the theme only;
 * every habit listed; hidden cards leave the page whole; Easy drops three pages.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { useBoardStore } from '../../../src/renderer/store/boardStore';
import { AnalyticsNode } from '../../../src/renderer/components/nodes/AnalyticsNode';
import { PAGES, cardsOfPage, roleOfCard } from '../../../src/renderer/components/nodes/AnalyticsNode/guide';
import { HUE, METRIC_HUE } from '../../../src/renderer/components/nodes/AnalyticsNode/PosterCharts';
import type { Board } from '../../../src/shared/types';

if (typeof global.ResizeObserver === 'undefined') {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
}

const at = (daysAgo: number, hour: number): Date => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const ymd = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const HABITS = ['Read', 'Spanish', 'Meditate', 'No sugar', 'Journal', 'Run', 'Stretch'];

function board(opts: { empty?: boolean; easy?: boolean; hiddenCards?: string[] } = {}): Board {
  const history = opts.empty ? [] : Array.from({ length: 21 }, (_, i) => {
    const end = at(i + 1, 10 + (i % 3));
    return { id: `s${i}`, startedAt: new Date(end.getTime() - 50 * 60_000).toISOString(), endedAt: end.toISOString(), durationMin: 50, completed: true, kind: 'work' };
  });
  const habits = [
    ...HABITS.map((name, h) => ({
      id: `h${h}`, name, createdAt: at(60, 9).toISOString(), archived: false, color: 'acid',
      log: opts.empty ? [] : Array.from({ length: 12 - h }, (_, k) => ymd(at(k + 1, 9))),
    })),
    // Never ticked in the range: it still gets its row.
    { id: 'h-floss', name: 'Floss', createdAt: at(60, 9).toISOString(), archived: false, color: 'acid', log: [] },
    // Archived: not listed.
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
      { id: 'mother-analytics', kind: 'analytics', position: { x: 0, y: 0 }, isMother: true, state: { view: 'overview', rangeDays: 30, metric: 'focusMin', hiddenCards: opts.hiddenCards ?? [] }, config: {} },
    ],
  } as unknown as Board;
}

function show(b: Board) {
  useBoardStore.setState({ board: b });
  const node = b.nodes.find((n) => n.id === 'mother-analytics')!;
  const onCommand = vi.fn();
  const props = { node, onCommand } as unknown as React.ComponentProps<typeof AnalyticsNode>;
  render(<AnalyticsNode {...props} />);
  return { onCommand };
}
const page = (id: string): HTMLElement => document.querySelector(`[data-page-id="${id}"]`)! as HTMLElement;

afterEach(() => { cleanup(); useBoardStore.setState({ board: null }); });

describe('F16 — every page: a row of stats, the main chart, the small charts', () => {
  it('renders the ten pages in order, each opening with exactly one row of stats', () => {
    show(board());
    const ids = Array.from(document.querySelectorAll('[data-page-item]')).map((el) => el.getAttribute('data-page-id'));
    expect(ids).toEqual(PAGES.map((p) => p.id));
    for (const p of PAGES) {
      expect(page(p.id).querySelectorAll('.an-page__lead .an-figures'), p.id).toHaveLength(1);
      expect(page(p.id).querySelectorAll('.an-page__lead .an-figure').length, p.id).toBeGreaterThanOrEqual(3);
    }
  });

  it('every card sits on its own page, in its role (figure, main chart or tile)', () => {
    show(board());
    for (const p of PAGES) {
      for (const id of cardsOfPage(p.id)) {
        const el = page(p.id).querySelector(`[data-card-id="${id}"]`);
        expect(el, id).not.toBeNull();
        expect(el!.classList.contains(`an-card--${roleOfCard(id)}`), id).toBe(true);
      }
    }
  });
});

describe('F17 — the Summary page', () => {
  it('leads with focus and the three other measures, each marked by its colour dot', () => {
    show(board());
    // 21 spans of 50 minutes, all inside the last 30 days.
    expect(screen.getByTestId('analytics-summary-focus').textContent).toContain('17h 30m');
    expect(screen.getByTestId('analytics-figure-tasks').textContent).toContain('12');
    const tasks = screen.getByTestId('analytics-figure-tasks');
    expect((tasks.querySelector('.an-figure__label .an-dot') as HTMLElement).style.background).toBe(HUE.tasks);
    // The number itself stays in the text colour.
    expect((tasks.querySelector('.an-figure__value') as HTMLElement).style.color).toBe('');
  });

  it('on an empty board it says how to start instead of drawing empty charts', () => {
    show(board({ empty: true }));
    expect(screen.getByTestId('analytics-summary-focus').textContent).toContain('0m');
    expect(screen.getByTestId('analytics-summary-hint').textContent).toContain('Start the Timer');
  });
});

describe('F18 — nothing hidden behind "+N"', () => {
  it('the Habits page lists every habit, each in its own colour (one never ticked too, not the archived one)', () => {
    show(board());
    const rows = screen.getByTestId('analytics-habit-checkins').querySelectorAll('li');
    expect(rows).toHaveLength(HABITS.length + 1);
    expect(rows[rows.length - 1]!.textContent).toContain('Floss');
    expect(screen.getByTestId('analytics-habit-checkins').textContent).not.toContain('Old habit');
    // Every habit has the default colour, so each gets its own hue instead.
    const colours = new Set(Array.from(rows).map((li) => li.getAttribute('data-hue')));
    expect(colours.size).toBe(HABITS.length + 1);
  });
});

describe('F17 — the pages agree with each other', () => {
  it('the Hours page names the same best day and hour as the Summary', () => {
    show(board());
    const val = (id: string) => screen.getByTestId(id).querySelector('.an-figure__value')!.textContent!;
    expect(val('analytics-hours-day').startsWith(val('analytics-fact-day'))).toBe(true);
    expect(val('analytics-hours-hour')).toBe(val('analytics-fact-hour'));
  });
});

describe('F22 — one layout standard on every page', () => {
  it('every stat is a label above its number, in a row with as many cells as stats', () => {
    show(board());
    for (const p of PAGES) {
      const band = page(p.id).querySelector('.an-page__lead .an-figures')!;
      const cells = Array.from(band.querySelectorAll('.an-figure'));
      expect(band.getAttribute('data-n'), p.id).toBe(String(cells.length));
      for (const cell of cells) {
        expect(cell.firstElementChild!.className, p.id).toBe('an-figure__label');
        expect(cell.lastElementChild!.className, p.id).toBe('an-figure__value');
      }
    }
  });

  it('a chart switch sits in the title row of its chart, at the right', () => {
    show(board());
    const head = page('activity').querySelector('[data-card-id="overview.activity"] .an-card__head')!;
    expect(head.firstElementChild!.className).toBe('an-card__title');
    expect(head.lastElementChild!.classList.contains('an-metrics')).toBe(true);
  });

  it('with nothing to say yet, a stat keeps its place and shows a quiet dash', () => {
    show(board({ empty: true }));
    for (const id of ['analytics-hours-day', 'analytics-hours-hour', 'estimates-kpi-accuracy']) {
      const cell = screen.getByTestId(id);
      expect(cell.querySelector('.an-figure__value')!.textContent, id).toBe('–');
      expect(cell.hasAttribute('data-dim'), id).toBe(true);
    }
  });

  it('the type scale has five named sizes and empty messages are never centred', () => {
    const css = readFileSync(join(process.cwd(), 'src/renderer/components/nodes/AnalyticsNode/analytics.css'), 'utf8');
    for (const v of ['--an-fs-stat', '--an-fs-fact', '--an-fs-title', '--an-fs-label', '--an-fs-axis']) expect(css).toContain(`${v}:`);
    const empty = css.split(/\r?\n/).find((l) => l.startsWith('.an-empty {'))!;
    expect(empty).toContain('text-align: left');
    expect(empty).not.toContain('margin: auto');
  });
});

describe('F19 — a hidden card leaves its page whole', () => {
  it('hiding the weekday × hour grid keeps the Hours page, its stats and its tiles', () => {
    show(board({ hiddenCards: ['overview.dowHour'] }));
    expect(page('hours').querySelector('[data-card-id="overview.dowHour"]')).toBeNull();
    expect(page('hours').querySelector('.an-page__lead .an-figures')).not.toBeNull();
    expect(page('hours').querySelector('[data-card-id="overview.dow"]')).not.toBeNull();
  });

  it('Easy mode drops Planned vs spent, Time by tag and Time per task', () => {
    show(board({ easy: true }));
    const ids = Array.from(document.querySelectorAll('[data-page-item]')).map((el) => el.getAttribute('data-page-id'));
    expect(ids).toEqual(['summary', 'activity', 'year', 'hours', 'insights', 'spread', 'habits']);
  });
});

describe('F20 — the measure switch', () => {
  it('sits beside the figure and sets the measure', () => {
    const { onCommand } = show(board());
    fireEvent.click(screen.getAllByTestId('analytics-metric-taskCount')[0]!);
    expect(onCommand).toHaveBeenCalledWith('analytics.setMetric', { metric: 'taskCount' });
    expect(screen.getAllByTestId('analytics-metric-focusMin')[0]!.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('F21 — colour from the theme only, a hue per measure', () => {
  const dir = join(process.cwd(), 'src/renderer/components/nodes/AnalyticsNode');
  const read = (f: string): string => readFileSync(join(dir, f), 'utf8');

  it('the Analytics files carry no colour of their own (no hex, no rgb)', () => {
    for (const f of ['index.tsx', 'Pages.tsx', 'PosterCharts.tsx', 'analytics.css', 'PageNav.tsx', 'AnalyticsSettings.tsx']) {
      const s = read(f);
      expect(s.match(/#[0-9a-fA-F]{3,8}\b/g), f).toBeNull();
      expect(s.match(/rgba?\(/g), f).toBeNull();
    }
  });

  it('each measure has its own hue, made from theme colours', () => {
    const hues = Object.values(METRIC_HUE);
    expect(new Set(hues).size).toBe(4);
    const css = read('analytics.css');
    for (const v of ['--an-focus', '--an-tasks', '--an-habits', '--an-sessions', '--an-plan', '--an-over', '--an-break']) {
      const line = css.split('\n').find((l) => l.trim().startsWith(`${v}:`));
      expect(line, v).toBeTruthy();
      expect(line!, v).toContain('var(--');
    }
  });
});
