// Findings (F11): patterns between what you studied and what your body did.
// Each one needs a minimum amount of data, carries its numbers and a
// confidence, and never claims a cause. Pure.

import type { Readiness } from './readiness';
import { fmtH } from './readiness';
import type { SessionScore } from './session';
import { cohenD, corrP, mean, median, round, spearman } from './stats';

export type Confidence = 'low' | 'medium' | 'high';

export interface Finding {
  id: string;
  kind: 'tag' | 'timeOfDay' | 'climb' | 'sleep' | 'readiness' | 'recovery' | 'longSessions';
  /** One plain sentence. */
  title: string;
  /** What it rests on, in words. */
  evidence: string;
  /** Something to try (never medical advice). */
  suggestion: string;
  n: number;
  /** Size of the effect on its own scale (load points, bpm, minutes or r). */
  effect: number;
  confidence: Confidence;
  data: Record<string, unknown>;
}

export interface DayPoint {
  date: string;
  focusMin: number;
  meanLoad: number | null;
  sleepMin: number | null;
  readiness: Readiness | null;
}

export const MAX_FINDINGS = 6;
const MIN_PER_GROUP = 3;
const MIN_DAYS = 7;

const conf = (score: number): Confidence => (score >= 2 ? 'high' : score >= 1 ? 'medium' : 'low');
const confOfD = (d: number, nMin: number): Confidence => conf((Math.abs(d) >= 0.8 ? 2 : Math.abs(d) >= 0.5 ? 1 : 0) + (nMin >= 15 ? 1 : nMin >= 8 ? 0 : -1));
const confOfR = (r: number, n: number): Confidence => {
  const p = corrP(r, n);
  return p < 0.01 && n >= 14 ? 'high' : p < 0.1 ? 'medium' : 'low';
};

const pretty = (tag: string): string => (tag === 'untagged' ? 'untagged work' : tag);

function partOfDay(iso: string, hourOf: (ms: number) => number): 'morning' | 'afternoon' | 'evening' | 'night' {
  const h = hourOf(Date.parse(iso));
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
}

function groupLoads<K extends string>(sessions: readonly SessionScore[], key: (s: SessionScore) => K): Map<K, number[]> {
  const m = new Map<K, number[]>();
  for (const s of sessions) {
    if (s.load === null) continue;
    const k = key(s);
    (m.get(k) ?? m.set(k, []).get(k)!).push(s.load);
  }
  return m;
}

function tagFinding(scored: readonly SessionScore[]): Finding | null {
  const groups = [...groupLoads(scored, (s) => s.tag ?? 'untagged')].filter(([, v]) => v.length >= MIN_PER_GROUP);
  if (groups.length < 2) return null;
  groups.sort((a, b) => mean(b[1]) - mean(a[1]));
  const [topTag, top] = groups[0]!;
  const rest = groups.slice(1).flatMap(([, v]) => v);
  const diff = mean(top) - mean(rest);
  if (diff < 5) return null;
  const d = cohenD(top, rest);
  const [lowTag, low] = groups[groups.length - 1]!;
  return {
    id: 'tag-load', kind: 'tag',
    title: `${cap(pretty(topTag))} sessions load your body the most: ${Math.round(mean(top))} against ${Math.round(mean(rest))} for your other work.`,
    evidence: `${top.length} ${pretty(topTag)} sessions vs ${rest.length} others; lightest is ${pretty(lowTag)} (${Math.round(mean(low))}, ${low.length} sessions). Effect size d = ${round(d, 2)}.`,
    suggestion: `Put ${pretty(topTag)} in the hours where your load is lowest, and keep those sessions shorter with a real break after.`,
    n: top.length + rest.length, effect: round(diff, 1), confidence: confOfD(d, Math.min(top.length, rest.length)),
    data: { groups: groups.map(([tag, v]) => ({ tag, sessions: v.length, meanLoad: round(mean(v), 1) })) },
  };
}

