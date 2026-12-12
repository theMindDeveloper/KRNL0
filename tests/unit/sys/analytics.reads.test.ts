/**
 * Decision 74 — the analytics read standard (docs/06-requirements/analytics-cli.md).
 * One describe per F#; scenarios follow the Gherkin section.
 */
import { describe, it, expect, afterAll, beforeAll, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

vi.mock('electron', () => ({
  app: { getName: vi.fn(() => 'krnl0-test'), getPath: vi.fn(() => tmpdir()) },
  ipcMain: { handle: vi.fn() },
  protocol: { handle: vi.fn(), registerSchemesAsPrivileged: vi.fn() },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  shell: { openExternal: vi.fn() },
}));

import { SysFacade } from '../../../src/sys/SysFacade';
import { appendTimeLog, resetTimeLogBackfillMemo } from '../../../src/main/persistence/timelog';
import { localYMD } from '../../../src/shared/ymd';
import { fieldsWithoutUnit, READ_SCHEMA, pageRows } from '../../../src/shared/insight/envelope';
import { rangeOf } from '../../../src/shared/insight/args';
import { GLOSSARY, entryOf, LOAD_BANDS } from '../../../src/shared/insight/glossary';
import { LOAD_SCALE_BPM, MIN_COVERAGE } from '../../../src/shared/health/session';
import { CLI_REGISTRY } from '../../../src/shared/cli/commandRegistry';

const dir = mkdtempSync(join(tmpdir(), 'krnl0-reads-'));
const boardPath = join(dir, 'board.json');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Local time `daysAgo` days back at hh:mm. */
const at = (daysAgo: number, hh: number, mm = 0): Date => {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - daysAgo, hh, mm);
};
const iso = (d: Date): string => d.toISOString();
const ymd = (daysAgo: number): string => localYMD(at(daysAgo, 12));
const isoDow = (d: Date): number => (d.getDay() === 0 ? 7 : d.getDay());

// Board: 10 days of one 50-minute work span at 10:00 plus a 10-minute break,
// a routine "Lecture" 08:00–09:30 every day, a habit due on three weekdays,
// 4 finished tasks (one late), one open task due yesterday.
const mondayAgo = (() => { for (let k = 1; k <= 7; k++) if (at(k, 12).getDay() === 1) return k; return 7; })();
const hist: unknown[] = [];
for (let d = 1; d <= 10; d++) {
  const s = at(d, 10);
  hist.push({ id: `w${d}`, startedAt: iso(s), endedAt: iso(new Date(s.getTime() + 50 * 60_000)), durationMin: 50, label: d % 2 ? 'Physics' : 'Reading chapter 3', completed: true, taskId: d % 2 ? 'phys' : null, kind: 'work' });
  hist.push({ id: `b${d}`, startedAt: iso(new Date(s.getTime() + 50 * 60_000)), endedAt: iso(new Date(s.getTime() + 60 * 60_000)), durationMin: 10, label: '', completed: true, taskId: null, kind: 'break' });
}
const completions = [
  { taskId: 't1', text: 'Write essay', plannedMin: 60, completedAt: iso(at(2, 15)), tag: 'writing' },
  { taskId: 't2', text: 'Lab report', plannedMin: 30, completedAt: iso(at(3, 15)) },
  { taskId: 't3', text: 'Email prof', plannedMin: 10, completedAt: iso(at(4, 15)) },
  { taskId: 'late', text: 'Late one', plannedMin: 20, completedAt: iso(at(0, 9)) },
];
const habitDays = [isoDow(at(mondayAgo, 12)), isoDow(at(mondayAgo + 2, 12)), isoDow(at(mondayAgo + 4, 12))];

