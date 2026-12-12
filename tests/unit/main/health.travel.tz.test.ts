/**
 * Travel (data audit 2026-12-12, health-biometrics F79): nights keep their
 * dates when the computer's time zone changes. Runs in its own process
 * (`*.tz.test.ts`, see vitest.config.ts) so the TZ change takes effect.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { Cloud, DAY, MIN, makeBoard, makeService, utcStart } from './helpers/fakeGoogleHealth';

const TODAY = '2026-12-12';
const TZ0 = process.env.TZ;
afterEach(() => { if (TZ0 === undefined) delete process.env.TZ; else process.env.TZ = TZ0; });

describe('F79 travel', () => {
  it('after a time-zone change, nights already stored keep their dates', async () => {
    process.env.TZ = 'Europe/Berlin';
    expect(new Date(utcStart(TODAY)).getTimezoneOffset()).toBe(-60);
    const b = makeBoard(); const cloud = new Cloud();
    const base = cloud.fetch;
    const fetchFn = async (input: unknown): Promise<Response> => {
      const u = String(input);
      if (/dataTypes\/sleep\/dataPoints/.test(u)) {
        const f = decodeURIComponent(new URL(u).searchParams.get('filter') ?? '');
        const [lo, hi] = [...f.matchAll(/"([^"]+)"/g)].map((x) => x[1]!);
        const civil = (ms: number): string => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(ms)).replace(' ', 'T');
        const nights = [];
        for (let n = 0; n < 12; n++) {
          const end = utcStart(TODAY) - n * DAY + 6 * 60 * MIN;
          const ce = civil(end); if (ce < lo! || ce >= hi!) continue;
          nights.push({ sleep: { interval: { startTime: new Date(end - 8 * 60 * MIN).toISOString(), endTime: new Date(end).toISOString() }, metadata: { main: true }, summary: { minutesInSleepPeriod: 480, minutesAsleep: 400 + new Date(end).getUTCDate() } } });
        }
        return new Response(JSON.stringify({ dataPoints: nights }), { status: 200 });
      }
      return base(input);
    };
    const svc = makeService(b, fetchFn, () => utcStart(TODAY) + 12 * 60 * MIN);
    await svc.sync({ days: 7 });
    const before = Object.fromEntries(Object.entries(b.store.readDaily().days).map(([k, v]) => [k, v.sleep?.minutesAsleep]));
    process.env.TZ = 'America/Los_Angeles';
    expect(new Date(utcStart(TODAY)).getTimezoneOffset()).toBe(480);
    await svc.sync();
    const after = Object.fromEntries(Object.entries(b.store.readDaily().days).map(([k, v]) => [k, v.sleep?.minutesAsleep]));
    expect(after).toEqual(before);
  });
});
