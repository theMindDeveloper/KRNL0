// The painted skies of the day moments. Every shape comes from the user's own
// numbers, and the same day always draws the same sky (seeded by its date):
//   · NightSky — the day recap. One star per planned task; the done ones are
//     lit and joined into a constellation; the moon fills with the time
//     recorded against the time planned.
//   · DawnRidge — the Monday look-back. Last week as a mountain ridge, one
//     peak per day, its height the time recorded; the sun rises behind the
//     best day.
//   · SunriseTile — the morning line's little sunrise.
//   · Burst — the milestone badge: rays for the streak's days, or the last
//     twelve weeks of focus as a radial chart.

import { useId, type CSSProperties } from 'react';
import type { DaySummary, WeekSummary } from '../../store/dayRecap';
import type { Milestone } from '../../launch/milestones';
import { fmtMinutes } from '../../analytics/summary';
import { GrainDef, GrainRect } from './grain';

/** A small, stable random stream from a string (mulberry32 over a string hash). */
export function seeded(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });
export const r1 = (n: number): number => Math.round(n * 10) / 10;
/** A per-instance prefix for SVG ids (gradients, filters), so two pictures on one page never share one. */
export function useSvgId(): string {
  return `dm${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

// ─── Night ──────────────────────────────────────────────────────────────────

export const SKY_W = 420;
export const SKY_H = 232;

export interface Star { x: number; y: number; done: boolean }

/** Where the task stars sit: a wandering path from left to right, clear of the moon. */
export function starField(date: string, count: number, doneCount: number): Star[] {
  const rnd = seeded(`stars:${date}`);
  const left = 34;
  const right = count > 10 ? 380 : 300;
  const step = count > 1 ? (right - left) / (count - 1) : 0;
  let y = 62 + rnd() * 40;
  const out: Star[] = [];
  for (let i = 0; i < count; i++) {
    y += (rnd() - 0.5) * 46;
    y = Math.min(122, Math.max(34, y));
    // Stars that run under the moon on long lists drop a little lower.
    const x = count > 1 ? left + i * step + (rnd() - 0.5) * step * 0.45 : 160;
    const yy = x > 296 && y < 104 ? y + 38 : y;
    out.push({ x: r1(x), y: r1(yy), done: i < doneCount });
  }
  return out;
}

/** The lit part of a moon `fill` (0..1) full, as an SVG path (lit from the right). */
export function moonPath(cx: number, cy: number, r: number, fill: number): string {
  const f = Math.min(1, Math.max(0, fill));
  if (f <= 0.005) return '';
  if (f >= 0.995) return `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx} ${cy + r}A${r} ${r} 0 1 1 ${cx} ${cy - r}Z`;
  const rx = r1(Math.abs(1 - 2 * f) * r);
  return `M${cx} ${cy - r}A${r} ${r} 0 0 1 ${cx} ${cy + r}A${rx} ${r} 0 0 ${f > 0.5 ? 1 : 0} ${cx} ${cy - r}Z`;
}

/** How full the moon is: recorded time against planned time. */
export function moonFill(day: DaySummary): number {
  if (day.plannedMin > 0) return Math.min(1, day.focusMin / day.plannedMin);
  return day.focusMin > 0 ? 1 : 0.12;
}

const sparkle = (x: number, y: number, s: number): string =>
  `M${x} ${y - s}C${x + s * 0.12} ${y - s * 0.12} ${x + s * 0.12} ${y - s * 0.12} ${x + s} ${y}` +
  `C${x + s * 0.12} ${y + s * 0.12} ${x + s * 0.12} ${y + s * 0.12} ${x} ${y + s}` +
  `C${x - s * 0.12} ${y + s * 0.12} ${x - s * 0.12} ${y + s * 0.12} ${x - s} ${y}` +
  `C${x - s * 0.12} ${y - s * 0.12} ${x - s * 0.12} ${y - s * 0.12} ${x} ${y - s}Z`;

export function NightSky({ day }: { day: DaySummary }) {
  const u = useSvgId();
  const hasPlan = day.planned > 0;
  const count = hasPlan ? day.planned : day.done;
  const lit = hasPlan ? day.plannedDone : day.done;
  const stars = starField(day.date, count, lit);
  const size = Math.max(4.5, Math.min(9, 10 - count * 0.2));
  const litStars = stars.filter((s) => s.done);
  const line = litStars.map((s) => `${s.x},${s.y}`).join(' ');
  const lineLen = litStars.reduce((sum, s, i) => {
    const prev = litStars[i - 1];
    return prev ? sum + Math.hypot(s.x - prev.x, s.y - prev.y) : sum;
  }, 0);
  const rnd = seeded(`dust:${day.date}`);
  const dust = Array.from({ length: 40 }, () => ({ x: r1(rnd() * SKY_W), y: r1(rnd() * 160), r: r1(0.3 + rnd() * 0.6), o: r1(0.2 + rnd() * 0.45) }));
  const fill = moonFill(day);
  const allDone = hasPlan && day.plannedDone >= day.planned;
  const igniteEnd = 360 + lit * 110;
  return (
    <svg className="dm-sky" viewBox={`0 0 ${SKY_W} ${SKY_H}`} role="img" aria-label={hasPlan ? `${lit} of ${count} planned tasks done, shown as lit stars` : `${lit} tasks done, shown as stars`}>
      <defs>
        <linearGradient id={`${u}night`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#070a24" />
          <stop offset=".45" stopColor="#17164a" />
          <stop offset=".78" stopColor="#3a2766" />
          <stop offset="1" stopColor="#8a4d78" />
        </linearGradient>
        <linearGradient id={`${u}dusk`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2c3c8c" />
          <stop offset=".6" stopColor="#c86a7c" />
          <stop offset="1" stopColor="#ffb27a" />
        </linearGradient>
        <radialGradient id={`${u}glow`}>
          <stop offset="0" stopColor="#fff3c9" stopOpacity=".9" />
          <stop offset=".35" stopColor="#ffe29a" stopOpacity=".28" />
          <stop offset="1" stopColor="#ffe29a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${u}band`}>
          <stop offset="0" stopColor="#c7a4ff" stopOpacity=".42" />
          <stop offset=".5" stopColor="#7d6bd6" stopOpacity=".16" />
          <stop offset="1" stopColor="#7d6bd6" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${u}hill-far`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a2c6e" />
          <stop offset="1" stopColor="#1d1744" />
        </linearGradient>
        <GrainDef id={`${u}grain`} />
        <radialGradient id={`${u}moonglow`}>
          <stop offset=".4" stopColor="#dfe6ff" stopOpacity=".26" />
          <stop offset="1" stopColor="#dfe6ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={SKY_W} height={SKY_H} fill={`url(#${u}night)`} />
      <rect className="dm-sky__dusk" width={SKY_W} height={SKY_H} fill={`url(#${u}dusk)`} />
      <ellipse cx="200" cy="96" rx="250" ry="46" fill={`url(#${u}band)`} transform="rotate(-14 200 96)" />
      <g className="dm-sky__dust">
        {dust.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={d.r} fill="#fff" opacity={d.o} className={i % 7 === 0 ? 'is-twinkle' : undefined} style={i % 7 === 0 ? delay(i * 130) : undefined} />)}
      </g>
      <g className="dm-moon" aria-hidden>
        <circle cx="338" cy="66" r="52" fill={`url(#${u}moonglow)`} />
        <circle cx="338" cy="66" r="22" fill="#1c2050" stroke="#dfe6ff" strokeOpacity=".22" />
        <path d={moonPath(338, 66, 22, fill)} fill="#f2f0ff" />
      </g>
      {litStars.length > 1 && (
        <polyline className="dm-const" points={line} fill="none" stroke="#ffeab0" strokeOpacity=".5" strokeWidth="1" strokeLinejoin="round"
          style={{ strokeDasharray: lineLen, strokeDashoffset: lineLen, animationDelay: `${igniteEnd}ms` } as CSSProperties} />
      )}
      {stars.map((s, i) => s.done ? (
        <g key={i} className="dm-star is-lit" style={{ ...delay(360 + i * 110), transformOrigin: `${s.x}px ${s.y}px` }}>
          <circle cx={s.x} cy={s.y} r={size * 2.6} fill={`url(#${u}glow)`} />
          <path d={sparkle(s.x, s.y, size)} fill="#fff6d6" />
        </g>
      ) : (
        <path key={i} className="dm-star is-dim" d={sparkle(s.x, s.y, Math.max(3, size * 0.55))} fill="#b9c0f0" fillOpacity=".55"
          style={delay(igniteEnd)} />
      ))}
      {allDone && <path className="dm-shoot" d="M60 28 L150 60" stroke="#fff6d6" strokeWidth="1.6" strokeLinecap="round" style={delay(igniteEnd + 500)} />}
      <path d="M0 176 C 70 150, 120 168, 190 160 S 320 140, 420 166 L420 232 L0 232Z" fill={`url(#${u}hill-far)`} />
      <path d="M0 200 C 90 176, 160 196, 240 186 S 360 176, 420 192 L420 232 L0 232Z" fill="#0d0b26" />
      <GrainRect id={`${u}grain`} />
    </svg>
  );
}

