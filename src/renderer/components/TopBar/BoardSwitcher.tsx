// The board menu in the top bar (Decision 80, docs/06-requirements/boards.md).
//
// One plan, many boards: every board shows the same todo list, habits,
// calendar, timer and analytics. A board holds what you put on it: cards,
// notes, images, shapes, drawings and wires. Boards are the canvases of the
// one board.json, so opening one is instant (no reload).
//
// The one-time notice after merging the separate boards of an older version
// still comes from the main process (boardsList().notice).

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import { LineGlyph } from '../ui/LineGlyph';
import { MenuIcon } from '../ui/menuIcons';
import { Z } from '../ui/layers';
import { SCRIM } from '../ui/surface';
import { CardClose, CardGroup, cardBox, cardHead, cardPrimary, cardTitle } from '../ui/addCard';
import { useBoardStore } from '../../store/boardStore';
import { activeCanvasOf, DEFAULT_CANVAS_ID, DEFAULT_CANVAS_NAME, isCard, isEverywhere, isOnCanvas, type CanvasMeta } from '../../../shared/canvas';
import type { Board } from '../../../shared/types';

const READ = 'var(--font-read)';
const DOTS = ['var(--acid)', 'var(--cyan)', 'var(--rust)', '#9c8ec4', '#d9a55a', '#5fa3a8'];
const FALLBACK: CanvasMeta[] = [{ id: DEFAULT_CANVAS_ID, name: DEFAULT_CANVAS_NAME }];

