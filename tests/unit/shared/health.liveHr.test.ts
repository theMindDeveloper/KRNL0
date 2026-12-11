/** health-biometrics F63-F69 — live heart rate over Bluetooth: the pure parts. */
import { describe, it, expect } from 'vitest';
import { calmAt, fakeBpm, foldLiveMinutes, liveStatusLine, livePulseOf, liveTraceOf, mergeLiveMinutes, OFF_VIEW, parseHrMeasurement, type LiveSample } from '../../../src/shared/health/liveHr';
import { buildDay, emptyDay, lastStoredMinute, mergeDayFrom, resyncFrom, utcDayStart } from '../../../src/shared/health/minutes';
import type { BaselineSummary } from '../../../src/shared/health/engine';
import type { MinuteDay } from '../../../src/shared/health/types';

const MIN = 60_000;
const baseline = (center: number): BaselineSummary => ({ ok: true, centerHr: center, spreadHr: 4, calmMinutes: 900, blocks: Array.from({ length: 6 }, () => ({ centerHr: center, spreadHr: 4, n: 150 })) } as unknown as BaselineSummary);

describe('F63 the Heart Rate Measurement (0x2A37)', () => {
  it('reads an 8-bit rate', () => {
    expect(parseHrMeasurement(Uint8Array.from([0x00, 72]))).toEqual({ bpm: 72, contact: null, rr: [] });
  });
  it('reads a 16-bit rate (little endian)', () => {
    expect(parseHrMeasurement(Uint8Array.from([0x01, 0x2c, 0x00]))?.bpm).toBe(44);
    expect(parseHrMeasurement(Uint8Array.from([0x01, 0xb4, 0x00]))?.bpm).toBe(180);
  });
  it('skips energy expended and reads RR intervals in ms', () => {
    // flags: 16-bit off, contact supported + detected, energy, RR
    const m = parseHrMeasurement(Uint8Array.from([0x02 | 0x04 | 0x08 | 0x10, 64, 0x10, 0x00, 0x00, 0x04, 0x00, 0x02]));
    expect(m).toEqual({ bpm: 64, contact: true, rr: [1000, 500] });
  });
  it('gives nothing for no skin contact, 0 bpm or a short value', () => {
    expect(parseHrMeasurement(Uint8Array.from([0x04, 70]))).toBeNull(); // contact supported, not detected
    expect(parseHrMeasurement(Uint8Array.from([0x00, 0]))).toBeNull();
    expect(parseHrMeasurement(Uint8Array.from([0x01, 0x40]))).toBeNull();
    expect(parseHrMeasurement(new Uint8Array(0))).toBeNull();
  });
});

describe('F67 per-second readings into stored minutes', () => {
  const t0 = Date.parse('2026-12-11T10:00:00Z');
  const secs = (from: number, n: number, bpm: (i: number) => number): LiveSample[] => Array.from({ length: n }, (_, i) => ({ t: from + i * 1000, bpm: bpm(i) }));

  it('folds a minute with enough readings: mean, min, max, count', () => {
    const m = foldLiveMinutes([...secs(t0, 60, (i) => 60 + (i % 3)), ...secs(t0 + MIN, 5, () => 90)]);
    expect(m).toHaveLength(1); // the second minute has only 5 readings
    expect(m[0]).toMatchObject({ start: t0, min: 60, max: 62, n: 60 });
    expect(m[0]!.mean).toBeCloseTo(61, 0);
  });

  it('fills minutes Google has not sent, marked as Bluetooth; Google\'s own minute wins', () => {
    const day = emptyDay('2026-12-11');
    const i0 = (t0 - utcDayStart('2026-12-11')) / MIN;
    day.hr[i0] = 58; // Google already has 10:00
    const out = mergeLiveMinutes(new Map([['2026-12-11', day]]), foldLiveMinutes(secs(t0, 180, () => 70)));
    expect(out).toHaveLength(1);
    expect(out[0]!.hr[i0]).toBe(58);
    expect(out[0]!.ble?.[i0]).toBeNull();
    expect(out[0]!.hr[i0 + 1]).toBe(70);
    expect(out[0]!.ble?.[i0 + 1]).toBe(1);
    expect(out[0]!.hrN[i0 + 2]).toBe(60);
  });

  it('a session over UTC midnight writes into both days', () => {
    const mid = Date.parse('2026-12-12T00:00:00Z');
    const out = mergeLiveMinutes(new Map(), foldLiveMinutes(secs(mid - 2 * MIN, 240, () => 66)));
    expect(out.map((d) => d.date).sort()).toEqual(['2026-12-11', '2026-12-12']);
    expect(out.find((d) => d.date === '2026-12-11')!.hr[1439]).toBe(66);
    expect(out.find((d) => d.date === '2026-12-12')!.hr[1]).toBe(66);
  });

  it('never writes into demo data: a demo day is started fresh', () => {
    const demo: MinuteDay = { ...emptyDay('2026-12-11'), demo: true };
    demo.hr[5] = 99;
    const [d] = mergeLiveMinutes(new Map([['2026-12-11', demo]]), foldLiveMinutes(secs(t0, 60, () => 70)));
    expect(d!.demo).toBeUndefined();
    expect(d!.hr[5]).toBeNull();
  });
});

