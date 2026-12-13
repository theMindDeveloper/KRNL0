// @vitest-environment jsdom
// Clock: the day's plans stand beside the dial, each joined to its arc; a narrow,
// tall window puts them in a grid under the dial. And the Calendar's search.
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { RingLabels, hm24, layoutRing, type PlanViewProps } from '../../../src/renderer/components/nodes/ClockNode/ClockRingLabels';
import type { TaskEntry } from '../../../src/renderer/components/nodes/ClockNode/dayModel';
import { searchCalendar, hitWhen } from '../../../src/renderer/components/nodes/CalendarNode/calendarSearch';

afterEach(cleanup);

function task(id: string, name: string, start: number, end: number): TaskEntry {
  return {
    id, name, start, end, realStart: start, realEnd: end, colorVar: 'var(--cyan)', plannedMin: (end - start) * 60,
    breakdown: null, parallelGroupId: null, parallelBranchIndex: null, source: 'task',
  } as TaskEntry;
}
const R = () => 100; // every arc at radius 100 of a 120-half viewBox

const props = (tasks: TaskEntry[]): PlanViewProps => ({
  tasks, activeIdx: -1, isToday: true, nowFloat: 21, viewWindow: 1, dayLabel: 'Thu', hoverId: null,
  isDone: () => false, onHover: () => {}, onOpen: () => {}, onMenu: () => {},
});

describe('clock ring labels', () => {
  it('hm24 writes wall time, wrapping past midnight', () => {
    expect(hm24(14.25)).toBe('14:15');
    expect(hm24(25)).toBe('01:00');
  });

  it('a wide window: the dial keeps the full height, labels stand beside it', () => {
    const l = layoutRing([task('a', 'FD', 14, 15.5), task('b', 'Late coding', 22.5, 24)], 760, 400, 120, R);
    expect(l.mode).toBe('sides');
    expect(l.dialPx).toBe(400);
    const fd = l.labels.find((x) => x.t.id === 'a')!;
    const late = l.labels.find((x) => x.t.id === 'b')!;
    expect(fd.side).toBe('right');
    expect(late.side).toBe('left');
    // Outside the dial, inside the window.
    expect(fd.x).toBeGreaterThanOrEqual(l.cx + l.dialPx / 2);
    expect(late.x + late.w).toBeLessThanOrEqual(l.cx - l.dialPx / 2);
    expect(late.x).toBeGreaterThanOrEqual(0);
  });

  it('close plans on one side never touch, and stay inside the window', () => {
    const many = [0, 1, 2, 3, 4].map((i) => task(`t${i}`, `Plan ${i}`, 14 + i / 6, 14.33 + i / 6));
    const l = layoutRing(many, 760, 400, 120, R);
    const ys = l.labels.map((x) => x.y).sort((p, q) => p - q);
    for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThanOrEqual(l.labels[0]!.h - 0.01);
    for (const x of l.labels) { expect(x.y).toBeGreaterThanOrEqual(0); expect(x.y + x.h).toBeLessThanOrEqual(400.01); }
  });

  it('a side with more plans than fit shows names only', () => {
    const many = Array.from({ length: 14 }, (_, i) => task(`t${i}`, `Plan ${i}`, 13 + i * 0.35, 13.3 + i * 0.35));
    const l = layoutRing(many, 760, 300, 120, R);
    expect(l.labels.filter((x) => x.side === 'right').every((x) => x.compact)).toBe(true);
  });

  it('no room beside a near-full dial: no names, the dial fills the window (owner: "the clock maximized")', () => {
    const l = layoutRing([task('a', 'Email', 14, 14.33), task('b', 'Groceries', 14.17, 14.5), task('c', 'Late coding', 22.5, 24)], 392, 520, 120, R);
    expect(l.mode).toBe('none');
    expect(l.labels).toHaveLength(0);
    expect(l.dialPx).toBe(392);
  });

  it('names on one side only: room is kept on that side alone, the dial moves over', () => {
    const l = layoutRing([task('a', 'FD', 14, 15.5)], 900, 400, 120, R);
    expect(l.mode).toBe('sides');
    expect(l.dialPx).toBe(400);
    expect(l.cx).toBeLessThan(450);
  });

  it('draws one button per plan with its name and time, and a line to the arc', () => {
    const tasks = [task('a', 'FD', 14, 15.5), task('b', 'PCU', 15.75, 17.25)];
    const layout = layoutRing(tasks, 760, 400, 120, R);
    const { container } = render(<div style={{ position: 'relative' }}><RingLabels {...props(tasks)} layout={layout} width={760} height={400} fontPx={13} /></div>);
    const labels = screen.getAllByTestId('clock-ring-label');
    expect(labels).toHaveLength(2);
    expect(labels[0]!.textContent).toContain('14:00–15:30');
    expect(container.querySelectorAll('polyline')).toHaveLength(2);
  });
});

describe('calendar search', () => {
  const board = {
    nodes: [
      { id: 't1', kind: 'todo.task', state: { text: 'Physics', scheduledFor: '2026-12-11T09:30' } },
      { id: 't2', kind: 'todo.task', state: { text: 'Read physics notes' } }, // not on the calendar
      { id: 'h', kind: 'habit', isMother: true, state: { habits: [
        { id: 'r1', name: 'PCU', kind: 'routine', archived: false, log: [], color: 'acid', createdAt: '', schedule: { kind: 'weekly', days: [2, 4], timeOfDay: '17:30' } },
        { id: 'r2', name: 'Dentist', kind: 'routine', archived: false, log: [], color: 'acid', createdAt: '', startsOn: '2026-12-14', endsOn: '2026-12-14', schedule: { kind: 'weekly', days: [1], timeOfDay: '15:00' } },
      ] } },
    ],
  };
  it('finds plans with a day and events by name; the day to show comes with each', () => {
    const today = '2026-12-10';
    expect(searchCalendar(board, 'phy', today).map((h) => h.name)).toEqual(['Physics']);
    const pcu = searchCalendar(board, 'pcu', today)[0]!;
    expect(pcu).toMatchObject({ kind: 'event', date: '2026-12-10', time: '17:30', repeat: 'every Tue, Thu' });
    expect(hitWhen(pcu, today)).toBe('every Tue, Thu · 17:30 · today');
    const dentist = searchCalendar(board, 'dent', today)[0]!;
    expect(dentist).toMatchObject({ date: '2026-12-14', repeat: null });
    expect(searchCalendar(board, '', today)).toEqual([]);
  });
});
