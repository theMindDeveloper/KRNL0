// The Health window's charts, design v4 (owner-approved 2026-12-11). Effort is
// one amber hue in four steps (calm, steady, high, very high) with its words on
// the y axis instead of numbers; kinds of work keep their tag colours; every
// mark answers the pointer in words. Each chart draws from its own measured box.

import { useState, type ReactNode } from 'react';
import { useElementSize } from '../../../analytics/useElementSize';
import { effortOf, hhmm, type BestHours, type LiveSession, type SessionRow, type SleepBucket, type UsualPoint, type WeekGrid } from '../../../../shared/health/meaning';

export const WORDS = ['calm', 'steady', 'high', 'very high'] as const;
export const stepIx = (v: number): 0 | 1 | 2 | 3 => (v < 25 ? 0 : v < 50 ? 1 : v < 75 ? 2 : 3);
export const stepColor = (v: number): string => `var(--hw-e${stepIx(v)})`;
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const known = (xs: ReadonlyArray<number | null>): number[] => xs.filter((v): v is number => v !== null);
/** The "very high" zone shows only when the data reaches it. */
const topOf = (vals: number[]): number => (vals.length && Math.max(...vals) > 72 ? 100 : 75);

/** A tooltip inside a chart: words at the pointer. */
export function useTip(): [ReactNode, (e: React.PointerEvent, body: ReactNode) => void, () => void] {
  const [tip, setTip] = useState<{ x: number; y: number; body: ReactNode } | null>(null);
  const show = (e: React.PointerEvent, body: ReactNode): void => {
    const box = (e.currentTarget as Element).closest('.hw-plot')?.getBoundingClientRect();
    if (box) setTip({ x: e.clientX - box.left, y: e.clientY - box.top, body });
  };
  return [tip ? <div className="hw-tip" style={{ left: tip.x, top: tip.y }}>{tip.body}</div> : null, show, () => setTip(null)];
}

/** The y axis of an effort chart: gridlines at the steps, each step's word with its swatch. */
function EffortAxis({ L, W, y, top, words }: { L: number; W: number; y: (v: number) => number; top: number; words: boolean }): JSX.Element {
  const steps = [0, 1, 2, 3].filter((s) => s * 25 < top);
  return (
    <g aria-hidden>
      {steps.map((s) => (
        <g key={s}>
          {s > 0 && <line x1={L} x2={W} y1={y(s * 25)} y2={y(s * 25)} className="hw-gl" />}
          {words && <>
            <rect x={6} y={y(Math.min(top, s * 25 + 12.5)) - 4} width={8} height={8} rx={2} fill={`var(--hw-e${s})`} />
            <text x={19} y={y(Math.min(top, s * 25 + 12.5)) + 4} className="hw-axw">{WORDS[s]}</text>
          </>}
        </g>
      ))}
      <line x1={L} x2={W} y1={y(0)} y2={y(0)} className="hw-gl" />
    </g>
  );
}

const path = (pts: Array<[number, number]>): string => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');

