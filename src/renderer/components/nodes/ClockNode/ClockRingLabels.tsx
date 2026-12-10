// The day's plans on the Clock: each plan's name and time written next to its arc
// (owner pick "Ring" of three tried in the app, 2026-12-10; it replaced the list
// that floated beside the dial in small grey type).

import type { TaskEntry } from './dayModel';
import { CX, CY } from './dialGeometry';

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
  /** The shown day, for the card's title on another day ("Fri afternoon"). */
  dayLabel: string;
  hoverId: string | null;
  isDone: (id: string) => boolean;
  onHover: (id: string | null) => void;
  onOpen: (t: TaskEntry, e: React.MouseEvent) => void;
  onMenu: (t: TaskEntry, e: React.MouseEvent) => void;
}

/** Labels laid over the dial box (position: relative, square). `half` is half the
 *  SVG viewBox side; `labelR` is the radius (viewBox units) just outside the arcs. */
export function RingLabels(p: PlanViewProps & { half: number; labelR: number; boxPx: number; sideRoomPx: number }) {
  // A two-line label is ~34 px tall, a name alone ~20 px; spacing is worked out
  // in px of the real dial so labels never touch, at any window size.
  const box = Math.max(120, p.boxPx);
  const fullGap = (36 / box) * 100;
  const nameGap = (22 / box) * 100;
  // Where each label sits, in % of the dial box, from the middle of its arc.
  const placed = p.tasks.map((t) => {
    const mid = ((((t.start + t.end) / 2) % 12) + 12) % 12;
    const a = (mid / 12) * Math.PI * 2;
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    const x = ((CX + p.labelR * sin - (CX - p.half)) / (p.half * 2)) * 100;
    const y = ((CY - p.labelR * cos - (CY - p.half)) / (p.half * 2)) * 100;
    const side: 'right' | 'left' | 'top' | 'bottom' = Math.abs(sin) < 0.26 ? (cos > 0 ? 'top' : 'bottom') : sin > 0 ? 'right' : 'left';
    return { t, x, y, side };
  });
  // Keep labels on one side apart, then move the whole stack back so it stays
  // centred on its arcs. A label is two lines (about 15% of the dial's height);
  // a side with more plans than fit drops the times and packs the names closer.
  const compact = new Set<'left' | 'right'>();
  for (const side of ['left', 'right'] as const) {
    const col = placed.filter((l) => l.side === side).sort((a, b) => a.y - b.y);
    if (col.length < 2) continue;
    const span = 116; // % of the dial box the stack may use (a little past its top and bottom)
    const gap = col.length * fullGap <= span ? fullGap : Math.max(nameGap, span / col.length);
    if (gap < fullGap) compact.add(side);
    const before = col.reduce((s, l) => s + l.y, 0);
    for (let i = 1; i < col.length; i++) {
      const prev = col[i - 1]!;
      const cur = col[i]!;
      if (cur.y - prev.y < gap) cur.y = prev.y + gap;
    }
    const shift = (col.reduce((s, l) => s + l.y, 0) - before) / col.length;
    for (const l of col) l.y -= shift;
    // Never past the window's top or bottom.
    const over = col[col.length - 1]!.y - 108;
    if (over > 0) for (const l of col) l.y -= over;
    const under = -8 - col[0]!.y;
    if (under > 0) for (const l of col) l.y += under;
  }
  return (
    <>
      {placed.map(({ t, x, y, side }) => {
        const transform = side === 'right' ? 'translate(6px, -50%)'
          : side === 'left' ? 'translate(calc(-100% - 6px), -50%)'
            : side === 'top' ? 'translate(-50%, calc(-100% - 4px))'
              : 'translate(-50%, 4px)';
        const align = side === 'left' ? 'right' : side === 'right' ? 'left' : 'center';
        const ended = p.isToday && p.nowFloat >= t.realEnd;
        return (
          <button
            type="button"
            key={t.id}
            data-testid="clock-ring-label"
            onClick={(e) => p.onOpen(t, e)}
            onContextMenu={(e) => p.onMenu(t, e)}
            onPointerEnter={() => p.onHover(t.id)}
            onPointerLeave={() => p.onHover(null)}
            title={`${t.name} · ${hm24(t.realStart)}–${hm24(t.realEnd)}`}
            style={{
              position: 'absolute',
              left: `${x}%`,
              top: `${y}%`,
              transform,
              display: 'flex',
              flexDirection: 'column',
              alignItems: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center',
              gap: 1,
              // As wide as the room between the dial and the window's edge.
              maxWidth: Math.max(60, Math.min(170, p.sideRoomPx - 8)),
              minWidth: 0,
              padding: '3px 6px',
              border: 0,
              borderRadius: 8,
              background: p.hoverId === t.id ? 'var(--paper-2)' : 'transparent',
              cursor: 'pointer',
              font: 'inherit',
              textAlign: align,
              zIndex: 2,
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: '100%', minWidth: 0 }}>
              <span aria-hidden style={{ width: 7, height: 7, borderRadius: 999, background: t.colorVar, flexShrink: 0, order: align === 'right' ? 2 : 0 }} />
              <span style={{ fontFamily: 'var(--font-read)', fontSize: 13, fontWeight: 600, color: ended ? 'var(--ink-3)' : 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: p.isDone(t.id) ? 'line-through' : 'none' }}>{t.name}</span>
            </span>
            {!(side === 'left' || side === 'right') || !compact.has(side) ? (
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>{hm24(t.realStart)}–{hm24(t.realEnd)}</span>
            ) : null}
          </button>
        );
      })}
    </>
  );
}