function timeOfDayFinding(scored: readonly SessionScore[], hourOf: (ms: number) => number): Finding | null {
  const groups = [...groupLoads(scored, (s) => partOfDay(s.start, hourOf))].filter(([, v]) => v.length >= MIN_PER_GROUP);
  if (groups.length < 2) return null;
  groups.sort((a, b) => mean(a[1]) - mean(b[1]));
  const [bestPart, best] = groups[0]!;
  const [worstPart, worst] = groups[groups.length - 1]!;
  const diff = mean(worst) - mean(best);
  if (diff < 5) return null;
  const d = cohenD(worst, best);
  return {
    id: 'time-of-day', kind: 'timeOfDay',
    title: `You study with the least strain in the ${bestPart} (load ${Math.round(mean(best))}) and the most in the ${worstPart} (${Math.round(mean(worst))}).`,
    evidence: `${best.length} ${bestPart} and ${worst.length} ${worstPart} sessions; d = ${round(d, 2)}.`,
    suggestion: `Plan your hardest subject for the ${bestPart}.`,
    n: groups.reduce((a, [, v]) => a + v.length, 0), effect: round(diff, 1), confidence: confOfD(d, Math.min(best.length, worst.length)),
    data: { parts: groups.map(([part, v]) => ({ part, sessions: v.length, meanLoad: round(mean(v), 1) })) },
  };
}

/** Where the heart starts climbing inside a session (bins relative to the first 15 minutes). */
function climbFinding(scored: readonly SessionScore[]): Finding | null {
  const long = scored.filter((s) => s.minutes >= 30);
  if (long.length < MIN_PER_GROUP) return null;
  const rise = new Map<number, number[]>();
  for (const s of long) {
    const early = s.bins.filter((b) => b.at < 15 && b.hr !== null).map((b) => b.hr!);
    if (early.length < 2) continue;
    const ref = median(early);
    for (const b of s.bins) if (b.hr !== null && b.at >= 15) (rise.get(b.at) ?? rise.set(b.at, []).get(b.at)!).push(b.hr - ref);
  }
  let climbAt: number | null = null;
  for (const at of [...rise.keys()].sort((a, b) => a - b)) {
    const v = rise.get(at)!;
    if (v.length >= MIN_PER_GROUP && median(v) >= 3) { climbAt = at; break; }
  }
  const drifts = long.filter((s) => s.drift !== null);
  const meanDrift = drifts.length ? mean(drifts.map((s) => s.drift!)) : NaN;
  if (climbAt === null) {
    if (long.length < 5) return null;
    return {
      id: 'climb', kind: 'climb',
      title: `Your heart rate holds steady through long sessions: no climb in ${long.length} sessions of 30 minutes or more.`,
      evidence: Number.isFinite(meanDrift) ? `Average drift ${round(meanDrift, 1)} bpm per 10 minutes.` : 'No session rose 3 bpm over its start.',
      suggestion: 'Keep taking real breaks by time on task (every 60 to 90 minutes).',
      n: long.length, effect: Number.isFinite(meanDrift) ? round(meanDrift, 1) : 0, confidence: long.length >= 10 ? 'medium' : 'low',
      data: { climbAt: null, meanDrift: Number.isFinite(meanDrift) ? round(meanDrift, 2) : null },
    };
  }
  const reaching = rise.get(climbAt)!.length;
  return {
    id: 'climb', kind: 'climb',
    title: `About ${climbAt} minutes into a session your heart rate starts climbing (+${round(median(rise.get(climbAt)!), 1)} bpm over its start).`,
    evidence: `${reaching} of ${long.length} sessions of 30+ minutes reached that point; average drift ${Number.isFinite(meanDrift) ? round(meanDrift, 1) : '–'} bpm per 10 min.`,
    // A rise is not tiredness (in the lab, tiredness shows as a fall): it can be the task getting harder,
    // pressure, caffeine or a meal. Breaks come from time on task, not from this (research A1).
    suggestion: 'A rise can be the task getting harder or pressure, not tiredness: take breaks by time on task (a real break every 60 to 90 minutes).',
    n: reaching, effect: round(median(rise.get(climbAt)!), 1), confidence: reaching >= 10 ? 'high' : reaching >= 5 ? 'medium' : 'low',
    data: { climbAt, meanDrift: Number.isFinite(meanDrift) ? round(meanDrift, 2) : null, bins: [...rise].sort((a, b) => a[0] - b[0]).map(([at, v]) => ({ at, n: v.length, rise: round(median(v), 1) })) },
  };
}