/** The words under the moon: recorded against planned, without blame. */
export function moonWords(day: DaySummary): string {
  const plan = day.plannedMin;
  const real = day.focusMin;
  if (plan <= 0) return real > 0 ? `Recorded ${fmtMinutes(real)} today.` : 'Nothing recorded today.';
  const d = real - plan;
  if (Math.abs(d) <= Math.max(5, plan * 0.1)) return `Recorded ${fmtMinutes(real)}, right on your ${fmtMinutes(plan)} plan.`;
  if (d > 0) return `Recorded ${fmtMinutes(real)}, ${fmtMinutes(d)} more than the ${fmtMinutes(plan)} you planned.`;
  return `Recorded ${fmtMinutes(real)} of the ${fmtMinutes(plan)} you planned.`;
}

// ─── Dawn ───────────────────────────────────────────────────────────────────

/** A smooth line through points (Catmull-Rom as cubic Béziers). */
export function smoothPath(pts: Array<[number, number]>): string {
  const first = pts[0];
  if (!first || pts.length < 2) return '';
  const at = (i: number): [number, number] => pts[Math.min(pts.length - 1, Math.max(0, i))] ?? first;
  let d = `M${first[0]} ${first[1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1x = r1(p1[0] + (p2[0] - p0[0]) / 6);
    const c1y = r1(p1[1] + (p2[1] - p0[1]) / 6);
    const c2x = r1(p2[0] - (p3[0] - p1[0]) / 6);
    const c2y = r1(p2[1] - (p3[1] - p1[1]) / 6);
    d += `C${c1x} ${c1y} ${c2x} ${c2y} ${p2[0]} ${p2[1]}`;
  }
  return d;
}

export const RIDGE_BASE = 196;
export const RIDGE_TOP = 116;

/** One peak per day: x across the card, y up by the day's share of the best day. */
export function ridgePeaks(week: WeekSummary): Array<[number, number]> {
  const max = Math.max(1, ...week.days.map((d) => d.focusMin));
  const n = week.days.length;
  return week.days.map((d, i) => [r1(36 + (i * (SKY_W - 72)) / Math.max(1, n - 1)), r1(RIDGE_BASE - 8 - (d.focusMin / max) * (RIDGE_BASE - RIDGE_TOP))]);
}

/** A ridge layer: `soften` pulls each peak toward the week's average (far ranges are gentler). */
function ridgeShape(peaks: Array<[number, number]>, lift: number, shift: number, scale: number, soften = 0): string {
  const avg = peaks.reduce((sum, [, y]) => sum + (RIDGE_BASE - y), 0) / Math.max(1, peaks.length);
  const pts: Array<[number, number]> = peaks.map(([x, y]) => {
    const h = (RIDGE_BASE - y) * (1 - soften) + avg * soften;
    return [r1(x + shift), r1(RIDGE_BASE - h * scale - lift)];
  });
  const valleys: Array<[number, number]> = [];
  pts.forEach((p, i) => {
    valleys.push(p);
    const next = pts[i + 1];
    if (next) valleys.push([r1((p[0] + next[0]) / 2), r1(Math.max(p[1], next[1]) + 14 - lift * 0.3)]);
  });
  const all: Array<[number, number]> = [[-10, RIDGE_BASE - lift], ...valleys, [SKY_W + 10, RIDGE_BASE - lift]];
  return `${smoothPath(all)}L${SKY_W + 10} ${SKY_H}L-10 ${SKY_H}Z`;
}

const dayInitial = (ymd: string): string => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2);
const dayLong = (ymd: string): string => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long' });

export function DawnRidge({ week }: { week: WeekSummary }) {
  const u = useSvgId();
  const peaks = ridgePeaks(week);
  const bestIdx = week.days.findIndex((d) => d.date === week.bestDay);
  const best = bestIdx >= 0 ? peaks[bestIdx] : null;
  return (
    <svg className="dm-sky" viewBox={`0 0 ${SKY_W} ${SKY_H}`} role="img" aria-label={`Last week as a ridge, one peak per day${week.bestDay ? `, highest on ${dayLong(week.bestDay)}` : ''}`}>
      <defs>
        <linearGradient id={`${u}dawn`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#232052" />
          <stop offset=".38" stopColor="#7c4a8a" />
          <stop offset=".72" stopColor="#f07f6e" />
          <stop offset="1" stopColor="#ffcf8a" />
        </linearGradient>
        <GrainDef id={`${u}grain`} />
        <radialGradient id={`${u}sunglow`}>
          <stop offset=".3" stopColor="#fff4c8" stopOpacity=".85" />
          <stop offset="1" stopColor="#ffd58a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={SKY_W} height={SKY_H} fill={`url(#${u}dawn)`} />
      {best && (
        <g className="dm-sun" aria-hidden style={{ transformOrigin: `${best[0]}px ${best[1]}px` }}>
          <circle cx={best[0]} cy={best[1] - 10} r="54" fill={`url(#${u}sunglow)`} />
          <circle cx={best[0]} cy={best[1] - 10} r="21" fill="#fff3cf" />
        </g>
      )}
      <path className="dm-ridge" d={ridgeShape(peaks, 34, 26, 0.8, 0.6)} fill="#c26a86" fillOpacity=".75" style={delay(80)} />
      <path className="dm-ridge" d={ridgeShape(peaks, 16, -20, 0.95, 0.3)} fill="#5e3a74" style={delay(220)} />
      <path className="dm-ridge" d={ridgeShape(peaks, 0, 0, 1.06)} fill="#1d1638" style={delay(360)} />
      <GrainRect id={`${u}grain`} />
      {week.days.map((d, i) => {
        const [x, y] = peaks[i] ?? [0, RIDGE_BASE];
        const isBest = i === bestIdx;
        return (
          <g key={d.date} className="dm-peak" style={delay(640 + i * 60)}>
            <title>{`${dayLong(d.date)}: ${d.done} done, ${fmtMinutes(d.focusMin)} recorded`}</title>
            {d.focusMin > 0 && <circle cx={x} cy={RIDGE_BASE - (RIDGE_BASE - y) * 1.06} r={isBest ? 3.2 : 2.2} fill={isBest ? '#ffe7a3' : '#e8d9ff'} />}
            <text x={x} y={SKY_H - 12} textAnchor="middle" className={isBest ? 'dm-peak__day is-best' : 'dm-peak__day'}>{dayInitial(d.date)}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ─── Morning ────────────────────────────────────────────────────────────────

/** The morning toast's sky: dawn across the whole toast, the sun coming up on the right. */
export function SunriseTile() {
  const u = useSvgId();
  return (
    <svg className="dm-rise" viewBox="0 0 400 72" preserveAspectRatio="xMaxYMid slice" aria-hidden>
      <defs>
        <linearGradient id={`${u}morn`} x1="0" y1="0" x2="1" y2=".35">
          <stop offset="0" stopColor="#2d2466" />
          <stop offset=".45" stopColor="#7d4a8e" />
          <stop offset=".78" stopColor="#f0806c" />
          <stop offset="1" stopColor="#ffcc86" />
        </linearGradient>
        <radialGradient id={`${u}morn-glow`}>
          <stop offset=".25" stopColor="#fff3c8" stopOpacity=".9" />
          <stop offset="1" stopColor="#ffd08a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="72" fill={`url(#${u}morn)`} />
      <g className="dm-rise__sun">
        <circle cx="292" cy="60" r="46" fill={`url(#${u}morn-glow)`} />
        <g className="dm-rise__rays" stroke="#fff3cf" strokeWidth="1.6" strokeLinecap="round" strokeOpacity=".8">
          {Array.from({ length: 9 }, (_, i) => {
            const a = Math.PI + (i * Math.PI) / 8;
            return <line key={i} x1={r1(292 + Math.cos(a) * 22)} y1={r1(60 + Math.sin(a) * 22)} x2={r1(292 + Math.cos(a) * 30)} y2={r1(60 + Math.sin(a) * 30)} />;
          })}
        </g>
        <circle cx="292" cy="60" r="15" fill="#fff6d8" />
      </g>
      <path d="M0 62 C 80 54, 150 66, 230 60 S 350 54, 400 60 L400 72 L0 72Z" fill="#2a1f52" />
    </svg>
  );
}

// ─── Milestone ──────────────────────────────────────────────────────────────

/** Ray lengths (0..1): the streak's days all full, or the last 12 weeks of focus. */
export function burstRays(m: Milestone): number[] {
  if (m.kind === 'streak') return Array.from({ length: Math.min(60, Math.max(8, m.value)) }, () => 1);
  const max = Math.max(1, ...m.weeks);
  return m.weeks.map((w) => (w > 0 ? 0.25 + 0.75 * (w / max) : 0.12));
}

export function Burst({ m }: { m: Milestone }) {
  const rays = burstRays(m);
  const streak = m.kind === 'streak';
  const inner = 17;
  const span = 9;
  return (
    <svg className="dm-burst__art" viewBox="0 0 56 56" aria-hidden>
      <circle cx="28" cy="28" r="27" fill={streak ? '#2a1606' : '#121a06'} />
      <g className="dm-burst__rays" stroke={streak ? '#ffb547' : '#c9f158'} strokeLinecap="round" strokeWidth={rays.length > 24 ? 1.2 : 2.4}>
        {rays.map((len, i) => {
          const a = -Math.PI / 2 + (i * 2 * Math.PI) / rays.length;
          const r2 = inner + len * span;
          return <line key={i} style={delay(i * (streak ? 14 : 45))} x1={r1(28 + Math.cos(a) * inner)} y1={r1(28 + Math.sin(a) * inner)} x2={r1(28 + Math.cos(a) * r2)} y2={r1(28 + Math.sin(a) * r2)} />;
        })}
      </g>
    </svg>
  );
}
