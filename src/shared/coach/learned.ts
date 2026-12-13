// What the coach has learned about you, what it offered and what came of it
// (study-coach F45 to F47, the Coach view). Every rule is a comparison on your
// own data with its n, and says how sure it is; calm is never called best. Pure.

import { addDaysYMD } from '../ymd';
import type { Ctx } from './context';
import { ymdOf } from './days';
import { P } from './params';
import { meanOf, permutationP } from './stats';
import type { CoachCheckView, CoachHistoryItem, CoachKind, CoachRule } from './types';
import { aboutMore, hm, inTen } from './words';

const sureOf = (p: number): CoachRule['sure'] => (p < P('highP') ? 'sure' : p < P('mediumP') ? 'fairly' : 'checking');
const WINDOWS: Array<{ id: string; from: number; to: number; words: string; short: string }> = [
  { id: 'morning', from: 7, to: 12, words: 'before noon', short: 'before 12' },
  { id: 'afternoon', from: 12, to: 17, words: 'in the afternoon', short: '12 to 5' },
  { id: 'evening', from: 17, to: 22, words: 'in the evening', short: 'after 5' },
];

export function learnedOf(c: Ctx, checks: readonly CoachCheckView[]): CoachRule[] {
  const out: CoachRule[] = [];
  const since = addDaysYMD(c.today, -P('sc10HistoryDays'));
  const bl = c.blocks.filter((b) => b.day >= since && b.day < c.today && b.finished !== null);

  // 1. when your blocks run their course
  const win = (h: number) => WINDOWS.find((w) => h >= w.from && h < w.to) ?? null;
  const scored = WINDOWS.map((w) => {
    const a = bl.filter((b) => win(new Date(b.start).getHours())?.id === w.id).map((b) => (b.finished ? 1 : 0));
    const r = bl.filter((b) => { const x = win(new Date(b.start).getHours()); return x && x.id !== w.id; }).map((b) => (b.finished ? 1 : 0));
    return { w, a, r, diff: meanOf(a) - meanOf(r) };
  }).filter((x) => x.a.length >= 10 && x.r.length >= 10).sort((x, y) => y.diff - x.diff);
  const best = scored[0];
  if (best && best.diff >= 0.1) {
    out.push({
      id: 'hours', icon: 'sun', text: `Your blocks run their course more often ${best.w.words}`,
      basedOn: `Based on ${best.a.length + best.r.length} blocks over 4 weeks`, sure: sureOf(permutationP(best.r, best.a, `learn:hours:${c.today}`, P('permutations'))),
      bars: [{ label: best.w.short, share: meanOf(best.a), text: inTen(meanOf(best.a)) }, { label: 'other times', share: meanOf(best.r), text: inTen(meanOf(best.r)) }], usesHealth: false,
    });
  }

  // 2. time on task before a real break
  const u = c.usual;
  if (u.stretchMin !== null) {
    out.push({
      id: 'stretch', icon: 'coffee', text: `You usually work about ${hm(u.stretchMin)} before a real break`,
      basedOn: `Based on ${Math.min(P('sc03UsualDays'), c.workingDays.length)} working days · a break is due at ${u.breakAfter} min`, sure: c.workingDays.length >= P('sc03UsualDays') ? 'sure' : 'fairly',
      bars: [{ label: 'usual', share: Math.min(1, u.stretchMin / 120), text: hm(u.stretchMin) }, { label: 'due at', share: u.breakAfter / 120, text: hm(u.breakAfter) }], usesHealth: false,
    });
  }

  // 3. planned against taken
  if (u.planRatio !== null && u.planN >= 5 && Math.abs(u.planRatio - 1) >= 0.15) {
    const over = u.planRatio > 1;
    const scale = Math.max(1, u.planRatio);
    out.push({
      id: 'plans', icon: 'target', text: over ? `Your tasks take ${aboutMore(u.planRatio)} you plan` : 'Your tasks take less time than you plan',
      basedOn: `Based on ${u.planN} planned and finished tasks`, sure: u.planN >= P('sc12Tasks') ? 'sure' : 'fairly',
      bars: [{ label: 'planned', share: 1 / scale, text: '100 %' }, { label: 'took', share: u.planRatio / scale, text: `${Math.round(u.planRatio * 100)} %` }], usesHealth: false,
    });
  }

  // 4. sleep and the next day (watch)
  if (c.nights) {
    const share = (d: string): number | null => { const b = c.days.get(d)?.blocks.filter((x) => x.finished !== null) ?? []; return b.length ? b.filter((x) => x.finished).length / b.length : null; };
    const longN: number[] = [], shortN: number[] = [];
    for (const n of c.nights) { if (n.date >= c.today) continue; const s = share(n.date); if (s === null) continue; (n.minutesAsleep >= 420 ? longN : shortN).push(s); }
    if (longN.length >= 5 && shortN.length >= 5 && meanOf(longN) - meanOf(shortN) >= 0.1) {
      out.push({
        id: 'sleep', icon: 'moon', text: 'After nights under 7 hours you finish fewer blocks',
        basedOn: `Based on ${longN.length + shortN.length} days with your watch`, sure: sureOf(permutationP(shortN, longN, `learn:sleep:${c.today}`, P('permutations'))),
        bars: [{ label: '7 h or more', share: meanOf(longN), text: inTen(meanOf(longN)) }, { label: 'under 7 h', share: meanOf(shortN), text: inTen(meanOf(shortN)) }], usesHealth: true,
      });
    }
  }

  // 5. what is being tried right now (a habit's new time)
  for (const x of checks) {
    if (x.status !== 'running' || x.kind !== 'SC-50' || !x.means || x.means.a === null || x.means.b === null) continue;
    out.push({
      id: `try:${x.id}`, icon: 'drop', text: `${x.title.replace(/^A time for /, '')} happens more on days it has a time`,
      basedOn: `Being tried now · day ${x.progress.have} of ${x.progress.need}`, sure: 'checking',
      bars: [{ label: 'with a time', share: x.means.b, text: `${Math.round(x.means.b * 7)} of 7` }, { label: 'before', share: x.means.a, text: `${Math.round(x.means.a * 7)} of 7` }], usesHealth: false,
    });
  }
  const order = { sure: 0, fairly: 1, checking: 2 } as const;
  return out.sort((a, b) => order[a.sure] - order[b.sure]);
}

