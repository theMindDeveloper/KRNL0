/**
 * The layout maker (Decision 73, docs/06-requirements/layout-maker.md).
 *
 * Opens over the Station from My layout → Arrange (or the `krnl:open-layout-maker`
 * event). It edits a DRAFT of My layout and commits it once ("Use this layout"),
 * morphing the real Station into it; Cancel / Escape leaves everything as it was.
 *
 *   presets  →  pick a ready-made layout built for this screen
 *   board    →  this screen's proportions; drag windows to move, swap, stack
 *   list     →  the windows not on the board; drag in to show, drag out to hide
 *
 * Modules: the numbers (boardGeometry.ts), the carry (carry.ts), the drawing of
 * a window (WindowArt.tsx); the rules (two rows, minimums, presets, the gate)
 * are shared with the Station and `krnl` (src/shared/layout*.ts, windowSizes.ts).
 * Styling uses theme tokens only (styles/layout-maker.css).
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useBoardStore } from '../../store/boardStore';
import { changeSplit, drawnTree, splitOf, unavailable } from '../../store/splitLayout';
import { LAYOUT_WINDOWS, contains, windowsIn, type LayoutWindow, type SplitLayout } from '../../../shared/splitLayout';
import { LAYOUT_PRESETS, presetFits, type PresetId } from '../../../shared/layoutPresets';
import { SPLIT_GAP, type Size } from '../../../shared/windowSizes';
import { splitAreaSize } from '../Station/minSize';
import { Z } from '../ui/layers';
import { rectsOf, targetAt, targetsOf, hideIn, type Box } from './boardGeometry';
import { carryWindow, type Over } from './carry';
import { WindowArt, WINDOW_DOT, WINDOW_TITLE } from './WindowArt';

export const OPEN_LAYOUT_MAKER = 'krnl:open-layout-maker';

/** Opens the maker (the layout menu's Arrange, a tour, a test). */
export function openLayoutMaker(): void {
  window.dispatchEvent(new CustomEvent(OPEN_LAYOUT_MAKER));
}

const reducedMotion = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Mounted once (App): shows the maker when asked. */
export function LayoutMakerHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = (): void => setOpen(true);
    window.addEventListener(OPEN_LAYOUT_MAKER, on);
    return () => window.removeEventListener(OPEN_LAYOUT_MAKER, on);
  }, []);
  if (!open) return null;
  return createPortal(<LayoutMaker onClose={() => setOpen(false)} />, document.body);
}

/** The windows this board can place (a mother exists; the website has no terminal). */
function useAvailableWindows(): LayoutWindow[] {
  const kinds = useBoardStore((s) => (s.board?.nodes ?? []).filter((n) => n.isMother).map((n) => n.kind).join(','));
  return useMemo(() => LAYOUT_WINDOWS.filter((w) => !unavailable(w) && (w === 'canvas' || kinds.split(',').includes(w))), [kinds]);
}

/** A layout drawn in a box: one card per window, each gliding to its place when the layout changes. */
function Board({ layout, box, gap, placeholder, hiddenWindow, onPress, cardRef, mini = false }: {
  layout: SplitLayout; box: Box; gap: number; placeholder?: LayoutWindow | null; hiddenWindow?: LayoutWindow | null; mini?: boolean;
  onPress?: (e: React.PointerEvent<HTMLElement>, w: LayoutWindow) => void;
  cardRef?: (w: LayoutWindow, el: HTMLElement | null) => void;
}) {
  const rects = rectsOf(layout.tree, box, gap);
  return (
    <>
      {[...rects.entries()].map(([w, r]) => (
        w === hiddenWindow ? null : (
          <div
            key={w}
            ref={cardRef ? (el) => cardRef(w, el) : undefined}
            data-window={w}
            className={`lm-card${mini ? ' lm-card--mini' : ''}${w === placeholder ? ' is-placeholder' : ''}${w === 'calendar' ? ' lm-card--cal' : ''}`}
            role={onPress ? 'button' : undefined}
            aria-label={onPress ? `${WINDOW_TITLE[w]}: drag to move` : undefined}
            onPointerDown={onPress ? (e) => onPress(e, w) : undefined}
            style={{ transform: `translate(${r.x}px, ${r.y}px)`, width: r.w, height: r.h, ['--lm-dot' as string]: WINDOW_DOT[w] }}
          >
            <WindowArt w={w} compact={mini || r.h < 64} />
          </div>
        )
      ))}
    </>
  );
}

