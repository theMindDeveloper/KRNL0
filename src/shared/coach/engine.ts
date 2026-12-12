// The study coach (Decision 75, docs/06-requirements/study-coach.md): one pure
// function from your history to at most one suggestion a day, the break nudge
// and the planning offer when they apply, the running checks, your baselines,
// and what the coach service should write. Same input, same output (NF4).

import { checksOf } from './checks';
import { baselinesOf, buildCtx, eveningMinute, type Ctx } from './context';
import { ymdOf } from './days';
import { KINDS, RANK, type Draft, type KindResult } from './kinds';
import { historyOf, learnedOf, rateBlockOf } from './learned';
import { P } from './params';
import { lot } from './stats';
import type { CoachDue, CoachInput, CoachKind, CoachLogPayload, CoachOutput, CoachSuggestion, SilentReason } from './types';

const DAY = 86_400_000;

function quietNow(c: Ctx): boolean {
  const u = c.usual;
  const start = c.nights && u.sleepStartMin !== null ? u.sleepStartMin - P('quietBeforeSleepMin') : u.lastWorkEndMin !== null ? u.lastWorkEndMin + P('quietAfterWorkMin') : null;
  if (start === null) return false;
  const from = Math.max(18 * 60, start);
  const nowM = eveningMinute(c.now);
  return nowM >= from && nowM < 1440 + P('quietUntilHour') * 60;
}

function toSuggestion(c: Ctx, d: Draft): CoachSuggestion {
  const id = `${d.kind}:${d.subject}:${c.today}`;
  const first = c.state.shown.find((s) => s.suggestionId === id);
  const acted = c.state.acted.filter((a) => a.suggestionId === id).pop();
  const s: CoachSuggestion = {
    id, source: 'coach', kind: d.kind, name: d.name, headline: d.headline, subject: d.subject, text: d.text, why: d.why, evidence: d.evidence,
    confidence: d.confidence, usesHealth: d.usesHealth, createdAt: new Date(first?.at ?? c.now).toISOString(),
    status: acted ? (acted.action === 'tried' ? 'accepted' : 'dismissed') : 'new',
    actions: d.actions, grades: d.grades, moment: d.moment, check: d.check, details: d.details,
    expiresAt: new Date(d.expiresAt).toISOString(),
  };
  if (d.revertsAt !== undefined) s.revertsAt = new Date(d.revertsAt).toISOString();
  return s;
}

