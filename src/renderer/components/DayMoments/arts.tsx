// More paintings for the day moments, and the list of every art per moment.
// Same rule as scenes.tsx: every shape is the user's own number, and the same
// day always paints the same picture.
//   Day:   NightSky (scenes.tsx) · LanternLake · CityWindows
//   Week:  DawnRidge (scenes.tsx) · DawnSkyline · WeekGarden
//   Month: MoonMonth          Habits: HabitBlooms
//   Morning toast: SunriseTile (scenes.tsx) · MistTile

import { useEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import type { DaySummary, WeekSummary } from '../../store/dayRecap';
import { DawnRidge, delay, moonFill, moonPath, NightSky, r1, seeded, SKY_H, SKY_W, SunriseTile, useSvgId } from './scenes';
import { GrainDef, GrainRect } from './grain';

// ─── Shared bits ────────────────────────────────────────────────────────────

/** How many task marks a day draws, and how many of them are lit. */
function taskMarks(day: DaySummary): { count: number; lit: number } {
  return day.planned > 0 ? { count: day.planned, lit: day.plannedDone } : { count: day.done, lit: day.done };
}

const dayInitial = (ymd: string): string => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2);
const dayLong = (ymd: string): string => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long' });

function Moon({ u, cx, cy, r, fill }: { u: string; cx: number; cy: number; r: number; fill: number }) {
  return (
    <g className="dm-moon" aria-hidden>
      <radialGradient id={`${u}mg`}>
        <stop offset=".4" stopColor="#dfe6ff" stopOpacity=".26" />
        <stop offset="1" stopColor="#dfe6ff" stopOpacity="0" />
      </radialGradient>
      <circle cx={cx} cy={cy} r={r * 2.3} fill={`url(#${u}mg)`} />
      <circle cx={cx} cy={cy} r={r} fill="#1c2050" stroke="#dfe6ff" strokeOpacity=".22" />
      <path d={moonPath(cx, cy, r, fill)} fill="#f2f0ff" />
    </g>
  );
}

// ─── Day: lantern lake ───────────────────────────────────────────────────────
// Every planned task is a paper lantern. Done ones are lit and have risen
// into the sky; the rest still float on the water. The moon, and its path on
// the water, fill with the time recorded.

const WATER = 150;

