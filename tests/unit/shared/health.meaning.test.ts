/** health-biometrics F29-F34: what the numbers mean for work, in words. */
import { describe, it, expect } from 'vitest';
import { LIVE_ID, hhmm, runningStretchStart, adviceOf, bestHoursOf, breakRuleOf, effortOf, meaningOf, storyOf, stretchesOf, verdictOf, type SessionRow } from '../../../src/shared/health/meaning';
import { buildHealthReport } from '../../../src/shared/health/engine';
import { makeDemo } from '../../../src/shared/health/synthetic';
import { briefText } from '../../../src/shared/health/digest';
import type { Readiness } from '../../../src/shared/health/readiness';
import { bandOf, type SessionScore } from '../../../src/shared/health/session';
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
  it('recovered: the body looks well rested (never a "deep work" claim), with the night and the calmest hours', () => {
    const v = verdictOf(readiness('recovered', 460, 450), best, true);
    expect(v.title).toBe('Your body looks well rested');
    expect(v.reasons.map((r) => r.text)).toEqual(['You slept 7 h 40 m and your body recovered well', 'Your calmest hours: 09:00 to 11:30']);
  });
  it('no verdict claims what work you can do (research A4)', () => {
    for (const st of ['recovered', 'normal', 'strained'] as const) expect(verdictOf(readiness(st, 400, 450), best, true).title).not.toMatch(/deep work|hard work|go easy/i);
  });
  it('not recovered after a short night says so: less rested than usual', () => {
    const v = verdictOf(readiness('strained', 330, 450), null, true);
    expect(v.tone).toBe('easy');
    expect(v.title).toBe('Your body looks less rested than usual');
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
  it('a long stretch without a break: a real break now, by time on task (research A1, SC-03)', () => {
    const a = adviceOf([row(600, 700, [40, 55, 60, 70])], null, 90, 705, soFar)!;
    expect(a.lead).toBe('Time for a real break.');
    expect(a.text).toMatch(/1 h 40 m without one/);
  });
  it('blocks joined by gaps under 5 minutes count as one stretch', () => {
    expect(adviceOf([row(600, 650, [30]), row(653, 700, [30])], null, 90, 702, soFar)!.lead).toBe('Time for a real break.');
  });
  it('high effort alone never calls a break: a short stretch is not one (research: effort is never the reason on its own)', () => {
    expect(adviceOf([row(660, 700, [70, 80, 85, 90])], null, 90, 702, soFar)!.lead).not.toBe('Time for a real break.');
  });
  it('no fixed recovery number in the advice (research A2)', () => {
    expect(adviceOf([row(600, 700, [40, 55, 60, 70])], null, 90, 705, soFar)!.text).not.toMatch(/8 minutes/);
  });
  it('before the calmest hours: says they are calm, not best (research A3)', () => {
    const a = adviceOf([], { from: 540, to: 690, load: 20 }, 90, 480, soFar)!;
    expect(a.lead).toBe('Your calmest hours start at 09:00.');
    expect(a.text).not.toMatch(/best|hardest/i);
  });
  it('another day: what it came to', () => {
    expect(adviceOf([row(600, 700, [30])], null, 90, null, soFar)!.lead).toBe('You worked 2 h.');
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
    expect(t).toMatch(/calmest hours: /);
    expect(t).toMatch(/real break: about every (60|90) minutes/);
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

  it('the running timer is Now: its name, minutes in, a trace, and when a real break is due', () => {
    expect(m.live).not.toBeNull();
    expect(m.live!.name).toBe('Exam practice');
    expect(m.live!.elapsed).toBe(42);
    expect(m.live!.trace.length).toBeGreaterThanOrEqual(8);
    expect(m.live!.stretch).toBeGreaterThanOrEqual(42);
    expect(m.live!.breakIn).toBe(Math.max(0, m.breakAfter - m.live!.stretch));
    expect([60, 90]).toContain(m.breakAfter);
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
    expect(['Well rested', 'As usual', 'Less rested', 'Not known yet']).toContain(m.lastNight!.word);
    expect(m.effortMinutes.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(m.nights.length).toBeGreaterThan(0);
    expect(m.outcomes.before + m.outcomes.past).toBeGreaterThan(0);
  });

  it('the trace has one value per 5 minutes of a session', () => {
    const r = m.rows.find((x) => x.id !== LIVE_ID)!;
    expect(r.trace.length).toBe(Math.ceil((r.to - r.from) / 5));
  });
});

describe('research corrections (owner, 2026-12-11)', () => {
  const day = (d: number, h: number) => new Date(2026, 10, d, h, 0).toISOString();
  it('break rule: 90 by default, 60 when your usual stretch is under 40 minutes over 10+ working days', () => {
    expect(breakRuleOf([]).breakAfter).toBe(90);
    const short = Array.from({ length: 12 }, (_, i) => sess(day(i + 1, 9), 30, 5));
    expect(breakRuleOf(short)).toEqual({ breakAfter: 60, stretchMin: 30 });
    const long = Array.from({ length: 12 }, (_, i) => sess(day(i + 1, 9), 60, 5));
    expect(breakRuleOf(long)).toEqual({ breakAfter: 90, stretchMin: 60 });
  });
  it('stretches join blocks with gaps under 5 minutes', () => {
    const a = sess(day(1, 9), 30, 5), b = sess(new Date(Date.parse(day(1, 9)) + 33 * 60_000).toISOString(), 30, 5);
    expect(stretchesOf([a, b]).stretches).toEqual([63]);
  });
  it('the sleep need is never under 7 hours', () => {
    const now = new Date(2026, 11, 10, 18, 0).getTime();
    const today = localYMD(new Date(now));
    const from = addDaysYMD(today, -89);
    const demo = makeDemo({ from: addDaysYMD(from, -29), to: today, spans: [], now });
    const report = buildHealthReport({ days: demo.days, daily: { v: 1, days: demo.daily }, spans: demo.spans, from, to: today, now });
    const need = meaningOf(report, today, now).sleepNeedH;
    if (need !== null) expect(need).toBeGreaterThanOrEqual(7);
  });
  it('the engine and the window use the same four effort words', () => {
    expect([bandOf(10), bandOf(30), bandOf(60), bandOf(80)]).toEqual([10, 30, 60, 80].map(effortOf));
  });
});

describe('Now follows the running timer from its first minute (owner, 2026-12-12)', () => {
  const now = new Date(2026, 11, 12, 0, 56).getTime();
  const today = localYMD(new Date(now));
  const from = addDaysYMD(today, -29);
  const demo = makeDemo({ from: addDaysYMD(from, -29), to: today, spans: [], now });
  const daily = { v: 1 as const, days: demo.daily };
  const run = (start: number) => {
    const live = { id: LIVE_ID, taskId: null, label: 'Frontend VL', tag: 'study', kind: 'work' as const, start, end: now };
    return meaningOf(buildHealthReport({ days: demo.days, daily, spans: [...demo.spans, live], from, to: today, now }), today, now, daily);
  };

  it('a session one minute old is running: its name, its start, its row today', () => {
    const m = run(now - 60_000);
    expect(m.live).not.toBeNull();
    expect(m.live!.name).toBe('Frontend VL');
    expect(m.live!.elapsed).toBe(1);
    expect(hhmm(m.live!.from)).toBe('00:55');
    expect(m.rows.some((r) => r.id === LIVE_ID)).toBe(true);
  });

  it('a session that began before midnight starts at 23:50, not -1:-10', () => {
    const m = run(now - 66 * 60_000);
    expect(m.live).not.toBeNull();
    expect(hhmm(m.live!.from)).toBe('23:50');
  });

  it('the clock wraps both ways and never shows :60', () => {
    expect(hhmm(-10)).toBe('23:50');
    expect(hhmm(1440 + 5)).toBe('00:05');
    expect(hhmm(59.6)).toBe('01:00');
  });

  it('a stored session still needs 10 minutes', () => {
    const short = { id: 'short', taskId: null, label: 'Quick', tag: 'study', kind: 'work' as const, start: now - 5 * 60_000, end: now };
    const r = buildHealthReport({ days: demo.days, daily, spans: [...demo.spans, short], from, to: today, now });
    expect(r.sessions.some((x) => x.id === 'short')).toBe(false);
  });
});

describe('time on task comes from the time log, short blocks too (owner, 2026-12-12)', () => {
  const now = Date.parse('2026-12-12T00:04:40Z');
  const today = localYMD(new Date(now));
  const from = addDaysYMD(today, -29);
  const demo = makeDemo({ from: addDaysYMD(from, -29), to: today, spans: [], now });
  const daily = { v: 1 as const, days: demo.daily };
  const block = (gapSec: number) => {
    const liveStart = Date.parse('2026-12-12T00:03:34Z');
    const short = { id: 'fvl', taskId: null, label: 'Frontend VL', tag: 'study', kind: 'work' as const, start: liveStart - gapSec * 1000 - 504_000, end: liveStart - gapSec * 1000 };
    const live = { id: LIVE_ID, taskId: null, label: 'Frontend VL', tag: 'study', kind: 'work' as const, start: liveStart, end: now };
    const spans = [...demo.spans, short, live];
    return meaningOf(buildHealthReport({ days: demo.days, daily, spans, from, to: today, now }), today, now, daily, spans);
  };

  it('an 8-minute block, then a new one 4 seconds later: one stretch of about 9 minutes', () => {
    const m = block(4);
    expect(m.live!.stretch).toBeGreaterThanOrEqual(9);
    expect(m.live!.stretch).toBeLessThanOrEqual(10);
    expect(m.live!.breakIn).toBe(Math.max(0, m.breakAfter - m.live!.stretch));
    expect(Math.floor((now - m.live!.stretchFrom) / 60_000)).toBe(m.live!.stretch); // whole minutes
  });

  it('a 6-minute gap is a real break: the stretch starts again', () => {
    expect(block(360).live!.stretch).toBe(1);
  });

  it('the rule joins gaps under 5 minutes, across midnight, and stops at a real break', () => {
    const t = Date.parse('2026-12-12T00:10:00Z');
    const spans = [{ start: t - 60 * 60_000, end: t - 50 * 60_000 }, { start: t - 30 * 60_000, end: t - 12 * 60_000 }, { start: t - 11 * 60_000, end: t - 3 * 60_000 }];
    expect(runningStretchStart(spans, t)).toBe(t - 30 * 60_000); // 20 min gap before 23:40 ends it
    expect(runningStretchStart([], t)).toBe(t);
  });
});
