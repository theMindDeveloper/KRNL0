// Live heart rate (health-biometrics F51, owner 2026-12-11: "i want to see live
// heart rate too"). The newest minute Google has, its age, the last hour as a
// sparkline, and the same effort word as everywhere else. Google's data
// arrives only after the watch syncs through the phone, so the age is always
// shown: this is "your heart rate 4 min ago", never a fake live pulse.

import type { BaselineSummary } from './engine';
import { effortOf, type Effort } from './meaning';
import { utcDayStart } from './minutes';
import { loadOf } from './session';
import type { MinuteDay } from './types';

export interface Pulse {
  /** Beats per minute in the newest minute with a reading. */
  bpm: number;
  /** When that minute started (ISO). */
  at: string;
  /** Minutes between that reading and now. */
  ageMin: number;
  /** The SPARK_MIN minutes up to the reading, oldest first (null where the watch had nothing). */
  spark: Array<number | null>;
  /** Over your calm heart rate for that time of day; null until there is a baseline. */
  effort: Effort | null;
  /** Read over Bluetooth from the watch this second (F66): shown as "live", never with an age. */
  live?: boolean;
}

export const SPARK_MIN = 60;
/** Older than this, a reading is not "now" any more and nothing is shown. */
export const PULSE_MAX_AGE_MIN = 12 * 60;

export function pulseOf(days: readonly MinuteDay[], baseline: BaselineSummary | null, now: number, hourOf: (ms: number) => number = (ms) => new Date(ms).getHours()): Pulse | null {
  // every minute with a reading, newest last
  const byTime = new Map<number, number>();
  for (const d of days) {
    const a = utcDayStart(d.date);
    d.hr.forEach((v, i) => { if (typeof v === 'number' && Number.isFinite(v) && v > 0) byTime.set(a + i * 60_000, v); });
  }
  let t = -Infinity;
  for (const k of byTime.keys()) if (k > t && k <= now) t = k;
  if (!Number.isFinite(t)) return null;
  const ageMin = Math.max(0, Math.round((now - t) / 60_000));
  if (ageMin > PULSE_MAX_AGE_MIN) return null;
  const bpm = Math.round(byTime.get(t)!);
  const spark = Array.from({ length: SPARK_MIN }, (_, i) => {
    const v = byTime.get(t - (SPARK_MIN - 1 - i) * 60_000);
    return v === undefined ? null : Math.round(v * 10) / 10;
  });
  const block = baseline?.blocks[Math.floor(hourOf(t) / 4)]?.centerHr ?? null;
  const calm = baseline?.ok ? block ?? baseline.centerHr : null;
  return { bpm, at: new Date(t).toISOString(), ageMin, spark, effort: calm === null ? null : effortOf(loadOf(bpm - calm)) };
}
