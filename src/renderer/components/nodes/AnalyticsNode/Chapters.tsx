// The five Analytics chapters (Decision 78). Each: a row of four solid stat
// cards, a title row with the chapter's own controls, then one picture that
// fills the rest of the window. A short window keeps the cards and the
// picture only; the rest comes back when it is taller.

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { OverStore } from '../overStore';
import { ReadSlot, useReadSlot, type PartClasses } from '../readout';
import { useElementSize } from '../../../analytics/useElementSize';
import type { DayLine } from '../../../analytics/days';
import { median } from '../../../analytics/days';
import type { DayBucket, RangeArg, StreakResult, Totals } from '../../../analytics/types';
import type { AnalyticsSummary } from '../../../analytics/summary';
import type { EstimatesResult } from '../../../analytics/estimates';
import type { TagBreakdown } from '../../../analytics/tags';
import { UNTAGGED_ID } from '../../../analytics/tags';
import type { AnalyticsCardId, AnalyticsEmphasis, ChapterId, PlansView, RhythmView, TimeView } from './types';
import { ANALYTICS_CARD_LABELS } from './types';
import { DayColumns, Dumbbells, HabitBeads, LightBoard, PlanDays, River, Spread, YearDots, type HabitInfo } from './charts';
import { CardSheet, Facts, MON, Period, Seg, StatCards, WDL, changeOf, dSpan, fmtN, hh, hm, readOf, type Read, type StatCard } from './kit';
import { TimeLogHeatmap } from './TimeLogHeatmap';
import { habitsDetails, overviewDetails, plansDetails, rhythmDetails, timeDetails } from './details';

export interface ChapterCtx {
  chapter: ChapterId;
  rangeDays: number;
  offset: number;
  range: RangeArg;
  /** The latest period is shown (offset 0): today is marked. */
  latest: boolean;
  lines: readonly DayLine[];
  prevLines: readonly DayLine[];
  byDay: readonly DayBucket[];
  yearByDay: readonly DayBucket[];
  tot: Totals;
  prevTot: Totals;
  summary: AnalyticsSummary;
  streaks: StreakResult;
  est: EstimatesResult | null;
  tags: TagBreakdown | null;
  habits: readonly HabitInfo[];
  habitStreak: (id: string) => { current: number; best: number; unit: 'day' | 'week' };
  compare: boolean;
  emphasis: AnalyticsEmphasis | null;
  rhythmView: RhythmView;
  timeView: TimeView;
  plansView: PlansView;
  openDay: number | null;
  setOpenDay: (i: number | null) => void;
  isHidden: (id: AnalyticsCardId) => boolean;
  run: (command: string, args: Record<string, unknown>) => void;
  /** The window is short: cards without their notes, no title rows, no facts. */
  short: boolean;
  /** The window is narrow: the cards go two by two. */
  narrow: boolean;
  /** The cards two by two (below 470px wide, as Health's). */
  cardsTwo: boolean;
}

const CARD = {
  focus: 'var(--an-card-focus)', tasks: 'var(--an-card-tasks)', habits: 'var(--an-card-habits)',
  sessions: 'var(--an-card-sessions)', over: 'var(--an-card-over)', brk: 'var(--an-card-break)', plain: 'var(--an-card-plain)',
} as const;

function periodLabel(ctx: ChapterCtx): string {
  if (ctx.offset === 0 && ctx.narrow) return ctx.rangeDays === 7 ? 'This week' : `Last ${ctx.rangeDays} days`;
  const a = ctx.range.start, b = ctx.range.end;
  const mon = (ymd: string): string => `${MON[Number(ymd.slice(5, 7)) - 1]} ${ymd.slice(0, 4)}`;
  return ctx.rangeDays >= 365 ? `${mon(a)} – ${mon(b)}` : dSpan(a, b);
}
function PeriodCtl({ ctx }: { ctx: ChapterCtx }) {
  return <Period label={periodLabel(ctx)} unit={`${ctx.rangeDays} days`} earlier={ctx.offset < Math.floor(1825 / ctx.rangeDays)} later={ctx.offset > 0}
    onEarlier={() => ctx.run('analytics.setOffset', { offset: ctx.offset + 1 })} onLater={() => ctx.run('analytics.setOffset', { offset: ctx.offset - 1 })} />;
}