function sleepFinding(days: readonly DayPoint[]): Finding | null {
  const withLoad = days.filter((d) => d.sleepMin !== null && d.meanLoad !== null);
  const withFocus = days.filter((d) => d.sleepMin !== null && d.focusMin > 0);
  const out: Array<{ r: number; n: number; what: 'load' | 'focus' }> = [];
  if (withLoad.length >= MIN_DAYS) out.push({ r: spearman(withLoad.map((d) => d.sleepMin!), withLoad.map((d) => d.meanLoad!)), n: withLoad.length, what: 'load' });
  if (withFocus.length >= MIN_DAYS) out.push({ r: spearman(withFocus.map((d) => d.sleepMin!), withFocus.map((d) => d.focusMin)), n: withFocus.length, what: 'focus' });
  const best = out.filter((o) => Number.isFinite(o.r) && Math.abs(o.r) >= 0.3).sort((a, b) => Math.abs(b.r) - Math.abs(a.r))[0];
  if (!best) return null;
  const src = best.what === 'load' ? withLoad : withFocus;
  const med = median(src.map((d) => d.sleepMin!));
  const shortN = src.filter((d) => d.sleepMin! < med);
  const longN = src.filter((d) => d.sleepMin! >= med);
  const val = (d: DayPoint) => (best.what === 'load' ? d.meanLoad! : d.focusMin);
  const a = mean(shortN.map(val));
  const b = mean(longN.map(val));
  // A correlation without a difference anyone would notice is not a finding.
  if (Math.abs(a - b) < (best.what === 'load' ? 4 : 15)) return null;
  const unit = best.what === 'load' ? '' : ' min';
  const title = best.what === 'load'
    ? (best.r < 0 ? `After shorter nights your study sessions run hotter: load ${Math.round(a)} vs ${Math.round(b)} after nights over ${fmtH(med)}.` : `Sleep length and next-day load move together here (r = ${round(best.r, 2)}), which is unusual; look again with more days.`)
    : (best.r > 0 ? `You focus longer after longer nights: ${Math.round(b)} min vs ${Math.round(a)} min after nights under ${fmtH(med)}.` : `You put in more focus time after shorter nights (r = ${round(best.r, 2)}); maybe deadlines cost you sleep.`);
  return {
    id: `sleep-${best.what}`, kind: 'sleep', title,
    evidence: `${best.n} days, Spearman r = ${round(best.r, 2)} between last night's sleep and that day's ${best.what === 'load' ? 'average session load' : 'focus minutes'} (${Math.round(a)}${unit} vs ${Math.round(b)}${unit}).`,
    suggestion: best.what === 'load' ? 'After a short night, start with lighter work and keep sessions shorter.' : 'Protect sleep before your big study days.',
    n: best.n, effect: round(best.r, 2), confidence: confOfR(best.r, best.n),
    data: { r: round(best.r, 3), p: round(corrP(best.r, best.n), 3), medianSleepMin: Math.round(med), shortNights: { days: shortN.length, mean: round(a, 1) }, longNights: { days: longN.length, mean: round(b, 1) } },
  };
}

function readinessFinding(days: readonly DayPoint[]): Finding | null {
  const strained = days.filter((d) => d.readiness?.state === 'strained');
  const good = days.filter((d) => d.readiness && (d.readiness.state === 'recovered' || d.readiness.state === 'normal'));
  if (strained.length < MIN_PER_GROUP || good.length < MIN_PER_GROUP) return null;
  const a = strained.map((d) => d.focusMin);
  const b = good.map((d) => d.focusMin);
  const diff = mean(b) - mean(a);
  if (Math.abs(diff) < 15) return null;
  const d = cohenD(b, a);
  return {
    id: 'readiness-focus', kind: 'readiness',
    title: diff > 0
      ? `On strained mornings you study ${Math.round(diff)} minutes less (${Math.round(mean(a))} vs ${Math.round(mean(b))} min).`
      : `Strained mornings don't cut your study time: ${Math.round(mean(a))} min vs ${Math.round(mean(b))} min on good days.`,
    evidence: `${strained.length} strained and ${good.length} normal or recovered days; d = ${round(d, 2)}.`,
    suggestion: diff > 0 ? 'On a strained morning, plan less and put the hard subject on a better day.' : 'Watch that pushing through strained days does not become a habit.',
    n: strained.length + good.length, effect: round(diff, 1), confidence: confOfD(d, Math.min(strained.length, good.length)),
    data: { strained: { days: strained.length, meanFocusMin: round(mean(a), 1) }, good: { days: good.length, meanFocusMin: round(mean(b), 1) } },
  };
}

