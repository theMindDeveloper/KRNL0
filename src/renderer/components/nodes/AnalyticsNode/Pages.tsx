// The ten Analytics pages in the Poster layout (Decision 72): on each page
// the finding is one big figure, the main chart takes the rest of the room,
// and the small charts sit in soft tiles. Same cards, same ids, same data as
// before; only the composition and the colours changed.

import type { ReactNode } from 'react';
import { useElementSize } from '../../../analytics/useElementSize';
import type { AnalyticsEvent, DayBucket, DowBucket, HourBucket, MonthBucket, RangeArg, StreakResult, Totals } from '../../../analytics/types';
import type { AnalyticsSummary } from '../../../analytics/summary';
import type { EstimatesResult } from '../../../analytics/estimates';
import { describeAccuracy } from '../../../analytics/estimates';
import { minutesByHour } from '../../../analytics/bucketBy';
import type { TagBreakdown } from '../../../analytics/tags';
import type { AnalyticsCardId, AnalyticsMetric } from './types';
import type { CardRole, PageId } from './guide';
import { PAGES } from './guide';
import { TimeLogHeatmap } from './TimeLogHeatmap';
import {
  Band, Bins, Bullets, Columns, CompareBars, Empty, Figure, Figures, HabitDays, HourGrid, HUE, Key, METRIC_HUE, PlanColumns, Rows, Scale,
  StackColumns, WEEKDAYS, YearDays, dayLabels, yearLayout, hm, metricValue, shortDate, type CompareItem, type HabitLine, type RowItem,
} from './PosterCharts';

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const METRIC_TITLES: Record<AnalyticsMetric, string> = {
  taskCount: 'Tasks done',
  habitCount: 'Habit check-ins',
  focusMin: 'Focus',
  sessions: 'Sessions',
};
const METRIC_SHORT: Record<AnalyticsMetric, string> = { taskCount: 'Tasks', habitCount: 'Habits', focusMin: 'Focus', sessions: 'Sessions' };
const METRIC_DAYS: Record<AnalyticsMetric, string> = {
  taskCount: 'a finished task',
  habitCount: 'a check-in',
  focusMin: 'focus',
  sessions: 'a session',
};

export interface PageCtx {
  rangeDays: number;
  range: RangeArg;
  metric: AnalyticsMetric;
  year: number;
  byDay: readonly DayBucket[];
  prevByDay: readonly DayBucket[];
  yearByDay: readonly DayBucket[];
  dow: readonly DowBucket[];
  hour: readonly HourBucket[];
  months: readonly MonthBucket[];
  tot: Totals;
  prevTot: Totals;
  streaks: StreakResult;
  events: readonly AnalyticsEvent[];
  summary: AnalyticsSummary;
  est: EstimatesResult | null;
  tags: TagBreakdown | null;
  /** A habit's hue, readable on this theme. */
  habitHue: (habitId: string) => string;
  /** The board's habits you tick (not archived, not routines), so one with no check-ins still has its row. */
  habits: ReadonlyArray<{ id: string; label: string }>;
  isHidden: (id: AnalyticsCardId) => boolean;
  isPinned: (id: AnalyticsCardId) => boolean;
  setMetric: (m: AnalyticsMetric) => void;
}

// ── Parts ──────────────────────────────────────────────────────────────────

/**
 * Every chart's frame (layout rules F22): one title row (the title at the
 * left; a short note or the chart's own switch at the right), then the chart.
 */
function Card({ ctx, id, role, title, note, aside, children }: { ctx: PageCtx; id: AnalyticsCardId; role: CardRole; title?: string | undefined; note?: ReactNode | undefined; aside?: ReactNode | undefined; children: ReactNode }) {
  if (ctx.isHidden(id)) return null;
  return (
    <section className={`an-card an-card--${role}`} data-card-id={id} data-pinned={ctx.isPinned(id) || undefined}>
      {title && <CardHead title={title} note={note} aside={aside} />}
      <div className="an-card__body">{children}</div>
    </section>
  );
}

function CardHead({ title, note, aside }: { title: string; note?: ReactNode | undefined; aside?: ReactNode | undefined }) {
  return (
    <div className="an-card__head">
      <span className="an-card__title" title={title}>{title}</span>
      {note ? <span className="an-card__note">{note}</span> : null}
      {aside ?? null}
    </div>
  );
}

function PosterPage({ id, lead, main, tiles = [], tilesKind, fitMain, testId }: { id: PageId; lead: ReactNode; main?: ReactNode | undefined; tiles?: ReactNode[] | undefined; tilesKind?: 'facts' | undefined; fitMain?: boolean | undefined; testId?: string | undefined }) {
  const shown = tiles.filter(Boolean);
  const label = PAGES.find((p) => p.id === id)?.label ?? id;
  return (
    <section className="an-page" data-page-item data-page-id={id} aria-label={label} data-testid={testId}>
      <div className="an-page__grid" data-tiles={shown.length} data-fit={fitMain || undefined}>
        <div className="an-page__lead">{lead}</div>
        {main ? <div className="an-page__main">{main}</div> : null}
        {shown.length > 0 && <div className="an-page__tiles" data-kind={tilesKind}>{shown}</div>}
      </div>
    </section>
  );
}