describe('F67 the Google sync and Bluetooth minutes', () => {
  const date = '2026-12-11';
  const a = utcDayStart(date);
  const withBle = (): MinuteDay => {
    const d = emptyDay(date);
    d.hr[600] = 60; d.hrN[600] = 4; // Google, 10:00
    d.ble = new Array<number | null>(1440).fill(null);
    for (let i = 601; i < 660; i++) { d.hr[i] = 72; d.hrN[i] = 60; d.ble[i] = 1; } // Bluetooth 10:01-10:59
    return d;
  };

  it('the last stored minute ignores Bluetooth minutes, so the resync still reads under them', () => {
    const d = withBle();
    expect(lastStoredMinute(d)).toBe(600);
    expect(resyncFrom(date, d)).toBe(a + (600 - 60) * MIN);
  });

  it('a partial sync keeps Bluetooth minutes Google does not have, and Google replaces the ones it does', () => {
    const merged = mergeDayFrom(date, { hr: [{ t: a + 620 * MIN + 5000, bpm: 64 }] }, withBle(), a + 540 * MIN);
    expect(merged.hr[620]).toBe(64);
    expect(merged.ble?.[620]).toBeNull();
    expect(merged.hr[630]).toBe(72);
    expect(merged.ble?.[630]).toBe(1);
    expect(merged.hr[600]).toBeNull(); // Google's re-read had nothing at 10:00 this time: its own minute follows Google
  });

  it('a whole-day read keeps Bluetooth minutes too', () => {
    const built = buildDay(date, { hr: [{ t: a + 640 * MIN, bpm: 61 }] }, withBle());
    expect(built.hr[640]).toBe(61);
    expect(built.hr[650]).toBe(72);
    expect(built.ble?.[650]).toBe(1);
    expect(built.ble?.[640]).toBeNull();
  });

  it('when Google has every minute, the Bluetooth mark goes away', () => {
    const samples = Array.from({ length: 59 }, (_, k) => ({ t: a + (601 + k) * MIN, bpm: 70 }));
    const built = buildDay(date, { hr: samples }, withBle());
    expect(built.ble).toBeUndefined();
  });
});

describe('F65 F66 what the window draws', () => {
  const now = Date.parse('2026-12-11T10:30:00Z');
  const samples = Array.from({ length: 90 }, (_, i) => ({ t: now - (89 - i) * 1000, bpm: 70 + (i % 2) }));

  it('the live reading: the last five seconds, the last minute per second, marked live', () => {
    const p = livePulseOf(samples, baseline(62), now, () => 10)!;
    expect(p.live).toBe(true);
    expect(p.ageMin).toBe(0);
    expect(p.bpm).toBe(71); // the last five readings: 71 70 71 70 71
    expect(p.spark).toHaveLength(60);
    expect(p.spark.every((v) => v !== null)).toBe(true);
    expect(p.effort).not.toBeNull();
  });

  it('a reading older than 10 seconds is not live (the window shows Google\'s reading)', () => {
    expect(livePulseOf(samples, baseline(62), now + 11_000)).toBeNull();
    expect(livePulseOf([], baseline(62), now)).toBeNull();
  });

  it('the effort trace: 15-second buckets from the session start, none without a baseline', () => {
    const start = now - 10 * MIN;
    const tr = liveTraceOf(samples, start, baseline(60), () => 10);
    expect(tr.length).toBe(7); // 90 s of readings ending 10 min in: buckets 34 to 40
    expect(tr[0]![0]).toBeGreaterThan(8.5);
    expect(tr.every(([, v]) => v > 0)).toBe(true);
    expect(liveTraceOf(samples, start, null)).toEqual([]);
    expect(calmAt(null, now)).toBeNull();
  });

  it('the fake source is repeatable and believable', () => {
    const from = Date.parse('2026-12-11T09:00:00Z');
    expect(fakeBpm(from + 5000, from)).toBe(fakeBpm(from + 5000, from));
    for (let s = 0; s < 3600; s += 37) { const v = fakeBpm(from + s * 1000, from); expect(v).toBeGreaterThan(55); expect(v).toBeLessThan(90); }
  });

  it('the CLI line says what is happening', () => {
    expect(liveStatusLine(OFF_VIEW, now)).toMatch(/krnl health live pick/);
    expect(liveStatusLine({ ...OFF_VIEW, on: true, device: { id: 'a', name: 'Google Fitbit Air' }, status: 'live', bpm: 71, at: now - 2000 }, now)).toMatch(/live · 71 bpm \(2 s ago\)/);
    expect(liveStatusLine({ ...OFF_VIEW, on: true, device: { id: 'a', name: 'X' }, status: 'waiting' }, now)).toMatch(/waiting for a session/);
  });
});
