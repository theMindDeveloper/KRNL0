// Live heart rate over Bluetooth (health-biometrics F63-F69, Decision 76
// amendment "live heart rate over Bluetooth"). While a study session runs,
// KRNL0 reads the watch's standard Bluetooth heart rate (GATT Heart Rate
// Service 0x180D, Heart Rate Measurement 0x2A37) about once a second, straight
// from the laptop. Pure: the parser, the fake source, the minute fold and what
// the window draws, shared by the main process, the renderer and the preview.

import type { BaselineSummary } from './engine';
import { effortOf } from './meaning';
import { MINUTES_PER_DAY, MINUTE_MS, type MinuteDay } from './types';
import { emptyDay, utcDateOf, utcDayStart } from './minutes';
import { loadOf } from './session';
import type { Pulse } from './pulse';

/** A watch found nearby that shares heart rate. `id` is what the OS calls it (often a rotating address); `name` is what it advertises. */
export interface LiveDevice { id: string; name: string }

/** One reading: when (ms) and beats a minute. */
export interface LiveSample { t: number; bpm: number }

/**
 * off: not set up or turned off. waiting: on, no session running.
 * searching: a session runs and KRNL0 looks for the watch. live: readings arrive.
 * lost: the link dropped during the session; KRNL0 tries again quietly.
 */
export type LiveStatus = 'off' | 'waiting' | 'searching' | 'live' | 'lost';

/** What the window, the CLI and the device card know about live heart rate. */
export interface LiveView {
  on: boolean;
  device: LiveDevice | null;
  status: LiveStatus;
  /** The newest reading, and when it came (ms). */
  bpm: number | null;
  at: number | null;
  /** The guided setup holds the watch (a test connection, no session needed). */
  testing: boolean;
  /** Readings kept for this session (memory only). */
  samples: number;
  /** A development build reading the fake source (KRNL0_FAKE_HR). */
  fake: boolean;
}

export const OFF_VIEW: LiveView = { on: false, device: null, status: 'off', bpm: null, at: null, testing: false, samples: 0, fake: false };

/** A reading older than this is not live any more: the window falls back to Google's data. */
export const LIVE_STALE_MS = 10_000;
/** A minute needs this many readings to be stored. */
export const MIN_SAMPLES_PER_MINUTE = 10;
/** The most readings a session keeps in memory (4 hours at one a second). */
export const MAX_SESSION_SAMPLES = 4 * 3600;

// ── the Bluetooth Heart Rate Measurement (0x2A37) ─────────────────────────────

export interface HrMeasurement {
  bpm: number;
  /** null when the sensor does not report contact. */
  contact: boolean | null;
  /** RR intervals in ms, when sent. */
  rr: number[];
}

/**
 * Reads one Heart Rate Measurement value (Bluetooth Heart Rate Service spec,
 * 3.1.1): flags, then the rate as uint8 or uint16 (little endian), then
 * optional energy expended (uint16) and RR intervals (uint16, 1/1024 s).
 * Returns null for a malformed value, a rate of 0, or "no skin contact".
 */
export function parseHrMeasurement(bytes: Uint8Array): HrMeasurement | null {
  if (bytes.length < 2) return null;
  const flags = bytes[0]!;
  const wide = (flags & 0x01) !== 0;
  const contactSupported = (flags & 0x04) !== 0;
  const contactDetected = (flags & 0x02) !== 0;
  const energy = (flags & 0x08) !== 0;
  const hasRr = (flags & 0x10) !== 0;
  let i = 1;
  let bpm: number;
  if (wide) {
    if (bytes.length < 3) return null;
    bpm = bytes[1]! | (bytes[2]! << 8);
    i = 3;
  } else {
    bpm = bytes[1]!;
    i = 2;
  }
  if (energy) i += 2;
  const rr: number[] = [];
  if (hasRr) for (; i + 1 < bytes.length; i += 2) rr.push(Math.round(((bytes[i]! | (bytes[i + 1]! << 8)) * 1000) / 1024));
  const contact = contactSupported ? contactDetected : null;
  if (contact === false || bpm <= 0 || bpm > 250) return null;
  return { bpm, contact, rr };
}

// ── the fake source (development and the preview) ────────────────────────────

