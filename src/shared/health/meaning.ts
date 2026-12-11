// What the numbers mean for someone who works or studies (health-biometrics
// F29-F34, owner 2026-12-11: "focus on what all of that information means for
// someone who wants to work"). Heart rate, HRV and sleep only feed these
// answers; the window shows words and times, never bpm or ms. Pure.

import type { HealthReport } from './engine';
import type { Readiness } from './readiness';
import type { SessionScore } from './session';
import { loadOf } from './session';
import { mean, median } from './stats';

export type Effort = 'calm' | 'steady' | 'high' | 'very high';
/** The window's word for a load 0-100 (the engine's "engaged" reads "steady"). */
export const effortOf = (load: number): Effort => (load < 25 ? 'calm' : load < 50 ? 'steady' : load < 75 ? 'high' : 'very high');

export type VerdictIcon = 'moon' | 'spark' | 'heart' | 'clock';
export interface Verdict {
  tone: 'good' | 'normal' | 'easy' | 'unknown';
  title: string;
  reasons: Array<{ icon: VerdictIcon; text: string }>;
}

export interface BestHours {
  /** Minutes of the day. */
  from: number;
  to: number;
  /** Average load inside the window. */
  load: number;
}

export interface HourEffort {
  hour: number;
  /** Average load while working in that hour; null = too little work to tell. */
  load: number | null;
  /** Work minutes measured in that hour. */
  minutes: number;
}

export interface SessionRow {
  id: string;
  name: string;
  tag: string | null;
  /** Minutes of the local day. */
  from: number;
  to: number;
  /** Load per 10 minutes (null = no heart rate then). */
  efforts: Array<number | null>;
  load: number | null;
  /** "calm, then high after 50 min". */
  story: string;
}

export interface Advice {
  icon: 'coffee' | 'spark' | 'clock' | 'moon';
  lead: string;
  text: string;
}

export interface SoFar {
  workedMin: number;
  inBestMin: number | null;
  breaks: number;
  longestMin: number;
}

export interface SleepBucket {
  label: string;
  /** Average load of the next day's sessions; null below the minimum days. */
  load: number | null;
  days: number;
}

export interface HealthMeaning {
  verdict: Verdict;
  rows: SessionRow[];
  advice: Advice | null;
  soFar: SoFar;
  best: BestHours | null;
  hours: HourEffort[];
  /** Load by 10 minutes into a session (0, 10, ... 120); null = too few sessions. */
  through: Array<number | null>;
  breakAfter: number | null;
  tags: Array<{ tag: string; load: number; effort: Effort; sessions: number }>;
  sleep: SleepBucket[];
  /** Hours of sleep from which the next day is no harder (null = not known yet). */
  sleepNeedH: number | null;
}

const FIRST_HOUR = 6;
const LAST_HOUR = 23;
const MIN_HOUR_MINUTES = 30;
const MIN_THROUGH = 3;
const MIN_SLEEP_DAYS = 2;
const BREAK_GAP = 5;

const pad = (n: number): string => String(n).padStart(2, '0');
export const hhmm = (m: number): string => `${pad(Math.floor(m / 60) % 24)}:${pad(Math.round(m) % 60)}`;
export const hoursText = (min: number): string => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? (m ? `${h} h ${m} m` : `${h} h`) : `${m} m`;
};
const minuteOfDay = (iso: string, dayStart: number): number => Math.round((Date.parse(iso) - dayStart) / 60_000);
const localDayStart = (ymd: string): number => {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getTime();
};
const localYmdOf = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Load per 10 minutes from a session's 5-minute bins. */
export function effortsOf(s: SessionScore): Array<number | null> {
  const n = Math.max(1, Math.ceil(s.minutes / 10));
  const out: Array<number | null> = [];
  for (let k = 0; k < n; k++) {
    const el = s.bins.filter((b) => b.at >= k * 10 && b.at < k * 10 + 10 && b.elevation !== null).map((b) => b.elevation!);
    out.push(el.length ? loadOf(mean(el)) : null);
  }
  return out;
}

/** How a session went, in words: "calm all through", "steady, then high after 50 min". */
export function storyOf(efforts: ReadonlyArray<number | null>): string {
  const words = efforts.map((v) => (v === null ? null : effortOf(v)));
  const order: Effort[] = ['calm', 'steady', 'high', 'very high'];
  const known = words.filter((w): w is Effort => w !== null);
  if (!known.length) return 'not enough heart rate';
  const first = known[0]!;
  const top = known.reduce((a, w) => (order.indexOf(w) > order.indexOf(a) ? w : a), first);
  if (top === first) return `${first} all through`;
  const at = words.findIndex((w) => w === top);
  return `${first}, then ${top} after ${Math.max(10, at * 10)} min`;
}

