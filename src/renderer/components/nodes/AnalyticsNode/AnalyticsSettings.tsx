// Analytics settings (Decision 78) — a sheet opened by the gear. Compare as
// its own explained tile; then a card per chapter in the chapter's colour,
// each chart a row with a small drawing of it and a switch; then Show all and
// the history wipe (hold to confirm).

import { useRef, type ReactNode } from 'react';
import { HoldButton } from '../../ui/HoldButton';
import { useBoardStore } from '../../../store/boardStore';
import { CHAPTER_CARDS, chaptersFor } from './guide';
import { ANALYTICS_CARD_LABELS, type AnalyticsCardId, type ChapterId } from './types';
import { SwitchVisual } from '../../ui/Switch';
import { Icon, useInkOn, type IconName } from './kit';

interface Props {
  hiddenCards: readonly AnalyticsCardId[];
  easy: boolean;
  compare: boolean;
  rangeDays: number;
  onCompare: (on: boolean) => void;
  onToggleHidden: (id: AnalyticsCardId) => void;
  onReset: () => void;
  onClose: () => void;
}

/** Each chapter's colour (its card fill and its marks) and icon. */
const CHAPTER_LOOK: Record<ChapterId, { fill: string; mark: string; icon: IconName; blurb: string }> = {
  overview: { fill: 'var(--an-card-focus)', mark: 'var(--an-focus)', icon: 'day', blurb: 'Your days' },
  rhythm: { fill: 'var(--an-card-sessions)', mark: 'var(--an-sessions)', icon: 'hour', blurb: 'When you work best' },
  time: { fill: 'var(--an-card-tasks)', mark: 'var(--an-tasks)', icon: 'tag', blurb: 'Where your time goes' },
  plans: { fill: 'var(--an-card-break)', mark: 'var(--an-break)', icon: 'target', blurb: 'Planned against spent' },
  habits: { fill: 'var(--an-card-habits)', mark: 'var(--an-habits)', icon: 'habits', blurb: 'Keeping it up' },
};

