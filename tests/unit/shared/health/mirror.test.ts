// health-server-sync F2, F9, NF3: the merges are order-free and repeatable.
import { describe, expect, it } from 'vitest';
import {
  canonical, coachDocOf, dataDocOrder, isDataDoc, mergeCoachMonths, mergeDailyFiles, mergeDataDoc, mergeMinuteDays, mergeStatus,
  REDACTED_WORDS, statusOf, type CoachMonthDoc,
} from '../../../../src/shared/health/mirror';
import { MINUTES_PER_DAY, type DailyFile, type MinuteDay } from '../../../../src/shared/health/types';

let seed = 7;
const rnd = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const maybe = (p: number, v: () => number): number | null => (rnd() < p ? v() : null);

function randomDay(): MinuteDay {
  const hr: Array<number | null> = [];
  const d = { v: 1 as const, date: '2026-12-12', hr, hrMin: [] as Array<number | null>, hrMax: [] as Array<number | null>, hrN: [] as Array<number | null>, steps: [] as Array<number | null>, hrv: [] as Array<number | null>, move: [] as Array<number | null>, ble: [] as Array<number | null> };
  for (let i = 0; i < MINUTES_PER_DAY; i++) {
    const h = maybe(0.6, () => 55 + Math.floor(rnd() * 4));
    d.hr.push(h);
    d.hrMin.push(h === null ? null : h - Math.floor(rnd() * 2));
    d.hrMax.push(h === null ? null : h + Math.floor(rnd() * 2));
    d.hrN.push(h === null ? null : 1 + Math.floor(rnd() * 3));
    d.steps.push(maybe(0.3, () => Math.floor(rnd() * 3)));
    d.hrv.push(maybe(0.2, () => 30 + Math.floor(rnd() * 3)));
    d.move.push(maybe(0.2, () => Math.floor(rnd() * 2)));
    d.ble.push(h !== null && rnd() < 0.3 ? 1 : null);
  }
  return d;
}

const same = (a: unknown, b: unknown): void => expect(canonical(a)).toBe(canonical(b));

describe('minute days (F2)', () => {
  it('order-free and repeatable on random days', () => {
    for (let k = 0; k < 20; k++) {
      const a = randomDay();
      const b = randomDay();
      const c = randomDay();
      const ab = mergeMinuteDays(a, b);
      same(ab, mergeMinuteDays(b, a));
      same(mergeMinuteDays(a, ab), ab);
      same(mergeMinuteDays(ab, ab), ab);
      same(mergeMinuteDays(mergeMinuteDays(a, b), c), mergeMinuteDays(a, mergeMinuteDays(b, c)));
    }
  });

  it('Google beats Bluetooth, more samples beat fewer, steps keep the larger count', () => {
    const empty = (): MinuteDay => ({ v: 1, date: '2026-12-12', hr: Array(MINUTES_PER_DAY).fill(null), hrMin: Array(MINUTES_PER_DAY).fill(null), hrMax: Array(MINUTES_PER_DAY).fill(null), hrN: Array(MINUTES_PER_DAY).fill(null), steps: Array(MINUTES_PER_DAY).fill(null), hrv: Array(MINUTES_PER_DAY).fill(null) });
    const ble = empty();
    ble.hr[600] = 90; ble.hrN[600] = 60; ble.ble = Array(MINUTES_PER_DAY).fill(null); ble.ble[600] = 1; ble.steps[600] = 40;
    const google = empty();
    google.hr[600] = 84; google.hrN[600] = 4; google.steps[600] = 12;
    google.hr[601] = 80; google.hrN[601] = 2;
    const more = empty();
    more.hr[601] = 82; more.hrN[601] = 5;
    const m = mergeMinuteDays(mergeMinuteDays(ble, google), more);
    expect(m.hr[600]).toBe(84);
    expect(m.ble).toBeUndefined();
    expect(m.steps[600]).toBe(40);
    expect(m.hr[601]).toBe(82);
    // A Bluetooth minute with nothing from Google stays, marked.
    const only = mergeMinuteDays(ble, empty());
    expect(only.hr[600]).toBe(90);
    expect(only.ble?.[600]).toBe(1);
  });
});