/** Cards, a title row, and the picture measured into the rest of the room. */
/** The least height each picture needs to stay readable. A window shorter
 *  than that (a small phone, a short Station cell) scrolls the chapter
 *  instead of squeezing the picture until its labels collide. */
function minBodyOf(ctx: ChapterCtx): number {
  switch (ctx.chapter) {
    case 'rhythm': return ctx.rhythmView === 'spread' ? (ctx.narrow ? 250 : 205) : ctx.rhythmView === 'year' ? 140 : 180;
    case 'time': return ctx.timeView === 'river' ? 180 : 150;
    case 'plans': return 160;
    case 'habits': return 150;
    default: return 120;
  }
}

/** Marks the chapter `data-scroll` only while its content is taller than it
 *  (analytics.css): otherwise it only clips, as Health's body does. A scroll box
 *  around the cards and the picture re-drew them a beat after each canvas zoom
 *  (#354). Written on the element, never through React state: no re-render. */
function useScrollOnlyWhenTall(ref: RefObject<HTMLElement>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const check = (): void => {
      const tall = el.scrollHeight > el.clientHeight + 1;
      if (tall !== el.hasAttribute('data-scroll')) el.toggleAttribute('data-scroll', tall);
    };
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);
    check();
    return () => ro.disconnect();
  }, [ref]);
}

function Chapter({ ctx, testId, cards, title, controls, facts, children }: { ctx: ChapterCtx; testId: string; cards: StatCard[]; title: string; controls?: ReactNode; facts?: ReactNode; children: (size: { width: number; height: number }, read: Read) => ReactNode }) {
  const [ref, size] = useElementSize<HTMLDivElement>();
  const chapterRef = useRef<HTMLElement>(null);
  useScrollOnlyWhenTall(chapterRef);
  // The open card lives in a store read only by <SheetLayer>: opening or closing it never
  // re-renders the chapter and its picture (owner, 2026-12-13: "1 second" before it opens).
  const sheets = useMemo(() => new OverStore<{ card: StatCard; el: HTMLElement }>(), []);
  const openSheet = useCallback((card: StatCard, el: HTMLElement) => sheets.set({ card, el }), [sheets]);
  // The readout: what the pointer is on, said in the title row in place of the
  // title (one line). A picture sends it itself, or a mark carries `data-read`.
  // It writes into an always-mounted slot: pointing never re-renders the chapter (readout.tsx).
  const { read: write, slotRef } = useReadSlot(AN_PARTS);
  const fromMark = useRef(false);
  const read = useCallback<Read>((r) => { fromMark.current = false; write(r); }, [write]);
  useEffect(() => { fromMark.current = false; write(null); }, [title, write]);
  const onOver = (e: React.PointerEvent): void => {
    const mark = (e.target as Element).closest?.('[data-read]');
    const text = mark?.getAttribute('data-read');
    if (text) { fromMark.current = true; write(readOf(text)); }
    else if (fromMark.current) { fromMark.current = false; write(null); }
  };
  // A finger lifting fires a leave at once: on a touch screen the readout stays
  // until the next tap on the picture (or the view changes), as a selection.
  const onOut = (e: React.PointerEvent): void => { if (e.pointerType !== 'touch' && fromMark.current) { fromMark.current = false; write(null); } };
  return (
    <>
    <section className="an-chapter kw-sec" ref={chapterRef} data-testid={testId} data-chapter={ctx.chapter}>
      <StatCards cards={cards} compact={ctx.short || ctx.narrow} twoRows={ctx.cardsTwo} onOpen={openSheet} />
      {/* The head stays in a short window too: it holds the view switch (Week, Year,
          Spread; River, Log; Tasks, Days), and the chapter scrolls when it must. */}
      {/* the picture sits in a panel, as Health's do (window-frame.css .kw-panel) */}
      <div className="an-panel kw-panel">
      <div className="an-head">
        <span className="an-head__t">{title}</span><ReadSlot className="an-read" slotRef={slotRef} testId="analytics-readout" />
        <span className="an-head__sp" />{controls}
      </div>
      <div ref={ref} className="an-body" style={{ minHeight: minBodyOf(ctx) }} onPointerOver={onOver} onPointerLeave={onOut}>{size.width > 0 && size.height > 0 ? children(size, read) : null}</div>
      {!ctx.short && facts}
      </div>
    </section>
    <SheetLayer store={sheets} cards={cards} />
    </>
  );
}

