// The Analytics pictures (Decision 78). Each draws at its real pixel size
// (measured by the chapter), answers the pointer in the chapter's title row
// (a mark under the pointer carries `data-read`, or the picture sends a
// richer line itself), and keeps
// every label in its own clear space: a label that would collide is dropped,
// never stacked.

import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import type { DayLine, DaySpan, DayTick } from '../../../analytics/days';
import { hourWindow, weekBoard } from '../../../analytics/days';
import type { DayBucket } from '../../../analytics/types';
import type { TagDay, TagItem, TagSlice } from '../../../analytics/tags';
import type { DayPlanActual, TaskEstimate } from '../../../analytics/estimates';
import type { AnalyticsEmphasis } from './types';
import { Chevron, MON, MONL, WD, WDL, clock, dLong, dMonth, dShort, hh, hm, localPoint, type Read } from './kit';
import { setAttr } from '../readout';

const stop = (e: React.SyntheticEvent) => e.stopPropagation();
const f1 = (n: number): string => n.toFixed(1);
const cut = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const TICK = 11;
/** A generous width for an axis label at TICK size (no layout read; never too small). */
const labelW = (s: string, bold: boolean): number => s.length * (bold ? 7 : 6.5);

export interface HabitInfo { id: string; name: string; color: string }

/** Was the task ticked inside one of the day's focus sessions? */
const inFocus = (l: DayLine, t: number): boolean => l.spans.some((s) => t >= s.a && t <= s.b);
/** A check mark of width `s`, its middle at (x, y). */
const tickPath = (x: number, y: number, s: number): string => `M${f1(x - s / 2)} ${f1(y)}L${f1(x - s / 8)} ${f1(y + s * 0.35)}L${f1(x + s / 2)} ${f1(y - s * 0.35)}`;
/** "2h10", "45m": a focus total for a narrow column. */
const hmShort = (min: number): string => { const m = Math.max(0, Math.round(min)); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`; };

// ── Overview: every day a column of light ─────────────────────────────────

export function DayColumns({ lines, prev, emphasis, todayMarked, openIndex, onOpen, compact, width: W, height: H, habits, onRead }: {
  lines: readonly DayLine[]; prev: readonly DayLine[] | null; emphasis: AnalyticsEmphasis | null; todayMarked: boolean;
  openIndex: number | null; onOpen: (i: number | null) => void; compact: boolean; width: number; height: number; habits: readonly HabitInfo[]; onRead?: Read | undefined;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  // What is pointed at moves two always-mounted marks by their attributes and writes the
  // title row's readout: no state, so pointing never re-renders the picture (readout.tsx).
  const hov = useRef<string | null>(null);
  const colMark = useRef<SVGRectElement>(null);
  const hourMark = useRef<SVGLineElement>(null);
  const fold = lines.length > 92;
  const cols = useMemo(() => {
    if (!fold) return lines.map((l) => [l]);
    const out: DayLine[][] = [];
    for (let i = lines.length; i > 0; i -= 7) out.unshift(lines.slice(Math.max(0, i - 7), i));
    return out;
  }, [lines, fold]);
  // The hours drawn: the ones with focus, widened to every task ticked, so a late task never sits at the edge.
  const win = hourWindow(prev ? [...lines, ...prev] : lines);
  const tickHours = fold ? [] : lines.flatMap((l) => l.done.map((d) => d.t));
  const h0 = Math.max(0, Math.min(win.h0, ...tickHours.map((t) => Math.floor(t))));
  const h1 = Math.min(24, Math.max(win.h1, ...tickHours.map((t) => Math.ceil(t + 0.01))));
  const n = Math.max(1, cols.length), aL = 28, top = compact ? 4 : 8;
  // Under each day: its name, its focus and the tasks it finished, where a day is wide enough to say so.
  const perDay = !compact && !fold && Math.max(10, W - aL) / n >= 30;
  const aB = compact ? 0 : perDay ? 44 : 18;
  const pw = Math.max(10, W - aL), ph = Math.max(10, H - aB - top), pitch = pw / n;
  // Each day is one slim track, top to bottom (owner, 2026-12-12: thin, not blocks); a tick must fit on it.
  const tw = Math.max(2, Math.min(12, pitch * (n > 60 ? 0.7 : 0.4)));
  const y = (h: number): number => top + ((Math.min(h1, Math.max(h0, h)) - h0) / (h1 - h0)) * ph;
  const focusFill = emphasis === 'tasks' ? 'var(--an-quiet)' : 'var(--an-focus)';
  const focusOp = emphasis === 'tasks' ? 0.45 : 1;
  const step = h1 - h0 > 12 ? 3 : 2;

  const grid: ReactNode[] = [];
  for (let h = Math.ceil(h0 / step) * step; h <= h1; h += step) {
    grid.push(<line key={`g${h}`} x1={aL} x2={W} y1={f1(y(h))} y2={f1(y(h))} stroke="var(--an-line)" />);
    if (y(h) >= 8 && y(h) + 5 <= H) grid.push(<text key={`t${h}`} x={aL - 7} y={f1(y(h) + 3.8)} textAnchor="end" fontSize={TICK} fill="var(--an-ink-3)">{String(h % 24).padStart(2, '0')}</text>);
  }
  const labels: ReactNode[] = [];
  if (perDay) {
    // Three short lines under each day, each the longest form that fits its column, or nothing.
    const fit = (room: number, ...forms: string[]): string | null => forms.find((s) => labelW(s, false) <= room) ?? null;
    cols.forEach((c, i) => {
      const l = c[0]!, x = aL + (i + 0.5) * pitch, room = pitch - 6, today = todayMarked && i === n - 1, d = String(Number(l.date.slice(8, 10)));
      const name = today ? (labelW('Today', true) <= room ? 'Today' : d) : fit(room, `${WD[l.dow]} ${d}`, d);
      const t = l.done.length;
      const focus = l.focusMin > 0 ? fit(room, hm(l.focusMin), hmShort(l.focusMin)) : '–';
      const done = t > 0 ? fit(room, `${t} done`, `${t}`) : null;
      const base = top + ph + 14;
      if (name) labels.push(<text key={`l${i}`} x={f1(x)} y={f1(base)} textAnchor="middle" fontSize={TICK} fill={today ? 'var(--an-ink)' : 'var(--an-ink-3)'} fontWeight={today ? 600 : 400}>{name}</text>);
      if (focus) labels.push(<text key={`f${i}`} x={f1(x)} y={f1(base + 13)} textAnchor="middle" fontSize={10.5} fill={l.focusMin > 0 ? 'var(--an-ink-2)' : 'var(--an-ink-4)'} data-testid={`analytics-day-focus-${i}`}>{focus}</text>);
      if (done) labels.push(<text key={`d${i}`} x={f1(x)} y={f1(base + 26)} textAnchor="middle" fontSize={10.5} fill="var(--an-ink-3)" data-testid={`analytics-day-done-${i}`}>{done}</text>);
    });
  } else if (aB) {
    // Each label keeps clear of its neighbour and of the last one (Today, at
    // the right edge), measured by its own width, not a fixed guess.
    let lastRight = aL - 6; // the first label stays clear of the hour axis too
    const endText = todayMarked ? 'Today' : dMonth(cols[n - 1]![cols[n - 1]!.length - 1]!.date);
    const endLeft = aL + n * pitch - labelW(endText, true);
    cols.forEach((c, i) => {
      const d = c[0]!.date, last = i === n - 1, x = aL + (i + 0.5) * pitch;
      const want = last || (fold ? Number(d.slice(8, 10)) <= 7 : n <= 31 ? (new Date(`${d}T12:00:00`).getDay() === 1) : d.endsWith('-01'));
      if (!want) return;
      const text = last ? endText : fold || n > 31 ? MON[Number(d.slice(5, 7)) - 1] ?? '' : dMonth(d);
      const half = labelW(text, false) / 2;
      if (!last && (x - half < lastRight + 10 || x + half > endLeft - 10)) return;
      lastRight = x + half;
      labels.push(<text key={`l${i}`} x={f1(last ? x + pitch / 2 : x)} y={H - 4} textAnchor={last ? 'end' : 'middle'} fontSize={TICK} fill={last ? 'var(--an-ink)' : 'var(--an-ink-3)'} fontWeight={last ? 600 : 400}>{text}</text>);
    });
  }

  const marks: ReactNode[] = [];
  cols.forEach((c, i) => {
    const cx = aL + (i + 0.5) * pitch, tx = cx - tw / 2;
    if (!fold) {
      const l = c[0]!;
      marks.push(<rect key={`k${i}`} x={f1(tx)} y={f1(top)} width={f1(tw)} height={f1(ph)} rx={f1(tw / 2)} fill="var(--an-track)" />);
      const p = prev?.[i];
      p?.spans.forEach((s, k) => { const y0 = y(s.a), y1 = Math.max(y0 + 3, y(s.b)); marks.push(<rect key={`p${i}-${k}`} x={f1(tx - 1.5)} y={f1(y0)} width={f1(tw + 3)} height={f1(y1 - y0)} rx={Math.min(tw / 2 + 1.5, 6)} fill="none" stroke="var(--an-ink-3)" strokeOpacity={0.55} />); });
      // Every session at its exact length; back-to-back sessions keep a hairline between them.
      l.spans.forEach((s, k) => {
        const y0 = y(s.a) + 0.5, y1 = Math.max(y0 + 2, y(s.b) - 0.5);
        marks.push(<rect key={`s${i}-${k}`} x={f1(tx)} y={f1(y0)} width={f1(tw)} height={f1(y1 - y0)} rx={f1(Math.min(tw / 2, (y1 - y0) / 2))} fill={focusFill} fillOpacity={focusOp} data-mark="focus" />);
      });
      // A finished task is a tick on its day's track at the minute it was ticked: cut out of
      // the focus block when it was finished while focusing, in ink on the empty track otherwise.
      // A track too slim for a tick gets a short notch across it instead.
      if (n <= 92) l.done.forEach((d, k) => {
        const ty = y(d.t), on = inFocus(l, d.t), quiet = emphasis === 'focus';
        const ink = quiet ? 'var(--an-quiet)' : 'var(--an-ink)';
        const where = on ? 'focus' : 'track';
        if (tw >= 9) {
          const s = tw - 3;
          marks.push(<path key={`d${i}-${k}`} d={tickPath(cx, ty, s)} fill="none" stroke={on ? 'var(--an-bg)' : ink} strokeOpacity={on && quiet ? 0.55 : 1} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" data-mark="tick" data-in={where} />);
        } else {
          marks.push(<g key={`d${i}-${k}`} data-mark="tick" data-in={where}>
            <line x1={f1(tx - 2)} x2={f1(tx + tw + 2)} y1={f1(ty)} y2={f1(ty)} stroke="var(--an-bg)" strokeWidth={3.4} strokeLinecap="round" />
            <line x1={f1(tx - 1.5)} x2={f1(tx + tw + 1.5)} y1={f1(ty)} y2={f1(ty)} stroke={ink} strokeWidth={1.4} strokeLinecap="round" />
          </g>);
        }
      });
    } else {
      const q = (h1 - h0) * 4, bins = Array<number>(q).fill(0);
      c.forEach((l) => l.spans.forEach((s) => { for (let k = Math.max(0, Math.floor((s.a - h0) * 4)); k < Math.min(q, Math.ceil((s.b - h0) * 4)); k++) bins[k]! += 1; }));
      bins.forEach((v, k) => { if (v) marks.push(<rect key={`q${i}-${k}`} x={f1(tx)} y={f1(top + (k / q) * ph)} width={f1(tw)} height={f1(ph / q + 0.3)} fill={focusFill} fillOpacity={(focusOp * (0.15 + 0.85 * Math.min(1, v / 4))).toFixed(2)} />); });
    }
  });
  const todayBand = todayMarked ? <rect x={f1(aL + (n - 1) * pitch + 1)} y={0} width={f1(pitch - 2)} height={f1(perDay ? H : ph + top)} rx={4} fill="var(--an-ink)" fillOpacity={0.05} /> : null;
  const openCol = openIndex !== null && !fold ? openIndex : null;

  /** The session or task under the pointer's height in a day, if any (a task wins: it is the smaller mark). */
  const markAt = (l: DayLine, py: number): { tick: DayTick } | { span: DaySpan } | null => {
    let best: DayTick | null = null, dist = 6;
    for (const d of l.done) { const dd = Math.abs(y(d.t) - py); if (dd <= dist) { best = d; dist = dd; } }
    if (best) return { tick: best };
    const s = l.spans.find((sp) => py >= y(sp.a) - 2 && py <= Math.max(y(sp.a) + 2, y(sp.b)) + 2);
    return s ? { span: s } : null;
  };
  const point = (p: { col: number; hour: number; py: number } | null): void => {
    const pointed = p && cols[p.col] && openCol === null ? p : null;
    const mk = pointed && !fold ? markAt(cols[pointed.col]![0]!, pointed.py) : null;
    const mkKey = mk ? ('tick' in mk ? `t${mk.tick.t}:${mk.tick.taskId}` : `s${mk.span.a}`) : '';
    const key = pointed ? `${pointed.col}:${pointed.hour}:${n}:${mkKey}` : null;
    if (key === hov.current) return;
    hov.current = key;
    const cm = colMark.current, hm2 = hourMark.current;
    if (cm) setAttr(cm, 'visibility', pointed ? 'visible' : 'hidden');
    if (hm2) setAttr(hm2, 'visibility', pointed ? 'visible' : 'hidden');
    if (!pointed) { onRead?.(null); return; }
    const c = cols[pointed.col]!, cx = aL + (pointed.col + 0.5) * pitch, yy = y(pointed.hour + 0.5);
    if (cm) setAttr(cm, 'x', f1(cx - pitch / 2 + 1));
    if (hm2) { setAttr(hm2, 'y1', f1(yy)); setAttr(hm2, 'y2', f1(yy)); }
    const head = fold ? `Week of ${dMonth(c[0]!.date)}` : dShort(c[0]!.date);
    if (mk && 'tick' in mk) { onRead?.({ head, parts: [{ text: `Task done at ${clock(mk.tick.t)}${inFocus(c[0]!, mk.tick.t) ? ', while focusing' : ''}` }, { text: mk.tick.text || 'A task', kind: 'more' }] }); return; }
    if (mk && 'span' in mk) { onRead?.({ head, parts: [{ text: `Focus ${clock(mk.span.a)} to ${clock(mk.span.b)}, ${hm((mk.span.b - mk.span.a) * 60)}` }, { text: mk.span.label || 'No task', kind: 'more' }] }); return; }
    const m = c.reduce((a, l) => a + l.focusMin, 0), t = c.reduce((a, l) => a + l.done.length, 0);
    const at = cols.filter((cc) => cc.some((l) => l.spans.some((s) => s.a < pointed.hour + 1 && s.b > pointed.hour))).length;
    onRead?.({ head, parts: [{ text: `${m ? hm(m) : 'No focus'}, ${t} ${t === 1 ? 'task' : 'tasks'} done` }, { text: `${hh(pointed.hour)} on ${at} of ${n} ${fold ? 'weeks' : 'days'}`, kind: 'more' }] });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!svgRef.current) return;
    const [x, yy] = localPoint(e, svgRef.current, W, H);
    const i = Math.floor((x - aL) / pitch);
    if (i < 0 || i >= n || yy > top + ph + 4) { point(null); return; }
    point({ col: i, hour: Math.max(h0, Math.min(h1 - 1, Math.floor(h0 + (Math.max(0, yy - top) / ph) * (h1 - h0)))), py: yy });
  };
  // the picture drawn again (new data, size or an opened day) starts with nothing pointed
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { point(null); }, [W, H, lines, openCol]);
  useLayoutEffect(() => () => onRead?.(null), [onRead]);
  const total = lines.reduce((a, l) => a + l.focusMin, 0);
  return (
    <div className="an-fill" style={{ width: W, height: H }}>
      <svg ref={svgRef} className={`an-svg${fold ? '' : ' an-hit'}`} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" data-testid="analytics-day-columns"
        aria-label={fold
          ? `Each week as a column, ${hh(h0)} at the top to ${hh(h1)} at the bottom, darker where more days had focus. ${hm(total)} of focus in all.`
          : `Each day as a track, ${hh(h0)} at the top to ${hh(h1)} at the bottom: a solid block for each focus session, a tick at the minute a task was done. ${hm(total)} of focus in all.`}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={(e) => { if (e.pointerType !== 'touch') point(null); }}
        onClick={(e) => { stop(e); if (fold || !svgRef.current) return; const [x] = localPoint(e, svgRef.current, W, H); const col = Math.floor((x - aL) / pitch); if (col >= 0 && col < n) onOpen(col === openCol ? null : col); }}>
        {grid}
        {todayBand}
        {openCol !== null && <rect x={f1(aL + openCol * pitch + 1)} y={1} width={f1(pitch - 2)} height={f1(ph + top - 1)} rx={5} fill="var(--an-ink)" fillOpacity={0.07} stroke="var(--an-ink)" strokeOpacity={0.55} />}
        {marks}{labels}
        <rect ref={colMark} x={0} y={0} width={f1(Math.max(0, pitch - 2))} height={f1(ph + top)} rx={4} fill="var(--an-ink)" fillOpacity={0.08} pointerEvents="none" visibility="hidden" />
        <line ref={hourMark} x1={aL} x2={W} y1={0} y2={0} stroke="var(--an-ink)" strokeOpacity={0.35} pointerEvents="none" visibility="hidden" />
      </svg>
      {openCol !== null && lines[openCol] && <DayCard line={lines[openCol]!} habits={habits} today={todayMarked && openCol === lines.length - 1} onClose={() => onOpen(null)} onStep={(d) => onOpen(Math.max(0, Math.min(lines.length - 1, openCol + d)))} atStart={openCol === 0} atEnd={openCol === lines.length - 1} />}
    </div>
  );
}

function DayCard({ line, habits, today, onClose, onStep, atStart, atEnd }: { line: DayLine; habits: readonly HabitInfo[]; today: boolean; onClose: () => void; onStep: (d: number) => void; atStart: boolean; atEnd: boolean }) {
  const done = line.done.length;
  // In a short window the chapter scrolls: bring the whole card into view in
  // the chapter only (never scrollIntoView, which would also move the canvas).
  const cardRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = cardRef.current, box = card?.closest<HTMLElement>('.an-chapter');
    if (!card || !box || box.scrollHeight <= box.clientHeight) return;
    const c = card.getBoundingClientRect(), b = box.getBoundingClientRect(), k = b.height / box.clientHeight || 1;
    if (c.bottom > b.bottom) box.scrollTop += Math.min((c.bottom - b.bottom) / k + 6, (c.top - b.top) / k);
    else if (c.top < b.top) box.scrollTop -= (b.top - c.top) / k + 6;
  }, [line.date]);
  return (
    <div ref={cardRef} className="an-day nodrag" role="dialog" aria-label={dLong(line.date)} data-testid="analytics-day-card" onMouseDown={stop} onClick={stop}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}><h3>{today ? 'Today' : dLong(line.date)}</h3><div className="an-day__sum">{hm(line.focusMin)} of focus, {done} {done === 1 ? 'task' : 'tasks'} done</div></div>
        <button type="button" className="an-x" aria-label="Close" onClick={onClose}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      </div>
      <div style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto' }}>
        {line.spans.length === 0 && <p className="an-note">No focus this day.</p>}
        {line.spans.map((s, k) => (
          <div key={k} className="an-day__row" title={`${s.label || 'Focus without a task'}, ${clock(s.a)} to ${clock(s.b)}`}><span>{clock(s.a)}</span><span>{s.label || 'No task'}</span><span>{hm((s.b - s.a) * 60)}</span></div>
        ))}
      </div>
      {habits.length > 0 && <div className="an-chips">{habits.map((h) => { const on = line.habits.includes(h.id); return <span key={h.id} className="an-chip" data-on={on || undefined}><i style={{ background: on ? h.color : 'var(--an-line-2)' }} />{h.name}</span>; })}</div>}
      <div className="an-day__nav">
        <button type="button" disabled={atStart} onClick={() => onStep(-1)}><Chevron left />Day before</button>
        <button type="button" disabled={atEnd} onClick={() => onStep(1)}>Day after<Chevron /></button>
      </div>
    </div>
  );
}

// ── Rhythm: the week as a board of lights ─────────────────────────────────

export function LightBoard({ lines, best, compact, width: W, height: H, onRead }: { lines: readonly DayLine[]; best: { dow: number; hour: number } | null; compact: boolean; width: number; height: number; onRead?: Read | undefined }) {
  const svgRef = useRef<SVGSVGElement>(null);
  // the light under the pointer gets a ring (one always-mounted rect, moved by attributes) and its
  // words go to the title row; pointing never re-renders the board (readout.tsx)
  const hov = useRef<string | null>(null);
  const ring = useRef<SVGRectElement>(null);
  const B = useMemo(() => weekBoard(lines), [lines]);
  const { h0, h1 } = hourWindow(lines, 12);
  const cols = h1 - h0, aL = 34, aR = compact ? 0 : 58, aT = compact ? 0 : 30, aB = compact ? 0 : 18;
  const pw = Math.max(10, W - aL - aR), ph = Math.max(10, H - aT - aB), cwid = pw / cols, rh = ph / 7, maxR = Math.max(2, Math.min(cwid, rh) / 2 - 1.5);
  const peak = Math.max(1, ...B.focus.flat());
  const hourTasks = Array.from({ length: 24 }, (_, h) => B.tasks.reduce((a, r) => a + r[h]!, 0));
  const tmx = Math.max(1, ...hourTasks.slice(h0, h1));
  const avgDay = B.focus.map((r, d) => r.reduce((a, v) => a + v, 0) / Math.max(1, B.days[d]!));
  const g: ReactNode[] = [];
  for (let c = 0; c < cols; c++) {
    const h = h0 + c, cx = aL + (c + 0.5) * cwid;
    if (aT && hourTasks[h]! > 0) { const bh = (hourTasks[h]! / tmx) * (aT - 10); g.push(<rect key={`t${c}`} x={f1(cx - Math.min(5, cwid * 0.3))} y={f1(aT - 6 - bh)} width={f1(Math.min(10, cwid * 0.6))} height={f1(bh)} rx={2} fill="var(--an-tasks)" />); }
    for (let d = 0; d < 7; d++) {
      const v = B.focus[d]![h]!, fr = v / peak, cy = aT + (d + 0.5) * rh;
      g.push(<circle key={`c${c}-${d}`} cx={f1(cx)} cy={f1(cy)} r={f1(v ? Math.max(2, maxR * Math.sqrt(fr)) : 1.6)} fill={v ? 'var(--an-focus)' : 'var(--an-line-2)'} fillOpacity={v ? (0.35 + 0.65 * fr).toFixed(2) : 1} />);
      if (best && best.dow === d && best.hour === h) g.push(<circle key="best" cx={f1(cx)} cy={f1(cy)} r={f1(maxR + 0.8)} fill="none" stroke="var(--an-ink)" strokeWidth={1.2} />);
    }
    if (aB && h % 3 === 0) g.push(<text key={`x${c}`} x={f1(cx)} y={H - 3} textAnchor="middle" fontSize={TICK} fill="var(--an-ink-3)">{String(h).padStart(2, '0')}</text>);
  }
  for (let d = 0; d < 7; d++) {
    const cy = aT + (d + 0.5) * rh, isBest = best?.dow === d;
    g.push(<text key={`n${d}`} x={0} y={f1(cy + 3.8)} fontSize={11.5} fill={isBest ? 'var(--an-ink)' : 'var(--an-ink-3)'} fontWeight={isBest ? 600 : 400}>{WD[d]}</text>);
    if (aR) g.push(<text key={`a${d}`} x={W} y={f1(cy + 3.8)} textAnchor="end" fontSize={11.5} fill="var(--an-ink-2)">{hm(avgDay[d]!)}</text>);
  }
  if (aT) { g.push(<text key="tl" x={0} y={12} fontSize={TICK} fill="var(--an-ink-3)">Tasks done</text>); }
  if (aR) g.push(<text key="al" x={W} y={12} textAnchor="end" fontSize={TICK} fill="var(--an-ink-3)">A day</text>);
  const show = (p: { c: number; d: number } | null): void => {
    const key = p ? `${p.c}:${p.d}` : null;
    if (key === hov.current) return;
    hov.current = key;
    const r = ring.current;
    if (r) setAttr(r, 'visibility', p ? 'visible' : 'hidden');
    if (!p) { onRead?.(null); return; }
    const h = h0 + p.c, cx = aL + (p.c + 0.5) * cwid, cy = aT + (p.d + 0.5) * rh, v = B.focus[p.d]![h]!, tk = B.tasks[p.d]![h]!;
    // The ring sits a stroke's width inside the cell, so the edge of the picture never cuts it.
    if (r) { setAttr(r, 'x', f1(cx - cwid / 2 + 1)); setAttr(r, 'y', f1(cy - rh / 2 + 1)); }
    onRead?.({ head: `${WDL[p.d]}s ${hh(h)}`, parts: [{ text: `${v ? hm(v) : 'No focus'}, ${tk} ${tk === 1 ? 'task' : 'tasks'}` }] });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { show(null); }, [W, H, lines]);
  useLayoutEffect(() => () => onRead?.(null), [onRead]);
  // A tap on a touch screen sends no move, only a press: both point at a light.
  const point = (e: React.PointerEvent<SVGSVGElement>): void => {
    if (!svgRef.current) return;
    const [x, y] = localPoint(e, svgRef.current, W, H);
    const c = Math.floor((x - aL) / cwid), d = Math.floor((y - aT) / rh);
    show(c >= 0 && c < cols && d >= 0 && d < 7 ? { c, d } : null);
  };
  return (
    <div className="an-fill" style={{ width: W, height: H }}>
      <svg ref={svgRef} className="an-svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" data-testid="analytics-light-board"
        aria-label={`Each weekday as a row of lights, one an hour; a bigger, brighter light is more focus.${best ? ` Best day ${WDL[best.dow]}, best hour ${hh(best.hour)}, ringed.` : ''}`}
        onPointerMove={point} onPointerDown={point}
        onPointerLeave={(e) => { if (e.pointerType !== 'touch') show(null); }}>
        {g}
        <rect ref={ring} x={0} y={0} width={f1(Math.max(0, cwid - 2))} height={f1(Math.max(0, rh - 2))} rx={5} fill="none" stroke="var(--an-ink)" strokeOpacity={0.6} pointerEvents="none" visibility="hidden" />
      </svg>
    </div>
  );
}

// ── Rhythm: the year, a dot a day; focus each month ───────────────────────

export function YearDots({ days, compact, width: W, height: H }: { days: readonly DayBucket[]; compact: boolean; width: number; height: number }) {
  const list = days.slice(-364);
  if (list.length === 0) return <p className="an-empty">Your year shows up here, a dot a day.</p>;
  const lead = (new Date(`${list[0]!.date}T12:00:00`).getDay() + 6) % 7;
  const cells: Array<DayBucket | null> = [...Array<null>(lead).fill(null), ...list];
  const weeks = Math.ceil(cells.length / 7), aL = 30, aT = 16, pitch = Math.max(4, Math.min((W - aL) / weeks, 14)), r0 = pitch / 2 - 0.6;
  const mx = Math.max(1, ...list.map((d) => d.focusMin));
  const g: ReactNode[] = [];
  let lastMonthX = -1e9;
  cells.forEach((d, i) => {
    if (!d) return;
    const c = Math.floor(i / 7), w = i % 7, cx = aL + (c + 0.5) * pitch, cy = aT + (w + 0.5) * pitch, fr = d.focusMin / mx;
    g.push(<circle key={d.date} cx={f1(cx)} cy={f1(cy)} r={(d.focusMin ? Math.max(1.4, r0 * (0.45 + 0.55 * Math.sqrt(fr))) : 1.1).toFixed(2)} fill={d.focusMin ? 'var(--an-focus)' : 'var(--an-line-2)'} fillOpacity={d.focusMin ? (0.3 + 0.7 * fr).toFixed(2) : 1} data-read={`${dShort(d.date)}: ${d.focusMin ? hm(d.focusMin) : 'no focus'}`} />);
    if (d.date.endsWith('-01') && cx - pitch / 2 - lastMonthX > 24 && cx - pitch / 2 + 22 <= W) { lastMonthX = cx - pitch / 2; g.push(<text key={`m${d.date}`} x={f1(cx - pitch / 2)} y={11} fontSize={TICK} fill="var(--an-ink-3)">{MON[Number(d.date.slice(5, 7)) - 1]}</text>); }
  });
  (pitch * 2 >= 13 ? ['Mon', 'Wed', 'Fri', 'Sun'] : ['Mon', 'Sun']).forEach((l) => { const w = l === 'Mon' ? 0 : l === 'Wed' ? 2 : l === 'Fri' ? 4 : 6; g.push(<text key={`w${l}`} x={0} y={f1(aT + (w + 0.5) * pitch + 3.8)} fontSize={TICK} fill="var(--an-ink-3)">{l}</text>); });
  const gridH = aT + 7 * pitch + 6;
  if (!compact) {
    const mons = new Map<string, number>(); list.forEach((d) => mons.set(d.date.slice(0, 7), (mons.get(d.date.slice(0, 7)) ?? 0) + d.focusMin));
    const mv = [...mons.entries()], mm = Math.max(1, ...mv.map((v) => v[1])), barTop = gridH + 44, barH = Math.max(24, H - barTop - 22), bw = (W - aL) / Math.max(1, mv.length), ww = Math.min(24, bw * 0.6);
    const act = list.filter((d) => d.focusMin > 0 || d.taskCount > 0 || d.habitCount > 0).length;
    g.push(<text key="ft" x={0} y={gridH + 18} fontSize={12} fontWeight={600} fill="var(--an-ink-2)">Focus each month</text>);
    if (W > 420) g.push(<text key="fa" x={W} y={gridH + 18} textAnchor="end" fontSize={11.5} fill="var(--an-ink-3)">{`Active on ${act} of ${list.length} days, ${hm(list.reduce((a, d) => a + d.focusMin, 0))} in all`}</text>);
    mv.forEach(([k, v], i) => {
      const bh = (v / mm) * barH, x = aL + i * bw + bw * 0.2, best = v === mm;
      g.push(<rect key={`b${k}`} x={f1(x)} y={f1(barTop + barH - bh)} width={f1(ww)} height={f1(bh)} rx={3} fill="var(--an-focus)" fillOpacity={best ? 1 : 0.45} data-read={`${MONL[Number(k.slice(5, 7)) - 1]}: ${hm(v)}`} />);
      g.push(<text key={`bl${k}`} x={f1(x + ww / 2)} y={barTop + barH + 15} textAnchor="middle" fontSize={TICK} fill={best ? 'var(--an-ink)' : 'var(--an-ink-3)'}>{MON[Number(k.slice(5, 7)) - 1]![0]}</text>);
      if (best) g.push(<text key="bv" x={f1(x + ww / 2)} y={f1(barTop + barH - bh - 5)} textAnchor="middle" fontSize={TICK} fontWeight={600} fill="var(--an-ink)">{hm(v)}</text>);
    });
  }
  return <svg className="an-svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" data-testid="analytics-year-dots" aria-label="The last year, a dot a day, bigger and brighter with more focus, then focus each month.">{g}</svg>;
}

// ── Rhythm: how your days spread ──────────────────────────────────────────

function ColumnChart({ items, unit, color, width: w, height: h }: { items: ReadonlyArray<{ label: string; n: number }>; unit: string; color: string; width: number; height: number }) {
  const mx = Math.max(1, ...items.map((i) => i.n)), bw = w / Math.max(1, items.length);
  return (
    <svg className="an-svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={items.map((i) => `${i.label}: ${i.n} ${unit}`).join(', ')}>
      {items.map((it, i) => { const bh = (it.n / mx) * (h - 38), x = i * bw + bw * 0.18, ww = Math.min(26, bw * 0.64), top = it.n === mx;
        return <g key={it.label}><rect x={f1(x)} y={f1(h - 20 - bh)} width={f1(ww)} height={f1(Math.max(it.n ? 2 : 0, bh))} rx={4} fill={color} fillOpacity={top ? 1 : 0.5} /><text x={f1(x + ww / 2)} y={f1(h - 26 - bh)} textAnchor="middle" fontSize={TICK} fontWeight={top ? 600 : 400} fill="var(--an-ink-2)">{it.n}</text><text x={f1(x + ww / 2)} y={h - 4} textAnchor="middle" fontSize={10.5} fill="var(--an-ink-3)">{it.label}</text></g>; })}
      <line x1={0} x2={w} y1={h - 19.5} y2={h - 19.5} stroke="var(--an-line-2)" />
    </svg>
  );
}

export function Spread({ days, lines, width: W, height: H }: { days: readonly DayBucket[]; lines: readonly DayLine[]; width: number; height: number }) {
  const mins = days.map((d) => d.focusMin);
  const bins = ([[0, 1, 'None'], [1, 60, 'Under 1h'], [60, 120, '1–2h'], [120, 180, '2–3h'], [180, 240, '3–4h'], [240, Infinity, '4h+']] as const).map(([a, b, l]) => ({ label: l, n: mins.filter((m) => m >= a && m < b).length }));
  const groups = ([['Under 25m', 0, 25], ['25–49m', 25, 50], ['50–89m', 50, 90], ['90m+', 90, Infinity]] as const).map(([l, a, b]) => ({ label: l, n: lines.reduce((acc, x) => acc + x.spans.filter((s) => { const m = (s.b - s.a) * 60; return m >= a && m < b; }).length, 0) }));
  const tk = days.map((d) => d.taskCount), top = Math.min(Math.max(4, ...tk), 6);
  const taskBins = Array.from({ length: top + 1 }, (_, i) => ({ label: i === top ? `${i}+` : String(i), n: tk.filter((v) => (i === top ? v >= i : v === i)).length }));
  const withT = days.filter((d) => d.taskCount > 0), without = days.filter((d) => d.taskCount === 0);
  const av = (xs: readonly DayBucket[]) => (xs.length ? xs.reduce((a, d) => a + d.focusMin, 0) / xs.length : 0);
  // Wide: focus across the top, tasks and session lengths side by side under it. Narrow: one under the other.
  const wide = W >= 420, half = wide ? (W - 24) / 2 : W;
  const ch = wide ? Math.max(56, (H - 2 * 22 - 12 - 12 - 36) / 2) : Math.max(36, (H - 3 * 22 - 2 * 10 - 12 - 36) / 3);
  return (
    <div data-testid="analytics-spread" style={{ width: W, height: H, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div><div className="an-sec">Days, by how much you focused</div><ColumnChart items={bins} unit="days" color="var(--an-focus)" width={W} height={ch} /></div>
      <div style={{ display: 'flex', flexDirection: wide ? 'row' : 'column', gap: wide ? 24 : 10 }}>
        <div><div className="an-sec">Days, by tasks finished</div><ColumnChart items={taskBins} unit="days" color="var(--an-tasks)" width={half} height={ch} /></div>
        <div><div className="an-sec">Sessions, by how long they ran</div><ColumnChart items={groups} unit="sessions" color="var(--an-sessions)" width={half} height={ch} /></div>
      </div>
      <p className="an-note">On days you finished a task you focused <b>{hm(av(withT))}</b>; on days you didn&apos;t, <b>{hm(av(without))}</b>.</p>
    </div>
  );
}

// ── Time: a river from tags into tasks ────────────────────────────────────

export function River({ tags, items, days, showDays, compact, width: W, height: H }: { tags: readonly TagSlice[]; items: readonly TagItem[]; days: readonly TagDay[]; showDays: boolean; compact: boolean; width: number; height: number }) {
  if (tags.length === 0) return <p className="an-empty">Your time shows up here once you record focus on a task. <b>Start the Timer</b> on a task and its tag carries the minutes.</p>;
  const stripH = showDays && !compact ? 40 : 0, fh = H - (stripH ? stripH + 46 : 0);
  const rank = new Map(tags.map((t, i) => [t.id, i]));
  const flow = [...items].filter((it) => rank.has(it.tagId)).sort((a, b) => rank.get(a.tagId)! - rank.get(b.tagId)! || b.minutes - a.minutes);
  const all = Math.max(1, flow.reduce((a, t) => a + t.minutes, 0)), gapL = 4, gapR = 2;
  const scaleL = Math.max(0, fh - gapL * (tags.length - 1)) / all, scaleR = Math.max(0, fh - gapR * (flow.length - 1)) / all;
  const lw = W >= 640 ? 118 : 84, rw = W >= 640 ? 220 : 196, x0 = lw, x1 = W - rw, mx = (x0 + x1) / 2;
  const L = new Map<string, { y: number; h: number; used: number }>();
  let yL = 0; tags.forEach((t) => { L.set(t.id, { y: yL, h: t.minutes * scaleL, used: 0 }); yL += t.minutes * scaleL + gapL; });
  const g: ReactNode[] = []; const lab: ReactNode[] = [];
  let yR = 0;
  const colorOf = new Map(tags.map((t) => [t.id, t.color]));
  flow.forEach((it) => {
    const l = L.get(it.tagId)!, h = it.minutes * scaleR, hl = it.minutes * scaleL, ly = l.y + l.used; l.used += hl;
    const col = colorOf.get(it.tagId) ?? 'var(--an-quiet)';
    g.push(<path key={`f${it.key}`} d={`M${x0} ${f1(ly)}C${mx} ${f1(ly)} ${mx} ${f1(yR)} ${x1} ${f1(yR)}L${x1} ${f1(yR + h)}C${mx} ${f1(yR + h)} ${mx} ${f1(ly + hl)} ${x0} ${f1(ly + hl)}Z`} fill={col} fillOpacity={0.34} data-read={`${it.label}: ${hm(it.minutes)}`} />);
    g.push(<rect key={`r${it.key}`} x={x1} y={f1(yR)} width={4} height={f1(Math.max(1, h))} rx={1} fill={col} />);
    if (h >= 11) lab.push(<g key={`lt${it.key}`}><text x={x1 + 10} y={f1(yR + h / 2 + 3.8)} fontSize={11} fill="var(--an-ink-2)">{cut(it.label, W >= 640 ? 28 : 22)}</text><text x={W} y={f1(yR + h / 2 + 3.8)} textAnchor="end" fontSize={11} fill="var(--an-ink-3)">{hm(it.minutes)}</text></g>);
    yR += h + gapR;
  });
  tags.forEach((t) => {
    const l = L.get(t.id)!;
    g.push(<rect key={`tl${t.id}`} x={x0 - 4} y={f1(l.y)} width={4} height={f1(Math.max(1, l.h))} rx={1} fill={t.color} />);
    if (l.h >= 13) lab.push(<text key={`tn${t.id}`} x={0} y={f1(l.y + Math.min(l.h / 2, 9) + 3.8)} fontSize={11.5} fontWeight={600} fill="var(--an-ink)">{cut(t.label, W >= 640 ? 16 : 11)}</text>);
    if (l.h >= 36) lab.push(<text key={`tm${t.id}`} x={0} y={f1(l.y + 9 + 3.8 + 14)} fontSize={10.5} fill="var(--an-ink-3)">{hm(t.minutes)}</text>);
  });
  let strip: ReactNode = null;
  if (stripH) {
    const n = Math.max(1, days.length), bw = W / n, mxd = Math.max(1, ...days.map((d) => Object.values(d.minutes).reduce((a, v) => a + v, 0)));
    const rects: ReactNode[] = [];
    days.forEach((d, i) => { let yy = stripH; tags.forEach((t) => { const v = d.minutes[t.id] ?? 0; if (!v) return; const bh = (v / mxd) * (stripH - 2); yy -= bh; rects.push(<rect key={`${d.date}-${t.id}`} x={f1(i * bw + 0.6)} y={f1(yy)} width={f1(Math.max(0.8, bw - 1.2))} height={f1(Math.max(0.6, bh - 0.6))} fill={t.color} fillOpacity={0.85} data-read={`${dShort(d.date)}: ${t.label} ${hm(v)}`} />); }); });
    strip = <div style={{ marginTop: 16 }}><div className="an-sec">Each day, by tag</div><svg className="an-svg" width={W} height={stripH} viewBox={`0 0 ${W} ${stripH}`} role="img" data-testid="analytics-tag-days" aria-label="Focus each day, split by tag">{rects}</svg></div>;
  }
  return (
    <div style={{ width: W, height: H }}>
      <svg className="an-svg" width={W} height={Math.max(0, fh)} viewBox={`0 0 ${W} ${Math.max(1, fh)}`} role="img" data-testid="analytics-river" aria-label={`Your focus flowing from tags on the left into tasks on the right, widths by time. Top tag: ${tags[0]!.label}.`}>{g}{lab}</svg>
      {strip}
    </div>
  );
}

// ── Plans: each task, planned ring to spent dot ───────────────────────────

export function Dumbbells({ tasks, mix, compact, width: W, height: H }: { tasks: readonly TaskEstimate[]; mix: { taggedWorkMin: number; untaggedWorkMin: number; breakMin: number } | null; compact: boolean; width: number; height: number }) {
  const rows = tasks.filter((t) => t.plannedMin > 0 && t.trackedMin > 0).sort((a, b) => (b.trackedMin - b.plannedMin) - (a.trackedMin - a.plannedMin));
  if (rows.length === 0) return <p className="an-empty">Give a task a time estimate and work on it with the Timer: each task then shows <b>where you planned it and where you ended up</b>.</p>;
  const mixH = compact || !mix ? 0 : 66, listH = H - mixH - (compact ? 0 : 22) - 18;
  const nameW = W >= 640 ? 170 : 142, valW = W >= 640 ? 90 : 70, tw = Math.max(20, W - nameW - valW - 16), mx = Math.max(1, ...rows.map((r) => Math.max(r.plannedMin, r.trackedMin)));
  const rh = Math.max(19, Math.min(30, listH / rows.length)), shown = rows;
  const x = (m: number): number => nameW + 8 + (m / mx) * tw;
  const g: ReactNode[] = shown.map((r, i) => {
    const cy = i * rh + rh / 2, by = r.trackedMin - r.plannedMin, over = r.trackedMin > r.plannedMin * 1.05, col = over ? 'var(--an-over)' : 'var(--an-focus)', x0 = x(r.plannedMin), x1 = x(r.trackedMin);
    return (
      <g key={r.taskId} data-read={`${r.text}: planned ${hm(r.plannedMin)}, spent ${hm(r.trackedMin)}`}>
        <line x1={nameW + 8} x2={nameW + 8 + tw} y1={cy} y2={cy} stroke="var(--an-line)" />
        <line x1={f1(Math.min(x0, x1))} x2={f1(Math.max(x0, x1))} y1={cy} y2={cy} stroke={col} strokeWidth={3} strokeLinecap="round" strokeOpacity={over ? 0.9 : 0.55} />
        <circle cx={f1(x0)} cy={cy} r={4.5} fill="var(--an-bg)" stroke="var(--an-ink-2)" strokeWidth={1.6} />
        <circle cx={f1(x1)} cy={cy} r={4.5} fill={col} stroke="var(--an-bg)" strokeWidth={1.5} />
        <text x={0} y={cy + 3.8} fontSize={11.5} fill="var(--an-ink)">{cut(`${r.text}${r.deleted ? ' (deleted)' : ''}`, W >= 640 ? 26 : 21)}</text>
        <text x={W} y={cy + 3.8} textAnchor="end" fontSize={11.5} fill={over ? 'var(--an-ink)' : 'var(--an-ink-3)'} fontWeight={over ? 600 : 400}>{Math.abs(by) < 5 ? 'on plan' : `${by > 0 ? '+' : '−'}${hm(Math.abs(by))}`}</text>
      </g>
    );
  });
  const total = mix ? mix.taggedWorkMin + mix.untaggedWorkMin + mix.breakMin : 0;
  const parts: Array<[string, number, string]> = mix ? [['On a task', mix.taggedWorkMin, 'var(--an-focus)'], ['Not on a task', mix.untaggedWorkMin, 'var(--an-sessions)'], ['Breaks', mix.breakMin, 'var(--an-break)']] : [];
  return (
    <div style={{ width: W, height: H, display: 'flex', flexDirection: 'column' }} data-testid="analytics-dumbbells">
      {!compact && <div className="an-legend"><span><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="3.6" fill="none" stroke="var(--an-ink-2)" strokeWidth="1.5" /></svg>Planned</span><span><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="var(--an-focus)" /></svg>Spent</span><span><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="var(--an-over)" /></svg>Over plan</span></div>}
      <div style={{ marginTop: 4, height: Math.max(20, listH + 14), overflowY: 'auto', flex: 'none' }} data-testid="analytics-dumbbell-list">
        <svg className="an-svg" width={W} height={Math.round(shown.length * rh)} viewBox={`0 0 ${W} ${Math.max(1, Math.round(shown.length * rh))}`} role="img" aria-label={`Each task: a ring where you planned it, a dot where you ended up. ${rows.filter((r) => r.trackedMin > r.plannedMin * 1.05).length} took longer than planned.`}>{g}</svg>
      </div>
      {mixH > 0 && total > 0 && (
        <div style={{ marginTop: 10 }} data-testid="analytics-focus-mix">
          <div className="an-sec" style={{ display: 'flex', justifyContent: 'space-between' }}><span>Where the time went</span><span style={{ fontWeight: 400, color: 'var(--an-ink-3)' }}>{Math.round((mix!.taggedWorkMin / Math.max(1, mix!.taggedWorkMin + mix!.untaggedWorkMin)) * 100)}% on a task</span></div>
          <div style={{ display: 'flex', gap: 2, height: 26, borderRadius: 6, overflow: 'hidden' }}>
            {parts.filter((p) => p[1] > 0).map(([l, v, c]) => { const w = (W * v) / total; return <span key={l} title={`${l}: ${hm(v)}`} style={{ flex: v, background: c, display: 'flex', alignItems: 'center', padding: '0 8px', fontSize: 11.5, fontWeight: 600, color: 'var(--an-bg)', whiteSpace: 'nowrap', overflow: 'hidden' }}>{w - 18 > (l.length + hm(v).length + 2) * 6.6 ? `${l}, ${hm(v)}` : w - 16 > hm(v).length * 6.6 ? hm(v) : ''}</span>; })}
          </div>
        </div>
      )}
    </div>
  );
}

export function PlanDays({ days, todayMarked, width: W, height: H }: { days: readonly DayPlanActual[]; todayMarked: boolean; width: number; height: number }) {
  const n = Math.max(1, days.length), aL = 30, aB = 18, ph = Math.max(10, H - aB - 26), pitch = (W - aL) / n, bw = Math.min(16, pitch * 0.62);
  const mx = Math.max(60, ...days.map((d) => Math.max(d.plannedMin, d.workedMin))), topH = Math.ceil(mx / 60), y = (m: number): number => 26 + ph - (m / (topH * 60)) * ph;
  const g: ReactNode[] = [];
  for (let h = 0; h <= topH; h += Math.max(1, Math.ceil(topH / 4))) g.push(<g key={`h${h}`}><line x1={aL} x2={W} y1={f1(y(h * 60))} y2={f1(y(h * 60))} stroke="var(--an-line)" /><text x={aL - 6} y={f1(y(h * 60) + 3.8)} textAnchor="end" fontSize={TICK} fill="var(--an-ink-3)">{h}h</text></g>);
  days.forEach((d, i) => {
    const cx = aL + (i + 0.5) * pitch, within = d.plannedMin > 0 ? Math.min(d.workedMin, d.plannedMin) : d.workedMin, over = d.plannedMin > 0 ? Math.max(0, d.workedMin - d.plannedMin) : 0;
    g.push(<g key={d.date} data-read={`${dShort(d.date)}: planned ${hm(d.plannedMin)}, worked ${hm(d.workedMin)}`}>
      {d.plannedMin > 0 && <rect x={f1(cx - bw / 2 - Math.min(2, pitch * 0.15))} y={f1(y(d.plannedMin))} width={f1(bw + 2 * Math.min(2, pitch * 0.15))} height={f1(y(0) - y(d.plannedMin))} rx={4} fill="none" stroke="var(--an-ink-3)" strokeOpacity={0.7} />}
      {within > 0 && <rect x={f1(cx - bw / 2)} y={f1(y(within))} width={f1(bw)} height={f1(y(0) - y(within))} rx={3} fill="var(--an-focus)" />}
      {over > 0 && <rect x={f1(cx - bw / 2)} y={f1(y(within + over))} width={f1(bw)} height={f1(y(within) - y(within + over))} rx={3} fill="var(--an-over)" />}
      <rect x={f1(cx - pitch / 2)} y={26} width={f1(pitch)} height={ph} fill="transparent" /></g>);
  });
  let lastRight = aL - 6; // the first label stays clear of the hour axis too
  const nameOf = (d: DayPlanActual, last: boolean): string => (last && todayMarked ? 'Today' : n > 92 ? MON[Number(d.date.slice(5, 7)) - 1]! : dMonth(d.date));
  const endLeft = aL + n * pitch - labelW(nameOf(days[n - 1]!, true), true);
  days.forEach((d, i) => {
    const x = aL + (i + 0.5) * pitch, last = i === n - 1;
    const want = last || (n > 92 ? d.date.endsWith('-01') : new Date(`${d.date}T12:00:00`).getDay() === 1);
    if (!want) return;
    const text = nameOf(d, last), half = labelW(text, false) / 2;
    if (!last && (x - half < lastRight + 10 || x + half > endLeft - 10)) return;
    lastRight = x + half;
    g.push(<text key={`l${d.date}`} x={f1(last ? x + pitch / 2 : x)} y={H - 3} textAnchor={last ? 'end' : 'middle'} fontSize={TICK} fill={last ? 'var(--an-ink)' : 'var(--an-ink-3)'} fontWeight={last ? 600 : 400}>{text}</text>);
  });
  return (
    <div className="an-fill" style={{ width: W, height: H }}>
      <div className="an-legend" style={{ position: 'absolute', left: aL, top: 0 }}><span><i style={{ width: 10, height: 10, borderRadius: 3, border: '1px solid var(--an-ink-3)' }} />Planned</span><span><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--an-focus)' }} />Worked</span><span><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--an-over)' }} />Past the plan</span></div>
      <svg className="an-svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" data-testid="analytics-plan-days" aria-label="Each day: the time you planned as an outline, the time you worked filled in, any time past the plan in rust.">{g}</svg>
    </div>
  );
}

// ── Habits: strings of beads; a streak fuses into one bar ─────────────────

export function HabitBeads({ habits, lines, streak, showWeek, compact, width: W, height: H }: { habits: readonly HabitInfo[]; lines: readonly DayLine[]; streak: (id: string) => { current: number; best: number; unit: 'day' | 'week' }; showWeek: boolean; compact: boolean; width: number; height: number }) {
  if (habits.length === 0) return <p className="an-empty">Add a habit in <b>Habits</b> and every day you tick it shows up here as a bead.</p>;
  const n = lines.length, showN = Math.min(n, 91), list = lines.slice(n - showN);
  const per = habits.map((h) => {
    const on = lines.map((l) => l.habits.includes(h.id));
    const r = streak(h.id);
    return { h, on, cnt: on.filter(Boolean).length, current: r.current, best: r.best, unit: r.unit };
  }).sort((a, b) => b.current - a.current || b.cnt - a.cnt);
  const nameW = W >= 640 ? 130 : 108, endW = W >= 640 ? 118 : 74, tw = Math.max(20, W - nameW - endW - 12), step = tw / showN;
  const wantWeek = showWeek && !compact && H - (34 + per.length * 20) >= per.length * 30 + 16;
  const weekH = wantWeek ? 34 + per.length * 20 : 0;
  const room = Math.max(0, H - (compact ? 0 : 20) - weekH);
  const rowH = Math.max(22, Math.min(56, room / per.length)), bead = Math.min(rowH * 0.42, Math.max(3, step * 0.78));
  // Slim rows keep the name and the streak; the second line comes back with room.
  const lite = compact || rowH < 30;
  const g: ReactNode[] = [];
  per.forEach((p, ri) => {
    const on = p.on.slice(n - showN), y = ri * rowH + rowH / 2;
    let run = -1;
    for (let i = 0; i <= on.length; i++) {
      if (i < on.length && on[i]) { if (run < 0) run = i; continue; }
      if (run >= 0) { const len = i - run, x = nameW + run * step + (step - bead) / 2; g.push(<rect key={`${p.h.id}-${run}`} x={f1(x)} y={f1(y - bead / 2)} width={f1(len * step - (step - bead))} height={f1(bead)} rx={f1(bead / 2)} fill={p.h.color} fillOpacity={len >= 3 ? 1 : 0.7} data-read={`${p.h.name}: ${len} ${len === 1 ? 'day' : 'days'}${len > 1 ? ' in a row' : ''}`} />); run = -1; }
      if (i < on.length && !on[i]) g.push(<circle key={`${p.h.id}-o${i}`} cx={f1(nameW + i * step + step / 2)} cy={f1(y)} r={f1(Math.max(1, bead * 0.14))} fill="var(--an-line-2)" />);
    }
    g.push(<text key={`${p.h.id}-n`} x={0} y={f1(y - (lite ? -4 : 2))} fontSize={12} fontWeight={600} fill="var(--an-ink)">{cut(p.h.name, W >= 640 ? 18 : 15)}</text>);
    if (!lite) g.push(<text key={`${p.h.id}-c`} x={0} y={f1(y + 12)} fontSize={10.5} fill="var(--an-ink-3)">{`${p.cnt} of ${n} days`}</text>);
    g.push(<text key={`${p.h.id}-s`} x={W} y={f1(y + (lite ? 4 : -2))} textAnchor="end" fontSize={12.5} fontWeight={600} fill="var(--an-ink)">{p.current ? `${p.current} ${p.unit === 'week' ? (p.current === 1 ? 'week' : 'weeks') : (p.current === 1 ? 'day' : 'days')}` : 'none'}</text>);
    if (!lite) g.push(<text key={`${p.h.id}-b`} x={W} y={f1(y + 12)} textAnchor="end" fontSize={10.5} fill="var(--an-ink-3)">{`best ${p.best}`}</text>);
  });
  return (
    <div style={{ width: W, height: H, display: 'flex', flexDirection: 'column', gap: 2 }} data-testid="analytics-habit-beads">
      {/* One line, the 20 px the rows were measured around: a narrow window drops the weekday. */}
      {!compact && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: 20, whiteSpace: 'nowrap', overflow: 'hidden', marginLeft: nameW, marginRight: endW + 12, fontSize: TICK, color: 'var(--an-ink-3)' }}><span>{W < 420 ? dMonth(list[0]!.date) : dShort(list[0]!.date)}</span><span>Today</span></div>}
      <div style={{ flex: 'none', maxHeight: room, overflowY: per.length * rowH > room + 1 ? 'auto' : 'visible' }} data-testid="analytics-habit-list">
        <svg className="an-svg" width={W} height={Math.round(per.length * rowH)} viewBox={`0 0 ${W} ${Math.max(1, Math.round(per.length * rowH))}`} role="img" aria-label="Each habit as a string of beads, a bead a day; streaks fuse into bars.">{g}</svg>
      </div>
      {weekH > 0 && (
        <div data-testid="analytics-habit-week" style={{ display: 'grid', gridTemplateColumns: `${nameW}px repeat(7, minmax(0, 1fr)) ${endW + 12}px`, gap: 4, alignItems: 'center', fontSize: 10.5, color: 'var(--an-ink-3)', marginTop: 6 }}>
          <span className="an-sec" style={{ margin: 0 }}>By weekday</span>{WD.map((d, i) => <span key={d} title={WDL[i]} style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>{(W - nameW - endW - 12 - 24) / 7 < 24 ? d.slice(0, 2) : d}</span>)}<span />
          {per.map((p) => {
            const byd = Array<number>(7).fill(0), cnt = Array<number>(7).fill(0);
            lines.forEach((l, i) => { cnt[l.dow]! += 1; if (p.on[i]) byd[l.dow]! += 1; });
            return [
              <span key={`${p.h.id}-wn`} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.h.name}</span>,
              ...byd.map((v, d) => <span key={`${p.h.id}-w${d}`} title={`${p.h.name} on ${WDL[d]}s: ${v} of ${cnt[d]}`} style={{ height: 9, borderRadius: 3, background: p.h.color, opacity: cnt[d] ? 0.12 + (0.88 * v) / cnt[d]! : 0.1 }} />),
              <span key={`${p.h.id}-we`} />,
            ];
          })}
        </div>
      )}
    </div>
  );
}

