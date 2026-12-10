/** Decision 73 — study biometrics: minutes, still minutes, baseline, session load, readiness, findings (health-biometrics F4–F11). */
import { describe, it, expect } from 'vitest';
import { buildDay, foldHeartRate, foldSteps, seriesFromDays, emptyDay, utcDayStart, type HrSample } from '../../../src/shared/health/minutes';
import { buildBaseline, stillMask, MIN_BASELINE_MINUTES } from '../../../src/shared/health/baseline';
import { scoreSession, loadOf, bandOf } from '../../../src/shared/health/session';
import { readinessFor } from '../../../src/shared/health/readiness';
import { findInsights } from '../../../src/shared/health/insights';
import { buildHealthReport } from '../../../src/shared/health/engine';
import { makeDemo } from '../../../src/shared/health/synthetic';
import { spearman, theilSen, madSd, median } from '../../../src/shared/health/stats';
import { addDaysYMD } from '../../../src/shared/ymd';
import type { DailyHealth, MinuteDay, WorkSpan } from '../../../src/shared/health/types';
import type { SessionScore } from '../../../src/shared/health/session';

const DAY = '2026-12-01';
const T0 = utcDayStart(DAY);
const M = 60_000;
const utcHour = (ms: number) => new Date(ms).getUTCHours();

/** A day with a given heart rate per minute (and optional steps). */
function dayOf(date: string, hr: (i: number) => number | null, steps: (i: number) => number = () => 0): MinuteDay {
  const d = emptyDay(date);
  for (let i = 0; i < 1440; i++) {
    const v = hr(i);
    if (v !== null) { d.hr[i] = v; d.hrMin[i] = v; d.hrMax[i] = v; d.hrN[i] = 1; }
    d.steps[i] = steps(i);
  }
  return d;
}
const span = (id: string, startMin: number, lenMin: number, tag: string | null = 'study'): WorkSpan =>
  ({ id, taskId: null, label: id, tag, kind: 'work', start: T0 + startMin * M, end: T0 + (startMin + lenMin) * M });

describe('F4/F5 minutes', () => {
  it('folds 5-second samples into mean, min, max and count per minute', () => {
    const samples: HrSample[] = [60, 62, 64, 70].map((bpm, k) => ({ t: T0 + 10 * M + k * 5000, bpm }));
    const f = foldHeartRate(DAY, samples);
    expect(f.hr[10]).toBe(64);
    expect(f.hrMin[10]).toBe(60);
    expect(f.hrMax[10]).toBe(70);
    expect(f.hrN[10]).toBe(4);
    expect(f.hr[11]).toBeNull();
  });

  it('a re-sync rebuilds the day, never doubling a value', () => {
    const first = buildDay(DAY, { hr: [{ t: T0 + 5 * M, bpm: 60 }] });
    const again = buildDay(DAY, { hr: [{ t: T0 + 5 * M, bpm: 60 }, { t: T0 + 5 * M + 30_000, bpm: 70 }] }, first);
    expect(again.hr[5]).toBe(65);
    expect(again.hrN[5]).toBe(2);
  });

  it('a type not fetched keeps what the day had', () => {
    const first = buildDay(DAY, { hr: [{ t: T0, bpm: 60 }], steps: [{ start: T0, end: T0 + M, count: 12 }] });
    const next = buildDay(DAY, { hr: [{ t: T0, bpm: 61 }] }, first);
    expect(next.steps[0]).toBe(12);
    expect(next.hr[0]).toBe(61);
  });

  it('spreads a long step interval over its minutes, keeping the total', () => {
    const s = foldSteps(DAY, [{ start: T0, end: T0 + 4 * M, count: 100 }]);
    expect(s.slice(0, 4)).toEqual([25, 25, 25, 25]);
  });

  it('a full day of 5-second heart rate is under 60 KB on disk', () => {
    const samples: HrSample[] = [];
    for (let t = 0; t < 86_400_000; t += 5000) samples.push({ t: T0 + t, bpm: 60 + (t % 7) });
    const d = buildDay(DAY, { hr: samples, steps: [{ start: T0, end: T0 + 86_400_000, count: 9000 }] });
    expect(JSON.stringify(d).length).toBeLessThan(60_000);
  });

  it('reads days back as one continuous series', () => {
    const s = seriesFromDays([dayOf(DAY, () => 60), dayOf(addDaysYMD(DAY, 1), () => 70)], T0 + 1430 * M, T0 + 1450 * M);
    expect(s.length).toBe(20);
    expect(s.hr[0]).toBe(60);
    expect(s.hr[15]).toBe(70);
  });
});

