// Poster charts (Decision 72). Big, plain HTML charts that fill whatever box
// they get: columns, a day × hour grid, a year of days, bullet rows, bands
// and labelled rows. Every measure has its own hue, taken from the theme
// (analytics.css: --an-focus, --an-tasks, --an-habits, --an-sessions …), so a
// colour means the same thing on every page and follows every theme.

import { Children, type CSSProperties, type ReactNode } from 'react';
import { PagedView } from '../../ui/PagedView';
import type { AnalyticsMetric } from './types';
import type { DayBucket } from '../../../analytics/types';
import { useElementSize } from '../../../analytics/useElementSize';
import './analytics.css';

export const HUE = {
  focus: 'var(--an-focus)',
  tasks: 'var(--an-tasks)',
  habits: 'var(--an-habits)',
  sessions: 'var(--an-sessions)',
  plan: 'var(--an-plan)',
  over: 'var(--an-over)',
  rest: 'var(--an-break)',
  quiet: 'var(--an-quiet)',
} as const;

export const METRIC_HUE: Record<AnalyticsMetric, string> = {
  taskCount: HUE.tasks,
  habitCount: HUE.habits,
  focusMin: HUE.focus,
  sessions: HUE.sessions,
};

/** The softer step of a hue: every bar but the one that matters. */
export const soft = (c: string, pct = 58): string => `color-mix(in srgb, ${c} ${pct}%, transparent)`;

export function hm(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? `${h}h` : `${h}h ${String(r).padStart(2, '0')}m`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortDate = (ymd: string): string => `${MONTHS[Number(ymd.slice(5, 7)) - 1] ?? ''} ${Number(ymd.slice(8, 10))}`;
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function Empty({ children = 'Nothing in this period yet' }: { children?: ReactNode | undefined }) {
  return <p className="an-empty">{children}</p>;
}

/** A list with nothing in it yet keeps its shape: a few empty rows. */
function GhostRows({ className, testId, count = 3 }: { className: string; testId?: string | undefined; count?: number }) {
  return (
    <ul className={`${className} an-ghost`} data-testid={testId} data-none="" aria-label="No data yet">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} aria-hidden="true"><span className="an-ghost__label" /><span className="an-ghost__track" /></li>
      ))}
    </ul>
  );
}

/** A small visual key for a chart's title row: a swatch and a word each. */
export function Key({ items }: { items: ReadonlyArray<{ label: string; color: string; kind?: 'fill' | 'outline' | 'tick' }> }) {
  return (
    <span className="an-key" aria-label={items.map((i) => i.label).join(', ')}>
      {items.map((i) => (
        <span key={i.label} className="an-key__item"><i data-kind={i.kind ?? 'fill'} style={{ ['--c' as string]: i.color } as CSSProperties} />{i.label}</span>
      ))}
    </span>
  );
}

/** Less → more, for a grid whose colour strength is the amount. */
export function Scale({ color }: { color: string }) {
  return (
    <span className="an-key" aria-label="Lighter is less, stronger is more">
      <span className="an-key__item">Less</span>
      {[18, 45, 72, 100].map((p) => <i key={p} className="an-key__step" style={{ background: `color-mix(in srgb, ${color} ${p}%, transparent)` }} />)}
      <span className="an-key__item">More</span>
    </span>
  );
}

/**
 * A list that fills its box with its rows spread out; when the rows would not
 * fit, it flips in pages of whole rows instead (wheel or the ‹ ● › pager), so
 * every item stays on screen and readable — never "+N more" (F9, F18).
 */
function Listing({ count, rowH, className, testId, style, children }: { count: number; rowH: (width: number) => number; className: string; testId?: string | undefined; style?: CSSProperties | undefined; children: ReactNode }) {
  const [ref, size] = useElementSize<HTMLDivElement>();
  const fits = size.height === 0 || count * rowH(size.width) <= size.height;
  return (
    <div ref={ref} className="an-listing">
      {fits ? (
        <ul className={className} data-testid={testId} style={style}>{children}</ul>
      ) : (
        <PagedView itemSelector="li" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
          <ul className={className} data-testid={testId} data-paged="" style={style}>{children}</ul>
        </PagedView>
      )}
    </div>
  );
}

