// @vitest-environment jsdom
// Owner, 2026-12-09: past events stayed on the board as "ENDED" cards and could
// not be hidden. They now leave by the Finished cards rule (overnight by
// default, after an hour, or never), timed from the end of their last
// occurrence; in the Events list they fold into a closed "Past" group.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { eventEndedAt, finishedCardIds, finishedEventCardIds } from '../../../src/renderer/store/finishedCards';
import { RoutineShelf } from '../../../src/renderer/components/nodes/HabitNode/RoutineShelf';
import type { Habit } from '../../../src/renderer/components/nodes/HabitNode/types';
import type { Board } from '../../../src/shared/types';

afterEach(cleanup);

const at = (iso: string) => new Date(iso).getTime();
const ev = (id: string, extra: Partial<Habit>): Habit => ({
  id, name: id, color: 'teal', kind: 'routine', log: [], createdAt: '2026-11-01T00:00:00.000Z',
  schedule: { kind: 'weekly', days: [1, 2, 3, 4, 5, 6, 7], timeOfDay: '14:00', durationMin: 60 },
  ...extra,
} as unknown as Habit);

const once = ev('dentist', { startsOn: '2026-12-08', endsOn: '2026-12-08' });
const series = ev('course', { startsOn: '2026-11-01', endsOn: '2026-12-07' });
const forever = ev('gym', { startsOn: '2026-11-01' });

describe('eventEndedAt', () => {
  it('a one-time event is over once its time has passed, timed from its end', () => {
    expect(eventEndedAt(once, at('2026-12-08T14:30:00'))).toBeNull(); // still running
    expect(eventEndedAt(once, at('2026-12-08T15:10:00'))).toBe(at('2026-12-08T15:00:00'));
  });
  it('a series ended with a last day is over after its last occurrence', () => {
    expect(eventEndedAt(series, at('2026-12-09T09:00:00'))).toBe(at('2026-12-07T15:00:00'));
  });
  it('a series with no last day never ends; habits are never events', () => {
    expect(eventEndedAt(forever, at('2027-06-01T09:00:00'))).toBeNull();
    expect(eventEndedAt({ ...forever, kind: 'habit' } as Habit, at('2027-06-01T09:00:00'))).toBeNull();
  });
});

describe('event cards leave the board', () => {
  const board = {
    nodes: [
      { id: 'mother-habit', kind: 'habit', isMother: true, position: { x: 0, y: 0 }, state: { habits: [once, series, forever] }, config: {} },
      { id: 'card-once', kind: 'habit.lane', isMother: false, position: { x: 0, y: 0 }, state: { habitId: 'dentist' }, config: {} },
      { id: 'card-series', kind: 'habit.lane', isMother: false, position: { x: 0, y: 0 }, state: { habitId: 'course' }, config: {} },
      { id: 'card-gym', kind: 'habit.lane', isMother: false, position: { x: 0, y: 0 }, state: { habitId: 'gym' }, config: {} },
    ],
    edges: [],
  } as unknown as Board;

  it('overnight (the default): the day after they ended', () => {
    expect([...finishedEventCardIds(board, 'overnight', at('2026-12-08T20:00:00'))]).toEqual(['card-series']);
    expect([...finishedEventCardIds(board, 'overnight', at('2026-12-09T08:00:00'))].sort()).toEqual(['card-once', 'card-series']);
  });
  it('after an hour, and never with keep', () => {
    expect([...finishedEventCardIds(board, 'hour', at('2026-12-08T15:30:00'))]).not.toContain('card-once');
    expect([...finishedEventCardIds(board, 'hour', at('2026-12-08T16:01:00'))]).toContain('card-once');
    expect(finishedEventCardIds(board, 'keep', at('2027-01-01T00:00:00')).size).toBe(0);
  });
  it('one list for the canvas: finished plans and past events', () => {
    expect(finishedCardIds(board, 'overnight', at('2026-12-09T08:00:00')).has('card-once')).toBe(true);
    expect(finishedCardIds(board, 'overnight', at('2026-12-09T08:00:00')).has('card-gym')).toBe(false);
  });
  // Owner, 2026-12-09: "it's automatically removed when it has passed, but it
  // will stay in the analytics". Leaving the board hides the card only: the
  // event, its log and its card stay in the board data (analytics reads the log).
  it('hides the card only: the board data, the event and its card are untouched', () => {
    const before = JSON.stringify(board);
    finishedCardIds(board, 'hour', at('2027-01-01T00:00:00'));
    expect(JSON.stringify(board)).toBe(before);
    const mother = board.nodes.find((n) => n.id === 'mother-habit') as unknown as { state: { habits: Habit[] } };
    expect(mother.state.habits.map((h) => h.id)).toEqual(['dentist', 'course', 'gym']);
    expect(board.nodes.some((n) => n.id === 'card-once')).toBe(true);
  });
});

describe('the Events list', () => {
  it('folds events that are over into a closed Past group that opens on a click', () => {
    const { getByTestId, queryByTestId } = render(<RoutineShelf routines={[forever, series]} today="2099-01-01" onMenu={() => {}} />);
    expect(getByTestId('routine-row-gym')).toBeTruthy();
    expect(queryByTestId('routine-row-course')).toBeNull();
    const toggle = getByTestId('routine-past-toggle');
    expect(toggle.textContent).toContain('Past · 1');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(getByTestId('routine-past').querySelector('[data-testid=routine-row-course]')).toBeTruthy();
  });
});