export function LanternLake({ day }: { day: DaySummary }) {
  const u = useSvgId();
  const { count, lit } = taskMarks(day);
  const rnd = seeded(`lanterns:${day.date}`);
  const s = Math.max(4.5, Math.min(8, 9 - count * 0.16));
  const up = Array.from({ length: lit }, (_, i) => ({
    x: r1(30 + ((i + 0.5) * 270) / Math.max(1, lit) + (rnd() - 0.5) * 16),
    y: r1(36 + rnd() * 84),
  }));
  const rest = count - lit;
  const down = Array.from({ length: rest }, (_, i) => ({
    x: r1(26 + ((i + 0.5) * 368) / Math.max(1, rest) + (rnd() - 0.5) * 10),
    y: r1(WATER + 10 + rnd() * 12),
  }));
  const fill = moonFill(day);
  const body = (x: number, y: number, k: number) =>
    `M${r1(x - k * 0.55)} ${r1(y - k * 0.75)}L${r1(x + k * 0.55)} ${r1(y - k * 0.75)}Q${r1(x + k * 0.8)} ${y} ${r1(x + k * 0.45)} ${r1(y + k * 0.8)}` +
    `L${r1(x - k * 0.45)} ${r1(y + k * 0.8)}Q${r1(x - k * 0.8)} ${y} ${r1(x - k * 0.55)} ${r1(y - k * 0.75)}Z`;
  return (
    <svg className="dm-sky" viewBox={`0 0 ${SKY_W} ${SKY_H}`} role="img" aria-label={`${lit} of ${count} tasks done, shown as lanterns that have risen`}>
      <defs>
        <linearGradient id={`${u}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#090c2e" />
          <stop offset=".5" stopColor="#262063" />
          <stop offset="1" stopColor="#7a4377" />
        </linearGradient>
        <linearGradient id={`${u}water`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a1f58" />
          <stop offset="1" stopColor="#090b24" />
        </linearGradient>
        <linearGradient id={`${u}paper`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe7a6" />
          <stop offset="1" stopColor="#ff8a3d" />
        </linearGradient>
        <radialGradient id={`${u}warm`}>
          <stop offset="0" stopColor="#ffcf7a" stopOpacity=".75" />
          <stop offset="1" stopColor="#ff8a3d" stopOpacity="0" />
        </radialGradient>
        <GrainDef id={`${u}grain`} />
      </defs>
      <rect width={SKY_W} height={WATER} fill={`url(#${u}sky)`} />
      <Moon u={u} cx={338} cy={58} r={20} fill={fill} />
      <path d={`M0 ${WATER} C 60 ${WATER - 10}, 110 ${WATER - 2}, 170 ${WATER - 5} S 300 ${WATER - 12}, 420 ${WATER - 2} L420 ${WATER + 2} L0 ${WATER + 2}Z`} fill="#140f38" />
      <rect y={WATER} width={SKY_W} height={SKY_H - WATER} fill={`url(#${u}water)`} />
      <rect y={WATER} width={SKY_W} height="2" fill="#b98ac4" fillOpacity=".25" />
      <g className="dm-shimmer" aria-hidden>
        {Array.from({ length: 7 }, (_, i) => {
          const w = r1(Math.max(4, 26 * fill) * (1 - i * 0.09) * (0.75 + ((i * 37) % 10) / 20));
          const dx = r1((((i * 53) % 9) - 4) * 1.4);
          return <line key={i} x1={338 + dx - w / 2} x2={338 + dx + w / 2} y1={WATER + 7 + i * 9} y2={WATER + 7 + i * 9} stroke="#e9e6ff" strokeOpacity={r1(0.5 - i * 0.06)} strokeWidth="1.3" strokeLinecap="round" />;
        })}
        {up.map((p, i) => <line key={`r${i}`} x1={p.x - 3} x2={p.x + 3} y1={WATER + 8 + (i % 3) * 5} y2={WATER + 8 + (i % 3) * 5} stroke="#ffb25c" strokeOpacity=".4" strokeWidth="1.2" strokeLinecap="round" />)}
      </g>
      {down.map((p, i) => (
        <g key={`d${i}`} className="dm-lantern is-dim" style={delay(300 + i * 40)}>
          <path d={body(p.x, p.y, s)} fill="#2e2758" stroke="#9a8fd4" strokeOpacity=".7" strokeWidth=".9" />
          <line x1={p.x - s * 0.6} x2={p.x + s * 0.6} y1={p.y + s + 3} y2={p.y + s + 3} stroke="#9a8fd4" strokeOpacity=".3" strokeWidth="1" strokeLinecap="round" />
        </g>
      ))}
      {up.map((p, i) => (
        <g key={`u${i}`} className="dm-lantern is-lit" style={{ ...delay(420 + i * 130), ['--dy' as string]: `${r1(WATER + 14 - p.y)}px` }}>
          <circle cx={p.x} cy={p.y} r={s * 2.8} fill={`url(#${u}warm)`} />
          <path d={body(p.x, p.y, s)} fill={`url(#${u}paper)`} />
          <rect x={r1(p.x - s * 0.3)} y={r1(p.y - s * 0.95)} width={r1(s * 0.6)} height={r1(s * 0.22)} rx=".6" fill="#8a3a1c" />
        </g>
      ))}
      <GrainRect id={`${u}grain`} />
    </svg>
  );
}

// ─── Day: city windows ───────────────────────────────────────────────────────
// A night skyline; each planned task is one window. Done windows are lit.

interface Building { x: number; w: number; top: number; tone: string; side: string }

/** The city for a day: a far row, a near row, and one window slot per task. */
export function cityPlan(date: string, count: number): { far: Building[]; near: Building[]; windows: Array<{ x: number; y: number }>; texture: Array<{ x: number; y: number }> } {
  const rnd = seeded(`city:${date}`);
  const row = (minH: number, spread: number, tone: string, side: string, minW: number): Building[] => {
    const out: Building[] = [];
    let x = -10 - rnd() * 20;
    while (x < SKY_W + 4) {
      const w = r1(minW + rnd() * 26);
      out.push({ x: r1(x), w, top: r1(214 - minH - rnd() * spread), tone, side });
      x += w - 1;
    }
    return out;
  };
  const far = row(70, 52, '#2a2462', '#322b70', 26);
  const near = row(52, 74, '#15133a', '#1d1a4a', 38);
  const slots: Array<{ x: number; y: number }> = [];
  const texture: Array<{ x: number; y: number }> = [];
  for (const b of near) {
    const cols = Math.max(1, Math.floor((b.w - 8) / 9));
    const rows = Math.max(1, Math.floor((206 - b.top - 10) / 12));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = b.x + 6 + c * 9;
        // Whole windows only: none cut by the card's edge or hidden behind the moon.
        if (x > 8 && x < SKY_W - 16 && !(x > 300 && b.top + 9 + r * 12 < 80)) slots.push({ x: r1(x), y: r1(b.top + 9 + r * 12) });
      }
    }
  }
  for (const b of far) {
    for (let y = b.top + 8; y < 200; y += 9) for (let x = b.x + 5; x < b.x + b.w - 5; x += 7) if (rnd() < 0.22) texture.push({ x: r1(x), y: r1(y) });
  }
  const pick = Math.min(count, slots.length);
  const step = slots.length / Math.max(1, pick);
  const windows = Array.from({ length: pick }, (_, k) => slots[Math.min(slots.length - 1, Math.floor(k * step + rnd() * step * 0.7))] ?? { x: 0, y: 0 });
  return { far, near, windows, texture };
}