// ── Stats ──────────────────────────────────────────────────────────────────

/**
 * One stat in a page's top row (layout rules F22): its label on top, the
 * number under it. Every stat on every page has this one shape and size, so
 * the top row reads as one row of equals, never a big number beside a gap.
 * The colour of the measure is a dot before the label, never the number.
 */
export function Figure({ value, label, color, testId, title, dim }: { value: ReactNode; label: ReactNode; color?: string | undefined; testId?: string | undefined; title?: string | undefined; dim?: boolean | undefined }) {
  return (
    <div className="an-figure" data-testid={testId} title={title} data-dim={dim || undefined}>
      <span className="an-figure__label">{color ? <i className="an-dot" style={{ background: color }} aria-hidden="true" /> : null}<span>{label}</span></span>
      <span className="an-figure__value">{value}</span>
    </div>
  );
}

/** Stats side by side in equal cells with a rule between them: every number starts at its cell's left edge. */
export function Figures({ children, testId }: { children: ReactNode; testId?: string | undefined }) {
  const n = Children.toArray(children).filter(Boolean).length;
  return <div className="an-figures" data-testid={testId} data-n={n} style={{ ['--n' as string]: n } as CSSProperties}>{children}</div>;
}

// ── Columns ────────────────────────────────────────────────────────────────

interface ColumnsProps {
  values: readonly number[];
  color: string;
  /** Columns drawn in the full hue; the rest take the softer step. Default: the largest. */
  strong?: readonly number[] | undefined;
  /** A label under every column (weekdays), or under some (dates). */
  labels?: readonly (string | null)[] | undefined;
  /** The value written over each column. */
  showValues?: boolean | undefined;
  fmt?: ((n: number) => string) | undefined;
  /** Round gridlines with a scale at the left (minutes as hours). */
  grid?: 'minutes' | 'count' | undefined;
  /** A dashed line at this value, with its words. */
  avg?: { value: number; label: string } | undefined;
  /** Hover text per column. */
  titles?: readonly string[] | undefined;
  testId?: string | undefined;
  gap?: number | undefined;
  ariaLabel?: string | undefined;
}

function niceTop(max: number, minutes: boolean): { top: number; step: number } {
  if (minutes) {
    const hours = Math.max(1, Math.ceil(max / 60));
    const stepH = hours <= 6 ? 1 : hours <= 12 ? 2 : hours <= 24 ? 4 : Math.ceil(hours / 6);
    const topH = Math.ceil(hours / stepH) * stepH;
    return { top: topH * 60, step: stepH * 60 };
  }
  const top = Math.max(1, max);
  const step = top <= 5 ? 1 : top <= 10 ? 2 : top <= 25 ? 5 : Math.ceil(top / 5 / 5) * 5;
  return { top: Math.ceil(top / step) * step, step };
}

export function Columns({ values, color, strong, labels, showValues, fmt = (n) => String(Math.round(n)), grid, avg, titles, testId, gap, ariaLabel }: ColumnsProps) {
  const max = Math.max(0, ...values);
  // No data: the chart keeps its frame (scale, gridlines, dates, a stub a column).
  const none = max <= 0;
  const scale = grid ? niceTop(none ? (grid === 'minutes' ? 240 : 4) : Math.max(max, avg?.value ?? 0), grid === 'minutes') : { top: Math.max(1, max), step: 0 };
  const top = scale.top;
  const big = none ? [] : strong ?? [values.indexOf(max)];
  const lines: number[] = [];
  if (grid && scale.step > 0) for (let v = scale.step; v <= top + 0.5; v += scale.step) lines.push(v);
  const g = gap ?? (values.length > 40 ? 1 : values.length > 20 ? 4 : 6);
  return (
    <div className="an-cols" data-testid={testId} role="img" data-none={none || undefined} aria-label={none ? 'No data yet' : ariaLabel ?? `Highest ${fmt(max)}`}>
      {grid && (
        <div className="an-cols__scale" aria-hidden="true">
          {lines.slice().reverse().map((v) => <span key={v} style={{ bottom: `${(v / top) * 100}%` }}>{grid === 'minutes' ? `${Math.round(v / 60)}h` : v}</span>)}
        </div>
      )}
      <div className="an-cols__body">
        <div className="an-cols__plot">
          {lines.map((v) => <i key={v} className="an-cols__grid" style={{ bottom: `${(v / top) * 100}%` }} />)}
          {avg && avg.value > 0 && avg.value / top >= 0.06 && (
            <i className="an-cols__avg" style={{ bottom: `${Math.min(100, (avg.value / top) * 100)}%` }} title={avg.label} />
          )}
          <div className="an-cols__bars" style={{ gap: g }}>
            {values.map((v, i) => (
              <div key={i} className="an-cols__col" title={titles?.[i]}>
                {showValues && <span className="an-cols__value" data-strong={big.includes(i) || undefined}>{v > 0 ? fmt(v) : ''}</span>}
                <span
                  className="an-cols__bar"
                  style={{ height: v > 0 ? `${Math.max(2, (v / top) * 100)}%` : 0, background: big.includes(i) ? color : soft(color) }}
                />
              </div>
            ))}
          </div>
        </div>
        {labels && (
          <div className="an-cols__labels" style={{ gap: g }} aria-hidden="true">
            {labels.map((l, i) => <span key={i} data-strong={(l && big.includes(i)) || undefined}>{l ?? ''}</span>)}
          </div>
        )}
      </div>
    </div>
  );
}

