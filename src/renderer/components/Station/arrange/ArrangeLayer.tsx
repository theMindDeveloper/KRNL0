/**
 * Arranging My layout in place (Decision 79, layout-maker.md; owner 2026-12-11).
 *
 * One rule: two rows, windows side by side. While arranging, the Station shows
 * the layout as cards; with one row, the second row is an empty lane under it.
 * Carry a window (from the bar above, or its card): a circle in its colour
 * follows the pointer, and the cards of the row under it part to show the gap
 * where it will go, at its real size (like moving apps on a phone). Let go:
 * the window's colour spreads through its card from where it was dropped.
 * A card's × (or dragging it up out of the Station) sends it back to the bar.
 *
 * The draft, the rules and the sizes live in store/splitLayout.ts and
 * src/shared (one gate for every change); the places in boardGeometry.ts.
 * Theme tokens only (styles/arrange.css).
 */

import { useEffect, useMemo, useRef } from 'react';
import { useArrange } from '../../../store/arrangeState';
import { arrangePreset, cancelArrange, commitQuickMove, finishArrange, liveLayout, setDraft } from '../../../store/splitLayout';
import { LAYOUT_PRESETS } from '../../../../shared/layoutPresets';
import { contains, hideWindow, windowsIn, type Item, type LayoutWindow, type SplitLayout } from '../../../../shared/splitLayout';
import { useElementSize } from '../../../analytics/useElementSize';
import { boardOf, makePicker, planDrop, rectsOf, type Box, type DropTarget } from './boardGeometry';
import { carryWindow } from './carry';

export const WINDOW_TITLE: Readonly<Record<LayoutWindow, string>> = {
  pomo: 'Timer', todo: 'Todos', habit: 'Habits', calendar: 'Calendar', clock: 'Clock', analytics: 'Analytics', health: 'Health', term: 'Terminal', canvas: 'Canvas',
};

const OUT = 'out';
const place = (b: Box): React.CSSProperties => ({ transform: `translate(${b.x}px, ${b.y}px)`, width: b.w, height: b.h });

/** How long the board stays after a quick move's drop: the colour fills, then it fades to the real windows. */
const QUICK_LAND_MS = 380;
const QUICK_FADE_MS = 200;
let quickTimer = 0;

/** A quick move is over: the board goes, the real windows show. */
function endQuick(): void {
  window.clearTimeout(quickTimer);
  useArrange.setState({ quick: 'leaving' });
  quickTimer = window.setTimeout(() => useArrange.setState({ quick: false, draft: null, carry: null, landed: null }), QUICK_FADE_MS);
}

/**
 * Starts carrying `w`: from its button in the bar, its card (while arranging),
 * or its window's grip. Inside Arrange the draft changes; outside it this is a
 * quick move (owner, 2026-12-11): the same board for the length of the carry,
 * and the drop is saved at once. One way of moving a window, everywhere.
 */
function beginCarry(e: React.PointerEvent<HTMLElement>, w: LayoutWindow, onClick?: () => void): void {
  const st = useArrange.getState();
  const area = document.querySelector<HTMLElement>('[data-split-area]');
  if (!area || st.quick === 'carrying') return;
  const quick = !st.active;
  const draft = quick ? liveLayout() : st.draft;
  if (!draft) return;
  const r = area.getBoundingClientRect();
  const plan = planDrop(draft, w, { width: r.width, height: r.height }, !quick);
  const picker = makePicker(plan);
  // A placed window carried up out of the Station goes back to the bar.
  const out: DropTarget | null = contains(draft.tree, w) ? { key: OUT, next: hideWindow(draft, w), board: plan.ref, lane: { x: 0, y: 0, w: 0, h: 0 }, row: -1, at: -1 } : null;
  e.preventDefault();
  e.stopPropagation(); // a grip on the canvas must not start a pan
  carryWindow({
    event: e.nativeEvent,
    source: e.currentTarget,
    area,
    label: WINDOW_TITLE[w],
    window: w,
    icon: document.querySelector(`.krnl-panel-toggle[data-window="${w}"] svg`),
    pick: (x, y, inArea) => (out && !inArea && y < 0 ? out : picker(x, y, inArea)),
    onLift: () => {
      carriedAt = Date.now();
      window.clearTimeout(quickTimer);
      useArrange.setState(quick
        ? { quick: 'carrying', draft, carry: { carried: w, over: null, plan }, landed: null }
        : { carry: { carried: w, over: null, plan }, landed: null });
    },
    onOver: (over) => useArrange.setState({ carry: { carried: w, over, plan } }),
    onDrop: (over, x, y) => {
      const next = over.next;
      useArrange.setState({ carry: null, landed: over.key === OUT ? null : { window: w, x, y } });
      if (quick) {
        // Drawn on the board first (its colour fills), saved at once, then the board fades.
        if (next) { useArrange.setState({ draft: next }); commitQuickMove(next); }
        quickTimer = window.setTimeout(endQuick, over.key === OUT ? 0 : QUICK_LAND_MS);
        return;
      }
      if (next) setDraft(next);
      window.setTimeout(() => { if (useArrange.getState().landed?.window === w) useArrange.setState({ landed: null }); }, 900);
    },
    onCancel: () => {
      useArrange.setState({ carry: null });
      if (quick) endQuick();
    },
    onClick,
  });
}

