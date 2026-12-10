// @vitest-environment jsdom
// Clock: how the day's plans show beside the dial (list, card, ring, rail).
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

afterEach(cleanup);
import { clockSetPlanView } from '../../../src/renderer/components/nodes/ClockNode/commands';
import { defaultClockState } from '../../../src/renderer/components/nodes/ClockNode/types';
import { PlanCard, PlanRail, RingLabels, hm24, type PlanViewProps } from '../../../src/renderer/components/nodes/ClockNode/ClockPlanViews';
import type { TaskEntry } from '../../../src/renderer/components/nodes/ClockNode/dayModel';
import { SysParser } from '../../../src/sys/parser';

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

describe('clock.setPlanView', () => {
  it('sets each known view and falls back to the list for anything else', () => {
    const s = defaultClockState();
    expect(clockSetPlanView(s, { view: 'card' }).planView).toBe('card');
    expect(clockSetPlanView(s, { view: 'ring' }).planView).toBe('ring');
    expect(clockSetPlanView(s, { view: 'rail' }).planView).toBe('rail');
    expect(clockSetPlanView(s, { view: 'nope' }).planView).toBe('list');
  });

  it('has a sys command: clock plans <view>', () => {
    expect(SysParser.parse(['clock', 'plans', 'ring'])).toEqual({ kind: 'clock', sub: 'plans', arg: 'ring' });
  });
});

describe('plan views', () => {
  it('hm24 writes wall time, wrapping past midnight', () => {
    expect(hm24(14.25)).toBe('14:15');
    expect(hm24(25)).toBe('01:00');
  });

  it('card names the half, counts the plans and says what is free now', () => {
    render(<PlanCard {...base()} wide />);
    expect(screen.getByText('This afternoon')).toBeTruthy();
    expect(screen.getByText('2 plans · 3h')).toBeTruthy();
    expect(screen.getAllByTestId('clock-plan-card-row')).toHaveLength(2);
    expect(screen.getByTestId('clock-plan-card-now').textContent).toContain('free until midnight');
  });

  it('card on another day says which day, with no now line', () => {
    render(<PlanCard {...base({ isToday: false, dayLabel: 'Fri' })} wide />);
    expect(screen.getByText('Fri afternoon')).toBeTruthy();
    expect(screen.queryByTestId('clock-plan-card-now')).toBeNull();
  });

  it('ring writes one label per plan with its time', () => {
    render(<div style={{ position: 'relative' }}><RingLabels {...base()} half={120} labelR={100} /></div>);
    const labels = screen.getAllByTestId('clock-ring-label');
    expect(labels).toHaveLength(2);
    expect(labels[0]!.textContent).toContain('14:00–15:30');
  });

  it('rail draws a block per plan and the now line in this half', () => {
    render(<PlanRail {...base()} wide laneOf={() => 0} lanes={1} />);
    expect(screen.getAllByTestId('clock-rail-block')).toHaveLength(2);
    expect(screen.getByTestId('clock-rail-now')).toBeTruthy();
  });
});