/** Dates under a run of days: the first, a few between, and "Today". */
export function dayLabels(dates: readonly string[]): (string | null)[] {
  const n = dates.length;
  const every = n <= 8 ? 1 : n <= 31 ? 7 : n <= 92 ? 14 : 61;
  return dates.map((d, i) => (i === n - 1 ? 'Today' : (n - 1 - i) % every === 0 && n - 1 - i >= every * 0.6 ? shortDate(d) : null));
}

// ── Day × hour ─────────────────────────────────────────────────────────────

export function HourGrid({ matrix, color, best, testId }: { matrix: readonly (readonly number[])[]; color: string; best: { dow: number; hour: number } | null; testId?: string | undefined }) {
  const [ref, size] = useElementSize<HTMLDivElement>();
  let peak = 0;
  for (const r of matrix) for (const v of r) peak = Math.max(peak, v);
  peak = Math.max(peak, 1);
  // Square cells as wide as the box allows: 24 columns after the weekday names, 7 rows above the hours.
  const GAP = 3;
  const NAME = 36;
  const AXIS = 20;
  // The grid is as tall as its squares need; the page gives the rest of the height to the charts under it.
  const cell = Math.max(6, Math.min(32, Math.floor((size.width - NAME - 24 * GAP) / 24)));
  return (
    <div ref={ref} className="an-hgrid-box">
      {size.width > 0 && (
        <div
          className="an-hgrid"
          data-testid={testId}
          style={{ gridTemplateColumns: `${NAME}px repeat(24, ${cell}px)`, gridTemplateRows: `repeat(7, ${cell}px) ${AXIS - GAP}px`, gap: GAP }}
        >
          {matrix.map((row, d) => [
            <span key={`n${d}`} className="an-hgrid__day" style={{ gridRow: d + 1, gridColumn: 1 }} data-strong={best?.dow === d || undefined}>{WEEKDAYS[d]}</span>,
            ...row.map((v, h) => (
              <span
                key={`${d}-${h}`}
                className="an-hgrid__cell"
                title={`${WEEKDAYS[d]} ${String(h).padStart(2, '0')}:00`}
                data-best={best && best.dow === d && best.hour === h ? 'true' : undefined}
                style={{ gridRow: d + 1, gridColumn: h + 2, background: v > 0 ? `color-mix(in srgb, ${color} ${Math.round(22 + (v / peak) * 78)}%, transparent)` : 'var(--an-track)' }}
              />
            )),
          ])}
          {[0, 6, 12, 18].map((h) => (
            <span key={`t${h}`} className="an-hgrid__tick" style={{ gridRow: 8, gridColumn: `${h + 2} / span 6` }}>{`${String(h).padStart(2, '0')}:00`}</span>
          ))}
        </div>
      )}
    </div>
  );
}

// ── A year of days ─────────────────────────────────────────────────────────