const AN_PARTS: PartClasses = { more: 'an-read__more', name: 'an-read__more' };

/** The opened card, if any: the only part that re-renders when a card opens or closes. */
function SheetLayer({ store, cards }: { store: OverStore<{ card: StatCard; el: HTMLElement }>; cards: StatCard[] }) {
  const sheet = useSyncExternalStore(store.subscribe, store.get);
  const close = useCallback(() => store.set(null), [store]);
  return sheet ? <CardSheet card={cards.find((c) => c.id === sheet.card.id) ?? sheet.card} from={sheet.el} onClose={close} /> : null;
}

function Hidden({ id }: { id: AnalyticsCardId }) {
  return <p className="an-empty">&ldquo;{ANALYTICS_CARD_LABELS[id]}&rdquo; is hidden. Show it again in the settings (the gear).</p>;
}

// ── Overview ───────────────────────────────────────────────────────────────

function Overview({ ctx }: { ctx: ChapterCtx }) {
  const { tot, prevTot, summary } = ctx;
  const det = overviewDetails(ctx);
  const cards: StatCard[] = [
    { id: 'focus', label: 'Focus', value: hm(tot.focusMin), change: changeOf(tot.focusMin, prevTot.focusMin, hm, false), fill: CARD.focus, detail: det.focus, icon: 'focus', title: `${hm(prevTot.focusMin)} in the ${ctx.rangeDays} days before` },
    { id: 'tasks', label: 'Tasks done', value: fmtN(tot.tasksDone), change: changeOf(tot.tasksDone, prevTot.tasksDone, null, true), fill: CARD.tasks, detail: det.tasks, icon: 'tasks', title: `${prevTot.tasksDone} in the ${ctx.rangeDays} days before` },
    { id: 'habits', label: 'Check-ins', value: fmtN(tot.habitCheckins), change: changeOf(tot.habitCheckins, prevTot.habitCheckins, null, true), fill: CARD.habits, detail: det.habits, icon: 'habits', title: `${prevTot.habitCheckins} in the ${ctx.rangeDays} days before` },
    { id: 'sessions', label: 'Sessions', value: fmtN(tot.sessions), change: changeOf(tot.sessions, prevTot.sessions, null, true), fill: CARD.sessions, detail: det.sessions, icon: 'sessions', title: `${prevTot.sessions} in the ${ctx.rangeDays} days before` },
  ];
  const b = summary.best;
  const facts = ctx.isHidden('overview.totals') ? null : (
    <Facts testId="analytics-facts" items={[
      { label: 'Best day', value: b.dow !== null ? WDL[b.dow]! : '–' },
      { label: 'Best hour', value: b.hour !== null ? hh(b.hour) : '–' },
      // Four facts at most (owner, 2026-12-12: "so cluttered"); the average and the most in a day are in the focus card's details.
      { label: 'Active days', value: `${b.activeDays} of ${ctx.rangeDays}` },
      ...(ctx.narrow ? [] : [{ label: 'Best streak', value: b.streak ? `${b.streak.days} days` : '–', ...(b.streak ? { title: `${b.streak.label}, ${b.streak.days} days in a row` } : {}) }]),
    ]} />
  );
  const keys = (
    <span className="an-keys nodrag" role="group" aria-label="Bring a measure forward">
      {(['focus', 'tasks'] as const).map((k) => {
        const on = !ctx.emphasis || ctx.emphasis === k;
        return (
          <button key={k} type="button" className="an-key" aria-pressed={on} data-testid={`analytics-emphasis-${k}`}
            onMouseDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); ctx.run('analytics.setEmphasis', { emphasis: ctx.emphasis === k ? null : k }); }}>
            <span style={k === 'focus' ? { width: 6, height: 12, borderRadius: 9, background: on ? 'var(--an-focus)' : 'var(--an-quiet)' } : { width: 7, height: 7, borderRadius: '50%', background: on ? 'var(--an-tasks)' : 'var(--an-quiet)' }} />
            {k === 'focus' ? 'Focus' : 'Task done'}
          </button>
        );
      })}
    </span>
  );
  const nothing = tot.focusMin + tot.tasksDone + tot.habitCheckins === 0;
  return (
    <Chapter ctx={ctx} testId="analytics-overview" cards={cards} title="Your days" controls={<>{!ctx.narrow && keys}<span className="an-head__sp" /><PeriodCtl ctx={ctx} /></>} facts={facts}>
      {(size, read) => ctx.isHidden('overview.activity') ? <Hidden id="overview.activity" />
        : nothing ? <p className="an-empty" data-testid="analytics-summary-hint">Your days show up here, hour by hour. <b>Start the Timer</b>, finish a task or tick a habit, and this page fills in by itself.</p>
          : <DayColumns lines={ctx.lines} prev={ctx.compare ? ctx.prevLines : null} emphasis={ctx.emphasis} todayMarked={ctx.latest} openIndex={ctx.openDay} onOpen={ctx.setOpenDay} compact={ctx.short} width={size.width} height={size.height} habits={ctx.habits} onRead={read} />}
    </Chapter>
  );
}