/** Can I do hard work today? From the night before (readiness) and the best hours. */
export function verdictOf(r: Readiness | undefined, best: BestHours | null, isToday: boolean): Verdict {
  const reasons: Verdict['reasons'] = [];
  const slept = r?.sleep.minutes ?? null;
  const usual = r?.sleep.median ?? null;
  const sleptText = slept !== null ? `You slept ${hoursText(slept)}` : null;
  const bestText = best ? { icon: 'spark' as const, text: `Your best hours: ${hhmm(best.from)} to ${hhmm(best.to)}` } : null;
  let tone: Verdict['tone'] = 'unknown';
  let title = isToday ? 'Wear the watch tonight to see how ready you are' : 'Not enough data for this day';
  if (r && r.state === 'recovered') {
    tone = 'good';
    title = isToday ? 'A good day for deep work' : 'It was a good day for deep work';
    reasons.push({ icon: 'moon', text: `${sleptText ?? 'You slept well'} and your body recovered well` });
  } else if (r && r.state === 'normal') {
    tone = 'normal';
    title = isToday ? 'A usual day: hard work fits in your best hours' : 'It was a usual day';
    reasons.push({ icon: 'moon', text: `${sleptText ?? 'A usual night'}; your body recovered as usual` });
  } else if (r && r.state === 'strained') {
    tone = 'easy';
    title = isToday ? 'Go easy today: short blocks, more breaks' : 'It was a day to go easy';
    const short = slept !== null && usual !== null && slept < usual - 30;
    reasons.push({ icon: 'moon', text: short ? `${sleptText}, less than your usual ${hoursText(usual!)}` : `${sleptText ?? 'Last night'}; your body has not fully recovered` });
  }
  if (bestText) reasons.push(bestText);
  return { tone, title, reasons };
}

/** When working is easiest for you: average load per hour of the day, and the calmest two-hour-or-longer window. */
export function bestHoursOf(sessions: readonly SessionScore[]): { hours: HourEffort[]; best: BestHours | null } {
  const acc = new Map<number, { el: number[]; minutes: number }>();
  for (const s of sessions) {
    if (s.status !== 'scored') continue;
    const start = Date.parse(s.start);
    for (const b of s.bins) {
      if (b.elevation === null) continue;
      const h = new Date(start + b.at * 60_000).getHours();
      const a = acc.get(h) ?? { el: [], minutes: 0 };
      a.el.push(b.elevation); a.minutes += 5;
      acc.set(h, a);
    }
  }
  const hours: HourEffort[] = [];
  for (let h = FIRST_HOUR; h <= LAST_HOUR; h++) {
    const a = acc.get(h);
    hours.push({ hour: h, minutes: a?.minutes ?? 0, load: a && a.minutes >= MIN_HOUR_MINUTES ? loadOf(mean(a.el)) : null });
  }
  let best: BestHours | null = null;
  for (const len of [3, 2]) {
    for (let i = 0; i + len <= hours.length; i++) {
      const win = hours.slice(i, i + len);
      if (win.some((x) => x.load === null)) continue;
      const load = mean(win.map((x) => x.load!));
      if (!best || load < best.load) best = { from: win[0]!.hour * 60, to: (win[len - 1]!.hour + 1) * 60, load: Math.round(load) };
    }
    if (best) break;
  }
  return { hours, best };
}

/** Load by minutes into a session, and when to take a break (just before the climb). */
export function throughOf(sessions: readonly SessionScore[], climbAt: number | null): { through: Array<number | null>; breakAfter: number | null } {
  const through: Array<number | null> = [];
  for (let m = 0; m <= 120; m += 10) {
    const v = sessions.filter((s) => s.status === 'scored').map((s) => s.bins.filter((b) => b.at >= m && b.at < m + 10 && b.elevation !== null).map((b) => b.elevation!)).filter((x) => x.length).map((x) => mean(x));
    through.push(v.length >= MIN_THROUGH ? loadOf(median(v)) : null);
  }
  return { through, breakAfter: climbAt === null ? null : Math.max(20, Math.round((climbAt - 5) / 5) * 5) };
}

/** Effort the day after, by hours slept. */
export function sleepEffectOf(report: HealthReport): { buckets: SleepBucket[]; needH: number | null } {
  const defs: Array<[string, number, number]> = [['under 6 h', 0, 360], ['6 to 7 h', 360, 420], ['7 to 8 h', 420, 480], ['8 h or more', 480, 24 * 60]];
  const sleepOf = new Map(report.days.map((d) => [d.date, d.readiness.sleep.minutes ?? d.sleepMin]));
  const buckets = defs.map(([label, lo, hi]) => {
    const days = new Set<string>();
    const loads: number[] = [];
    for (const s of report.sessions) {
      if (s.load === null) continue;
      const day = localYmdOf(s.start);
      const sl = sleepOf.get(day);
      if (sl === null || sl === undefined || sl < lo || sl >= hi) continue;
      days.add(day); loads.push(s.load);
    }
    return { label, days: days.size, load: days.size >= MIN_SLEEP_DAYS ? Math.round(mean(loads)) : null };
  });
  const known = buckets.map((b, i) => ({ ...b, i })).filter((b) => b.load !== null);
  let needH: number | null = null;
  if (known.length >= 2) {
    const low = Math.min(...known.map((b) => b.load!));
    const first = known.find((b) => b.load! <= low * 1.06);
    if (first && first.i > 0) needH = [0, 6, 7, 8][first.i]!;
  }
  return { buckets, needH };
}

