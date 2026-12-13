// The Health window's charts, design v4 (owner-approved 2026-12-11). Effort is
// one amber hue in four steps (calm, steady, high, very high) with its words on
// the y axis instead of numbers; kinds of work keep their tag colours. Pointing
// at a chart snaps a point onto the mark under the pointer, and the chart's own
// header says its value in place of the key: nothing floats over the chart, so
// nothing can follow the pointer around or run past the window's edge. Each
// chart draws from its own measured box.

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { useElementSize } from '../../../analytics/useElementSize';
import { effortOf, hhmm, type BestHours, type LiveSession, type SessionRow, type SleepBucket, type UsualPoint, type WeekGrid } from '../../../../shared/health/meaning';
import { ReadSlot, setAttr, useReadSlot, type PartClasses, type ReadLine, type ReadPart, type Read } from '../readout';

export const WORDS = ['calm', 'steady', 'high', 'very high'] as const;
export const stepIx = (v: number): 0 | 1 | 2 | 3 => (v < 25 ? 0 : v < 50 ? 1 : v < 75 ? 2 : 3);
export const stepColor = (v: number): string => `var(--hw-e${stepIx(v)})`;
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const known = (xs: ReadonlyArray<number | null>): number[] => xs.filter((v): v is number => v !== null);
/** The "very high" zone shows only when the data reaches it. */
const topOf = (vals: number[]): number => (vals.length && Math.max(...vals) > 72 ? 100 : 75);
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export type { Read, ReadLine } from '../readout';
const HW_PARTS: PartClasses = { name: 'hw-rn', value: 'hw-rv' };

/** A chart's panel. Its header holds the title and, at the right, the key; while
 *  you point at the chart, the key gives way to the value under the pointer.
 *  The panel holds no state: pointing never re-renders it or its chart (readout.tsx). */
export function ChartPane({ className, title, aside = null, children }: { className: string; title: ReactNode; aside?: ReactNode; children: (read: Read) => ReactNode }): JSX.Element {
  const { read, slotRef } = useReadSlot(HW_PARTS);
  return (
    <div className={`hw-pan hw-chartpan ${className}`}>
      <div className="hw-ph">{title}<ReadSlot className="hw-read" slotRef={slotRef} testId="health-readout" />{aside}</div>
      {children(read)}
    </div>
  );
}

/** The point under the pointer. Kept by key: nothing happens until the pointer reaches another point. */
type Spot = { key: string; x: number; y: number | null; usual?: boolean; id?: string; box?: [number, number, boolean] | undefined; say: ReadLine };
/** Extra marks a chart moves itself when the spot changes (a session's bar, a cell's ring). */
type SpotPaint = (s: Spot | null, prev: Spot | null) => void;
/**
 * The spot without React state: `set` moves the always-mounted marks (<SpotMarks>)
 * by their attributes and tells the header, so pointing never re-renders the chart.
 * The plot gets `data-spot` while a point is snapped (labels that give way to it
 * carry .hw-nospot).
 */
function useSpot(read: Read | undefined, paint?: SpotPaint): { set: (s: Spot | null) => void; marks: React.MutableRefObject<SVGGElement | null>; plot: React.MutableRefObject<HTMLElement | null> } {
  const key = useRef<string | null>(null);
  const prev = useRef<Spot | null>(null);
  const marks = useRef<SVGGElement | null>(null);
  const plot = useRef<HTMLElement | null>(null);
  const paintRef = useRef(paint);
  paintRef.current = paint;
  const set = useCallback((s: Spot | null) => {
    const k = s?.key ?? null;
    if (k === key.current) return;
    key.current = k;
    const g = marks.current;
    const host = plot.current ?? (g?.closest('.hw-plot') as HTMLElement | null) ?? null;
    if (host) setAttr(host, 'data-spot', s ? '' : null);
    if (g) paintSpot(g, s);
    paintRef.current?.(s, prev.current);
    prev.current = s;
    read?.(s ? s.say : null);
  }, [read]);
  return { set, marks, plot };
}
/** Shows and moves the marks. `display`, never `visibility`: a visible child of a hidden SVG group still paints. */
function paintSpot(g: SVGGElement, s: Spot | null): void {
  setAttr(g, 'display', s ? null : 'none');
  if (!s) return;
  const line = g.firstElementChild, dot = line?.nextElementSibling;
  const x = s.x.toFixed(1);
  if (line) { setAttr(line, 'x1', x); setAttr(line, 'x2', x); }
  if (dot) {
    setAttr(dot, 'display', s.y === null ? 'none' : null);
    if (s.y !== null) { setAttr(dot, 'cx', x); setAttr(dot, 'cy', s.y.toFixed(1)); setAttr(dot, 'r', s.usual ? '4' : '5'); setAttr(dot, 'class', s.usual ? 'hw-hring' : 'hw-hdot'); }
  }
}
/** Where the pointer is across a mark, 0 to 1 (screen units cancel out, so the canvas zoom does not matter). */
const across = (e: React.PointerEvent | React.MouseEvent): number => { const r = (e.currentTarget as Element).getBoundingClientRect(); return r.width > 0 ? clamp((e.clientX - r.left) / r.width, 0, 1) : 0; };
/** An effort word with its step's swatch, as a readout part. */
const eff = (v: number): ReadPart => ({ text: effortOf(v), kind: 'value', swatch: stepColor(v) });
const plainPart = (text: string): ReadPart => ({ text });
const namePart = (text: string): ReadPart => ({ text, kind: 'name' });
/** The snapped point: a guide down the plot and a dot on the line. Always mounted, hidden until a point is snapped; useSpot moves it. */
const SpotMarks = ({ g, top, bottom }: { g: React.MutableRefObject<SVGGElement | null>; top: number; bottom: number }): JSX.Element => (
  <g ref={g} className="hw-spot" pointerEvents="none" aria-hidden display="none">
    <line x1={0} x2={0} y1={top} y2={bottom} className="hw-guide" />
    <circle cx={0} cy={0} r={5} className="hw-hdot" display="none" />
  </g>
);

