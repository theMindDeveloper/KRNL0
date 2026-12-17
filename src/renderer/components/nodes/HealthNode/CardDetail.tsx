// What each answer card opens (health-biometrics F42): the card grows over the
// window in its own colour and shows the question it answers in detail, drawn
// in ink on that colour. Secondary blocks step aside in short windows.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { effortOf, hhmm, hoursText, type HealthMeaning } from '../../../../shared/health/meaning';
import { HIcon, type HealthIconName } from './icons';
import { InkColumns, InkLine, cap } from './V4Charts';

export type CardId = 'effort' | 'blocks' | 'climb' | 'focused' | 'ready' | 'effortday' | 'best' | 'bestweek' | 'tags' | 'sleep' | 'slnight' | 'slweek' | 'slbed' | 'sltonight';

export interface Detail { icon: HealthIconName; title: string; sub: string; body: ReactNode }

const SHADES = ['rgba(18,17,13,.14)', 'rgba(18,17,13,.32)', 'rgba(18,17,13,.55)', 'rgba(18,17,13,.85)'];

export function Blk({ icon, title, p2, p3, children }: { icon: HealthIconName; title: string; p2?: boolean; p3?: boolean; children: ReactNode }): JSX.Element {
  return <div className={`hw-blk${p2 ? ' hw-p2' : ''}${p3 ? ' hw-p3' : ''}`}><h3><HIcon name={icon} size={14} />{title}</h3>{children}</div>;
}
function Seg({ parts, unit = 'time' }: { parts: Array<[string, number, string]>; unit?: 'time' | 'count' }): JSX.Element {
  const fmt = (v: number): string => (unit === 'time' ? hoursText(v) : String(v));
  const total = parts.reduce((a, p) => a + p[1], 0);
  return (
    <>
      <div className="hw-seg" role="img" aria-label={parts.map(([t, v]) => `${t} ${fmt(v)}`).join(', ')}>
        {parts.filter((p) => p[1] > 0).map(([t, v, c]) => <i key={t} style={{ flex: v, background: c }} title={`${t}: ${fmt(v)}`}>{total && v / total > 0.16 ? fmt(v) : ''}</i>)}
      </div>
      <div className="hw-legend">{parts.map(([t, v, c]) => <span key={t}><i style={{ background: c }} />{t} {fmt(v)}</span>)}</div>
    </>
  );
}
/**
 * Rows of name, bar and value that always fit their card (owner: nothing clips,
 * nothing scrolls): names wrap; while the card body overflows the rows step
 * denser (smaller type, then two columns), and last the card's secondary parts
 * step aside. Measured again when the card changes size.
 */
