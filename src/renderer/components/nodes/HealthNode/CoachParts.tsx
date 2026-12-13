/**
 * The study coach in the Health window (Decision 75, study-coach F45-F52, coach
 * design v2, owner 2026-12-11): the time-on-task ring beside the watch, the
 * coach box in Now (one fixed height in every state; its words step down to a
 * shorter form until they fit, measured, so nothing ever clips), and the Coach
 * view (what it learned, what it is trying, what came of each idea).
 */

import { StatValue, statLabel } from '../StatValue';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CoachCheckView, CoachOutput, CoachRule, CoachSuggestion } from '../../../../shared/coach';
import { steadyStretch } from '../../../../shared/health/meaning';
import { HIcon, type HealthIconName } from './icons';
import { IS_WEB } from '../../../platform';

/** Decision 77 phase B: the website shows the coach but cannot act on an answer (a computer does): the answers say where to give them. */
const ANSWER_ON_DESKTOP = 'Answer in the KRNL0 app on your computer.';

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
/** Whole minutes, never NaN or negative (a missing value is 0). */
const whole = (m: number): number => (Number.isFinite(m) && m > 0 ? Math.round(m) : 0);
/** For the screen reader: "1 hour 6 minutes". */
const spoken = (m: number): string => { const t = whole(m), h = Math.floor(t / 60), r = t % 60; return [h ? `${h} hour${h === 1 ? '' : 's'}` : '', r || !h ? `${r} minute${r === 1 ? '' : 's'}` : ''].filter(Boolean).join(' '); };

/** Minutes in words, never a clock ("1:04" read as a timer): "45 min", "1 h 5 m", "2 h". */
export const hm = (m: number): string => { const t = whole(m); if (t < 60) return `${t} min`; const h = Math.floor(t / 60), r = t % 60; return r ? `${h} h ${r} m` : `${h} h`; };

// ── the time-on-task ring: minutes since your last real break, against when a break is due ──

/**
 * Time on task as Now shows it, everywhere at once (the ring, the cards, the
 * coach box): whole minutes from one stretch start, ticking on each minute
 * boundary of that start, never stepping back while the stretch runs (a
 * reload with a slightly later start keeps the count). No start: the minutes
 * the data gave.
 */
export function useStretchMinutes(from: number, fallback: number): number {
  const [now, setNow] = useState(() => Date.now());
  const last = useRef<{ from: number; value: number } | null>(null);
  // the stretch's own start (the earliest of this stretch's reloads): the minute boundaries follow it
  const prev = last.current;
  const eff = Number.isFinite(from) && prev && Math.abs(from - prev.from) < 5 * 60_000 ? Math.min(from, prev.from) : from;
  useEffect(() => {
    if (!Number.isFinite(eff)) return undefined;
    let t = 0;
    const arm = (): void => { const wait = 60_000 - ((Date.now() - eff) % 60_000) + 50; t = window.setTimeout(() => { setNow(Date.now()); arm(); }, Math.max(50, wait)); };
    arm();
    return () => window.clearTimeout(t);
  }, [eff]);
  if (!Number.isFinite(from)) { last.current = null; return whole(fallback); }
  const next = steadyStretch(last.current, from, Math.max(now, Date.now()));
  last.current = next;
  return next.value;
}

