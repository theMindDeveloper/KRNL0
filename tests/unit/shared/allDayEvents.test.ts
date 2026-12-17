// Decision 87: events without a clock time, and far ones that are not over.
import { describe, expect, it } from 'vitest';
import { habitAdd, routineSetAllDay, routineSetOn } from '../../../src/renderer/components/nodes/HabitNode/commands';
import { routineStatus } from '../../../src/renderer/components/nodes/HabitNode/RoutineShelf';
import { allDayEventOn, dayRangeWords, isAllDayEvent, isOneTimeEvent, lastRoutineDate, nextEventDay, routineOccurrence, type Habit, type HabitState } from '../../../src/renderer/components/nodes/HabitNode/types';
import { eventEndedAt } from '../../../src/shared/finishedCards';
import { parsePlan, applyPlan, readBoard, boardWords, type ABoard } from '../../../src/shared/arrange';

const empty = { habits: [] } as unknown as HabitState;
const add = (args: Record<string, unknown>): Habit => habitAdd(empty, { name: 'X', kind: 'routine', ...args } as never).habits[0]!;
const TODAY = '2026-12-17';

describe('an event far away', () => {
  it('on 13 February says its date on 17 December, not "Ended"', () => {
    const h = add({ schedule: { kind: 'weekly', days: [6], timeOfDay: '08:00', durationMin: 60 }, on: '2027-02-13' });
    expect(routineStatus(h, TODAY, 600)).toEqual({ kind: 'next', date: '2027-02-13', at: 480 });
    expect(nextEventDay(h, TODAY)).toBe('2027-02-13');
    expect(nextEventDay(h, '2027-02-14')).toBeNull();
  });
});

describe('an all-day event', () => {
  const break_ = add({ name: 'Vorlesungsfrei', on: '2026-12-23', until: '2027-01-02' });
  it('has days and no time, so nothing that counts hours sees it', () => {
    expect([isAllDayEvent(break_), isOneTimeEvent(break_)]).toEqual([true, true]);
    expect(routineOccurrence(break_, '2026-12-25')).toBeNull();
    expect(['2026-12-22', '2026-12-23', '2027-01-02', '2027-01-03'].map((d) => allDayEventOn(break_, d))).toEqual([false, true, true, false]);
    expect(dayRangeWords('2026-12-23', '2027-01-02')).toBe('Wed 23 Dec to Sat 2 Jan');
  });
  it('is coming, then on its third day, then over', () => {
    expect(routineStatus(break_, TODAY, 0)).toMatchObject({ kind: 'next', date: '2026-12-23' });
    expect(routineStatus(break_, '2026-12-25', 0)).toEqual({ kind: 'allday', day: 3, of: 11 });
    expect(routineStatus(break_, '2027-01-03', 0)).toEqual({ kind: 'ended', date: '2027-01-02' });
    expect(eventEndedAt(break_, new Date(2026, 11, 30).getTime())).toBeNull();
    expect(eventEndedAt(break_, new Date(2027, 0, 3, 1).getTime())).not.toBeNull();
    expect(lastRoutineDate(break_, '2027-03-01')).toBe('2027-01-02');
  });
  it('refuses a last day before the first', () => {
    expect(habitAdd(empty, { name: 'X', kind: 'routine', on: '2026-12-23', until: '2026-12-20' }).habits).toHaveLength(0);
  });
  it('a timed event becomes one, and back to repeating', () => {
    const timed = add({ schedule: { kind: 'weekly', days: [3], timeOfDay: '08:00', durationMin: 60 }, on: '2026-12-23' });
    const st = routineSetAllDay({ habits: [timed] } as unknown as HabitState, { id: timed.id, from: '2026-12-23', to: '2027-01-02' });
    expect(isAllDayEvent(st.habits[0]!)).toBe(true);
    const off = routineSetOn(st, { id: timed.id, date: null }).habits[0]!;
    expect([off.startsOn, off.endsOn]).toEqual([undefined, undefined]);
    // A series that was ended keeps its end.
    const series = { ...timed, startsOn: undefined, endsOn: '2027-02-13' } as unknown as Habit;
    expect(routineSetOn({ habits: [series] } as unknown as HabitState, { id: timed.id, date: null }).habits[0]!.endsOn).toBe('2027-02-13');
  });
});

describe('events as steps of a topic (the exam after its registration)', () => {
  const period = { ...add({ name: '1. Prüfungszeitraum', on: '2027-01-25', until: '2027-02-13' }), id: 'h-period' };
  const grades = { ...add({ name: 'Notenverbuchung', on: '2027-01-25', until: '2027-03-08' }), id: 'h-grades' };
  const board = { nodes: [
    { id: 'm-todo', kind: 'todo', isMother: true, position: { x: 0, y: 0 }, state: { items: [] }, config: {} },
    { id: 'm-habit', kind: 'habit', isMother: true, position: { x: 560, y: 0 }, state: { habits: [period, grades] }, config: {} },
  ], edges: [] } as unknown as ABoard;
  const now = () => new Date(2026, 11, 17, 12);
  const plan = parsePlan({ topics: [{ title: 'Prüfungen', tasks: [
    { text: 'Prüfungsanmeldung' },
    { ref: '1. Prüfungszeitraum', after: ['Prüfungsanmeldung'] },
    { text: 'Notenverbuchung', after: ['1. Prüfungszeitraum'] }] }] });
  it('makes their cards in the frame, with lines, and no second thing of the same name', () => {
    if (!plan.ok) throw new Error(plan.errors.join());
    const r = applyPlan(board, plan.plan, { now });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.board.nodes.filter((n) => n.kind === 'todo.task')).toHaveLength(1);
    expect(r.board.nodes.filter((n) => n.kind === 'habit.lane')).toHaveLength(2);
    expect(r.board.edges).toHaveLength(2);
    expect(r.board.edges.every((e) => e.from.event === 'link')).toBe(true);
    const f = readBoard(r.board, { now }).frames[0]!;
    expect(f.steps[0]!.map((c) => c.text)).toEqual(['Prüfungsanmeldung', '1. Prüfungszeitraum', 'Notenverbuchung']);
    expect(boardWords(readBoard(r.board, { now }), (id) => id)).toContain('Mon 25 Jan to Sat 13 Feb');
    const again = applyPlan(r.board, plan.plan, { now });
    if (!again.ok) throw new Error(again.errors.join());
    expect([again.board.nodes.length, again.board.edges.length]).toEqual([r.board.nodes.length, 2]);
  });
});