/** A small, repeatable noise in [-1, 1] for a whole second. */
function noise(sec: number, seed: number): number {
  let h = (sec * 374761393 + seed * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 0xffffffff) * 2 - 1;
}

/**
 * A believable study heart rate for second `t` of a session that began at
 * `from`: calm near 66, a slow climb of about 10 over the first 40 minutes, a
 * breathing wobble and a little noise. Pure, so the main process and the
 * preview show the same numbers.
 */
export function fakeBpm(t: number, from: number, seed = 7): number {
  const min = Math.max(0, (t - from) / MINUTE_MS);
  const climb = 10 * (1 - Math.exp(-min / 25));
  const sec = Math.floor(t / 1000);
  const wobble = 2.2 * Math.sin(sec / 4.5) + 1.4 * Math.sin(sec / 37);
  return Math.round(66 + climb + wobble + 1.5 * noise(sec, seed));
}

// ── into stored minutes ──────────────────────────────────────────────────────

export interface LiveMinute { start: number; mean: number; min: number; max: number; n: number }

/** Readings folded per minute (only minutes with enough readings), oldest first. */
export function foldLiveMinutes(samples: readonly LiveSample[], minN = MIN_SAMPLES_PER_MINUTE): LiveMinute[] {
  const by = new Map<number, { sum: number; min: number; max: number; n: number }>();
  for (const s of samples) {
    if (!Number.isFinite(s.bpm) || s.bpm < 25 || s.bpm > 240) continue;
    const k = Math.floor(s.t / MINUTE_MS) * MINUTE_MS;
    const b = by.get(k) ?? { sum: 0, min: Infinity, max: -Infinity, n: 0 };
    b.sum += s.bpm; b.n++; b.min = Math.min(b.min, s.bpm); b.max = Math.max(b.max, s.bpm);
    by.set(k, b);
  }
  return [...by.entries()].filter(([, b]) => b.n >= minN).sort((a, b) => a[0] - b[0])
    .map(([start, b]) => ({ start, mean: Math.round((b.sum / b.n) * 10) / 10, min: b.min, max: b.max, n: b.n }));
}

/**
 * Puts Bluetooth minutes into the stored days (one MinuteDay per UTC day,
 * marked in `ble`). Google's own minute wins: a minute Google already has is
 * left alone, and a later sync replaces a Bluetooth minute when Google sends
 * one (minutes.ts). Returns only the days that changed.
 */
export function mergeLiveMinutes(days: ReadonlyMap<string, MinuteDay | null>, minutes: readonly LiveMinute[]): MinuteDay[] {
  const out = new Map<string, MinuteDay>();
  for (const m of minutes) {
    const date = utcDateOf(m.start);
    let d = out.get(date);
    if (!d) {
      const prev = days.get(date) ?? null;
      const base = prev && !prev.demo ? prev : emptyDay(date);
      d = { ...base, hr: [...base.hr], hrMin: [...base.hrMin], hrMax: [...base.hrMax], hrN: [...base.hrN], ble: base.ble ? [...base.ble] : new Array<number | null>(MINUTES_PER_DAY).fill(null) };
      delete d.demo;
    }
    const i = Math.floor((m.start - utcDayStart(date)) / MINUTE_MS);
    if (i < 0 || i >= MINUTES_PER_DAY) continue;
    if (d.hr[i] != null && d.ble?.[i] !== 1) continue; // Google has this minute
    const n0 = d.ble?.[i] === 1 && d.hr[i] != null ? d.hrN[i] ?? 0 : 0;
    if (n0 > 0) {
      // F83: the minute already has readings (a pause inside it): they are added, never overwritten
      const n = n0 + m.n;
      d.hr[i] = Math.round(((d.hr[i]! * n0 + m.mean * m.n) / n) * 10) / 10;
      d.hrMin[i] = Math.min(d.hrMin[i] ?? m.min, m.min); d.hrMax[i] = Math.max(d.hrMax[i] ?? m.max, m.max); d.hrN[i] = n;
    } else { d.hr[i] = m.mean; d.hrMin[i] = m.min; d.hrMax[i] = m.max; d.hrN[i] = m.n; }
    d.ble![i] = 1;
    out.set(date, d);
  }
  return [...out.values()];
}

// ── what the window draws ────────────────────────────────────────────────────