/** The ring in Now (time on task); `minutes` only when there is no start. */
export function LiveRing({ from, minutes, due }: { from: number; minutes: number; due: number }): JSX.Element {
  return <TotRing minutes={useStretchMinutes(from, minutes)} due={due} />;
}
export function TotRing({ minutes: rawMin, due: rawDue }: { minutes: number; due: number }): JSX.Element {
  const minutes = whole(rawMin), due = Number.isFinite(rawDue) && rawDue > 0 ? rawDue : 90;
  const r = 26, C = 2 * Math.PI * r;
  const p = Math.min(1, minutes / due), over = Math.max(0, Math.min(1, (minutes - due) / due));
  return (
    <span className="hw-totw">
    <span className="hw-tot" role="img" aria-label={`${spoken(minutes)} on task; a real break is due after ${due} minutes`} data-testid="health-tot">
      <svg viewBox="0 0 62 62" aria-hidden>
        <circle className="hw-tot-tr" cx="31" cy="31" r={r} />
        <circle className="hw-tot-pr" cx="31" cy="31" r={r} strokeDasharray={`${(p * C).toFixed(1)} ${C.toFixed(1)}`} />
        {over > 0 && <circle className="hw-tot-ov" cx="31" cy="31" r={r} strokeDasharray={`${Math.max(2, over * C).toFixed(1)} ${C.toFixed(1)}`} />}
      </svg>
      {/* one figure: whole minutes, sized from the ring (health.css), the small words under it
          ("min" stays at every size; "on task" only where there is room) */}
      <span className="hw-tot-lb"><b>{minutes}</b><span>{minutes >= due ? <>break<span className="hw-tot-ot"><br />due</span></> : <>min<span className="hw-tot-ot"><br />on task</span></>}</span></span>
    </span>
    {/* the smallest ring (38 px) has no room inside: its unit sits beside it */}
    <span className="hw-tot-out" aria-hidden>{minutes >= due ? 'break' : 'min'}</span>
    </span>
  );
}

// ── the coach box in Now ──
type Tier = { lead: string; sub?: string };
export type BoxState = 'nudge' | 'rating' | 'idea' | 'exp' | 'none';