const DENSEST = 5;
export function Rows({ rows, scale, mark }: { rows: Array<[string, number, string]>; scale: number; mark?: number | null }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const [d, setD] = useState(0);
  useLayoutEffect(() => {
    const xb = ref.current?.closest('.hw-xb') as HTMLElement | null;
    if (!xb) return;
    xb.classList.toggle('hw-tight', d >= DENSEST);
    if (xb.scrollHeight > xb.clientHeight + 1 && d < DENSEST) setD(d + 1);
  }, [d, rows.length]);
  useEffect(() => {
    const xb = ref.current?.closest('.hw-xb') as HTMLElement | null;
    if (!xb) return undefined;
    let w = xb.clientWidth, h = xb.clientHeight;
    const ro = new ResizeObserver(() => { if (xb.clientWidth !== w || xb.clientHeight !== h) { w = xb.clientWidth; h = xb.clientHeight; setD(0); } });
    ro.observe(xb);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className={`hw-rows3 hw-d${Math.min(d, 4)}`}>
      {rows.map(([n, v, w], i) => (
        <div key={`${n}${i}`} className="hw-r3">
          <span>{n}</span>
          <span className="hw-tk"><i style={{ width: `${Math.min(100, Math.max(0, (v / scale) * 100))}%` }} />{mark ? <u style={{ left: `${Math.min(100, (mark / scale) * 100)}%` }} /> : null}</span>
          <span className="hw-w">{w}</span>
        </div>
      ))}
    </div>
  );
}
/** Today's sessions, one row per name (effort weighted by minutes), so any number of sessions fits the card. */
function byName(rows: HealthMeaning['rows']): Array<{ name: string; load: number | null }> {
  const acc = new Map<string, { w: number; sum: number; any: boolean }>();
  for (const r of rows) {
    const a = acc.get(r.name) ?? { w: 0, sum: 0, any: false };
    const mins = Math.max(1, r.worked);
    if (r.load !== null) { a.w += mins; a.sum += r.load * mins; a.any = true; }
    acc.set(r.name, a);
  }
  return [...acc].map(([name, a]) => ({ name, load: a.any ? a.sum / a.w : null }));
}
function Act({ icon, title, sub, p3, children }: { icon: HealthIconName; title: string; sub: string; p3?: boolean; children?: ReactNode }): JSX.Element {
  return <div className={`hw-act${p3 ? ' hw-p3' : ''}`}><span className="hw-ai"><HIcon name={icon} size={15} /></span><span><b>{title}</b><small>{sub}</small></span>{children}</div>;
}

export function cardDetail(id: CardId, m: HealthMeaning, ctx: { short: boolean; onBreathe: () => void; view: 'now' | 'today' | 'sleep' | 'patterns' | 'coach' }): Detail | null {
  const ch = (h: number): number => (ctx.short ? Math.round(h * 0.72) : h);
  const live = m.live;
  const brk = m.breakAfter; // a real break by this many minutes in a row: time on task (research A1)
  switch (id) {
    case 'effort': {
      if (!live) return null;
      const cur = live.now, was = live.before;
      const trend = cur === null || was === null ? '' : cur - was > 5 ? 'and rising' : was - cur > 5 ? 'and easing' : 'and holding';
      return {
        icon: 'activity', title: 'Effort now', sub: `${live.name}, ${live.elapsed} min in`,
        body: <>
          <div className="hw-big">{cur === null ? 'Not synced yet' : cap(effortOf(cur))} <span>{trend}</span></div>
          <Blk icon="activity" title="This session so far" p2><InkLine vals={live.trace} height={ch(92)} labels={[[0, 'start'], [Math.max(1, live.trace.length - 1), 'now']]} /></Blk>
          <Blk icon="wind" title="What brings it down">
            <div className="hw-acts">
              <Act icon="wind" title="Breathe slowly for a minute" sub="Four seconds in, six out, with the watch light"><button type="button" className="nodrag" onClick={(e) => { e.stopPropagation(); ctx.onBreathe(); }}><HIcon name="wind" size={13} />Start</button></Act>
              <Act icon="walk" title="Walk for three minutes" sub="Moving in a break helps a little more than sitting" p3 />
              <Act icon="coffee" title={live.breakIn > 0 ? `A real break in ${live.breakIn} minutes` : 'A real break now'} sub={`${live.stretch} minutes without one so far; about every ${brk} is a good rhythm`} />
            </div>
          </Blk>
        </>,
      };
    }
    case 'blocks': return {
      icon: 'timer', title: 'Your blocks today', sub: `Against a real break every ${brk} minutes`,
      body: <>
        {m.rows.length ? <Blk icon="timer" title="Each block, in minutes"><Rows rows={m.rows.map((r) => [r.name, r.worked, `${r.worked} m`])} scale={Math.max(brk, ...m.rows.map((r) => r.worked))} mark={brk} /></Blk> : <p className="hw-say">No blocks yet today.</p>}
        {m.rows.length > 0 && <p className="hw-say"><b>{m.rows.filter((r) => r.worked > brk).length} of {m.rows.length} blocks ran past {brk} minutes.</b> Long stretches without a real break tend to make later work harder.</p>}
        {m.breaksBetween.length > 0 && <Blk icon="coffee" title="Breaks between them" p2><Rows rows={m.breaksBetween.map((b) => [`after ${b.after}`, b.minutes, `${b.minutes} m`])} scale={Math.max(60, ...m.breaksBetween.map((b) => b.minutes))} /></Blk>}
      </>,
    };
    case 'climb': return {
      icon: 'coffee', title: 'When to take a break', sub: m.stretchMin !== null ? `Your usual stretch: ${m.stretchMin} minutes` : 'By time on task',
      body: <>
        <p className="hw-say"><b>A real break about every {brk} minutes.</b> Attention fades with time on a task; a real break away from the screen brings part of it back.</p>
        {m.usual.length > 1 && <Blk icon="up" title="Effort through a session" p2><InkLine vals={m.usual.map((u) => u.mid)} height={ch(110)} marks={[...(m.climbAt !== null ? [[m.climbAt / 5, `rises, ${m.climbAt} min`, true] as [number, string, boolean]] : []), ...(ctx.view === 'now' && live ? [[Math.min(live.elapsed, 90) / 5, 'you', false] as [number, string, boolean]] : [])]} labels={[[0, '0'], [6, '30'], [12, '60'], [m.usual.length - 1, `${m.usual[m.usual.length - 1]!.at} min`]]} /></Blk>}
        {m.climbAt !== null && <p className="hw-say hw-p3">Your effort usually rises about {m.climbAt} minutes in. That can be the task getting harder or a deadline, not tiredness, so the break rhythm does not follow it.</p>}
        {ctx.view !== 'now' && m.outcomes.before + m.outcomes.past > 0 && <Blk icon="timer" title="Your long blocks" p2><Seg unit="count" parts={[[`up to ${brk} min`, m.outcomes.before, SHADES[1]!], ['longer', m.outcomes.past, SHADES[3]!]]} /></Blk>}
      </>,
    };
    case 'focused': return {
      icon: 'target', title: ctx.view === 'now' ? 'Focused today' : 'Effort today', sub: `${hoursText(m.soFar.workedMin)} in ${m.rows.length} ${m.rows.length === 1 ? 'block' : 'blocks'}`,
      body: <>
        <Blk icon="activity" title="How hard it was"><Seg parts={[['calm', m.effortMinutes[0], SHADES[0]!], ['steady', m.effortMinutes[1], SHADES[1]!], ['high', m.effortMinutes[2], SHADES[2]!], ['very high', m.effortMinutes[3], SHADES[3]!]]} /></Blk>
        {m.best && m.soFar.inBestMin !== null && <Blk icon="sun" title="In your calmest hours" p2><Rows rows={[['Worked', m.soFar.inBestMin, hoursText(m.soFar.inBestMin)], ['Your calmest hours', m.best.to - m.best.from, hoursText(m.best.to - m.best.from)]]} scale={m.best.to - m.best.from} /></Blk>}
        <p className="hw-say"><b>{m.effortMinutes[2] + m.effortMinutes[3] > 0 ? `${hoursText(m.effortMinutes[2] + m.effortMinutes[3])} ran high.` : 'Nothing ran high today.'}</b> {m.effortMinutes[1] >= m.effortMinutes[0] ? 'Most of it was steady.' : 'Most of it was calm.'}</p>
      </>,
    };
    case 'ready': {
      const n = m.lastNight;
      const diff = n && n.sleptMin !== null && n.usualMin !== null ? n.sleptMin - n.usualMin : null;
      return {
        icon: 'moon', title: m.verdict.title, sub: 'From last night',
        body: <>
          <div className="hw-big">{n?.word ?? 'Not known yet'}{n?.sleptMin != null ? <span> {hoursText(n.sleptMin)} asleep</span> : null}</div>
          <p className="hw-say">{diff !== null ? <b>{Math.abs(diff) < 10 ? 'About your usual sleep.' : `${hoursText(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} sleep than usual.`}</b> : null} {m.verdict.reasons.map((r) => r.text).join('. ')}.</p>
          <p className="hw-say hw-p3">Late meals, alcohol, a cold coming on or a hard workout can all show up here.</p>
          <Blk icon="moon" title="The last 7 nights" p2><InkColumns vals={m.nights.slice(-7).map((x) => (x.minutes === null ? null : x.minutes / 60))} height={ch(96)} line={m.sleepNeedH ?? 7} lineLabel={`${m.sleepNeedH ?? 7} h`} labels={m.nights.slice(-7).map((x) => new Date(`${x.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' }))} max={10} /></Blk>
        </>,
      };
    }
    case 'effortday': return {
      icon: 'flame', title: 'Effort today', sub: 'How hard the work was on you',
      body: <>
        <Blk icon="activity" title="All of today" p3><Seg parts={[['calm', m.effortMinutes[0], SHADES[0]!], ['steady', m.effortMinutes[1], SHADES[1]!], ['high', m.effortMinutes[2], SHADES[2]!], ['very high', m.effortMinutes[3], SHADES[3]!]]} /></Blk>
        {m.rows.length > 0 && <Blk icon="layers" title={byName(m.rows).length < m.rows.length ? 'Each kind of work' : 'Each session'}><Rows rows={byName(m.rows).map((r) => [r.name, r.load ?? 0, r.load === null ? 'no reading' : effortOf(r.load)])} scale={100} /></Blk>}
        {m.rows.length > 0 && <p className="hw-say hw-p2">{(() => { const hot = m.rows.filter((r) => r.load !== null).sort((a, b) => b.load! - a.load!)[0]; return hot ? <><b>{hot.name} ran hottest:</b> {hot.story}.</> : null; })()}</p>}
      </>,
    };
    case 'best': return {
      icon: 'sun', title: 'Your calmest hours', sub: m.best ? `${hhmm(m.best.from)} to ${hhmm(m.best.to)}, when your effort is lowest` : 'Not known yet',
      body: <>
        <p className="hw-say">{m.best ? <><b>You worked {hoursText(m.soFar.inBestMin ?? 0)} of your {hoursText(m.best.to - m.best.from)} calmest hours.</b> Your effort is usually lowest then. Calm is not the whole story: easy tasks are calm too.</> : <>Your calmest hours show after a few weeks of sessions at different times of day.</>}</p>
        <Blk icon="activity" title="Effort while working, by hour"><InkColumns vals={m.hours.map((h) => (h.load === null ? null : h.load))} height={ch(120)} labels={m.hours.map((h) => (h.hour % 3 === 0 ? String(h.hour).padStart(2, '0') : ''))} max={100} /></Blk>
      </>,
    };
    case 'bestweek': return {
      icon: 'sun', title: 'Calmest hours, day by day', sub: 'Your calmest two hours at work',
      body: <>
        <Blk icon="sun" title="Each weekday">
          <div className="hw-rows3">
            {m.grid.days.map((d, di) => {
              const b = m.grid.bestFrom[di] ?? null;
              return (
                <div key={d} className="hw-r3 hw-r3w">
                  <span>{d}</span>
                  <span className="hw-wk">{m.grid.load[di]!.map((v, i) => <i key={i} style={{ background: v === null ? 'transparent' : SHADES[v < 25 ? 0 : v < 50 ? 1 : v < 75 ? 2 : 3], boxShadow: b !== null && (m.grid.hours[i] === b || m.grid.hours[i] === b + 1) ? 'inset 0 0 0 1.5px var(--hw-onbright)' : undefined }} />)}</span>
                  <span className="hw-w">{b === null ? '–' : `${String(b).padStart(2, '0')}–${String(b + 2).padStart(2, '0')}`}</span>
                </div>
              );
            })}
          </div>
        </Blk>
        <p className="hw-say hw-p2"><b>Your effort is usually lowest in these hours.</b> Whether they are your best also depends on what you get done in them.</p>
      </>,
    };
    case 'tags': return {
      icon: 'flame', title: 'Most effort', sub: 'Effort by kind of work',
      body: <>
        {m.tags.length ? <Blk icon="layers" title="Kind of work"><Rows rows={m.tags.map((t) => [cap(t.tag), t.load, t.effort])} scale={100} /></Blk> : <p className="hw-say">This shows after a few sessions of each kind of work.</p>}
        {m.tags.length > 1 && <p className="hw-say"><b>Your effort runs highest in {m.tags[0]!.tag}, lowest in {m.tags[m.tags.length - 1]!.tag}.</b> Harder work takes more effort; that is not a bad sign.</p>}
        {m.tagMinutes.length > 0 && <Blk icon="timer" title="Time on each" p2><Rows rows={m.tagMinutes.map((t) => [cap(t.tag), t.minutes, hoursText(t.minutes)])} scale={Math.max(...m.tagMinutes.map((t) => t.minutes))} /></Blk>}
      </>,
    };
    case 'sleep': {
      // never under 7 h, the consensus floor (research A5); your own number only when it says more
      const need = m.sleepNeedH ?? 7;
      const short = m.nights.filter((x) => x.minutes !== null && x.minutes < need * 60).length;
      return {
        icon: 'moon', title: 'Sleep', sub: `${need} hours or more`,
        body: <>
          <Blk icon="moon" title={`The last ${m.nights.length} nights`}><InkColumns vals={m.nights.map((x) => (x.minutes === null ? null : x.minutes / 60))} height={ch(110)} line={need} lineLabel={`${need} h`} labels={m.nights.map((_, i) => (i === m.nights.length - 1 ? 'last' : ''))} max={10} /></Blk>
          <p className="hw-say">{m.sleepNeedH !== null ? <><b>After nights under {need} hours, your next day's work ran harder.</b> {short} of the last {m.nights.length} nights were under {need} hours.</> : <><b>7 hours or more is the general advice.</b> {short} of the last {m.nights.length} nights were shorter. Your own number shows after a few weeks of nights of different lengths.</>}</p>
          <Blk icon="activity" title="Effort the day after" p2><Rows rows={m.sleep.map((b) => [`after ${b.label}`, b.load ?? 0, b.load === null ? 'too few days' : effortOf(b.load)])} scale={100} /></Blk>
        </>,
      };
    }
  }
  return null;
}
