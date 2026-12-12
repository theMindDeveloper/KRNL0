// The Health window's day (health-biometrics F21) from stored minutes, nights
// and the report: a 5-minute heart-rate curve (walking left out), walks, wake
// and bed, heart rate now. Pure: the main process and the dev preview share it.

import { addDaysYMD, localYMD } from '../ymd';
import { prepare, type HealthReport } from './engine';
import { median } from './stats';
import { MINUTE_MS, type DailyFile, type MinuteDay, type WorkSpan } from './types';
import type { HealthDayDetail } from './window';

const localStart = (ymd: string): number => {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getTime();
};

/**
 * F79: a local day is 23 or 25 hours on daylight-saving days: it ends at the
 * next local date's start, and every point is placed by its clock time (the
 * repeated hour of a fall-back day draws over itself; the skipped hour of a
 * spring-forward day stays empty).
 */
const clockMinute = (t: number): number => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };

export function buildDayDetail(input: { days: readonly MinuteDay[]; daily: DailyFile; spans: readonly WorkSpan[]; report: HealthReport; date: string; now?: number }): HealthDayDetail {
  const { daily, spans, report, date } = input;
  const now = input.now ?? Date.now();
  const a = localStart(date);
  const end = localStart(addDaysYMD(date, 1));
  const p = prepare({ days: input.days, daily, spans }, a, end);
  const s = p.series;
  const n = Math.min(s.length, Math.round((end - a) / MINUTE_MS));
  const moving = new Uint8Array(n);
  for (let i = 0; i < n; i++) if ((s.steps[i] ?? 0) > 20) for (let j = Math.max(0, i - 3); j < Math.min(n, i + 9); j++) moving[j] = 1;
  // the real minutes of the day, by clock minute (0-1439)
  const hrC = new Float64Array(1440).fill(NaN), stC = new Float64Array(1440).fill(NaN), movC = new Uint8Array(1440);
  let steps = 0;
  for (let i = 0; i < n; i++) {
    const c = clockMinute(s.start + i * MINUTE_MS);
    if (Number.isFinite(s.hr[i]!)) hrC[c] = s.hr[i]!;
    const st = s.steps[i]!;
    if (Number.isFinite(st)) { steps += st; stC[c] = (Number.isFinite(stC[c]!) ? stC[c]! : 0) + st; }
    if (moving[i]) movC[c] = 1;
  }
  const curve: Array<number | null> = [];
  for (let b = 0; b < 288; b++) {
    const v: number[] = [];
    for (let c = b * 5; c < b * 5 + 5; c++) if (Number.isFinite(hrC[c]!) && !movC[c]) v.push(hrC[c]!);
    curve.push(v.length >= 2 ? Math.round(median(v) * 10) / 10 : null);
  }
  const minutes: Array<number | null> = [];
  for (let c = 0; c < 1440; c++) minutes.push(Number.isFinite(hrC[c]!) ? Math.round(hrC[c]!) : null);
  const walks: Array<[number, number]> = [];
  for (let c = 0; c < 1440; c++) {
    if (stC[c]! > 20) {
      const w = walks[walks.length - 1];
      if (w && c - w[1] <= 2) w[1] = c; else walks.push([c, c]);
    }
  }
  const minOf = (iso: string | undefined): number | null => {
    if (!iso) return null;
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return null;
    return t < a ? -1 : t >= end ? 1440 : clockMinute(t);
  };
  const wake = minOf(daily.days[date]?.sleep?.end);
  const bed = minOf(daily.days[addDaysYMD(date, 1)]?.sleep?.start);
  const isToday = date === localYMD(new Date(now));
  let nowHr: number | null = null;
  if (isToday) {
    const iNow = Math.floor((now - a) / MINUTE_MS);
    for (let i = Math.min(n - 1, iNow); i >= Math.max(0, iNow - 20); i--) if (Number.isFinite(s.hr[i]!)) { nowHr = Math.round(s.hr[i]!); break; }
  }
  const sessions = report.sessions.filter((x) => localYMD(new Date(x.start)) === date).sort((x, y) => x.start.localeCompare(y.start));
  return {
    date, curve, minutes, walks, steps: Math.round(steps), sessions,
    wakeMin: wake !== null && wake >= 0 && wake < 1440 ? wake : null,
    bedMin: bed !== null && bed >= 0 && bed < 1440 ? bed : null,
    calm: report.baseline.centerHr,
    nowHr,
    nowMin: isToday ? clockMinute(now) : null,
  };
}