/** Shows the longest form of the words that fits the box; re-measures when the box resizes. */
function FitWords({ tiers }: { tiers: Tier[] }): JSX.Element {
  const ref = useRef<HTMLSpanElement>(null);
  const [t, setT] = useState(0);
  const key = tiers.map((x) => `${x.lead}|${x.sub ?? ''}`).join('/');
  useLayoutEffect(() => { setT(0); }, [key]);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return undefined;
    // every line must show whole: the box, and each line in its own row (a clipped row hides its overflow)
    const fits = (): boolean => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1
      && [...el.children].every((c) => { const h = c as HTMLElement; return getComputedStyle(h).display === 'none' || (h.scrollWidth <= h.clientWidth + 1 && h.scrollHeight <= h.clientHeight + 1); });
    if (!fits() && t < tiers.length - 1) { setT(t + 1); return undefined; }
    // the box changed size: step down while the words do not fit; when they do, try the longer words again
    const ro = new ResizeObserver(() => { if (!fits()) { if (t < tiers.length - 1) setT(t + 1); } else if (t > 0) setT(0); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [t, key, tiers.length]);
  const w = tiers[Math.min(t, tiers.length - 1)]!;
  return <span ref={ref} className="hw-cbx" data-tier={t}><span className="hw-cb-lead">{w.lead}</span>{w.sub ? <span className="hw-cb-sub">{w.sub}</span> : null}</span>;
}

export interface BoxProps {
  out: CoachOutput | null;
  stretch: number | null;
  breakAfter: number;
  act: (argv: string[]) => Promise<{ ok: boolean; message: string }>;
  onBreathe: (el: HTMLElement) => void;
  onOpenCoach: () => void;
  onNote: (m: string) => void;
}

export function boxStateOf(out: CoachOutput | null): { state: BoxState; s: CoachSuggestion | null; exp: CoachCheckView | null } {
  const nudge = out?.suggestions.find((x) => x.kind === 'SC-03') ?? null;
  const idea = out?.suggestions.find((x) => x.kind !== 'SC-03' && x.kind !== 'SC-12') ?? null;
  const exp = out?.checks.find((c) => c.design === 'abab' && c.status === 'running') ?? null;
  if (nudge) return { state: 'nudge', s: nudge, exp };
  if (out?.rateBlock) return { state: 'rating', s: null, exp };
  if (idea) return { state: 'idea', s: idea, exp };
  if (exp) return { state: 'exp', s: null, exp };
  return { state: 'none', s: null, exp: null };
}

const firstSentence = (t: string): string => (t.match(/^[^.?!]*[.?!]/)?.[0] ?? t).trim();

export function CoachBox(p: BoxProps): JSX.Element {
  const { state, s, exp } = boxStateOf(p.out);
  const [rated, setRated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (argv: string[]): Promise<void> => {
    if (busy) return; setBusy(true);
    const r = await p.act(argv); setBusy(false);
    if (r.message) p.onNote(r.message);
  };
  let tile: { c: string; icon: HealthIconName } = { c: 'var(--hw-c-peri)', icon: 'check' };
  let tiers: Tier[];
  let acts: JSX.Element | null = null;
  if (state === 'nudge' && s) {
    const m = p.stretch ?? Number((s.details as { minutes?: number }).minutes ?? 0);
    tile = { c: 'var(--hw-c-teal)', icon: 'coffee' };
    tiers = [
      { lead: `Break due · ${hm(m)} on task`, sub: 'A real break away from the screen makes the next block easier.' },
      { lead: `Break due · ${hm(m)} on task`, sub: 'A real break makes the next block easier.' },
      { lead: 'Break due', sub: `${hm(m)} on task` },
      { lead: 'Break due' },
    ];
    acts = (
      <>
        {!IS_WEB && <button type="button" className="hw-b1 nodrag" style={{ ['--c' as string]: 'var(--hw-c-teal)' }} disabled={busy} onClick={(e) => { stop(e); void go(['coach', 'try', s.id]); }} onMouseDown={stop}><HIcon name="coffee" size={15} />{s.actions?.[0]?.label ?? 'Take a break'}</button>}
        <button type="button" className="hw-b2 hw-io nodrag" aria-label="Breathe" onClick={(e) => { stop(e); p.onBreathe(e.currentTarget.closest('.hw-cb') as HTMLElement); }} onMouseDown={stop}><HIcon name="wind" size={15} /><span className="hw-tl">Breathe</span></button>
      </>
    );
  } else if (state === 'rating' && p.out?.rateBlock) {
    const rb = p.out.rateBlock;
    tile = { c: 'var(--hw-c-sand)', icon: 'check' };
    tiers = rated
      ? [{ lead: 'Thanks', sub: 'The coach counts it when it checks its ideas.' }, { lead: 'Thanks' }]
      : [{ lead: 'How did that block go?', sub: `Your ${rb.minutes}-minute block. One tap helps the coach check its ideas.` }, { lead: 'How did that block go?', sub: 'One tap.' }, { lead: 'How did that block go?' }, { lead: 'That block?' }];
    // the small box has no room for a note: on the website it only shows the question (F16)
    acts = IS_WEB ? null : (
      <span className="hw-rate" role="group" aria-label="How did that block go?">
        {([['hard', 'Hard', 'down'], ['ok', 'Okay', 'minus'], ['good', 'Good', 'up']] as const).map(([v, l, ic]) => (
          <button key={v} type="button" className="nodrag" data-r={v} aria-pressed={rated === v} aria-label={l} disabled={!!rated}
            onClick={(e) => { stop(e); setRated(v); void p.act(['coach', 'rate', v]); }} onMouseDown={stop}><HIcon name={ic} size={17} /><span>{l}</span></button>
        ))}
      </span>
    );
  } else if (state === 'idea' && s) {
    tile = { c: 'var(--hw-c-lime)', icon: s.kind === 'SC-02' ? 'timer' : s.kind === 'SC-20' || s.kind === 'SC-21' ? 'moon' : s.kind === 'SC-50' ? 'drop' : 'spark' };
    tiers = [{ lead: s.headline, sub: firstSentence(s.text) }, { lead: s.headline }, { lead: s.name }, { lead: 'An idea for today' }];
    const primary = s.actions?.[0];
    acts = (
      <>
        {IS_WEB ? null : <>
        {primary && <button type="button" className="hw-b1 nodrag" style={{ ['--c' as string]: 'var(--hw-c-lime)' }} disabled={busy} onClick={(e) => { stop(e); void go(['coach', 'try', s.id]); }} onMouseDown={stop}><HIcon name="check" size={15} />{primary.label.length > 18 ? 'Try it' : primary.label}</button>}
        <button type="button" className="hw-b2 hw-io nodrag" aria-label="Not now" disabled={busy} onClick={(e) => { stop(e); void go(['coach', 'dismiss', s.id]); }} onMouseDown={stop}><HIcon name="x" size={15} /><span className="hw-tl">Not now</span></button>
        </>}
      </>
    );
  } else if (state === 'exp' && exp) {
    const wk = (exp.weeks ?? []).findIndex((w) => w.state === 'now');
    const cur = exp.weeks?.[wk];
    tile = { c: 'var(--hw-c-lime)', icon: 'layers' };
    tiers = [
      { lead: `Experiment · week ${wk + 1} of ${exp.weeks?.length ?? 4}`, sub: `This week: ${cur?.value ?? ''}-minute blocks.` },
      { lead: `Week ${wk + 1} of ${exp.weeks?.length ?? 4}`, sub: `${cur?.value ?? ''}-minute blocks` },
      { lead: `Week ${wk + 1} of ${exp.weeks?.length ?? 4}` },
    ];
    acts = (
      <>
        <span className="hw-abs" aria-label={(exp.weeks ?? []).map((w) => `${w.value}${w.state === 'now' ? ' (this week)' : ''}`).join(', ')}>
          {(exp.weeks ?? []).map((w, i) => <i key={i} className={w.state}>{w.value}</i>)}
        </span>
        <button type="button" className="hw-b2 hw-io nodrag" aria-label="Open the Coach" onClick={(e) => { stop(e); p.onOpenCoach(); }} onMouseDown={stop}><HIcon name="right" size={15} /><span className="hw-tl">Open</span></button>
      </>
    );
  } else {
    const learning = p.out?.status === 'learning' && p.out.learning;
    tiers = learning
      ? [{ lead: 'Getting to know your days', sub: `Day ${p.out!.learning!.days} of ${p.out!.learning!.needDays}. Ideas start after two weeks of work.` }, { lead: 'Getting to know your days', sub: `Day ${p.out!.learning!.days} of ${p.out!.learning!.needDays}` }, { lead: 'Learning' }]
      : [{ lead: 'On track', sub: 'Nothing to change right now. The next idea comes after this block.' }, { lead: 'On track', sub: 'Nothing to change now.' }, { lead: 'On track' }];
    acts = <button type="button" className="hw-b2 nodrag" onClick={(e) => { stop(e); p.onOpenCoach(); }} onMouseDown={stop}><HIcon name="layers" size={15} /><span className="hw-tl">Coach</span></button>;
  }
  return (
    <div className="hw-cb" data-state={state} data-testid="health-coachbox">
      <span className="hw-cb-tile" style={{ ['--c' as string]: tile.c }}><HIcon name={tile.icon} size={18} /></span>
      <FitWords tiers={tiers} />
      <span className="hw-cb-acts">{acts}</span>
    </div>
  );
}

// ── the Coach view ──
const SURE: Record<CoachRule['sure'], [number, string]> = { sure: [3, 'Sure'], fairly: [2, 'Fairly sure'], checking: [1, 'Checking'] };
const RULE_COLOR: Record<CoachRule['icon'], string> = { sun: 'var(--hw-c-lime)', coffee: 'var(--hw-c-teal)', target: 'var(--hw-c-sand)', moon: 'var(--hw-c-peri)', drop: 'var(--hw-c-coral)' };
const OUTCOME: Record<string, [string, string]> = { helped: ['Helped', 'var(--hw-c-lime)'], unclear: ['No clear difference', 'var(--hw-c-sand)'], worse: ['Seemed worse', 'var(--hw-c-coral)'] };
const day = (ymd: string): string => new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function Sure({ k }: { k: CoachRule['sure'] }): JSX.Element {
  return <span className="hw-sure"><i aria-hidden>{[1, 2, 3].map((n) => <b key={n} className={n <= SURE[k][0] ? 'on' : ''} />)}</i>{SURE[k][1]}</span>;
}

function RuleRow({ r }: { r: CoachRule }): JSX.Element {
  const scale = Math.max(r.bars[0].share, r.bars[1].share, 0.01);
  return (
    <div className="hw-rule" style={{ ['--c' as string]: RULE_COLOR[r.icon] }}>
      <span className="hw-rule-i"><HIcon name={r.icon} size={15} /></span>
      <span className="hw-rule-t">{r.text}</span>
      <Sure k={r.sure} />
      <span className="hw-rule-m">{r.basedOn}</span>
      <span className="hw-rule-bars">
        {r.bars.map((b, i) => (
          <span key={i} className="hw-rule-bar"><span>{b.label}</span><b className={i ? 'o' : ''} style={{ width: `${Math.round((b.share / scale) * 100)}%` }} /><em>{b.text}</em></span>
        ))}
      </span>
    </div>
  );
}

function CheckBlock({ x }: { x: CoachCheckView }): JSX.Element {
  const verdict = x.verdict ? OUTCOME[x.verdict.result] : null;
  const max = Math.max(1, ...(x.weeks ?? []).map((w) => w.focusPerDay ?? 0));
  const share = x.means?.unit === 'share';
  return (
    <div className="hw-exp">
      <div className="hw-exp-h"><b>{x.title}</b>{verdict ? <span className="hw-chip" style={{ ['--c' as string]: verdict[1] }}>{x.verdict!.result === 'helped' && <HIcon name="check" size={12} />}{verdict[0]}</span> : <span className="hw-exp-p">{x.design === 'abab' ? `day ${x.progress.have} of ${x.progress.need}` : `${x.progress.have} of ${x.progress.need} ${x.progress.unit}`}</span>}</div>
      {x.weeks && (
        <div className="hw-weeks" role="img" aria-label={x.weeks.map((w, i) => `week ${i + 1}: ${w.value} minutes${w.focusPerDay !== null ? `, ${hm(w.focusPerDay)} of focus a day` : ''}`).join('; ')}>
          {x.weeks.map((w, i) => (
            <span key={i} className={`hw-wk2 ${w.state}`}>
              <span className="hw-wv">{w.focusPerDay !== null ? hm(w.focusPerDay) : w.state === 'now' ? '…' : ' '}</span>
              <span className="hw-wcol">{w.focusPerDay !== null && <b style={{ height: `${Math.round((w.focusPerDay / max) * 100)}%` }} />}</span>
              <span className="hw-wl"><b>{w.value} min</b> · week {i + 1}</span>
            </span>
          ))}
        </div>
      )}
      {!x.weeks && x.means && x.means.a !== null && x.means.b !== null && (
        <div className="hw-ba">
          <span>{x.arms.a}</span><b className="o" style={{ width: `${Math.round((x.means.a / Math.max(x.means.a, x.means.b, 0.01)) * 100)}%` }} /><em>{share ? `${Math.round(x.means.a * 100)} %` : `${Math.round(x.means.a)} ${x.means.unit}`}</em>
          <span>{x.arms.b}</span><b style={{ width: `${Math.round((x.means.b / Math.max(x.means.a, x.means.b, 0.01)) * 100)}%` }} /><em>{share ? `${Math.round(x.means.b * 100)} %` : `${Math.round(x.means.b)} ${x.means.unit}`}</em>
        </div>
      )}
      <span className="hw-exp-w">{x.verdict ? x.verdict.words : x.design === 'abab' ? 'Focus in finished blocks, a day. Each length meets good and bad weeks; the coach compares them after the last week.' : x.design === 'before-after' ? 'The weeks before against the weeks since you tried it.' : 'Some moments are held back by lot, to check it helps.'}</span>
    </div>
  );
}

export interface CoachViewProps {
  out: CoachOutput | null;
  section: 'learned' | 'trying' | 'history';
  setSection: (s: 'learned' | 'trying' | 'history') => void;
  act: (argv: string[]) => Promise<{ ok: boolean; message: string }>;
  onNote: (m: string) => void;
  wide: boolean;
}

export function CoachView(p: CoachViewProps): JSX.Element {
  const o = p.out;
  const [why, setWhy] = useState(false);
  const [busy, setBusy] = useState(false);
  const idea = o?.suggestions.find((x) => x.kind !== 'SC-03' && x.kind !== 'SC-12') ?? null;
  const go = async (argv: string[]): Promise<void> => { if (busy) return; setBusy(true); const r = await p.act(argv); setBusy(false); if (r.message) p.onNote(r.message); };
  const sec = p.wide && p.section === 'trying' ? 'learned' : p.section;
  const sum = o?.summary ?? { learned: 0, trying: 0, helped: 0, checked: 0, nextResultDays: null };
  const card = (c: string, icon: HealthIconName, k: string, v: JSX.Element, to: 'learned' | 'trying' | 'history', fillShare: number) => (
    // the stat card standard (window-frame.css .kw-stat); the picked one has its ring inside the card
    <button type="button" className="hw-card4 hw-ctab kw-stat nodrag" style={{ ['--c' as string]: c }} aria-label={`${k}. Show it below`} aria-pressed={sec === to && !(p.wide && to === 'trying')} onClick={(e) => { stop(e); p.setSection(to); }} onMouseDown={stop}>
      <span className="kw-stat__c"><span className="hw-fill" aria-hidden><i style={{ width: `${Math.round(Math.max(0, Math.min(1, fillShare)) * 100)}%` }} /></span></span>
      <span className="kw-stat__ic" aria-hidden><HIcon name={icon} size={24} /></span><span className="kw-stat__l">{statLabel(k)}</span><StatValue>{v}</StatValue>
    </button>
  );
  // the evidence dots of a block-length idea: one per recent block
  const d = idea?.kind === 'SC-02' ? (idea.details as { blocks?: number; finished?: number; skipped?: number; stopped?: number }) : null;
  const dots = d && d.blocks ? (() => {
    const n = Math.min(20, d.blocks), fin = Math.round((d.finished ?? 0) * n), went = Math.round((d.skipped ?? 0) * fin);
    return Array.from({ length: n }, (_, i) => (i < went ? 'k' : i < fin ? 'f' : ''));
  })() : null;
  const trying = (o?.checks ?? []).filter((x) => x.status === 'running' || x.verdict);
  const list = sec === 'learned'
    ? (o?.learned.length ? o.learned.map((r) => <RuleRow key={r.id} r={r} />) : <p className="hw-empty">{o?.status === 'learning' ? `The coach is still getting to know your days (${o.learning?.days ?? 0} of ${o.learning?.needDays ?? 14}). What it learns shows here.` : 'Nothing it is sure enough to say yet.'}</p>)
    : sec === 'trying'
      ? (trying.length ? trying.map((x) => <CheckBlock key={x.id} x={x} />) : <p className="hw-empty">Nothing is being tried. When you try an idea, its check shows here.</p>)
      : (o?.history.length ? o.history.map((h) => {
          const oc = h.outcome && h.outcome !== 'checking' ? OUTCOME[h.outcome] : null;
          return (
            <div key={h.suggestionId} className="hw-hrow">
              <span className="hw-hd">{day(h.day)}</span><span className="hw-ht">{h.text}</span>
              <span className="hw-hy">{h.did === 'tried' ? 'You tried it' : h.did === 'notNow' ? 'Not now' : h.did === 'off' ? 'Turned off' : 'Not answered'}</span>
              {oc ? <span className="hw-chip" style={{ ['--c' as string]: oc[1] }}>{h.outcome === 'helped' && <HIcon name="check" size={12} />}{oc[0]}</span>
                : <span className="hw-chip hw-ghost">{h.outcome === 'checking' ? <><HIcon name="layers" size={12} />Checking</> : 'Not tried'}</span>}
            </div>
          );
        }) : <p className="hw-empty">No ideas yet. The coach offers at most one a day.</p>);
  return (
    <>
      {/* the slot colours of every card row: lime, cyan, coral, violet (cardPalette.ts) */}
      <div className="hw-cards kw-stats" data-testid="coach-cards">
        {card('var(--card-lime)', 'zap', 'Learned', <>{sum.learned} <small>{sum.learned === 1 ? 'rule' : 'rules'}</small></>, 'learned', sum.learned / 5)}
        {card('var(--card-cyan)', 'layers', 'Trying', <>{sum.trying} <small>now</small></>, 'trying', sum.trying / 3)}
        {card('var(--card-coral)', 'check', 'Helped', <>{sum.helped} <small>of {sum.checked}</small></>, 'history', sum.checked ? sum.helped / sum.checked : 0)}
        {card('var(--card-violet)', 'timer', 'Next result', sum.nextResultDays === null ? <>–</> : <>in {sum.nextResultDays} <small>{sum.nextResultDays === 1 ? 'day' : 'days'}</small></>, 'trying', sum.nextResultDays === null ? 0 : 1 - sum.nextResultDays / 28)}
      </div>
      <section className="hw-idea" aria-label="Today's idea" data-testid="coach-idea">
        <span className="hw-idea-eb"><i />Today's idea</span>
        {idea ? (
          <>
            <h2>{idea.headline}</h2>
            <p>{why ? idea.why : idea.text}</p>
            {dots && !why && (
              <span className="hw-idea-ev">
                <span className="hw-dots2" role="img" aria-label={`Your last ${dots.length} blocks`}>{dots.map((k, i) => <i key={i} className={k} />)}</span>
                <span className="hw-leg"><span><i />finished</span><span><i className="k" />finished, went on</span><span><i className="o" />stopped early</span></span>
              </span>
            )}
            <span className="hw-idea-acts">
              {!IS_WEB && idea.actions?.[0] && <button type="button" className="hw-b1 nodrag" style={{ ['--c' as string]: 'var(--hw-c-lime)' }} disabled={busy} onClick={(e) => { stop(e); void go(['coach', 'try', idea.id]); }} onMouseDown={stop}><HIcon name="play" size={14} />{idea.kind === 'SC-02' ? 'Start the experiment' : idea.actions[0].label}</button>}
              {!IS_WEB && <button type="button" className="hw-b2 nodrag" disabled={busy} onClick={(e) => { stop(e); void go(['coach', 'dismiss', idea.id]); }} onMouseDown={stop}>Not now</button>}
              {IS_WEB && <span className="hw-muted">{ANSWER_ON_DESKTOP}</span>}
              <button type="button" className="hw-b2 nodrag" aria-pressed={why} onClick={(e) => { stop(e); setWhy((w) => !w); }} onMouseDown={stop}><HIcon name="info" size={14} />Why?</button>
            </span>
          </>
        ) : (
          <>
            <h2>{o?.status === 'learning' ? 'Getting to know your days' : o?.status === 'off' ? 'The coach is off' : 'Nothing new today'}</h2>
            <p>{o?.status === 'learning' ? `Day ${o.learning?.days ?? 0} of ${o.learning?.needDays ?? 14}. Ideas start after two weeks of work, and stay at one a day.` : o?.status === 'off' ? 'Turn it on with krnl coach on.' : 'The coach offers at most one idea a day, and only when your own data backs it.'}</p>
          </>
        )}
      </section>
      <div className="hw-pan hw-cpan hw-p-sec">
        {/* the cards above are its switch (one control, not two) */}
        <div className="hw-ph"><b>{sec === 'learned' ? 'What it learned about you' : sec === 'trying' ? 'What it is trying' : 'What came of each idea'}</b></div>
        <div className="hw-clist">{list}</div>
      </div>
      {p.wide && (
        <div className="hw-pan hw-cpan hw-p-try">
          <div className="hw-ph"><b>What it is trying</b></div>
          <div className="hw-clist">{trying.length ? trying.map((x) => <CheckBlock key={x.id} x={x} />) : <p className="hw-empty">Nothing is being tried.</p>}</div>
        </div>
      )}
    </>
  );
}
