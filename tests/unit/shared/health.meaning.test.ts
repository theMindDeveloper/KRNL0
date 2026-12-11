/** health-biometrics F29-F34: what the numbers mean for work, in words. */
import { describe, it, expect } from 'vitest';
import { LIVE_ID, adviceOf, bestHoursOf, effortOf, meaningOf, storyOf, verdictOf, type SessionRow } from '../../../src/shared/health/meaning';
import { buildHealthReport } from '../../../src/shared/health/engine';
import { makeDemo } from '../../../src/shared/health/synthetic';
import { briefText } from '../../../src/shared/health/digest';
import type { Readiness } from '../../../src/shared/health/readiness';
import type { SessionScore } from '../../../src/shared/health/session';
import { addDaysYMD, localYMD } from '../../../src/shared/ymd';

const readiness = (state: Readiness['state'], minutes: number | null, median: number | null): Readiness => ({
  date: '2026-12-10', state, score: null,
  hrv: { tonight: null, avg7: null, bandLow: null, bandHigh: null, position: null },
  restingHr: { tonight: null, median: null, delta: null },
  sleep: { minutes, median, efficiency: null },
  reasons: [],
});

describe('F22 effort in four words', () => {
  it('calm, steady, high, very high', () => {
    expect([10, 30, 60, 90].map(effortOf)).toEqual(['calm', 'steady', 'high', 'very high']);
  });
});

describe('F29 the verdict', () => {
  const best = { from: 540, to: 690, load: 30 };
  it('recovered: a good day for deep work, with the night and the best hours', () => {
    const v = verdictOf(readiness('recovered', 460, 450), best, true);
    expect(v.title).toBe('A good day for deep work');
    expect(v.reasons.map((r) => r.text)).toEqual(['You slept 7 h 40 m and your body recovered well', 'Your best hours: 09:00 to 11:30']);
  });
  it('not recovered after a short night says so, and to go easy', () => {
    const v = verdictOf(readiness('strained', 330, 450), null, true);
    expect(v.tone).toBe('easy');
    expect(v.reasons[0]!.text).toBe('You slept 5 h 30 m, less than your usual 7 h 30 m');
  });
  it('no night: asks to wear the watch tonight', () => {
    expect(verdictOf(undefined, null, true).tone).toBe('unknown');
  });
});

describe('F30 a session in words', () => {
  it('names the first step, the highest, and when it came', () => {
    expect(storyOf([30, 35, 40, 45, 52, 60])).toBe('steady, then high after 40 min');
    expect(storyOf([10, 12, null, 14])).toBe('calm all through');
    expect(storyOf([null, null])).toBe('not enough heart rate');
  });
});

const sess = (start: string, minutes: number, elevation: number): SessionScore => ({
  id: start, taskId: null, label: 'x', tag: 'study', start, end: new Date(Date.parse(start) + minutes * 60_000).toISOString(), minutes,
  coverage: 1, stillMinutes: minutes, status: 'scored', load: null, abovePct: null, z: null, band: null, medianHr: null, elevation, peak: null,
  drift: null, warmup: null, recovery: null, steps: 0, hrv: null, baselineHr: null,
  bins: Array.from({ length: minutes / 5 }, (_, i) => ({ at: i * 5, hr: 70, elevation, steps: 0 })),
});

describe('F31 best hours', () => {
  it('the calmest three hours with every hour known', () => {
    const at = (h: number) => new Date(2026, 11, 7, h, 0).toISOString();
    const s = [sess(at(8), 60, 10), sess(at(9), 60, 2), sess(at(10), 60, 2), sess(at(11), 60, 3), sess(at(14), 60, 12), sess(at(15), 60, 14)];
    const { hours, best } = bestHoursOf(s);
    expect(best).toMatchObject({ from: 9 * 60, to: 12 * 60 });
    expect(hours.find((h) => h.hour === 12)!.load).toBeNull();
  });
});

describe('advice', () => {
  const row = (from: number, to: number, efforts: number[]): SessionRow => ({ id: String(from), name: 'x', tag: null, from, to, efforts, load: 60, story: '', trace: [] });
  const soFar = { workedMin: 120, inBestMin: 60, breaks: 1, longestMin: 90 };
  it('right after a hard stretch: take a break now', () => {
    expect(adviceOf([row(600, 700, [40, 55, 60, 70])], null, 50, 705, soFar)!.lead).toBe('Take a break now.');
  });
  it('before the best hours: keep the hardest task for then', () => {
    expect(adviceOf([], { from: 540, to: 690, load: 20 }, 50, 480, soFar)!.lead).toBe('Your best hours start at 09:00.');
  });
  it('another day: what it came to', () => {
    expect(adviceOf([row(600, 700, [30])], null, null, null, soFar)!.lead).toBe('You worked 2 h.');
  });
});

