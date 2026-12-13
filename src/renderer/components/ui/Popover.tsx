// Popover — a small app-styled floating panel anchored under a trigger, used
// in place of native browser pickers (select lists, time pickers), which
// ignore the app theme. Portaled to <body>, flips above when there's no room,
// closes on outside click / Esc, and keeps events off the canvas underneath.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Z } from './layers';
import { floatingSurface, popRadiusSm } from './surface';
import { followable, readableScale, screenScale, useFollowAnchor } from './followAnchor';

interface Props {
  anchor: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  minWidth?: number;
  children: ReactNode;
}

/**
 * A picker list (hour / minute, a select) is open. A card that closes on
 * Escape checks this first: Escape then closes only the list, not the card
 * and what was typed in it.
 */
export function pickerOpen(): boolean {
  return typeof document !== 'undefined' && document.querySelector('.krnl-popover') !== null;
}

export function Popover({ anchor, open, onClose, minWidth, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; above: boolean; h: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || !anchor) return;
    // Laid out in the field's own pixels, under it (above it when there is no
    // room below). On the zoomed Free canvas, or in a card that follows it,
    // the list then rides on the field at its zoom (ui/followAnchor.ts): the
    // follower writes the transform, so nothing here runs while zooming.
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const follows = followable(anchor);
      const s = follows ? screenScale(anchor) : 1;
      const k = follows ? readableScale(s) : 1;
      const H = ref.current?.offsetHeight ?? 240;
      const w = Math.max(minWidth ?? 0, anchor.offsetWidth || r.width / s);
      const above = r.bottom + 4 + H * k > window.innerHeight - 8 && r.top - 4 - H * k > 8;
      const next = {
        left: Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w * k - 8))),
        top: Math.round(above ? r.top - 4 - H : r.bottom + 4),
        width: w,
        above,
        h: Math.round(H),
      };
      setPos((cur) => (cur && cur.left === next.left && cur.top === next.top && cur.width === next.width && cur.above === next.above && cur.h === next.h ? cur : next));
    };
    place();
    // The field moves without the canvas: its card grows (a Reminder row
    // appears once a time is set), a list scrolls, the window is resized.
    // Measured on those events only, never once a frame.
    let raf = 0;
    const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; place(); }); };
    window.addEventListener('resize', later);
    window.addEventListener('scroll', later, true);
    const box = anchor.closest('[data-follows], .kw-card, [role="dialog"]') ?? anchor.parentElement;
    const grown = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(later);
    if (box) grown?.observe(box);
    if (ref.current) grown?.observe(ref.current);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', later);
      window.removeEventListener('scroll', later, true);
      grown?.disconnect();
    };
  }, [open, anchor, minWidth]);
  // Hangs from the field's bottom-left, 4 px under it (or its top-left, above it).
  useFollowAnchor(ref, open && !!pos, {
    target: () => anchor,
    hang: pos && (pos.above ? { at: { x: 0, y: 0 }, origin: { x: 0, y: pos.h + 4 } } : { at: { x: 0, y: 1 }, origin: { x: 0, y: -4 } }),
  });

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as globalThis.Node;
      if (ref.current?.contains(t) || anchor?.contains(t)) return;
      // A popover opened from inside this one (e.g. a TimeField's picker) is part of it.
      if (t instanceof Element && t.closest('.krnl-popover')) return;
      // The guide's card (Next, Back): a tour step can show what this popover holds.
      if (t instanceof Element && t.closest('[data-testid="tour-card"]')) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // A field marked data-own-escape handles Escape itself (e.g. cancel an
      // inline rename) instead of closing the whole popover.
      if ((e.target as HTMLElement | null)?.closest?.('[data-own-escape]')) return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, anchor, onClose]);

  if (!open) return null;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return createPortal(
    <div
      ref={ref}
      className="krnl-popover nodrag nowheel"
      onPointerDown={stop}
      // Picking an option keeps the focus where the user was typing (the add
      // field, the time field): without this the focus fell to <body> when the
      // list closed, and further typing fired canvas shortcuts.
      onMouseDown={(e) => {
        e.stopPropagation();
        const t = e.target as HTMLElement;
        if (!t.closest('input, textarea, [contenteditable="true"]')) e.preventDefault();
      }}
      onClick={stop} onWheel={stop} onContextMenu={stop}
      style={{
        position: 'fixed', zIndex: Z.popover,
        left: pos?.left ?? -9999, top: pos?.top ?? -9999, minWidth: pos?.width,
        ...floatingSurface(popRadiusSm(12)), padding: 'var(--k-pop-pad, 6px)',
        fontFamily: 'var(--font-sans)',
        animation: 'krnl-popover-in 110ms ease-out',
      }}
    >
      <style>{'@keyframes krnl-popover-in { from { opacity: 0; translate: 0 -3px; } to { opacity: 1; translate: 0 0; } }'}</style>
      {children}
    </div>,
    document.body,
  );
}