describe('F7 still minutes', () => {
  it('walking is not stress: a minute after a walk does not count until the heart settles', () => {
    const d = dayOf(DAY, (i) => (i >= 600 && i < 603 ? 110 : 65), (i) => (i === 600 ? 30 : 0));
    const s = seriesFromDays([d], T0, T0 + 1440 * M);
    const still = stillMask(s);
    expect(still[603]).toBe(0); // 10:03, three minutes after 30 steps
    expect(still[600 + 9]).toBe(1);
    expect(still[599]).toBe(1);
  });

  it('without step data, Google\'s motion context stands in', () => {
    const d = dayOf(DAY, () => 65);
    d.steps = new Array(1440).fill(null);
    d.move = new Array(1440).fill(0);
    d.move[600] = 1;
    const still = stillMask(seriesFromDays([d], T0, T0 + 1440 * M));
    expect(still[600]).toBe(0);
    expect(still[604]).toBe(0);
    expect(still[620]).toBe(1);
  });
});

describe('F8 baseline', () => {
  it('no baseline below 120 calm minutes', () => {
    const d = dayOf(DAY, (i) => (i < MIN_BASELINE_MINUTES - 1 ? 60 : null));
    const s = seriesFromDays([d], T0, T0 + 1440 * M);
    expect(buildBaseline(s, stillMask(s), [], [], utcHour).ok).toBe(false);
  });

  it('leaves out work, the minutes just after it, and sleep', () => {
    const d = dayOf(DAY, (i) => (i >= 600 && i < 700 ? 90 : i < 420 ? 50 : 62));
    const s = seriesFromDays([d], T0, T0 + 1440 * M);
    const b = buildBaseline(s, stillMask(s), [span('w', 600, 100)], [{ start: T0, end: T0 + 420 * M }], utcHour);
    expect(b.ok).toBe(true);
    expect(b.all!.center).toBe(62);
  });
});

describe('F9 session load', () => {
  // Calm 62 with a little noise, a 50-minute session at 72 starting 10:00 UTC.
  const noise = (i: number) => ((i * 7919) % 9) - 4; // −4…+4
  const d = dayOf(DAY, (i) => (i >= 600 && i < 650 ? 72 + noise(i) / 4 : 62 + noise(i)));
  const s = seriesFromDays([d], T0, T0 + 1440 * M);
  const still = stillMask(s);
  const work = [span('thesis', 600, 50)];
  const base = buildBaseline(s, still, work, [], utcHour);

  it('a session ~10 bpm over a calm 62 is high load', () => {
    const sc = scoreSession(work[0]!, s, still, base, { hourOf: utcHour })!;
    expect(sc.status).toBe('scored');
    expect(sc.elevation!).toBeGreaterThan(8);
    expect(sc.elevation!).toBeLessThan(12);
    expect(sc.band).toBe('high');
    expect(sc.abovePct!).toBeGreaterThan(95);
    expect(sc.bins).toHaveLength(10);
  });

  it('too little heart-rate data is listed, not scored', () => {
    const sparse = dayOf(DAY, (i) => (i >= 600 && i < 650 ? (i % 5 === 0 ? 72 : null) : 62 + noise(i)));
    const ss = seriesFromDays([sparse], T0, T0 + 1440 * M);
    const st = stillMask(ss);
    const sc = scoreSession(work[0]!, ss, st, buildBaseline(ss, st, work, [], utcHour), { hourOf: utcHour })!;
    expect(sc.status).toBe('insufficient');
    expect(sc.load).toBeNull();
    expect(sc.coverage).toBeCloseTo(0.2, 1);
  });

  it('sessions under 10 minutes are skipped', () => {
    expect(scoreSession(span('x', 600, 8), s, still, base)).toBeNull();
  });

  it('drift catches a session that keeps climbing; recovery measures the way down', () => {
    const climb = dayOf(DAY, (i) => (i >= 600 && i < 660 ? 66 + (i - 600) * 0.2 : 62 + noise(i)));
    const cs = seriesFromDays([climb], T0, T0 + 1440 * M);
    const cst = stillMask(cs);
    const w = [span('long', 600, 60)];
    const sc = scoreSession(w[0]!, cs, cst, buildBaseline(cs, cst, w, [], utcHour), { hourOf: utcHour })!;
    expect(sc.drift!).toBeCloseTo(2, 0);
    expect(sc.recovery!).toBeGreaterThan(10);
  });

  it('load scale and bands', () => {
    expect(loadOf(-3)).toBe(0);
    expect(loadOf(5)).toBe(34);
    expect(loadOf(10)).toBe(57);
    expect(loadOf(20)).toBe(81);
    expect([bandOf(10), bandOf(30), bandOf(60), bandOf(80)]).toEqual(['calm', 'engaged', 'high', 'very high']);
  });
});

