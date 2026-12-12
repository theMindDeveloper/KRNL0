/**
 * Daylight-saving days in the day view (data audit, 2026-12-12; health-biometrics
 * F79): a day ends at the next local date's start (23 or 25 hours) and every
 * point is placed by its clock time. Runs in Europe/Berlin.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildDayDetail } from '../../../src/shared/health/dayDetail';
import { emptyDay, utcDateOf, utcDayStart } from '../../../src/shared/health/minutes';
import type { HealthReport } from '../../../src/shared/health/engine';
import type { DailyFile, MinuteDay } from '../../../src/shared/health/types';

const MIN = 60_000;
const TZ0 = process.env.TZ;
beforeAll(() => { process.env.TZ = 'Europe/Berlin'; });
afterAll(() => { if (TZ0 === undefined) delete process.env.TZ; else process.env.TZ = TZ0; });

function walking(from: Date, to: Date, perMin = 100): MinuteDay[] {
  const map = new Map<string, MinuteDay>();
  for (let t = from.getTime(); t < to.getTime(); t += MIN) {
    const d = utcDateOf(t);
    const day = map.get(d) ?? map.set(d, emptyDay(d)).get(d)!;
    const i = Math.floor((t - utcDayStart(d)) / MIN);
    day.steps[i] = perMin; day.hr[i] = 70;
  }
  return [...map.values()];
}
const report = { sessions: [], baseline: { centerHr: null } } as unknown as HealthReport;
const daily: DailyFile = { v: 1, days: {} };

describe('the day view on daylight-saving days', () => {
  it('the 23-hour spring day does not take the next morning\'s steps', () => {
    const det = buildDayDetail({ days: walking(new Date(2026, 2, 30, 0, 0), new Date(2026, 2, 30, 1, 0)), daily, spans: [], report, date: '2026-03-29', now: Date.parse('2026-04-02T12:00:00Z') });
    expect(det.steps).toBe(0);
  });

  it('the 25-hour fall day keeps its last hour, and 12:00 is drawn at 12:00', () => {
    const late = buildDayDetail({ days: walking(new Date(2026, 9, 25, 23, 0), new Date(2026, 9, 26, 0, 0)), daily, spans: [], report, date: '2026-10-25', now: Date.parse('2026-10-28T12:00:00Z') });
    expect(late.steps).toBe(6000);
    const noon = buildDayDetail({ days: walking(new Date(2026, 9, 25, 12, 0), new Date(2026, 9, 25, 12, 30)), daily, spans: [], report, date: '2026-10-25', now: Date.parse('2026-10-28T12:00:00Z') });
    expect(noon.walks[0]?.[0]).toBe(720);
  });
});