beforeAll(() => {
  writeFileSync(boardPath, JSON.stringify({
    version: 1, schemaVersion: 2, viewport: { x: 0, y: 0, zoom: 1 }, edges: [], completions,
    nodes: [
      { id: 'pomo', kind: 'pomo', isMother: true, position: { x: 0, y: 0 }, config: {}, state: { status: 'idle', durationMin: 50, history: hist } },
      { id: 'phys', kind: 'todo.task', isMother: false, position: { x: 0, y: 0 }, config: {}, state: { text: 'Physics', done: false, plannedMin: 60 } },
      { id: 'late', kind: 'todo.task', isMother: false, position: { x: 0, y: 0 }, config: {}, state: { text: 'Late one', done: true, plannedMin: 20 } },
      { id: 'od', kind: 'todo.task', isMother: false, position: { x: 0, y: 0 }, config: {}, state: { text: 'Overdue', done: false, plannedMin: 20 } },
      { id: 'todo', kind: 'todo', isMother: true, position: { x: 0, y: 0 }, config: {}, state: { whenModel: 1, items: [
        { id: 'i1', text: 'Physics', done: false, tag: 'study', taskNodeId: 'phys', completedAt: null },
        { id: 'i2', text: 'Late one', done: true, taskNodeId: 'late', completedAt: iso(at(0, 9)), dueOn: ymd(1) },
        { id: 'i3', text: 'Overdue', done: false, taskNodeId: 'od', completedAt: null, dueOn: ymd(1) },
      ] } },
      { id: 'habits', kind: 'habit', isMother: true, position: { x: 0, y: 0 }, config: {}, state: { habits: [
        { id: 'gym', name: 'Gym', createdAt: iso(at(60, 8)), log: [ymd(mondayAgo), ymd(mondayAgo + 4)], archived: false, color: 'acid', schedule: { kind: 'weekly', days: habitDays } },
        { id: 'lec', name: 'Lecture', createdAt: iso(at(60, 8)), log: [], archived: false, color: 'teal', kind: 'routine', schedule: { kind: 'daily', timeOfDay: '08:00', durationMin: 90 } },
      ] } },
    ],
  }), 'utf-8');
  resetTimeLogBackfillMemo();
});

const sys = (): SysFacade => new SysFacade({ boardPath });
async function read(...argv: string[]): Promise<{ ok: boolean; message: string; env: Record<string, unknown> & { data: Record<string, unknown> } }> {
  const r = await sys().run(argv);
  const env = (argv.includes('--json') && r.ok ? JSON.parse(r.message) : {}) as Record<string, unknown> & { data: Record<string, unknown> };
  return { ok: r.ok, message: r.message, env };
}

describe('F1 envelope on every read', () => {
  it('prints one krnl.read/1 object with range, units and rows', async () => {
    const { env } = await read('analytics', 'days', '--range', '7', '--json');
    expect(env['schema']).toBe(READ_SCHEMA);
    expect(env['range']).toMatchObject({ from: ymd(6), to: ymd(0), days: 7 });
    expect(typeof (env['range'] as { tz: string }).tz).toBe('string');
    expect((env.data['rows'] as unknown[]).length).toBe(7);
    for (const k of ['generatedAt', 'sources', 'demo', 'units', 'notes', 'more', 'truncated']) expect(env).toHaveProperty(k);
  });
});

describe('F2 text and JSON agree', () => {
  it('the brief text shows the focus the JSON holds', async () => {
    const t = await read('analytics', 'brief', '--range', '14');
    const j = await read('analytics', 'brief', '--range', '14', '--json');
    const focus = (j.env.data['focus'] as { focusMin: number }).focusMin;
    expect(focus).toBe(500);
    expect(t.message).toContain('8h20 focus');
  });
});

describe('F3 ranges', () => {
  it('accepts a named range and refuses a reversed one', async () => {
    const ok = await read('analytics', 'brief', '--from', ymd(6), '--to', ymd(0), '--json');
    expect((ok.env['range'] as { days: number }).days).toBe(7);
    const bad = await read('analytics', 'brief', '--from', ymd(0), '--to', ymd(6));
    expect(bad.ok).toBe(false);
    expect(bad.message).toContain('must be on or before');
  });
  it('understands today, yesterday, weekdays and --compare', () => {
    const today = '2026-12-11'; // a Friday
    const r = rangeOf(['--from', 'mon', '--to', 'yesterday', '--compare'], today, 30, { tz: 'UTC' });
    expect(typeof r).toBe('object');
    if (typeof r === 'string') return;
    expect(r.range).toMatchObject({ from: '2026-12-07', to: '2026-12-10', days: 4 });
    expect(r.prev).toMatchObject({ from: '2026-12-03', to: '2026-12-06' });
    expect(rangeOf(['--range', '0'], today, 30)).toContain('1–365');
  });
});