/** The y axis of an effort chart: gridlines at the steps, each step's word with its swatch. */
function EffortAxis({ L, W, y, top, words }: { L: number; W: number; y: (v: number) => number; top: number; words: boolean }): JSX.Element {
  const steps = [0, 1, 2, 3].filter((s) => s * 25 < top);
  // A short chart has too little room for a word per step: every other word, so none touch (the swatches all stay).
  const stepPx = Math.abs(y(0) - y(25));
  const every = stepPx >= 16 ? 1 : stepPx >= 8 ? 2 : 4;
  return (
    <g aria-hidden>
      {steps.map((s) => (
        <g key={s}>
          {s > 0 && <line x1={L} x2={W} y1={y(s * 25)} y2={y(s * 25)} className="hw-gl" />}
          {words && <>
            <rect x={6} y={y(Math.min(top, s * 25 + 12.5)) - 4} width={8} height={8} rx={2} fill={`var(--hw-e${s})`} />
            {s % every === 0 && <text x={19} y={y(Math.min(top, s * 25 + 12.5)) + 4} className="hw-axw">{WORDS[s]}</text>}
          </>}
        </g>
      ))}
      <line x1={L} x2={W} y1={y(0)} y2={y(0)} className="hw-gl" />
    </g>
  );
}

const path = (pts: Array<[number, number]>): string => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');

/**
 * NOW (F37): this session over the grey band of your usual session, and where a real break is due
 * (time on task: a heart-rate rise is not tiredness, so the break mark never comes from the curve).
 * F66: `fine` is the effort from the watch's per-second Bluetooth readings ([minutes in, load],
 * every 15-30 s); where it exists it replaces the five-minute trace from Google's minutes.
 */
