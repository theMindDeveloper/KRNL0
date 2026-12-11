// The Health window's charts (health-biometrics F30-F33, draft approved
// 2026-12-11): effort is one hue in four steps (calm, steady, high, very high),
// kinds of work keep their tag colours, every mark answers the pointer with
// words, never bpm. Drawn from the window's own measured size.

import { useState, type ReactNode } from 'react';
import { useElementSize } from '../../../analytics/useElementSize';
import { effortOf, hhmm, type BestHours, type HourEffort, type SessionRow, type SleepBucket } from '../../../../shared/health/meaning';

const STEP = ['var(--hw-e0)', 'var(--hw-e1)', 'var(--hw-e2)', 'var(--hw-e3)'];
export const stepOf = (load: number): string => STEP[load < 25 ? 0 : load < 50 ? 1 : load < 75 ? 2 : 3]!;
export const TAG_COLORS: Record<string, string> = { study: 'var(--hw-t-study)', writing: 'var(--hw-t-writing)', code: 'var(--hw-t-code)', reading: 'var(--hw-t-reading)' };
export const tagColor = (tag: string | null): string => (tag && TAG_COLORS[tag]) || 'var(--ink-3)';

/** A tooltip inside a chart panel: words, placed at the pointer. */
function useTip(): [ReactNode, (e: React.PointerEvent, html: ReactNode) => void, () => void] {
  const [tip, setTip] = useState<{ x: number; y: number; body: ReactNode } | null>(null);
  const show = (e: React.PointerEvent, body: ReactNode): void => {
    const box = (e.currentTarget as Element).closest('.hw-plot')?.getBoundingClientRect();
    if (box) setTip({ x: e.clientX - box.left, y: e.clientY - box.top, body });
  };
  const node = tip ? <div className="hw-tip" style={{ left: tip.x, top: tip.y }}>{tip.body}</div> : null;
  return [node, show, () => setTip(null)];
}

/** The legend for effort: one ramp, its two ends named. */
export function EffortLegend(): JSX.Element {
  return <span className="hw-ramp" title="Effort: calm, steady, high, very high">calm{STEP.map((c) => <i key={c} style={{ background: c }} />)}very high</span>;
}

const DAY_FROM = 7 * 60;
const DAY_TO = 20 * 60;
const textW = (s: string, px = 6.6): number => Math.ceil(s.length * px);

/** Today (F30): one row per session on the day's time axis; its strip shows how its effort built up. */
export function DayPlot({ rows, best, nowMin, onOpen }: { rows: SessionRow[]; best: BestHours | null; nowMin: number | null; onOpen: (id: string) => void }): JSX.Element {
  const [ref, size] = useElementSize<HTMLDivElement>();
  const [tipNode, showTip, hideTip] = useTip();
  const from = Math.min(DAY_FROM, best?.from ?? DAY_FROM, ...rows.map((r) => Math.floor(r.from / 60) * 60));
  const to = Math.min(24 * 60, Math.max(DAY_TO, best?.to ?? 0, ...rows.map((r) => Math.ceil(r.to / 60) * 60), nowMin !== null && nowMin > DAY_FROM ? Math.ceil((nowMin + 30) / 60) * 60 : 0));
  const pct = (m: number): number => ((Math.min(to, Math.max(from, m)) - from) / (to - from)) * 100;
  const plotH = Math.max(0, size.height - 22);
  const rowH = rows.length ? Math.min(96, plotH / rows.length) : 0;
  const mode = rowH >= 50 ? 'full' : rowH >= 32 ? 'compact' : 'line';
  const stepH = size.width < 420 ? 3 : 2;
  const ticks: number[] = [];
  for (let h = from / 60; h <= to / 60; h += stepH) ticks.push(h);
  return (
    <div className="hw-plot hw-dayplot" ref={ref} data-mode={mode}>
      {best && <div className="hw-best" style={{ left: `${pct(best.from)}%`, width: `${pct(best.to) - pct(best.from)}%` }}><span>your best hours</span></div>}
      {ticks.map((h) => <span key={h} className="hw-tick" style={{ left: `${pct(h * 60)}%` }} data-end={h === to / 60 ? '' : undefined} data-start={h === from / 60 ? '' : undefined}>{String(h % 24).padStart(2, '0')}:00</span>)}
      {nowMin !== null && nowMin >= from && nowMin <= to && <div className="hw-nowline" style={{ left: `${pct(nowMin)}%` }}><span>now</span></div>}
      <div className="hw-rows" style={{ gridTemplateRows: `repeat(${Math.max(1, rows.length)}, ${rowH}px)` }}>
        {rows.length === 0 && <p className="hw-empty">No work sessions this day. Sessions you record with the timer show here with how hard they were on you.</p>}
        {rows.map((r) => {
          const left = pct(r.from), width = Math.max(0.8, pct(r.to) - left);
          const caption = `${hhmm(r.from)}–${hhmm(r.to)} · ${r.story}`;
          // labels stay inside the plot: they start at the session, or end at the right edge
          const name = { ['--x' as string]: `${left}%`, ['--w' as string]: `${width}%`, ['--tw' as string]: `${Math.max(textW(r.name, 7.2) + 14, mode === 'full' ? textW(caption) : 0)}px` };
          const strip = (
            <span className="hw-strip" style={{ left: `${left}%`, width: `${width}%` }}>
              {r.efforts.map((v, i) => <i key={i} style={{ background: v === null ? 'var(--paper-3)' : stepOf(v) }} />)}
            </span>
          );
          return (
            <button key={r.id} type="button" className="hw-row nodrag" onClick={(e) => { e.stopPropagation(); onOpen(r.id); }} onMouseDown={(e) => e.stopPropagation()}
              onPointerMove={(e) => showTip(e, <><b>{r.name}</b>, {hhmm(r.from)} to {hhmm(r.to)}<br />{r.story}</>)} onPointerLeave={hideTip}
              aria-label={`${r.name}, ${hhmm(r.from)} to ${hhmm(r.to)}, ${r.story}`}>
              <span className="hw-rname" style={name}><i style={{ background: tagColor(r.tag) }} />{r.name}</span>
              {strip}
              {mode === 'full' && <span className="hw-rstory" style={name}>{caption}</span>}
            </button>
          );
        })}
      </div>
      {tipNode}
    </div>
  );
}

