// Views module (Decision 69, views-api.md F1, F2, NF1): what other services
// read through the KRNL0 server's Views API. Fixed boards and moments; every
// view is checked against the version-1 schema the server promises.

import { describe, expect, it } from 'vitest';
import { buildView, isoAt, VIEW_NAMES, type TimerView, type TodayView, type WeekView } from '../../../src/shared/views/build';
import { boardFromDoc } from '../../../src/shared/views/board';
import { viewSchema } from '../../../src/shared/views/schema';
import type { Board } from '../../../src/shared/types';

const TZ = 'Europe/Berlin';
// Thursday 3 December 2026, 09:12 in Berlin (UTC+1).
const NOW = Date.UTC(2026, 11, 3, 8, 12);
const REF = { id: 'b1', name: 'Home' };

const item = (id: string, text: string, extra: Record<string, unknown> = {}) => ({
  id, text, done: false, createdAt: '2026-12-01T08:00:00.000Z', completedAt: null, taskNodeId: null, ...extra,
});

function board(o: { items?: unknown[]; pomo?: Record<string, unknown>; habits?: unknown[] } = {}): Board {
  const nodes: unknown[] = [
    { id: 'todo', kind: 'todo', isMother: true, x: 0, y: 0, state: { items: o.items ?? [] }, config: {} },
    { id: 'habit', kind: 'habit', isMother: true, x: 0, y: 0, state: { habits: o.habits ?? [] }, config: {} },
  ];
  if (o.pomo) nodes.push({ id: 'pomo', kind: 'pomo', isMother: true, x: 0, y: 0, state: o.pomo, config: { mode: 'pomo', sessionMin: 25, shortBreakMin: 5 } });
  const b = boardFromDoc({ schemaVersion: 2, nodes, edges: [] });
  if (!b) throw new Error('fixture is not a board');
  return b as Board;
}

const opts = (nowMs = NOW) => ({ nowMs, timeZone: TZ, board: REF });

describe('isoAt', () => {
  it('writes the zone offset, summer and winter', () => {
    expect(isoAt(NOW, TZ)).toBe('2026-12-03T09:12:00+01:00');
    expect(isoAt(Date.UTC(2026, 6, 1, 10, 0, 30), TZ)).toBe('2026-07-01T12:00:30+02:00');
    expect(isoAt(Date.UTC(2026, 6, 1, 10, 0), 'America/New_York')).toBe('2026-07-01T06:00:00-04:00');
  });
});

