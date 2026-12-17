/**
 * A week with one of everything the hours can show, at a fixed time, for tests
 * that compare how the Calendar is drawn: plans side by side, open-ended, done,
 * missed, over time, past midnight and very short; events that repeat, happen
 * once, are skipped or come from another calendar; habits, recorded time, a
 * plan for any time, a deadline, and (through window.krnl) nights and a nap.
 */
export const NOW = '2026-05-13T14:20:00';

const task = (id: string, text: string, scheduledFor: string | null, plannedMin: number, extra: Record<string, unknown> = {}) => ({
  id, kind: 'todo.task', isMother: false, position: { x: 0, y: 0 }, config: { showDuration: true },
  state: { eta: '', sequenceNumber: 1, layer: 0, createdAt: '2026-05-01T00:00:00.000Z', parentTodoId: 'mother-todo', parentTaskId: null, todoItemId: null, pomoSessionsCompleted: 0, secondsAccumulated: 0, currentSessionElapsedSec: 0, text, plannedMin, durationMin: plannedMin, done: false, kind: 'event', scheduledFor, ...extra },
});
const habit = (id: string, name: string, color: string, timeOfDay: string, extra: Record<string, unknown> = {}) => ({
  id, name, color, createdAt: '2026-05-01T00:00:00.000Z', log: ['2026-05-11'], archived: false, schedule: { kind: 'daily', timeOfDay, durationMin: 20 }, ...extra,
});
const event = (id: string, name: string, color: string, days: number[], timeOfDay: string, durationMin: number, extra: Record<string, unknown> = {}) => ({
  id, name, color, kind: 'routine', createdAt: '2026-05-01T00:00:00.000Z', log: [], archived: false, schedule: { kind: 'weekly', days, timeOfDay, durationMin }, ...extra,
});
const iso = (s: string): string => new Date(s).toISOString();

export function richBoard(): unknown {
  return {
    version: 1, schemaVersion: 2, savedAt: '', viewport: { x: 0, y: 0, zoom: 1 }, edges: [], layoutMode: 'canvas',
    calendarLinks: [{ id: 'l1', kind: 'ics', name: 'Work', color: 'amber', on: true, url: 'https://example.test/a.ics', events: [
      { id: 'x1', title: 'Standup with the whole team', start: '2026-05-12T09:00', end: '2026-05-12T10:00', allDay: false, place: 'Room 4' },
      { id: 'x2', title: 'Offsite', start: '2026-05-15', end: '2026-05-16', allDay: true },
      { id: 'x3', title: 'Call', start: '2026-05-13T16:00', end: '2026-05-13T16:15', allDay: false },
    ] }],
    nodes: [
      { id: 'mother-todo', kind: 'todo', isMother: true, position: { x: 0, y: 0 }, config: {}, state: { items: [
        { id: 'i1', text: 'Any time plan', done: false, onDay: '2026-05-13', taskNodeId: null },
        { id: 'i2', text: 'Hand in the essay', done: false, dueOn: '2026-05-14', taskNodeId: null },
      ] } },
      { id: 'mother-habit', kind: 'habit', isMother: true, position: { x: 0, y: 0 }, config: {}, state: { habits: [
        habit('h1', 'Read', 'acid', '07:30'), habit('h2', 'Water', 'cyan', '12:00', { amount: { target: 8, unit: 'glasses' }, counts: { '2026-05-13': 3 } }),
        event('e1', 'B112 Front-End Development (PÜ) – WH C 442', 'lilac', [1, 4], '14:00', 90),
        event('e2', 'Lecture', 'teal', [3], '10:00', 60, { exceptions: [{ date: '2026-05-13', skip: true }] }),
        event('e3', 'Dentist', 'rose', [5], '15:00', 30, { startsOn: '2026-05-15', endsOn: '2026-05-15' }),
        event('e4', 'Night shift', 'moss', [2], '22:00', 360),
      ] } },
      { id: 'mother-pomo', kind: 'pomo', isMother: true, position: { x: 0, y: 0 }, config: { workMin: 25, shortBreakMin: 5, longBreakMin: 15, longBreakEvery: 4 }, state: { status: 'idle', mode: 'work', startedAt: null, activeTaskId: null, label: '', pausedAt: null, history: [
        { id: 's1', kind: 'work', label: 'Essay', taskId: 't1', startedAt: iso('2026-05-12T11:10:00'), endedAt: iso('2026-05-12T12:40:00'), durationMin: 90 },
        { id: 's2', kind: 'break', label: '', taskId: null, startedAt: iso('2026-05-12T12:40:00'), endedAt: iso('2026-05-12T12:50:00'), durationMin: 10 },
        { id: 's3', kind: 'work', label: 'Deep work', taskId: null, startedAt: iso('2026-05-13T13:00:00'), endedAt: iso('2026-05-13T13:45:00'), durationMin: 45 },
      ] } },
      task('t1', 'Write the essay about the long history of maps', '2026-05-12T11:00', 60),
      task('t2', 'Algorithms exercise', '2026-05-13T15:00', 90),
      task('t3', 'Read chapter B', '2026-05-13T15:30', 60),
      task('t4', 'Call mum', '2026-05-13T15:40', 15),
      task('t5', 'Open ended tinkering', '2026-05-14T18:00', 60, { timeOpen: true }),
      task('t6', 'Done thing', '2026-05-11T09:00', 45, { done: true }),
      task('t7', 'Late film', '2026-05-15T22:30', 180),
      task('t8', 'Tiny', '2026-05-16T08:00', 10),
      task('t9', 'Beside the lecture', '2026-05-14T14:30', 60),
    ],
  };
}

const night = (day: string, next: string): Record<string, unknown> => ({ start: iso(`${day}T23:20:00`), end: iso(`${next}T07:10:00`), nap: false, minutesAsleep: 440, stages: 'a10l40d60l50r30l80d40l60r40a5l40r15' });
export const richSleep = {
  any: true, usualMin: 440,
  spans: [night('2026-05-11', '2026-05-12'), night('2026-05-12', '2026-05-13'), night('2026-05-13', '2026-05-14'), { start: iso('2026-05-14T13:00:00'), end: iso('2026-05-14T13:40:00'), nap: true, minutesAsleep: 35 }],
};