/** Bars with a 4 px rounded top, square on the baseline. */
const bar = (x: number, y: number, w: number, h: number): string => {
  const r = Math.min(4, w / 2, h);
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
};

/** Patterns (F31): effort while working, by hour of the day; the best window bracketed. */
export function HoursChart({ hours, best }: { hours: HourEffort[]; best: BestHours | null }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  const [tipNode, showTip, hideTip] = useTip();
  const L = 8, R = 8, T = 16, B = 18, n = hours.length, bw = (W - L - R) / Math.max(1, n);
  const y = (v: number): number => T + (1 - v / 100) * (H - T - B);
  const first = hours[0]?.hour ?? 6;
  return (
    <div className="hw-plot" ref={ref}>
      {W > 0 && H > 30 && (
        <svg width={W} height={H} role="img" aria-label="Effort while working, by hour of the day">
          {best && <rect x={L + (best.from / 60 - first) * bw} y={2} width={((best.to - best.from) / 60) * bw} height={H - B} rx={6} className="hw-bestrect" />}
          {best && <text x={L + ((best.from + best.to) / 120 - first) * bw} y={12} textAnchor="middle" className="hw-besttext">best</text>}
          {hours.map((h, i) => {
            const cx = L + i * bw;
            return (
              <g key={h.hour} onPointerMove={(e) => showTip(e, h.load === null ? <>{hhmm(h.hour * 60)}: too little work to tell</> : <><b>{hhmm(h.hour * 60)}</b>, effort {effortOf(h.load)}</>)} onPointerLeave={hideTip}>
                {h.load === null
                  ? <rect x={cx + bw * 0.2} y={H - B - 2} width={bw * 0.6} height={2} rx={1} className="hw-none" />
                  : <path d={bar(cx + bw * 0.18, y(h.load), bw * 0.64, H - B - y(h.load))} fill={stepOf(h.load)} />}
                <rect x={cx} y={0} width={bw} height={H - B} fill="transparent" />
                {h.hour % 3 === 0 && <text x={cx + bw / 2} y={H - 4} textAnchor="middle" className="hw-ax">{String(h.hour).padStart(2, '0')}</text>}
              </g>
            );
          })}
        </svg>
      )}
      {tipNode}
    </div>
  );
}

