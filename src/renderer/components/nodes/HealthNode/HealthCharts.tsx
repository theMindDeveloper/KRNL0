// The Health window's charts (health-biometrics F21-F23), drawn at their real
// pixel size: the heartline, the nights, where sessions climb, a session's bars.

import { useState } from 'react';
import { useElementSize } from '../../../analytics/useElementSize';
import type { HealthDayDetail } from '../../../../shared/health/window';
import type { DaySummary } from '../../../../shared/health/engine';
import { loadOf } from '../../../../shared/health/session';

export const heatOf = (load: number): string => (load >= 75 ? 'var(--hw-hot)' : load >= 50 ? 'color-mix(in srgb, var(--hw-warm) 45%, var(--hw-hot))' : load >= 25 ? 'var(--hw-warm)' : 'var(--hw-calm)');
export const bandOf = (load: number): string => (load >= 75 ? 'very high' : load >= 50 ? 'high' : load >= 25 ? 'engaged' : 'calm');
export const TAG_COLORS: Record<string, string> = { study: 'var(--hw-t-study)', writing: 'var(--hw-t-writing)', code: 'var(--hw-t-code)', reading: 'var(--hw-t-reading)' };
export const tagColor = (tag: string | null): string => (tag && TAG_COLORS[tag]) || 'var(--ink-3)';
const pad = (n: number): string => String(n).padStart(2, '0');
export const hm = (m: number): string => `${pad(Math.floor(m / 60) % 24)}:${pad(Math.round(m) % 60)}`;

