// The day-moment cards and toasts as plain components (no timers, no store):
// DayMoments decides when they show; the dev gallery (?solo=moments) shows
// every art side by side. Two layouts share one structure:
//   · painted — the whole card is the picture: the words and numbers stand on
//     its ground, the button takes the picture's light.
//   · framed  — the picture on top with the words set into it, the numbers
//     below on the app's paper.

import type { CSSProperties, ReactNode } from 'react';
import type { DaySummary, WeekSummary } from '../../store/dayRecap';
import { fmtMinutes } from '../../analytics/summary';
import { moonFill, moonPath, moonWords } from './scenes';
import { DAY_ARTS, HabitBlooms, MoonMonth, MORNING_ARTS, pickArt, SkyBadge, WEEK_ARTS, type Art, type HabitsDone, type MonthSummary, type SkyBadgeKind } from './arts';
import './dayMoments.css';

export type Layout = 'painted' | 'framed';

const longDate = (ymd: string, opts: Intl.DateTimeFormatOptions): string => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', opts);

export function CloseIcon() {
  return <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>;
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div className="dm-fig">
      <span className="dm-fig__value">{value}</span>
      <span className="dm-fig__label">{label}</span>
    </div>
  );
}

interface ShellProps {
  label: string;
  testId?: string;
  art: Pick<Art<unknown>, 'ground' | 'accent'>;
  layout: Layout;
  scene: ReactNode;
  date: string;
  headline: ReactNode;
  /** Framed layout: where the words sit on the picture ('below' keeps them off a busy picture). */
  wordsAt: 'top' | 'bottom' | 'below';
  figures?: ReactNode;
  note?: ReactNode;
  /** More of the card under the numbers (Welcome back's checklist): it scrolls, the footer stays. */
  children?: ReactNode;
  hint?: string;
  action: string;
  /** The footer's own controls, before the main button (Welcome back's tally and bulk move). */
  footer?: ReactNode;
  ctaTestId?: string;
  ctaIcon?: ReactNode;
  className?: string;
  onClose: () => void;
}

export function Shell({ label, testId, art, layout, scene, date, headline, wordsAt, figures, note, children, hint, action, footer, ctaTestId = 'day-moment-close', ctaIcon, className, onClose }: ShellProps) {
  const painted = layout === 'painted';
  const overlay = !painted && wordsAt !== 'below';
  const words = (
    <div className={overlay ? 'dm-words dm-scene__words' : 'dm-words'}>
      <span className="dm-scene__date">{date}</span>
      <h2 className="dm-headline">{headline}</h2>
    </div>
  );
  const style = painted ? ({ '--dm-ground': art.ground, '--dm-accent': art.accent } as CSSProperties) : undefined;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-testid={testId}
      onClick={(e) => e.stopPropagation()}
      className={`ln-dialog dm-card dm-card--${layout}${className ? ` ${className}` : ''}`}
      style={style}
    >
      <button type="button" aria-label="Close" className="dm-x dm-x--sky" onClick={onClose}>
        <CloseIcon />
      </button>
      <div className={!painted && wordsAt === 'top' ? 'dm-scene dm-scene--top' : 'dm-scene'}>
        {scene}
        {overlay && words}
      </div>
      <div className="dm-body">
        {!overlay && words}
        {figures !== undefined && <div className="dm-figs">{figures}</div>}
        {note}
        {children}
      </div>
      <footer className="dm-foot">
        {hint !== undefined && <span className="dm-foot__hint">{hint}</span>}
        {footer}
        <button type="button" data-testid={ctaTestId} className="ln-btn ln-btn--sm ln-btn--primary dm-cta" onClick={onClose}>
          {ctaIcon}{action}
        </button>
      </footer>
    </div>
  );
}

// ─── The day ────────────────────────────────────────────────────────────────

