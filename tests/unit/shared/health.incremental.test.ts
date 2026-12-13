// health-biometrics F57 (session edges) and F59 (the minute window of a routine sync).
import { describe, it, expect } from 'vitest';
import { emptyDay, mergeDayFrom, resyncFrom, utcDayStart, lastStoredMinute } from '../../../src/shared/health/minutes';
import { sessionEdge } from '../../../src/renderer/store/healthAutoSync';

describe('the minute window of a routine sync', () => {
  const date = '2026-12-10';
  const stored = emptyDay(date);
  stored.hr[300] = 60; stored.hr[700] = 64; stored.steps[710] = 12;

  it('starts an hour before the last stored minute', () => {
    expect(lastStoredMinute(stored)).toBe(710);
    expect(resyncFrom(date, stored)).toBe(utcDayStart(date) + 650 * 60_000);
  });
  it('reads the whole day when nothing usable is stored', () => {
    expect(resyncFrom(date, null)).toBe(utcDayStart(date));
    expect(resyncFrom(date, emptyDay(date))).toBe(utcDayStart(date));
    expect(resyncFrom(date, { ...stored, demo: true })).toBe(utcDayStart(date));
    const early = emptyDay(date); early.hr[20] = 60;
    expect(resyncFrom(date, early)).toBe(utcDayStart(date));
  });
  it('merges the read minutes in and keeps the earlier ones', () => {
    const from = resyncFrom(date, stored);
    const t = (min: number) => utcDayStart(date) + min * 60_000;
    const out = mergeDayFrom(date, { hr: [{ t: t(705), bpm: 80 }, { t: t(705) + 5000, bpm: 82 }, { t: t(760), bpm: 90 }, { t: t(760) + 5000, bpm: 90 }] }, stored, from);
    expect(out.hr[300]).toBe(60); // before the window: kept
    expect(out.hr[700]).toBeNull(); // in the window and not in the answer: replaced
    expect(out.hr[705]).toBe(81);
    expect(out.hr[760]).toBe(90);
    expect(out.steps[710]).toBe(12); // steps were not read: kept
    expect(stored.hr[705]).toBeNull(); // the stored day is not changed in place
  });
});

describe('session edges', () => {
  it('a work span opening or closing; a pause is neither', () => {
    expect(sessionEdge('idle', 'running')).toBe('start');
    expect(sessionEdge('break', 'running')).toBe('start');
    expect(sessionEdge('paused', 'running')).toBe('start');
    expect(sessionEdge('running', 'idle')).toBe('end');
    expect(sessionEdge('running', 'done')).toBe('end');
    expect(sessionEdge('running', 'break')).toBe('end');
    expect(sessionEdge('running', 'paused')).toBeNull();
    expect(sessionEdge('running', 'running')).toBeNull();
    expect(sessionEdge(undefined, 'idle')).toBeNull();
  });
});
