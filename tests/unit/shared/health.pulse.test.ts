// health-biometrics F51: the newest heart rate, its age, the last hour, and the same effort words.
import { describe, it, expect } from 'vitest';
import { pulseOf, SPARK_MIN } from '../../../src/shared/health/pulse';
import type { MinuteDay } from '../../../src/shared/health/types';
import type { BaselineSummary } from '../../../src/shared/health/engine';

const day = (date: string, fill: (i: number) => number | null): MinuteDay => {
  const hr = Array.from({ length: 1440 }, (_, i) => fill(i));
  return { v: 1, date, hr, hrMin: hr, hrMax: hr, hrN: hr.map((v) => (v === null ? null : 1)) } as unknown as MinuteDay;
};
const base = (center: number): BaselineSummary => ({ ok: true, calmMinutes: 900, centerHr: center, spread: 4, blocks: Array.from({ length: 6 }, (_, i) => ({ from: `${i * 4}`, to: `${i * 4 + 4}`, centerHr: center, minutes: 150 })) });
const at = (iso: string): number => Date.parse(iso);

describe('pulseOf', () => {
  it('takes the newest minute with a reading and says how old it is', () => {
    const d = day('2026-12-11', (i) => (i <= 18 * 60 + 47 ? 60 + (i % 7) : null));
    const p = pulseOf([d], base(62), at('2026-12-11T19:04:00Z'), () => 12)!;
    expect(p.at).toBe('2026-12-11T18:47:00.000Z');
    expect(p.ageMin).toBe(17);
    expect(p.bpm).toBe(60 + ((18 * 60 + 47) % 7));
    expect(p.spark).toHaveLength(SPARK_MIN);
    expect(p.spark[SPARK_MIN - 1]).toBe(p.bpm);
  });

  it('uses the effort words: calm near your calm heart rate, higher well above it', () => {
    const now = at('2026-12-11T12:00:00Z');
    const calm = pulseOf([day('2026-12-11', (i) => (i < 719 ? 63 : null))], base(62), now, () => 12)!;
    const high = pulseOf([day('2026-12-11', (i) => (i < 719 ? 80 : null))], base(62), now, () => 12)!;
    expect(calm.effort).toBe('calm');
    expect(['high', 'very high']).toContain(high.effort);
    expect(pulseOf([day('2026-12-11', (i) => (i < 719 ? 63 : null))], null, now)!.effort).toBeNull();
  });

  it('reaches back across midnight for the last hour, and leaves gaps where the watch had nothing', () => {
    const y = day('2026-12-10', (i) => (i >= 1410 ? 58 : null));
    const t = day('2026-12-11', (i) => (i <= 10 && i !== 5 ? 59 : null));
    const p = pulseOf([y, t], base(60), at('2026-12-11T00:12:00Z'))!;
    expect(p.at).toBe('2026-12-11T00:10:00.000Z');
    expect(p.spark.filter((v) => v !== null).length).toBe(30 + 10);
    expect(p.spark[SPARK_MIN - 1 - 5]).toBeNull();
  });

  it('shows nothing when the newest reading is older than 12 hours, or there is none', () => {
    expect(pulseOf([day('2026-12-11', (i) => (i < 60 ? 60 : null))], base(60), at('2026-12-11T14:00:00Z'))).toBeNull();
    expect(pulseOf([], base(60), Date.now())).toBeNull();
  });
});