describe('nights (F2)', () => {
  it('per date, every field either side has; order-free', () => {
    const a: DailyFile = { v: 1, days: { '2026-12-10': { restingHr: 58 }, '2026-12-11': { sleep: { start: 's', end: 'e', minutesAsleep: 400, minutesAwake: 20, minutesInBed: 420, efficiency: 0.95 } } } };
    const b: DailyFile = { v: 1, days: { '2026-12-10': { hrvRmssd: 41 }, '2026-12-11': { sleep: { start: 's', end: 'e2', minutesAsleep: 380, minutesAwake: 30, minutesInBed: 410, efficiency: 0.92 }, restingHr: 57 } } };
    const ab = mergeDailyFiles(a, b);
    same(ab, mergeDailyFiles(b, a));
    same(mergeDailyFiles(a, ab), ab);
    expect(ab.days['2026-12-10']).toEqual({ restingHr: 58, hrvRmssd: 41 });
    expect(ab.days['2026-12-11']?.restingHr).toBe(57);
    expect(ab.days['2026-12-11']?.sleep?.end).toBe('e'); // the longer night in bed wins
    const c: DailyFile = { v: 1, days: { '2026-12-10': { restingHr: 60, spo2: 97 } } };
    same(mergeDailyFiles(mergeDailyFiles(a, b), c), mergeDailyFiles(a, mergeDailyFiles(b, c)));
  });

  it('a newer Google read wins, also when its value is smaller or a night was re-scored', () => {
    const t8 = '2026-12-11T08:00:00.000Z', t830 = '2026-12-11T08:30:00.000Z', t9 = '2026-12-11T09:00:00.000Z';
    const older: DailyFile = { v: 1, days: { '2026-12-11': { restingHr: 60, hrvRmssd: 40, sleep: { start: 's', end: 'e', minutesAsleep: 400, minutesAwake: 20, minutesInBed: 420, efficiency: 0.95 }, read: { restingHr: t8, hrvRmssd: t8, sleep: t8 } } } };
    const newer: DailyFile = { v: 1, days: { '2026-12-11': { restingHr: 57, sleep: { start: 's', end: 'e', minutesAsleep: 390, minutesAwake: 30, minutesInBed: 420, efficiency: 0.93, deepMin: 80 }, read: { restingHr: t9, sleep: t9 } } } };
    const third: DailyFile = { v: 1, days: { '2026-12-11': { hrvRmssd: 44, read: { hrvRmssd: t830 } } } };
    const m = mergeDailyFiles(older, newer);
    same(m, mergeDailyFiles(newer, older));
    same(mergeDailyFiles(mergeDailyFiles(older, newer), third), mergeDailyFiles(older, mergeDailyFiles(newer, third)));
    expect(m.days['2026-12-11']?.restingHr).toBe(57);
    expect(m.days['2026-12-11']?.sleep?.deepMin).toBe(80);
    expect(mergeDailyFiles(m, third).days['2026-12-11']?.hrvRmssd).toBe(44);
  });
});

describe('status (F1, F2)', () => {
  it('leaves out the email, the Google id, errors and consent; the later sync wins', () => {
    const s = statusOf({ v: 1, connected: true, account: 'x@y', healthUserId: 'u1', lastSyncError: 'boom', assistant: 'allowed', lastSyncAt: '2026-12-12T10:00:00Z', devices: [{ id: 'd', model: 'Fitbit Air', battery: 80 }], minutesThrough: '2026-12-11' });
    expect(Object.keys(s).sort()).toEqual(['devices', 'lastSyncAt', 'v']);
    const older = { v: 1 as const, lastSyncAt: '2026-12-12T09:00:00Z', devices: [{ id: 'd', model: 'Fitbit Air', battery: 90 }] };
    const m = mergeStatus(older, s);
    same(m, mergeStatus(s, older));
    const third = { v: 1 as const, lastSyncAt: '2026-12-12T09:30:00Z', devices: [{ id: 'd', model: 'Fitbit Air', battery: 85 }] };
    same(mergeStatus(mergeStatus(older, s), third), mergeStatus(older, mergeStatus(s, third)));
    expect(m.devices?.[0]?.battery).toBe(80);
    expect(m.lastSyncAt).toBe('2026-12-12T10:00:00Z');
  });
});