export function CityWindows({ day }: { day: DaySummary }) {
  const u = useSvgId();
  const { count, lit } = taskMarks(day);
  const { far, near, windows, texture } = cityPlan(day.date, count);
  // Which windows are lit: spread through the city, the same every time.
  const rnd = seeded(`citylit:${day.date}`);
  const order = windows.map((_, i) => i).sort(() => rnd() - 0.5);
  const litRank = new Map(order.slice(0, lit).map((w, k) => [w, k]));
  const dust = Array.from({ length: 30 }, () => ({ x: r1(rnd() * SKY_W), y: r1(rnd() * 90), r: r1(0.3 + rnd() * 0.6) }));
  return (
    <svg className="dm-sky" viewBox={`0 0 ${SKY_W} ${SKY_H}`} role="img" aria-label={`${lit} of ${count} tasks done, shown as lit windows`}>
      <defs>
        <linearGradient id={`${u}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#080b2a" />
          <stop offset=".55" stopColor="#2a1f5e" />
          <stop offset="1" stopColor="#8a4a7c" />
        </linearGradient>
        <radialGradient id={`${u}warm`}>
          <stop offset="0" stopColor="#ffd889" stopOpacity=".65" />
          <stop offset="1" stopColor="#ffb54d" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${u}haze`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b0a20" stopOpacity="0" />
          <stop offset="1" stopColor="#0b0a20" />
        </linearGradient>
        <GrainDef id={`${u}grain`} />
      </defs>
      <rect width={SKY_W} height={SKY_H} fill={`url(#${u}sky)`} />
      {dust.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={d.r} fill="#fff" opacity=".45" />)}
      <Moon u={u} cx={340} cy={42} r={19} fill={moonFill(day)} />
      {far.map((b, i) => <rect key={`f${i}`} className="dm-tower" style={delay(40 + i * 30)} x={b.x} y={b.top} width={b.w} height={SKY_H - b.top} fill={b.tone} />)}
      {texture.map((t, i) => <rect key={`t${i}`} x={t.x} y={t.y} width="2.5" height="3.5" fill="#6d5fb0" fillOpacity=".35" />)}
      {near.map((b, i) => (
        <g key={`n${i}`} className="dm-tower" style={delay(160 + i * 40)}>
          <rect x={b.x} y={b.top} width={b.w} height={SKY_H - b.top} fill={b.tone} />
          <rect x={r1(b.x + b.w * 0.72)} y={b.top} width={r1(b.w * 0.28)} height={SKY_H - b.top} fill={b.side} />
          {i % 3 === 1 && <line x1={r1(b.x + b.w / 2)} x2={r1(b.x + b.w / 2)} y1={b.top} y2={b.top - 14} stroke={b.tone} strokeWidth="2" />}
          {i % 3 === 1 && <circle cx={r1(b.x + b.w / 2)} cy={b.top - 14} r="1.6" fill="#ff6b6b" className="is-twinkle" />}
        </g>
      ))}
      {windows.map((w, i) => {
        const rank = litRank.get(i);
        return rank !== undefined ? (
          <g key={i} className="dm-win is-lit" style={delay(560 + rank * 100)}>
            <circle cx={w.x + 3} cy={w.y + 4} r="11" fill={`url(#${u}warm)`} />
            <rect x={w.x} y={w.y} width="6" height="8" rx="1" fill="#ffd889" />
          </g>
        ) : (
          <rect key={i} className="dm-win" x={w.x} y={w.y} width="6" height="8" rx="1" fill="#4a4398" stroke="#7d72c9" strokeOpacity=".5" strokeWidth=".6" />
        );
      })}
      <rect y="176" width={SKY_W} height={SKY_H - 176} fill={`url(#${u}haze)`} />
      <GrainRect id={`${u}grain`} />
    </svg>
  );
}

// ─── Week: skyline at dawn ───────────────────────────────────────────────────
// Seven towers, one per day: as tall as the time recorded, a lit window per
// task done. The sun comes up behind the best day.