export function DayMoment({ day, art, layout = 'painted', onClose }: {
  day: DaySummary; art?: Art<{ day: DaySummary }> | undefined; layout?: Layout; onClose: () => void;
}) {
  const a = art ?? pickArt(DAY_ARTS, day.date);
  if (!a) return null;
  const hasPlan = day.planned > 0;
  const headline = hasPlan
    ? day.plannedDone >= day.planned ? 'Everything you planned is done.' : `${day.plannedDone} of ${day.planned} planned done.`
    : day.done > 0 ? `${day.done} done today.` : 'A quiet day.';
  return (
    <Shell
      label="Day recap"
      testId="day-recap"
      art={a}
      layout={layout}
      scene={<a.Scene day={day} />}
      date={longDate(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}
      headline={headline}
      wordsAt="bottom"
      figures={<>
        <Figure value={String(day.done)} label="done" />
        <Figure value={fmtMinutes(day.focusMin)} label="recorded" />
        {day.topStreak
          ? <Figure value={`${day.topStreak.streak} ${day.topStreak.streak === 1 ? 'day' : 'days'}`} label={`${day.topStreak.label} streak`} />
          : <Figure value={fmtMinutes(day.plannedMin)} label="planned" />}
      </>}
      note={(
        <p data-testid="day-recap-bars" className="dm-moonline">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeOpacity=".35" /><path d={moonPath(7, 7, 6, moonFill(day))} fill="currentColor" /></svg>
          <span>{moonWords(day)}</span>
        </p>
      )}
      hint="Tomorrow starts fresh."
      action="Good night"
      onClose={onClose}
    />
  );
}

// ─── The week ───────────────────────────────────────────────────────────────

export function WeekMoment({ week, art, layout = 'painted', onClose }: {
  week: WeekSummary; art?: Art<{ week: WeekSummary }> | undefined; layout?: Layout; onClose: () => void;
}) {
  const a = art ?? pickArt(WEEK_ARTS, week.start, 7);
  if (!a) return null;
  const activeDays = week.days.filter((d) => d.done > 0 || d.focusMin > 0).length;
  const best = week.bestDay ? longDate(week.bestDay, { weekday: 'long' }) : null;
  return (
    <Shell
      label="Last week"
      testId="week-recap"
      art={a}
      layout={layout}
      scene={<div data-testid="week-recap-bars"><a.Scene week={week} /></div>}
      date={`Last week, ${longDate(week.start, { day: 'numeric', month: 'short' })} to ${longDate(week.end, { day: 'numeric', month: 'short' })}`}
      headline={<>{week.done} done, <span className="dm-nowrap">{fmtMinutes(week.focusMin)}</span> recorded.</>}
      wordsAt="top"
      figures={<>
        <Figure value={`${activeDays} of 7`} label="active days" />
        <Figure value={best ?? 'None'} label="best day" />
        <Figure value={activeDays ? fmtMinutes(Math.round(week.focusMin / activeDays)) : 'None'} label="per active day" />
      </>}
      hint="A fresh week. Nothing carries over."
      action="Start the week"
      onClose={onClose}
    />
  );
}

// ─── The month (new) ────────────────────────────────────────────────────────

const MONTH_ART = { ground: '#0d0b26', accent: '#ffe7a3' };

export function MonthMoment({ month, layout = 'painted', onClose }: { month: MonthSummary; layout?: Layout; onClose: () => void }) {
  const activeDays = month.days.filter((d) => d.done > 0 || d.focusMin > 0).length;
  const name = longDate(`${month.month}-01`, { month: 'long' });
  return (
    <Shell
      label="Last month"
      testId="month-recap"
      art={MONTH_ART}
      layout={layout}
      scene={<MoonMonth month={month} />}
      date={`${name}, one moon a day`}
      headline={<>{month.done} done, <span className="dm-nowrap">{fmtMinutes(month.focusMin)}</span> recorded.</>}
      wordsAt="below"
      figures={<>
        <Figure value={`${activeDays} of ${month.days.length}`} label="active days" />
        <Figure value={month.bestDay ? longDate(month.bestDay, { weekday: 'short', day: 'numeric' }) : 'None'} label="fullest moon" />
        <Figure value={activeDays ? fmtMinutes(Math.round(month.focusMin / activeDays)) : 'None'} label="per active day" />
      </>}
      hint="A new month. A new sky."
      action="Start the month"
      onClose={onClose}
    />
  );
}

// ─── Toasts ─────────────────────────────────────────────────────────────────

export function MorningToast({ line, art = 'sunrise', onClose, style }: { line: string; art?: string; onClose: () => void; style?: CSSProperties }) {
  const a = MORNING_ARTS.find((m) => m.id === art) ?? MORNING_ARTS[0];
  if (!a) return null;
  return (
    <div role="status" data-testid="morning-line" className={a.light ? 'dm-morning is-light' : 'dm-morning'} style={style}>
      <a.Tile />
      <span className="dm-morning__text"><b>Good morning</b><span>{line}</span></span>
      <button type="button" aria-label="Dismiss" data-testid="morning-line-close" className="dm-x" onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  );
}

export function HabitsToast({ data, onClose, style }: { data: HabitsDone; onClose: () => void; style?: CSSProperties }) {
  const top = data.habits.reduce<HabitsDone['habits'][number] | null>((b, h) => (!b || h.streak > b.streak ? h : b), null);
  return (
    <div role="status" data-testid="habits-done" className="ln-toast dm-habits" style={style}>
      <HabitBlooms data={data} />
      <button type="button" aria-label="Close" className="dm-x dm-x--sky" onClick={onClose}>
        <CloseIcon />
      </button>
      <div className="dm-habits__text">
        <div className="dm-mile__title">Every habit done today.</div>
        <div className="dm-mile__sub">
          {data.habits.length} {data.habits.length === 1 ? 'habit' : 'habits'}
          {top && top.streak > 1 ? `, and ${top.name} is on a ${top.streak} day streak.` : '.'}
        </div>
      </div>
    </div>
  );
}

/**
 * A small notice in the milestone's frame (update ready, update out, couldn't
 * check, patch installed): a round piece of sky, one line, one sub line, the
 * close button in the corner, the actions as buttons underneath.
 */
export function SkyNotice({ sky, title, sub, actions, onClose, testId, closeTestId, style, onMouseEnter, onMouseLeave }: {
  sky: SkyBadgeKind; title: ReactNode; sub: ReactNode; actions?: ReactNode; onClose: () => void;
  testId?: string; closeTestId?: string; style?: CSSProperties; onMouseEnter?: () => void; onMouseLeave?: () => void;
}) {
  return (
    <div role="status" data-testid={testId} className={`ln-toast dm-mile dm-note is-${sky}`} style={style} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
      <div className="dm-mile__top">
        <span className="dm-badge"><SkyBadge kind={sky} /></span>
        <div className="dm-mile__text">
          <div className="dm-mile__title">{title}</div>
          <div className="dm-mile__sub">{sub}</div>
        </div>
        <button type="button" aria-label="Close" className="dm-x" onClick={onClose} data-testid={closeTestId}>
          <CloseIcon />
        </button>
      </div>
      {actions && <div className="dm-mile__actions">{actions}</div>}
    </div>
  );
}
