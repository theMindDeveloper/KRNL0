// health-biometrics F91: nights beside study and work.
import { describe, expect, it } from 'vitest';
import { daysAfter, nextSleep, sleepWeek, studyNights, studySleeps, tonight, type DayWork } from '../../../../src/shared/health/sleepStudy';
import type { SleepSpan } from '../../../../src/shared/health/sleepSpans';

const at = (d: number, h: number, m = 0): string => new Date(2026, 11, d, h, m).toISOString();
const night = (d: number, bedH: number, bedM: number, asleep: number): SleepSpan => ({ start: bedH >= 12 ? at(d - 1, bedH, bedM) : at(d, bedH, bedM), end: at(d, 7, 0), nap: false, minutesAsleep: asleep });

describe('the week of nights', () => {
  it('takes one night a day, no naps, on the day it ends', () => {
    const n = studyNights([night(10, 23, 30, 420), { start: at(10, 14), end: at(10, 14, 30), nap: true, minutesAsleep: 25 }, night(9, 0, 30, 380)]);
    expect(n.map((x) => [x.date, x.asleep])).toEqual([['2026-12-09', 380], ['2026-12-10', 420]]);
  });
  it('23:30 and 00:30 are an hour apart, not a day', () => {
    const w = sleepWeek(studyNights([night(8, 23, 30, 400), night(9, 0, 30, 430), night(10, 23, 30, 440), night(11, 0, 30, 410)]))!;
    expect(w.shift).toBe(30);
    expect(w).toMatchObject({ nights: 4, average: 420, enough: 2 });
    expect(w.bed).toBe(12 * 60);
  });
  it('says nothing about regularity under four nights, and nothing at all without any', () => {
    expect(sleepWeek(studyNights([night(8, 23, 0, 400)]))!.shift).toBeNull();
    expect(sleepWeek([])).toBeNull();
  });
});

describe('the days after', () => {
  const nights = studyNights([1, 2, 3, 4, 5, 6, 7].map((d) => night(d, 23, 0, d <= 3 ? 440 : 360)));
  const day = (d: number, focusMin: number, meanLoad: number | null = 30): DayWork => ({ date: `2026-12-0${d}`, focusMin, meanLoad });
  it('compares worked days only, without today', () => {
    const r = daysAfter(nights, [day(1, 200), day(2, 220), day(3, 240), day(4, 100), day(5, 120), day(6, 140), day(7, 5)], '2026-12-08');
    expect(r.known).toBe(true);
    expect(r.enough).toMatchObject({ days: 3, focusMin: 220, load: 30 });
    expect(r.short).toMatchObject({ days: 3, focusMin: 120 });
    expect(daysAfter(nights, [day(1, 200), day(2, 220), day(3, 240), day(4, 100), day(5, 120), day(6, 140)], '2026-12-06').known).toBe(false);
  });
});

describe('tonight', () => {
  const week = sleepWeek(studyNights([1, 2, 3, 4].map((d) => night(d, 23, 0, 450))));
  const morning = new Date(2026, 11, 18).getTime();
  const hm = (ms: number): string => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  it('an early plan sets the wake-up an hour before it', () => {
    const p = tonight(morning, week, 7 * 60 + 30, 450)!;
    expect([hm(p.wakeAt), hm(p.asleepBy), p.early, p.needMin]).toEqual(['6:30', '23:00', true, 450]);
  });
  it('a later plan leaves your usual wake-up; never less than seven hours', () => {
    const p = tonight(morning, week, 11 * 60, 300)!;
    expect([hm(p.wakeAt), hm(p.asleepBy), p.early]).toEqual(['7:00', '0:00', false]);
    expect(tonight(morning, null, null, null)).toBeNull();
  });
});

describe('sleep that moves around (owner, 2026-12-17: asleep 15:00 to 21:00)', () => {
  const span = (d: number, h: number, hours: number, nap = false): SleepSpan => ({ start: at(d, h), end: at(d, h + hours), nap, minutesAsleep: hours * 60 - 20 });
  it('a long sleep by day counts, also when the watch calls it a nap; a short nap does not', () => {
    const s = studySleeps([span(16, 15, 6, true), span(15, 13, 1, true), span(15, 2, 7)]);
    expect(s.map((x) => [x.date, x.asleep])).toEqual([['2026-12-15', 400], ['2026-12-16', 340]]);
  });
  it('two sleeps that end on one day: both can be looked at, the longer one is the day’s', () => {
    const two = [span(15, 1, 7), span(15, 18, 4, true)];
    expect(studySleeps(two)).toHaveLength(2);
    expect(studyNights(two).map((n) => n.asleep)).toEqual([400]);
  });
  it('the usual bedtime is round the clock: 11:00 and 13:00 are two hours apart', () => {
    const w = sleepWeek(studyNights([span(10, 11, 7), span(11, 13, 7), span(12, 11, 7), span(13, 13, 7)]))!;
    expect(w.shift).toBe(60);
    expect(w.bed % 1440).toBe(0);
  });
  const ms = (d: number, h: number, m = 0): number => new Date(2026, 11, d, h, m).getTime();
  it('the next sleep goes by the last time you woke up, not by a usual night', () => {
    expect(nextSleep(ms(17, 8), ms(16, 21), [], 480)).toEqual({ asleepBy: ms(17, 13), wakeAt: ms(17, 21), needMin: 480, early: false, next: true });
  });
  it('a plan in the middle of it brings it forward, up an hour before', () => {
    expect(nextSleep(ms(16, 22), ms(16, 21), [ms(17, 9), ms(17, 15)], 480)).toMatchObject({ asleepBy: ms(17, 6), wakeAt: ms(17, 14), early: true });
    // No time left before it: the body's own time stays.
    expect(nextSleep(ms(17, 13), ms(16, 21), [ms(17, 15)], 480)).toMatchObject({ asleepBy: ms(17, 13), early: false });
  });
  it('says nothing when the last sleep is not known', () => {
    expect(nextSleep(ms(17, 8), null, [], 480)).toBeNull();
    expect(nextSleep(ms(19, 8), ms(16, 21), [], 480)).toBeNull();
  });
});