const NAMES: Record<CoachKind, string> = {
  'SC-03': 'A break after a long stretch', 'SC-12': 'Plan closer to how long tasks take', 'SC-14': 'Move what does not fit to tomorrow',
  'SC-50': 'A time for a habit', 'SC-41': 'A day off', 'SC-40': 'A lighter day after a heavy week', 'SC-23': 'Stop before late at night',
  'SC-20': 'A lighter plan after a short night', 'SC-21': 'Earlier nights after a short week', 'SC-10': 'Hard work in your good hours', 'SC-02': 'Try another block length',
};

export function historyOf(c: Ctx, checks: readonly CoachCheckView[]): CoachHistoryItem[] {
  const seen = new Map<string, CoachHistoryItem>();
  for (const s of c.state.shown) {
    if (!s.proactive || seen.has(s.suggestionId)) continue;
    const acted = c.state.acted.filter((a) => a.suggestionId === s.suggestionId).pop();
    const did: CoachHistoryItem['did'] = acted ? (acted.action === 'tried' ? 'tried' : acted.action === 'notNow' ? 'notNow' : 'off') : null;
    const v = c.state.verdicts.find((x) => x.checkId === `ba:${s.suggestionId}`);
    const running = did === 'tried' && checks.some((x) => x.status === 'running' && x.kind === s.kind);
    const outcome: CoachHistoryItem['outcome'] = v ? v.result : running ? 'checking' : null;
    const shown = c.input.log.find((e) => e.type === 'shown' && e.suggestionId === s.suggestionId);
    const text = shown && shown.type === 'shown' && shown.text ? shown.text : NAMES[s.kind];
    seen.set(s.suggestionId, { suggestionId: s.suggestionId, kind: s.kind, day: ymdOf(s.at), text, did, outcome, usesHealth: s.usesHealth });
  }
  return [...seen.values()].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 20);
}

/** The block that just ended and is not rated yet (one tap: hard, okay, good). */
export function rateBlockOf(c: Ctx): { end: string; minutes: number } | null {
  if (c.input.running) return null;
  const last = c.blocks[c.blocks.length - 1];
  if (!last || last.workedMin < 10 || c.now - last.end > 20 * 60_000 || c.now < last.end) return null;
  const end = new Date(last.end).toISOString();
  if (c.state.rated.some((r) => r.blockEnd === end)) return null;
  return { end, minutes: Math.round(last.workedMin) };
}