function recoveryFinding(scored: readonly SessionScore[]): Finding | null {
  const rec = scored.filter((s) => s.recovery !== null);
  if (rec.length < 5) return null;
  const highs = rec.filter((s) => (s.load ?? 0) >= 50);
  const med = median(rec.map((s) => s.recovery!));
  const poorHigh = highs.filter((s) => s.recovery! < 2);
  if (highs.length >= MIN_PER_GROUP && poorHigh.length / highs.length >= 0.5) {
    return {
      id: 'recovery', kind: 'recovery',
      title: `After your most loaded sessions your heart rate does not come down: under 2 bpm in ${poorHigh.length} of ${highs.length}.`,
      evidence: `Recovery = the last 5 minutes of work minus minutes 3–8 after, still minutes only; median over all ${rec.length} sessions ${round(med, 1)} bpm.`,
      suggestion: 'After a hard session, stand up and leave the desk for 5 minutes, or breathe slowly, before the next task.',
      n: highs.length, effect: round(med, 1), confidence: highs.length >= 8 ? 'medium' : 'low',
      data: { medianRecovery: round(med, 1), highLoadSessions: highs.length, poorRecovery: poorHigh.length },
    };
  }
  return {
    id: 'recovery', kind: 'recovery',
    title: `After you stop, your heart rate comes down ${round(med, 1)} bpm within 8 minutes (median of ${rec.length} sessions).`,
    evidence: 'Last 5 minutes of work against minutes 3–8 after, still minutes only.',
    suggestion: 'A few minutes away from the desk between sessions helps it come down.',
    n: rec.length, effect: round(med, 1), confidence: rec.length >= 10 ? 'medium' : 'low',
    data: { medianRecovery: round(med, 1) },
  };
}

function longSessionFinding(scored: readonly SessionScore[]): Finding | null {
  const long = scored.filter((s) => s.minutes >= 90);
  const shorter = scored.filter((s) => s.minutes >= 20 && s.minutes < 90);
  if (long.length < 2 || shorter.length < MIN_PER_GROUP) return null;
  const a = long.map((s) => s.load!);
  const b = shorter.map((s) => s.load!);
  const diff = mean(a) - mean(b);
  if (diff < 5) return null;
  return {
    id: 'long-sessions', kind: 'longSessions',
    title: `Sessions of 90+ minutes run hotter: load ${Math.round(mean(a))} vs ${Math.round(mean(b))} for 20–90 minute ones.`,
    evidence: `${long.length} long and ${shorter.length} shorter sessions.`,
    suggestion: 'Split long blocks with a pomodoro break.',
    n: long.length + shorter.length, effect: round(diff, 1), confidence: confOfD(cohenD(a, b), Math.min(long.length, shorter.length)),
    data: { long: { sessions: long.length, meanLoad: round(mean(a), 1) }, shorter: { sessions: shorter.length, meanLoad: round(mean(b), 1) } },
  };
}

function cap(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

const RANK: Record<Confidence, number> = { high: 3, medium: 2, low: 1 };

export function findInsights(sessions: readonly SessionScore[], days: readonly DayPoint[], hourOf: (ms: number) => number): Finding[] {
  const scored = sessions.filter((s) => s.status === 'scored');
  const all = [
    tagFinding(scored),
    timeOfDayFinding(scored, hourOf),
    climbFinding(scored),
    sleepFinding(days),
    readinessFinding(days),
    longSessionFinding(scored),
    recoveryFinding(scored),
  ].filter((f): f is Finding => f !== null);
  return all
    .sort((a, b) => RANK[b.confidence] - RANK[a.confidence] || b.n - a.n)
    .slice(0, MAX_FINDINGS);
}
