/**
 * ContextMenu — portal-rendered context menu.
 *
 * Renders into document.body via createPortal so it always escapes any
 * overflow:hidden ancestor. Dismisses on click-outside (capture phase) or ESC.
 */

import { useOneOverlay } from '../ui/oneOverlay';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Z } from '../ui/layers';
import { ROW, menuSurface } from '../ui/surface';
import { findFollowTarget, followAnchor } from '../ui/followAnchor';

export interface ContextMenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Non-interactive caption row (e.g. "Focus · 09:10–09:35 · 25m"). */
  header?: boolean;
  /** A 14 px line icon before the label (MenuIcon). */
  icon?: ReactNode;
  /** A thin rule above this item: starts a new group. */
  divider?: boolean;
  /** Quiet text at the right: the current value ("Sun 16:05") or a key. */
  hint?: string;
  /** menus.md — the rare things: choosing this row shows these instead, with a
   *  way back. One level only. */
  children?: ContextMenuItem[];
  /** Stay open after choosing (a step you may press a few times, like zoom). */
  keepOpen?: boolean;
  /** A row the menu wants you to find (Decision 64: Add your calendars): an acid-tinted pill. */
  accent?: boolean;
  testId?: string;
  /** The colour dots of a "Colour" row (owner, 2026-12-08), shown in place of
   *  the menu once that row is chosen. */
  swatches?: MenuSwatches;
  /** A small dot at the right: the current colour (a CSS colour). */
  dot?: string;
}

export interface MenuSwatches {
  options: ReadonlyArray<{ id: string; label: string }>;
  /** The chosen colour id, or null when automatic / none. */
  value: string | null;
  /** Offer "Auto" (back to the automatic colour); null is passed to onPick. */
  auto?: boolean;
  onPick: (id: string | null) => void;
}

/** The dots of a Colour row (shown once the row is chosen): five a line, and
 *  for plans one quiet "Automatic" line under them. */
function SwatchRow({ item, onDone }: { item: ContextMenuItem; onDone: () => void }) {
  const sw = item.swatches!;
  const pick = (id: string | null): void => { sw.onPick(id); onDone(); };
  return (
    <div role="group" aria-label={item.label} data-testid={item.testId} style={{ padding: '6px 12px 6px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 18px)', gap: 8, justifyContent: 'space-between' }}>
        {sw.options.map((o) => {
          const on = o.id === sw.value;
          return (
            <button
              key={o.id}
              type="button"
              title={o.label}
              aria-label={o.label}
              aria-pressed={on}
              data-testid={`swatch-${o.id}`}
              className="cm-swatch"
              onClick={() => pick(o.id)}
              style={{ width: 18, height: 18, borderRadius: '50%', padding: 0, cursor: 'pointer', border: 'none', background: `var(--pick-${o.id})`, boxShadow: on ? '0 0 0 2px var(--k-pop-bg), 0 0 0 3.5px var(--ink)' : 'inset 0 0 0 1px color-mix(in srgb, var(--ink) 12%, transparent)' }}
            />
          );
        })}
      </div>
      {sw.auto && (
        <button
          type="button"
          data-testid="swatch-auto"
          aria-pressed={sw.value === null}
          onClick={() => pick(null)}
          className="cm-swatch-auto"
          style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', marginTop: 8, padding: '5px 0 1px', border: 'none', borderTop: `1px solid ${ROW.rule}`, background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: 11.5, color: sw.value === null ? 'var(--ink)' : 'var(--ink-2)' }}
        >
          <span aria-hidden style={{ width: 10, height: 10, borderRadius: '50%', boxShadow: sw.value === null ? 'inset 0 0 0 3px var(--ink)' : 'inset 0 0 0 1.5px var(--ink-3)' }} />
          Automatic
        </button>
      )}
    </div>
  );
}

export interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onDismiss: () => void;
  /** The key that opened it (owner, 2026-12-11: menus "go outside, very far away"):
   *  the menu opens right under it, lined up with its edge (`align`), above it
   *  when there is no room below. x / y are then ignored. */
  anchor?: { left: number; right: number; top: number; bottom: number } | null;
  /** Which edge of the key the menu lines up with: 'end' for keys at a window's right. */
  align?: 'start' | 'end';
}

/** A key's box, for `anchor`. */
export const anchorOf = (el: Element): { left: number; right: number; top: number; bottom: number } => {
  const r = el.getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
};