/** A smooth path through points (Catmull-Rom as cubic Béziers). */
function smooth(pts: Array<[number, number]>): string {
  if (pts.length < 2) return '';
  let d = `M${pts[0]![0].toFixed(1)} ${pts[0]![1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[i + 2] ?? p2;
    d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

function useFig() {
  const [ref, size] = useElementSize<HTMLDivElement>();
  return { ref, W: size.width, H: size.height };
}

// ── the heartline ────────────────────────────────────────────────────────────

export function Heartline({ day, onPickSession }: { day: HealthDayDetail; onPickSession?: (i: number) => void }): JSX.Element {
  const { ref, W, H } = useFig();
  const [hover, setHover] = useState<number | null>(null);
  const calm = day.calm ?? 62;
  const A = day.wakeMin !== null ? Math.max(0, Math.min(360, Math.floor((day.wakeMin - 60) / 60) * 60)) : 360;
  const Z = day.nowMin !== null ? Math.min(1440, Math.max(1200, Math.ceil((day.nowMin + 90) / 60) * 60)) : 1440;
  const L = 34, R = 14, T = 26, B = 30, PW = Math.max(1, W - L - R), PH = Math.max(1, H - T - B), lo = 50, hi = 90;
  const x = (m: number) => L + ((m - A) / (Z - A)) * PW;
  const y = (v: number) => T + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * PH;
  const xb = (b: number) => x(b * 5 + 2.5);
  const runs: Array<Array<[number, number]>> = [];
  let cur: Array<[number, number]> = [];
  for (let b = Math.floor(A / 5); b < Math.ceil(Z / 5); b++) {
    const v = day.curve[b];
    if (v === null || v === undefined) { if (cur.length) runs.push(cur); cur = []; continue; }
    cur.push([xb(b), y(v)]);
  }
  if (cur.length) runs.push(cur);
  const minOf = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
  const sess = day.sessions.map((s) => ({ s, a: minOf(s.start), b: minOf(s.start) + s.minutes }));
  const span = (Z - A) / 60, step = span / (W < 440 ? 5 : 8) > 2 ? 3 : 2;
  const ticks: number[] = [];
  for (let h = Math.ceil(A / 60 / step) * step; h <= Z / 60; h += step) { const xx = x(h * 60); if (xx >= L + 8 && xx <= L + PW - 8) ticks.push(h); }
  const hv = hover !== null ? day.curve[hover] : null;
  const hs = hover !== null ? sess.find((q) => hover * 5 + 2 >= q.a && hover * 5 + 2 < q.b) : undefined;
  return (
    <div ref={ref} className="hw-fig">
      {W > 0 && H > 0 && (
        <svg width={W} height={H} onPointerLeave={() => setHover(null)}>
          <defs>
            <linearGradient id="hw-heat" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y(calm)} y2={y(calm + 22)}>
              <stop offset="0" stopColor="var(--hw-calm)" stopOpacity={0.55} />
              <stop offset=".45" stopColor="var(--hw-warm)" stopOpacity={0.85} />
              <stop offset="1" stopColor="var(--hw-hot)" />
            </linearGradient>
          </defs>
          {[60, 70, 80, 90].map((v) => (
            <g key={v}><line x1={L} x2={L + PW} y1={y(v)} y2={y(v)} className="hw-grid" /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>
          ))}
          {day.wakeMin !== null && day.wakeMin > A && <rect x={L} y={T} width={x(day.wakeMin) - L} height={PH} rx={6} className="hw-night" />}
          {day.bedMin !== null && day.bedMin < Z && <rect x={x(day.bedMin)} y={T} width={x(Z) - x(day.bedMin)} height={PH} rx={6} className="hw-night" />}
          {sess.map(({ s, a, b }, i) => {
            const pts: Array<[number, number]> = [];
            for (let k = Math.floor(a / 5); k < Math.ceil(b / 5); k++) { const v = day.curve[k]; if (v !== null && v !== undefined) pts.push([xb(k), y(Math.max(calm, v))]); }
            const cx = Math.max(L + 15, Math.min(L + PW - 15, (x(a) + x(b)) / 2));
            return (
              <g key={s.id} className="hw-sessg" onClick={() => onPickSession?.(i)}>
                <rect x={x(a)} y={T} width={Math.max(2, x(b) - x(a))} height={PH} rx={5} fill={tagColor(s.tag)} opacity={0.09} />
                {pts.length > 1 && <path d={`M${pts[0]![0]} ${y(calm)}L${smooth(pts).slice(1)}L${pts[pts.length - 1]![0]} ${y(calm)}Z`} fill="url(#hw-heat)" />}
                {s.load !== null && (
                  <g><rect x={cx - 15} y={T - 24} width={30} height={19} rx={9.5} fill={heatOf(s.load)} /><text x={cx} y={T - 10.5} textAnchor="middle" className="hw-badge">{s.load}</text></g>
                )}
              </g>
            );
          })}
          <line x1={L} x2={L + PW} y1={y(calm)} y2={y(calm)} className="hw-calmline" />
          {runs.map((r, i) => <path key={i} d={smooth(r)} className="hw-trace" />)}
          {day.walks.filter(([s]) => s >= A && s < Z).map(([s, e]) => <rect key={s} x={x(s)} y={T + PH + 5} width={Math.max(4, x(e + 1) - x(s))} height={5} rx={2.5} className="hw-walk" />)}
          {ticks.map((h) => <text key={h} x={x(h * 60)} y={H - 4} textAnchor="middle">{pad(h % 24)}:00</text>)}
          {day.nowMin !== null && <line x1={x(day.nowMin)} x2={x(day.nowMin)} y1={T} y2={T + PH} className="hw-now" />}
          <g>
            <rect x={L + PW - 78} y={y(calm) + 5} width={74} height={19} rx={9.5} className="hw-calmpill" />
            <text x={L + PW - 41} y={y(calm) + 18.5} textAnchor="middle" className="hw-calmtext">calm {Math.round(calm)}</text>
          </g>
          {hv !== null && hv !== undefined && hover !== null && (
            <g pointerEvents="none"><line x1={xb(hover)} x2={xb(hover)} y1={T} y2={T + PH} className="hw-cross" /><circle cx={xb(hover)} cy={y(hv)} r={4.5} className="hw-crossdot" /></g>
          )}
          <rect x={L} y={T} width={PW} height={PH} fill="transparent"
            onPointerMove={(e) => {
              const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
              const k = Math.round((A + (((e.clientX - box.left) * (W / box.width)) - L) / PW * (Z - A) - 2.5) / 5);
              setHover(day.curve[k] !== null && day.curve[k] !== undefined ? k : null);
            }} />
        </svg>
      )}
      {hv !== null && hv !== undefined && hover !== null && (
        <div className="hw-tip" style={{ left: Math.min(W - 100, Math.max(100, xb(hover))), top: y(hv) }}>
          <b>{hm(hover * 5 + 2)}</b>&nbsp; {Math.round(hv)} bpm{Math.round(hv - calm) > 0 ? `, ${Math.round(hv - calm)} over calm` : ''}{hs ? <><br />{hs.s.label || '(no task)'}</> : null}
        </div>
      )}
    </div>
  );
}

// ── the nights ───────────────────────────────────────────────────────────────

export function NightsChart({ days, stages }: { days: DaySummary[]; stages: Record<string, { deep: number | null; rem: number | null; light: number | null }> }): JSX.Element {
  const { ref, W, H } = useFig();
  const [hover, setHover] = useState<number | null>(null);
  const n = Math.max(1, days.length);
  const L = 34, R = 10, T = 8, B = 40, PW = Math.max(1, W - L - R), PH = Math.max(1, H - T - B), cw = PW / n, top = PH * 0.36, gap = 16, base = T + PH;
  const hv = (v: number) => T + top - ((Math.min(70, Math.max(20, v)) - 20) / 50) * top;
  const sh = (m: number) => (m / 540) * (PH - top - gap);
  const last = days[days.length - 1]?.readiness.hrv;
  const pts: Array<[number, number]> = [];
  days.forEach((d, k) => { if (d.readiness.hrv.avg7 !== null) pts.push([L + cw * k + cw / 2, hv(d.readiness.hrv.avg7)]); });
  const stC = (s: string) => (s === 'recovered' ? 'var(--hw-calm)' : s === 'strained' ? 'var(--hw-hot)' : 'var(--ink-4)');
  return (
    <div ref={ref} className="hw-fig">
      {W > 0 && H > 0 && (
        <svg width={W} height={H} onPointerLeave={() => setHover(null)}>
          {last?.bandLow != null && last.bandHigh != null && <rect x={L} y={hv(last.bandHigh)} width={PW} height={hv(last.bandLow) - hv(last.bandHigh)} rx={4} className="hw-band" />}
          {[30, 50].map((v) => <text key={v} x={L - 8} y={hv(v) + 4} textAnchor="end">{v}</text>)}
          {[4, 8].map((h) => <g key={h}><line x1={L} x2={L + PW} y1={base - sh(h * 60)} y2={base - sh(h * 60)} className="hw-grid" /><text x={L - 8} y={base - sh(h * 60) + 4} textAnchor="end">{h}h</text></g>)}
          {days.map((d, k) => {
            const cx = L + cw * k + cw / 2, bw = Math.min(24, cw * 0.56), st = stages[d.date];
            const parts: Array<[number, string]> = st && (st.deep ?? st.rem ?? st.light) !== null
              ? [[st.deep ?? 0, 'var(--hw-deep)'], [st.rem ?? 0, 'var(--hw-rem)'], [st.light ?? 0, 'var(--hw-light)']]
              : [[d.sleepMin ?? 0, 'var(--hw-rem)']];
            let yy = base;
            return (
              <g key={d.date} onPointerEnter={() => setHover(k)}>
                {parts.map(([v, c], j) => { const hh = sh(v); yy -= hh; return <rect key={j} x={cx - bw / 2} y={yy} width={bw} height={Math.max(0, hh - 1.5)} rx={2} fill={c} />; })}
                {d.hrv !== null && <circle cx={cx} cy={hv(d.hrv)} r={2.8} className="hw-hrvdot" />}
                {d.readiness.state !== 'unknown' && <circle cx={cx} cy={base + 11} r={4} fill={stC(d.readiness.state)} />}
                {(cw >= 26 || k % 2 === 1) && <text x={cx} y={base + 31} textAnchor="middle">{Number(d.date.slice(8))}</text>}
                <rect x={cx - cw / 2} y={T} width={cw} height={PH + 20} fill="transparent" />
              </g>
            );
          })}
          {pts.length > 1 && <path d={smooth(pts)} className="hw-hrvline" />}
        </svg>
      )}
      {hover !== null && days[hover] && (
        <div className="hw-tip" style={{ left: Math.min(W - 100, Math.max(100, L + cw * hover + cw / 2)), top: T + 12 }}>
          <b>{days[hover]!.date.slice(5)}</b>&nbsp; {days[hover]!.readiness.state}{days[hover]!.readiness.score !== null ? `, ${days[hover]!.readiness.score}` : ''}
          <br />{days[hover]!.sleepMin !== null ? `Slept ${Math.floor(days[hover]!.sleepMin! / 60)}h ${pad(days[hover]!.sleepMin! % 60)}m` : 'No sleep data'}{days[hover]!.hrv !== null ? `, HRV ${days[hover]!.hrv} ms` : ''}
        </div>
      )}
    </div>
  );
}

// ── where sessions climb ─────────────────────────────────────────────────────

export function ClimbChart({ bins, climbAt }: { bins: Array<{ at: number; rise: number }>; climbAt: number | null }): JSX.Element {
  const { ref, W, H } = useFig();
  const pts = bins.filter((b) => b.at <= 120);
  if (!pts.length) return <div ref={ref} className="hw-fig hw-empty">Climbs show after a few sessions of 30 minutes or more.</div>;
  const maxAt = Math.max(60, ...pts.map((p) => p.at)), maxR = Math.max(4, ...pts.map((p) => p.rise));
  const L = 34, R = 14, T = 8, B = 24;
  const x = (m: number) => L + ((m - 15) / Math.max(1, maxAt - 15)) * (W - L - R), y = (v: number) => T + (1 - Math.max(0, v) / maxR) * (H - T - B);
  const pp = pts.map((p) => [x(p.at), y(p.rise)] as [number, number]);
  return (
    <div ref={ref} className="hw-fig">
      {W > 0 && H > 0 && (
        <svg width={W} height={H}>
          <defs><linearGradient id="hw-climb" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y(0)} y2={y(maxR)}><stop offset="0" stopColor="var(--hw-calm)" stopOpacity={0.5} /><stop offset=".5" stopColor="var(--hw-warm)" stopOpacity={0.85} /><stop offset="1" stopColor="var(--hw-hot)" /></linearGradient></defs>
          {[0, Math.round(maxR / 2), Math.round(maxR)].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="hw-grid" /><text x={L - 8} y={y(v) + 4} textAnchor="end">+{v}</text></g>)}
          <path d={`M${pp[0]![0]} ${y(0)}L${smooth(pp).slice(1)}L${pp[pp.length - 1]![0]} ${y(0)}Z`} fill="url(#hw-climb)" />
          <path d={smooth(pp)} className="hw-trace" />
          {climbAt !== null && <g><line x1={x(climbAt)} x2={x(climbAt)} y1={T} y2={y(0)} className="hw-cross" strokeDasharray="3 3" /><circle cx={x(climbAt)} cy={y(pts.find((p) => p.at === climbAt)?.rise ?? 3)} r={4.5} className="hw-crossdot" /></g>}
          {pts.filter((_, i) => i % 3 === 0).map((p) => <text key={p.at} x={x(p.at)} y={H - 4} textAnchor="middle">{p.at}m</text>)}
        </svg>
      )}
    </div>
  );
}

// ── one session, every 5 minutes ─────────────────────────────────────────────

export function SessionBars({ bins }: { bins: Array<{ at: number; elevation: number | null }> }): JSX.Element {
  const { ref, W, H } = useFig();
  const n = Math.max(1, bins.length), bw = W / n, y0 = H - 18, sc = (v: number) => (Math.max(0, v) / 20) * (y0 - 4);
  return (
    <div ref={ref} className="hw-fig">
      {W > 0 && H > 0 && (
        <svg width={W} height={H}>
          {bins.map((b, i) => (b.elevation === null ? null : <rect key={i} x={i * bw + 2} y={y0 - sc(b.elevation)} width={Math.max(1, bw - 4)} height={Math.max(2, sc(b.elevation))} rx={3} fill={heatOf(loadOf(b.elevation))} />))}
          <line x1={0} x2={W} y1={y0} y2={y0} className="hw-calmline" />
          <text x={0} y={H - 2}>0m</text><text x={W} y={H - 2} textAnchor="end">{n * 5}m</text>
        </svg>
      )}
    </div>
  );
}