describe('F4 every number has a unit', () => {
  it('no numeric field in any read lacks a glossary entry', async () => {
    const reads = [['brief'], ['days'], ['sessions', '--kind', 'all'], ['tasks'], ['habits'], ['tags'], ['patterns'], ['series', '--by', 'span'], ['series', '--by', 'hour'], ['timeline', '--range', '3']];
    for (const r of reads) {
      const { env } = await read('analytics', ...r, '--json');
      expect(fieldsWithoutUnit(env.data), `${r.join(' ')}: ${fieldsWithoutUnit(env.data).join(',')}`).toEqual([]);
    }
  });
});

describe('F5 explain comes from the constants', () => {
  it('load thresholds equal the session constants', () => {
    const load = entryOf('load')!;
    expect(load.thresholds!['scaleBpm']).toBe(LOAD_SCALE_BPM);
    expect(entryOf('sessionCoverage')!.thresholds!['minCoverage']).toBe(MIN_COVERAGE);
    expect(LOAD_BANDS).toEqual({ calm: 0, steady: 25, high: 50, veryHigh: 75 });
    expect(new Set(GLOSSARY.map((e) => e.id)).size).toBe(GLOSSARY.length);
  });
  it('lists topics and explains one', async () => {
    const all = await read('analytics', 'explain', '--json');
    expect(all.env.data['topics']).toContain('join');
    const one = await read('analytics', 'explain', 'focusMin');
    expect(one.message).toContain('unit: min');
    expect((await read('analytics', 'explain', 'nonsense')).ok).toBe(false);
  });
});

describe('F6 analytics brief', () => {
  it('fits the budget and points deeper', async () => {
    const t = await read('analytics', 'brief', '--range', '365');
    expect(t.message.split('\n').length).toBeLessThanOrEqual(60);
    expect(t.message.length).toBeLessThanOrEqual(4000);
    expect(t.message).toContain('## More');
    expect(t.message).toContain('krnl analytics days');
    const j = await read('analytics', 'brief', '--range', '365', '--json');
    expect(j.message.length).toBeLessThanOrEqual(8000);
    const tasks = j.env.data['tasks'] as { tasksDone: number; overdue: Array<{ task: string }> };
    expect(tasks.tasksDone).toBe(4);
    expect(tasks.overdue.map((o) => o.task)).toEqual(['Overdue']);
  });
});

describe('F7 days include calendar time', () => {
  it('a day with the 08:00–09:30 routine has 90 event minutes', async () => {
    const { env } = await read('analytics', 'days', '--range', '3', '--json');
    const row = (env.data['rows'] as Array<{ date: string; eventsMin: number; firstEventAt: string }>).find((r) => r.date === ymd(1))!;
    expect(row.eventsMin).toBe(90);
    expect(row.firstEventAt).toBe('08:00');
  });
});

describe('F8 sessions from the time log', () => {
  it('an edited span shows its corrected length', async () => {
    const s = at(1, 10);
    appendTimeLog(dir, [{ type: 'span.edited', spanId: 'w1', startedAt: iso(s), endedAt: iso(new Date(s.getTime() + 40 * 60_000)) }]);
    const { env } = await read('analytics', 'sessions', '--range', '2', '--json');
    const w1 = (env.data['rows'] as Array<{ id: string; minutes: number }>).find((r) => r.id === 'w1')!;
    expect(w1.minutes).toBe(40);
  });
});

describe('F9 deadlines in tasks', () => {
  it('a task finished after its deadline did not meet it', async () => {
    const { env } = await read('analytics', 'tasks', '--range', '7', '--json');
    const rows = env.data['rows'] as Array<{ taskId: string; metDeadline: boolean | null; overdue: boolean }>;
    expect(rows.find((r) => r.taskId === 'late')!.metDeadline).toBe(false);
    expect(rows.find((r) => r.taskId === 'od')!.overdue).toBe(true);
  });
});

