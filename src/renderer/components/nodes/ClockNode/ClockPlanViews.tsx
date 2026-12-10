// The day's plans beside the dial, three ways (owner trial, 2026-12-10; drafts on
// the "KRNL0 window headers" design board, Clock 1 / 2 / 3):
//   card — one filled card: the half of the day, its plans, then what is free now
//   ring — each plan's name and time written next to its arc on the dial
//   rail — a straight 12-hour strip, the same plans and the same now line
// The plain list stays the default and lives in index.tsx.

import type { TaskEntry } from './dayModel';
import { useElementSize } from '../../../analytics/useElementSize';
import { CX, CY } from './dialGeometry';

/** 24-hour wall time of an hour-float ("14:05"), wrapped into one day. */
export function hm24(h: number): string {
  const total = ((Math.round(h * 60) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function durText(h: number): string {
  const total = Math.max(0, Math.round(h * 60));
  if (total < 60) return `${total}m`;
  const m = total % 60;
  return m ? `${Math.floor(total / 60)}h${String(m).padStart(2, '0')}` : `${Math.floor(total / 60)}h`;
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

/** What the time now is free for: the plan on now, the next one, or the end of the half. */
function nowLine(p: PlanViewProps): string | null {
  const nowInWindow = p.isToday && (p.viewWindow === 1 ? p.nowFloat >= 12 : p.nowFloat < 12);
  if (!nowInWindow) return null;
  const on = p.activeIdx >= 0 ? p.tasks[p.activeIdx] : undefined;
  if (on) return `Now ${hm24(p.nowFloat)} · on ${on.name} until ${hm24(on.realEnd)}`;
  const next = p.tasks.filter((t) => t.realStart > p.nowFloat).sort((a, b) => a.realStart - b.realStart)[0];
  return `Now ${hm24(p.nowFloat)} · free until ${next ? hm24(next.realStart) : p.viewWindow === 1 ? 'midnight' : 'noon'}`;
}

// ── 1 · Card ──────────────────────────────────────────────────────────────────

export function PlanCard(p: PlanViewProps & { wide: boolean }) {
  const half = p.viewWindow === 1 ? 'afternoon' : 'morning';
  const title = p.isToday ? `This ${half}` : `${p.dayLabel} ${half}`;
  const total = p.tasks.reduce((s, t) => s + Math.max(0, t.realEnd - t.realStart), 0);
  const now = nowLine(p);
  return (
    <div
      data-testid="clock-plan-card"
      className="nowheel"
      style={{
        width: p.wide ? 'min(48%, 300px)' : '100%',
        flex: '0 1 auto',
        minHeight: 0,
        maxHeight: p.wide ? '100%' : 'min(190px, 46%)',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: 12,
        borderRadius: 'var(--k-pop-radius-sm, 14px)',
        background: 'var(--paper-2)',
        fontFamily: 'var(--font-read)',
        marginTop: p.wide ? 0 : 'auto',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{title}</span>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>
          {p.tasks.length} plan{p.tasks.length === 1 ? '' : 's'} · {durText(total)}
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', borderRadius: 10, background: 'var(--paper-3)', overflowY: 'auto', overscrollBehavior: 'contain', minHeight: 0 }}>
        {p.tasks.map((t, i) => {
          const ended = p.isToday && p.nowFloat >= t.realEnd;
          const on = i === p.activeIdx;
          return (
            <button
              type="button"
              key={t.id}
              data-testid="clock-plan-card-row"
              onClick={(e) => p.onOpen(t, e)}
              onContextMenu={(e) => p.onMenu(t, e)}
              onPointerEnter={() => p.onHover(t.id)}
              onPointerLeave={() => p.onHover(null)}
              style={{
                display: 'grid',
                gridTemplateColumns: '8px auto minmax(0, 1fr) auto',
                alignItems: 'center',
                gap: 10,
                minHeight: 40,
                padding: '0 12px',
                border: 0,
                borderTop: i === 0 ? 0 : '1px solid color-mix(in srgb, var(--ink) 8%, transparent)',
                background: p.hoverId === t.id || on ? 'color-mix(in srgb, var(--ink) 6%, transparent)' : 'transparent',
                color: 'var(--ink)',
                textAlign: 'left',
                cursor: 'pointer',
                font: 'inherit',
                flexShrink: 0,
              }}
            >
              <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: t.colorVar, opacity: ended ? 0.5 : 1 }} />
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-2)', whiteSpace: 'nowrap' }}>{hm24(t.realStart)}–{hm24(t.realEnd)}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: ended ? 'var(--ink-3)' : 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: p.isDone(t.id) ? 'line-through' : 'none' }}>{t.name}</span>
              <span style={{ fontSize: 12, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>{durText(t.realEnd - t.realStart)}</span>
            </button>
          );
        })}
      </div>
      {now && (
        <div data-testid="clock-plan-card-now" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--ink-2)', minWidth: 0 }}>
          <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: 'var(--acid)', flexShrink: 0 }} />
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{now}</span>
        </div>
      )}
    </div>
  );
}

// ── 2 · Names on the ring ─────────────────────────────────────────────────────

/** Labels laid over the dial box (position: relative, square). `half` is half the
 *  SVG viewBox side; `labelR` is the radius (viewBox units) just outside the arcs. */
export function RingLabels(p: PlanViewProps & { half: number; labelR: number }) {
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
  // Keep labels on one side apart (a label is two lines, about 15% of the dial's
  // height), then move the whole stack back so it stays centred on its arcs.
  const GAP = 15;
  for (const side of ['left', 'right'] as const) {
    const col = placed.filter((l) => l.side === side).sort((a, b) => a.y - b.y);
    if (col.length < 2) continue;
    const before = col.reduce((s, l) => s + l.y, 0);
    for (let i = 1; i < col.length; i++) {
      const prev = col[i - 1]!;
      const cur = col[i]!;
      if (cur.y - prev.y < GAP) cur.y = prev.y + GAP;
    }
    const shift = (col.reduce((s, l) => s + l.y, 0) - before) / col.length;
    for (const l of col) l.y -= shift;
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
              maxWidth: 130,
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
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
              <span aria-hidden style={{ width: 7, height: 7, borderRadius: 999, background: t.colorVar, flexShrink: 0, order: align === 'right' ? 2 : 0 }} />
              <span style={{ fontFamily: 'var(--font-read)', fontSize: 13, fontWeight: 600, color: ended ? 'var(--ink-3)' : 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: p.isDone(t.id) ? 'line-through' : 'none' }}>{t.name}</span>
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>{hm24(t.realStart)}–{hm24(t.realEnd)}</span>
          </button>
        );
      })}
    </>
  );
}