export function LiveChart({ live, usual, breakAt, onRead, fine = [] }: { live: LiveSession; usual: UsualPoint[]; breakAt: number; onRead?: Read | undefined; fine?: ReadonlyArray<[number, number]> }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  const { set: setSpot, marks } = useSpot(onRead);
  // a missing number is no reason to draw NaN: no break mark, minute 0
  if (!Number.isFinite(breakAt)) breakAt = Infinity;
  if (!Number.isFinite(live.elapsed)) live = { ...live, elapsed: 0 };
  // the effort words need about 26 px a step; a short plot keeps only the line
  // a short plot (a small window) keeps the trace, the usual band and the break line; words and times give way
  const compact = H <= 72;
  const words = W > 330 && H > 130, L = words ? 74 : 12, R = 14, T = compact ? 8 : 16, B = compact ? 4 : 22;
  const span = Math.max(90, Math.ceil((Math.max(live.elapsed, Number.isFinite(breakAt) ? breakAt : 0) + 15) / 15) * 15);
  const top = topOf([...known(live.trace), ...fine.map((f) => f[1]), ...usual.map((u) => u.hi)]);
  const x = (m: number): number => L + (m / span) * (W - L - R), y = (v: number): number => T + (1 - Math.min(v, top) / top) * (H - T - B);
  const fineFrom = fine.length ? fine[0]![0] : Infinity;
  const coarse: Array<[number, number]> = live.trace.map((v, i) => (v === null || i * 5 + 2.5 >= fineFrom ? null : [x(i * 5 + 2.5), y(v)] as [number, number])).filter((p): p is [number, number] => p !== null);
  const pts: Array<[number, number]> = [...coarse, ...fine.map(([m, v]) => [x(m), y(v)] as [number, number])];
  const nowLoad = fine.length ? fine[fine.length - 1]![1] : live.now;
  const last = pts[pts.length - 1];
  const nearClimb = !!last && Math.abs(x(breakAt) - last[0]) < 120 && last[1] < T + 60;
  const ticks = [0, 15, 30, 45, 60, 75, 90, 105, 120].filter((m) => m <= span && (span <= 90 || m % 30 === 0));
  const usualAt = (m: number): UsualPoint | undefined => usual.find((p) => p.at === Math.round(m / 5) * 5);
  const point = (e: React.PointerEvent): void => {
    const m = across(e) * span, n = live.trace.length;
    if (fine.length && m >= fineFrom - 1 && m <= Math.max(live.elapsed, 5) + 1) {
      // the Bluetooth part: snap to the nearest reading
      let k = 0;
      for (let j = 1; j < fine.length; j++) if (Math.abs(fine[j]![0] - m) < Math.abs(fine[k]![0] - m)) k = j;
      const [fm, fv] = fine[k]!, u = usualAt(fm);
      setSpot({ key: `f${k}`, x: x(fm), y: y(fv), say: { head: `${Math.floor(fm)} min`, parts: [eff(fv), ...(u ? [namePart(`usually ${effortOf(u.mid)}`)] : [])] } });
    } else if (n > 0 && m <= Math.max(live.elapsed, 5)) {
      // inside the session so far: snap to its five-minute readings
      const i = clamp(Math.floor(m / 5), 0, n - 1), v = live.trace[i] ?? null, u = usualAt(i * 5 + 2.5);
      setSpot({ key: `l${i}`, x: x(i * 5 + 2.5), y: v === null ? null : y(v), say: { head: `${i * 5} min`, parts: [v === null ? plainPart('no reading') : eff(v), ...(u ? [namePart(`usually ${effortOf(u.mid)}`)] : [])] } });
    } else {
      // ahead of now: snap to your usual session
      const at = Math.round(m / 5) * 5, u = usual.find((p) => p.at === at);
      setSpot({ key: `u${at}`, x: x(at), y: u ? y(u.mid) : null, usual: true, say: { head: `${at} min`, parts: u ? [plainPart('usually'), eff(u.mid)] : [plainPart('no usual yet')] } });
    }
  };
  return (
    <div className="hw-plot" ref={ref}>
      {W > 0 && H > 28 && (
        <svg width={W} height={H} role="img" aria-label={`This session: ${nowLoad === null ? 'no reading yet' : `effort ${effortOf(nowLoad)}${fine.length ? ', live from your watch' : ''}`}, against your usual session`}>
          <EffortAxis L={L} W={W - R} y={y} top={top} words={words} />
          {usual.length > 1 && <>
            <path d={`${path(usual.map((u) => [x(u.at), y(u.lo)]))}L${usual.slice().reverse().map((u) => `${x(u.at).toFixed(1)} ${y(u.hi).toFixed(1)}`).join('L')}Z`} className="hw-usual" />
            <path d={path(usual.map((u) => [x(u.at), y(u.mid)]))} className="hw-usualline" />
          </>}
          {breakAt <= span && <>
            <line x1={x(breakAt)} x2={x(breakAt)} y1={T} y2={H - B} className="hw-climb" />
            {!compact && <>
              <text x={x(breakAt) + (breakAt > span - 20 ? -6 : 6)} y={T + 8} textAnchor={breakAt > span - 20 ? 'end' : 'start'} className="hw-labq hw-txthalo">real break</text>
              <text x={x(breakAt) + (breakAt > span - 20 ? -6 : 6)} y={T + 22} textAnchor={breakAt > span - 20 ? 'end' : 'start'} className="hw-lab hw-txthalo">by here</text>
            </>}
          </>}
          {pts.length > 1 && <path d={`${path(pts)}L${pts[pts.length - 1]![0]} ${y(0)}L${pts[0]![0]} ${y(0)}Z`} className="hw-wash" />}
          {pts.length > 1 && <path d={path(pts)} className="hw-trace" />}
          {last && <>
            <circle cx={last[0]} cy={last[1]} r={5} className="hw-nowdot" />
            <text x={nearClimb ? last[0] - 9 : last[0]} y={nearClimb ? last[1] + 4 : last[1] - 11} textAnchor={nearClimb ? 'end' : 'middle'} className="hw-lab hw-txthalo hw-nospot">now · {effortOf(nowLoad ?? 0)}</text>
          </>}
          {!last && <text x={(L + W - R) / 2} y={(T + H - B) / 2} textAnchor="middle" className="hw-labq">Waiting for your watch to sync this session</text>}
          {!compact && ticks.map((m) => <text key={m} x={x(m)} y={H - 6} textAnchor={m === 0 ? 'start' : m === span ? 'end' : 'middle'} className="hw-ax">{m}</text>)}
          <SpotMarks g={marks} top={T} bottom={H - B} />
          <rect x={L} y={0} width={Math.max(0, W - L - R)} height={H} fill="transparent" onPointerMove={point} onPointerLeave={() => setSpot(null)} />
        </svg>
      )}
    </div>
  );
}