const METRIC_OF: Record<AnalyticsMetric, (d: DayBucket) => number> = {
  taskCount: (d) => d.taskCount,
  habitCount: (d) => d.habitCount,
  focusMin: (d) => d.focusMin,
  sessions: (d) => d.sessions,
};
export const metricValue = (d: DayBucket, m: AnalyticsMetric): number => METRIC_OF[m](d);

function level(v: number, peak: number): number {
  if (v <= 0 || peak <= 0) return 0;
  return Math.max(1, Math.min(4, Math.ceil((v / peak) * 4)));
}
const LEVEL_PCT = [0, 28, 50, 74, 100];

/** Every day of the last year as a square: a column a week (wide), or a small calendar a month (narrow). */
/** Months as small calendars give bigger squares than week columns only in a narrow, tall box. */
export function yearLayout(width: number, height: number, months = 13): 'weeks' | 'months' {
  const weekCell = Math.min((width - 52 * 3) / 53, (height - 22 - 6 * 3) / 7);
  let monthCell = 0;
  for (let c = 2; c <= 6; c++) {
    const rows = Math.ceil(months / c);
    const mw = (width - (c - 1) * 10) / c;
    const cell = Math.min((mw - 12) / 7, (height - rows * 18 - (rows - 1) * 10) / (rows * 6) - 2);
    monthCell = Math.max(monthCell, cell);
  }
  return monthCell > weekCell * 1.15 ? 'months' : 'weeks';
}

export function YearDays({ days, metric, color, compact, testId }: { days: readonly DayBucket[]; metric: AnalyticsMetric; color: string; compact: boolean; testId?: string | undefined }) {
  const vals = days.map((d) => metricValue(d, metric));
  const peak = Math.max(0, ...vals);
  const fill = (v: number) => (v > 0 ? `color-mix(in srgb, ${color} ${LEVEL_PCT[level(v, peak)]}%, transparent)` : 'var(--an-track)');
  const fmt = metric === 'focusMin' ? hm : (n: number) => String(n);
  if (days.length === 0) return <Empty />;
  if (compact) {
    // Every month of the range, oldest first, each a little calendar (Mon first).
    const byMonth = new Map<string, DayBucket[]>();
    for (const d of days) {
      const k = d.date.slice(0, 7);
      const list = byMonth.get(k) ?? [];
      list.push(d);
      byMonth.set(k, list);
    }
    const months = [...byMonth.entries()];
    return (
      <div className="an-months" data-testid={testId}>
        {months.map(([key, list]) => {
          // Squares sit under their weekday: pad from the 1st of the month.
          const first = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1);
          const lead = (first.getDay() + 6) % 7;
          const total = list.reduce((a, d) => a + metricValue(d, metric), 0);
          return (
            <div key={key} className="an-months__m">
              <div className="an-months__head"><b>{MONTHS[Number(key.slice(5, 7)) - 1]}</b><span>{total > 0 ? fmt(total) : ''}</span></div>
              <div className="an-months__days">
                {Array.from({ length: Number(list[0]!.date.slice(8, 10)) - 1 + lead }, (_, i) => <i key={`p${i}`} style={{ background: 'transparent' }} />)}
                {list.map((d) => <i key={d.date} title={`${shortDate(d.date)} · ${fmt(metricValue(d, metric))}`} style={{ background: fill(metricValue(d, metric)) }} />)}
              </div>
            </div>
          );
        })}
      </div>
    );
  }
  // Weeks as columns, Monday on top.
  const first = new Date(`${days[0]!.date}T12:00:00`);
  const lead = (first.getDay() + 6) % 7;
  const cells: Array<DayBucket | null> = [...Array.from({ length: lead }, () => null), ...days];
  const weeks: Array<Array<DayBucket | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const monthMarks = weeks.map((w, i) => {
    const d = w.find((x): x is DayBucket => x !== null);
    if (!d) return null;
    const prev = i > 0 ? weeks[i - 1]!.find((x): x is DayBucket => x !== null) : undefined;
    // A month that starts in the last two columns has no room for its name.
    if (i > weeks.length - 3) return null;
    return !prev || prev.date.slice(5, 7) !== d.date.slice(5, 7) ? MONTHS[Number(d.date.slice(5, 7)) - 1] ?? null : null;
  });
  return (
    <div className="an-year" data-testid={testId}>
      <div className="an-year__grid" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
        {weeks.map((w, i) => (
          <div key={i} className="an-year__week">
            {Array.from({ length: 7 }, (_, k) => {
              const d = w[k];
              return d ? <i key={k} title={`${shortDate(d.date)} · ${fmt(metricValue(d, metric))}`} style={{ background: fill(metricValue(d, metric)) }} /> : <i key={k} style={{ background: 'transparent' }} />;
            })}
          </div>
        ))}
      </div>
      <div className="an-year__months" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }} aria-hidden="true">
        {monthMarks.map((m, i) => <span key={i}>{m ?? ''}</span>)}
      </div>
    </div>
  );
}