// ── Rhythm ─────────────────────────────────────────────────────────────────

function Rhythm({ ctx }: { ctx: ChapterCtx }) {
  const b = ctx.summary.best, mins = ctx.byDay.map((d) => d.focusMin);
  const dayAvg = (dow: number): number => { const ds = ctx.byDay.filter((d) => (new Date(`${d.date}T12:00:00`).getDay() + 6) % 7 === dow); return ds.length ? ds.reduce((a, d) => a + d.focusMin, 0) / ds.length : 0; };
  const hourMin = (h: number): number => ctx.lines.reduce((a, l) => a + l.spans.reduce((s, x) => s + Math.max(0, Math.min(x.b, h + 1) - Math.max(x.a, h)) * 60, 0), 0);
  const det = rhythmDetails(ctx);
  const cards: StatCard[] = [
    { id: 'best-day', detail: det['best-day'], label: 'Best day', value: b.dow !== null ? WDL[b.dow]! : '–', note: b.dow !== null ? `${hm(dayAvg(b.dow))} a day` : undefined, fill: CARD.focus, icon: 'day' },
    { id: 'best-hour', detail: det['best-hour'], label: 'Best hour', value: b.hour !== null ? hh(b.hour) : '–', note: b.hour !== null ? `${hm(hourMin(b.hour))} in all` : undefined, fill: CARD.sessions, icon: 'hour' },
    { id: 'typical', detail: det['typical'], label: 'Typical day', value: hm(median(mins)), note: `${fmtN(median(ctx.byDay.map((d) => d.taskCount)))} tasks done`, fill: CARD.tasks, icon: 'wave', title: 'The middle day: half the days had more focus (and finished more tasks), half less' },
    { id: 'no-focus', detail: det['no-focus'], label: 'No focus', value: `${mins.filter((m) => m === 0).length} days`, note: `of ${mins.length}`, fill: CARD.over, icon: 'off' },
  ];
  const view = ctx.short ? 'week' : ctx.rhythmView;
  const titles: Record<RhythmView, string> = ctx.narrow ? { week: 'Your week', year: 'Your year', spread: 'Your days' } : { week: 'Each weekday, hour by hour', year: 'Your year, day by day', spread: 'How your days spread' };
  const ids: Record<RhythmView, AnalyticsCardId> = { week: 'overview.dowHour', year: 'calendar.heatmap', spread: 'insights.histogramFocus' };
  const controls = (
    <>{view !== 'year' && !ctx.narrow && <PeriodCtl ctx={ctx} />}
      <Seg label="View" testId="analytics-rhythm-view" value={view} options={[['week', 'Week'], ['year', 'Year'], ['spread', 'Spread']]} onPick={(v) => ctx.run('analytics.setChapterView', { chapter: 'rhythm', view: v })} /></>
  );
  return (
    <Chapter ctx={ctx} testId="analytics-rhythm" cards={cards} title={titles[view]} controls={controls}>
      {(size, read) => ctx.isHidden(ids[view]) ? <Hidden id={ids[view]} />
        : view === 'week' ? <LightBoard lines={ctx.lines} best={b.dow !== null && b.hour !== null ? { dow: b.dow, hour: b.hour } : null} compact={ctx.short} width={size.width} height={size.height} onRead={read} />
          : view === 'year' ? <YearDots days={ctx.yearByDay} compact={ctx.short} width={size.width} height={size.height} />
            : <Spread days={ctx.byDay} lines={ctx.lines} width={size.width} height={size.height} />}
    </Chapter>
  );
}