describe('coach log (F2, F9)', () => {
  const ev = (id: string, at: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ v: 1, id, at, type: 'coach', on: true, ...extra });
  it('keeps every event by id, in time order, order-free', () => {
    const a: CoachMonthDoc = { v: 1, events: [ev('1', '2026-12-01T10:00:00Z'), ev('3', '2026-12-03T10:00:00Z')] };
    const b: CoachMonthDoc = { v: 1, events: [ev('2', '2026-12-02T10:00:00Z'), ev('3', '2026-12-03T10:00:00Z'), { v: 1, id: '9', at: '2026-12-04T00:00:00Z', type: 'fromANewerApp' }] };
    const ab = mergeCoachMonths(a, b);
    same(ab, mergeCoachMonths(b, a));
    same(mergeCoachMonths(a, ab), ab);
    expect(ab.events.map((e) => e.id)).toEqual(['1', '2', '3', '9']);
    const c: CoachMonthDoc = { v: 1, events: [ev('3', '2026-12-03T10:00:00Z', { on: false }), ev('4', '2026-12-04T10:00:00Z')] };
    same(mergeCoachMonths(mergeCoachMonths(a, b), c), mergeCoachMonths(a, mergeCoachMonths(b, c)));
  });

  it('a forget on one device redacts the other device copy of older health events', () => {
    const shown = { v: 1, id: 's1', at: '2026-12-05T10:00:00Z', type: 'shown', suggestionId: 'x', kind: 'SC-03', subject: 's', usesHealth: true, text: 'Your heart rate was high', proactive: true };
    const verdict = { v: 1, id: 'v1', at: '2026-12-05T11:00:00Z', type: 'verdict', checkId: 'c', kind: 'SC-03', subject: 's', result: 'helped', words: 'HR fell 6 bpm', effect: 6, interval: [2, 9], unit: 'bpm', usesHealth: true };
    const later = { ...shown, id: 's2', at: '2026-12-09T10:00:00Z', text: 'New one after the forget' };
    const other: CoachMonthDoc = { v: 1, events: [shown, verdict, later] };
    const forgetter: CoachMonthDoc = { v: 1, events: [{ ...shown, text: '' }, ev('f', '2026-12-08T00:00:00Z', { type: 'healthForgotten' })] };
    const m = mergeCoachMonths(other, forgetter);
    same(m, mergeCoachMonths(forgetter, other));
    const byId = Object.fromEntries(m.events.map((e) => [e.id as string, e]));
    expect(byId.s1?.text).toBe('');
    expect(byId.v1?.words).toBe(REDACTED_WORDS);
    expect(byId.s2?.text).toBe('New one after the forget');
    // A forget known from another month reaches this one too.
    const lone = mergeCoachMonths(other, { v: 1, events: [] }, '2026-12-08T00:00:00Z');
    expect(lone.events.find((e) => e.id === 'v1')?.words).toBe(REDACTED_WORDS);
  });
});

describe('names', () => {
  it('knows its documents and orders today first', () => {
    for (const n of ['health:day:2026-12-12', 'health:daily', 'health:status', 'health:forgotten', 'coach:board-1:log:2026-12']) expect(isDataDoc(n)).toBe(true);
    for (const n of ['boards', 'board:b1', 'health:x', 'coach:b:log:2026']) expect(isDataDoc(n)).toBe(false);
    expect(coachDocOf('coach:board-1:log:2026-12')).toEqual({ boardId: 'board-1', month: '2026-12' });
    expect(['health:day:2026-12-10', 'coach:b:log:2026-12', 'health:day:2026-12-12', 'health:daily', 'health:forgotten'].sort(dataDocOrder))
      .toEqual(['health:forgotten', 'health:daily', 'health:day:2026-12-12', 'health:day:2026-12-10', 'coach:b:log:2026-12']);
    expect(mergeDataDoc('board:b1', {}, {})).toBeNull();
  });
});