export function DawnSkyline({ week }: { week: WeekSummary }) {
  const u = useSvgId();
  const max = Math.max(1, ...week.days.map((d) => d.focusMin));
  const base = 200;
  const towers = week.days.map((d, i) => {
    const cx = r1(36 + (i * (SKY_W - 72)) / 6);
    const h = d.focusMin > 0 ? r1(26 + (d.focusMin / max) * 118) : 12;
    return { d, cx, top: base - h, h };
  });
  const best = towers.find((t) => t.d.date === week.bestDay) ?? null;
  return (
    <svg className="dm-sky" viewBox={`0 0 ${SKY_W} ${SKY_H}`} role="img" aria-label={`Last week as seven towers${week.bestDay ? `, tallest on ${dayLong(week.bestDay)}` : ''}`}>
      <defs>
        <linearGradient id={`${u}dawn`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1f1d50" />
          <stop offset=".45" stopColor="#7c4a8a" />
          <stop offset=".8" stopColor="#f07f6e" />
          <stop offset="1" stopColor="#ffcf8a" />
        </linearGradient>
        <radialGradient id={`${u}sun`}>
          <stop offset=".3" stopColor="#fff4c8" stopOpacity=".85" />
          <stop offset="1" stopColor="#ffd58a" stopOpacity="0" />
        </radialGradient>
        <GrainDef id={`${u}grain`} />
      </defs>
      <rect width={SKY_W} height={SKY_H} fill={`url(#${u}dawn)`} />
      {best && (
        <g className="dm-sun" aria-hidden>
          <circle cx={best.cx} cy={best.top - 4} r="58" fill={`url(#${u}sun)`} />
          <circle cx={best.cx} cy={best.top - 4} r="20" fill="#fff3cf" />
        </g>
      )}
      <path d="M0 186 L30 178 L60 184 L110 172 L160 182 L220 170 L280 180 L340 168 L420 178 L420 200 L0 200Z" fill="#8e4f7e" fillOpacity=".55" />
      {towers.map((t, i) => {
        const isBest = t === best;
        const rows = Math.max(0, Math.floor((t.h - 10) / 10));
        const wins = Array.from({ length: Math.min(t.d.done, rows * 2) }, (_, k) => ({ x: t.cx + (k % 2 ? 4 : -9), y: t.top + 8 + Math.floor(k / 2) * 10 }));
        return (
          <g key={t.d.date} className="dm-ridge" style={delay(120 + i * 70)}>
            <title>{`${dayLong(t.d.date)}: ${t.d.done} done`}</title>
            <rect x={t.cx - 20} y={t.top} width="40" height={t.h} fill="#1d1638" />
            <rect x={t.cx + 8} y={t.top} width="12" height={t.h} fill={isBest ? '#5b3a62' : '#261d48'} />
            {isBest && <rect x={t.cx - 20} y={t.top} width="40" height="2.5" fill="#ffc36b" />}
            {wins.map((w, k) => <rect key={k} className="dm-win is-lit" style={delay(800 + i * 70 + k * 25)} x={w.x} y={w.y} width="5" height="6" rx=".8" fill="#ffd889" />)}
          </g>
        );
      })}
      <rect y={base} width={SKY_W} height={SKY_H - base} fill="#120e28" />
      {towers.map((t) => (
        <text key={t.d.date} x={t.cx} y={SKY_H - 11} textAnchor="middle" className={t === best ? 'dm-peak__day is-best' : 'dm-peak__day'}>{dayInitial(t.d.date)}</text>
      ))}
      <GrainRect id={`${u}grain`} />
    </svg>
  );
}

// ─── Week: garden ────────────────────────────────────────────────────────────
// Seven plants: each grows as tall as the day's recorded time; its flower is
// bigger the more tasks were done that day. A day with nothing is a sprout.

const PETALS = ['#ff7aa2', '#ffb347', '#b48cff', '#6fd3ff', '#ff8f6b', '#f7d05c', '#8be0a4'];

export function WeekGarden({ week }: { week: WeekSummary }) {
  const u = useSvgId();
  const max = Math.max(1, ...week.days.map((d) => d.focusMin));
  const maxDone = Math.max(1, ...week.days.map((d) => d.done));
  const ground = 198;
  const rnd = seeded(`garden:${week.start}`);
  const grass = Array.from({ length: 34 }, () => ({ x: r1(rnd() * SKY_W), h: r1(4 + rnd() * 7), lean: r1((rnd() - 0.5) * 6) }));
  return (
    <svg className="dm-sky" viewBox={`0 0 ${SKY_W} ${SKY_H}`} role="img" aria-label="Last week as a garden, one plant per day">
      <defs>
        <linearGradient id={`${u}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1e2b66" />
          <stop offset=".45" stopColor="#5560b3" />
          <stop offset=".8" stopColor="#e597a6" />
          <stop offset="1" stopColor="#ffd6a0" />
        </linearGradient>
        <radialGradient id={`${u}halo`}>
          <stop offset="0" stopColor="#fff3c8" stopOpacity=".7" />
          <stop offset="1" stopColor="#fff3c8" stopOpacity="0" />
        </radialGradient>
        <GrainDef id={`${u}grain`} />
      </defs>
      <rect width={SKY_W} height={SKY_H} fill={`url(#${u}sky)`} />
      <path d="M0 184 C 80 168, 150 182, 220 174 S 360 166, 420 178 L420 200 L0 200Z" fill="#3b3f7d" fillOpacity=".6" />
      {week.days.map((d, i) => {
        const x = r1(36 + (i * (SKY_W - 72)) / 6);
        const isBest = d.date === week.bestDay;
        const sway = r1((rnd() - 0.5) * 18);
        const color = PETALS[i % PETALS.length] ?? '#ff7aa2';
        if (d.focusMin === 0 && d.done === 0) {
          return (
            <g key={d.date} className="dm-peak" style={delay(300 + i * 80)}>
              <title>{`${dayLong(d.date)}: nothing yet`}</title>
              <path d={`M${x} ${ground} q -6 -8 -10 -6 q 4 6 10 6 q 6 -8 10 -6 q -4 6 -10 6`} fill="#5fbf86" />
            </g>
          );
        }
        const h = r1(26 + (d.focusMin / max) * 112);
        const top = ground - h;
        const sc = r1(0.75 + (d.done / maxDone) * 0.65);
        const n = d.done > 0 ? 7 : 0;
        return (
          <g key={d.date}>
            <title>{`${dayLong(d.date)}: ${d.done} done`}</title>
            <path className="dm-stem" pathLength={1} style={delay(200 + i * 80)} d={`M${x} ${ground}Q${x + sway} ${r1(ground - h / 2)} ${x} ${top}`} fill="none" stroke="#5fbf86" strokeWidth="2.4" strokeLinecap="round" />
            <ellipse className="dm-peak" style={delay(500 + i * 80)} cx={r1(x + (sway > 0 ? 6 : -6))} cy={r1(ground - h * 0.4)} rx="6" ry="2.6" fill="#4aa874" transform={`rotate(${sway > 0 ? -30 : 30} ${r1(x + (sway > 0 ? 6 : -6))} ${r1(ground - h * 0.4)})`} />
            <g className="dm-bloom" style={{ ...delay(700 + i * 90), transformOrigin: `${x}px ${top}px` }}>
              {isBest && <circle cx={x} cy={top} r="26" fill={`url(#${u}halo)`} />}
              {n > 0
                ? Array.from({ length: n }, (_, k) => (
                  <ellipse key={k} cx={x} cy={r1(top - 6.5 * sc)} rx={r1(3.4 * sc)} ry={r1(6.5 * sc)} fill={color} transform={`rotate(${r1((k * 360) / n)} ${x} ${top})`} />
                ))
                : <circle cx={x} cy={top} r="4" fill="#9bdcb0" />}
              {n > 0 && <circle cx={x} cy={top} r={r1(3.6 * sc)} fill="#ffe08a" />}
            </g>
          </g>
        );
      })}
      {grass.map((g, i) => <path key={`g${i}`} d={`M${g.x} ${ground + 1}q ${g.lean} ${-g.h / 2} ${g.lean * 1.4} ${-g.h}`} stroke="#3f8f6a" strokeWidth="1.4" fill="none" strokeLinecap="round" />)}
      <rect y={ground} width={SKY_W} height={SKY_H - ground} fill="#151230" />
      {week.days.map((d, i) => (
        <text key={d.date} x={r1(36 + (i * (SKY_W - 72)) / 6)} y={SKY_H - 11} textAnchor="middle" className={d.date === week.bestDay ? 'dm-peak__day is-best' : 'dm-peak__day'}>{dayInitial(d.date)}</text>
      ))}
      <GrainRect id={`${u}grain`} />
    </svg>
  );
}

// ─── Month: a moon for every day ─────────────────────────────────────────────

export interface MonthSummary {
  /** "YYYY-MM" */
  month: string;
  done: number;
  focusMin: number;
  days: Array<{ date: string; done: number; focusMin: number }>;
  bestDay: string | null;
}

export function MoonMonth({ month }: { month: MonthSummary }) {
  const u = useSvgId();
  const max = Math.max(1, ...month.days.map((d) => d.focusMin));
  const first = month.days[0]?.date ?? `${month.month}-01`;
  const lead = (new Date(`${first}T00:00:00`).getDay() + 6) % 7;
  // Centred, and starting below the close button in the top right corner.
  const colW = 52;
  const x0 = (SKY_W - colW * 7) / 2 + colW / 2;
  const rowH = 29;
  const y0 = 76;
  return (
    <svg className="dm-sky" viewBox={`0 0 ${SKY_W} ${SKY_H}`} role="img" aria-label="Last month, one moon per day, fuller on days with more time recorded">
      <defs>
        <linearGradient id={`${u}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a0c2a" />
          <stop offset=".6" stopColor="#1b1650" />
          <stop offset="1" stopColor="#0d0b26" />
        </linearGradient>
        <radialGradient id={`${u}gold`}>
          <stop offset=".45" stopColor="#ffe7a3" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffe7a3" stopOpacity="0" />
        </radialGradient>
        <GrainDef id={`${u}grain`} />
      </defs>
      <rect width={SKY_W} height={SKY_H} fill={`url(#${u}sky)`} />
      {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d, i) => (
        <text key={d} x={r1(x0 + i * colW)} y="52" textAnchor="middle" className="dm-peak__day">{d}</text>
      ))}
      {month.days.map((d, i) => {
        const slot = lead + i;
        const cx = r1(x0 + (slot % 7) * colW);
        const cy = r1(y0 + Math.floor(slot / 7) * rowH);
        const f = d.focusMin > 0 ? Math.max(0.12, d.focusMin / max) : d.done > 0 ? 0.12 : 0;
        const isBest = d.date === month.bestDay;
        return (
          <g key={d.date} className="dm-moonday" style={delay(200 + slot * 28)}>
            <title>{`${new Date(`${d.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}: ${d.done} done`}</title>
            {isBest && <circle cx={cx} cy={cy} r="22" fill={`url(#${u}gold)`} />}
            <circle cx={cx} cy={cy} r="10.5" fill="#1c2050" stroke="#dfe6ff" strokeOpacity={f > 0 ? 0.25 : 0.14} />
            {f > 0 && <path d={moonPath(cx, cy, 10.5, f)} fill={isBest ? '#ffe7a3' : '#f2f0ff'} />}
          </g>
        );
      })}
      <GrainRect id={`${u}grain`} />
    </svg>
  );
}

// ─── Habits: every habit done today ──────────────────────────────────────────

export interface HabitsDone { date: string; habits: Array<{ name: string; color: string; streak: number }> }

export function HabitBlooms({ data }: { data: HabitsDone }) {
  const u = useSvgId();
  const n = data.habits.length;
  const W = 380;
  const H = 96;
  const ground = 82;
  const rnd = seeded(`blooms:${data.date}`);
  return (
    <svg className="dm-band" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMin slice" aria-hidden>
      <defs>
        <linearGradient id={`${u}sky`} x1="0" y1="0" x2="1" y2=".4">
          <stop offset="0" stopColor="#2b2466" />
          <stop offset=".55" stopColor="#7b4f9a" />
          <stop offset="1" stopColor="#f19a8a" />
        </linearGradient>
        <GrainDef id={`${u}grain`} />
      </defs>
      <rect width={W} height={H} fill={`url(#${u}sky)`} />
      {data.habits.map((h, i) => {
        const x = r1(40 + ((i + 0.5) * (W - 110)) / Math.max(1, n) + (rnd() - 0.5) * 10);
        const top = r1(ground - 26 - rnd() * 30);
        const sway = r1((rnd() - 0.5) * 12);
        return (
          <g key={`${h.name}${i}`}>
            <path className="dm-stem" pathLength={1} style={delay(150 + i * 90)} d={`M${x} ${ground}Q${x + sway} ${r1((ground + top) / 2)} ${x} ${top}`} fill="none" stroke="#6fcf95" strokeWidth="2" strokeLinecap="round" />
            <g className="dm-bloom" style={{ ...delay(450 + i * 110), transformOrigin: `${x}px ${top}px` }}>
              {Array.from({ length: 6 }, (_, k) => (
                <ellipse key={k} cx={x} cy={top - 7.5} rx="4.2" ry="7.5" fill={h.color} transform={`rotate(${k * 60} ${x} ${top})`} />
              ))}
              <circle cx={x} cy={top} r="4" fill="#ffe08a" />
            </g>
          </g>
        );
      })}
      <path d={`M0 ${ground} C 90 ${ground - 4}, 200 ${ground + 3}, ${W} ${ground - 2} L${W} ${H} L0 ${H}Z`} fill="#1d1638" />
      <GrainRect id={`${u}grain`} w={W} h={H} />
    </svg>
  );
}

// ─── Morning: misty pastel dawn ──────────────────────────────────────────────

export function MistTile() {
  const u = useSvgId();
  return (
    <svg className="dm-rise" viewBox="0 0 400 72" preserveAspectRatio="xMaxYMid slice" aria-hidden>
      <defs>
        <linearGradient id={`${u}sky`} x1="0" y1="0" x2="1" y2=".3">
          <stop offset="0" stopColor="#b3c2ff" />
          <stop offset=".55" stopColor="#f5c7dc" />
          <stop offset="1" stopColor="#ffe5c0" />
        </linearGradient>
        <radialGradient id={`${u}glow`}>
          <stop offset=".25" stopColor="#fffaf0" stopOpacity=".95" />
          <stop offset="1" stopColor="#fff2d8" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="72" fill={`url(#${u}sky)`} />
      <g className="dm-rise__sun">
        <circle cx="292" cy="40" r="34" fill={`url(#${u}glow)`} />
        <circle cx="292" cy="40" r="11" fill="#fffaf0" />
      </g>
      <path d="M0 50 C 70 40, 140 54, 210 46 S 340 40, 400 48 L400 72 L0 72Z" fill="#cdb9ef" fillOpacity=".85" />
      <path d="M0 58 C 90 50, 170 62, 250 56 S 360 52, 400 58 L400 72 L0 72Z" fill="#a48ddc" fillOpacity=".9" />
      <path d="M0 65 C 100 60, 200 68, 300 63 S 380 62, 400 64 L400 72 L0 72Z" fill="#7c66c4" />
    </svg>
  );
}

// ─── Welcome back: the days away ─────────────────────────────────────────────
// The nights you were away cross the sky from left to right, one moon per
// night, waxing as the days pass; today is the sun coming up on the right.
// Under each night hang that day's plans that waited for you: dim while
// still open, lit once you tick them, faint once moved or dropped.

export const AWAY_W = 560;
export const AWAY_H = 196;
/** Plans hang down to here, just over the near hills. */
const HILL_TOP = 166;

export type AwayMark = 'open' | 'done' | 'off';
export interface AwayDay { date: string; marks: AwayMark[] }

/** Where each night sits on the arc and how big it is drawn; the last day (today) is the sun. */
export function awayPlan(count: number): { nights: Array<{ x: number; y: number }>; r: number; sun: { x: number; y: number } } {
  const nights = Math.max(0, count - 1);
  const left = 40;
  const right = AWAY_W - 132;
  // A few nights sit close together in the middle; many spread over the whole arc.
  const span = Math.min(right - left, Math.max(0, nights - 1) * 84);
  // Centred a little right of the middle, clear of the words in the top left.
  const mid = Math.min((left + right) / 2 + 28, right - span / 2);
  const x0 = Math.max(left, mid - span / 2);
  const step = nights > 1 ? span / (nights - 1) : 84;
  const r = r1(Math.max(2.6, Math.min(15, step * 0.36)));
  const out = Array.from({ length: nights }, (_, i) => {
    const x = nights === 1 ? mid : x0 + i * step;
    const t = (x - left) / (right - left);
    // A low, gentle arc under the words (top left), over the hills.
    return { x: r1(x), y: r1(112 - Math.sin(Math.PI * t) * 10) };
  });
  return { nights: out, r, sun: { x: AWAY_W - 66, y: 134 } };
}

export function AwaySky({ days }: { days: readonly AwayDay[] }) {
  const u = useSvgId();
  // The entrance staggers the marks once; a tick after that lights its mark at once.
  const settled = useRef(false);
  useEffect(() => { const t = window.setTimeout(() => { settled.current = true; }, 1600); return () => window.clearTimeout(t); }, []);
  const at = (ms: number): CSSProperties | undefined => (settled.current ? undefined : delay(ms));
  const { nights, r, sun } = awayPlan(days.length);
  const rnd = seeded(`away:${days[0]?.date ?? ''}:${days.length}`);
  const dust = Array.from({ length: 46 }, () => {
    const x = rnd() * AWAY_W;
    return { x: r1(x), y: r1(rnd() * 130), r: r1(0.3 + rnd() * 0.6), o: r1((0.15 + rnd() * 0.45) * (1 - x / AWAY_W) ** 1.4) };
  });
  const base = Math.max(2.2, Math.min(4.6, r * 0.42 + 1));
  const waited = days.reduce((s, d) => s + d.marks.length, 0);
  const lit = days.reduce((s, d) => s + d.marks.filter((m) => m === 'done').length, 0);
  return (
    <svg className="dm-sky dm-away" viewBox={`0 0 ${AWAY_W} ${AWAY_H}`} preserveAspectRatio="xMidYMin slice" role="img"
      aria-label={`${Math.max(0, days.length - 1)} ${days.length === 2 ? 'night' : 'nights'} away, one moon each; ${waited ? `${lit} of ${waited} plans that waited are ticked` : 'nothing waited'}`}>
      <defs>
        <linearGradient id={`${u}sky`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#080a26" />
          <stop offset=".5" stopColor="#1f1a56" />
          <stop offset=".78" stopColor="#5e3c80" />
          <stop offset="1" stopColor="#c8687a" />
        </linearGradient>
        <linearGradient id={`${u}top`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#070a24" stopOpacity=".85" />
          <stop offset=".7" stopColor="#070a24" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${u}dawn`} cx={sun.x} cy={sun.y} r="230" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffcf8a" stopOpacity=".85" />
          <stop offset=".35" stopColor="#f07f6e" stopOpacity=".45" />
          <stop offset="1" stopColor="#f07f6e" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${u}glow`}>
          <stop offset="0" stopColor="#fff3c9" stopOpacity=".9" />
          <stop offset=".35" stopColor="#ffe29a" stopOpacity=".28" />
          <stop offset="1" stopColor="#ffe29a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${u}sunglow`}>
          <stop offset=".3" stopColor="#fff4c8" stopOpacity=".9" />
          <stop offset="1" stopColor="#ffd58a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${u}mg`}>
          <stop offset=".4" stopColor="#dfe6ff" stopOpacity=".2" />
          <stop offset="1" stopColor="#dfe6ff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${u}band`}>
          <stop offset="0" stopColor="#c7a4ff" stopOpacity=".34" />
          <stop offset=".5" stopColor="#7d6bd6" stopOpacity=".12" />
          <stop offset="1" stopColor="#7d6bd6" stopOpacity="0" />
        </radialGradient>
        <GrainDef id={`${u}grain`} w={AWAY_W} h={AWAY_H} />
      </defs>
      <rect width={AWAY_W} height={AWAY_H} fill={`url(#${u}sky)`} />
      <rect width={AWAY_W} height={AWAY_H} fill={`url(#${u}top)`} />
      <ellipse cx="230" cy="80" rx="300" ry="38" fill={`url(#${u}band)`} transform="rotate(-8 230 80)" />
      <rect width={AWAY_W} height={AWAY_H} fill={`url(#${u}dawn)`} />
      <g aria-hidden>
        {dust.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={d.r} fill="#fff" opacity={d.o} />)}
      </g>
      <g className="dm-sun" aria-hidden style={{ transformOrigin: `${sun.x}px ${sun.y}px` }}>
        <circle cx={sun.x} cy={sun.y} r="62" fill={`url(#${u}sunglow)`} />
        <circle cx={sun.x} cy={sun.y} r="20" fill="#fff3cf" />
      </g>
      <path d={`M0 160 C 90 142, 170 158, 260 152 S 430 138, ${AWAY_W} 154 L${AWAY_W} ${AWAY_H} L0 ${AWAY_H}Z`} fill="#3a2c6e" fillOpacity=".92" />
      {nights.length > 1 && (
        <path d={smoothArc(nights)} fill="none" stroke="#dfe6ff" strokeOpacity=".12" strokeWidth="1" strokeDasharray="2 5" aria-hidden />
      )}
      {nights.map((p, i) => {
        const day = days[i];
        // Waxing from a thin crescent to nearly full: the days passing.
        const f = nights.length === 1 ? 0.5 : 0.12 + (0.8 * i) / (nights.length - 1);
        const marks = day?.marks ?? [];
        // Every plan gets a mark; a crowded night draws them smaller to fit above the hills.
        const room = HILL_TOP - (p.y + r);
        const mark = r1(Math.max(1.4, Math.min(base, room / Math.max(1, marks.length) / 2.3)));
        const gap = mark * 2.3;
        return (
          <g key={day?.date ?? i}>
            <g className="dm-moonday" style={delay(160 + i * Math.min(90, 900 / nights.length))}>
              {day && <title>{`${new Date(`${day.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}: ${marks.length} planned`}</title>}
              {r > 5 && <circle cx={p.x} cy={p.y} r={r * 2.2} fill={`url(#${u}mg)`} />}
              <circle cx={p.x} cy={p.y} r={r} fill="#1c2050" stroke="#dfe6ff" strokeOpacity=".24" />
              <path d={moonPath(p.x, p.y, r, f)} fill="#f2f0ff" />
            </g>
            {marks.map((m, k) => {
              const x = p.x;
              const y = r1(p.y + r + gap * (k + 1));
              if (m === 'done') {
                return (
                  <g key={k} className="dm-star is-lit" style={{ ...at(500 + i * 40 + k * 60), transformOrigin: `${x}px ${y}px` }}>
                    <circle cx={x} cy={y} r={mark * 2.6} fill={`url(#${u}glow)`} />
                    <path d={sparkle(x, y, mark * 1.3)} fill="#fff6d6" />
                  </g>
                );
              }
              return m === 'open'
                ? <path key={k} className="dm-star is-dim" d={sparkle(x, y, mark)} fill="#d4d9ff" fillOpacity=".85" style={at(400 + i * 40)} />
                : <circle key={k} className="dm-star is-dim" cx={x} cy={y} r={r1(mark * 0.45)} fill="none" stroke="#b9c0f0" strokeOpacity=".35" style={at(400 + i * 40)} />;
            })}
          </g>
        );
      })}
      <path d={`M0 178 C 110 166, 210 182, 320 174 S 480 168, ${AWAY_W} 176 L${AWAY_W} ${AWAY_H} L0 ${AWAY_H}Z`} fill="#0d0b26" />
      <GrainRect id={`${u}grain`} w={AWAY_W} h={AWAY_H} />
    </svg>
  );
}

const sparkle = (x: number, y: number, s: number): string =>
  `M${x} ${r1(y - s)}C${r1(x + s * 0.12)} ${r1(y - s * 0.12)} ${r1(x + s * 0.12)} ${r1(y - s * 0.12)} ${r1(x + s)} ${y}` +
  `C${r1(x + s * 0.12)} ${r1(y + s * 0.12)} ${r1(x + s * 0.12)} ${r1(y + s * 0.12)} ${x} ${r1(y + s)}` +
  `C${r1(x - s * 0.12)} ${r1(y + s * 0.12)} ${r1(x - s * 0.12)} ${r1(y + s * 0.12)} ${r1(x - s)} ${y}` +
  `C${r1(x - s * 0.12)} ${r1(y - s * 0.12)} ${r1(x - s * 0.12)} ${r1(y - s * 0.12)} ${x} ${r1(y - s)}Z`;

/** The faint path the moons travel along. */
function smoothArc(pts: ReadonlyArray<{ x: number; y: number }>): string {
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join('');
}

export const AWAY_ART = { ground: '#0d0b26', accent: '#ffd9a0' };

// ─── Small notices: a round piece of sky ─────────────────────────────────────
// The update and patch notices wear the milestone's round badge: dawn for
// something new (the sun higher once it is ready to install), night with a
// veiled moon when the check could not get through.

export type SkyBadgeKind = 'dawn' | 'risen' | 'night';

export function SkyBadge({ kind }: { kind: SkyBadgeKind }) {
  const u = useSvgId();
  const night = kind === 'night';
  const sunY = kind === 'risen' ? 27 : 36;
  return (
    <svg className="dm-badge__art" viewBox="0 0 56 56" aria-hidden>
      <defs>
        <clipPath id={`${u}c`}><circle cx="28" cy="28" r="27" /></clipPath>
        <linearGradient id={`${u}s`} x1="0" y1="0" x2="0" y2="1">
          {night
            ? <><stop offset="0" stopColor="#080a26" /><stop offset="1" stopColor="#2a2160" /></>
            : <><stop offset="0" stopColor="#2d2466" /><stop offset=".55" stopColor="#c8687a" /><stop offset="1" stopColor="#ffcc86" /></>}
        </linearGradient>
        <radialGradient id={`${u}g`}>
          <stop offset=".3" stopColor="#fff4c8" stopOpacity=".9" />
          <stop offset="1" stopColor="#ffd58a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g clipPath={`url(#${u}c)`}>
        <rect width="56" height="56" fill={`url(#${u}s)`} />
        {night ? (
          <>
            {[[12, 14], [40, 10], [20, 24], [46, 22], [9, 32]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r=".7" fill="#fff" opacity=".6" />)}
            <circle cx="31" cy="22" r="9" fill="#1c2050" stroke="#dfe6ff" strokeOpacity=".24" />
            <path d={moonPath(31, 22, 9, 0.3)} fill="#f2f0ff" />
            <path d="M14 34c0-3 2.4-5 5.2-5 1.6-2.6 6.6-2.8 8.4.4 2.8-.2 4.8 1.6 4.8 4.6Z" fill="#7d6bd6" fillOpacity=".55" />
          </>
        ) : (
          <g className="dm-badge__sun">
            <circle cx="28" cy={sunY} r="18" fill={`url(#${u}g)`} />
            <circle cx="28" cy={sunY} r="8" fill="#fff3cf" />
          </g>
        )}
        <path d="M0 40 C 12 36, 22 41, 32 38 S 48 35, 56 38 L56 56 L0 56Z" fill={night ? '#1d1744' : '#5e3a74'} />
        <path d="M0 46 C 14 43, 26 47, 38 45 S 52 43, 56 45 L56 56 L0 56Z" fill="#1d1638" />
      </g>
    </svg>
  );
}

// ─── The lists ───────────────────────────────────────────────────────────────

export interface Art<P> {
  id: string;
  name: string;
  /** The colour at the picture's bottom edge: the card's ground in the painted layout. */
  ground: string;
  /** The main button's colour on that ground. */
  accent: string;
  Scene: (props: P) => ReactElement;
}

/**
 * The arts take turns: one per day (`every` = 1) or one per week (7), in list
 * order, so the next day always looks different and the same day always looks
 * the same (reopening a card never changes its picture).
 */
export function pickArt<T>(list: readonly T[], ymd: string, every = 1): T | undefined {
  if (list.length === 0) return undefined;
  const [y, m, d] = ymd.split('-').map(Number);
  const day = Math.floor(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000);
  const n = Math.floor(day / every);
  return list[((n % list.length) + list.length) % list.length];
}

export const DAY_ARTS: Array<Art<{ day: DaySummary }>> = [
  { id: 'night', name: 'Night sky', ground: '#0d0b26', accent: '#fff3c9', Scene: NightSky },
  { id: 'lanterns', name: 'Lantern lake', ground: '#090b24', accent: '#ffc978', Scene: LanternLake },
  { id: 'city', name: 'City windows', ground: '#0b0a20', accent: '#ffd889', Scene: CityWindows },
];

export const WEEK_ARTS: Array<Art<{ week: WeekSummary }>> = [
  { id: 'ridge', name: 'Dawn ridge', ground: '#1d1638', accent: '#ffd9a0', Scene: DawnRidge },
  { id: 'skyline', name: 'Skyline', ground: '#120e28', accent: '#ffc36b', Scene: DawnSkyline },
  { id: 'garden', name: 'Garden', ground: '#151230', accent: '#ffb3c8', Scene: WeekGarden },
];

export const MORNING_ARTS: Array<{ id: string; name: string; Tile: () => ReactElement; light: boolean }> = [
  { id: 'sunrise', name: 'Sunrise', Tile: SunriseTile, light: false },
  { id: 'mist', name: 'Mist', Tile: MistTile, light: true },
];
