// @vitest-environment jsdom
// Clock: the day's plans are written next to their arcs on the ring.
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { RingLabels, hm24, type PlanViewProps } from '../../../src/renderer/components/nodes/ClockNode/ClockRingLabels';
import type { TaskEntry } from '../../../src/renderer/components/nodes/ClockNode/dayModel';

afterEach(cleanup);

function task(id: string, name: string, start: number, end: number): TaskEntry {
  return {
    id, name, start, end, realStart: start, realEnd: end, colorVar: 'var(--cyan)', plannedMin: (end - start) * 60,
    breakdown: null, parallelGroupId: null, parallelBranchIndex: null, source: 'task',
  } as TaskEntry;
}

const base = (over: Partial<PlanViewProps> = {}): PlanViewProps => ({
  tasks: [task('a', 'FD', 14, 15.5), task('b', 'PCU', 15.75, 17.25)],
  activeIdx: -1,
  isToday: true,
  nowFloat: 21 + 10 / 60,
  viewWindow: 1,
  dayLabel: 'Thu',
  hoverId: null,
  isDone: () => false,
  onHover: () => {},
  onOpen: () => {},
  onMenu: () => {},
  ...over,
});

const ring = (p: PlanViewProps) => render(<div style={{ position: 'relative' }}><RingLabels {...p} half={120} labelR={100} boxPx={240} sideRoomPx={150} /></div>);
const topOf = (el: HTMLElement) => Number.parseFloat(el.style.top);

describe('clock ring labels', () => {
  it('hm24 writes wall time, wrapping past midnight', () => {
    expect(hm24(14.25)).toBe('14:15');
    expect(hm24(25)).toBe('01:00');
  });

  it('writes one label per plan with its name and time', () => {
    ring(base());
    const labels = screen.getAllByTestId('clock-ring-label');
    expect(labels).toHaveLength(2);
    expect(labels[0]!.textContent).toContain('FD');
    expect(labels[0]!.textContent).toContain('14:00–15:30');
  });

  it('spaces close plans on one side apart', () => {
    ring(base({ tasks: [task('a', 'Email', 14, 14.33), task('b', 'Groceries', 14.17, 14.5), task('c', 'Pay rent', 14.33, 14.67)] }));
    const ys = screen.getAllByTestId('clock-ring-label').map(topOf).sort((x, y) => x - y);
    expect(ys[1]! - ys[0]!).toBeGreaterThanOrEqual(14.9);
    expect(ys[2]! - ys[1]!).toBeGreaterThanOrEqual(14.9);
  });

  it('a crowded side drops the times and stays inside the window', () => {
    const many = Array.from({ length: 10 }, (_, i) => task(`t${i}`, `Plan ${i}`, 13 + i * 0.4, 13.3 + i * 0.4));
    ring(base({ tasks: many }));
    const right = screen.getAllByTestId('clock-ring-label').filter((l) => l.style.transform.startsWith('translate(6px'));
    expect(right.length).toBeGreaterThan(7);
    for (const l of right) {
      expect(l.textContent).not.toMatch(/\d\d:\d\d–/);
      expect(topOf(l)).toBeGreaterThanOrEqual(-8.1);
      expect(topOf(l)).toBeLessThanOrEqual(108.1);
    }
  });
});