/** NOW (F37): this session over the grey band of your usual session; your climb ahead. */
export function LiveChart({ live, usual, climbAt }: { live: LiveSession; usual: UsualPoint[]; climbAt: number | null }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  const [tipNode, showTip, hideTip] = useTip();
  const words = W > 330, L = words ? 74 : 12, R = 14, T = 16, B = 22;
  const span = Math.max(90, Math.ceil((live.elapsed + 15) / 15) * 15);
  const top = topOf([...known(live.trace), ...usual.map((u) => u.hi)]);
  const x = (m: number): number => L + (m / span) * (W - L - R), y = (v: number): number => T + (1 - Math.min(v, top) / top) * (H - T - B);
  const pts: Array<[number, number]> = live.trace.map((v, i) => (v === null ? null : [x(i * 5 + 2.5), y(v)] as [number, number])).filter((p): p is [number, number] => p !== null);
  const last = pts[pts.length - 1];
  const nearClimb = !!last && climbAt !== null && Math.abs(x(climbAt) - last[0]) < 120 && last[1] < T + 60;
  const ticks = [0, 15, 30, 45, 60, 75, 90, 105, 120].filter((m) => m <= span && (span <= 90 || m % 30 === 0));
  return (
    <div className="hw-plot" ref={ref}>
      {W > 0 && H > 60 && (
        <svg width={W} height={H} role="img" aria-label={`This session: ${live.now === null ? 'no reading yet' : `effort ${effortOf(live.now)}`}, against your usual session`}>
          <EffortAxis L={L} W={W - R} y={y} top={top} words={words} />
          {usual.length > 1 && <>
            <path d={`${path(usual.map((u) => [x(u.at), y(u.lo)]))}L${usual.slice().reverse().map((u) => `${x(u.at).toFixed(1)} ${y(u.hi).toFixed(1)}`).join('L')}Z`} className="hw-usual" />
            <path d={path(usual.map((u) => [x(u.at), y(u.mid)]))} className="hw-usualline" />
          </>}
          {climbAt !== null && climbAt <= span && <>
            <line x1={x(climbAt)} x2={x(climbAt)} y1={T} y2={H - B} className="hw-climb" />
            <text x={x(climbAt) + 6} y={T + 8} className="hw-labq hw-txthalo">your climb</text>
            <text x={x(climbAt) + 6} y={T + 22} className="hw-lab hw-txthalo">break here</text>
          </>}
          {pts.length > 1 && <path d={`${path(pts)}L${pts[pts.length - 1]![0]} ${y(0)}L${pts[0]![0]} ${y(0)}Z`} className="hw-wash" />}
          {pts.length > 1 && <path d={path(pts)} className="hw-trace" />}
          {last && <>
            <circle cx={last[0]} cy={last[1]} r={5} className="hw-nowdot" />
            <text x={nearClimb ? last[0] - 9 : last[0]} y={nearClimb ? last[1] + 4 : last[1] - 11} textAnchor={nearClimb ? 'end' : 'middle'} className="hw-lab hw-txthalo">now · {effortOf(live.now ?? 0)}</text>
          </>}
          {!last && <text x={(L + W - R) / 2} y={(T + H - B) / 2} textAnchor="middle" className="hw-labq">Waiting for your watch to sync this session</text>}
          {ticks.map((m) => <text key={m} x={x(m)} y={H - 6} textAnchor={m === 0 ? 'start' : m === span ? 'end' : 'middle'} className="hw-ax">{m}</text>)}
          <rect x={L} y={T} width={Math.max(0, W - L - R)} height={Math.max(0, H - T - B)} fill="transparent" onPointerLeave={hideTip}
            onPointerMove={(e) => {
              const r = (e.currentTarget as SVGRectElement).getBoundingClientRect();
              const m = Math.max(0, Math.min(span, Math.round(((e.clientX - r.left) / r.width) * span)));
              const v = live.trace[Math.floor(m / 5)] ?? null, u = usual.find((p) => p.at === Math.round(m / 5) * 5);
              showTip(e, <><b>{m} min in</b>{m <= live.elapsed && v !== null ? <><br />now: {effortOf(v)}</> : null}{u ? <><br />usually: {effortOf(u.mid)}</> : null}</>);
            }} />
        </svg>
      )}
      {tipNode}
    </div>
  );
}