// ── 3 · Half-day rail ─────────────────────────────────────────────────────────

/** A 12-hour strip: top to bottom beside the dial in a wide window, left to right under it in a narrow one. */
export function PlanRail(p: PlanViewProps & { wide: boolean; laneOf: (id: string) => number; lanes: number }) {
  const h0 = p.viewWindow * 12;
  const frac = (h: number) => Math.min(1, Math.max(0, (h - h0) / 12));
  const vertical = p.wide;
  // How much of this half has gone by (all of it for an earlier half of today, none for later days).
  const elapsed = !p.isToday ? 0 : frac(p.nowFloat);
  const nowInWindow = p.isToday && p.nowFloat >= h0 && p.nowFloat < h0 + 12;
  const pos = (a: number, b: number): React.CSSProperties => (vertical
    ? { top: `${a * 100}%`, height: `${(b - a) * 100}%` }
    : { left: `${a * 100}%`, width: `${(b - a) * 100}%` });
  const lane = (i: number): React.CSSProperties => {
    const w = 100 / p.lanes;
    return vertical ? { left: `calc(${i * w}% + 4px)`, width: `calc(${w}% - 8px)` } : { top: `calc(${i * w}% + 4px)`, height: `calc(${w}% - 8px)` };
  };
  const ticks = [0, 3, 6, 9, 12];
  // The strip's length in px: a block shows its words only when they fit.
  const [stripRef, strip] = useElementSize<HTMLDivElement>();
  const stripLen = vertical ? strip.height : strip.width;
  // Beside a vertical strip, each plan's name sits level with its block, spaced
  // so two-line labels never touch, the stack kept centred on its blocks.
  const LABEL_H = 32;
  const labels = vertical && stripLen > 0 ? (() => {
    const ls = p.tasks
      .map((t) => ({ t, y: ((frac(t.start) + Math.max(frac(t.start) + 0.012, frac(t.end))) / 2) * stripLen - LABEL_H / 2 }))
      .sort((a, b) => a.y - b.y);
    const before = ls.reduce((sum, l) => sum + l.y, 0);
    for (let i = 1; i < ls.length; i++) if (ls[i]!.y - ls[i - 1]!.y < LABEL_H) ls[i]!.y = ls[i - 1]!.y + LABEL_H;
    const shift = ls.length ? (ls.reduce((sum, l) => sum + l.y, 0) - before) / ls.length : 0;
    for (const l of ls) l.y -= shift;
    // Inside the strip's length, top and bottom.
    const over = ls.length ? ls[ls.length - 1]!.y + LABEL_H - stripLen : 0;
    if (over > 0) for (const l of ls) l.y -= over;
    const under = ls.length ? -ls[0]!.y : 0;
    if (under > 0) for (const l of ls) l.y += under;
    return ls;
  })() : [];
  return (
    <div
      data-testid="clock-plan-rail"
      style={{
        display: 'flex',
        flexDirection: vertical ? 'row' : 'column',
        gap: 6,
        width: vertical ? 'min(46%, 260px)' : '100%',
        height: vertical ? '100%' : 74,
        flex: '0 0 auto',
        boxSizing: 'border-box',
        padding: vertical ? '6px 0' : 0,
        marginTop: vertical ? 0 : 'auto',
      }}
    >
      {/* Hour marks along the strip. */}
      <div aria-hidden style={{ position: 'relative', [vertical ? 'width' : 'height']: vertical ? 22 : 14, flex: '0 0 auto', fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-4)', order: vertical ? 0 : 2 }}>
        {ticks.map((k) => (
          <span key={k} style={{ position: 'absolute', ...(vertical ? { top: `${(k / 12) * 100}%`, right: 0, transform: 'translateY(-50%)' } : { left: `${(k / 12) * 100}%`, top: 0, transform: k === 0 ? 'none' : k === 12 ? 'translateX(-100%)' : 'translateX(-50%)' }) }}>
            {String((h0 + k) % 24 === 0 && k === 12 ? 24 : h0 + k).padStart(2, '0')}
          </span>
        ))}
      </div>
      <div ref={stripRef} style={{ position: 'relative', flex: vertical ? '0 0 44px' : '1 1 auto', minWidth: 0, minHeight: 0, borderRadius: 10, background: 'var(--paper-2)', overflow: 'hidden' }}>
        {elapsed > 0 && (
          <div aria-hidden style={{ position: 'absolute', ...(vertical ? { left: 0, right: 0 } : { top: 0, bottom: 0 }), ...pos(0, elapsed), background: 'color-mix(in srgb, var(--acid) 10%, transparent)' }} />
        )}
        {p.tasks.map((t) => {
          const a = frac(t.start);
          const b = Math.max(a + 0.012, frac(t.end));
          const ended = p.isToday && p.nowFloat >= t.realEnd;
          // Vertical: two lines need ~32 px, the name alone ~18. Horizontal: the name needs ~44 px.
          const len = (b - a) * stripLen;
          const words: 'both' | 'none' = vertical ? 'none' : (len >= 44 ? 'both' : 'none');
          return (
            <button
              type="button"
              key={t.id}
              data-testid="clock-rail-block"
              onClick={(e) => p.onOpen(t, e)}
              onContextMenu={(e) => p.onMenu(t, e)}
              onPointerEnter={() => p.onHover(t.id)}
              onPointerLeave={() => p.onHover(null)}
              title={`${t.name} · ${hm24(t.realStart)}–${hm24(t.realEnd)}`}
              style={{
                position: 'absolute',
                ...pos(a, b),
                ...lane(p.laneOf(t.id)),
                boxSizing: 'border-box',
                margin: vertical ? '1px 0' : '0 1px',
                padding: words === 'none' ? 0 : '3px 7px',
                border: 0,
                borderRadius: 7,
                background: `color-mix(in srgb, ${t.colorVar} ${p.hoverId === t.id ? 48 : 34}%, var(--paper-2))`,
                color: 'var(--ink)',
                opacity: ended ? 0.7 : 1,
                overflow: 'hidden',
                textAlign: 'left',
                cursor: 'pointer',
                font: 'inherit',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-start',
                gap: 1,
              }}
            >
              {words === 'both' && <span style={{ fontFamily: 'var(--font-read)', fontSize: 12, fontWeight: 600, lineHeight: '15px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%', textDecoration: p.isDone(t.id) ? 'line-through' : 'none' }}>{t.name}</span>}
              {words === 'both' && <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-2)', whiteSpace: 'nowrap' }}>{hm24(t.realStart)}–{hm24(t.realEnd)}</span>}
            </button>
          );
        })}
        {nowInWindow && (
          <div aria-hidden data-testid="clock-rail-now" style={{ position: 'absolute', ...(vertical ? { left: 0, right: 0, top: `${elapsed * 100}%`, height: 2 } : { top: 0, bottom: 0, left: `${elapsed * 100}%`, width: 2 }), background: 'var(--acid)', zIndex: 1 }} />
        )}
      </div>
      {vertical && (
        <div style={{ position: 'relative', flex: '1 1 auto', minWidth: 0 }}>
          {labels.map(({ t, y }) => {
            const ended = p.isToday && p.nowFloat >= t.realEnd;
            return (
              <button
                type="button"
                key={t.id}
                data-testid="clock-rail-label"
                onClick={(e) => p.onOpen(t, e)}
                onContextMenu={(e) => p.onMenu(t, e)}
                onPointerEnter={() => p.onHover(t.id)}
                onPointerLeave={() => p.onHover(null)}
                style={{
                  position: 'absolute', left: 0, right: 0, top: y, height: LABEL_H,
                  display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 1,
                  padding: '0 8px', boxSizing: 'border-box', border: 0, borderRadius: 8,
                  background: p.hoverId === t.id ? 'var(--paper-2)' : 'transparent',
                  textAlign: 'left', cursor: 'pointer', font: 'inherit', minWidth: 0,
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: '100%' }}>
                  <span aria-hidden style={{ width: 7, height: 7, borderRadius: 999, background: t.colorVar, flexShrink: 0 }} />
                  <span style={{ fontFamily: 'var(--font-read)', fontSize: 12.5, fontWeight: 600, lineHeight: '15px', color: ended ? 'var(--ink-3)' : 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: p.isDone(t.id) ? 'line-through' : 'none' }}>{t.name}</span>
                </span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, lineHeight: '13px', color: 'var(--ink-3)', whiteSpace: 'nowrap', paddingLeft: 13 }}>{hm24(t.realStart)}–{hm24(t.realEnd)}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