// ── Rows ───────────────────────────────────────────────────────────────────

export interface RowItem { id: string; label: string; value: number; display: string; color?: string | undefined; note?: string | undefined }

/** Labelled bars, one a row, each in its own hue when it has one. They fill the box; past one column they flow into a second. */
export function Rows({ rows, color = HUE.focus, testId, share = false }: { rows: readonly RowItem[]; color?: string | undefined; testId?: string | undefined; share?: boolean | undefined }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const total = rows.reduce((a, r) => a + r.value, 0);
  // Known rows at zero still show (with empty bars); no rows at all keep the list's shape.
  if (rows.length === 0) return <GhostRows className="an-rows" testId={testId} />;
  return (
    <Listing className="an-rows" testId={testId} count={rows.length} rowH={(w) => (w >= 300 ? 22 : 34)}>
      {rows.map((r) => (
        <li key={r.id} title={r.note}>
          <span className="an-rows__label">{r.label}</span>
          <span className="an-rows__value">{r.display}{share && total > 0 && <span className="an-rows__share"> · {Math.round((r.value / total) * 100)}%</span>}</span>
          <span className="an-rows__track" aria-hidden="true"><i style={{ width: r.value > 0 ? `${Math.max(2, (r.value / max) * 100)}%` : 0, background: r.color ?? color }} /></span>
        </li>
      ))}
    </Listing>
  );
}