/** One fact per board: its cards and notes ("6 cards · 3 notes", "empty"). */
export function boardFacts(board: Pick<Board, 'nodes'> & { drawings?: ReadonlyArray<{ canvasId?: string }> } | null | undefined, ids: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of ids) {
    let cards = 0; let notes = 0; let other = 0;
    for (const n of board?.nodes ?? []) {
      if (isEverywhere(n) || !isOnCanvas(n, id)) continue;
      if ((n as { canvasId?: string }).canvasId === undefined && !isCard(n)) continue;
      if (isCard(n)) cards++;
      else if (n.kind === 'text') notes++;
      else other++;
    }
    const drew = (board?.drawings ?? []).some((d) => d.canvasId === id);
    const word = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`;
    const parts = [cards ? word(cards, 'card') : '', notes ? word(notes, 'note') : '', other ? word(other, 'item') : '', !cards && !notes && !other && drew ? 'a drawing' : ''].filter(Boolean);
    out[id] = parts.length ? parts.slice(0, 2).join(' · ') : 'empty';
  }
  return out;
}

/** In every mode and on the phone (boards.md F1). `compact` (the phone's top,
 *  phone-web F3c): the board is one round button with its colour dot; its list
 *  opens under it, kept on the screen. */
/** `alignEnd`: it stands at the right of its line (the iPad), so its list opens leftwards. */
export function BoardSwitcher({ compact = false, alignEnd = false }: { compact?: boolean; alignEnd?: boolean } = {}) {
  const canvases = useBoardStore(useShallow((s) => s.board?.canvases ?? FALLBACK));
  const activeId = useBoardStore((s) => (s.board ? activeCanvasOf(s.board) : DEFAULT_CANVAS_ID));
  const facts = useBoardStore(useShallow((s) => boardFacts(s.board, (s.board?.canvases ?? FALLBACK).map((c) => c.id))));
  const [notice, setNotice] = useState<KrnlBoardsList['notice']>(null);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wrap = useRef<HTMLSpanElement>(null);

  // The one-time notice after the merge (boards.md F10).
  const refreshNotice = useCallback(async () => {
    const l = await window.krnl?.boardsList?.();
    setNotice(l?.notice ?? null);
  }, []);
  useEffect(() => { void refreshNotice(); }, [refreshNotice]);

  // Close on a click elsewhere or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      // The guide's own card (Next, Back) is not "elsewhere": the menu a tour step shows stays open.
      if (t?.closest?.('[data-testid="tour-card"]')) return;
      if (wrap.current && !wrap.current.contains(t as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('mousedown', onDown, true); window.removeEventListener('keydown', onKey); };
  }, [open]);
  useEffect(() => { if (!open) { setAdding(false); setRenaming(null); setConfirmDel(null); setError(null); setName(''); } }, [open]);

  const active = canvases.find((c) => c.id === activeId) ?? canvases[0]!;
  const dotOf = (id: string) => DOTS[Math.max(0, canvases.findIndex((c) => c.id === id)) % DOTS.length]!;
  const taken = (n: string, except?: string) => canvases.some((c) => c.id !== except && c.name.toLowerCase() === n.toLowerCase());

  const go = (id: string) => {
    if (id !== activeId) useBoardStore.getState().switchCanvas(id);
    setOpen(false);
  };
  const create = () => {
    const n = name.trim();
    if (!n) return;
    if (taken(n)) { setError(`There is already a board called "${n}"`); return; }
    // The new board opens at once (the store switches to it).
    useBoardStore.getState().addCanvas(n);
    setOpen(false);
  };
  const rename = (id: string) => {
    const n = renameText.trim();
    if (!n) return;
    if (taken(n, id)) { setError(`There is already a board called "${n}"`); return; }
    useBoardStore.getState().renameCanvas(id, n);
    setRenaming(null); setError(null);
  };
  const remove = (id: string) => {
    if (!useBoardStore.getState().deleteCanvas(id)) { setError('The last board cannot be deleted'); return; }
    setConfirmDel(null); setError(null);
  };

  const rowBtn: React.CSSProperties = { width: 28, height: 28, flexShrink: 0, border: 'none', borderRadius: 8, background: 'transparent', color: 'var(--ink-3)', cursor: 'pointer', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' };

  return (
    <span ref={wrap} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 8, fontFamily: READ }}>
      {(
        <button
          type="button"
          data-testid="topbar-canvas-switcher"
          data-board-switcher=""
          data-compact={compact ? '' : undefined}
          aria-haspopup="menu"
          aria-expanded={open}
          title="Your boards: the plan is the same on every board; each board has its own cards, notes and drawings"
          onClick={() => setOpen((o) => !o)}
          {...(compact ? { 'aria-label': `Board: ${active.name}`, className: 'm-round' } : {})}
          style={compact
            ? { width: 36, height: 36, padding: 0, border: 'none', borderRadius: 18, background: 'var(--paper-2)', cursor: 'pointer', display: 'grid', placeItems: 'center', flexShrink: 0 }
            : { height: 28, padding: '0 8px 0 10px', border: 'none', borderRadius: 8, background: 'var(--paper-2)', color: 'var(--ink)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, fontFamily: READ, fontSize: 13, fontWeight: 600, maxWidth: 200 }}
        >
          {compact
            ? <span aria-hidden style={{ width: 12, height: 12, borderRadius: 999, background: dotOf(active.id), boxShadow: `0 0 0 3px color-mix(in srgb, ${dotOf(active.id)} 24%, transparent)` }} />
            : <>
              {canvases.length > 1 && <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: dotOf(active.id), flexShrink: 0 }} />}
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{active.name}</span>
              <span aria-hidden style={{ color: 'var(--ink-3)', display: 'inline-flex' }}><LineGlyph name="caretDown" size={11} /></span>
            </>}
        </button>
      )}

      {open && (
        <div
          role="menu"
          data-testid="board-menu"
          className="kw-card"
          style={{ ...cardBox, width: compact ? 'min(320px, calc(100vw - 24px))' : 320, padding: 8, gap: 2, position: 'absolute', top: 'calc(100% + 8px)', ...(compact || alignEnd ? { right: 0 } : { left: 0 }), zIndex: Z.popover }}
        >
          {canvases.map((b) => (
            renaming === b.id ? (
              <div key={b.id} style={{ display: 'flex', gap: 6, padding: 4 }}>
                <input
                  autoFocus
                  data-testid="board-rename-input"
                  aria-label="Board name"
                  value={renameText}
                  onChange={(e) => setRenameText(e.target.value)}
                  onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') rename(b.id); if (e.key === 'Escape') setRenaming(null); }}
                  style={{ flex: 1, minWidth: 0, height: 36, padding: '0 12px', border: 'none', borderRadius: 10, background: 'var(--paper-2)', color: 'var(--ink)', fontFamily: READ, fontSize: 13.5, fontWeight: 600, outline: 'none' }}
                />
                <button type="button" data-testid="board-rename-save" onClick={() => rename(b.id)} style={{ ...cardPrimary(true), height: 36, padding: '0 12px' }}>Save</button>
              </div>
            ) : confirmDel === b.id ? (
              <div key={b.id} data-testid="board-delete-confirm" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 4px 4px 10px', minHeight: 44 }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 1.35 }}>Delete <b style={{ fontWeight: 600 }}>{b.name}</b>? Its notes and drawings go; tasks stay.</span>
                <button type="button" data-testid="board-delete-yes" onClick={() => remove(b.id)} style={{ height: 32, padding: '0 10px', border: 'none', borderRadius: 8, background: 'color-mix(in srgb, var(--rust) 22%, var(--paper-2))', color: 'var(--ink)', cursor: 'pointer', fontFamily: READ, fontSize: 13 }}>Delete</button>
                <button type="button" onClick={() => setConfirmDel(null)} style={{ height: 32, padding: '0 10px', border: 'none', borderRadius: 8, background: 'var(--paper-2)', color: 'var(--ink-2)', cursor: 'pointer', fontFamily: READ, fontSize: 13 }}>Keep</button>
              </div>
            ) : (
              <div key={b.id} style={{ display: 'flex', alignItems: 'center', gap: 2, borderRadius: 10, background: b.id === activeId ? 'var(--paper-2)' : 'transparent' }}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={b.id === activeId}
                  data-testid={`board-item-${b.id}`}
                  onClick={() => go(b.id)}
                  style={{ flex: 1, minWidth: 0, height: 44, padding: '0 6px 0 10px', border: 'none', borderRadius: 10, background: 'transparent', color: 'var(--ink)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, fontFamily: READ, fontSize: 13.5, textAlign: 'left' }}
                >
                  <span aria-hidden style={{ width: 9, height: 9, borderRadius: 999, background: dotOf(b.id), flexShrink: 0 }} />
                  <span style={{ fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.name}</span>
                  <span style={{ fontSize: 12.5, color: 'var(--ink-3)', whiteSpace: 'nowrap', flexShrink: 0 }}>{facts[b.id] ?? 'empty'}</span>
                  <span style={{ flex: 1 }} />
                  {b.id === activeId && <span aria-hidden style={{ color: 'var(--acid-ink, var(--acid))', display: 'inline-flex' }}><LineGlyph name="check" size={13} weight={2.4} /></span>}
                </button>
                <button type="button" title="Rename" aria-label={`Rename ${b.name}`} data-testid={`board-rename-${b.id}`} style={rowBtn}
                  onClick={() => { setRenaming(b.id); setRenameText(b.name); setConfirmDel(null); }}><MenuIcon name="rename" size={13} /></button>
                {canvases.length > 1 && (
                  <button type="button" title="Delete" aria-label={`Delete ${b.name}`} data-testid={`board-delete-${b.id}`} style={rowBtn}
                    onClick={() => { setConfirmDel(b.id); setRenaming(null); }}><LineGlyph name="close" size={11} /></button>
                )}
              </div>
            )
          ))}

          <div style={{ height: 1, background: 'var(--paper-3)', margin: '6px 4px' }} />

          {adding ? (
            <div data-testid="board-new-form" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 6 }}>
              <input
                autoFocus
                data-testid="board-new-name"
                aria-label="Name of the new board"
                placeholder="Name it"
                value={name}
                onChange={(e) => { setName(e.target.value); setError(null); }}
                onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') create(); if (e.key === 'Escape') setAdding(false); }}
                style={{ height: 40, padding: '0 14px', border: 'none', borderRadius: 12, background: 'var(--paper-2)', color: 'var(--ink)', fontFamily: READ, fontSize: 14, fontWeight: 600, outline: 'none' }}
              />
              <span style={{ fontSize: 12.5, lineHeight: 1.4, color: 'var(--ink-3)', padding: '0 4px' }}>Your plan, habits and timer are the same on every board. The new board starts with no cards or notes.</span>
              <button type="button" data-testid="board-new-create" disabled={!name.trim()} onClick={() => create()} style={{ ...cardPrimary(!!name.trim()), width: '100%' }}>
                {name.trim() ? 'Create board' : 'Name it to create'}
              </button>
            </div>
          ) : (
            <button type="button" data-testid="board-new" onClick={() => { setAdding(true); setRenaming(null); setConfirmDel(null); }}
              style={{ height: 44, padding: '0 10px', border: 'none', borderRadius: 10, background: 'transparent', color: 'var(--ink-2)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, fontFamily: READ, fontSize: 13.5, textAlign: 'left' }}>
              <span aria-hidden style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--paper-2)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, lineHeight: 1 }}>+</span>
              New board
            </button>
          )}
          {error && <div role="alert" data-testid="board-error" style={{ margin: '4px 6px', padding: '8px 10px', borderRadius: 8, background: 'color-mix(in srgb, var(--rust) 12%, transparent)', fontSize: 12.5, color: 'var(--ink)' }}>{error}</div>}
        </div>
      )}

      {notice && createPortal(
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: Z.popoverBackdrop, background: SCRIM }} />
          <div role="dialog" aria-label="Your boards now share one plan" data-testid="boards-notice" className="kw-card"
            style={{ ...cardBox, width: 420, position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: Z.popover }}>
            <div style={cardHead}>
              <span style={cardTitle}>Your boards now share one plan</span>
              <CardClose onClick={() => { void window.krnl?.boardsAckNotice?.().then(refreshNotice); }} />
            </div>
            <span style={{ color: 'var(--ink-2)', lineHeight: 1.5 }}>Every board now shows the same todo list, habits, calendar, timer and analytics. Each board keeps its own cards, notes and drawings.</span>
            <CardGroup>
              {[notice.kept, ...notice.others].map((n) => (
                <div key={n} style={{ padding: '11px 14px' }}>
                  <b style={{ display: 'block', fontWeight: 600 }}>{n}</b>
                  <span style={{ display: 'block', fontSize: 12.5, lineHeight: 1.4, color: 'var(--ink-3)', marginTop: 2 }}>{n === notice.kept ? 'Kept as it was.' : 'Its plans and habits joined the shared lists; its cards, notes and drawings are on it.'}</span>
                </div>
              ))}
            </CardGroup>
            <span style={{ color: 'var(--ink-3)', fontSize: 12.5 }}>A copy of your boards as they were is kept in the board folder.</span>
            <button type="button" data-testid="boards-notice-ok" onClick={() => { void window.krnl?.boardsAckNotice?.().then(refreshNotice); }} style={{ ...cardPrimary(true), width: '100%' }}>OK</button>
          </div>
        </>,
        document.body,
      )}
    </span>
  );
}