describe('F10 habits against their schedule', () => {
  it('counts due, done and missed days of a three-day habit', async () => {
    const wide = await read('analytics', 'habits', '--from', ymd(mondayAgo + 4), '--to', ymd(mondayAgo), '--habit', 'gym', '--json');
    const g = (wide.env.data['habits'] as Array<{ due: number; done: number; rate: number; missed: string[] }>)[0]!;
    expect(g).toMatchObject({ due: 3, done: 2, rate: 0.67 });
    expect(g.missed).toEqual([ymd(mondayAgo + 2)]);
  });
  it('leaves routines out', async () => {
    const { env } = await read('analytics', 'habits', '--json');
    expect((env.data['habits'] as Array<{ name: string }>).map((h) => h.name)).toEqual(['Gym']);
  });
});

describe('F11 one tag rule', () => {
  it('an untagged "Reading chapter 3" span is reading everywhere', async () => {
    const tags = await read('analytics', 'tags', '--range', '14', '--json');
    const ids = (tags.env.data['tags'] as Array<{ tag: string }>).map((t) => t.tag);
    expect(ids).toContain('reading');
    const ses = await read('analytics', 'sessions', '--range', '14', '--json');
    for (const r of ses.env.data['rows'] as Array<{ task: string; tag: string }>) if (r.task === 'Reading chapter 3') expect(r.tag).toBe('reading');
    const month = localYMD(at(2, 12)).slice(0, 7);
    const tr = await sys().run(['time', 'report', '--month', month, '--by', 'tag', '--json']);
    const rows = (JSON.parse(tr.message) as { rows: Array<{ tag: string }> }).rows.map((r) => r.tag);
    expect(rows).toContain('reading');
  });
});

describe('F12 patterns reach the CLI', () => {
  it('analytics patterns gives weekday, hour, grid and month', async () => {
    const { env } = await read('analytics', 'patterns', '--range', '14', '--json');
    expect((env.data['dow'] as unknown[]).length).toBe(7);
    expect((env.data['hour'] as Array<{ hour: number; focusMin: number }>)[10]!.focusMin).toBeGreaterThan(0);
    expect((env.data['grid'] as number[][]).length).toBe(7);
    expect(env.data['best']).toMatchObject({ hour: 10 });
  });
  it('show --view patterns keeps the old keys and adds buckets; --metric is read', async () => {
    const r = await sys().run(['analytics', 'show', '--view', 'patterns', '--json']);
    const d = JSON.parse(r.message) as Record<string, unknown>;
    for (const k of ['range', 'totals', 'open', 'byDay', 'dow', 'hour', 'month']) expect(d).toHaveProperty(k);
    const c = JSON.parse((await sys().run(['analytics', 'show', '--view', 'calendar', '--metric', 'focusMin', '--json'])).message) as { metric: string; values: Array<{ value: number }> };
    expect(c.metric).toBe('focusMin');
    expect(c.values.some((v) => v.value === 50)).toBe(true);
    expect((await sys().run(['analytics', 'show', '--metric', 'bogus'])).ok).toBe(false);
  });
});

describe('F13 series joined on time', () => {
  it('a span after the routine knows the event minutes before it', async () => {
    const { env } = await read('analytics', 'series', '--by', 'span', '--sources', 'focus,events', '--range', '3', '--json');
    const row = (env.data['rows'] as Array<{ date: string; eventsMinBefore: number; indexInDay: number; kind: string }>).find((r) => r.date === ymd(2))!;
    expect(row).toMatchObject({ eventsMinBefore: 90, indexInDay: 1, kind: 'work' });
  });
  it('keeps only the sources asked for, and --fields picks columns', async () => {
    const { env } = await read('analytics', 'series', '--by', 'day', '--sources', 'habits', '--range', '3', '--json');
    expect(Object.keys((env.data['rows'] as Array<Record<string, unknown>>)[0]!)).toEqual(['date', 'dow', 'habitsDone', 'habitsDue', 'habitsMissed']);
    const f = await read('analytics', 'series', '--by', 'day', '--fields', 'date,focusMin', '--range', '3', '--json');
    expect(Object.keys((f.env.data['rows'] as Array<Record<string, unknown>>)[0]!)).toEqual(['date', 'focusMin']);
    const csv = await sys().run(['analytics', 'series', '--by', 'day', '--fields', 'date,focusMin', '--range', '2', '--csv']);
    expect(csv.message.split('\n')[0]).toBe('date,focusMin');
  });
  it('refuses more than 14 days by hour and unknown sources', async () => {
    expect((await read('analytics', 'series', '--by', 'hour', '--range', '30')).ok).toBe(false);
    expect((await read('analytics', 'series', '--sources', 'nope')).ok).toBe(false);
  });
});