/** TODAY (F38): every session's effort placed back to back (no empty hours); breaks as gaps. */
export function WorkChart({ rows, color, onOpen, liveId }: { rows: SessionRow[]; color: (tag: string | null) => string; onOpen: (id: string) => void; liveId: string }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  const [tipNode, showTip, hideTip] = useTip();
  const words = W > 330, L = words ? 74 : 12, R = 12, T = 30, B = 22, GAP = 14;
  const total = rows.reduce((a, r) => a + Math.max(1, r.to - r.from), 0);
  const per = rows.length ? (W - L - R - GAP * (rows.length - 1)) / total : 0;
  const top = topOf(rows.flatMap((r) => known(r.trace)));
  const y = (v: number): number => T + (1 - Math.min(v, top) / top) * (H - T - B);
  let x0 = L;
  return (
    <div className="hw-plot" ref={ref}>
      {rows.length === 0 && <p className="hw-empty">No work sessions this day. Sessions you record with the timer show here, with how hard each was on you.</p>}
      {W > 0 && H > 60 && rows.length > 0 && (
        <svg width={W} height={H} role="img" aria-label="Effort through each session today, placed back to back">
          <EffortAxis L={L} W={W - R} y={y} top={top} words={words} />
          {rows.map((r) => {
            const w = Math.max(1, r.to - r.from) * per, start = x0;
            x0 += w + GAP;
            const pts = r.trace.map((v, i) => (v === null ? null : [start + Math.min(w, (i * 5 + 2.5) * per), y(v)] as [number, number])).filter((p): p is [number, number] => p !== null);
            const name = r.name.length * 6.6 < w - 4 ? r.name : r.name.split(' ')[0]!.length * 6.6 < w - 4 ? r.name.split(' ')[0]! : '';
            const isLive = r.id === liveId;
            return (
              <g key={r.id} className="hw-sessg" onClick={() => onOpen(r.id)}>
                {pts.length > 0 && <path d={`M${start} ${y(0)}L${start} ${pts[0]![1]}${path(pts).replace(/^M/, 'L')}L${start + w} ${pts[pts.length - 1]![1]}L${start + w} ${y(0)}Z`} className="hw-wash" />}
                {pts.length > 0 && <path d={`M${start} ${pts[0]![1]}${path(pts).replace(/^M/, 'L')}L${isLive ? pts[pts.length - 1]![0] : start + w} ${pts[pts.length - 1]![1]}`} className="hw-trace" />}
                <rect x={start} y={6} width={w} height={3} rx={1.5} fill={color(r.tag)} />
                {name && <text x={start} y={22} className="hw-labq">{name}</text>}
                {w > 36 && <text x={start} y={H - 6} className="hw-ax">{hhmm(r.from)}</text>}
                {isLive && pts.length > 0 && <>
                  <circle cx={pts[pts.length - 1]![0]} cy={pts[pts.length - 1]![1]} r={4.5} className="hw-nowdot" />
                  <text x={pts[pts.length - 1]![0] - 2} y={pts[pts.length - 1]![1] - 10} textAnchor="end" className="hw-lab hw-txthalo">now</text>
                </>}
                <rect x={start} y={0} width={w} height={H} fill="transparent" onPointerLeave={hideTip}
                  onPointerMove={(e) => {
                    const b = (e.currentTarget as SVGRectElement).getBoundingClientRect();
                    const i = Math.max(0, Math.min(r.trace.length - 1, Math.floor(((e.clientX - b.left) / b.width) * r.trace.length)));
                    const v = r.trace[i] ?? null;
                    showTip(e, <><b>{r.name}</b>, {hhmm(r.from + i * 5)}<br />{v === null ? 'no reading' : `effort ${effortOf(v)}`}</>);
                  }} />
              </g>
            );
          })}
        </svg>
      )}
      {tipNode}
    </div>
  );
}