export function ContextMenu({ x, y, items, onDismiss, anchor, align = 'start' }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  // Keep the menu fully on screen: flip it left / up when it would overflow.
  const [pos, setPos] = useState({ left: x, top: y });
  // "More" opened: its items are shown in place of the menu's own.
  const [sub, setSub] = useState<{ label: string; items: ContextMenuItem[] } | null>(null);
  const shown = sub ? sub.items : items;
  useLayoutEffect(() => {
    const el = menuRef.current;
    const w = el?.offsetWidth ?? 0;
    const h = el?.offsetHeight ?? 0;
    if (anchor) {
      const GAP = 6;
      const wantLeft = align === 'end' ? anchor.right - w : anchor.left;
      const below = anchor.bottom + GAP;
      const top = below + h > window.innerHeight - 4 && anchor.top - GAP - h > 4 ? anchor.top - GAP - h : Math.min(below, Math.max(4, window.innerHeight - h - 4));
      setPos({ left: Math.max(4, Math.min(wantLeft, window.innerWidth - w - 4)), top });
      return;
    }
    setPos({
      left: w && x + w > window.innerWidth - 4 ? Math.max(4, x - w) : x,
      top: h && y + h > window.innerHeight - 4 ? Math.max(4, window.innerHeight - h - 4) : y,
    });
  }, [x, y, items.length, sub, anchor?.left, anchor?.right, anchor?.top, anchor?.bottom, align]);

  // Opened on something on the Free canvas: stay on it while the canvas pans
  // and zooms, at a readable size, and close if it goes (ui/followAnchor.ts).
  const [follow] = useState(() => findFollowTarget(x, y, anchor));
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!follow || !el) return;
    const from = anchor ? { x: align === 'end' ? anchor.right : anchor.left, y: anchor.bottom } : { x, y };
    return followAnchor(el, follow.el, from, () => dismissRef.current());
    // Once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Capture-phase listeners fire before any target's bubbling handlers.
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onDismiss();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismiss();
      }
    };
    // A press that stops its mouse events (preventDefault on pointerdown)
    // still closes the menu.
    document.addEventListener('pointerdown', handleMouseDown, true);
    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handleMouseDown, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onDismiss]);
  // One overlay at a time: this menu closes the card or menu that was open.
  useOneOverlay(true, onDismiss);

  const hasIcons = shown.some((it) => !!it.icon);
  const menu = (
    <div
      ref={menuRef}
      role="menu"
      data-testid="context-menu"
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        zIndex: Z.contextMenu,
        ...menuSurface(),
        minWidth: 160,
        fontFamily: 'var(--font-mono)',
        fontSize: 12,
        userSelect: 'none',
      }}
    >
      {sub && (
        <button
          type="button"
          data-testid="menu-back"
          onClick={() => setSub(null)}
          style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', background: 'transparent', border: 'none', borderRadius: ROW.radius, marginBottom: 2, padding: '6px 14px 6px 10px', cursor: 'pointer', color: 'var(--ink-3)', fontFamily: 'inherit', fontSize: 11, letterSpacing: '0.04em' }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 6l-6 6 6 6" /></svg>
          {sub.label}
        </button>
      )}
      {shown.map((item, i) => item.swatches ? (
        <Fragment key={i}>
          {item.divider && i > 0 && <div role="separator" style={{ height: 1, background: ROW.rule, margin: '4px 8px' }} />}
          <SwatchRow item={item} onDone={onDismiss} />
        </Fragment>
      ) : item.header ? (
        <div
          key={i}
          role="presentation"
          style={{
            padding: '5px 14px 6px',
            fontSize: 11,
            color: 'var(--ink-3)',
            letterSpacing: '0.04em',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: 280,
            marginBottom: 2,
          }}
        >
          {item.label}
        </div>
      ) : (
        <Fragment key={i}>
          {item.divider && i > 0 && <div role="separator" style={{ height: 1, background: ROW.rule, margin: '4px 8px' }} />}
          <button
            type="button"
            disabled={item.disabled}
            data-testid={item.testId}
            data-accent={item.accent ? 'true' : undefined}
            onClick={() => {
              if (item.disabled) return;
              if (item.children) { setSub({ label: item.label, items: item.children }); return; }
              item.onSelect();
              if (!item.keepOpen) onDismiss();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              width: '100%',
              textAlign: 'left',
              background: item.accent ? 'color-mix(in srgb, var(--acid) 22%, var(--k-pop-bg))' : 'transparent',
              border: 'none',
              borderRadius: ROW.radius,
              margin: item.accent ? '2px 0 4px' : 0,
              fontWeight: item.accent ? 600 : undefined,
              padding: hasIcons ? '6px 14px 6px 10px' : '6px 14px',
              cursor: item.disabled ? 'default' : 'pointer',
              color: item.disabled
                ? 'var(--ink-4)'
                : item.danger
                  ? 'var(--rust)'
                  : 'var(--ink)',
              fontFamily: 'inherit',
              fontSize: 'inherit',
              whiteSpace: 'nowrap',
              opacity: item.disabled ? 0.5 : 1,
            }}
            onMouseEnter={(e) => {
              if (!item.disabled) {
                (e.currentTarget as HTMLButtonElement).style.background = item.accent ? 'color-mix(in srgb, var(--acid) 38%, var(--k-pop-bg))' : ROW.hover;
              }
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLButtonElement).style.background = item.accent ? 'color-mix(in srgb, var(--acid) 22%, var(--k-pop-bg))' : 'transparent';
            }}
          >
            {hasIcons && (
              <span aria-hidden style={{ width: 14, height: 14, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: item.danger ? 'var(--rust)' : item.accent ? 'var(--acid-ink, var(--ink))' : 'var(--ink-3)' }}>
                {item.icon}
              </span>
            )}
            <span style={{ flex: 1 }}>{item.label}</span>
            {item.hint && <span style={{ marginLeft: 16, fontSize: 11, fontWeight: 400, color: item.accent ? 'var(--ink-2)' : 'var(--ink-3)' }}>{item.hint}</span>}
            {item.dot && <span aria-hidden data-testid="menu-dot" style={{ marginLeft: 16, width: 10, height: 10, borderRadius: '50%', flexShrink: 0, background: item.dot, boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ink) 15%, transparent)' }} />}
            {item.children && <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ marginLeft: 12, color: 'var(--ink-3)' }}><path d="M9 6l6 6-6 6" /></svg>}
          </button>
        </Fragment>
      ))}
    </div>
  );

  return createPortal(menu, document.body);
}
