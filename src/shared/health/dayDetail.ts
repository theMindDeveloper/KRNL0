// The Health window's day (health-biometrics F21) from stored minutes, nights
// and the report: a 5-minute heart-rate curve (walking left out), walks, wake
// and bed, heart rate now. Pure: the main process and the dev preview share it.

import { addDaysYMD, localYMD } from '../ymd';
import { prepare, type HealthReport } from './engine';
import { median } from './stats';
import { DAY_MS, MINUTE_MS, type DailyFile, type MinuteDay, type WorkSpan } from './types';
import type { HealthDayDetail } from './window';

const localStart = (ymd: string): number => {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getTime();
};

export function buildDayDetail(input: { days: readonly MinuteDay[]; daily: DailyFile; spans: readonly WorkSpan[]; report: HealthReport; date: string; now?: number }): HealthDayDetail {
  const { daily, spans, report, date } = input;
  const now = input.now ?? Date.now();
  const a = localStart(date);
  const p = prepare({ days: input.days, daily, spans }, a, a + DAY_MS);
  const s = p.series;
  const moving = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) if ((s.steps[i] ?? 0) > 20) for (let j = Math.max(0, i - 3); j < Math.min(s.length, i + 9); j++) moving[j] = 1;
  const curve: Array<number | null> = [];
  for (let b = 0; b < 288; b++) {
    const v: number[] = [];
    for (let i = b * 5; i < b * 5 + 5 && i < s.length; i++) if (Number.isFinite(s.hr[i]!) && !moving[i]) v.push(s.hr[i]!);
    curve.push(v.length >= 2 ? Math.round(median(v) * 10) / 10 : null);
  }
  const minutes: Array<number | null> = [];
  for (let i = 0; i < 1440; i++) { const v = i < s.length ? s.hr[i]! : NaN; minutes.push(Number.isFinite(v) ? Math.round(v) : null); }
  const walks: Array<[number, number]> = [];
  let steps = 0;
  for (let i = 0; i < s.length; i++) {
    const st = s.steps[i]!;
    if (Number.isFinite(st)) steps += st;
    if (st > 20) {
      const w = walks[walks.length - 1];
      if (w && i - w[1] <= 2) w[1] = i; else walks.push([i, i]);
    }
  }
  const minOf = (iso: string | undefined): number | null => {
    if (!iso) return null;
    const t = Date.parse(iso);
    return Number.isFinite(t) ? Math.round((t - a) / MINUTE_MS) : null;
  };
  const wake = minOf(daily.days[date]?.sleep?.end);
  const bed = minOf(daily.days[addDaysYMD(date, 1)]?.sleep?.start);
  const isToday = date === localYMD(new Date(now));
  let nowHr: number | null = null;
  if (isToday) {
    const iNow = Math.floor((now - a) / MINUTE_MS);
    for (let i = Math.min(s.length - 1, iNow); i >= Math.max(0, iNow - 20); i--) if (Number.isFinite(s.hr[i]!)) { nowHr = Math.round(s.hr[i]!); break; }
  }
  const sessions = report.sessions.filter((x) => localYMD(new Date(x.start)) === date).sort((x, y) => x.start.localeCompare(y.start));
  return {
    date, curve, minutes, walks, steps: Math.round(steps), sessions,
    wakeMin: wake !== null && wake >= 0 && wake < 1440 ? wake : null,
    bedMin: bed !== null && bed >= 0 && bed < 1440 ? bed : null,
    calm: report.baseline.centerHr,
    nowHr,
    nowMin: isToday ? Math.floor((now - a) / MINUTE_MS) : null,
  };
}