/** TODAY (F38): the whole day as one ribbon: sleep, the best hours, the sessions in their tag colours, now. */
export function DayRibbon({ rows, best, sleep, nowMin, color }: { rows: SessionRow[]; best: BestHours | null; sleep: Array<[number, number]>; nowMin: number | null; color: (tag: string | null) => string }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  const [tipNode, showTip, hideTip] = useTip();
  const L = 12, R = 12, x = (m: number): number => L + (m / 1440) * (W - L - R), y0 = 6, h = Math.max(12, H - 28);
  const ticks: number[] = []; for (let hr = 0; hr <= 24; hr += W < 420 ? 6 : 3) ticks.push(hr);
  return (
    <div className="hw-plot" ref={ref}>
      {W > 0 && H > 26 && (
        <svg width={W} height={H} role="img" aria-label="When you slept and worked this day">
          <rect x={L} y={y0} width={W - L - R} height={h} rx={4} className="hw-track" />
          {best && <rect x={x(best.from)} y={y0 - 3} width={x(best.to) - x(best.from)} height={h + 6} rx={4} className="hw-usual" />}
          {sleep.map(([a, b]) => <rect key={a} x={x(a)} y={y0} width={Math.max(2, x(b) - x(a))} height={h} rx={4} className="hw-sleepblock" onPointerMove={(e) => showTip(e, <>Asleep {hhmm(a)} to {hhmm(b)}</>)} onPointerLeave={hideTip} />)}
          {rows.map((r) => <rect key={r.id} x={x(r.from)} y={y0 + 3} width={Math.max(2, x(r.to) - x(r.from))} height={h - 6} rx={2} fill={color(r.tag)} onPointerMove={(e) => showTip(e, <><b>{r.name}</b>, {hhmm(r.from)} to {hhmm(r.to)}</>)} onPointerLeave={hideTip} />)}
          {nowMin !== null && <line x1={x(nowMin)} x2={x(nowMin)} y1={y0 - 4} y2={y0 + h + 4} className="hw-nowline" />}
          {ticks.map((t) => <text key={t} x={x(t * 60)} y={H - 4} textAnchor={t === 0 ? 'start' : t === 24 ? 'end' : 'middle'} className="hw-ax">{String(t % 24).padStart(2, '0')}</text>)}
        </svg>
      )}
      {tipNode}
    </div>
  );
}

/** PATTERNS (F39): average effort while working, by weekday and hour; the best hours marked under it. */
export function WeekMap({ grid, best }: { grid: WeekGrid; best: BestHours | null }): JSX.Element {
  const [tipNode, showTip, hideTip] = useTip();
  const cols = `34px repeat(${grid.hours.length}, minmax(0, 1fr))`;
  const bFrom = best ? grid.hours.indexOf(best.from / 60) : -1, bTo = best ? grid.hours.indexOf(best.to / 60 - 1) : -1;
  return (
    <div className="hw-plot hw-map" style={{ gridTemplateRows: `14px repeat(7, minmax(0, 1fr)) ${bFrom >= 0 ? '18px' : '0px'}` }} onPointerLeave={hideTip}>
      <div className="hw-mr" style={{ gridTemplateColumns: cols }}><span />{grid.hours.map((h) => <span key={h} className="hw-hl">{h % 3 === 0 ? String(h).padStart(2, '0') : ''}</span>)}</div>
      {grid.days.map((d, di) => (
        <div key={d} className="hw-mr" style={{ gridTemplateColumns: cols }}>
          <span className="hw-dl">{d}</span>
          {grid.load[di]!.map((v, hi) => (
            <span key={hi} className="hw-cell" style={{ background: v === null ? 'var(--paper-3)' : stepColor(v) }}
              onPointerMove={(e) => showTip(e, v === null ? <>{d} {String(grid.hours[hi]).padStart(2, '0')}:00: no work</> : <><b>{d} {String(grid.hours[hi]).padStart(2, '0')}:00</b>, effort {effortOf(v)}</>)} />
          ))}
        </div>
      ))}
      {bFrom >= 0 && bTo >= bFrom && <div className="hw-mr" style={{ gridTemplateColumns: cols }}><span /><span className="hw-bestmark" style={{ gridColumn: `${bFrom + 2} / ${bTo + 3}` }}>your best hours</span></div>}
      {tipNode}
    </div>
  );
}