/** Everything the window says, for one local day, from the report. */
export function meaningOf(report: HealthReport, date: string, now = Date.now()): HealthMeaning {
  const dayStart = localDayStart(date);
  const isToday = now >= dayStart && now < dayStart + 86_400_000;
  const nowMin = isToday ? Math.floor((now - dayStart) / 60_000) : null;
  const { hours, best } = bestHoursOf(report.sessions);
  const climb = report.findings.find((f) => f.kind === 'climb');
  const climbAt = typeof climb?.data?.['climbAt'] === 'number' ? (climb.data['climbAt'] as number) : null;
  const { through, breakAfter } = throughOf(report.sessions, climbAt);
  const day = report.days.find((d) => d.date === date);
  const verdict = verdictOf(day?.readiness, best, isToday);

  const daySessions = report.sessions.filter((s) => localYmdOf(s.start) === date).sort((a, b) => a.start.localeCompare(b.start));
  const rows: SessionRow[] = daySessions.map((s) => {
    const efforts = effortsOf(s);
    return { id: s.id, name: s.label || 'Work', tag: s.tag, from: minuteOfDay(s.start, dayStart), to: minuteOfDay(s.end, dayStart), efforts, load: s.load, story: storyOf(efforts) };
  });

  // So far: time worked, in the best hours, breaks between blocks, the longest block
  let worked = 0, inBest = 0, breaks = 0, longest = 0, blockFrom = -1, blockTo = -1;
  for (const r of rows) {
    worked += r.to - r.from;
    if (best) inBest += Math.max(0, Math.min(r.to, best.to) - Math.max(r.from, best.from));
    if (blockTo >= 0 && r.from - blockTo >= BREAK_GAP) { breaks++; longest = Math.max(longest, blockTo - blockFrom); blockFrom = r.from; }
    if (blockFrom < 0) blockFrom = r.from;
    blockTo = Math.max(blockTo, r.to);
  }
  if (blockFrom >= 0) longest = Math.max(longest, blockTo - blockFrom);
  const soFar: SoFar = { workedMin: worked, inBestMin: best ? inBest : null, breaks, longestMin: longest };

  const advice = adviceOf(rows, best, breakAfter, nowMin, soFar);
  const tags = report.tags.filter((t) => t.meanLoad !== null && t.scored >= 2)
    .map((t) => ({ tag: t.tag, load: Math.round(t.meanLoad!), effort: effortOf(t.meanLoad!), sessions: t.scored }))
    .sort((a, b) => b.load - a.load);
  const { buckets, needH } = sleepEffectOf(report);
  return { verdict, rows, advice, soFar, best, hours, through, breakAfter, tags, sleep: buckets, sleepNeedH: needH };
}

/** One thing to do now (today) or what the day came to (other days). Never medical advice. */
export function adviceOf(rows: readonly SessionRow[], best: BestHours | null, breakAfter: number | null, nowMin: number | null, soFar: SoFar): Advice | null {
  if (nowMin === null) {
    if (!rows.length) return null;
    return { icon: 'clock', lead: `You worked ${hoursText(soFar.workedMin)}.`, text: soFar.inBestMin !== null ? `${hoursText(soFar.inBestMin)} of it in your best hours; the longest stretch without a break was ${hoursText(soFar.longestMin)}.` : `The longest stretch without a break was ${hoursText(soFar.longestMin)}.` };
  }
  const last = rows[rows.length - 1];
  if (last && nowMin - last.to <= 15 && nowMin >= last.to - 5) {
    // the last 30 minutes of the session just finished (or running)
    const tail = last.efforts.slice(-3).filter((v): v is number => v !== null);
    if (tail.length >= 2 && tail.every((v) => v >= 50)) {
      return { icon: 'coffee', lead: 'Take a break now.', text: `Your effort has been ${effortOf(Math.min(...tail))} for ${tail.length * 10} minutes. After you stop, it usually comes back down within 8 minutes.` };
    }
    if (breakAfter !== null && last.to - last.from >= breakAfter) {
      return { icon: 'coffee', lead: `A break fits now.`, text: `You have worked ${last.to - last.from} minutes in a row; your effort usually starts climbing after about ${breakAfter}.` };
    }
  }
  if (best && nowMin < best.from) return { icon: 'spark', lead: `Your best hours start at ${hhmm(best.from)}.`, text: 'Keep your hardest task for then: your body stays calmest while you work in those hours.' };
  if (best && nowMin < best.to) return { icon: 'spark', lead: `You are in your best hours until ${hhmm(best.to)}.`, text: 'A good time for your hardest task.' };
  if (breakAfter !== null) return { icon: 'clock', lead: `Plan blocks of about ${breakAfter} minutes.`, text: 'After that your effort usually starts climbing; a short break keeps the next block easier.' };
  return null;
}