describe('F14 timeline in order', () => {
  it('sorts entries by time; habit ticks have no time', async () => {
    const { env } = await read('analytics', 'timeline', '--date', ymd(mondayAgo), '--json');
    const rows = env.data['rows'] as Array<{ at: string | null; type: string }>;
    const timed = rows.filter((r) => r.at).map((r) => r.at!);
    expect([...timed].sort()).toEqual(timed);
    expect(rows.find((r) => r.type === 'habit.done')!.at).toBeNull();
    expect(rows.some((r) => r.type === 'routine')).toBe(true);
    expect((await read('analytics', 'timeline', '--range', '8')).ok).toBe(false);
  });
});

describe('F15 one span source', () => {
  it('days focus per day equals the engine (window) figures on a backfilled log', async () => {
    const days = await read('analytics', 'days', '--range', '14', '--json');
    const show = JSON.parse((await sys().run(['analytics', 'show', '--range', '14', '--json'])).message) as { byDay: Array<{ date: string; focusMin: number }> };
    const engine = new Map(show.byDay.map((d) => [d.date, d.focusMin]));
    for (const r of days.env.data['rows'] as Array<{ date: string; focusMin: number }>) {
      if (r.date === ymd(1)) continue; // w1 was edited in the time log (F8): the log is the newer truth
      expect(r.focusMin, r.date).toBe(engine.get(r.date) ?? 0);
    }
  });
});

describe('F19 suggestions slot', () => {
  it('the brief carries an empty suggestions list until the coach exists', async () => {
    const { env } = await read('analytics', 'brief', '--json');
    expect(env.data['suggestions']).toEqual([]);
  });
});

describe('F20 lists are cut at a whole row', () => {
  it('pages rows and gives the next command', () => {
    const rows = Array.from({ length: 120 }, (_, i) => ({ i }));
    const p = pageRows(rows, 50, 0, 'krnl analytics sessions --range 90');
    expect(p.rows).toHaveLength(50);
    expect(p.truncated).toEqual({ shown: 50, total: 120, next: 'krnl analytics sessions --range 90 --offset 50' });
    const big = Array.from({ length: 400 }, (_, i) => ({ i, pad: 'x'.repeat(100) }));
    const q = pageRows(big, 500, 0, 'c');
    expect(JSON.stringify(q.rows).length).toBeLessThanOrEqual(16_000);
    expect(q.truncated!.next).toBe(`c --offset ${q.rows.length}`);
  });
  it('the CLI applies --limit', async () => {
    const { env } = await read('analytics', 'sessions', '--range', '10', '--limit', '3', '--json');
    expect((env.data['rows'] as unknown[]).length).toBe(3);
    expect((env['truncated'] as { next: string }).next).toContain('--offset 3');
  });
});

describe('F21 old shapes stay, tasksDone is right', () => {
  it('totals keeps its keys and counts the ledger', async () => {
    const t = JSON.parse((await sys().run(['analytics', 'totals', '--json'])).message) as Record<string, unknown>;
    for (const k of ['range', 'tasksDone', 'habitCheckins', 'focusMin', 'sessions', 'breakMin']) expect(t).toHaveProperty(k);
    expect(t['tasksDone']).toBe(4);
    const s = JSON.parse((await sys().run(['analytics', 'summary', '--json'])).message) as { headline: string };
    expect(s.headline).toContain('finished 4 tasks');
  });
});

describe('F22 recap without the window', () => {
  it('prints last week from stored data', async () => {
    const r = await sys().run(['recap', 'week']);
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/^last week \(/);
    expect((await sys().run(['recap', 'today'])).message).toMatch(/^today \(/);
    expect((await sys().run(['recap', 'show'])).ok).toBe(false);
  });
});

describe('F23 help lists the new reads', () => {
  it('the analytics group has every read', () => {
    const names = CLI_REGISTRY.find((g) => g.group === 'analytics')!.subcommands.map((s) => s.name);
    for (const r of ['brief', 'days', 'sessions', 'tasks', 'habits', 'tags', 'patterns', 'series', 'timeline', 'explain']) expect(names).toContain(r);
  });
});