function MetricSwitch({ metric, onChange }: { metric: AnalyticsMetric; onChange: (m: AnalyticsMetric) => void }) {
  return (
    <div className="an-metrics nodrag" role="group" aria-label="Measure">
      {(['taskCount', 'habitCount', 'focusMin', 'sessions'] as const).map((m) => (
        <button
          key={m}
          type="button"
          data-testid={`analytics-metric-${m}`}
          aria-pressed={metric === m}
          aria-label={METRIC_SHORT[m]}
          title={METRIC_TITLES[m]}
          onClick={(e) => { e.stopPropagation(); onChange(m); }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <i style={{ background: METRIC_HUE[m] }} aria-hidden="true" /><span>{METRIC_SHORT[m]}</span>
        </button>
      ))}
    </div>
  );
}

/** "+9 on the period before" for a stat's hover text, or nothing. */
function change(now: number, before: number, fmt: (n: number) => string = (n) => String(Math.round(n))): string | undefined {
  if (before <= 0) return undefined;
  const d = Math.round(now - before);
  return d === 0 ? 'Same as the period before' : `${d > 0 ? '+' : '−'}${fmt(Math.abs(d))} on the period before`;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const NONE = '–';

function metricFmt(m: AnalyticsMetric): (n: number) => string {
  return m === 'focusMin' ? hm : (n: number) => String(Math.round(n));
}
/** An average a day: minutes as time, small counts with one decimal ("0.1", never "0"). */
function avgFmt(m: AnalyticsMetric): (n: number) => string {
  return m === 'focusMin' ? hm : (n: number) => (n > 0 && n < 10 ? n.toFixed(1).replace(/\.0$/, '') : String(Math.round(n)));
}

function Measured({ children }: { children: (size: { width: number; height: number }) => ReactNode }) {
  const [ref, size] = useElementSize<HTMLDivElement>();
  return <div ref={ref} style={{ flex: '1 1 auto', minWidth: 0, minHeight: 0, display: 'flex' }}>{size.width > 0 ? children(size) : null}</div>;
}

function median(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

// ── Summary ────────────────────────────────────────────────────────────────

function SummaryPage({ ctx }: { ctx: PageCtx }) {
  const { tot, prevTot, byDay, summary } = ctx;
  const nothing = tot.tasksDone + tot.focusMin + tot.habitCheckins === 0;
  const fig = (key: 'tasks' | 'habits' | 'sessions', now: number, before: number, label: string, color: string) => (
    <Figure key={key} testId={`analytics-figure-${key}`} value={now} label={label} title={change(now, before)} color={color} dim={now === 0} />
  );
  const avg = byDay.length > 0 ? byDay.reduce((a, d) => a + d.focusMin, 0) / byDay.length : 0;
  const b = summary.best;
  const facts: ReactNode[] = nothing ? [] : [
    <Figures key="facts" testId="analytics-summary-facts">
      <Figure testId="analytics-fact-day" label="Best day" value={b.dow !== null ? WEEKDAYS[b.dow] : NONE} dim={b.dow === null} />
      <Figure testId="analytics-fact-hour" label="Best hour" value={b.hour !== null ? `${String(b.hour).padStart(2, '0')}:00` : NONE} dim={b.hour === null} />
      <Figure testId="analytics-fact-active" label="Active days" value={`${b.activeDays} of ${ctx.rangeDays}`} />
      <Figure testId="analytics-fact-streak" label="Longest streak" title={b.streak ? `${b.streak.label}: ${b.streak.days} days in a row` : undefined} value={b.streak ? `${b.streak.days} days` : NONE} dim={!b.streak} />
    </Figures>,
  ];
  return (
    <PosterPage
      id="summary"
      testId="analytics-summary"
      lead={(
        <Figures testId="analytics-summary-figures">
          <Figure testId="analytics-summary-focus" label="Focus" value={hm(tot.focusMin)} title={change(tot.focusMin, prevTot.focusMin, hm)} color={HUE.focus} dim={tot.focusMin === 0} />
          {fig('tasks', tot.tasksDone, prevTot.tasksDone, 'Tasks done', HUE.tasks)}
          {fig('habits', tot.habitCheckins, prevTot.habitCheckins, 'Check-ins', HUE.habits)}
          {fig('sessions', tot.sessions, prevTot.sessions, 'Sessions', HUE.sessions)}
        </Figures>
      )}
      main={(
        <section className="an-card an-card--main" data-testid="analytics-focus-per-day">
          <CardHead title="Focus per day" note={avg > 0 ? `avg ${hm(avg)} a day` : undefined} />
          <div className="an-card__body" style={{ flexDirection: 'column', gap: 12 }}>
            <Columns
              values={byDay.map((d) => d.focusMin)}
              color={HUE.focus}
              strong={[byDay.length - 1]}
              grid="minutes"
              fmt={hm}
              avg={{ value: avg, label: `avg ${hm(avg)}` }}
              labels={dayLabels(byDay.map((d) => d.date))}
              titles={byDay.map((d) => `${shortDate(d.date)} · ${hm(d.focusMin)}`)}
              ariaLabel={`Focus per day, average ${hm(avg)}`}
            />
            {nothing && (
              <div className="an-hint" data-testid="analytics-summary-hint">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M10 8.5v7l5.5-3.5z" /></svg>
                <span>Start the Timer, finish a task or tick a habit, and this page fills in by itself</span>
              </div>
            )}
          </div>
        </section>
      )}
      tiles={facts}
      tilesKind="facts"
    />
  );
}

// ── Activity ───────────────────────────────────────────────────────────────

function ActivityPage({ ctx }: { ctx: PageCtx }) {
  const { metric, byDay, prevByDay, events, range } = ctx;
  const fmt = metricFmt(metric);
  const vals = byDay.map((d) => metricValue(d, metric));
  const total = vals.reduce((a, v) => a + v, 0);
  const before = prevByDay.reduce((a, d) => a + metricValue(d, metric), 0);
  const hue = METRIC_HUE[metric];
  const avg = vals.length > 0 ? total / vals.length : 0;
  const most = Math.max(0, ...vals);
  const activeDays = vals.filter((v) => v > 0).length;

  const best = [...byDay].filter((d) => d.focusMin > 0).sort((a, b) => b.focusMin - a.focusMin || b.taskCount - a.taskCount).slice(0, 3);
  const bestRows: RowItem[] = best.map((d) => {
    const dt = new Date(`${d.date}T12:00:00`);
    return { id: d.date, label: `${WEEKDAYS[(dt.getDay() + 6) % 7]}, ${shortDate(d.date)}`, value: d.focusMin, display: `${hm(d.focusMin)}${d.taskCount > 0 ? ` · ${d.taskCount} done` : ''}`, color: HUE.focus };
  });

  const groups = [
    { id: 'short', label: 'Under 25 min', from: 0, to: 25 },
    { id: 'pomo', label: '25 to 49 min', from: 25, to: 50 },
    { id: 'long', label: '50 to 89 min', from: 50, to: 90 },
    { id: 'deep', label: '90 min or more', from: 90, to: Infinity },
  ].map((g) => ({ ...g, n: 0 }));
  for (const e of events) {
    if (e.source !== 'pomo' || e.type !== 'pomo.work' || e.date < range.start || e.date > range.end) continue;
    const m = e.durationMin ?? 0;
    const g = groups.find((x) => m >= x.from && m < x.to);
    if (g && m > 0) g.n += 1;
  }
  const spanRows: RowItem[] = groups.map((g) => ({ id: g.id, label: g.label, value: g.n, display: `${g.n} ${g.n === 1 ? 'span' : 'spans'}`, color: HUE.sessions }));

  return (
    <PosterPage
      id="activity"
      lead={(
        <Figures testId="analytics-activity-figures">
          <Figure testId="analytics-activity-total" label={METRIC_TITLES[metric]} value={fmt(total)} title={change(total, before, fmt)} color={hue} dim={total === 0} />
          <Figure testId="analytics-activity-avg" label="Daily average" value={avgFmt(metric)(avg)} dim={total === 0} />
          <Figure testId="analytics-activity-most" label="Most in a day" value={fmt(most)} dim={total === 0} />
          <Figure testId="analytics-activity-days" label="Active days" value={`${activeDays} of ${vals.length}`} dim={activeDays === 0} />
        </Figures>
      )}
      main={(
        <Card ctx={ctx} id="overview.activity" role="main" title={`${METRIC_TITLES[metric]} per day`} aside={<MetricSwitch metric={metric} onChange={ctx.setMetric} />}>
          <Columns
            testId="analytics-day-bars"
            values={vals}
            color={hue}
            strong={[vals.length - 1]}
            grid={metric === 'focusMin' ? 'minutes' : 'count'}
            fmt={fmt}
            avg={avg > 0 ? { value: avg, label: `avg ${fmt(avg)}` } : undefined}
            labels={dayLabels(byDay.map((d) => d.date))}
            titles={byDay.map((d) => `${shortDate(d.date)} · ${fmt(metricValue(d, metric))}`)}
          />
        </Card>
      )}
      tiles={[
        <Card key="best" ctx={ctx} id="patterns.cumulative" role="tile" title="Your best days"><Rows testId="analytics-best-days" rows={bestRows} /></Card>,
        <Card key="spans" ctx={ctx} id="insights.stacked" role="tile" title="Focus at a time"><Rows share testId="analytics-span-lengths" rows={spanRows} /></Card>,
      ]}
    />
  );
}

// ── Year ───────────────────────────────────────────────────────────────────

function YearPage({ ctx }: { ctx: PageCtx }) {
  const { metric, yearByDay, months, year } = ctx;
  const hue = METRIC_HUE[metric];
  const active = yearByDay.filter((d) => metricValue(d, metric) > 0).length;
  // Each month of this year in the measure picked (sessions from the days, the rest from the engine).
  const monthVals: number[] = metric === 'sessions'
    ? Array.from({ length: 12 }, (_, m) => yearByDay.filter((d) => d.date.startsWith(`${year}-${String(m + 1).padStart(2, '0')}`)).reduce((a, d) => a + d.sessions, 0))
    : months.map((m) => (metric === 'habitCount' ? m.habits : metric === 'focusMin' ? m.focusMin : m.tasks));
  const monthFmt = metric === 'focusMin' ? hm : (n: number) => String(Math.round(n));
  const thisMonth = new Date().getFullYear() === year ? new Date().getMonth() : -1;
  const yearTotal = yearByDay.reduce((a, d) => a + metricValue(d, metric), 0);
  const bestMonth = Math.max(0, ...monthVals) > 0 ? monthVals.indexOf(Math.max(...monthVals)) : -1;
  return (
    <PosterPage
      id="year"
      lead={(
        <Figures testId="analytics-year-figures">
          <Figure testId="analytics-year-active" label="Active days" title={`Days with ${METRIC_DAYS[metric]} in the last year`} value={active} color={hue} dim={active === 0} />
          <Figure testId="analytics-year-total" label={`${METRIC_SHORT[metric]} in the last year`} value={monthFmt(yearTotal)} dim={yearTotal === 0} />
          <Figure testId="analytics-year-month" label={`Best month of ${year}`} value={bestMonth >= 0 ? MONTH_NAMES[bestMonth] : NONE} dim={bestMonth < 0} />
        </Figures>
      )}
      main={(
        <Card ctx={ctx} id="calendar.heatmap" role="main" title="Your year" aside={<MetricSwitch metric={metric} onChange={ctx.setMetric} />}>
          <Measured>{(size) => <YearDays testId="analytics-year-days" days={yearByDay} metric={metric} color={hue} compact={yearLayout(size.width, size.height) === 'months'} />}</Measured>
        </Card>
      )}
      tiles={[
        <Card key="months" ctx={ctx} id="patterns.month" role="tile" title={`${METRIC_TITLES[metric]} each month of ${year}`}>
          <Columns
            testId="analytics-month-bars"
            values={monthVals}
            color={hue}
            strong={thisMonth >= 0 ? [thisMonth] : undefined}
            labels={['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']}
            fmt={monthFmt}
            titles={monthVals.map((v, i) => `${MONTH_NAMES[i]} · ${monthFmt(v)}`)}
            gap={4}
          />
        </Card>,
      ]}
    />
  );
}

// ── Hours ──────────────────────────────────────────────────────────────────

/**
 * How much happened each weekday (Mon = 0) and hour: minutes of focus where
 * they were worked, plus 25 for each task finished then. The same weighting
 * the Summary uses for its best day and hour, so both pages agree.
 */
export function dayHourScores(events: readonly AnalyticsEvent[], range: RangeArg): number[][] {
  const m: number[][] = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const e of events) {
    if (e.date < range.start || e.date > range.end) continue;
    const dow = (new Date(`${e.date}T12:00:00`).getDay() + 6) % 7;
    if (e.type === 'pomo.work') {
      for (const { hour, min } of minutesByHour(e)) m[dow]![hour]! += min;
    } else if (e.source === 'task' && e.isoTimestamp) {
      const d = new Date(e.isoTimestamp);
      if (!Number.isNaN(d.getTime())) m[dow]![d.getHours()]! += 25;
    }
  }
  return m;
}

function HoursPage({ ctx }: { ctx: PageCtx }) {
  const matrix = dayHourScores(ctx.events, ctx.range);
  const { dow: bd, hour: bh } = ctx.summary.best;
  const b = bd !== null && bh !== null ? { dow: bd, hour: bh } : null;
  const dowTasks = ctx.dow.map((d) => d.tasks);
  const hourTasks = ctx.hour.map((h) => h.tasks);
  return (
    <PosterPage
      id="hours"
      fitMain
      lead={(
        <Figures testId="analytics-hours-best">
          <Figure testId="analytics-hours-day" label="Best day" title="The weekday you get the most done" value={bd !== null ? WEEKDAY_NAMES[bd] : NONE} color={HUE.tasks} dim={bd === null} />
          <Figure testId="analytics-hours-hour" label="Best hour" title="The hour you get the most done" value={bh !== null ? `${String(bh).padStart(2, '0')}:00` : NONE} dim={bh === null} />
          <Figure testId="analytics-hours-tasks" label="Tasks done" value={ctx.tot.tasksDone} dim={ctx.tot.tasksDone === 0} />
        </Figures>
      )}
      main={<Card ctx={ctx} id="overview.dowHour" role="main" title="Each weekday, hour by hour" aside={<Scale color={HUE.tasks} />}><HourGrid matrix={matrix} color={HUE.tasks} best={b} testId="analytics-hour-grid" /></Card>}
      tiles={[
        <Card key="dow" ctx={ctx} id="overview.dow" role="tile" title="Tasks done by weekday">
          <Columns testId="analytics-weekday-bars" values={dowTasks} color={HUE.tasks} labels={WEEKDAYS.map((w) => w.slice(0, 1))} showValues gap={5} />
        </Card>,
        <Card key="hour" ctx={ctx} id="overview.hour" role="tile" title="Tasks done by hour">
          <Columns testId="analytics-hour-bars" values={hourTasks} color={HUE.tasks} labels={hourTasks.map((_, h) => (h % 6 === 0 ? String(h).padStart(2, '0') : null))} gap={2} titles={hourTasks.map((v, h) => `${String(h).padStart(2, '0')}:00 · ${v}`)} />
        </Card>,
      ]}
    />
  );
}

// ── Planned vs spent ───────────────────────────────────────────────────────

function EstimatesPage({ ctx }: { ctx: PageCtx }) {
  const est = ctx.est;
  if (!est) {
    return (
      <PosterPage
        id="estimates"
        lead={(
          <Figures>
            <Figure testId="estimates-kpi-accuracy" label="Spent per hour planned" value={NONE} dim />
            <Figure label="Planned" value={NONE} dim />
            <Figure label="Spent" value={NONE} dim />
          </Figures>
        )}
        main={<Empty>Not enough tracked tasks yet. Give a task a time estimate and work on it with the Timer.</Empty>}
      />
    );
  }
  const k = est.kpis;
  const rows = [...est.tasks]
    .sort((a, b) => Math.max(b.plannedMin, b.trackedMin) - Math.max(a.plannedMin, a.trackedMin))
    .map((t) => ({ id: t.taskId, label: `${t.text}${t.deleted ? ' (deleted)' : ''}`, plan: t.plannedMin, spent: t.trackedMin }));
  const lead = ctx.isHidden('estimates.kpis') ? null : (
    <section className="an-card an-card--lead" data-card-id="estimates.kpis" data-pinned={ctx.isPinned('estimates.kpis') || undefined}>
      <Figures>
        <Figure
          testId="estimates-kpi-accuracy"
          label="Spent per hour planned"
          value={k.medianRatio === null ? NONE : `×${k.medianRatio.toFixed(2)}`}
          title={k.medianRatio === null ? 'Not enough tracked tasks yet' : `${describeAccuracy(k.medianRatio)}${k.ratioBasis ? ` · ${k.ratioBasis} tasks` : ''}`}
          dim={k.medianRatio === null}
        />
        <Figure testId="estimates-kpi-planned" label="Planned" value={hm(k.plannedMin)} color={HUE.plan} dim={k.plannedMin === 0} />
        <Figure testId="estimates-kpi-tracked" label="Spent" value={hm(k.trackedMin)} color={HUE.focus} dim={k.trackedMin === 0} />
        <Figure testId="estimates-kpi-over" label="Over plan" title={`${k.overCount} over plan · ${k.underCount} within plan`} value={`${k.overCount} of ${k.overCount + k.underCount}`} color={HUE.over} dim={k.overCount === 0} />
        <Figure testId="estimates-kpi-tagged" label="Focus on a task" title="Share of your focus time spent on a task" value={k.taggedShare === null ? NONE : `${Math.round(k.taggedShare * 100)}%`} dim={k.taggedShare === null} />
      </Figures>
    </section>
  );
  return (
    <PosterPage
      id="estimates"
      lead={lead}
      main={<Card ctx={ctx} id="estimates.perTask" role="main" title="Each task: planned and spent" aside={<Key items={[{ label: 'Planned', color: `color-mix(in srgb, ${HUE.plan} 34%, transparent)` }, { label: 'Spent', color: HUE.focus }, { label: 'Over', color: HUE.over }]} />}><Bullets testId="analytics-estimate-bullets" rows={rows} /></Card>}
      tiles={[
        <Card key="daily" ctx={ctx} id="estimates.daily" role="tile" title="Each day: planned and worked"><PlanColumns testId="analytics-daily-plan-actual" days={est.days} /></Card>,
        <Card key="mix" ctx={ctx} id="estimates.mix" role="tile" title="Where the time went">
          <Band testId="analytics-focus-mix" fmt={hm} parts={[
            { id: 'tagged', label: 'On a task', value: est.mix.taggedWorkMin, color: HUE.focus },
            { id: 'untagged', label: 'Not on a task', value: est.mix.untaggedWorkMin, color: HUE.sessions },
            { id: 'break', label: 'Breaks', value: est.mix.breakMin, color: HUE.rest },
          ]} />
        </Card>,
      ]}
    />
  );
}

// ── Time by tag ────────────────────────────────────────────────────────────

function TagsPage({ ctx }: { ctx: PageCtx }) {
  const res = ctx.tags;
  const tags = res?.tags ?? [];
  const top = tags[0];
  const total = res?.totalMin ?? 0;
  const lead = ctx.isHidden('time.donut') ? null : (
    <section className="an-card an-card--lead" data-card-id="time.donut" data-pinned={ctx.isPinned('time.donut') || undefined}>
      <Figures>
        <Figure testId="analytics-tags-top" label="Top tag" value={top ? top.label : NONE} title={top ? `${top.label}: ${hm(top.minutes)}` : 'No tagged time yet'} color={top ? top.color : undefined} dim={!top} />
        <Figure testId="analytics-tags-share" label="Its share" value={top && total > 0 ? `${Math.round((top.minutes / total) * 100)}%` : NONE} dim={!top} />
        <Figure testId="analytics-tags-total" label="Tagged time" value={hm(total)} dim={total === 0} />
        <Figure testId="analytics-tags-count" label="Tags" value={tags.length} dim={tags.length === 0} />
      </Figures>
      {tags.length > 0 && <Band testId="analytics-tags-band" legend={false} fmt={hm} parts={tags.map((t) => ({ id: t.id, label: t.label, value: t.minutes, color: t.color }))} />}
    </section>
  );
  return (
    <PosterPage
      id="tags"
      lead={lead}
      main={<Card ctx={ctx} id="time.list" role="main" title="Your tags, most time first"><Rows testId="analytics-tag-list" share rows={tags.map((t) => ({ id: t.id, label: t.label, value: t.minutes, display: `${hm(t.minutes)} · ${t.count} ${t.count === 1 ? 'task' : 'tasks'}`, color: t.color }))} /></Card>}
      tiles={[
        <Card key="daily" ctx={ctx} id="time.daily" role="tile" title="Each day by tag"><StackColumns testId="analytics-tag-days" days={res?.days ?? []} tags={tags} /></Card>,
      ]}
    />
  );
}

// ── Time per task ──────────────────────────────────────────────────────────

function LogPage({ ctx }: { ctx: PageCtx }) {
  const worked = (ctx.est?.tasks ?? []).filter((t) => t.trackedMin > 0);
  const min = worked.reduce((a, t) => a + t.trackedMin, 0);
  const longest = worked.reduce((a, t) => Math.max(a, t.trackedMin), 0);
  return (
    <PosterPage
      id="log"
      lead={(
        <Figures testId="analytics-log-figures">
          <Figure testId="analytics-log-count" label="Tasks worked on" title={`In the last ${ctx.rangeDays} days`} value={worked.length} color={HUE.tasks} dim={worked.length === 0} />
          <Figure testId="analytics-log-time" label="Time on tasks" value={hm(min)} dim={min === 0} />
          <Figure testId="analytics-log-longest" label="Most on one task" value={hm(longest)} dim={longest === 0} />
        </Figures>
      )}
      main={(
        <Card ctx={ctx} id="time.log" role="main">
          <Measured>{(size) => <TimeLogHeatmap width={Math.max(140, size.width - 2)} height={Math.max(160, size.height)} />}</Measured>
        </Card>
      )}
    />
  );
}

// ── Insights ───────────────────────────────────────────────────────────────

function InsightsPage({ ctx }: { ctx: PageCtx }) {
  const { tot, prevTot, byDay, prevByDay, rangeDays, streaks, events, range, dow } = ctx;
  const diff = tot.focusMin - prevTot.focusMin;
  const lead = (
    <Figures testId="analytics-insights-figures">
      <Figure testId="analytics-insights-change" label="Focus change" title={`Focus against the ${rangeDays} days before`} value={prevTot.focusMin > 0 ? `${diff >= 0 ? '+' : '−'}${hm(Math.abs(diff))}` : NONE} color={HUE.focus} dim={prevTot.focusMin === 0} />
      <Figure testId="analytics-insights-now" label={`Last ${rangeDays} days`} value={hm(tot.focusMin)} dim={tot.focusMin === 0} />
      <Figure testId="analytics-insights-before" label={`The ${rangeDays} before`} value={prevTot.focusMin > 0 ? hm(prevTot.focusMin) : NONE} dim={prevTot.focusMin === 0} />
    </Figures>
  );

  const activeNow = byDay.filter((d) => d.taskCount + d.habitCount + d.focusMin > 0).length;
  const activePrev = prevByDay.filter((d) => d.taskCount + d.habitCount + d.focusMin > 0).length;
  const n = (x: number) => String(Math.round(x));
  const items: CompareItem[] = [
    { key: 'focus', label: 'Focus', now: tot.focusMin, before: prevTot.focusMin, fmt: hm, color: HUE.focus },
    { key: 'tasks', label: 'Tasks done', now: tot.tasksDone, before: prevTot.tasksDone, fmt: n, color: HUE.tasks },
    { key: 'habits', label: 'Habit check-ins', now: tot.habitCheckins, before: prevTot.habitCheckins, fmt: n, color: HUE.habits },
    { key: 'sessions', label: 'Sessions', now: tot.sessions, before: prevTot.sessions, fmt: n, color: HUE.sessions },
    { key: 'active', label: 'Active days', now: activeNow, before: activePrev, fmt: n, color: 'var(--an-ink-2)' },
  ];
  if (streaks.longestHabitStreak > 0) items.push({ key: 'streak', label: 'Longest streak', now: streaks.longestHabitStreak, before: undefined, fmt: n, color: HUE.habits });

  const withTask = byDay.filter((d) => d.taskCount > 0);
  const without = byDay.filter((d) => d.taskCount === 0);
  const avg = (xs: readonly DayBucket[]) => (xs.length > 0 ? xs.reduce((a, d) => a + d.focusMin, 0) / xs.length : 0);
  const doneRows: RowItem[] = [
    { id: 'with', label: '1+ tasks done', value: Math.round(avg(withTask)), display: hm(avg(withTask)), note: `${hm(avg(withTask))} of focus on average over ${withTask.length} ${withTask.length === 1 ? 'day' : 'days'}`, color: HUE.tasks },
    { id: 'without', label: 'No tasks done', value: Math.round(avg(without)), display: hm(avg(without)), note: `${hm(avg(without))} of focus on average over ${without.length} ${without.length === 1 ? 'day' : 'days'}`, color: HUE.quiet },
  ].filter((r) => (r.id === 'with' ? withTask.length : without.length) > 0);

  const counts = new Map<string, number>();
  for (const e of events) {
    if (e.date < range.start || e.date > range.end) continue;
    counts.set(e.source, (counts.get(e.source) ?? 0) + 1);
  }
  const SOURCE: Record<string, { label: string; color: string }> = {
    task: { label: 'Tasks done', color: HUE.tasks },
    habit: { label: 'Habit check-ins', color: HUE.habits },
    pomo: { label: 'Timer spans', color: HUE.focus },
  };
  const parts = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id, v]) => ({ id, label: SOURCE[id]?.label ?? id, value: v, color: SOURCE[id]?.color ?? HUE.quiet }));

  const focusDow = dow.map((d) => Math.round(d.focusMin));
  return (
    <PosterPage
      id="insights"
      lead={lead}
      main={<Card ctx={ctx} id="insights.radar" role="main" title={`Now and the ${rangeDays} days before`} aside={<Key items={[{ label: 'Now', color: 'var(--an-ink-3)' }, { label: 'Before', color: 'var(--an-ink)', kind: 'tick' }]} />}><CompareBars testId="analytics-compare" items={items} /></Card>}
      tiles={[
        <Card key="done" ctx={ctx} id="insights.scatterTasksFocus" role="tile" title="Focus a day, by tasks done"><Rows testId="analytics-focus-by-done" rows={doneRows} /></Card>,
        <Card key="src" ctx={ctx} id="insights.donutSources" role="tile" title="Where your activity came from"><Band testId="analytics-sources" parts={parts} /></Card>,
        <Card key="dow" ctx={ctx} id="insights.donutSessionsByDay" role="tile" title="Focus by weekday">
          <Columns testId="analytics-focus-weekdays" values={focusDow} color={HUE.focus} labels={WEEKDAYS.map((w) => w.slice(0, 1))} fmt={hm} titles={focusDow.map((v, i) => `${WEEKDAY_NAMES[i]} · ${hm(v)}`)} gap={5} />
        </Card>,
      ]}
    />
  );
}

