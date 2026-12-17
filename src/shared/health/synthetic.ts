// Demo data (F16): believable minutes and nights, so the window can be built
// and tested without a watch, and the tests have a realistic fixture. Seeded,
// so the same call gives the same data. Every day and night is marked demo.
//
// What it puts in, so the analytics have something true to find:
//  - a calm heart rate that follows the day (lower in the morning, higher late),
//  - walks (steps, heart rate up) between sessions,
//  - study raising the heart by an amount per tag, a slow climb after ~40 min,
//    and a recovery after,
//  - short nights → lower HRV, higher resting heart rate, more load next day.

import { addDaysYMD } from '../ymd';
import { emptyDay, utcDateOf, utcDates, utcDayStart } from './minutes';
import { DAY_MS, MINUTE_MS, type DailyHealth, type MinuteDay, type WorkSpan } from './types';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());
const hash = (s: string): number => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

const DEMO_TOPICS: Array<{ label: string; tag: string }> = [
  { label: 'Linear algebra problem set', tag: 'study' },
  { label: 'Thesis draft', tag: 'writing' },
  { label: 'Read chapter 4', tag: 'reading' },
  { label: 'Exam revision', tag: 'study' },
  { label: 'Fix parser bug', tag: 'code' },
  { label: 'Literature notes', tag: 'reading' },
];
/** Extra bpm a topic costs (demo only). */
const TAG_LOAD: Record<string, number> = { study: 11, writing: 8, code: 6, reading: 3 };

export interface DemoInput {
  /** Local days, inclusive. */
  from: string;
  to: string;
  /** Real spans already in the time log (demo sessions avoid them). */
  spans: readonly WorkSpan[];
  seed?: number;
  hourOf?: (ms: number) => number;
  dayStart?: (ymd: string) => number;
  now?: number;
}

export interface DemoData {
  days: MinuteDay[];
  daily: Record<string, DailyHealth>;
  /** Sessions made up for days with none of their own. */
  spans: WorkSpan[];
}

const localStart = (ymd: string): number => { const [y, m, d] = ymd.split('-').map(Number) as [number, number, number]; return new Date(y, m - 1, d).getTime(); };

