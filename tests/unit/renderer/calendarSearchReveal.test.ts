// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hitWhen, searchCalendar, type CalendarHit } from '../../../src/renderer/components/nodes/CalendarNode/calendarSearch';
import { findHitElement, revealHit } from '../../../src/renderer/components/nodes/CalendarNode/calendarReveal';

const TODAY = '2026-12-14'; // a Monday
const item = (id: string, extra: Record<string, unknown>) => ({ id, text: id, done: false, taskNodeId: null, ...extra });
const gym = {
  id: 'h1', name: 'gym', kind: 'routine', createdAt: '2026-11-01T00:00:00.000Z',
  schedule: { kind: 'custom', days: [1], timeOfDay: '17:30' },
  exceptions: [{ date: '2026-12-14', skip: true }, { date: '2026-12-21', at: '08:00' }],
};
const board = {
  nodes: [
    { id: 't1', kind: 'todo.task', state: { text: 'report', scheduledFor: '2027-01-05T15:45', parentTaskId: null, plannedMin: 30 } },
    { id: 'td', kind: 'todo', isMother: true, state: { items: [item('anyday', { onDay: '2026-12-16' }), item('duething', { dueOn: '2026-12-18' }), item('someday', {})] } },
    { id: 'hb', kind: 'habit', isMother: true, state: { habits: [gym] } },
  ],
  edges: [],
  calendarLinks: [{ id: 'l', name: 'Work', events: [
    { id: 'e-old', title: 'standup', start: '2026-12-01T09:00', end: '2026-12-01T09:15' },
    { id: 'e-next', title: 'standup', start: '2026-12-15T09:00', end: '2026-12-15T09:15' },
  ] }],
};
const one = (query: string): CalendarHit => searchCalendar(board, query, TODAY)[0]!;

describe('searchCalendar', () => {
  it('knows the day of a plan in another month', () => {
    expect(one('report')).toMatchObject({ date: '2027-01-05', time: '15:45', taskId: 't1' });
  });
  it('finds any-time plans, deadlines and lines with no day', () => {
    expect(one('anyday')).toMatchObject({ date: '2026-12-16', time: null, itemId: 'anyday' });
    expect(one('duething')).toMatchObject({ date: '2026-12-18', deadline: true });
    expect(one('someday').date).toBeNull();
    expect(hitWhen(one('someday'), TODAY)).toBe('No day yet · in To-do');
  });
  it('takes the next time a repeating event happens: skipped once, moved time', () => {
    expect(one('gym')).toMatchObject({ date: '2026-12-21', time: '08:00', habitId: 'h1' });
  });
  it('takes the nearest upcoming event of another calendar, once', () => {
    expect(searchCalendar(board, 'standup', TODAY)).toHaveLength(1);
    expect(one('standup')).toMatchObject({ date: '2026-12-15', linkedId: 'e-next' });
  });
});

describe('revealHit', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    globalThis.CSS ??= { escape: (s: string) => s } as unknown as typeof CSS;
    Element.prototype.animate ??= (() => ({})) as unknown as typeof Element.prototype.animate;
  });
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

  const draw = (html: string): HTMLElement => {
    const root = document.createElement('div');
    root.innerHTML = html;
    document.body.appendChild(root);
    return root;
  };
  const rings = () => document.querySelectorAll('.krnl-highlight').length;

  it('finds the event in its own day column, the chip in a month, the day in a year', () => {
    const hit = one('gym');
    const root = draw('<div data-cal-day="2026-12-14"><i data-testid="calendar-routine-h1" id="a"></i></div><div data-cal-day="2026-12-21"><i data-testid="calendar-routine-h1" id="b"></i></div><div data-testid="month-cell-2027-01-05"><i data-cal-item="t1" id="c"></i></div><i data-testid="calendar-year-day-2027-01-05" id="d"></i>');
    expect(findHitElement(root, hit, 'week')?.id).toBe('b');
    expect(findHitElement(root, one('report'), 'month')?.id).toBe('c');
    expect(findHitElement(root, one('report'), 'year')?.id).toBe('d');
  });

  it('rings the block, lets it go, and rings it again on a second pick', () => {
    const root = draw('<div data-cal-day="2027-01-05"><i data-testid="task-block-t1"></i></div>');
    const asked = vi.fn();
    window.addEventListener('krnl:calendar-reveal', asked);
    for (let pass = 0; pass < 2; pass++) {
      revealHit(root, one('report'), 'week');
      vi.advanceTimersByTime(250);
      expect(rings()).toBe(1);
      vi.advanceTimersByTime(2500);
      expect(rings()).toBe(0);
    }
    expect(asked).toHaveBeenCalledTimes(2);
    window.removeEventListener('krnl:calendar-reveal', asked);
  });
});
