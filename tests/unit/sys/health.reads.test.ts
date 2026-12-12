/**
 * Decision 74 — Health on the read standard (analytics-cli.md F4, F5, F16–F20).
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { mkdtempSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

vi.mock('electron', () => ({
  app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), getPath: vi.fn(() => tmpdir()), on: vi.fn() },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

import { SysFacade } from '../../../src/sys/SysFacade';
import { HealthStore } from '../../../src/main/health/store';
import { fieldsWithoutUnit, READ_SCHEMA } from '../../../src/shared/insight/envelope';
import { entryOf } from '../../../src/shared/insight/glossary';
import { LOAD_SCALE_BPM, bandOf } from '../../../src/shared/health/session';
import type { HealthPort } from '../../../src/shared/health/port';
import { sessionsMatching } from '../../../src/sys/commands/health';

const dir = mkdtempSync(join(tmpdir(), 'krnl0-hreads-'));
const boardPath = join(dir, 'board.json');
let asked = 0;
const port = { requestAssistantConsent: () => { asked++; } } as unknown as HealthPort;
const user = (): SysFacade => new SysFacade({ boardPath, hasOpenRenderer: () => false });
const assistant = (): SysFacade => new SysFacade({ boardPath, hasOpenRenderer: () => false, byAssistant: true, health: port });
const setAssistant = (v: 'allowed' | 'denied' | undefined): void => {
  new HealthStore(join(dir, 'health')).patchState(v ? { assistant: v } : { assistant: undefined, assistantAt: undefined });
};
const json = (m: string): { schema: string; range: { days: number }; sources: Record<string, string>; demo: boolean; notes: string[]; data: Record<string, unknown> } => JSON.parse(m);

beforeAll(async () => {
  // One real timer span yesterday 10:00–10:50: Health scores it against the demo heart rate.
  const n = new Date();
  const a = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1, 10, 0);
  const span = { id: 'real-1', startedAt: a.toISOString(), endedAt: new Date(a.getTime() + 50 * 60_000).toISOString(), durationMin: 50, label: 'Thesis', completed: true, taskId: null, kind: 'work' };
  writeFileSync(boardPath, JSON.stringify({ nodes: [{ id: 'pomo', kind: 'pomo', isMother: true, position: { x: 0, y: 0 }, config: {}, state: { status: 'idle', history: [span] } }], edges: [] }));
  expect((await user().run(['health', 'demo', '--range', '30'])).ok).toBe(true);
});

describe('F18 health on the standard', () => {
  it('every health read prints the krnl.read/1 envelope', async () => {
    for (const r of [['brief'], ['days'], ['sessions'], ['tags'], ['insights'], ['nights'], ['day', 'yesterday']]) {
      const res = await user().run(['health', ...r, '--json']);
      expect(res.ok, r.join(' ')).toBe(true);
      const env = json(res.message);
      expect(env.schema).toBe(READ_SCHEMA);
      expect(env.demo).toBe(true);
      expect(Array.isArray(env.data)).toBe(false);
    }
  });
  it('takes --from/--to and one default range for brief and insights', async () => {
    const r = json((await user().run(['health', 'days', '--from', 'mon', '--to', 'today', '--json'])).message);
    expect(r.range.days).toBeGreaterThanOrEqual(1);
    expect(json((await user().run(['health', 'brief', '--json'])).message).range.days).toBe(30);
    expect(json((await user().run(['health', 'insights', '--json'])).message).range.days).toBe(30);
    expect((await user().run(['health', 'sessions', '--range', '0'])).ok).toBe(false);
  });
  it('an exact session id wins over ids that start with it', async () => {
    const list = [{ id: 'w1' }, { id: 'w10' }, { id: 'w11' }];
    expect(sessionsMatching(list, 'w1')).toEqual([{ id: 'w1' }]);
    expect(sessionsMatching(list, 'w')).toHaveLength(3);
    const rows = (json((await user().run(['health', 'sessions', '--range', '30', '--json'])).message).data['rows'] as Array<{ id: string }>);
    const one = await user().run(['health', 'session', rows[0]!.id, '--json']);
    expect((json(one.message).data['session'] as { id: string }).id).toBe(rows[0]!.id);
  });
  it('health days gives one row per day', async () => {
    const env = json((await user().run(['health', 'days', '--range', '5', '--json'])).message);
    expect((env.data['rows'] as unknown[]).length).toBe(5);
  });
});

describe('F4 health numbers have units', () => {
  it('no numeric field lacks a glossary entry', async () => {
    for (const r of [['brief'], ['days'], ['sessions'], ['tags'], ['insights'], ['nights'], ['day', 'yesterday']]) {
      const env = json((await user().run(['health', ...r, '--json'])).message);
      expect(fieldsWithoutUnit(env.data), `${r.join(' ')}: ${fieldsWithoutUnit(env.data).join(',')}`).toEqual([]);
    }
  });
});

describe('F5 health explain from the constants', () => {
  it('load and band words agree with the engine', async () => {
    const env = json((await user().run(['health', 'explain', 'load', '--json'])).message);
    expect((env.data['thresholds'] as Record<string, number>)['scaleBpm']).toBe(LOAD_SCALE_BPM);
    const t = entryOf('band')!.thresholds!;
    expect(bandOf(Number(t['steadyFrom']))).toBe('steady');
    expect(bandOf(Number(t['highFrom']))).toBe('high');
    expect(bandOf(Number(t['veryHighFrom']))).toBe('very high');
    expect(bandOf(Number(t['steadyFrom']) - 1)).toBe('calm');
  });
});

describe('F16 health inside analytics reads', () => {
  it('the user gets health columns joined on days, spans and hours', async () => {
    const day = json((await user().run(['analytics', 'series', '--by', 'day', '--sources', 'focus,health', '--range', '3', '--json'])).message);
    expect(day.sources['health']).toBe('user');
    expect((day.data['rows'] as Array<Record<string, unknown>>)[0]).toHaveProperty('readiness');
    const hour = json((await user().run(['analytics', 'series', '--by', 'hour', '--sources', 'health', '--range', '1', '--json'])).message);
    expect((hour.data['rows'] as Array<Record<string, unknown>>).some((r) => r['medianHrBpm'] !== null)).toBe(true);
  });
  it('an assistant not asked yet gets no health columns, a note, and the question shows', async () => {
    setAssistant(undefined);
    const before = asked;
    const r = await assistant().run(['analytics', 'series', '--by', 'day', '--sources', 'focus,health', '--range', '3', '--json']);
    expect(r.ok).toBe(true);
    const env = json(r.message);
    expect(env.sources['health']).toBe('unasked');
    expect((env.data['rows'] as Array<Record<string, unknown>>)[0]).not.toHaveProperty('readiness');
    expect(env.notes.join(' ')).toMatch(/Ask them once/);
    expect(asked).toBe(before + 1);
  });
  it('denied stays denied: no columns, no question', async () => {
    setAssistant('denied');
    const before = asked;
    const env = json((await assistant().run(['analytics', 'series', '--by', 'span', '--sources', 'health', '--range', '3', '--json'])).message);
    expect(env.sources['health']).toBe('denied');
    expect(env.notes.join(' ')).toMatch(/chose not to share/);
    expect((env.data['rows'] as Array<Record<string, unknown>>).every((x) => !('load' in x))).toBe(true);
    expect(asked).toBe(before);
  });
  it('allowed gives the columns', async () => {
    setAssistant('allowed');
    // Demo sessions live in the health folder, not the time log, so the day grain carries them.
    const env = json((await assistant().run(['analytics', 'series', '--by', 'day', '--sources', 'focus,health', '--range', '7', '--json'])).message);
    expect(env.sources['health']).toBe('allowed');
    expect((env.data['rows'] as Array<Record<string, unknown>>).some((x) => typeof x['meanLoad'] === 'number')).toBe(true);
  });
});

describe('F13 + F16 span rows carry their health score', () => {
  it('the user sees load beside the timer span, joined on its id', async () => {
    const env = json((await user().run(['analytics', 'series', '--by', 'span', '--sources', 'focus,health', '--range', '3', '--json'])).message);
    const row = (env.data['rows'] as Array<Record<string, unknown>>).find((r) => r['id'] === 'real-1')!;
    expect(row).toBeDefined();
    expect(row).toHaveProperty('load');
    expect(row).toHaveProperty('sleepMinBefore');
  });
});

describe('F17 no per-minute data for an assistant', () => {
  it('health export is refused for an assistant and writes nothing', async () => {
    setAssistant('allowed');
    const out = join(dir, 'x.csv');
    const r = await assistant().run(['health', 'export', '--out', out]);
    expect(r.ok).toBe(false);
    expect(existsSync(out)).toBe(false);
  });
  it('the hour grain is the finest series an assistant gets', async () => {
    expect((await assistant().run(['analytics', 'series', '--by', 'minute', '--sources', 'health'])).ok).toBe(false);
  });
});

describe('F19, F20 the health brief', () => {
  it('carries a suggestions slot and stays inside the budget', async () => {
    const j = await user().run(['health', 'brief', '--json']);
    expect(j.message.length).toBeLessThanOrEqual(8000);
    expect(json(j.message).data['suggestions']).toEqual([]);
    const t = await user().run(['health', 'brief']);
    expect(t.message.split('\n').length).toBeLessThanOrEqual(60);
    expect(t.message.length).toBeLessThanOrEqual(4000);
  });
});
