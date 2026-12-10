// The day's plans on the Clock: each plan's name and time stand in a column beside
// the dial, joined to the middle of its arc by a thin line (owner pick "Ring",
// 2026-12-10). The dial keeps its full size; the columns take the room beside it.

import type { TaskEntry } from './dayModel';

/** 24-hour wall time of an hour-float ("14:05"), wrapped into one day. */
export function hm24(h: number): string {
  const total = ((Math.round(h * 60) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export interface PlanViewProps {
  tasks: TaskEntry[];
  /** Index in `tasks` of the plan going on now, or -1. */
  activeIdx: number;
  isToday: boolean;
  /** Now, as an hour-float of today. */
  nowFloat: number;
  /** 0 = midnight to noon, 1 = noon to midnight. */
  viewWindow: 0 | 1;
  dayLabel: string;
  hoverId: string | null;
  isDone: (id: string) => boolean;
  onHover: (id: string | null) => void;
  onOpen: (t: TaskEntry, e: React.MouseEvent) => void;
  onMenu: (t: TaskEntry, e: React.MouseEvent) => void;
}

// Label sizes (px). A label is the name over its time; a crowded side shows names only.
const FULL_H = 36;
const NAME_H = 22;
const GAP_X = 18;      // dial edge → label column
const MAX_COL = 180;   // widest a column gets
const MIN_DIAL = 150;

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** Width of a name in the label font (canvas measure; a fair guess where there is no canvas). */
function textW(s: string, font: string): number {
  if (measureCtx === undefined) {
    try { measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null; } catch { measureCtx = null; }
  }
  if (measureCtx) {
    measureCtx.font = font;
    const w = measureCtx.measureText(s).width;
    if (w > 0) return w;
  }
  return s.length * 7.4;
}

export interface RingLabel {
  t: TaskEntry;
  side: 'left' | 'right';
  /** Label box, in stage px. `x` is its left edge. */
  x: number;
  y: number;
  w: number;
  h: number;
  compact: boolean;
  /** Where its line meets the arc (stage px). */
  ax: number;
  ay: number;
}

export interface RingLayout {
  /** sides: columns left and right of the dial, joined by lines. below: a narrow,
   *  tall window, where the dial keeps the width and the names sit in a grid under it. */
  mode: 'sides' | 'below';
  dialPx: number;
  cx: number;
  cy: number;
  labels: RingLabel[];
}

/**
 * Lay the dial and its label columns out in a stage of `w` × `h` px.
 * `half` is half the dial SVG's viewBox side; `arcR` gives each plan's arc radius
 * (viewBox units: its lane), where its line starts.
 */
export function layoutRing(tasks: TaskEntry[], w: number, h: number, half: number, arcR: (t: TaskEntry) => number, fontPx = 13): RingLayout {
  const angleOf = (t: TaskEntry) => (((((t.start + t.end) / 2) % 12) + 12) % 12) / 12 * Math.PI * 2;
  const sideOf = (t: TaskEntry): 'left' | 'right' => (Math.sin(angleOf(t)) >= -1e-9 ? 'right' : 'left');
  const nameFont = `600 ${fontPx}px Geist, system-ui, sans-serif`;
  const labelW = (t: TaskEntry) => Math.min(MAX_COL, Math.max(textW(t.name, nameFont) + 16, 92));
  const colW = { left: 0, right: 0 };
  for (const t of tasks) colW[sideOf(t)] = Math.max(colW[sideOf(t)], labelW(t));
  const side = (s: 'left' | 'right') => (colW[s] > 0 ? colW[s] + GAP_X : 0);
  // The dial keeps the full height unless the columns need some of the width.
  const sideDial = Math.max(MIN_DIAL, Math.min(h, w - 2 * Math.max(side('left'), side('right'))));
  // Too little room beside it (a narrow, tall window): the names go under the dial.
  if (sideDial < Math.min(w, h) * 0.7 && h > w * 0.9) {
    const cols = w >= 260 ? 2 : 1;
    const sorted = [...tasks].sort((p, q) => p.realStart - q.realStart);
    const rows = Math.ceil(sorted.length / cols);
    let lh = FULL_H;
    let dialPx = Math.min(w, h - rows * lh - 10);
    // Names only when the dial would get smaller than ~45% of the window's height.
    if (dialPx < h * 0.45) { lh = NAME_H; dialPx = Math.min(w, h - rows * lh - 10); }
    dialPx = Math.max(MIN_DIAL, dialPx);
    const gridW = Math.min(w - 8, cols * 200);
    const cellW = (gridW - (cols - 1) * 12) / cols;
    const x0 = (w - gridW) / 2;
    const y0 = dialPx + 10;
    return {
      mode: 'below', dialPx, cx: w / 2, cy: dialPx / 2,
      labels: sorted.map((t, i) => ({
        t, side: 'right' as const, x: x0 + (i % cols) * (cellW + 12), y: y0 + Math.floor(i / cols) * lh,
        w: cellW, h: lh, compact: lh < FULL_H, ax: 0, ay: 0,
      })),
    };
  }
  const dialPx = sideDial;
  const cx = w / 2;
  const cy = h / 2;
  const scale = dialPx / (half * 2);

  const labels: RingLabel[] = [];
  for (const s of ['left', 'right'] as const) {
    const col = tasks.filter((t) => sideOf(t) === s).map((t) => {
      const a = angleOf(t);
      const rPx = arcR(t) * scale;
      return { t, ax: cx + rPx * Math.sin(a), ay: cy - rPx * Math.cos(a) };
    }).sort((p, q) => p.ay - q.ay);
    if (col.length === 0) continue;
    const compact = col.length * FULL_H > h;
    const lh = compact ? Math.max(16, Math.min(NAME_H, h / col.length)) : FULL_H;
    // Each label wants its middle level with its arc; push them apart, keep the
    // stack centred on the arcs, then inside the stage.
    const ys = col.map((c) => c.ay - lh / 2);
    const before = ys.reduce((a, b) => a + b, 0);
    for (let i = 1; i < ys.length; i++) if (ys[i]! - ys[i - 1]! < lh) ys[i] = ys[i - 1]! + lh;
    const shift = (ys.reduce((a, b) => a + b, 0) - before) / ys.length;
    for (let i = 0; i < ys.length; i++) ys[i]! -= shift;
    const over = ys[ys.length - 1]! + lh - h;
    if (over > 0) for (let i = 0; i < ys.length; i++) ys[i]! -= over;
    const under = -ys[0]!;
    if (under > 0) for (let i = 0; i < ys.length; i++) ys[i]! += under;
    const cw = Math.max(0, Math.min(colW[s], (w - dialPx) / 2 - GAP_X));
    col.forEach((c, i) => {
      const x = s === 'right' ? cx + dialPx / 2 + GAP_X : cx - dialPx / 2 - GAP_X - cw;
      labels.push({ t: c.t, side: s, x, y: ys[i]!, w: cw, h: lh, compact, ax: c.ax, ay: c.ay });
    });
  }
  return { mode: 'sides', dialPx, cx, cy, labels };
}

/** The label columns and their lines, laid over the stage (position: relative). */
export function RingLabels(p: PlanViewProps & { layout: RingLayout; width: number; height: number; fontPx: number }) {
  const { layout } = p;
  return (
    <>
      <svg aria-hidden width={p.width} height={p.height} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible' }}>
        {layout.mode === 'sides' && layout.labels.map((l) => {
          const ex = l.side === 'right' ? l.x - 4 : l.x + l.w + 4;
          const ey = l.y + (l.compact ? l.h / 2 : 11);
          const hot = p.hoverId === l.t.id;
          // From the arc straight out, then level into the label.
          const kx = l.side === 'right' ? Math.max(l.ax + 6, ex - 10) : Math.min(l.ax - 6, ex + 10);
          return (
            <polyline
              key={l.t.id}
              points={`${l.ax},${l.ay} ${kx},${ey} ${ex},${ey}`}
              fill="none"
              stroke={hot ? 'var(--ink-2)' : 'color-mix(in srgb, var(--ink) 28%, transparent)'}
              strokeWidth={1}
            />
          );
        })}
      </svg>
      {layout.labels.map((l) => {
        const ended = p.isToday && p.nowFloat >= l.t.realEnd;
        const on = p.activeIdx >= 0 && p.tasks[p.activeIdx]?.id === l.t.id;
        return (
          <button
            type="button"
            key={l.t.id}
            data-testid="clock-ring-label"
            data-side={l.side}
            onClick={(e) => p.onOpen(l.t, e)}
            onContextMenu={(e) => p.onMenu(l.t, e)}
            onPointerEnter={() => p.onHover(l.t.id)}
            onPointerLeave={() => p.onHover(null)}
            title={`${l.t.name} · ${hm24(l.t.realStart)}–${hm24(l.t.realEnd)}`}
            style={{
              position: 'absolute',
              left: l.x,
              top: l.y,
              width: l.w,
              height: l.h,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: l.compact ? 'center' : 'flex-start',
              alignItems: l.side === 'right' ? 'flex-start' : 'flex-end',
              gap: 2,
              padding: 0,
              border: 0,
              background: 'transparent',
              cursor: 'pointer',
              font: 'inherit',
              textAlign: l.side === 'right' ? 'left' : 'right',
              zIndex: 2,
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: '100%', minWidth: 0, flexDirection: l.side === 'right' ? 'row' : 'row-reverse' }}>
              <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: l.t.colorVar, flexShrink: 0, opacity: ended ? 0.55 : 1 }} />
              <span style={{
                fontFamily: 'var(--font-read)', fontSize: p.fontPx, fontWeight: on ? 700 : 600, lineHeight: 1.2,
                color: p.hoverId === l.t.id || on ? 'var(--ink)' : ended ? 'var(--ink-3)' : 'var(--ink)',
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0,
                textDecoration: p.isDone(l.t.id) ? 'line-through' : 'none',
              }}>{l.t.name}</span>
            </span>
            {!l.compact && (
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: Math.max(10.5, p.fontPx - 2), lineHeight: 1.2, color: on ? 'var(--acid-ink, var(--acid))' : 'var(--ink-3)', whiteSpace: 'nowrap', padding: l.side === 'right' ? '0 0 0 14px' : '0 14px 0 0' }}>
                {hm24(l.t.realStart)}–{hm24(l.t.realEnd)}
              </span>
            )}
          </button>
        );
      })}
    </>
  );
}