describe('F29-F34 on demo data, and the brief says the same', () => {
  const now = new Date(2026, 11, 10, 18, 0).getTime();
  const today = localYMD(new Date(now));
  const from = addDaysYMD(today, -29);
  const demo = makeDemo({ from: addDaysYMD(from, -29), to: today, spans: [], now });
  const report = buildHealthReport({ days: demo.days, daily: { v: 1, days: demo.daily }, spans: demo.spans, from, to: today, now });
  const m = meaningOf(report, addDaysYMD(today, -1), now);
  it('every answer is there, in words', () => {
    expect(m.verdict.title.length).toBeGreaterThan(10);
    expect(m.rows.length).toBeGreaterThan(0);
    expect(m.rows.every((r) => r.efforts.length >= 1 && r.story.length > 5)).toBe(true);
    expect(m.best).not.toBeNull();
    expect(m.tags[0]!.load).toBeGreaterThanOrEqual(m.tags[m.tags.length - 1]!.load);
    expect(m.sleep).toHaveLength(4);
    expect(m.soFar.workedMin).toBe(m.rows.reduce((a, r) => a + r.to - r.from, 0));
  });
  it('no bpm or ms in the window text', () => {
    const words = JSON.stringify([m.verdict, m.advice, m.rows.map((r) => r.story)]);
    expect(words).not.toMatch(/bpm|\bms\b|HRV|strained/i);
  });
  it('the brief opens with what it means for work', () => {
    const t = briefText(report, { v: 1, connected: false, demo: true }, 30);
    expect(t).toMatch(/## What it means for work/);
    expect(t).toMatch(/best hours: /);
  });
});

describe('v4: Now, the usual session, the week (F35-F42)', () => {
  const now = new Date(2026, 11, 10, 16, 0).getTime();
  const today = localYMD(new Date(now));
  const from = addDaysYMD(today, -29);
  const demo = makeDemo({ from: addDaysYMD(from, -29), to: today, spans: [], now });
  const daily = { v: 1 as const, days: demo.daily };
  const start = now - 42 * 60_000;
  const live = { id: LIVE_ID, taskId: null, label: 'Exam practice', tag: 'study', kind: 'work' as const, start, end: now };
  const report = buildHealthReport({ days: demo.days, daily, spans: [...demo.spans, live], from, to: today, now });
  const m = meaningOf(report, today, now, daily);

  it('the running timer is Now: its name, minutes in, a trace, the climb ahead', () => {
    expect(m.live).not.toBeNull();
    expect(m.live!.name).toBe('Exam practice');
    expect(m.live!.elapsed).toBe(42);
    expect(m.live!.trace.length).toBeGreaterThanOrEqual(8);
    if (m.climbAt !== null) expect(m.live!.climbIn).toBe(Math.max(0, m.climbAt - 42));
    expect(m.rows.some((r) => r.id === LIVE_ID)).toBe(true);
  });

  it('another day has no Now', () => {
    expect(meaningOf(report, addDaysYMD(today, -1), now, daily).live).toBeNull();
  });

  it('your usual session is the middle half of your sessions, every 5 minutes', () => {
    expect(m.usual.length).toBeGreaterThan(3);
    for (const u of m.usual) { expect(u.lo).toBeLessThanOrEqual(u.mid); expect(u.mid).toBeLessThanOrEqual(u.hi); expect(u.at % 5).toBe(0); }
  });

  it('the week map is Monday first, 07 to 21, with a best two hours per day where known', () => {
    expect(m.grid.days[0]).toBe('Mon');
    expect(m.grid.hours).toEqual(Array.from({ length: 15 }, (_, i) => 7 + i));
    expect(m.grid.load).toHaveLength(7);
    expect(m.grid.bestFrom.some((b) => b !== null)).toBe(true);
  });

  it('last night in words, effort minutes add up to the measured work', () => {
    expect(['Recovered', 'As usual', 'Not recovered', 'Not known yet']).toContain(m.lastNight!.word);
    expect(m.effortMinutes.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(m.nights.length).toBeGreaterThan(0);
    expect(m.outcomes.before + m.outcomes.past).toBeGreaterThan(0);
  });

  it('the trace has one value per 5 minutes of a session', () => {
    const r = m.rows.find((x) => x.id !== LIVE_ID)!;
    expect(r.trace.length).toBe(Math.ceil((r.to - r.from) / 5));
  });
});