/** A small drawing of each chart, in currentColor (28 × 18). */
const GLYPH: Partial<Record<AnalyticsCardId, ReactNode>> = {
  'overview.activity': (<>{[[3, 3, 9], [9, 6, 14], [15, 2, 7], [15, 10, 15], [21, 5, 12]].map(([x, a, b]) => <rect key={`${x}-${a}`} x={x! - 1.6} y={a} width={3.2} height={b! - a!} rx={1.6} />)}</>),
  'overview.totals': (<>{[2, 9, 16, 23].map((x) => <rect key={x} x={x} y={6} width={5} height={7} rx={1.5} opacity={0.85} />)}</>),
  'overview.dowHour': (<>{Array.from({ length: 12 }, (_, i) => <circle key={i} cx={4 + (i % 6) * 4} cy={5 + Math.floor(i / 6) * 7} r={[1, 2.2, 1.4, 2.6, 1.8, 1][i % 6]} />)}</>),
  'calendar.heatmap': (<>{Array.from({ length: 21 }, (_, i) => <circle key={i} cx={3 + (i % 7) * 3.7} cy={4 + Math.floor(i / 7) * 5} r={1.2} opacity={[0.35, 1, 0.6, 0.85, 0.4, 1, 0.7][(i * 3) % 7]} />)}</>),
  'insights.histogramFocus': (<>{[[3, 6], [8, 12], [13, 15], [18, 9], [23, 5]].map(([x, h]) => <rect key={x} x={x} y={17 - h!} width={3.4} height={h} rx={1} />)}</>),
  'time.list': (<><path d="M2 3C14 3 14 9 26 9" fill="none" stroke="currentColor" strokeWidth={4} strokeOpacity={0.55} /><path d="M2 10C14 10 14 15 26 15" fill="none" stroke="currentColor" strokeWidth={3} strokeOpacity={0.4} /></>),
  'time.daily': (<>{[[3, 7, 5], [9, 4, 6], [15, 9, 3], [21, 3, 8]].map(([x, a, b]) => <g key={x}><rect x={x} y={17 - a! - b!} width={4} height={a} rx={1} /><rect x={x} y={17 - b!} width={4} height={b} rx={1} opacity={0.45} /></g>)}</>),
  'time.log': (<>{Array.from({ length: 12 }, (_, i) => <rect key={i} x={3 + (i % 6) * 4} y={4 + Math.floor(i / 6) * 6} width={3} height={4} rx={1} opacity={[0.2, 0.8, 0.2, 1, 0.5, 0.2][i % 6]} />)}</>),
  'estimates.perTask': (<><line x1={5} x2={20} y1={6} y2={6} stroke="currentColor" strokeWidth={2} /><circle cx={5} cy={6} r={2.4} fill="none" stroke="currentColor" strokeWidth={1.4} /><circle cx={20} cy={6} r={2.6} /><line x1={5} x2={13} y1={13} y2={13} stroke="currentColor" strokeWidth={2} opacity={0.6} /><circle cx={13} cy={13} r={2.4} fill="none" stroke="currentColor" strokeWidth={1.4} /><circle cx={9} cy={13} r={2.6} /></>),
  'estimates.mix': (<><rect x={2} y={6} width={14} height={7} rx={2} /><rect x={17} y={6} width={5} height={7} rx={1} opacity={0.6} /><rect x={23} y={6} width={3} height={7} rx={1} opacity={0.35} /></>),
  'estimates.daily': (<>{[[3, 10, 7], [10, 12, 12], [17, 8, 5], [24, 11, 9]].map(([x, p, w]) => <g key={x}><rect x={x! - 0.5} y={17 - p!} width={4} height={p} rx={1} fill="none" stroke="currentColor" strokeWidth={1} opacity={0.6} /><rect x={x! + 0.5} y={17 - w!} width={2} height={w} rx={0.8} /></g>)}</>),
  'sources.list': (<><rect x={2} y={4} width={11} height={4} rx={2} /><circle cx={17} cy={6} r={2} /><rect x={21} y={4} width={5} height={4} rx={2} /><circle cx={4} cy={13} r={2} /><rect x={8} y={11} width={8} height={4} rx={2} opacity={0.7} /><circle cx={21} cy={13} r={2} opacity={0.7} /></>),
  'sources.streaks': (<>{[3, 7, 11, 15, 19, 23].map((x, i) => <rect key={x} x={x} y={6} width={3} height={7} rx={1} opacity={[1, 0.4, 0.8, 0.25, 0.9, 0.55][i]} />)}</>),
};

const sheet: React.CSSProperties = {
  position: 'absolute', inset: 0, zIndex: 10, display: 'flex', flexDirection: 'column', gap: 12,
  padding: '12px 14px 0', boxSizing: 'border-box', overflowY: 'auto', overflowX: 'hidden', background: 'var(--k-an-bg, var(--node-bg))',
  font: '12px var(--font-read, var(--font-sans))', color: 'var(--an-ink)',
};
const switchColors = { offTrack: 'var(--an-line-2)', offKnob: 'var(--an-ink-3)' };
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