describe('today (F1, F2)', () => {
  it('lists today\'s plans in the app\'s order: timed, overdue, due, on today', () => {
    const b = board({
      items: [
        item('a', 'On today', { onDay: '2026-12-03' }),
        // A Deadline with its own When (Decision 40: dueOn alone is read as a When by migration).
        item('b', 'Due today', { dueOn: '2026-12-03', onDay: '2026-12-02' }),
        item('c', 'Overdue', { dueOn: '2026-12-01', onDay: '2026-12-01' }),
        item('d', 'Send the invoice', { scheduledFor: '2026-12-03T10:00' }),
        item('e', 'Some day'),
      ],
    });
    const v = buildView('today', b, opts()) as TodayView;
    expect(v.plans.map((p) => p.text)).toEqual(['Send the invoice', 'Overdue', 'Due today', 'On today']);
    expect(v.plans[0]).toMatchObject({ time: '10:00', flag: null });
    expect(v.plans[1]).toMatchObject({ time: null, flag: 'overdue' });
    expect(v.date).toEqual({ ymd: '2026-12-03', label: 'Thu 3 Dec', weekday: 'Thursday' });
    expect(v.board).toEqual(REF);
    expect(viewSchema.safeParse(v).success).toBe(true);
  });

  it('carries only what version 1 names: no notes, tags or other fields', () => {
    const b = board({ items: [item('a', 'Private plan', { onDay: '2026-12-03', note: 'secret note', tag: 'work' })] });
    const text = JSON.stringify(buildView('today', b, opts()));
    expect(text).not.toContain('secret note');
    expect(text).not.toContain('"tag"');
  });

  it('the next change is the timer\'s end when it comes first', () => {
    const b = board({ pomo: { status: 'running', startedAt: '2026-12-03T08:12:00.000Z', durationMin: 25, breakMin: 5, label: 'Write report', sessionsCompleted: 0, activeTaskId: null, history: [], pausedAt: null, sessionWorkSec: 0, pausedElapsedMs: 0 } });
    const v = buildView('today', b, opts()) as TodayView;
    expect(v.timer).toMatchObject({ status: 'focus', label: 'Write report', endsAt: '2026-12-03T09:37:00+01:00', endsLabel: '09:37' });
    expect(v.nextChangeAt).toBe('2026-12-03T09:37:00+01:00');
    // After the end it says so, and the next change is midnight.
    const after = buildView('today', b, opts(Date.UTC(2026, 11, 3, 8, 40))) as TodayView;
    expect(after.timer.status).toBe('over');
    expect(after.nextChangeAt).toBe('2026-12-04T00:00:00+01:00');
  });

  it('a break whose time is up is over: idle, not a break that ended hours ago', () => {
    const b = board({ pomo: { status: 'break', startedAt: '2026-12-03T08:00:00.000Z', durationMin: 25, breakMin: 5, label: 'Write report', sessionsCompleted: 1, activeTaskId: null, history: [], pausedAt: null, sessionWorkSec: 0, pausedElapsedMs: 0 } });
    const during = buildView('today', b, opts(Date.UTC(2026, 11, 3, 8, 2))) as TodayView;
    expect(during.timer).toMatchObject({ status: 'break', endsLabel: '09:05' });
    const later = buildView('today', b, opts(Date.UTC(2026, 11, 3, 20, 0))) as TodayView;
    expect(later.timer).toMatchObject({ status: 'idle', endsAt: null });
  });

  it('a routine event becomes an agenda item with labels and moments', () => {
    const b = board({
      habits: [{ id: 'r1', name: 'Team call', kind: 'routine', place: 'Zoom', createdAt: '2026-11-01T00:00:00.000Z', log: [], archived: false, color: 'acid', schedule: { kind: 'daily', timeOfDay: '10:00', durationMin: 30 } }],
    });
    const v = buildView('today', b, opts()) as TodayView;
    expect(v.agenda[0]).toMatchObject({ title: 'Team call', place: 'Zoom', startLabel: '10:00', endLabel: '10:30', start: '2026-12-03T10:00:00+01:00', end: '2026-12-03T10:30:00+01:00', kind: 'event' });
    expect(v.tomorrow[0]).toMatchObject({ start: '2026-12-04T10:00:00+01:00' });
    expect(v.nextChangeAt).toBe('2026-12-03T10:00:00+01:00');
  });

  it('habits with counts and the week, Monday first', () => {
    const b = board({
      habits: [{ id: 'h1', name: 'Read', createdAt: '2026-11-01T00:00:00.000Z', log: ['2026-12-01', '2026-12-02'], archived: false, color: 'acid' }],
    });
    const v = buildView('today', b, opts()) as TodayView;
    expect(v.habits[0]).toMatchObject({ name: 'Read', done: false, streak: 2, streakUnit: 'day' });
    expect(v.habits[0]?.week).toEqual([false, true, true, false, false, false, false]);
    expect(v.habitsCount).toBe(1);
  });

  it('stays the same between real changes (only generatedAt moves)', () => {
    const b = board({ items: [item('a', 'On today', { onDay: '2026-12-03' })] });
    const { generatedAt: _a, ...one } = buildView('today', b, opts());
    const { generatedAt: _b, ...two } = buildView('today', b, opts(NOW + 7 * 60_000));
    expect(two).toEqual(one);
  });

  it('caps lists at 100 and keeps the full count', () => {
    const items = Array.from({ length: 130 }, (_, i) => item(`p${i}`, `Plan ${i}`, { onDay: '2026-12-03' }));
    const v = buildView('today', board({ items }), opts()) as TodayView;
    expect(v.plans).toHaveLength(100);
    expect(v.plansCount).toBe(130);
    expect(viewSchema.safeParse(v).success).toBe(true);
  });
});

describe('week and timer (F2)', () => {
  it('week: seven days from Monday, today marked, changes at midnight', () => {
    const b = board({ items: [item('a', 'Market', { onDay: '2026-12-05' })] });
    const v = buildView('week', b, opts()) as WeekView;
    expect(v.days.map((d) => d.ymd)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(v.days[3]?.today).toBe(true);
    expect(v.days[5]?.items).toEqual([{ title: 'Market', time: null }]);
    expect(v.nextChangeAt).toBe('2026-12-04T00:00:00+01:00');
  });

  it('timer alone: idle on an empty board', () => {
    const v = buildView('timer', board(), opts()) as TimerView;
    expect(v.timer.status).toBe('idle');
    expect(Object.keys(v).sort()).toEqual(['board', 'date', 'generatedAt', 'nextChangeAt', 'timeZone', 'timer', 'version', 'view']);
  });

  it('every view of every fixture passes the version-1 schema', () => {
    const boards = [board(), board({ items: [item('a', 'x', { onDay: '2026-12-03' })] })];
    for (const b of boards) for (const name of VIEW_NAMES) {
      const r = viewSchema.safeParse(buildView(name, b, opts()));
      expect(r.success, `${name}: ${r.success ? '' : JSON.stringify(r.error.issues[0])}`).toBe(true);
    }
  });
});