/** TODAY (F38): every session's effort placed back to back (no empty hours); breaks as gaps. */
export function WorkChart({ rows, color, onOpen, liveId, onRead }: { rows: SessionRow[]; color: (tag: string | null) => string; onOpen: (id: string) => void; liveId: string; onRead?: Read }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  // the session under the pointer stands out: its bar and name (moved by class, not by a re-render)
  const { set: setSpot, marks } = useSpot(onRead, (s, prev) => {
    if (prev?.id === s?.id) return;
    const root = ref.current; if (!root) return;
    for (const g of root.querySelectorAll('[data-sid]')) g.classList.toggle('on', g.getAttribute('data-sid') === s?.id);
  });
  // a short plot (a small window) keeps the tag bars and the effort traces; names and times give way
  const compact = H <= 72;
  const words = W > 330 && !compact, L = words ? 74 : 12, R = 12, T = compact ? 14 : 30, B = compact ? 4 : 22, GAP = 14;
  const total = rows.reduce((a, r) => a + Math.max(1, r.to - r.from), 0);
  const per = rows.length ? (W - L - R - GAP * (rows.length - 1)) / total : 0;
  const top = topOf(rows.flatMap((r) => known(r.trace)));
  const y = (v: number): number => T + (1 - Math.min(v, top) / top) * (H - T - B);
  let x0 = L;
  const geo = rows.map((r) => {
    const w = Math.max(1, r.to - r.from) * per, start = x0;
    x0 += w + GAP;
    const at = (i: number): number => start + Math.min(w, (i * 5 + 2.5) * per);
    const pts = r.trace.map((v, i) => (v === null ? null : [at(i), y(v)] as [number, number])).filter((p): p is [number, number] => p !== null);
    return { r, w, start, at, pts };
  });
  /** The session under the pointer (in a gap: the nearer one) and its five-minute reading. */
  const pick = (e: React.PointerEvent | React.MouseEvent): { g: (typeof geo)[number]; i: number } | null => {
    if (!geo.length) return null;
    const px = across(e) * W;
    let g = geo[0]!;
    for (const c of geo) if (px >= c.start - GAP / 2) g = c;
    return { g, i: clamp(Math.floor((px - g.start) / per / 5), 0, Math.max(0, g.r.trace.length - 1)) };
  };
  const point = (e: React.PointerEvent): void => {
    const p = pick(e); if (!p) return;
    const { g, i } = p, v = g.r.trace[i] ?? null;
    setSpot({ key: `${g.r.id}:${i}`, id: g.r.id, x: g.at(i), y: v === null ? null : y(v), say: { head: hhmm(g.r.from + i * 5), parts: [v === null ? plainPart('no reading') : eff(v), namePart(g.r.name)] } });
  };
  return (
    <div className="hw-plot" ref={ref}>
      {rows.length === 0 && <p className="hw-empty">No work sessions this day. Sessions you record with the timer show here, with how hard each was on you.</p>}
      {W > 0 && H > 28 && rows.length > 0 && (
        <svg width={W} height={H} role="img" aria-label="Effort through each session today, placed back to back">
          <EffortAxis L={L} W={W - R} y={y} top={top} words={words} />
          {geo.map(({ r, w, start, pts }) => {
            const name = r.name.length * 6.6 < w - 4 ? r.name : r.name.split(' ')[0]!.length * 6.6 < w - 4 ? r.name.split(' ')[0]! : '';
            const isLive = r.id === liveId;
            return (
              <g key={r.id} className="hw-sg" data-sid={r.id}>
                {pts.length > 0 && <path d={`M${start} ${y(0)}L${start} ${pts[0]![1]}${path(pts).replace(/^M/, 'L')}L${start + w} ${pts[pts.length - 1]![1]}L${start + w} ${y(0)}Z`} className="hw-wash" />}
                {pts.length > 0 && <path d={`M${start} ${pts[0]![1]}${path(pts).replace(/^M/, 'L')}L${isLive ? pts[pts.length - 1]![0] : start + w} ${pts[pts.length - 1]![1]}`} className="hw-trace" />}
                <rect x={start} y={6} width={w} height={3} rx={1.5} fill={color(r.tag)} className="hw-sgbar" />
                <rect x={start} y={5} width={w} height={5} rx={2.5} fill={color(r.tag)} className="hw-sgbar-on" />
                {name && !compact && <text x={start} y={22} className="hw-labq hw-sgname">{name}</text>}
                {w > 36 && !compact && <text x={start} y={H - 6} className="hw-ax">{hhmm(r.from)}</text>}
                {isLive && pts.length > 0 && <>
                  <circle cx={pts[pts.length - 1]![0]} cy={pts[pts.length - 1]![1]} r={4.5} className="hw-nowdot" />
                  <text x={pts[pts.length - 1]![0] - 2} y={pts[pts.length - 1]![1] - 10} textAnchor="end" className="hw-lab hw-txthalo hw-nospot">now</text>
                </>}
              </g>
            );
          })}
          <SpotMarks g={marks} top={T} bottom={H - B} />
          <rect x={0} y={0} width={W} height={H} fill="transparent" className="hw-hit" onPointerMove={point} onPointerLeave={() => setSpot(null)}
            onClick={(e) => { const p = pick(e); if (p) onOpen(p.g.r.id); }} />
        </svg>
      )}
    </div>
  );
}

