/** Decision 73 — the Health window: board migration, its commands, the day it draws (health-biometrics F18, F21). */
import { describe, it, expect } from 'vitest';
import { migrateBoard } from '../../../src/shared/boardMigrate';
import { healthSet, defaultHealthState } from '../../../src/renderer/components/nodes/HealthNode/types';
import { buildDayDetail } from '../../../src/shared/health/dayDetail';
import { buildHealthReport } from '../../../src/shared/health/engine';
import { makeDemo } from '../../../src/shared/health/synthetic';
import { addDaysYMD, localYMD } from '../../../src/shared/ymd';
import { LAYOUT_WINDOWS, contains, parseWindow, showWindow, type SplitLayout } from '../../../src/shared/splitLayout';
import { STATION_WINDOWS, CLASSIC_HIDDEN } from '../../../src/shared/stationLayouts';

type N = { id: string; kind: string; isMother?: boolean; config?: Record<string, unknown>; state?: Record<string, unknown> };

describe('F18 the Health window on the board', () => {
  it('an older board gets the Health window once, hidden', () => {
    const old = { version: 1, nodes: [{ id: 'mother-pomo', kind: 'pomo', isMother: true, position: { x: 0, y: 0 }, state: {}, config: {} }], edges: [] };
    const once = migrateBoard(JSON.parse(JSON.stringify(old))) as { nodes: N[] };
    const twice = migrateBoard(JSON.parse(JSON.stringify(once))) as { nodes: N[] };
    const h = once.nodes.filter((n) => n.id === 'mother-health');
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ kind: 'health', isMother: true, config: { stationHidden: true }, state: { view: 'today', rangeDays: 30, stage: 'lime' } });
    expect(twice.nodes.filter((n) => n.id === 'mother-health')).toHaveLength(1);
  });

  it('is a window of the Station and My layout, hidden in Classic, named health / watch / fitbit', () => {
    expect(STATION_WINDOWS).toContain('health');
    expect(LAYOUT_WINDOWS).toContain('health');
    expect(CLASSIC_HIDDEN.has('health')).toBe(true);
    expect(parseWindow('fitbit')).toBe('health');
    expect(parseWindow('Watch')).toBe('health');
  });
});

describe('F18 boards saved before Health', () => {
  it('a saved split without health in it shows Health when asked, and keeps the rest', () => {
    const saved: SplitLayout = { tree: { dir: 'row', parts: [{ share: 0.5, item: { window: 'calendar' } }, { share: 0.5, item: { window: 'clock' } }] }, hidden: {} };
    const shown = showWindow(saved, 'health');
    expect(contains(shown.tree, 'health')).toBe(true);
    expect(contains(shown.tree, 'calendar') && contains(shown.tree, 'clock')).toBe(true);
  });
});

describe('health.set', () => {
  it('changes view, range and stage; ignores anything else', () => {
    const s = healthSet(defaultHealthState(), { view: 'patterns', rangeDays: 90, stage: 'dark' });
    expect(s).toEqual({ view: 'patterns', rangeDays: 90, stage: 'dark' });
    expect(healthSet(s, { view: 'bogus', rangeDays: 7, stage: 'pink' })).toEqual(s);
    expect(healthSet(s, { view: 'coach' }).view).toBe('coach');
    expect(healthSet(s, { view: 'now' }).view).toBe('now');
    expect(healthSet({ view: 'nights' as never }, {}).view).toBe('today');
  });
});

describe('F21 the day it draws', () => {
  const now = new Date(2026, 11, 10, 18, 0).getTime();
  const today = localYMD(new Date(now));
  const demo = makeDemo({ from: addDaysYMD(today, -20), to: today, spans: [], now });
  const daily = { v: 1 as const, days: demo.daily };
  const report = buildHealthReport({ days: demo.days, daily, spans: demo.spans, from: addDaysYMD(today, -13), to: today, now });
  const day = buildDayDetail({ days: demo.days, daily, spans: demo.spans, report, date: addDaysYMD(today, -1), now });

  it('a 5-minute curve of the local day, with the day sessions, walks and the night', () => {
    expect(day.curve).toHaveLength(288);
    expect(day.curve.filter((v) => v !== null).length).toBeGreaterThan(150);
    expect(day.sessions.length).toBeGreaterThan(0);
    expect(day.sessions.every((s) => localYMD(new Date(s.start)) === day.date)).toBe(true);
    expect(day.wakeMin).not.toBeNull();
    expect(day.nowHr).toBeNull();
    expect(day.calm).toBe(report.baseline.centerHr);
  });

  it('F54: heart rate per minute of the local day, for the zoomable chart', () => {
    expect(day.minutes).toHaveLength(1440);
    const known = day.minutes!.filter((v): v is number => v !== null);
    expect(known.length).toBeGreaterThan(600);
    expect(known.every((v) => Number.isInteger(v) && v > 30 && v < 220)).toBe(true);
  });

  it('walking is left out of the curve', () => {
    const [s] = day.walks[0] ?? [0];
    expect(day.walks.length).toBeGreaterThan(0);
    expect(day.curve[Math.floor((s + 2) / 5)]).toBeNull();
  });
});