/** Patterns (F32): effort by minutes into a session; where to take a break. */
export function ThroughChart({ through, breakAfter }: { through: Array<number | null>; breakAfter: number | null }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  const [tipNode, showTip, hideTip] = useTip();
  const L = 10, R = 12, T = 20, B = 18;
  const x = (m: number): number => L + (m / 120) * (W - L - R);
  const top = Math.max(60, ...through.filter((v): v is number => v !== null).map((v) => v + 10));
  const y = (v: number): number => T + (1 - v / top) * (H - T - B);
  const pts = through.map((v, i) => (v === null ? null : [x(i * 10), y(v)] as const)).filter((p): p is readonly [number, number] => p !== null);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  return (
    <div className="hw-plot" ref={ref}>
      {W > 0 && H > 30 && (
        <svg width={W} height={H} role="img" aria-label="Effort by minutes into a session">
          {pts.length > 1 && <path d={`${line}L${pts[pts.length - 1]![0]} ${y(0)}L${pts[0]![0]} ${y(0)}Z`} className="hw-area" />}
          {pts.length > 1 && <path d={line} className="hw-line2" />}
          {breakAfter !== null && breakAfter <= 120 && <>
            <line x1={x(breakAfter)} x2={x(breakAfter)} y1={T - 8} y2={H - B} className="hw-breakline" />
            <text x={x(breakAfter) + (x(breakAfter) > W - 90 ? -6 : 6)} y={T - 8} textAnchor={x(breakAfter) > W - 90 ? 'end' : 'start'} className="hw-lab">break here</text>
          </>}
          {[0, 30, 60, 90, 120].map((m) => <text key={m} x={x(m)} y={H - 4} textAnchor={m === 0 ? 'start' : m === 120 ? 'end' : 'middle'} className="hw-ax">{m}</text>)}
          {through.map((v, i) => <rect key={i} x={x(i * 10) - (W - L - R) / 24} y={0} width={(W - L - R) / 12} height={H - B} fill="transparent"
            onPointerMove={(e) => showTip(e, v === null ? <>{i * 10} min in: too few sessions</> : <><b>{i * 10} min in</b>, effort {effortOf(v)}</>)} onPointerLeave={hideTip} />)}
        </svg>
      )}
      {tipNode}
    </div>
  );
}

/** Patterns (F33): effort by kind of work; the tag colour is who, the word is how much. */
export function TagBars({ tags }: { tags: Array<{ tag: string; load: number; effort: string; sessions: number }> }): JSX.Element {
  const [tipNode, showTip, hideTip] = useTip();
  if (!tags.length) return <p className="hw-empty">This shows after a few sessions of each kind of work.</p>;
  return (
    <div className="hw-plot hw-tagbars" style={{ gridTemplateRows: `repeat(${tags.length}, minmax(0, 1fr))` }}>
      {tags.map((t) => (
        <div key={t.tag} className="hw-tagrow" onPointerMove={(e) => showTip(e, <><b>{t.tag.charAt(0).toUpperCase() + t.tag.slice(1)}</b>, effort {t.effort}, {t.sessions} sessions</>)} onPointerLeave={hideTip}>
          <span className="hw-tagname">{t.tag.charAt(0).toUpperCase() + t.tag.slice(1)}</span>
          <span className="hw-tagtrack"><i style={{ width: `${t.load}%`, background: tagColor(t.tag) }} /></span>
          <span className="hw-tagword">{t.effort}</span>
        </div>
      ))}
      {tipNode}
    </div>
  );
}

/** Patterns (F34): effort the day after, by hours slept. */
export function SleepChart({ buckets }: { buckets: SleepBucket[] }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  const [tipNode, showTip, hideTip] = useTip();
  const L = 6, R = 6, T = 18, B = 32, n = buckets.length, bw = (W - L - R) / Math.max(1, n);
  const y = (v: number): number => T + (1 - v / 100) * (H - T - B);
  return (
    <div className="hw-plot" ref={ref}>
      {W > 0 && H > 50 && (
        <svg width={W} height={H} role="img" aria-label="Effort the day after, by hours slept">
          {buckets.map((b, i) => {
            const cx = L + i * bw;
            return (
              <g key={b.label} onPointerMove={(e) => showTip(e, b.load === null ? <>After {b.label}: too few days</> : <>After <b>{b.label}</b> of sleep: effort {effortOf(b.load)}, {b.days} days</>)} onPointerLeave={hideTip}>
                {b.load === null
                  ? <rect x={cx + bw * 0.22} y={H - B - 2} width={bw * 0.56} height={2} rx={1} className="hw-none" />
                  : <>
                    <path d={bar(cx + bw * 0.22, y(b.load), bw * 0.56, H - B - y(b.load))} fill={stepOf(b.load)} />
                    <text x={cx + bw / 2} y={y(b.load) - 5} textAnchor="middle" className="hw-lab">{effortOf(b.load)}</text>
                  </>}
                <rect x={cx} y={0} width={bw} height={H} fill="transparent" />
                <text x={cx + bw / 2} y={H - 17} textAnchor="middle" className="hw-axw">{b.label}</text>
                <text x={cx + bw / 2} y={H - 4} textAnchor="middle" className="hw-ax">{b.days} {b.days === 1 ? 'day' : 'days'}</text>
              </g>
            );
          })}
        </svg>
      )}
      {tipNode}
    </div>
  );
}