/** TODAY (F38): the whole day as one ribbon: sleep, the calmest hours, the sessions in their tag colours, now. */
export function DayRibbon({ rows, best, sleep, nowMin, color, onRead }: { rows: SessionRow[]; best: BestHours | null; sleep: Array<[number, number]>; nowMin: number | null; color: (tag: string | null) => string; onRead?: Read }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  const box = useRef<SVGRectElement | null>(null);
  const L = 12, R = 12, x = (m: number): number => L + (m / 1440) * (W - L - R), y0 = 6, h = Math.max(12, H - 28);
  // the session or night under the pointer gets a box: one rect, moved by its attributes
  const { set: setSpot, marks } = useSpot(onRead, (s) => {
    const b = box.current; if (!b) return;
    setAttr(b, 'visibility', s?.box ? 'visible' : 'hidden');
    if (!s?.box) return;
    const [p, q, sess] = s.box;
    setAttr(b, 'x', (x(p) - 1).toFixed(1)); setAttr(b, 'y', String(y0 + (sess ? 2 : -1)));
    setAttr(b, 'width', (Math.max(4, x(q) - x(p)) + 2).toFixed(1)); setAttr(b, 'height', String(sess ? h - 4 : h + 2)); setAttr(b, 'rx', sess ? '3' : '5');
  });
  const ticks: number[] = []; for (let hr = 0; hr <= 24; hr += W < 420 ? 6 : 3) ticks.push(hr);
  const point = (e: React.PointerEvent): void => {
    if (W <= L + R) return;
    const px = across(e) * W, t = clamp(((px - L) / (W - L - R)) * 1440, 0, 1439), t5 = Math.round(t / 5) * 5;
    const r = rows.find((s) => t >= s.from && t <= s.to);
    const s = r ? null : sleep.find(([a, b]) => t >= a && t <= b);
    const inBest = !!best && t >= best.from && t < best.to;
    setSpot({
      key: r ? `s${r.id}:${t5}` : s ? `z${s[0]}:${t5}` : `f${Math.round(t / 15)}`,
      x: x(r || s ? t5 : Math.round(t / 15) * 15), y: null, box: r ? [r.from, r.to, true] : s ? [s[0], s[1], false] : undefined,
      say: r ? { head: r.name, parts: [plainPart(`${hhmm(r.from)}–${hhmm(r.to)}`)] }
        : s ? { head: 'Asleep', parts: [plainPart(`${hhmm(s[0])}–${hhmm(s[1])}`)] }
        : { head: hhmm(Math.round(t / 15) * 15), parts: [plainPart(inBest ? 'in your calmest hours' : 'no work')] },
    });
  };
  return (
    <div className="hw-plot" ref={ref}>
      {W > 0 && H > 26 && (
        <svg width={W} height={H} role="img" aria-label="When you slept and worked this day">
          <rect x={L} y={y0} width={W - L - R} height={h} rx={4} className="hw-track" />
          {best && <rect x={x(best.from)} y={y0 - 3} width={x(best.to) - x(best.from)} height={h + 6} rx={4} className="hw-usual" />}
          {sleep.map(([a, b]) => <rect key={a} x={x(a)} y={y0} width={Math.max(2, x(b) - x(a))} height={h} rx={4} className="hw-sleepblock" />)}
          {rows.map((r) => <rect key={r.id} x={x(r.from)} y={y0 + 3} width={Math.max(2, x(r.to) - x(r.from))} height={h - 6} rx={2} fill={color(r.tag)} />)}
          {nowMin !== null && <line x1={x(nowMin)} x2={x(nowMin)} y1={y0 - 4} y2={y0 + h + 4} className="hw-nowline" />}
          {ticks.map((t) => <text key={t} x={x(t * 60)} y={H - 4} textAnchor={t === 0 ? 'start' : t === 24 ? 'end' : 'middle'} className="hw-ax">{String(t % 24).padStart(2, '0')}</text>)}
          <rect ref={box} x={0} y={0} width={0} height={0} className="hw-hbox" pointerEvents="none" visibility="hidden" />
          <SpotMarks g={marks} top={y0 - 4} bottom={y0 + h + 4} />
          <rect x={0} y={0} width={W} height={H} fill="transparent" onPointerMove={point} onPointerLeave={() => setSpot(null)} />
        </svg>
      )}
    </div>
  );
}