describe('F10 readiness', () => {
  const nights = (n: number, f: (k: number) => DailyHealth): Record<string, DailyHealth> => {
    const out: Record<string, DailyHealth> = {};
    for (let k = 1; k <= n; k++) out[addDaysYMD(DAY, -k)] = f(k);
    return out;
  };
  const usual = (k: number): DailyHealth => ({ restingHr: 57 + (k % 3) - 1, hrvRmssd: 45 + (k % 5) - 2, sleep: { start: '', end: '', minutesAsleep: 450 + (k % 4) * 5, minutesAwake: 30, minutesInBed: 480, efficiency: 0.93 } });

  it('strained: HRV under its band and resting HR 5 bpm up, both reasons listed', () => {
    const days = nights(28, usual);
    for (let k = 1; k <= 6; k++) days[addDaysYMD(DAY, -k)] = { ...usual(k), hrvRmssd: 33 };
    days[DAY] = { ...usual(0), hrvRmssd: 32, restingHr: 62 };
    const r = readinessFor(days, DAY);
    expect(r.state).toBe('strained');
    expect(r.hrv.position).toBe('below');
    expect(r.reasons.join(' ')).toMatch(/HRV/);
    expect(r.reasons.join(' ')).toMatch(/resting heart rate is 5/);
  });

  it('a usual night is normal or recovered, with a reason', () => {
    const days = nights(28, usual);
    days[DAY] = usual(0);
    const r = readinessFor(days, DAY);
    expect(['normal', 'recovered']).toContain(r.state);
    expect(r.reasons.length).toBeGreaterThan(0);
  });

  it('unknown with fewer than 5 nights', () => {
    const days = nights(3, usual);
    days[DAY] = usual(0);
    expect(readinessFor(days, DAY).state).toBe('unknown');
  });
});

describe('F11 findings', () => {
  const mk = (tag: string, load: number, k: number): SessionScore => ({
    id: `${tag}${k}`, taskId: null, label: tag, tag, start: new Date(T0 + k * 3600_000 * 24 + 9 * 3600_000).toISOString(), end: '', minutes: 40, coverage: 1, stillMinutes: 40,
    status: 'scored', load, abovePct: 90, z: 2, band: bandOf(load), medianHr: 70, elevation: 8, peak: 10, drift: 0, warmup: 0, recovery: 5, steps: 0, hrv: null, baselineHr: 62, bins: [],
  });

  it('a tag needs three sessions', () => {
    const sessions = [mk('reading', 80, 1), mk('reading', 82, 2), mk('code', 30, 3), mk('code', 32, 4), mk('code', 31, 5)];
    expect(findInsights(sessions, [], utcHour).find((f) => f.kind === 'tag')).toBeUndefined();
  });

  it('names the heaviest tag with its numbers', () => {
    const sessions = [1, 2, 3, 4].map((k) => mk('physics', 75 + k, k)).concat([5, 6, 7, 8].map((k) => mk('reading', 30 + k, k)));
    const f = findInsights(sessions, [], utcHour).find((x) => x.kind === 'tag')!;
    expect(f.title).toMatch(/^Physics sessions/);
    expect(f.n).toBe(8);
  });

  it('never more than six', () => {
    const demo = makeDemo({ from: '2026-11-01', to: '2026-11-30', spans: [], now: Date.parse('2026-12-01T00:00:00Z') });
    const r = buildHealthReport({ days: demo.days, daily: { v: 1, days: demo.daily }, spans: demo.spans, from: '2026-11-01', to: '2026-11-30' });
    expect(r.findings.length).toBeLessThanOrEqual(6);
  });
});

describe('the report finds what the demo put in (end to end)', () => {
  const now = Date.parse('2026-12-01T00:00:00Z');
  const demo = makeDemo({ from: '2026-11-01', to: '2026-11-30', spans: [], now });
  const r = buildHealthReport({ days: demo.days, daily: { v: 1, days: demo.daily }, spans: demo.spans, from: '2026-11-01', to: '2026-11-30', now });

  it('marks demo data and scores most sessions', () => {
    expect(r.demo).toBe(true);
    expect(r.baseline.ok).toBe(true);
    expect(r.quality.scored).toBeGreaterThan(r.quality.sessions * 0.8);
  });

  it('ranks the tags the way the demo loads them (study above reading)', () => {
    const load = (t: string) => r.tags.find((x) => x.tag === t)?.meanLoad ?? 0;
    expect(load('study')).toBeGreaterThan(load('reading') + 10);
  });

  it('scores 30 days in under 300 ms (NF5)', () => {
    const t = performance.now();
    buildHealthReport({ days: demo.days, daily: { v: 1, days: demo.daily }, spans: demo.spans, from: '2026-11-01', to: '2026-11-30', now });
    expect(performance.now() - t).toBeLessThan(300);
  });
});

describe('stats', () => {
  it('robust helpers', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(madSd([1, 2, 3, 4, 100])).toBeCloseTo(1.4826, 3);
    expect(theilSen([0, 1, 2, 3, 4], [0, 2, 4, 6, 100])).toBe(2);
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1);
  });
});