let carriedAt = 0;
/** Was a window just carried? The click that ends a carry on its button is no click. */
export function justCarried(): boolean {
  return Date.now() - carriedAt < 400;
}

/** From the bar above (StationToolbar). Its own click (mouse, keyboard) still shows / hides. */
export function startArrangeCarry(e: React.PointerEvent<HTMLElement>, w: LayoutWindow): void {
  beginCarry(e, w);
}

/** From a window's grip in My layout (motherDrag.ts): a quick move. */
export function startWindowCarry(e: React.PointerEvent<HTMLElement>, w: LayoutWindow): void {
  beginCarry(e, w);
}

/** A ready-made layout, drawn as boxes (the bar's preset buttons). */
function PresetGlyph({ tree }: { tree: Item | null }) {
  const r = rectsOf(tree, { x: 0.5, y: 0.5, w: 27, h: 17 }, 1.6);
  return (
    <svg width="28" height="18" viewBox="0 0 28 18" aria-hidden="true">
      {[...r.entries()].map(([w, b]) => (
        <rect key={w} x={b.x} y={b.y} width={Math.max(0.5, b.w)} height={Math.max(0.5, b.h)} rx="1.6"
          fill={w === 'calendar' ? 'currentColor' : 'none'} fillOpacity={w === 'calendar' ? 0.3 : 0} stroke="currentColor" strokeWidth="1.2" />
      ))}
    </svg>
  );
}

/** The window's icon from its button in the bar (one drawing of each icon). */
function copyIcon(el: HTMLElement | null, w: LayoutWindow): void {
  if (!el || el.firstChild) return;
  const svg = document.querySelector(`.krnl-panel-toggle[data-window="${w}"] svg`);
  if (svg) el.appendChild(svg.cloneNode(true));
}

const clearAll = (d: SplitLayout): SplitLayout => windowsIn(d.tree).reduce((acc, w) => hideWindow(acc, w), d);
const PLUS = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;