// ── Time ───────────────────────────────────────────────────────────────────

function Time({ ctx }: { ctx: ChapterCtx }) {
  const t = ctx.tags;
  const tags = (t?.tags ?? []).filter((x) => x.minutes > 0);
  const named = tags.filter((x) => x.id !== UNTAGGED_ID);
  const total = t?.totalMin ?? 0, untagged = tags.find((x) => x.id === UNTAGGED_ID)?.minutes ?? 0, tagged = total - untagged;
  const top = named[0];
  const tasks = (t?.items ?? []).filter((it) => it.key !== 'none' && !it.key.startsWith('label:'));
  const topTask = tasks[0];
  const det = timeDetails(ctx);
  const cards: StatCard[] = [
    { id: 'tagged', detail: det['tagged'], label: 'Tagged time', value: hm(tagged), note: total > 0 ? `${Math.round((tagged / total) * 100)}% of focus` : undefined, fill: CARD.focus, icon: 'focus' },
    { id: 'top-tag', detail: det['top-tag'], label: 'Top tag', value: top ? top.label : '–', note: top && tagged > 0 ? `${Math.round((top.minutes / tagged) * 100)}% of tagged` : undefined, fill: CARD.over, icon: 'tag' },
    { id: 'tasks-worked', detail: det['tasks-worked'], label: 'Tasks worked', value: fmtN(tasks.length), note: `in ${named.length} ${named.length === 1 ? 'tag' : 'tags'}`, fill: CARD.tasks, icon: 'list' },
    { id: 'top-task', detail: det['top-task'], label: 'Top task', value: topTask ? hm(topTask.minutes) : '–', note: topTask?.label, fill: CARD.habits, icon: 'star', title: topTask?.label },
  ];
  const view = ctx.short ? 'river' : ctx.timeView;
  const controls = (
    <>{view === 'river' && !ctx.narrow && <PeriodCtl ctx={ctx} />}
      <Seg label="View" testId="analytics-time-view" value={view} options={[['river', 'River'], ['log', 'Log']]} onPick={(v) => ctx.run('analytics.setChapterView', { chapter: 'time', view: v })} /></>
  );
  return (
    <Chapter ctx={ctx} testId="analytics-time" cards={cards} title={view === 'river' ? (ctx.narrow ? 'Your time' : 'Where your time flows') : (ctx.narrow ? 'Each task' : 'Each task, day by day')} controls={controls}>
      {(size) => view === 'log'
        ? (ctx.isHidden('time.log') ? <Hidden id="time.log" /> : <div className="an-log"><TimeLogHeatmap width={Math.max(140, size.width)} height={Math.max(160, size.height)} /></div>)
        : ctx.isHidden('time.list') ? <Hidden id="time.list" />
          : <River tags={tags} items={t?.items ?? []} days={t?.days ?? []} showDays={!ctx.isHidden('time.daily')} compact={ctx.short} width={size.width} height={size.height} />}
    </Chapter>
  );
}

// ── Plans ──────────────────────────────────────────────────────────────────

