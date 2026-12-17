// health-biometrics F89: sleep stages, from Google to what is drawn.
import { describe, expect, it } from 'vitest';
import { bandWidth, decodeStages, encodeStages, stageBlocks, stageMinutes, stagesOf } from '../../../../src/shared/health/stages';
import { parseAnySleep } from '../../../../src/shared/health/google';
import { sleepOnCalendar, sleepPiecesOn } from '../../../../src/shared/health/sleepSpans';
import { mergeDailyHealth } from '../../../../src/shared/health/mirror';
import { makeDemo } from '../../../../src/shared/health/synthetic';
import type { DailyHealth, SleepNight } from '../../../../src/shared/health/types';

const T0 = Date.parse('2026-12-15T22:00:00Z');
const seg = (from: number, to: number, type: string) => ({ start: T0 + from * 60_000, end: T0 + to * 60_000, type });
const iso = (min: number): string => new Date(T0 + min * 60_000).toISOString();

describe('stages as text', () => {
  it('keeps order and minutes, joins equal neighbours, and fills the whole night', () => {
    const t = encodeStages([seg(30, 60, 'DEEP'), seg(0, 10, 'AWAKE'), seg(10, 20, 'LIGHT'), seg(20, 30, 'LIGHT'), seg(70, 90, 'REM')], T0, T0 + 100 * 60_000);
    expect(t).toBe('a10l20d40r30');
    expect(decodeStages(t)).toEqual([{ stage: 'a', from: 0, to: 10 }, { stage: 'l', from: 10, to: 30 }, { stage: 'd', from: 30, to: 70 }, { stage: 'r', from: 70, to: 100 }]);
    expect(stageMinutes(decodeStages(t))).toEqual({ a: 10, l: 20, d: 40, r: 30 });
  });
  it('a classic sleep (asleep, restless) has none; text that is not stages is nothing', () => {
    expect(encodeStages([seg(0, 60, 'ASLEEP'), seg(60, 70, 'AWAKE')], T0, T0 + 70 * 60_000)).toBeNull();
    for (const bad of ['', 'x10', 'a10<b>', null, 7, 'a']) expect(decodeStages(bad)).toEqual([]);
  });
});

describe('from Google to the screen', () => {
  const dp = { sleep: {
    interval: { startTime: iso(0), endTime: iso(480) }, type: 'STAGES', metadata: { mainSleep: true, processed: true },
    stages: [{ startTime: iso(0), endTime: iso(20), type: 'AWAKE' }, { startTime: iso(20), endTime: iso(300), type: 'LIGHT' }, { startTime: iso(300), endTime: iso(480), type: 'DEEP' }],
    summary: { minutesAsleep: '460', minutesAwake: '20' },
  } };
  it('reads the list of stages with the night', () => {
    expect(parseAnySleep(dp, () => 'x')).toMatchObject({ main: true, stages: 'a20l280d180' });
    // Google leaves out a false field: a nap says only `nap`
    expect(parseAnySleep({ sleep: { ...dp.sleep, stages: undefined, metadata: { nap: true } } }, () => 'x')).toMatchObject({ main: false, stages: null });
  });
  it('a night cut by midnight knows which of its minutes each part is', () => {
    const start = new Date(2026, 11, 15, 23, 0);
    const end = new Date(2026, 11, 16, 7, 0);
    const sleep = { start: start.toISOString(), end: end.toISOString(), minutesAsleep: 460, minutesAwake: 20, minutesInBed: 480, efficiency: 0.96 } as SleepNight;
    const { spans } = sleepOnCalendar({ '2026-12-16': { sleep, stages: { start: sleep.start, seq: 'a20l280d180' } } }, '2026-12-15', '2026-12-16');
    expect(sleepPiecesOn(spans, '2026-12-15')).toMatchObject([{ offFrom: 0, offTo: 60, stages: 'a20l280d180' }]);
    expect(sleepPiecesOn(spans, '2026-12-16')).toMatchObject([{ offFrom: 60, offTo: 480 }]);
    expect(stagesOf({ sleep, stages: { start: 'another night', seq: 'l9' } })).toBeUndefined();
  });
  it('a device that does not know stages never drops them in a merge', () => {
    const a: DailyHealth = { restingHr: 60, stages: { start: 's', seq: 'l9' }, read: { restingHr: '2026-12-16T08:00:00Z', stages: '2026-12-16T08:00:00Z' } };
    const b: DailyHealth = { restingHr: 61, read: { restingHr: '2026-12-16T09:00:00Z' } };
    expect(mergeDailyHealth(a, b)).toMatchObject({ restingHr: 61, stages: { seq: 'l9' } });
    expect(mergeDailyHealth(b, a)).toMatchObject({ restingHr: 61, stages: { seq: 'l9' } });
  });
});

describe('the band', () => {
  const spans = decodeStages('a10l40d30l20r25a3l30');
  it('each stage keeps its own colour but for its ends, however short, and nothing overlaps', () => {
    const b = stageBlocks(spans, 0, 158, 1.5);
    expect(b.map((x) => x.stage).join('')).toBe('aldlral');
    expect([b[0]!.from, b[b.length - 1]!.to]).toEqual([0, 158]);
    b.forEach((x, i) => { expect(x.to - x.from).toBeGreaterThan((spans[i]!.to - spans[i]!.from) * 0.45); if (i) expect(x.from).toBeGreaterThan(b[i - 1]!.to); });
    expect(stageBlocks(spans, 50, 80, 1.5)).toEqual([{ stage: 'd', from: 50, to: 80 }]);
  });
  it('is wider the deeper the sleep, with no step in its edge', () => {
    const mid = (k: number): number => bandWidth(spans, (spans[k]!.from + spans[k]!.to) / 2);
    expect(mid(2)).toBeGreaterThan(mid(1));
    expect(mid(1)).toBeGreaterThan(mid(4));
    expect(mid(4)).toBeGreaterThan(bandWidth(spans, 0));
    for (let m = 0; m < 158; m += 0.5) expect(Math.abs(bandWidth(spans, m + 0.5) - bandWidth(spans, m))).toBeLessThan(0.05);
  });
});

describe('the demo', () => {
  it('the demo night\'s stages add up to about its own length', () => {
    const d = makeDemo({ from: '2026-12-10', to: '2026-12-12', spans: [], now: Date.parse('2026-12-13T12:00:00Z') }).daily['2026-12-12']!;
    const total = decodeStages(d.stages!.seq).at(-1)!.to;
    expect(Math.abs(total - d.sleep!.minutesInBed)).toBeLessThanOrEqual(8);
  });
});
