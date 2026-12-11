// What each answer card opens (health-biometrics F42): the card grows over the
// window in its own colour and shows the question it answers in detail, drawn
// in ink on that colour. Secondary blocks step aside in short windows.

import type { ReactNode } from 'react';
import { effortOf, hhmm, hoursText, type HealthMeaning } from '../../../../shared/health/meaning';
import { HIcon, type HealthIconName } from './icons';
import { InkColumns, InkLine, cap } from './V4Charts';

export type CardId = 'effort' | 'blocks' | 'climb' | 'focused' | 'ready' | 'effortday' | 'best' | 'bestweek' | 'tags' | 'sleep';

export interface Detail { icon: HealthIconName; title: string; sub: string; body: ReactNode }

const SHADES = ['rgba(18,17,13,.14)', 'rgba(18,17,13,.32)', 'rgba(18,17,13,.55)', 'rgba(18,17,13,.85)'];

function Blk({ icon, title, p2, p3, children }: { icon: HealthIconName; title: string; p2?: boolean; p3?: boolean; children: ReactNode }): JSX.Element {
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
function Rows({ rows, scale, mark }: { rows: Array<[string, number, string]>; scale: number; mark?: number | null }): JSX.Element {
  return (
    <div className="hw-rows3">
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
function Act({ icon, title, sub, p3, children }: { icon: HealthIconName; title: string; sub: string; p3?: boolean; children?: ReactNode }): JSX.Element {
  return <div className={`hw-act${p3 ? ' hw-p3' : ''}`}><span className="hw-ai"><HIcon name={icon} size={15} /></span><span><b>{title}</b><small>{sub}</small></span>{children}</div>;
}

export function cardDetail(id: CardId, m: HealthMeaning, ctx: { short: boolean; onBreathe: () => void; view: 'now' | 'today' | 'patterns' }): Detail | null {
  const ch = (h: number): number => (ctx.short ? Math.round(h * 0.72) : h);
  const live = m.live;
  const climb = m.climbAt ?? m.breakAfter;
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
              <Act icon="walk" title="Walk for three minutes" sub="Moving away from the desk lets your heart settle" p3 />
              {climb !== null && <Act icon="coffee" title={`Break at ${climb} minutes`} sub={live.climbIn ? `Before your usual climb: ${live.climbIn} minutes from now` : 'You are past your usual climb now'} />}
            </div>
          </Blk>
        </>,
      };
    }
    case 'blocks': return {
      icon: 'timer', title: 'Your blocks today', sub: climb !== null ? `Against your climb at ${climb} minutes` : 'How long each one ran',
      body: <>
        {m.rows.length ? <Blk icon="timer" title="Each block, in minutes"><Rows rows={m.rows.map((r) => [r.name, r.to - r.from, `${r.to - r.from} m`])} scale={Math.max(90, ...m.rows.map((r) => r.to - r.from))} mark={climb} /></Blk> : <p className="hw-say">No blocks yet today.</p>}
        {climb !== null && m.rows.length > 0 && <p className="hw-say"><b>{m.rows.filter((r) => r.to - r.from > climb).length} of {m.rows.length} blocks went past your climb.</b> Stopping a little before {climb} minutes keeps the next block easier: your effort starts lower after a break.</p>}
        {m.breaksBetween.length > 0 && <Blk icon="coffee" title="Breaks between them" p2><Rows rows={m.breaksBetween.map((b) => [`after ${b.after}`, b.minutes, `${b.minutes} m`])} scale={Math.max(60, ...m.breaksBetween.map((b) => b.minutes))} /></Blk>}
      </>,
    };
    case 'climb': return {
      icon: 'up', title: 'When your effort climbs', sub: 'Your usual session',
      body: <>
        {m.usual.length > 1 && <Blk icon="up" title="Effort through a session"><InkLine vals={m.usual.map((u) => u.mid)} height={ch(140)} marks={[...(m.climbAt !== null ? [[m.climbAt / 5, `climb, ${m.climbAt} min`, true] as [number, string, boolean]] : []), ...(ctx.view === 'now' && live ? [[Math.min(live.elapsed, 90) / 5, 'you', false] as [number, string, boolean]] : [])]} labels={[[0, '0'], [6, '30'], [12, '60'], [m.usual.length - 1, `${m.usual[m.usual.length - 1]!.at} min`]]} /></Blk>}
        <p className="hw-say">{m.climbAt !== null ? <><b>About {m.climbAt} minutes in, your effort starts climbing.</b> A short break just before it resets the curve.</> : <><b>No climb yet:</b> your effort holds steady through long sessions so far.</>}</p>
        {m.outcomes.before + m.outcomes.past > 0 && <Blk icon="timer" title="How your long blocks ended" p2><Seg unit="count" parts={[['before the climb', m.outcomes.before, SHADES[1]!], ['past it', m.outcomes.past, SHADES[3]!]]} /></Blk>}
      </>,
    };
    case 'focused': return {
      icon: 'target', title: ctx.view === 'now' ? 'Focused today' : 'Effort today', sub: `${hoursText(m.soFar.workedMin)} in ${m.rows.length} ${m.rows.length === 1 ? 'block' : 'blocks'}`,
      body: <>
        <Blk icon="activity" title="How hard it was"><Seg parts={[['calm', m.effortMinutes[0], SHADES[0]!], ['steady', m.effortMinutes[1], SHADES[1]!], ['high', m.effortMinutes[2], SHADES[2]!], ['very high', m.effortMinutes[3], SHADES[3]!]]} /></Blk>
        {m.best && m.soFar.inBestMin !== null && <Blk icon="sun" title="In your best hours" p2><Rows rows={[['Used', m.soFar.inBestMin, hoursText(m.soFar.inBestMin)], ['Your best hours', m.best.to - m.best.from, hoursText(m.best.to - m.best.from)]]} scale={m.best.to - m.best.from} /></Blk>}
        <p className="hw-say"><b>{m.effortMinutes[2] + m.effortMinutes[3] > 0 ? `${hoursText(m.effortMinutes[2] + m.effortMinutes[3])} ran high.` : 'Nothing ran high today.'}</b> {m.effortMinutes[1] >= m.effortMinutes[0] ? 'Most of it was steady.' : 'Most of it was calm.'}</p>
      </>,
    };
    case 'ready': {
      const n = m.lastNight;
      const diff = n && n.sleptMin !== null && n.usualMin !== null ? n.sleptMin - n.usualMin : null;
      return {
        icon: 'zap', title: m.verdict.title, sub: 'From last night',
        body: <>
          <div className="hw-big">{n?.word ?? 'Not known yet'}</div>
          {n?.stages && <Blk icon="moon" title={`Last night${n.sleptMin !== null ? `, ${hoursText(n.sleptMin)}` : ''}`}><Seg parts={[['deep', n.stages.deep, SHADES[3]!], ['light', n.stages.light, SHADES[1]!], ['dream (REM)', n.stages.rem, SHADES[2]!], ['awake', n.stages.awake, SHADES[0]!]]} /></Blk>}
          <p className="hw-say">{diff !== null ? <b>{Math.abs(diff) < 10 ? 'About your usual sleep.' : `${hoursText(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} sleep than usual.`}</b> : null} {m.verdict.reasons.map((r) => r.text).join('. ')}.</p>
          <Blk icon="moon" title="The last 7 nights" p2><InkColumns vals={m.nights.slice(-7).map((x) => (x.minutes === null ? null : x.minutes / 60))} height={ch(96)} line={m.sleepNeedH ?? 7} lineLabel={`${m.sleepNeedH ?? 7} h`} labels={m.nights.slice(-7).map((x) => new Date(`${x.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' }))} max={10} /></Blk>
        </>,
      };
    }
    case 'effortday': return {
      icon: 'flame', title: 'Effort today', sub: 'How hard the work was on you',
      body: <>
        <Blk icon="activity" title="All of today" p3><Seg parts={[['calm', m.effortMinutes[0], SHADES[0]!], ['steady', m.effortMinutes[1], SHADES[1]!], ['high', m.effortMinutes[2], SHADES[2]!], ['very high', m.effortMinutes[3], SHADES[3]!]]} /></Blk>
        {m.rows.length > 0 && <Blk icon="layers" title="Each session"><Rows rows={m.rows.map((r) => [r.name, r.load ?? 0, r.load === null ? 'no reading' : effortOf(r.load)])} scale={100} /></Blk>}
        {m.rows.length > 0 && <p className="hw-say">{(() => { const hot = m.rows.filter((r) => r.load !== null).sort((a, b) => b.load! - a.load!)[0]; return hot ? <><b>{hot.name} ran hottest:</b> {hot.story}.</> : null; })()}</p>}
      </>,
    };
    case 'best': return {
      icon: 'sun', title: 'Your best hours', sub: m.best ? `${hhmm(m.best.from)} to ${hhmm(m.best.to)}, when work is easiest` : 'Not known yet',
      body: <>
        <p className="hw-say">{m.best ? <><b>You used {hoursText(m.soFar.inBestMin ?? 0)} of your {hoursText(m.best.to - m.best.from)} best hours.</b> Work in those hours costs you the least.</> : <>Your best hours show after a few weeks of sessions at different times of day.</>}</p>
        <Blk icon="activity" title="Effort while working, by hour"><InkColumns vals={m.hours.map((h) => (h.load === null ? null : h.load))} height={ch(120)} labels={m.hours.map((h) => (h.hour % 3 === 0 ? String(h.hour).padStart(2, '0') : ''))} max={100} /></Blk>
      </>,
    };
    case 'bestweek': return {
      icon: 'sun', title: 'Best hours, day by day', sub: 'Your calmest two hours at work',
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
        <p className="hw-say hw-p2"><b>Put your hardest work in these hours.</b> Leave reading and routine for the hours that run a step higher.</p>
      </>,
    };
    case 'tags': return {
      icon: 'flame', title: 'Hardest work', sub: 'Effort by kind of work',
      body: <>
        {m.tags.length ? <Blk icon="layers" title="Kind of work"><Rows rows={m.tags.map((t) => [cap(t.tag), t.load, t.effort])} scale={100} /></Blk> : <p className="hw-say">This shows after a few sessions of each kind of work.</p>}
        {m.tags.length > 1 && <p className="hw-say"><b>{cap(m.tags[0]!.tag)} costs you the most, {m.tags[m.tags.length - 1]!.tag} the least.</b> After a {m.tags[0]!.tag} block, a {m.tags[m.tags.length - 1]!.tag} block lets your effort settle.</p>}
        {m.tagMinutes.length > 0 && <Blk icon="timer" title="Time on each" p2><Rows rows={m.tagMinutes.map((t) => [cap(t.tag), t.minutes, hoursText(t.minutes)])} scale={Math.max(...m.tagMinutes.map((t) => t.minutes))} /></Blk>}
      </>,
    };
    case 'sleep': {
      const need = m.sleepNeedH;
      const short = need === null ? 0 : m.nights.filter((x) => x.minutes !== null && x.minutes < need * 60).length;
      return {
        icon: 'moon', title: 'Sleep you need', sub: need !== null ? `${need} hours or more` : 'Not known yet',
        body: <>
          <Blk icon="moon" title={`The last ${m.nights.length} nights`}><InkColumns vals={m.nights.map((x) => (x.minutes === null ? null : x.minutes / 60))} height={ch(110)} line={need ?? 7} lineLabel={`${need ?? 7} h`} labels={m.nights.map((_, i) => (i === m.nights.length - 1 ? 'last' : ''))} max={10} /></Blk>
          <p className="hw-say">{need !== null ? <><b>After nights under {need} hours, the next day's work runs harder.</b> {short} of the last {m.nights.length} nights were under {need} hours.</> : <>This shows after a few weeks of nights of different lengths.</>}</p>
          <Blk icon="activity" title="Effort the day after" p2><Rows rows={m.sleep.map((b) => [`after ${b.label}`, b.load ?? 0, b.load === null ? 'too few days' : effortOf(b.load)])} scale={100} /></Blk>
        </>,
      };
    }
  }
  return null;
}