export function ArrangeLayer() {
  const active = useArrange((s) => s.active);
  const draft = useArrange((s) => s.draft);
  const carry = useArrange((s) => s.carry);
  const landed = useArrange((s) => s.landed);
  const quick = useArrange((s) => s.quick);
  const [ref, size] = useElementSize<HTMLDivElement>();
  // The last board drawn: shown until the layer has its size (never an empty board).
  const lastBoard = useRef<ReturnType<typeof boardOf> | null>(null);

  // Escape cancels (a carry takes Escape first, in its own listener).
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || document.body.classList.contains('ar-carrying')) return;
      e.stopPropagation();
      cancelArrange();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  const resting = useMemo(
    () => {
      if (!draft) return null;
      // Not measured yet (the layer has just appeared): the Station's own size.
      const box = size.width > 0 ? size : document.querySelector('[data-split-area]')?.getBoundingClientRect();
      return box && box.width > 0 ? boardOf(draft, { width: box.width, height: box.height }, !quick) : null;
    },
    [draft, size.width, size.height, quick],
  );

  if (!active && !quick) { lastBoard.current = null; return null; }
  // While carrying: the board with the gap where the window would go (or, over no place, without the window).
  const board = (carry ? (carry.over?.board ?? carry.plan.ref) : resting) ?? lastBoard.current;
  lastBoard.current = board;
  const empty = !draft?.tree;
  const over = carry?.over && carry.over.key !== OUT ? carry.over : null;
  const noRoom = over && !over.next ? over : null;

  return (
    <div ref={ref} className={`ar-layer${carry ? ' is-carrying' : ''}${quick ? ' is-quick' : ''}${quick === 'leaving' ? ' is-leaving' : ''}`} data-testid="arrange-layer">
      {board?.empty && (
        <div className={`ar-slot${empty && !carry ? ' is-first' : ''}`} data-testid="arrange-empty" style={place(board.empty)}>
          {PLUS}
          <div className="ar-slot__title">{empty ? 'Drag a window here' : 'Next window here'}</div>
          {empty && !carry && <div className="ar-slot__hint">Pick one up from the bar above. Two rows, windows side by side: drag them into the order you want.</div>}
        </div>
      )}
      {board?.lane && (
        <div className="ar-slot ar-slot--lane" data-testid="arrange-lane" style={place(board.lane)}>
          {PLUS}
          <div className="ar-slot__title">Second row</div>
          <div className="ar-slot__hint">Drop a window here to start it.</div>
        </div>
      )}

      {board && [...board.cards.entries()].map(([w, b]) => (
        <div
          key={w}
          className={`ar-card${carry?.carried === w ? ' is-gap' : ''}`}
          data-window={w}
          data-testid={`arrange-card-${w}`}
          style={place(b)}
          onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button')) return; beginCarry(e, w); }}
        >
          {/* Just dropped: its colour spreads from where it was let go, then settles. */}
          {landed?.window === w && (
            <span className="ar-card__fill" aria-hidden="true" style={{ ['--fx' as string]: `${Math.max(0, Math.min(b.w, landed.x - b.x))}px`, ['--fy' as string]: `${Math.max(0, Math.min(b.h, landed.y - b.y))}px` }} />
          )}
          <span className="ar-card__body">
            <span className="ar-card__icon" aria-hidden="true" ref={(el) => copyIcon(el, w)} />
            <span className="ar-card__name">{WINDOW_TITLE[w]}</span>
          </span>
          <button type="button" className="ar-card__x" aria-label={`Back to the bar: ${WINDOW_TITLE[w]}`} title="Back to the bar"
            onClick={() => { const d = useArrange.getState().draft; if (d) setDraft(hideWindow(d, w)); }}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" /></svg>
          </button>
        </div>
      ))}

      {/* No room in the row under the pointer: said in that row; nothing moves. */}
      {noRoom && carry && (
        <div className="ar-note" data-testid="arrange-no-room" style={place(noRoom.lane)}>
          <span>No room for {WINDOW_TITLE[carry.carried]} in this row on this screen</span>
        </div>
      )}

      {active && <div className="ar-bar" role="toolbar" aria-label="Arrange My layout" data-testid="arrange-bar">
        <span className="ar-bar__title">Arranging</span>
        <span className="ar-bar__sep" />
        {LAYOUT_PRESETS.map((p) => (
          <button key={p.id} type="button" className="ar-bar__opt ar-bar__opt--glyph" data-testid={`arrange-preset-${p.id}`} title={p.hint} onClick={() => arrangePreset(p.id)}>
            <PresetGlyph tree={p.build(null).tree} />
            {p.label}
          </button>
        ))}
        <button type="button" className="ar-bar__opt" data-testid="arrange-clear" title="Every window back to the bar" disabled={empty}
          onClick={() => { const d = useArrange.getState().draft; if (d) setDraft(clearAll(d)); }}>
          Clear
        </button>
        <span className="ar-bar__sep" />
        <button type="button" className="ar-bar__opt" data-testid="arrange-cancel" onClick={cancelArrange}>Cancel</button>
        <button type="button" className="ar-bar__done" data-testid="arrange-done" onClick={finishArrange} disabled={empty}>Done</button>
      </div>}
    </div>
  );
}