// ── Day to day ─────────────────────────────────────────────────────────────

function focusBins(values: readonly number[]) {
  const max = Math.max(0, ...values);
  const edges = max > 300 ? [0, 1, 60, 120, 180, 240, 300, 360, Infinity] : [0, 1, 60, 120, 180, 240, Infinity];
  const label = (a: number, b: number) => (a === 0 ? 'none' : a === 1 ? 'under 1h' : b === Infinity ? `${a / 60}h+` : `${a / 60}–${b / 60}h`);
  return edges.slice(0, -1).map((a, i) => {
    const b = edges[i + 1]!;
    return { id: `f${i}`, label: label(a, b), count: values.filter((v) => v >= a && v < b).length };
  });
}
function taskBins(values: readonly number[]) {
  const max = Math.max(0, ...values);
  const top = Math.min(Math.max(4, max), 8);
  return Array.from({ length: top + 1 }, (_, i) => ({ id: `t${i}`, label: i === top ? `${i}+` : String(i), count: values.filter((v) => (i === top ? v >= i : v === i)).length }));
}

function SpreadPage({ ctx }: { ctx: PageCtx }) {
  const focus = ctx.byDay.map((d) => d.focusMin);
  const tasks = ctx.byDay.map((d) => d.taskCount);
  const typical = median(focus);
  return (
    <PosterPage
      id="spread"
      lead={(
        <Figures testId="analytics-spread-figures">
          <Figure testId="analytics-spread-typical" label="Typical focus" title="The middle day: half the days had more, half less" value={hm(typical)} color={HUE.focus} dim={typical === 0} />
          <Figure testId="analytics-spread-tasks" label="Typical tasks" value={median(tasks)} color={HUE.tasks} dim={median(tasks) === 0} />
          <Figure testId="analytics-spread-none" label="Days without focus" value={`${focus.filter((v) => v === 0).length} of ${focus.length}`} />
        </Figures>
      )}
      main={<Card ctx={ctx} id="insights.histogramFocus" role="main" title="How much you focus in a day"><Bins testId="analytics-focus-bins" bins={focusBins(focus)} color={HUE.focus} /></Card>}
      tiles={[
        <Card key="t" ctx={ctx} id="insights.histogramTasks" role="tile" title="How many tasks you finish in a day"><Bins testId="analytics-task-bins" bins={taskBins(tasks)} color={HUE.tasks} /></Card>,
      ]}
    />
  );
}

