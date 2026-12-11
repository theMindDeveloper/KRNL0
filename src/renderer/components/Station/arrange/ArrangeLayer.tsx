/**
 * Arranging My layout in place (Decision 73, layout-maker.md; owner 2026-12-11:
 * "a button that you press and then the whole canvas gets empty, and then you
 * drag and drop them from the top").
 *
 * Drawn over the Station's area while arranging:
 *  - empty: what to do, and the ready-made layouts to start from;
 *  - carrying: where every window will be if you let go here (plain boxes that
 *    glide to their new places; the carried one in the accent), the real
 *    windows dimmed behind;
 *  - always: one bar with the presets, Cancel and Done.
 *
 * The draft, the rules and the sizes live in store/splitLayout.ts and
 * src/shared (one gate for every change). Theme tokens only (styles/arrange.css).
 */

import { useEffect, useMemo } from 'react';
import { useArrange } from '../../../store/arrangeState';
import { arrangePreset, cancelArrange, finishArrange, setDraft } from '../../../store/splitLayout';
import { LAYOUT_PRESETS } from '../../../../shared/layoutPresets';
import { fitShares } from '../../../../shared/layoutFit';
import { SPLIT_GAP } from '../../../../shared/windowSizes';
import { windowsIn, type Item, type LayoutWindow } from '../../../../shared/splitLayout';
import { useElementSize } from '../../../analytics/useElementSize';
import { rectsOf, targetAt, targetsOf } from './boardGeometry';
import { carryWindow } from './carry';

export const WINDOW_TITLE: Readonly<Record<LayoutWindow, string>> = {
  pomo: 'Timer', todo: 'Todos', habit: 'Habits', calendar: 'Calendar', clock: 'Clock', analytics: 'Analytics', term: 'Terminal', canvas: 'Canvas',
};

/** Starts carrying `w` from its button in the bar (StationToolbar), while arranging. */
export function startArrangeCarry(e: React.PointerEvent<HTMLElement>, w: LayoutWindow, onClick: () => void): void {
  const st = useArrange.getState();
  const area = document.querySelector<HTMLElement>('[data-split-area]');
  if (!st.active || !st.draft || !area) { return; }
  const r = area.getBoundingClientRect();
  const size = { width: r.width, height: r.height };
  const targets = targetsOf({ draft: st.draft, carried: w, board: { x: 0, y: 0, w: r.width, h: r.height }, gap: SPLIT_GAP, area: size });
  e.preventDefault();
  carryWindow({
    event: e.nativeEvent,
    source: e.currentTarget,
    area,
    targets,
    pick: targetAt,
    onLift: () => useArrange.setState({ carry: { carried: w, over: null } }),
    onOver: (over) => useArrange.setState({ carry: { carried: w, over } }),
    onDrop: (over) => { useArrange.setState({ carry: null }); setDraft(over.next); },
    onCancel: () => useArrange.setState({ carry: null }),
    onClick,
  });
}

/** A ready-made layout, drawn as boxes (the bar's preset buttons). */
function PresetGlyph({ tree }: { tree: Item | null }) {
  const r = rectsOf(tree, { x: 0.5, y: 0.5, w: 27, h: 17 }, 1.6);
  return (
    <svg width="28" height="18" viewBox="0 0 28 18" aria-hidden="true">
      {[...r.entries()].map(([w, b]) => (
        <rect key={w} x={b.x} y={b.y} width={Math.max(0.5, b.w)} height={Math.max(0.5, b.h)} rx="1.6"
          fill={w === 'calendar' ? 'currentColor' : 'none'} fillOpacity={w === 'calendar' ? 0.22 : 0} stroke="currentColor" strokeWidth="1.1" />
      ))}
    </svg>
  );
}

export function ArrangeLayer() {
  const active = useArrange((s) => s.active);
  const draft = useArrange((s) => s.draft);
  const carry = useArrange((s) => s.carry);
  const [ref, size] = useElementSize<HTMLDivElement>();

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

  // Where everything would be if the carried window were let go here.
  const preview = useMemo(() => {
    if (!carry?.over || !size.width) return null;
    const area = { width: size.width, height: size.height };
    const tree = fitShares(carry.over.next.tree, area);
    return rectsOf(tree, { x: 0, y: 0, w: size.width, h: size.height }, SPLIT_GAP);
  }, [carry, size.width, size.height]);

  if (!active) return null;
  const empty = !draft?.tree;
  const placed = new Set(windowsIn(draft?.tree ?? null));

  return (
    <div ref={ref} className={`ar-layer${preview ? ' is-previewing' : ''}`} data-testid="arrange-layer">
      {empty && !preview && (
        <div className="ar-empty" data-testid="arrange-empty">
          <svg className="ar-empty__arrow" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
          <div className="ar-empty__title">Drag your windows down here</div>
          <div className="ar-empty__hint">from the bar above. Side by side, or one above another; two rows at most.</div>
        </div>
      )}

      {preview && (
        <div className="ar-preview" aria-hidden="true">
          {[...preview.entries()].map(([w, b]) => (
            <div
              key={w}
              className={`ar-box${carry && w === carry.carried ? ' is-carried' : ''}${!placed.has(w) && carry && w !== carry.carried ? ' is-new' : ''}`}
              style={{ transform: `translate(${b.x}px, ${b.y}px)`, width: b.w, height: b.h }}
            >
              <span className="ar-box__name">{WINDOW_TITLE[w]}</span>
            </div>
          ))}
        </div>
      )}

      <div className="ar-bar" role="toolbar" aria-label="Arrange My layout" data-testid="arrange-bar">
        <span className="ar-bar__title">Arranging</span>
        <span className="ar-bar__sep" />
        {LAYOUT_PRESETS.map((p) => (
          <button key={p.id} type="button" className="ar-bar__preset" data-testid={`arrange-preset-${p.id}`} title={p.hint} onClick={() => arrangePreset(p.id)}>
            <PresetGlyph tree={p.build(null).tree} />
            {p.label}
          </button>
        ))}
        {!empty && (
          <button type="button" className="ar-bar__preset" data-testid="arrange-clear" title="Every window back to the bar" onClick={() => {
            const d = useArrange.getState().draft;
            if (d) setDraft({ tree: null, hidden: { ...d.hidden, ...Object.fromEntries(windowsIn(d.tree).map((w) => [w, { near: null, side: 'right' as const }])) } });
          }}>
            Clear
          </button>
        )}
        <span className="ar-bar__sep" />
        <button type="button" className="ar-bar__btn" data-testid="arrange-cancel" onClick={cancelArrange}>Cancel</button>
        <button type="button" className="ar-bar__btn ar-bar__btn--primary" data-testid="arrange-done" onClick={finishArrange} disabled={empty}>Done</button>
      </div>
    </div>
  );
}