/** Your calm heart rate at a time of day (the 4-hour block, else the overall), or null before there is a baseline. */
export function calmAt(baseline: BaselineSummary | null | undefined, t: number, hourOf: (ms: number) => number = (ms) => new Date(ms).getHours()): number | null {
  if (!baseline?.ok) return null;
  return baseline.blocks[Math.floor(hourOf(t) / 4)]?.centerHr ?? baseline.centerHr;
}

export const LIVE_SPARK_SEC = 60;

/**
 * The live reading for the strip and the device card: the mean of the last
 * five seconds, the last minute second by second, and the effort word. Null
 * when nothing came in the last LIVE_STALE_MS (the window then shows Google's
 * reading with its age).
 */
export function livePulseOf(samples: readonly LiveSample[], baseline: BaselineSummary | null | undefined, now: number, hourOf?: (ms: number) => number): Pulse | null {
  const last = samples[samples.length - 1];
  if (!last || now - last.t > LIVE_STALE_MS || last.t > now + 2000) return null;
  const recent = samples.filter((s) => s.t > last.t - 5000);
  const bpm = Math.round(recent.reduce((a, s) => a + s.bpm, 0) / recent.length);
  const endSec = Math.floor(last.t / 1000);
  const bySec = new Map<number, number>();
  for (const s of samples) if (s.t > last.t - LIVE_SPARK_SEC * 1000) bySec.set(Math.floor(s.t / 1000), s.bpm);
  const spark = Array.from({ length: LIVE_SPARK_SEC }, (_, i) => bySec.get(endSec - (LIVE_SPARK_SEC - 1 - i)) ?? null);
  const calm = calmAt(baseline, last.t, hourOf);
  return { bpm, at: new Date(last.t).toISOString(), ageMin: 0, spark, effort: calm === null ? null : effortOf(loadOf(bpm - calm)), live: true };
}

/**
 * The session's effort from the per-second readings, for the live chart:
 * [minutes into the session, load] per bucket (15 s for the first hour, then
 * 30 s), oldest first. Empty without a baseline.
 */
export function liveTraceOf(samples: readonly LiveSample[], sessionStart: number, baseline: BaselineSummary | null | undefined, hourOf?: (ms: number) => number): Array<[number, number]> {
  if (!baseline?.ok || samples.length === 0) return [];
  const span = (samples[samples.length - 1]!.t - sessionStart) / 1000;
  const bucket = span > 3600 ? 30_000 : 15_000;
  const by = new Map<number, { sum: number; n: number }>();
  for (const s of samples) {
    if (s.t < sessionStart) continue;
    const k = Math.floor((s.t - sessionStart) / bucket);
    const b = by.get(k) ?? { sum: 0, n: 0 };
    b.sum += s.bpm; b.n++;
    by.set(k, b);
  }
  const out: Array<[number, number]> = [];
  for (const [k, b] of [...by.entries()].sort((a, c) => a[0] - c[0])) {
    const t = sessionStart + (k + 0.5) * bucket;
    const calm = calmAt(baseline, t, hourOf);
    if (calm === null) continue;
    out.push([((k + 0.5) * bucket) / MINUTE_MS, loadOf(b.sum / b.n - calm)]);
  }
  return out;
}

/** "live" or how long since the last reading, for the CLI. */
export function liveStatusLine(v: LiveView, now: number): string {
  const dev = v.device ? v.device.name : 'no watch picked';
  const head = `live heart rate: ${v.on ? 'on' : 'off'} · ${dev}`;
  switch (v.status) {
    case 'off': return v.device ? `${head} · turned off` : `${head} · set it up in Health → device card → Live heart rate, or run krnl health live pick`;
    case 'waiting': return `${head} · waiting for a session (connects when the timer runs)`;
    case 'searching': return `${head} · looking for the watch`;
    case 'lost': return `${head} · link dropped, trying again${v.bpm !== null && v.at !== null ? ` · last ${v.bpm} bpm ${Math.round((now - v.at) / 1000)} s ago` : ''}`;
    case 'live': return `${head} · live${v.bpm !== null && v.at !== null ? ` · ${v.bpm} bpm (${Math.max(0, Math.round((now - v.at) / 1000))} s ago)` : ''}${v.fake ? ' · FAKE SOURCE' : ''}`;
  }
}