/** PATTERNS (F40): your usual session, where it climbs. */
export function UsualChart({ usual, climbAt }: { usual: UsualPoint[]; climbAt: number | null }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  const [tipNode, showTip, hideTip] = useTip();
  const L = 12, R = 12, T = 18, B = 20, top = topOf(usual.map((u) => u.hi));
  const x = (m: number): number => L + (m / 90) * (W - L - R), y = (v: number): number => T + (1 - Math.min(v, top) / top) * (H - T - B);
  const label = W - L - R > 200 ? `climbs at ${climbAt} min` : `${climbAt} min`, right = climbAt !== null && x(climbAt) - L < label.length * 6.6;
  if (usual.length < 2) return <p className="hw-empty">This shows after a few sessions longer than 30 minutes.</p>;
  return (
    <div className="hw-plot" ref={ref}>
      {W > 0 && H > 40 && (
        <svg width={W} height={H} role="img" aria-label="Your usual effort by minutes into a session">
          <EffortAxis L={L} W={W - R} y={y} top={top} words={false} />
          <path d={`${path(usual.map((u) => [x(u.at), y(u.lo)]))}L${usual.slice().reverse().map((u) => `${x(u.at).toFixed(1)} ${y(u.hi).toFixed(1)}`).join('L')}Z`} className="hw-wash" />
          <path d={path(usual.map((u) => [x(u.at), y(u.mid)]))} className="hw-trace" />
          {climbAt !== null && <>
            <line x1={x(climbAt)} x2={x(climbAt)} y1={T - 6} y2={H - B} className="hw-climb" />
            <text x={x(climbAt) + (right ? 5 : -5)} y={T + 2} textAnchor={right ? 'start' : 'end'} className="hw-lab hw-txthalo">{label}</text>
          </>}
          {[0, 30, 60, 90].map((m) => <text key={m} x={x(m)} y={H - 5} textAnchor={m === 0 ? 'start' : m === 90 ? 'end' : 'middle'} className="hw-ax">{m}</text>)}
          <rect x={L} y={T} width={Math.max(0, W - L - R)} height={Math.max(0, H - T - B)} fill="transparent" onPointerLeave={hideTip}
            onPointerMove={(e) => { const r = (e.currentTarget as SVGRectElement).getBoundingClientRect(); const m = Math.round((((e.clientX - r.left) / r.width) * 90) / 5) * 5; const u = usual.find((p) => p.at === m); showTip(e, u ? <><b>{m} min in</b>: usually {effortOf(u.mid)}</> : <>{m} min in: too few sessions</>); }} />
        </svg>
      )}
      {tipNode}
    </div>
  );
}

/** PATTERNS (F41): effort by kind of work. */
export function TagRows({ tags, color }: { tags: Array<{ tag: string; load: number; effort: string }>; color: (tag: string | null) => string }): JSX.Element {
  if (!tags.length) return <p className="hw-empty">This shows after a few sessions of each kind of work.</p>;
  return (
    <div className="hw-tagrows">
      {tags.map((t) => (
        <div key={t.tag} className="hw-tr" title={`${cap(t.tag)}: effort ${t.effort}`}>
          <span>{cap(t.tag)}</span><span className="hw-trw">{t.effort}</span>
          <span className="hw-trb"><i style={{ width: `${t.load}%`, background: color(t.tag) }} /></span>
        </div>
      ))}
    </div>
  );
}

/** PATTERNS (F41): effort the day after, by hours slept. */
export function SleepBars({ buckets }: { buckets: SleepBucket[] }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  const [tipNode, showTip, hideTip] = useTip();
  const L = 6, R = 6, T = 16, B = 20, bw = (W - L - R) / Math.max(1, buckets.length), y = (v: number): number => T + (1 - v / 100) * (H - T - B);
  return (
    <div className="hw-plot" ref={ref}>
      {W > 0 && H > 40 && (
        <svg width={W} height={H} role="img" aria-label="Effort the day after, by hours slept">
          {buckets.map((b, i) => {
            const cx = L + i * bw, w = Math.min(24, bw * 0.5), x0 = cx + (bw - w) / 2, lab = b.label.replace(' to ', '–').replace(' or more', '+').replace('under ', '< ');
            return (
              <g key={b.label} onPointerMove={(e) => showTip(e, b.load === null ? <>After {b.label}: too few days</> : <>After <b>{b.label}</b> of sleep: effort {effortOf(b.load)}, {b.days} days</>)} onPointerLeave={hideTip}>
                {b.load === null
                  ? <rect x={x0} y={H - B - 2} width={w} height={2} rx={1} className="hw-track" />
                  : <><path d={`M${x0} ${H - B}V${y(b.load) + 4}Q${x0} ${y(b.load)} ${x0 + 4} ${y(b.load)}H${x0 + w - 4}Q${x0 + w} ${y(b.load)} ${x0 + w} ${y(b.load) + 4}V${H - B}Z`} fill={stepColor(b.load)} />
                    <text x={cx + bw / 2} y={y(b.load) - 4} textAnchor="middle" className="hw-labq">{effortOf(b.load)}</text></>}
                <rect x={cx} y={0} width={bw} height={H} fill="transparent" />
                <text x={cx + bw / 2} y={H - 5} textAnchor="middle" className="hw-ax">{lab}</text>
              </g>
            );
          })}
        </svg>
      )}
      {tipNode}
    </div>
  );
}