export function coachOf(input: CoachInput): CoachOutput {
  const c = buildCtx(input);
  const withheld: Array<'health'> = input.health === 'withheld' ? ['health'] : [];
  const tier: CoachOutput['tier'] = c.nights ? 'watch' : 'timer';
  const silentList: NonNullable<CoachOutput['silent']> = [];
  const quiet = (kind: CoachKind, reason: SilentReason, detail: string): void => { silentList.push({ kind, reason, detail }); };
  const due: CoachDue[] = [];

  // the timer setting over time (F4 fallback 3)
  const lastCfg = [...input.log].reverse().find((e) => e.type === 'config.seen');
  if (!lastCfg || lastCfg.type !== 'config.seen' || lastCfg.sessionMin !== input.timer.sessionMin || lastCfg.shortBreakMin !== input.timer.shortBreakMin || lastCfg.mode !== input.timer.mode) {
    due.push({ type: 'log', event: { type: 'config.seen', sessionMin: input.timer.sessionMin, shortBreakMin: input.timer.shortBreakMin, mode: input.timer.mode } });
  }
  // SC-20's shorter blocks go back the next morning, but only while the timer still has the coach's own
  // length: a length the user set since is theirs (audit). "reverted" is logged only once it worked.
  for (const r of c.state.reverts) {
    if (r.on > c.today) continue;
    const target = Number(/--session\s+(\d+)/.exec(r.command)?.[1]);
    const cur = input.timer.sessionMin;
    // older entries do not say what the coach set: SC-20 only ever shortens, so a length at or over the target is the user's
    const coachs = r.set !== undefined ? cur === r.set : Number.isFinite(target) && cur < target;
    const done: CoachLogPayload = { type: 'reverted', suggestionId: r.suggestionId };
    if (coachs && cur !== target) due.push({ type: 'run', command: r.command, reason: 'back to your usual block length', onDone: done });
    else due.push({ type: 'log', event: done });
  }

  const { checks, due: checkDue } = checksOf(c);
  due.push(...checkDue);
  const verdictFor = (kind: CoachKind, subject: string) => c.state.verdicts.filter((v) => v.kind === kind && (v.subject === subject || kind === 'SC-03' || kind === 'SC-20')).pop();

  const learningDays = c.workingDays.length;
  const nights = c.nights ? c.nights.filter((n) => n.date < c.today).length : null;
  const learning = learningDays < P('learningDays') ? { days: learningDays, needDays: P('learningDays'), nights, needNights: P('learningNights') } : null;

  const status: CoachOutput['status'] = c.state.off ? 'off' : learning ? 'learning' : 'ready';
  const suggestions: CoachSuggestion[] = [];
  const watch: CoachSuggestion[] = [];

  if (status === 'ready') {
    const results: KindResult[] = RANK.map((k) => KINDS[k](c));
    const eligible: Draft[] = [];
    const dayOff = c.state.dayOff.has(c.today);
    const crunch = c.state.crunchUntil !== null && c.state.crunchUntil >= c.today;
    const isQuiet = quietNow(c);
    for (const r of results) {
      if (!r.ok) { quiet(r.kind, r.reason, r.detail); continue; }
      const d = r.draft;
      const id = `${d.kind}:${d.subject}:${c.today}`;
      const v = verdictFor(d.kind, d.subject);
      const nudgeLike = d.kind === 'SC-03' || d.kind === 'SC-20';
      if (c.state.muted.has(d.kind)) { quiet(d.kind, 'muted', 'turned off with "Don\'t suggest this"'); continue; }
      if (v && (v.result === 'worse' || (v.result === 'helped' && !nudgeLike))) { quiet(d.kind, 'retired', `its check said ${v.result}`); continue; }
      if (v && v.result === 'unclear' && c.now - v.at < P('quietAfterUnclearDays') * DAY) { quiet(d.kind, 'retired', 'no clear difference: resting 90 days'); continue; }
      if (dayOff) { quiet(d.kind, 'day-off', 'today is a day off'); continue; }
      if (crunch && d.overload) { quiet(d.kind, 'crunch', `crunch period until ${c.state.crunchUntil}`); continue; }
      if (isQuiet && !d.exempt) { quiet(d.kind, 'quiet-hours', 'quiet hours'); continue; }
      const sinceMonth = c.now - P('dismissOffDays') * DAY;
      const dismissals = c.state.acted.filter((a) => a.kind === d.kind && a.subject === d.subject && a.action === 'notNow' && a.at >= sinceMonth).length;
      if (dismissals >= P('dismissLimit')) { quiet(d.kind, 'cooldown', 'dismissed 3 times: off for 30 days'); continue; }
      if (c.state.acted.some((a) => a.suggestionId === id)) { quiet(d.kind, 'cooldown', 'already answered today'); continue; }
      const lastShown = c.state.shown.filter((s) => s.kind === d.kind && s.subject === d.subject && s.suggestionId !== id).pop();
      if (lastShown && c.now - lastShown.at < P('cooldownDays') * DAY && !d.exempt) { quiet(d.kind, 'cooldown', `shown ${ymdOf(lastShown.at)}`); continue; }
      if (d.confidence === 'medium') { watch.push(toSuggestion(c, { ...d, actions: [] })); quiet(d.kind, 'confidence', 'medium: something to watch'); continue; }
      if (d.confidence === 'low') { quiet(d.kind, 'confidence', 'low'); continue; }
      // lots: held-back nudges and days by lot (F24), unless its check already said it helps
      if (d.lotShare !== undefined && !(v && v.result === 'helped')) {
        const alreadyShown = c.state.shown.some((s) => s.suggestionId === id);
        const alreadyHeld = c.state.heldBack.some((s) => s.suggestionId === id);
        if (alreadyHeld || (!alreadyShown && lot(id, d.lotShare))) {
          if (!alreadyHeld) due.push({ type: 'log', event: { type: 'heldBack', suggestionId: id, kind: d.kind, subject: d.subject, usesHealth: d.usesHealth } });
          quiet(d.kind, 'held-back', 'held back by lot to check it helps');
          continue;
        }
      }
      eligible.push(d);
    }

    // exceptions first (F18): the break nudge and the planning offer
    for (const d of eligible.filter((x) => x.exempt)) suggestions.push(toSuggestion(c, d));

    // the day's one
    const proactive = eligible.filter((x) => !x.exempt);
    const todays = c.state.shown.filter((s) => s.proactive && ymdOf(s.at) === c.today);
    let pick: Draft | null = null;
    if (todays.length) {
      const keep = proactive.find((d) => todays.some((s) => s.suggestionId === `${d.kind}:${d.subject}:${c.today}`));
      pick = keep ?? null;
      for (const d of proactive) if (d !== pick) quiet(d.kind, 'budget', 'today\'s one was already given');
    } else {
      // fade: five ignored in a row → one every three days for two weeks
      const prior = [...new Map(c.state.shown.filter((s) => s.proactive).map((s) => [s.suggestionId, s])).values()].sort((a, b) => a.at - b.at);
      const last5 = prior.slice(-P('fadeIgnored'));
      const ignored = last5.length === P('fadeIgnored') && last5.every((s) => !c.state.acted.some((a) => a.suggestionId === s.suggestionId));
      const fading = ignored && c.now - last5[last5.length - 1]!.at < P('fadeForDays') * DAY;
      const recent = prior.length && c.now - prior[prior.length - 1]!.at < P('fadeEveryDays') * DAY;
      if (fading && recent) { for (const d of proactive) quiet(d.kind, 'budget', 'fading: one every 3 days'); }
      else {
        pick = proactive[0] ?? null; // already in the research's order
        for (const d of proactive.slice(1)) quiet(d.kind, 'budget', 'one a day: another kind ranks higher');
      }
    }
    if (pick) suggestions.push(toSuggestion(c, pick));
  }

  const health = (x: { usesHealth: boolean }) => !(withheld.length && x.usesHealth);
  const out: CoachOutput = {
    v: 1, generatedAt: new Date(c.now).toISOString(), status, tier, demo: input.demo, withheld, learning,
    suggestions: suggestions.filter(health), watch: watch.filter(health),
    checks: checks.filter((x) => !(withheld.length && (x.kind === 'SC-20' || x.kind === 'SC-21'))),
    baselines: baselinesOf(c).filter(health), muted: [...c.state.muted],
    learned: learnedOf(c, checks).filter(health),
    history: historyOf(c, checks).filter(health),
    summary: { learned: 0, trying: 0, helped: 0, checked: 0, nextResultDays: null },
    rateBlock: rateBlockOf(c),
    due: input.demo ? [] : due,
  };
  const running = out.checks.filter((x) => x.status === 'running');
  const left = running.map((x) => (x.progress.unit === 'moments' ? null : Math.max(0, x.progress.need - x.progress.have))).filter((x): x is number => x !== null);
  out.summary = { learned: out.learned.length, trying: running.length, helped: c.state.verdicts.filter((v) => v.result === 'helped').length, checked: c.state.verdicts.length, nextResultDays: left.length ? Math.min(...left) : null };
  if (input.all) out.silent = silentList;
  return out;
}
