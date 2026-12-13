// @vitest-environment jsdom
/**
 * Analytics › "Your days" (analytics-window F25): each day one track, focus sessions as
 * solid blocks at their exact hours, a finished task as a tick on the track at its minute,
 * and each day's total written under its name (no band of bars on top).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, createEvent } from '@testing-library/react';
import { DayColumns } from '../../../src/renderer/components/nodes/AnalyticsNode/charts';
import type { DayLine } from '../../../src/renderer/analytics/days';

afterEach(cleanup);

const day = (date: string, dow: number, spans: Array<[number, number, string?]>, done: Array<[number, string]>): DayLine => ({
  date, dow, habits: [],
  spans: spans.map(([a, b, label]) => ({ a, b, taskId: null, label: label ?? '' })),
  done: done.map(([t, text], k) => ({ t, taskId: `t${k}`, text })),
  focusMin: spans.reduce((m, [a, b]) => m + (b - a) * 60, 0),
});

// A week: Monday has two back-to-back sessions and a task finished inside one, Tuesday a task
// finished with no session running, the rest empty, Sunday is today.
const WEEK: DayLine[] = [
  day('2026-12-07', 0, [[9, 10, 'Essay'], [10, 11.5, 'Essay']], [[9.5, 'Outline the essay'], [11.25, 'Send draft']]),
  day('2026-12-08', 1, [[14, 14.5, 'Maths']], [[16, 'Hand in sheet']]),
  day('2026-12-09', 2, [], []),
  day('2026-12-10', 3, [], []),
  day('2026-12-11', 4, [], []),
  day('2026-12-12', 5, [], []),
  day('2026-12-13', 6, [], []),
];

function draw(lines: DayLine[], opts: { width?: number; height?: number; compact?: boolean; emphasis?: 'focus' | 'tasks' | null } = {}) {
  const onRead = vi.fn();
  const utils = render(<DayColumns lines={lines} prev={null} emphasis={opts.emphasis ?? null} todayMarked openIndex={null} onOpen={() => {}}
    compact={opts.compact ?? false} width={opts.width ?? 512} height={opts.height ?? 420} habits={[]} onRead={onRead} />);
  return { ...utils, onRead, svg: utils.getByTestId('analytics-day-columns') };
}

describe('Your days: one track a day, blocks and ticks', () => {
  it('each session is its own block (back-to-back sessions are not merged)', () => {
    const { svg } = draw(WEEK);
    expect(svg.querySelectorAll('[data-mark="focus"]').length).toBe(3);
  });
  it('a task done while focusing is a tick cut into the block; one done outside a session is an ink tick on the track', () => {
    const { svg } = draw(WEEK);
    const ticks = [...svg.querySelectorAll('[data-mark="tick"]')];
    expect(ticks.length).toBe(3);
    expect(ticks.map((t) => t.getAttribute('data-in'))).toEqual(['focus', 'focus', 'track']);
    expect(ticks[0]!.tagName.toLowerCase()).toBe('path');
    expect(ticks[0]!.getAttribute('stroke')).toBe('var(--an-bg)');
    expect(ticks[2]!.getAttribute('stroke')).toBe('var(--an-ink)');
    // no task dot beside the bar any more, and no tasks hue in the picture
    expect(svg.querySelector('circle')).toBeNull();
    expect(svg.innerHTML).not.toContain('--an-tasks');
  });
  it('a block runs exactly from start to end, with a hairline left between back-to-back sessions', () => {
    const { svg } = draw(WEEK);
    const [a, b] = [...svg.querySelectorAll('[data-mark="focus"]')].map((r) => ({ y: Number(r.getAttribute('y')), h: Number(r.getAttribute('height')) }));
    const gap = b!.y - (a!.y + a!.h);
    expect(gap).toBeGreaterThan(0.5);
    expect(gap).toBeLessThan(1.5);
    // 1.5 h is half again as long as 1 h
    expect((b!.h + 1) / (a!.h + 1)).toBeCloseTo(1.5, 1);
  });
  it('under each day: its name, its focus and the tasks done; no band of total bars', () => {
    const { svg, getByTestId, queryByTestId } = draw(WEEK);
    expect(getByTestId('analytics-day-focus-0').textContent).toBe('2h 30m');
    expect(getByTestId('analytics-day-done-0').textContent).toBe('2 done');
    expect(getByTestId('analytics-day-focus-1').textContent).toBe('30m');
    expect(getByTestId('analytics-day-done-1').textContent).toBe('1 done');
    expect(getByTestId('analytics-day-focus-2').textContent).toBe('–');
    expect(queryByTestId('analytics-day-done-2')).toBeNull();
    const texts = [...svg.querySelectorAll('text')].map((t) => t.textContent);
    expect(texts).toContain('Mon 7');
    expect(texts).toContain('Today');
    expect(texts).not.toContain('total');
  });
  it('a narrow window keeps whole days and drops the long forms, never stacking them', () => {
    const { getByTestId } = draw(WEEK, { width: 260 });
    expect(getByTestId('analytics-day-focus-0').textContent).toBe('2h30');
  });
  it('a month of days keeps the date labels and no per-day totals; a short window has neither', () => {
    const month = Array.from({ length: 30 }, (_, i) => day(`2026-11-${String(i + 1).padStart(2, '0')}`, i % 7, [[9, 10]], [[9.5, 'x']]));
    const { queryByTestId, svg } = draw(month);
    expect(queryByTestId('analytics-day-focus-0')).toBeNull();
    // a slim track: the tick becomes a notch across it, still marked as a task inside focus
    expect(svg.querySelector('[data-mark="tick"]')!.tagName.toLowerCase()).toBe('g');
    expect(svg.querySelector('[data-mark="tick"]')!.getAttribute('data-in')).toBe('focus');
    cleanup();
    const short = draw(WEEK, { compact: true, height: 160 });
    expect(short.queryByTestId('analytics-day-focus-0')).toBeNull();
    expect(short.svg.querySelectorAll('[data-mark="tick"]').length).toBe(3);
  });
  it('a task ticked late, past the last session, is still drawn at its hour, not clamped to the edge', () => {
    const lines = [day('2026-12-07', 0, [[9, 10]], [[22.5, 'Late']])];
    const { svg } = draw(lines);
    expect(svg.getAttribute('aria-label')).toMatch(/to 23:00 at the bottom/);
  });
  it('bringing Focus forward quiets the ticks; bringing Tasks forward quiets the blocks', () => {
    let r = draw(WEEK, { emphasis: 'focus' });
    expect(r.svg.querySelectorAll('[data-mark="tick"]')[2]!.getAttribute('stroke')).toBe('var(--an-quiet)');
    cleanup();
    r = draw(WEEK, { emphasis: 'tasks' });
    expect(r.svg.querySelector('[data-mark="focus"]')!.getAttribute('fill')).toBe('var(--an-quiet)');
  });
});

describe('Your days: pointing reads out the mark under the pointer', () => {
  // jsdom has no layout: give the picture its drawn size so pointer points map one to one.
  const at = (svg: HTMLElement, x: number, y: number, type: 'pointerMove' | 'pointerDown' = 'pointerMove') => {
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 512, height: 420, right: 512, bottom: 420, x: 0, y: 0, toJSON: () => ({}) });
    const ev = createEvent[type](svg);
    for (const [k, v] of Object.entries({ pointerType: 'mouse', clientX: x, clientY: y })) Object.defineProperty(ev, k, { value: v });
    fireEvent(svg, ev);
  };
  const tickXY = (svg: HTMLElement, k: number): [number, number] => {
    const d = svg.querySelectorAll('[data-mark="tick"]')[k]!.getAttribute('d')!;
    const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    return [(nums[0]! + nums[4]!) / 2, nums[1]!];
  };
  it('on a tick: the task, its time, and that it was done while focusing', () => {
    const { svg, onRead } = draw(WEEK);
    const [x, y] = tickXY(svg, 0);
    at(svg, x, y);
    const line = onRead.mock.calls.at(-1)![0];
    expect(line.head).toBe('Mon 7 Dec');
    expect(line.parts[0].text).toBe('Task done at 09:30, while focusing');
    expect(line.parts[1].text).toBe('Outline the essay');
  });
  it('on a block: the session, its hours and its task; a tap works the same', () => {
    const { svg, onRead } = draw(WEEK);
    const r = svg.querySelectorAll('[data-mark="focus"]')[2]!;
    at(svg, Number(r.getAttribute('x')) + 2, Number(r.getAttribute('y')) + Number(r.getAttribute('height')) / 2, 'pointerDown');
    const line = onRead.mock.calls.at(-1)![0];
    expect(line.head).toBe('Tue 8 Dec');
    expect(line.parts[0].text).toBe('Focus 14:00 to 14:30, 30m');
    expect(line.parts[1].text).toBe('Maths');
  });
});