/** PATTERNS (F39): average effort while working, by weekday and hour; the calmest hours marked under it. */
export function WeekMap({ grid, best, onRead }: { grid: WeekGrid; best: BestHours | null; onRead?: Read }): JSX.Element {
  const root = useRef<HTMLDivElement | null>(null);
  // the cell under the pointer gets its ring, its day and hour go to ink: classes moved on the
  // existing cells (every hour's label is always there; the in-between ones show only while pointed)
  const { set: setSpot, plot } = useSpot(onRead, (s, prev) => {
    const el = root.current; if (!el) return;
    const mark = (sp: Spot | null, on: boolean): void => {
      if (!sp) return;
      const [di, hi] = sp.key.split(':');
      for (const q of [`[data-cell="${sp.key}"]`, `[data-day="${di}"]`, `[data-hour="${hi}"]`]) el.querySelector(q)?.classList.toggle('on', on);
    };
    mark(prev, false); mark(s, true);
  });
  const cols = `34px repeat(${grid.hours.length}, minmax(0, 1fr))`;
  const bFrom = best ? grid.hours.indexOf(best.from / 60) : -1, bTo = best ? grid.hours.indexOf(best.to / 60 - 1) : -1;
  return (
    <div ref={(el) => { root.current = el; plot.current = el; }} className="hw-plot hw-map" style={{ gridTemplateRows: `14px repeat(7, minmax(0, 1fr)) ${bFrom >= 0 ? '18px' : '0px'}` }} onPointerLeave={() => setSpot(null)}>
      <div className="hw-mr" style={{ gridTemplateColumns: cols }}><span />{grid.hours.map((h, hi) => <span key={h} data-hour={hi} className={h % 3 === 0 ? 'hw-hl' : 'hw-hl q'}>{String(h).padStart(2, '0')}</span>)}</div>
      {grid.days.map((d, di) => (
        <div key={d} className="hw-mr" style={{ gridTemplateColumns: cols }}>
          <span className="hw-dl" data-day={di}>{d}</span>
          {grid.load[di]!.map((v, hi) => (
            <span key={hi} className="hw-cell" data-cell={`${di}:${hi}`} style={{ background: v === null ? 'var(--paper-3)' : stepColor(v) }}
              onPointerEnter={() => setSpot({ key: `${di}:${hi}`, x: 0, y: null, say: { head: `${d} ${String(grid.hours[hi]).padStart(2, '0')}:00`, parts: [v === null ? plainPart('no work') : eff(v)] } })} />
          ))}
        </div>
      ))}
      {bFrom >= 0 && bTo >= bFrom && <div className="hw-mr hw-mr--best" style={{ gridTemplateColumns: cols }}><span /><span className="hw-bestmark" style={{ gridColumn: `${bFrom + 2} / ${bTo + 3}` }}>your calmest hours</span></div>}
    </div>
  );
}

/** PATTERNS (F40): your usual session, where its effort usually rises (a mark, not a reason to break). */
export function UsualChart({ usual, climbAt, onRead }: { usual: UsualPoint[]; climbAt: number | null; onRead?: Read }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  const { set: setSpot, marks } = useSpot(onRead);
  const L = 12, R = 12, T = 18, B = 20, top = topOf(usual.map((u) => u.hi));
  const x = (m: number): number => L + (m / 90) * (W - L - R), y = (v: number): number => T + (1 - Math.min(v, top) / top) * (H - T - B);
  const label = W - L - R > 200 ? `rises at ${climbAt} min` : `${climbAt} min`, right = climbAt !== null && x(climbAt) - L < label.length * 6.6;
  if (usual.length < 2) return <p className="hw-empty">This shows after a few sessions longer than 30 minutes.</p>;
  const point = (e: React.PointerEvent): void => {
    const m = Math.round((across(e) * 90) / 5) * 5, u = usual.find((p) => p.at === m);
    setSpot({ key: String(m), x: x(m), y: u ? y(u.mid) : null, say: { head: `${m} min`, parts: [u ? eff(u.mid) : plainPart('too few sessions')] } });
  };
  return (
    <div className="hw-plot" ref={ref}>
      {W > 0 && H > 40 && (
        <svg width={W} height={H} role="img" aria-label="Your usual effort by minutes into a session">
          <EffortAxis L={L} W={W - R} y={y} top={top} words={false} />
          <path d={`${path(usual.map((u) => [x(u.at), y(u.lo)]))}L${usual.slice().reverse().map((u) => `${x(u.at).toFixed(1)} ${y(u.hi).toFixed(1)}`).join('L')}Z`} className="hw-wash" />
          <path d={path(usual.map((u) => [x(u.at), y(u.mid)]))} className="hw-trace" />
          {climbAt !== null && <>
            <line x1={x(climbAt)} x2={x(climbAt)} y1={T - 6} y2={H - B} className="hw-climb" />
            <text x={x(climbAt) + (right ? 5 : -5)} y={T + 2} textAnchor={right ? 'start' : 'end'} className="hw-lab hw-txthalo hw-nospot">{label}</text>
          </>}
          {[0, 30, 60, 90].map((m) => <text key={m} x={x(m)} y={H - 5} textAnchor={m === 0 ? 'start' : m === 90 ? 'end' : 'middle'} className="hw-ax">{m}</text>)}
          <SpotMarks g={marks} top={T - 6} bottom={H - B} />
          <rect x={0} y={0} width={W} height={H} fill="transparent" onPointerMove={point} onPointerLeave={() => setSpot(null)} />
        </svg>
      )}
    </div>
  );
}