export function AnalyticsSettings({ hiddenCards, easy, compare, rangeDays, onCompare, onToggleHidden, onReset, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useInkOn(ref, '.an-set__head');
  const chapters = chaptersFor(easy);
  const anyHidden = chapters.some((c) => CHAPTER_CARDS[c.id].some((id) => hiddenCards.includes(id)));
  // Two columns of even height: each chapter goes to the shorter one (a head
  // counts as a row and a half). One column when narrow, in chapter order.
  const cols: [ChapterId[], ChapterId[]] = [[], []];
  const tall = [0, 0];
  for (const c of chapters) {
    const i = tall[0]! <= tall[1]! ? 0 : 1;
    cols[i].push(c.id);
    tall[i]! += 1.5 + CHAPTER_CARDS[c.id].length;
  }
  const order = (id: ChapterId) => chapters.findIndex((c) => c.id === id);
  const labelOf = (id: ChapterId) => chapters.find((c) => c.id === id)?.label ?? id;
  return (
    <div ref={ref} data-testid="analytics-settings" className="an-set nodrag" onMouseDown={stop} style={sheet} role="dialog" aria-label="Analytics settings">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ font: '600 14px var(--font-read, var(--font-sans))' }}>Analytics settings</div>
          <div style={{ fontSize: 12, color: 'var(--an-ink-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Choose what each chapter shows</div>
        </div>
        <span style={{ flex: 1 }} />
        <button type="button" data-testid="analytics-settings-done" onClick={onClose} className="an-set__done kw-done">Done</button>
      </div>

      <button type="button" role="switch" aria-checked={compare} data-testid="analytics-setting-compare" onClick={() => onCompare(!compare)} className="an-set__compare" data-on={compare || undefined}>
        <svg width="40" height="30" viewBox="0 0 40 30" aria-hidden="true" style={{ flex: 'none' }}>
          {[[8, 6, 20], [20, 9, 24], [32, 4, 16]].map(([x, a, b]) => (
            <g key={x}>
              <rect x={x! - 4.5} y={a! - 2} width={9} height={b! - a! + 4} rx={4.5} fill="none" stroke="var(--an-ink-3)" strokeOpacity={compare ? 0.8 : 0.35} strokeDasharray={compare ? undefined : '2 2'} />
              <rect x={x! - 3} y={a! + 2} width={6} height={b! - a! - 2} rx={3} fill="var(--an-focus)" />
            </g>
          ))}
        </svg>
        <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
          <b style={{ display: 'block', fontSize: 12.5, fontWeight: 600 }}>Compare with the {rangeDays} days before</b>
          <span style={{ display: 'block', fontSize: 11.5, color: 'var(--an-ink-3)' }}>Draws the period before as outlines behind your days</span>
        </span>
        <SwitchVisual on={compare} {...switchColors} />
      </button>

      <div className="an-set__grid">
        {cols.map((col, ci) => (
          <div key={ci} className="an-set__col">
        {col.map((cid) => {
          const look = CHAPTER_LOOK[cid];
          const ids = CHAPTER_CARDS[cid];
          const shown = ids.filter((id) => !hiddenCards.includes(id)).length;
          return (
            <section key={cid} className="an-set__card" data-testid={`analytics-settings-${cid}`} style={{ order: order(cid), ['--c' as string]: look.fill, ['--m' as string]: look.mark } as React.CSSProperties}>
              <header className="an-set__head">
                <span className="an-set__ic"><Icon name={look.icon} size={14} /></span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <b style={{ display: 'block', fontSize: 13, fontWeight: 650, lineHeight: 1.2 }}>{labelOf(cid)}</b>
                  <span className="an-set__blurb">{look.blurb}</span>
                </span>
                <span className="an-set__count">{shown} of {ids.length}</span>
              </header>
              {ids.map((id) => {
                const on = !hiddenCards.includes(id);
                return (
                  <button key={id} type="button" role="switch" aria-checked={on} data-testid={`analytics-setting-${id}`} title={ANALYTICS_CARD_LABELS[id]} onClick={() => onToggleHidden(id)} className="an-set__row" data-on={on || undefined}>
                    <span className="an-set__glyph"><svg width="28" height="18" viewBox="0 0 28 18" fill="currentColor" aria-hidden="true">{GLYPH[id]}</svg></span>
                    <span className="an-set__name">{ANALYTICS_CARD_LABELS[id]}</span>
                    <SwitchVisual on={on} {...switchColors} />
                  </button>
                );
              })}
            </section>
          );
        })}
          </div>
        ))}
      </div>

      <div className="an-set__foot">
        <button type="button" data-testid="analytics-reset-layout" onClick={onReset} disabled={!anyHidden} className="an-set__quiet">Show all charts</button>
        <span style={{ flex: 1 }} />
        <span title="Erases finished-task records and Timer sessions. Habits are kept." style={{ display: 'inline-flex' }}>
          <HoldButton testId="analytics-clear-history" label="Hold to clear focus history" holdingLabel="Keep holding to clear…" accent="var(--an-over)" onConfirm={() => useBoardStore.getState().clearFocusHistory()}
            style={{ fontFamily: 'var(--font-read, var(--font-sans))', fontSize: 12, letterSpacing: 0, textTransform: 'none', padding: '0 12px', height: 28, borderRadius: 8 }} />
        </span>
      </div>
    </div>
  );
}
