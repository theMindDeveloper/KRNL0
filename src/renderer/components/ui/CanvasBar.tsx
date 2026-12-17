// The bar that edits one thing on the canvas (Decision 81, text-node F13): it
// stands beside what you right-clicked, never on it, and what it opens grows
// away from it, so the thing itself stays in sight and is the preview.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Z } from './layers';
import { useOneOverlay } from './oneOverlay';
import { useFollowAnchor } from './followAnchor';

const EDGE = 8;
const GAP = 12;
/** Farther than this from the pointer, the bar comes to the pointer instead (a big frame). */
const NEAR = 220;
/** Between the bar and its tray. */
const SEAM = 6;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, Math.max(lo, hi)));
const cardOf = (id: string | undefined): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>('.react-flow__node')].find((n) => n.dataset['id'] === id) ?? null;

export interface CanvasBarProps {
  x: number;
  y: number;
  /** The thing it edits (the first one, of several). */
  nodeId: string | undefined;
  label: string;
  testId: string;
  /** What an open key shows, in a card of its own beside the bar. */
  tray?: ReactNode;
  onDismiss: () => void;
  children: ReactNode;
}

export function CanvasBar({ x, y, nodeId, label, testId, tray, onDismiss, children }: CanvasBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = cardOf(nodeId)?.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const middle = r ? clamp(r.left + r.width / 2, x - 180, x + 180) : x;
    const above = !!r && r.top - GAP - h >= EDGE && y - r.top <= NEAR;
    const below = !!r && !above && r.bottom + GAP + h <= window.innerHeight - EDGE && r.bottom - y <= NEAR;
    const top = above ? r.top - GAP - h : below ? r.bottom + GAP : y - h - 20 >= EDGE ? y - h - 20 : y + 20;
    el.style.left = `${clamp(middle - w / 2, EDGE, window.innerWidth - w - EDGE)}px`;
    el.style.top = `${clamp(top, EDGE, window.innerHeight - h - EDGE)}px`;
  }, [x, y, nodeId]);

  // An open tray: over its key, on the side away from the thing. Without room
  // there it goes past the thing to its other side, so the words it changes
  // stay in sight. Placed again on every draw: its height is its content's.
  const trayRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const t = trayRef.current;
    if (!el || !t) return;
    const bar = el.getBoundingClientRect();
    // The bar may be drawn at the canvas's zoom.
    const k = bar.width / (el.offsetWidth || 1) || 1;
    const h = t.offsetHeight * k;
    const r = cardOf(nodeId)?.getBoundingClientRect();
    const end = window.innerHeight - EDGE;
    const over = bar.top - SEAM - h;
    const under = bar.bottom + SEAM;
    const barFirst = !r || bar.top < r.top;
    const past = !r ? null : barFirst ? r.bottom + GAP : r.top - GAP - h;
    const fits = (top: number | null): top is number => top !== null && top >= EDGE && top + h <= end;
    const top = [barFirst ? over : under, past, barFirst ? under : over].find(fits) ?? Math.max(EDGE, end - h);
    t.style.top = `${(top - bar.top) / k}px`;
    const key = el.querySelector<HTMLElement>('[aria-expanded="true"]');
    const mid = key ? key.offsetLeft + key.offsetWidth / 2 : 0;
    t.style.left = `${clamp(mid - t.offsetWidth / 2, 0, el.offsetWidth - t.offsetWidth)}px`;
  });

  // It stays by the thing while the canvas moves. Under a finger it keeps its
  // full size: any touch beside it closes it, so nothing can move.
  const [touch] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
  useFollowAnchor(ref, !touch, { target: () => cardOf(nodeId), at: { x, y }, onGone: onDismiss });

  useEffect(() => {
    const onDown = (e: PointerEvent): void => { if (!ref.current?.contains(e.target as globalThis.Node)) onDismiss(); };
    // Escape closes this first; a text being written stays open.
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onDismiss(); } };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey, true); };
  }, [onDismiss]);
  useOneOverlay(true, onDismiss);

  return createPortal(
    <div
      ref={ref}
      className="cb"
      role="dialog"
      aria-label={label}
      data-testid={testId}
      // The text keeps its focus and its selection while you press these.
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
      style={{ position: 'fixed', left: x, top: y, zIndex: Z.contextMenu }}
    >
      {tray && <div ref={trayRef} className="cb-tray">{tray}</div>}
      <div className="cb-bar" role="toolbar" aria-label={label}>{children}</div>
    </div>,
    document.body,
  );
}

export function BarKey({ id, label, on, open, act, disabled, danger, wide, children }: { id: string; label: string; on?: boolean; open?: boolean; act: () => void; disabled?: boolean; danger?: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      className={`cb-key${wide ? ' cb-key--wide' : ''}${danger ? ' cb-key--danger' : ''}`}
      data-testid={id}
      aria-label={label}
      title={label}
      disabled={disabled}
      {...(on !== undefined ? { 'aria-pressed': on } : {})}
      {...(open !== undefined ? { 'aria-expanded': open } : {})}
      onClick={act}
    >
      {children}
    </button>
  );
}
export const BarRule = () => <span className="cb-rule" aria-hidden />;