// ── ink charts for an opened card (dark marks on the card's colour) ──

export function InkLine({ vals, height, marks = [], labels = [] }: { vals: Array<number | null>; height: number; marks?: Array<[number, string, boolean]>; labels?: Array<[number, string]> }): JSX.Element {
  const [ref, { width: W }] = useElementSize<HTMLDivElement>();
  const L = 4, R = 4, T = 16, B = 18, n = Math.max(2, vals.length);
  const x = (i: number): number => L + (i / (n - 1)) * (W - L - R), y = (v: number): number => T + (1 - v / 100) * (height - T - B);
  const pts = vals.map((v, i) => (v === null ? null : [x(i), y(v)] as [number, number])).filter((p): p is [number, number] => p !== null);
  return (
    <div ref={ref} style={{ height }}>
      {W > 0 && (
        <svg width={W} height={height} className="hw-ink" aria-hidden>
          {[25, 50, 75].map((g) => <line key={g} x1={L} x2={W - R} y1={y(g)} y2={y(g)} className="hw-inkgrid" />)}
          {pts.length > 1 && <path d={`${path(pts)}L${pts[pts.length - 1]![0]} ${y(0)}L${pts[0]![0]} ${y(0)}Z`} className="hw-inkwash" />}
          {pts.length > 1 && <path d={path(pts)} className="hw-inkline" />}
          {marks.map(([i, t, solid]) => <g key={t}><line x1={x(i)} x2={x(i)} y1={T - 6} y2={height - B} className="hw-inkmark" opacity={solid ? 1 : 0.6} /><text x={x(i) + (x(i) > W - 90 ? -5 : 5)} y={T - 4} textAnchor={x(i) > W - 90 ? 'end' : 'start'} className="hw-inkb">{t}</text></g>)}
          {labels.map(([i, t]) => <text key={t} x={x(i)} y={height - 4} textAnchor={i === 0 ? 'start' : i >= n - 1 ? 'end' : 'middle'} className="hw-inkm">{t}</text>)}
        </svg>
      )}
    </div>
  );
}

export function InkColumns({ vals, height, line = null, lineLabel = '', labels = [], max }: { vals: Array<number | null>; height: number; line?: number | null; lineLabel?: string; labels?: string[]; max: number }): JSX.Element {
  const [ref, { width: W }] = useElementSize<HTMLDivElement>();
  const L = 2, R = 2, T = 14, B = 18, bw = (W - L - R) / Math.max(1, vals.length), y = (v: number): number => T + (1 - v / max) * (height - T - B);
  return (
    <div ref={ref} style={{ height }}>
      {W > 0 && (
        <svg width={W} height={height} className="hw-ink" aria-hidden>
          {vals.map((v, i) => {
            if (v === null) return null;
            const w = Math.min(18, bw * 0.6), x0 = L + i * bw + (bw - w) / 2, t = y(v), r = Math.min(4, w / 2);
            return <path key={i} d={`M${x0} ${height - B}V${t + r}Q${x0} ${t} ${x0 + r} ${t}H${x0 + w - r}Q${x0 + w} ${t} ${x0 + w} ${t + r}V${height - B}Z`} className={line !== null && v < line ? 'hw-inkfill2' : 'hw-inkfill'} />;
          })}
          {labels.map((t, i) => (t ? <text key={i} x={L + i * bw + bw / 2} y={height - 4} textAnchor="middle" className="hw-inkm">{t}</text> : null))}
          {line !== null && <><line x1={L} x2={W - R} y1={y(line)} y2={y(line)} className="hw-inkmark" /><text x={W - R} y={y(line) - 4} textAnchor="end" className="hw-inkb">{lineLabel}</text></>}
        </svg>
      )}
    </div>
  );
}