/** PATTERNS (F41): effort by kind of work. */
export function TagRows({ tags, color }: { tags: Array<{ tag: string; load: number; effort: string }>; color: (tag: string | null) => string }): JSX.Element {
  if (!tags.length) return <p className="hw-empty">This shows after a few sessions of each kind of work.</p>;
  return (
    <div className="hw-tagrows">
      {tags.map((t) => (
        <div key={t.tag} className="hw-tr">
          <span>{cap(t.tag)}</span><span className="hw-trw">{t.effort}</span>
          <span className="hw-trb"><i style={{ width: `${t.load}%`, background: color(t.tag) }} /></span>
        </div>
      ))}
    </div>
  );
}

/** PATTERNS (F41): effort the day after, by hours slept. */
export function SleepBars({ buckets, onRead }: { buckets: SleepBucket[]; onRead?: Read }): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  // the bar under the pointer stays, the others dim (by the plot's data-spot and the bar's class)
  const { set: setSpot } = useSpot(onRead, (s, prev) => {
    const el = ref.current; if (!el) return;
    setAttr(el, 'data-spot', s ? '' : null);
    if (prev) el.querySelector(`[data-bar="${prev.key}"]`)?.classList.remove('on');
    if (s) el.querySelector(`[data-bar="${s.key}"]`)?.classList.add('on');
  });
  const L = 6, R = 6, T = 16, B = 20, bw = (W - L - R) / Math.max(1, buckets.length), y = (v: number): number => T + (1 - v / 100) * (H - T - B);
  return (
    <div className="hw-plot" ref={ref}>
      {W > 0 && H > 40 && (
        <svg width={W} height={H} role="img" aria-label="Effort the day after, by hours slept" onPointerLeave={() => setSpot(null)}>
          {buckets.map((b, i) => {
            const cx = L + i * bw, w = Math.min(24, bw * 0.5), x0 = cx + (bw - w) / 2, lab = b.label.replace(' to ', '–').replace(' or more', '+').replace('under ', '< ');
            return (
              <g key={b.label} className="hw-sbar" data-bar={i}
                onPointerEnter={() => setSpot({ key: String(i), x: 0, y: null, say: { head: b.label, parts: b.load === null ? [plainPart('too few days')] : [eff(b.load), namePart(`${b.days} days`)] } })}>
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

/** A minute span of the day, [from, to). */
export type MinRange = [number, number];
const TICK_STEPS = [5, 10, 15, 30, 60, 120, 180, 360];

/** TODAY (F54): heart rate through the day, minute by minute. Drag across it to zoom
 *  into a stretch (a game, a lecture), double-click for the whole day again. Your
 *  sessions and sleep sit under the line, so a rise can be placed. */
export function HeartChart({ minutes, calm, rows, sleep, nowMin, color, range, onRange, onRead }: {
  minutes: ReadonlyArray<number | null>; calm: number | null; rows: SessionRow[]; sleep: Array<[number, number]>; nowMin: number | null;
  color: (tag: string | null) => string; range: MinRange; onRange: (r: MinRange) => void; onRead?: Read;
}): JSX.Element {
  const [ref, { width: W, height: H }] = useElementSize<HTMLDivElement>();
  const { set: setSpot, marks } = useSpot(onRead);
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const [a, b] = range, span = Math.max(1, b - a);
  // a short cell (a small Station slot) keeps the line and the times, and drops the bpm labels and session strip
  const tiny = H < 90;
  const L = tiny ? 8 : 34, R = tiny ? 8 : 10, T = tiny ? 4 : 10, B = tiny ? 18 : 30, band = tiny ? 0 : 6;
  const x = (m: number): number => L + ((m - a) / span) * (W - L - R);
  const minAt = (px: number): number => clamp(a + ((px - L) / Math.max(1, W - L - R)) * span, a, b);
  // the points drawn: every minute when zoomed in, else the mean of each bucket (about one per 2 px)
  const per = Math.max(1, Math.ceil(span / Math.max(40, (W - L - R) / 2)));
  const pts: Array<[number, number | null]> = [];
  for (let m = a; m < b; m += per) {
    let sum = 0, n = 0;
    for (let i = m; i < Math.min(b, m + per); i++) { const v = minutes[i]; if (v !== null && v !== undefined) { sum += v; n++; } }
    pts.push([m + (per - 1) / 2, n ? sum / n : null]);
  }
  const vals = pts.map((p) => p[1]).filter((v): v is number => v !== null);
  const lo = vals.length ? Math.floor((Math.min(...vals, calm ?? Infinity) - 5) / 10) * 10 : 50;
  const hi = vals.length ? Math.ceil((Math.max(...vals, calm ?? -Infinity) + 5) / 10) * 10 : 100;
  const yb = H - B - (tiny ? 0 : band + 6);
  const y = (v: number): number => T + (1 - (v - lo) / Math.max(1, hi - lo)) * (yb - T);
  // the line breaks where the watch has no minutes (more than 3 in a row)
  let d = '', prev: number | null = null;
  for (const [m, v] of pts) {
    if (v === null) continue;
    d += `${prev !== null && m - prev <= Math.max(3, per * 1.5) ? 'L' : 'M'}${x(m).toFixed(1)} ${y(v).toFixed(1)}`;
    prev = m;
  }
  const grid: number[] = []; const gStep = hi - lo > 60 ? 20 : 10; for (let v = lo + gStep; v < hi; v += gStep) grid.push(v);
  const tStep = TICK_STEPS.find((s) => (span / s) * 64 <= W - L - R) ?? 360;
  const ticks: number[] = []; for (let t = Math.ceil(a / tStep) * tStep; t <= b; t += tStep) ticks.push(t);
  const clock = (m: number): string => hhmm(Math.min(1439, Math.round(m)));
  const pxOf = (e: React.PointerEvent): number => across(e) * W;
  const point = (e: React.PointerEvent): void => {
    if (W <= L + R) return;
    const px = pxOf(e), t = Math.round(minAt(px));
    if (drag) { setDrag([drag[0], t]); }
    // the nearest minute that has a reading, within a few minutes
    let at = -1;
    for (let k = 0; k <= Math.max(3, per); k++) { if (minutes[t - k] != null) { at = t - k; break; } if (minutes[t + k] != null) { at = t + k; break; } }
    const r = rows.find((s) => t >= s.from && t <= s.to);
    const z = !r ? sleep.find(([p, q]) => t >= p && t <= q) : undefined;
    const where: ReadPart[] = r ? [namePart(r.name)] : z ? [namePart('asleep')] : [];
    setSpot(at < 0
      ? { key: `n${t}`, x: x(t), y: null, say: { head: clock(t), parts: [plainPart('no reading'), ...where] } }
      : { key: `h${at}`, x: x(at), y: y(minutes[at]!), say: { head: clock(at), parts: [{ text: `${minutes[at]} bpm`, kind: 'value' }, ...where] } });
  };
  const down = (e: React.PointerEvent): void => {
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const t = Math.round(minAt(pxOf(e))); setDrag([t, t]);
  };
  const up = (): void => {
    if (!drag) return;
    const p = Math.min(drag[0], drag[1]), q = Math.max(drag[0], drag[1]);
    setDrag(null);
    if (q - p >= 10) onRange([p, q]);
  };
  if (!minutes.some((v) => v !== null)) return <p className="hw-empty">No heart rate for this day yet. It shows after your phone has sent the watch's data and KRNL0 has synced.</p>;
  return (
    <div className="hw-plot hw-heart" ref={ref} data-dragging={drag ? '' : undefined}>
      {W > 0 && H > 36 && (
        <svg width={W} height={H} role="img" aria-label={`Heart rate from ${clock(a)} to ${clock(b)}`}>
          {!tiny && grid.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="hw-gl" /><text x={L - 6} y={y(v) + 3.5} textAnchor="end" className="hw-ax">{v}</text></g>)}
          {sleep.map(([p, q]) => q > a && p < b && <rect key={`z${p}`} x={x(Math.max(a, p))} y={T} width={Math.max(1, x(Math.min(b, q)) - x(Math.max(a, p)))} height={yb - T} className="hw-heart-sleep" />)}
          {calm !== null && calm > lo && calm < hi && <>
            <line x1={L} x2={W - R} y1={y(calm)} y2={y(calm)} className="hw-heart-calm" />
            <text x={W - R} y={y(calm) - 4} textAnchor="end" className="hw-labq hw-txthalo">your calm {Math.round(calm)}</text>
          </>}
          <path d={d} className="hw-heart-line" />
          {!tiny && rows.map((r) => r.to > a && r.from < b && <rect key={r.id} x={x(Math.max(a, r.from))} y={yb + 6} width={Math.max(2, x(Math.min(b, r.to)) - x(Math.max(a, r.from)))} height={band} rx={2} fill={color(r.tag)} />)}
          {nowMin !== null && nowMin > a && nowMin < b && <line x1={x(nowMin)} x2={x(nowMin)} y1={T} y2={yb + 6 + band} className="hw-nowline" />}
          {ticks.map((t) => <text key={t} x={x(t)} y={H - (tiny ? 3 : 8)} textAnchor={x(t) < L + 16 ? 'start' : x(t) > W - R - 16 ? 'end' : 'middle'} className="hw-ax">{clock(t === 1440 ? 1439 : t)}</text>)}
          {drag && Math.abs(drag[1] - drag[0]) > 0 && <rect x={x(Math.min(...drag))} y={T} width={Math.abs(x(drag[1]) - x(drag[0]))} height={yb - T} className="hw-heart-sel" />}
          <SpotMarks g={marks} top={T} bottom={yb} />
          <rect x={0} y={0} width={W} height={H} fill="transparent" className="hw-heart-hit"
            onPointerMove={point} onPointerDown={down} onPointerUp={up} onPointerCancel={() => setDrag(null)}
            onPointerLeave={() => { if (!drag) setSpot(null); }} onDoubleClick={() => onRange([0, 1440])} />
        </svg>
      )}
    </div>
  );
}