export function makeDemo(input: DemoInput): DemoData {
  const r = rng(input.seed ?? 7);
  const hourOf = input.hourOf ?? ((ms: number) => new Date(ms).getHours() + new Date(ms).getMinutes() / 60);
  const dayStart = input.dayStart ?? localStart;
  const now = input.now ?? Date.now();

  // Nights first: each local day gets the night that ends on its morning.
  const daily: Record<string, DailyHealth> = {};
  const sleepWin: Array<{ start: number; end: number }> = [];
  const deficitOf = new Map<string, number>();
  for (let d = addDaysYMD(input.from, -30); d <= input.to; d = addDaysYMD(d, 1)) {
    const asleep = Math.round(Math.min(540, Math.max(270, 440 + 55 * gauss(r))));
    const deficit = (450 - asleep) / 60; // hours short
    deficitOf.set(d, deficit);
    const wake = dayStart(d) + (7 * 60 + 15 * gauss(r)) * MINUTE_MS;
    const inBed = asleep + Math.round(25 + 10 * r());
    const start = wake - inBed * MINUTE_MS;
    if (start > now) continue;
    sleepWin.push({ start, end: Math.min(wake, now) });
    const deep = Math.round(asleep * (0.16 + 0.03 * gauss(r)));
    const rem = Math.round(asleep * (0.21 + 0.03 * gauss(r)));
    daily[d] = {
      demo: true,
      restingHr: Math.round(57 + 1.2 * gauss(r) + 1.6 * Math.max(0, deficit)),
      hrvRmssd: Math.round(Math.exp(Math.log(46) + 0.1 * gauss(r) - 0.09 * Math.max(0, deficit)) * 10) / 10,
      respRate: Math.round((14.5 + 0.4 * gauss(r)) * 10) / 10,
      spo2: Math.round((96.5 + 0.6 * gauss(r)) * 10) / 10,
      tempDelta: Math.round(0.2 * gauss(r) * 100) / 100,
      sleep: {
        start: new Date(start).toISOString(), end: new Date(wake).toISOString(),
        minutesAsleep: asleep, minutesAwake: inBed - asleep, minutesInBed: inBed, efficiency: Math.round((asleep / inBed) * 100) / 100,
        deepMin: deep, remMin: rem, lightMin: asleep - deep - rem, wakeCount: Math.round(3 + 2 * r()), minutesToFallAsleep: Math.round(8 + 10 * r()),
      },
    };
  }

  // F89: the night's stages, adding up to the minutes above: cycles of about 90 minutes,
  // deep sleep early in the night, REM late (its own dice too).
  const sr = rng((input.seed ?? 7) + 202);
  for (const d of Object.values(daily)) {
    const s = d.sleep;
    if (!s) continue;
    const share = (w: readonly number[], total: number): number[] => { const x = w.map((v) => v * (0.75 + 0.5 * sr())); const sum = x.reduce((a, b) => a + b, 0); return x.map((v) => Math.round((v / sum) * total)); };
    const deep = share([0.36, 0.3, 0.2, 0.1, 0.04], s.deepMin ?? 0);
    const rem = share([0.06, 0.15, 0.22, 0.27, 0.3], s.remMin ?? 0);
    const light = share([0.2, 0.2, 0.2, 0.2, 0.2], s.lightMin ?? 0);
    const awake = share([0.4, 0.1, 0.15, 0.15, 0.2], s.minutesAwake);
    let seq = '';
    const add = (stage: string, min: number): void => { if (min > 0) seq += `${stage}${min}`; };
    deep.forEach((dp, i) => {
      add('a', awake[i]!);
      const l1 = Math.round(light[i]! * (0.35 + 0.2 * sr()));
      add('l', l1); add('d', dp);
      const l2 = Math.round((light[i]! - l1) * 0.8);
      add('l', l2); add('r', rem[i]!); add('l', light[i]! - l1 - l2);
    });
    d.stages = { start: s.start, seq };
  }

  // F88: a nap on some afternoons (its own dice, so the rest of a seed's data stays as it was).
  const nr = rng((input.seed ?? 7) + 101);
  for (const d of Object.keys(daily)) {
    if (nr() > 0.45) continue;
    const start = dayStart(d) + Math.round(13.4 * 60 + nr() * 130) * MINUTE_MS;
    const len = Math.round(22 + nr() * 40);
    if (start + len * MINUTE_MS > now) continue;
    daily[d]!.naps = [{ start: new Date(start).toISOString(), end: new Date(start + len * MINUTE_MS).toISOString(), minutesAsleep: Math.round(len * 0.9) }];
  }

  // Sessions: real ones, plus made-up ones on days with none.
  const real = input.spans.filter((s) => s.kind === 'work');
  const spans: WorkSpan[] = [];
  for (let d = addDaysYMD(input.from, -27); d <= input.to; d = addDaysYMD(d, 1)) {
    const ds = dayStart(d);
    if (real.some((s) => s.start >= ds && s.start < ds + DAY_MS)) continue;
    const dow = new Date(ds).getDay();
    const count = dow === 0 || dow === 6 ? Math.round(r() * 2) : 2 + Math.round(r() * 2);
    let t = ds + (8.5 + 1.5 * r()) * 3600_000;
    for (let k = 0; k < count; k++) {
      const topic = DEMO_TOPICS[Math.floor(r() * DEMO_TOPICS.length)]!;
      const len = Math.round(25 + r() * 75);
      const start = Math.round(t / MINUTE_MS) * MINUTE_MS;
      const end = start + len * MINUTE_MS;
      if (end > now) break;
      spans.push({ id: `demo-${d}-${k}`, taskId: null, label: topic.label, tag: topic.tag, kind: 'work', start, end });
      t = end + (20 + r() * 150) * MINUTE_MS;
    }
  }
  const work = [...real, ...spans].sort((a, b) => a.start - b.start);

  const days: MinuteDay[] = [];
  const fromMs = dayStart(addDaysYMD(input.from, -28));
  const toMs = Math.min(now, dayStart(addDaysYMD(input.to, 1)));
  let walk = 0;
  for (const date of utcDates(utcDateOf(fromMs), utcDateOf(toMs - 1))) {
    const day = emptyDay(date);
    day.demo = true;
    day.move = new Array<number | null>(day.hr.length).fill(null);
    const ds = utcDayStart(date);
    let wi = work.findIndex((w) => w.end > ds);
    for (let i = 0; i < 1440; i++) {
      const t = ds + i * MINUTE_MS;
      if (t < fromMs || t >= toMs) continue;
      if (r() < 0.04) continue; // watch off the wrist / gaps
      const asleep = sleepWin.some((w) => t >= w.start && t < w.end);
      while (wi >= 0 && wi < work.length && work[wi]!.end <= t) wi++;
      const w = wi >= 0 && wi < work.length && work[wi]!.start <= t ? work[wi] : undefined;
      const prevEnd = work.filter((x) => x.end <= t && t - x.end < 12 * MINUTE_MS).pop();
      const h = hourOf(t);
      let hr: number; let steps = 0;
      if (asleep) {
        hr = 52 + 2 * gauss(r);
      } else if (w) {
        const minIn = (t - w.start) / MINUTE_MS;
        const localDay = Object.keys(daily).find((k) => t >= dayStart(k) && t < dayStart(k) + DAY_MS);
        const deficit = localDay ? Math.max(0, deficitOf.get(localDay) ?? 0) : 0;
        const tag = w.tag ?? 'study';
        const elev = (TAG_LOAD[tag] ?? 5 + (hash(tag) % 6)) * (1 + 0.25 * deficit) + (h >= 14 && h < 18 ? 3 : 0);
        const climb = Math.max(0, minIn - 40) * 0.12;
        hr = 63 + elev + climb + 2.5 * gauss(r);
        steps = r() < 0.05 ? Math.round(r() * 3) : 0;
      } else {
        if (walk <= 0 && r() < 0.012) walk = Math.round(5 + r() * 12);
        const after = prevEnd ? Math.max(0, 1 - (t - prevEnd.end) / (6 * MINUTE_MS)) * 8 : 0;
        if (walk > 0) { walk--; steps = Math.round(85 + 20 * r()); hr = 96 + 5 * gauss(r); } else hr = 61 + 3 * Math.sin(((h - 9) / 24) * 2 * Math.PI) + after + 2.5 * gauss(r);
      }
      const bpm = Math.round(hr * 10) / 10;
      day.hr[i] = bpm; day.hrMin[i] = Math.round(bpm - 3); day.hrMax[i] = Math.round(bpm + 3); day.hrN[i] = 12;
      day.steps[i] = steps;
      day.move![i] = steps > 20 ? 1 : 0;
    }
    days.push(day);
  }
  return { days, daily, spans };
}