interface CarryState { carried: LayoutWindow; over: Over; settling: boolean }

export function LayoutMaker({ onClose }: { onClose: () => void }) {
  const board = useBoardStore((s) => s.board);
  const available = useAvailableWindows();
  // The real Station's size (the board's proportions, the room check). Off screen: a laptop's.
  const area: Size = useMemo(() => splitAreaSize() ?? { width: 1416, height: 837 }, []);
  const original = useMemo(() => { const l = splitOf(board); return { ...l, tree: drawnTree(l) }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState<SplitLayout>(original);
  const [preset, setPreset] = useState<PresetId | null>(null);
  const [carry, setCarry] = useState<CarryState | null>(null);
  const [closing, setClosing] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const cards = useRef(new Map<LayoutWindow, HTMLElement>());
  const [boardSize, setBoardSize] = useState<Size>({ width: 0, height: 0 });

  // The board keeps the Station's proportions inside the room the maker has.
  useLayoutEffect(() => {
    const el = boardRef.current?.parentElement;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const fit = (): void => {
      const r = el.getBoundingClientRect();
      const ratio = area.width / area.height;
      const w = Math.min(r.width, r.height * ratio);
      setBoardSize({ width: Math.floor(w), height: Math.floor(w / ratio) });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, [area]);

  const scale = boardSize.width / area.width || 0.5;
  const gap = Math.max(4, Math.round(SPLIT_GAP * scale * 1.4));
  // The windows sit inside the board with a gap all round, like the Station inside the app.
  const box: Box = { x: gap, y: gap, w: Math.max(0, boardSize.width - 2 * gap), h: Math.max(0, boardSize.height - 2 * gap) };

  const close = useCallback((after?: () => void) => {
    if (reducedMotion()) { onClose(); after?.(); return; }
    setClosing(true);
    window.setTimeout(() => { onClose(); after?.(); }, 180);
  }, [onClose]);

  // Escape closes (a carry takes Escape first, in its own capture listener).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape' && !document.body.classList.contains('lm-carrying')) { e.stopPropagation(); close(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  // What the board shows: while carrying, the layout the place under the pointer would make.
  const shown: SplitLayout = useMemo(() => {
    if (!carry || carry.settling) return draft;
    const o = carry.over;
    if (o && o !== 'tray') return o.next;
    // Nowhere (or over the list): the board without the carried window.
    return contains(draft.tree, carry.carried) ? hideIn(draft, carry.carried) : draft;
  }, [carry, draft]);

  const begin = (e: React.PointerEvent<HTMLElement>, w: LayoutWindow): void => {
    if (!boardRef.current || !rootRef.current) return;
    e.preventDefault();
    const fromBoard = contains(draft.tree, w);
    const targets = targetsOf({ draft, carried: w, board: box, gap, area });
    carryWindow({
      event: e.nativeEvent,
      source: e.currentTarget,
      board: boardRef.current,
      tray: fromBoard ? trayRef.current : null,
      targets,
      layer: rootRef.current,
      pick: targetAt,
      onLift: () => setCarry({ carried: w, over: null, settling: false }),
      onOver: (over) => setCarry({ carried: w, over, settling: false }),
      onDrop: (over) => {
        const next = over === 'tray' ? hideIn(draft, w) : over.next;
        setDraft(next);
        setPreset(null);
        setCarry({ carried: w, over: null, settling: true });
        return () => (over === 'tray' ? trayRef.current?.querySelector<HTMLElement>(`[data-chip="${w}"]`) ?? null : cards.current.get(w) ?? null);
      },
      onCancel: () => setCarry((c) => (c ? { ...c, over: null, settling: true } : c)),
      onSettled: () => setCarry(null),
    });
  };

  const pickPreset = (id: PresetId): void => {
    const p = LAYOUT_PRESETS.find((x) => x.id === id);
    if (!p || !presetFits(p, area)) return;
    setPreset(id);
    setDraft(p.build(area));
  };

  const apply = (): void => {
    const next = draft;
    const commit = (): void => {
      changeSplit(() => next, { force: true });
      const s = useBoardStore.getState();
      if (s.board?.layoutMode !== 'station') s.setLayoutMode('station');
    };
    close(() => {
      // The real Station morphs into the new layout (each window keeps its name in the transition).
      const vt = (document as Document & { startViewTransition?: (cb: () => void) => unknown }).startViewTransition;
      if (vt && !reducedMotion()) vt.call(document, () => flushSync(commit));
      else commit();
    });
  };

  // The list follows what the board shows (a window swapped out appears there while you hover).
  const onBoard = new Set(windowsIn(shown.tree));
  if (carry && !carry.settling) onBoard.add(carry.carried);
  const tray = available.filter((w) => !onBoard.has(w));
  const unchanged = JSON.stringify(draft.tree) === JSON.stringify(original.tree);
  const carrying = carry && !carry.settling ? carry.carried : null;
  const overKind = carry?.over && carry.over !== 'tray' ? carry.over.kind : carry?.over === 'tray' ? 'tray' : null;

  return (
    <div ref={rootRef} className={`lm-root${closing ? ' is-closing' : ''}`} style={{ zIndex: Z.modal }} role="dialog" aria-modal="true" aria-label="Arrange My layout" data-testid="layout-maker">
      <div className="lm-scrim" onPointerDown={() => close()} />
      <div className="lm-panel">
        <header className="lm-head">
          <div className="lm-title">
            <span className="lm-title__name">Arrange My layout</span>
            <span className="lm-title__hint">Drag windows onto the board: beside one, above or below one, or onto one to swap. Two rows at most.</span>
          </div>
          <span className="lm-sp" />
          <button type="button" className="lm-btn" onClick={() => close()} data-testid="layout-maker-cancel">Cancel</button>
          <button type="button" className="lm-btn lm-btn--primary" onClick={apply} disabled={unchanged} data-testid="layout-maker-apply">Use this layout</button>
        </header>

        <div className="lm-presets" role="radiogroup" aria-label="Ready-made layouts">
          {LAYOUT_PRESETS.map((p) => {
            const fits = presetFits(p, area);
            const built = p.build(area);
            const mw = 148;
            const mh = Math.round(mw * (area.height / area.width));
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={preset === p.id}
                disabled={!fits}
                data-testid={`layout-preset-${p.id}`}
                className={`lm-preset${preset === p.id ? ' is-on' : ''}`}
                onClick={() => pickPreset(p.id)}
              >
                <span className="lm-preset__mini" style={{ width: mw, height: mh }}>
                  <Board layout={built} box={{ x: 0, y: 0, w: mw, h: mh }} gap={3} mini />
                </span>
                <span className="lm-preset__text">
                  <span className="lm-preset__name">{p.label}{p.id === 'laptop' && <span className="lm-preset__tag">Default</span>}</span>
                  <span className="lm-preset__hint">{fits ? p.hint : 'Needs a taller screen: every window would be squeezed here.'}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="lm-work">
          <div className="lm-stage">
            <div
              ref={boardRef}
              className={`lm-board${carrying ? ' is-carrying' : ''}${overKind === 'row' ? ' is-new-row' : ''}${!draft.tree ? ' is-empty' : ''}`}
              style={{ width: boardSize.width, height: boardSize.height }}
              data-testid="layout-maker-board"
            >
              {!shown.tree && <div className="lm-empty">Drag a window here</div>}
              <Board
                layout={shown}
                box={box}
                gap={gap}
                placeholder={carry ? carry.carried : null}
                onPress={begin}
                cardRef={(w, el) => { if (el) cards.current.set(w, el); else cards.current.delete(w); }}
              />
            </div>
          </div>

          <aside ref={trayRef} className={`lm-tray${overKind === 'tray' ? ' is-hot' : ''}`} data-testid="layout-maker-tray">
            <div className="lm-tray__label">{tray.length ? 'Not on the board' : 'Every window is on the board'}</div>
            {tray.map((w) => (
              <div
                key={w}
                data-chip={w}
                className="lm-chip"
                role="button"
                aria-label={`${WINDOW_TITLE[w]}: drag onto the board`}
                onPointerDown={(e) => begin(e, w)}
                style={{ ['--lm-dot' as string]: WINDOW_DOT[w] }}
              >
                <span className="lm-card__dot" style={{ background: WINDOW_DOT[w] }} />
                {WINDOW_TITLE[w]}
                {w === 'calendar' && <span className="lm-chip__note">wants room</span>}
              </div>
            ))}
            <div className="lm-tray__drop">Drop a window here to hide it</div>
          </aside>
        </div>
      </div>
    </div>
  );
}