function Plans({ ctx }: { ctx: ChapterCtx }) {
  const k = ctx.est?.kpis;
  const med = k?.medianRatio ?? null;
  const planned = k?.plannedMin ?? 0, spent = k?.trackedMin ?? 0, over = k?.overCount ?? 0, all = over + (k?.underCount ?? 0);
  const det = plansDetails(ctx);
  const cards: StatCard[] = [
    { id: 'ratio', detail: det['ratio'], label: 'Per plan hour', value: med === null ? '–' : hm(med * 60), change: med === null ? null : { text: med > 1.1 ? 'takes longer' : med < 0.9 ? 'takes less' : 'close to plan', dir: med > 1.1 ? 'up' : med < 0.9 ? 'down' : 'flat' }, fill: CARD.sessions, icon: 'target', title: med === null ? 'Not enough tracked tasks yet' : `The middle task took ${hm(med * 60)} for every hour you planned` },
    { id: 'planned', detail: det['planned'], label: 'Planned', value: hm(planned), fill: CARD.brk, icon: 'plan' },
    { id: 'spent', detail: det['spent'], label: 'Spent', value: hm(spent), note: planned > 0 ? (spent > planned ? `${hm(spent - planned)} over` : `${hm(planned - spent)} under`) : undefined, fill: CARD.focus, icon: 'focus' },
    { id: 'over', detail: det['over'], label: 'Over plan', value: all > 0 ? `${over} of ${all}` : '–', note: all > 0 ? `${all - over} within plan` : undefined, fill: CARD.over, icon: 'over' },
  ];
  const view = ctx.short ? 'tasks' : ctx.plansView;
  const controls = (
    <>{!ctx.narrow && <PeriodCtl ctx={ctx} />}
      <Seg label="View" testId="analytics-plans-view" value={view} options={[['tasks', 'Tasks'], ['days', 'Days']]} onPick={(v) => ctx.run('analytics.setChapterView', { chapter: 'plans', view: v })} /></>
  );
  return (
    <Chapter ctx={ctx} testId="analytics-plans" cards={cards} title={view === 'tasks' ? (ctx.narrow ? 'Each task' : 'Each task, planned and spent') : (ctx.narrow ? 'Each day' : 'Each day, planned and worked')} controls={controls}>
      {(size) => view === 'days'
        ? (ctx.isHidden('estimates.daily') ? <Hidden id="estimates.daily" /> : <PlanDays days={ctx.est?.days ?? []} todayMarked={ctx.latest} width={size.width} height={size.height} />)
        : ctx.isHidden('estimates.perTask') ? <Hidden id="estimates.perTask" />
          : <Dumbbells tasks={ctx.est?.tasks ?? []} mix={ctx.isHidden('estimates.mix') ? null : ctx.est?.mix ?? null} compact={ctx.short} width={size.width} height={size.height} />}
    </Chapter>
  );
}

// ── Habits ─────────────────────────────────────────────────────────────────

function Habits({ ctx }: { ctx: ChapterCtx }) {
  const n = ctx.lines.length, H = ctx.habits.length;
  const per = ctx.habits.map((h) => ({ h, s: ctx.habitStreak(h.id), cnt: ctx.lines.filter((l) => l.habits.includes(h.id)).length }));
  const longest = per.reduce<(typeof per)[number] | null>((a, p) => (!a || p.s.best > a.s.best ? p : a), null);
  const checks = ctx.tot.habitCheckins;
  const det = habitsDetails(ctx);
  const cards: StatCard[] = [
    { id: 'best-streak', detail: det['best-streak'], label: 'Best streak', value: longest && longest.s.best > 0 ? `${longest.s.best} days` : '–', note: longest && longest.s.best > 0 ? longest.h.name : undefined, fill: CARD.focus, icon: 'habits' },
    { id: 'checkins', detail: det['checkins'], label: 'Check-ins', value: fmtN(checks), note: H > 0 ? `of ${fmtN(n * H)} possible` : undefined, fill: CARD.habits, icon: 'tasks' },
    { id: 'ticked', detail: det['ticked'], label: 'Habits ticked', value: `${per.filter((p) => p.cnt > 0).length} of ${H}`, fill: CARD.brk, icon: 'list' },
    { id: 'consistency', detail: det['consistency'], label: 'Consistency', value: H > 0 && n > 0 ? `${Math.round((checks / (n * H)) * 100)}%` : '–', fill: CARD.sessions, icon: 'pct' },
  ];
  return (
    <Chapter ctx={ctx} testId="analytics-habits" cards={cards} title={ctx.narrow ? 'Each habit' : 'Every day of each habit'} controls={<PeriodCtl ctx={ctx} />}>
      {(size) => ctx.isHidden('sources.list') ? <Hidden id="sources.list" />
        : <HabitBeads habits={ctx.habits} lines={ctx.lines} streak={ctx.habitStreak} showWeek={!ctx.isHidden('sources.streaks')} compact={ctx.short} width={size.width} height={size.height} />}
    </Chapter>
  );
}

const RENDER: Record<ChapterId, (p: { ctx: ChapterCtx }) => JSX.Element> = { overview: Overview, rhythm: Rhythm, time: Time, plans: Plans, habits: Habits };
export function AnalyticsChapter({ ctx }: { ctx: ChapterCtx }) {
  const C = RENDER[ctx.chapter];
  return <C ctx={ctx} />;
}