// ── Habits ─────────────────────────────────────────────────────────────────

function HabitsPage({ ctx }: { ctx: PageCtx }) {
  const { events, range, rangeDays, streaks, byDay } = ctx;
  const dates = byDay.map((d) => d.date);
  const per = new Map<string, { label: string; on: Set<string> }>();
  for (const e of events) {
    if (e.source !== 'habit' || e.date < range.start || e.date > range.end) continue;
    const id = String(e.metadata?.['habitId'] ?? 'habit');
    const cur = per.get(id) ?? { label: String(e.metadata?.['habitName'] ?? 'Habit'), on: new Set<string>() };
    cur.on.add(e.date);
    per.set(id, cur);
  }
  for (const h of ctx.habits) if (!per.has(h.id)) per.set(h.id, { label: h.label, on: new Set<string>() });
  const lines: HabitLine[] = [...per.entries()]
    .sort((a, b) => b[1].on.size - a[1].on.size)
    .map(([id, v]) => ({ id, label: v.label, color: ctx.habitHue(id), count: v.on.size, days: dates.map((d) => v.on.has(d)) }));
  const ranked = [...streaks.perHabit].sort((a, b) => b.streak - a.streak);
  const top = ranked[0];
  const unit = (n: number, u?: 'day' | 'week') => `${n} ${u === 'week' ? (n === 1 ? 'week' : 'weeks') : (n === 1 ? 'day' : 'days')}`;
  return (
    <PosterPage
      id="habits"
      lead={(
        <Figures testId="analytics-habits-figures">
          <Figure testId="analytics-habits-streak" label="Longest streak" title={top && top.streak > 0 ? `${top.label}, in a row` : 'No streak yet'} value={top && top.streak > 0 ? unit(top.streak, top.unit) : NONE} color={top && top.streak > 0 ? ctx.habitHue(top.habitId) : undefined} dim={!(top && top.streak > 0)} />
          <Figure testId="analytics-habits-checkins" label="Check-ins" value={ctx.tot.habitCheckins} color={HUE.habits} dim={ctx.tot.habitCheckins === 0} />
          <Figure testId="analytics-habits-ticked" label="Habits ticked" value={`${lines.filter((l) => l.count > 0).length} of ${lines.length}`} dim={lines.length === 0} />
        </Figures>
      )}
      main={<Card ctx={ctx} id="sources.list" role="main" title="Habit check-ins"><HabitDays testId="analytics-habit-checkins" habits={lines} rangeDays={rangeDays} /></Card>}
      tiles={streaks.perHabit.length === 0 ? [] : [
        <Card key="streaks" ctx={ctx} id="sources.streaks" role="tile" title="Habit streaks">
          <Rows testId="analytics-habit-streaks" rows={ranked.map((h) => ({ id: h.habitId, label: h.label, value: h.streak, display: `${unit(h.streak, h.unit)} in a row`, color: ctx.habitHue(h.habitId) }))} />
        </Card>,
      ]}
    />
  );
}

// ── All pages ──────────────────────────────────────────────────────────────

const RENDER: Record<PageId, (p: { ctx: PageCtx }) => JSX.Element> = {
  summary: SummaryPage,
  activity: ActivityPage,
  year: YearPage,
  hours: HoursPage,
  estimates: EstimatesPage,
  tags: TagsPage,
  log: LogPage,
  insights: InsightsPage,
  spread: SpreadPage,
  habits: HabitsPage,
};

export function AnalyticsPages({ pages, ctx }: { pages: readonly { id: PageId }[]; ctx: PageCtx }) {
  return (
    <>
      {pages.map((p) => {
        const Page = RENDER[p.id];
        return <Page key={p.id} ctx={ctx} />;
      })}
    </>
  );
}