/** Parts of one whole as a single band, with a key under it. */
export function Band({ parts, testId, fmt = (n: number) => String(n), legend = true }: { parts: ReadonlyArray<{ id: string; label: string; value: number; color: string }>; testId?: string | undefined; fmt?: ((n: number) => string) | undefined; legend?: boolean | undefined }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  // No data: an empty bar, and the key with every part at zero.
  const shown = total > 0 ? parts.filter((p) => p.value > 0) : parts;
  return (
    <div className="an-band" data-testid={testId}>
      <div className="an-band__bar" role="img" aria-label={total > 0 ? shown.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(', ') : 'No data yet'}>
        {total > 0 ? shown.map((p) => <i key={p.id} title={`${p.label} · ${fmt(p.value)}`} style={{ flexGrow: p.value, background: p.color }} />) : <i style={{ flexGrow: 1, background: 'var(--an-track)' }} />}
      </div>
      {legend && (
        <ul className="an-band__key">
          {shown.map((p) => (
            <li key={p.id}><i style={{ background: p.color }} /><span className="an-band__name">{p.label}</span><b>{fmt(p.value)}</b><span className="an-band__pct">{total > 0 ? Math.round((p.value / total) * 100) : 0}%</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Planned and spent ──────────────────────────────────────────────────────

export interface BulletRow { id: string; label: string; plan: number; spent: number; note?: string | undefined }

/** Each task: an outline as long as the plan, a fill as long as the time spent; the part over plan in the warning hue. */
export function Bullets({ rows, testId }: { rows: readonly BulletRow[]; testId?: string | undefined }) {
  if (rows.length === 0) return <GhostRows className="an-bullets" testId={testId} count={4} />;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.plan, r.spent)));
  return (
    <Listing className="an-bullets" testId={testId} count={rows.length} rowH={() => 22}>
      {rows.map((r) => {
        const over = r.plan > 0 && r.spent > r.plan;
        const within = Math.min(r.spent, r.plan > 0 ? r.plan : r.spent);
        return (
          <li key={r.id} title={r.note ?? `${r.label}: planned ${hm(r.plan)}, spent ${hm(r.spent)}`}>
            <span className="an-bullets__label">{r.label}</span>
            <span className="an-bullets__track">
              {r.plan > 0 && <i className="an-bullets__plan" style={{ width: `${(r.plan / max) * 100}%` }} />}
              <i className="an-bullets__fill" style={{ width: `${(within / max) * 100}%` }} />
              {over && <i className="an-bullets__over" style={{ left: `${(r.plan / max) * 100}%`, width: `${((r.spent - r.plan) / max) * 100}%` }} />}
            </span>
            <span className="an-bullets__value" data-over={over || undefined}>{hm(r.spent)}<span className="an-bullets__of"> / {r.plan > 0 ? hm(r.plan) : '–'}</span></span>
          </li>
        );
      })}
    </Listing>
  );
}

/** The first date and "Today" under a run of days: for small charts with no room for more. */
export function endLabels(dates: readonly string[]): (string | null)[] {
  return dates.map((d, i) => (i === dates.length - 1 ? 'Today' : i === 0 ? shortDate(d) : null));
}

/**
 * Each day as one column: the planned time as a pale column, the time worked
 * over it in the focus hue, and any time past the plan on top in the warning
 * hue. Every column is full width, so it reads even with thirty of them.
 */
export function PlanColumns({ days, testId }: { days: ReadonlyArray<{ date: string; plannedMin: number; workedMin: number }>; testId?: string | undefined }) {
  const max = Math.max(1, ...days.map((d) => Math.max(d.plannedMin, d.workedMin)));
  const g = days.length > 40 ? 1 : days.length > 20 ? 2 : 4;
  const pct = (m: number) => `${(m / max) * 100}%`;
  return (
    <div className="an-cols" data-testid={testId} role="img" aria-label="Planned and worked each day">
      <div className="an-cols__body">
        <div className="an-cols__plot">
          <div className="an-cols__bars" style={{ gap: g }}>
            {days.map((d) => {
              const within = d.plannedMin > 0 ? Math.min(d.workedMin, d.plannedMin) : d.workedMin;
              const over = d.plannedMin > 0 && d.workedMin > d.plannedMin ? d.workedMin - d.plannedMin : 0;
              return (
                <div key={d.date} className="an-plancol" title={`${shortDate(d.date)} · planned ${hm(d.plannedMin)}, worked ${hm(d.workedMin)}`}>
                  {d.plannedMin > 0 && <i className="an-plancol__plan" style={{ height: pct(d.plannedMin) }} />}
                  {within > 0 && <i className="an-plancol__work" style={{ height: pct(within) }} />}
                  {over > 0 && <i className="an-plancol__over" style={{ bottom: pct(d.plannedMin), height: pct(over) }} />}
                </div>
              );
            })}
          </div>
        </div>
        <div className="an-cols__labels" style={{ gap: g }} aria-hidden="true">
          {endLabels(days.map((d) => d.date)).map((l, i) => <span key={i}>{l ?? ''}</span>)}
        </div>
      </div>
    </div>
  );
}

/** Each day's total, cut by tag in the tags' own colours. */
export function StackColumns({ days, tags, testId }: { days: ReadonlyArray<{ date: string; minutes: Record<string, number> }>; tags: ReadonlyArray<{ id: string; label: string; color: string }>; testId?: string | undefined }) {
  const totals = days.map((d) => tags.reduce((a, t) => a + (d.minutes[t.id] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const g = days.length > 40 ? 1 : days.length > 20 ? 2 : 4;
  return (
    <div className="an-cols" data-testid={testId} role="img" aria-label="Each day by tag">
      <div className="an-cols__body">
        <div className="an-cols__plot">
          <div className="an-cols__bars" style={{ gap: g }}>
            {days.map((d, i) => (
              <div key={d.date} className="an-stack__day" title={`${shortDate(d.date)} · ${hm(totals[i] ?? 0)}`}>
                <div className="an-stack__col" style={{ height: `${((totals[i] ?? 0) / max) * 100}%` }}>
                  {tags.map((t) => {
                    const v = d.minutes[t.id] ?? 0;
                    return v > 0 ? <i key={t.id} style={{ flexGrow: v, background: t.color }} /> : null;
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="an-cols__labels" style={{ gap: g }} aria-hidden="true">
          {endLabels(days.map((d) => d.date)).map((l, i) => <span key={i}>{l ?? ''}</span>)}
        </div>
      </div>
    </div>
  );
}

// ── This period against the one before ─────────────────────────────────────

export interface CompareItem { key: string; label: string; now: number; before: number | undefined; fmt: (n: number) => string; color: string }

/** One row a measure: a bar for now, a tick where the period before ended, the change in its own unit. */
export function CompareBars({ items, testId }: { items: readonly CompareItem[]; testId?: string | undefined }) {
  return (
    <Listing className="an-cmp" testId={testId} count={items.length} rowH={(w) => (w >= 360 ? 26 : 44)}>
      {items.map((it) => {
        const max = Math.max(1, it.now, it.before ?? 0);
        const diff = it.before === undefined ? null : it.now - it.before;
        const trend = diff === null || diff === 0 ? 'flat' : diff > 0 ? 'up' : 'down';
        return (
          <li key={it.key} title={it.before === undefined ? `${it.label}: nothing before` : `${it.label}: was ${it.fmt(it.before)}`}>
            <span className="an-cmp__label">{it.label}</span>
            <b className="an-cmp__now">{it.fmt(it.now)}</b>
            <span className="an-cmp__diff" data-trend={trend}>{diff === null ? 'new' : diff === 0 ? '±0' : `${diff > 0 ? '+' : '−'}${it.fmt(Math.abs(diff))}`}</span>
            <span className="an-cmp__track" aria-hidden="true">
              <i className="an-cmp__fill" style={{ width: `${(it.now / max) * 100}%`, background: it.color }} />
              {it.before !== undefined && <i className="an-cmp__was" style={{ left: `${(it.before / max) * 100}%` }} />}
            </span>
          </li>
        );
      })}
    </Listing>
  );
}

// ── Habits ─────────────────────────────────────────────────────────────────

export interface HabitLine { id: string; label: string; color: string; count: number; days: readonly boolean[]; streak?: string | undefined }

/** One row a habit: a square a day in its own colour (a bar instead when the range is long), the count at the end. */
export function HabitDays({ habits, rangeDays, testId }: { habits: readonly HabitLine[]; rangeDays: number; testId?: string | undefined }) {
  if (habits.length === 0) return <Empty>Add a habit in Habits and its days show here</Empty>;
  const asDays = rangeDays <= 92;
  const max = Math.max(1, ...habits.map((h) => h.count));
  return (
    <Listing className="an-habits" testId={testId} count={habits.length} rowH={() => 20}>
      {habits.map((h) => (
        <li key={h.id} data-hue={h.color}>
          <span className="an-habits__name">{h.label}</span>
          {asDays ? (
            <span className="an-habits__days" aria-label={`${h.count} of ${rangeDays} days`}>
              {h.days.map((on, i) => <i key={i} style={{ background: on ? h.color : 'var(--an-track)' }} />)}
            </span>
          ) : (
            <span className="an-habits__bar" aria-hidden="true"><i style={{ width: `${Math.max(2, (h.count / max) * 100)}%`, background: h.color }} /></span>
          )}
          <span className="an-habits__count">{h.count}<span className="an-habits__of"> of {rangeDays}</span></span>
        </li>
      ))}
    </Listing>
  );
}

/** Columns with a square per item, for counts of days (Day to day). */
export function Bins({ bins, color, testId }: { bins: ReadonlyArray<{ id: string; label: string; count: number }>; color: string; testId?: string | undefined }) {
  const max = Math.max(0, ...bins.map((b) => b.count));
  const top = max > 0 ? bins.findIndex((b) => b.count === max) : -1;
  return (
    <Columns
      testId={testId}
      values={bins.map((b) => b.count)}
      labels={bins.map((b) => b.label)}
      strong={top >= 0 ? [top] : []}
      color={color}
      showValues
      fmt={(n) => `${n} ${n === 1 ? 'day' : 'days'}`}
      gap={10}
      ariaLabel={top >= 0 ? `Most days: ${bins[top]?.label ?? ''}` : 'No days yet'}
    />
  );
}
