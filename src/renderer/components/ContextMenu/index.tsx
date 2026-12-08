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
  /** A row of colour dots in place of a button (owner, 2026-12-08: colour a
   *  block from its right-click menu). The label is the row's caption. */
  swatches?: MenuSwatches;
}

export interface MenuSwatches {
  options: ReadonlyArray<{ id: string; label: string }>;
  /** The chosen colour id, or null when automatic / none. */
  value: string | null;
  /** Offer "Auto" (back to the automatic colour); null is passed to onPick. */
  auto?: boolean;
  onPick: (id: string | null) => void;
}

function SwatchRow({ item, onDone }: { item: ContextMenuItem; onDone: () => void }) {
  const sw = item.swatches!;
  const pick = (id: string | null): void => { sw.onPick(id); onDone(); };
  return (
    <div role="group" aria-label={item.label} data-testid={item.testId} style={{ padding: '6px 12px 8px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 7 }}>
        <span style={{ fontSize: 11, color: 'var(--ink-3)', letterSpacing: '0.04em' }}>{item.label}</span>
        {sw.auto && (
          <button
            type="button"
            data-testid="swatch-auto"
            aria-pressed={sw.value === null}
            onClick={() => pick(null)}
            className="cm-swatch-auto"
            style={{ fontFamily: 'inherit', fontSize: 10.5, padding: '2px 8px', borderRadius: 999, border: 'none', cursor: 'pointer', background: sw.value === null ? 'var(--ink)' : 'var(--paper-2)', color: sw.value === null ? 'var(--paper)' : 'var(--ink-2)' }}
          >Auto</button>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 20px)', gap: 8, justifyContent: 'space-between' }}>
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
              style={{ width: 20, height: 20, borderRadius: '50%', padding: 0, cursor: 'pointer', border: 'none', background: `var(--${o.id})`, boxShadow: on ? '0 0 0 2px var(--paper), 0 0 0 3.5px var(--ink)' : 'inset 0 0 0 1px color-mix(in srgb, var(--ink) 12%, transparent)' }}
            />
          );
        })}
      </div>
    </div>
  );
}

export interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onDismiss: () => void;
}

export function ContextMenu({ x, y, items, onDismiss }: ContextMenuProps) {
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
    setPos({
      left: w && x + w > window.innerWidth - 4 ? Math.max(4, x - w) : x,
      top: h && y + h > window.innerHeight - 4 ? Math.max(4, window.innerHeight - h - 4) : y,
    });
  }, [x, y, items.length, sub]);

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
        background: 'var(--paper)',
        border: '1px solid var(--paper-3)',
        borderRadius: 6,
        boxShadow: 'var(--shadow-1)',
        minWidth: 140,
        padding: '4px 0',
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
          style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', background: 'transparent', border: 'none', borderBottom: '1px solid var(--paper-3)', marginBottom: 3, padding: '5px 14px 6px 10px', cursor: 'pointer', color: 'var(--ink-3)', fontFamily: 'inherit', fontSize: 11, letterSpacing: '0.04em' }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 6l-6 6 6 6" /></svg>
          {sub.label}
        </button>
      )}
      {shown.map((item, i) => item.swatches ? (
        <Fragment key={i}>
          {item.divider && i > 0 && <div role="separator" style={{ height: 1, background: 'var(--paper-3)', margin: '4px 0' }} />}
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
            borderBottom: '1px solid var(--paper-3)',
            marginBottom: 3,
          }}
        >
          {item.label}
        </div>
      ) : (
        <Fragment key={i}>
          {item.divider && i > 0 && <div role="separator" style={{ height: 1, background: 'var(--paper-3)', margin: '4px 0' }} />}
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
              width: item.accent ? 'calc(100% - 12px)' : '100%',
              textAlign: 'left',
              background: item.accent ? 'color-mix(in srgb, var(--acid) 22%, var(--paper))' : 'transparent',
              border: 'none',
              borderRadius: item.accent ? 6 : 0,
              margin: item.accent ? '2px 6px 4px' : 0,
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
                (e.currentTarget as HTMLButtonElement).style.background = item.accent ? 'color-mix(in srgb, var(--acid) 38%, var(--paper))' : 'var(--paper-2)';
              }
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLButtonElement).style.background = item.accent ? 'color-mix(in srgb, var(--acid) 22%, var(--paper))' : 'transparent';
            }}
          >
            {hasIcons && (
              <span aria-hidden style={{ width: 14, height: 14, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: item.danger ? 'var(--rust)' : item.accent ? 'var(--acid-ink, var(--ink))' : 'var(--ink-3)' }}>
                {item.icon}
              </span>
            )}
            <span style={{ flex: 1 }}>{item.label}</span>
            {item.hint && <span style={{ marginLeft: 16, fontSize: 11, fontWeight: 400, color: item.accent ? 'var(--ink-2)' : 'var(--ink-3)' }}>{item.hint}</span>}
            {item.children && <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ marginLeft: 12, color: 'var(--ink-3)' }}><path d="M9 6l6 6-6 6" /></svg>}
          </button>
        </Fragment>
      ))}
    </div>
  );

  return createPortal(menu, document.body);
}
