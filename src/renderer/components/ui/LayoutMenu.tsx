/**
 * LayoutMenu — the top bar's layout menu (Decision 54, station-layouts.md F1).
 *
 * One button that names the layout in use; it opens a list of every layout,
 * each with a line drawing of its arrangement: Classic, Grid and Planner (the
 * Station's presets) and Free (the canvas). It replaces the Station / Free
 * switch. ⌘/Ctrl+Shift+L still flips between the Station (its last preset)
 * and Free. `krnl settings layout <name>` picks the same layouts.
 */

import { useEffect, useRef, useState } from 'react';
import { useBoardStore } from '../../store/boardStore';
import { isModalOpen } from '../../utils/keyboardTargets';
import { LineGlyph } from './LineGlyph';
import { Z } from './layers';
import { cardBox } from './addCard';
import { ROW, SURFACE, ctlRadius } from './surface';
import { CLASSIC_HIDDEN, CLASSIC_SLOTS, RESET_CALENDAR_ZOOM, LAYOUT_OPTIONS, freshLayout, layoutChoiceOf, presetOf, resetClassicGeometry, type LayoutChoice, type LayoutOption } from '../../../shared/stationLayouts';
import { presetOf as layoutPresetOf, DEFAULT_PRESET, LAYOUT_PRESETS, type LayoutPreset, type PresetId } from '../../../shared/layoutPresets';
import { changeSplit, enterArrange } from '../../store/splitLayout';
import { splitAreaSize } from '../Station/minSize';
import { PresetGlyph } from '../Station/arrange/PresetGlyph';
import type { MotherNodeConfig } from '../../../shared/types';

const READ = 'var(--font-read)';

/** A line drawing of a layout (rectangles in a 20 × 14 box). */
export function LayoutGlyph({ rects, size = 20 }: { rects: LayoutOption['glyph']; size?: number }) {
  return (
    <svg width={size} height={(size * 14) / 20} viewBox="0 0 20 14" aria-hidden="true" style={{ flexShrink: 0, display: 'block' }}>
      {rects.map(([x, y, w, h], i) => (
        <rect key={i} x={x + 0.3} y={y + 0.3} width={Math.max(0.5, w - 0.6)} height={Math.max(0.5, h - 0.6)} rx={1.1} fill="none" stroke="currentColor" strokeWidth={1.15} />
      ))}
    </svg>
  );
}

/** Picks a layout: Free is the canvas; the others are the Station with that preset. */
export function applyLayoutChoice(choice: LayoutChoice): void {
  const { board, setLayoutMode, setLayoutGeometry } = useBoardStore.getState();
  if (!board) return;
  if (choice === 'free') {
    if (board.layoutMode !== 'canvas') setLayoutMode('canvas');
    return;
  }
  const geo = board.layoutGeometry?.station;
  // Decision 59 — a ready-made layout comes back exactly as designed every
  // time it is picked (picking the one in use resets it too); My layout
  // keeps what you left.
  if (choice !== 'classic' || presetOf(geo) !== choice || geo?.preset === undefined) {
    setLayoutGeometry({ ...board.layoutGeometry, station: freshLayout(geo, choice) });
  }
  if (board.layoutMode !== 'station') useBoardStore.getState().setLayoutMode('station');
}

/** Decision 79 — Reset: Laptop (Timer, Clock, Todos on top; the Calendar across the bottom), built for this screen, the Calendar zoomed in. */
export function resetMyLayout(): void {
  const { board, setLayoutGeometry, updateNode } = useBoardStore.getState();
  if (!board) return;
  const cal = board.nodes.find((n) => n.kind === 'calendar' && n.isMother);
  if (cal) updateNode(cal.id, { state: { ...((cal.state ?? {}) as Record<string, unknown>), zoom: RESET_CALENDAR_ZOOM } });
  for (const n of board.nodes) {
    const slot = n.isMother ? CLASSIC_SLOTS[n.kind] : undefined;
    if (!slot) continue;
    const cfg = (n.config ?? {}) as MotherNodeConfig & Record<string, unknown>;
    updateNode(n.id, { config: { ...cfg, stationSlot: slot, stationHidden: CLASSIC_HIDDEN.has(n.kind) } });
  }
  setLayoutGeometry({ ...useBoardStore.getState().board?.layoutGeometry, station: resetClassicGeometry(useBoardStore.getState().board?.layoutGeometry?.station) });
  if (useBoardStore.getState().board?.layoutMode !== 'station') useBoardStore.getState().setLayoutMode('station');
  // Sized for this screen from the windows' minimums (layoutPresets.ts).
  const laptop = layoutPresetOf(DEFAULT_PRESET);
  if (laptop) buildForScreen(laptop);
}

/**
 * Saves `p` built for the Station's area. Coming from the Free canvas the area
 * is not drawn yet: the preset goes in with its own shares, then is built
 * again for the real screen once the Station is on it (a window never stays
 * under its minimum).
 */
function buildForScreen(p: LayoutPreset): void {
  const area = splitAreaSize();
  changeSplit(() => p.build(area), { force: true });
  if (area || typeof requestAnimationFrame !== 'function') return;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (splitAreaSize()) changeSplit(() => p.build(splitAreaSize()), { force: true });
  }));
}

/** A ready-made layout straight from the menu (Laptop, Calendar first), as the Arrange bar's buttons, without arranging. */
export function applyLayoutPreset(id: PresetId): void {
  const p = layoutPresetOf(id);
  if (!p || !useBoardStore.getState().board) return;
  if (useBoardStore.getState().board?.layoutMode !== 'station') applyLayoutChoice('classic');
  // Laid out afresh from the new sizes (the dividers start from them).
  const { board, setLayoutGeometry } = useBoardStore.getState();
  const geo = board?.layoutGeometry?.station;
  if (geo) setLayoutGeometry({ ...board!.layoutGeometry, station: { ...geo, rev: (geo.rev ?? 0) + 1 } });
  buildForScreen(p);
}

/** A counter-clockwise arrow: back to how it came (the line icons' stroke). */
function ResetGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, display: 'block' }}>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

/** The quick buttons' short names (the Arrange bar says "Calendar first"; the menu's row is narrow). */
const QUICK_LABEL: Readonly<Record<PresetId, string>> = { laptop: 'Laptop', 'calendar-first': 'Calendar' };

const quickBtn: React.CSSProperties = {
  flex: '1 1 0', minWidth: 0, height: 30, padding: '0 8px', border: 'none', borderRadius: ctlRadius(8),
  background: SURFACE.fill, color: 'var(--ink)', cursor: 'pointer',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  fontFamily: READ, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', letterSpacing: 0, textTransform: 'none',
};

export function LayoutMenu() {
  const layoutMode = useBoardStore((s) => s.board?.layoutMode ?? 'canvas');
  const geo = useBoardStore((s) => s.board?.layoutGeometry?.station);
  const setLayoutMode = useBoardStore((s) => s.setLayoutMode);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const choice = layoutChoiceOf(layoutMode, geo);
  const current = LAYOUT_OPTIONS.find((o) => o.id === choice) ?? LAYOUT_OPTIONS[0]!;

  // ⌘/Ctrl+Shift+L — Station (its last preset) ↔ Free (ADR 0008 F3).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || !e.shiftKey) return;
      if (e.key !== 'L' && e.key !== 'l') return;
      // A chord no field or shell uses, so it also works from the terminal
      // (which holds focus at start); only a modal dialog blocks it.
      if (isModalOpen()) return;
      e.preventDefault();
      setLayoutMode(layoutMode === 'station' ? 'canvas' : 'station');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [layoutMode, setLayoutMode]);

  // Close on a click elsewhere or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.('[data-testid="tour-card"]')) return;
      if (wrap.current && !wrap.current.contains(t as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('mousedown', onDown, true); window.removeEventListener('keydown', onKey, true); };
  }, [open]);

  const pick = (id: LayoutChoice) => {
    setOpen(false);
    applyLayoutChoice(id);
  };

  return (
    <span ref={wrap} style={{ position: 'relative', display: 'inline-flex', WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
      <button
        type="button"
        data-testid="layout-menu"
        data-layout={choice}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Layout: ${current.label}`}
        title="Layout: how your windows are arranged (⌘⇧L switches Station and Free)"
        onClick={() => setOpen((o) => !o)}
        className="krnl-layout-btn"
        style={{
          height: 28, padding: '0 8px 0 10px', border: 'none', borderRadius: 8, background: 'var(--paper-2)', color: 'var(--ink)',
          cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, fontFamily: READ, fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap',
        }}
      >
        <span style={{ color: 'var(--ink-2)', display: 'inline-flex' }}><LayoutGlyph rects={current.glyph} size={18} /></span>
        <span className="krnl-layout-label">{current.label}</span>
        <span aria-hidden style={{ color: 'var(--ink-3)', display: 'inline-flex' }}><LineGlyph name="caretDown" size={11} /></span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Layouts"
          data-testid="layout-menu-list"
          className="kw-card"
          style={{ ...cardBox, width: 340, padding: 8, gap: 2, position: 'absolute', top: 'calc(100% + 8px)', right: 0, zIndex: Z.popover }}
        >
          {LAYOUT_OPTIONS.map((o, i) => {
            const on = o.id === choice;
            const firstOfGroup = i === 0 || LAYOUT_OPTIONS[i - 1]!.group !== o.group;
            return (
              <div key={o.id} style={{ ...(firstOfGroup && i > 0 ? { borderTop: `1px solid ${ROW.rule}`, marginTop: 4, paddingTop: 4 } : {}) }}>
                <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  data-testid={`layout-option-${o.id}`}
                  onClick={() => pick(o.id)}
                  className="krnl-layout-option"
                  style={{
                    width: '100%', minHeight: 52, padding: '8px 10px', border: 'none', borderRadius: 'max(0px, calc(var(--k-pop-radius, 14px) - 8px))',
                    background: on ? SURFACE.sel : 'transparent', color: 'var(--ink)', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: 12, fontFamily: READ, textAlign: 'left',
                    // The top bar keeps its words on one line; a menu row wraps.
                    whiteSpace: 'normal', letterSpacing: 0, textTransform: 'none',
                  }}
                >
                  <span style={{ width: 36, height: 28, borderRadius: ctlRadius(7), background: on ? SURFACE.ctl : SURFACE.fill, color: on ? 'var(--ink)' : 'var(--ink-2)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <LayoutGlyph rects={o.glyph} size={24} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600 }}>{o.label}</span>
                    <span style={{ display: 'block', fontSize: 12.5, lineHeight: 1.35, color: 'var(--ink-3)', marginTop: 1 }}>{o.hint}</span>
                  </span>
                  {on && <span aria-hidden style={{ color: 'var(--acid-ink, var(--acid))', display: 'inline-flex', flexShrink: 0 }}><LineGlyph name="check" size={13} weight={2.4} /></span>}
                  {o.group === 'yours' && <span aria-hidden style={{ width: 54, flexShrink: 0 }} />}
                </button>
                {o.group === 'yours' && (
                  <button
                    type="button"
                    data-testid="layout-arrange"
                    title="Arrange: the Station empties, and you drag your windows down from the bar"
                    onClick={(e) => { e.stopPropagation(); setOpen(false); if (layoutMode !== 'station') applyLayoutChoice('classic'); enterArrange(); }}
                    style={{
                      position: 'absolute', right: 8, bottom: 14, height: 26, padding: '0 10px', border: 'none', borderRadius: 8,
                      background: 'var(--btn-primary-bg, var(--acid))', color: 'var(--btn-primary-fg, var(--ink-on-bright))', fontFamily: READ, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                      letterSpacing: 0, textTransform: 'none',
                    }}
                  >
                    Arrange
                  </button>
                )}
                </div>
                {o.group === 'yours' && (
                  // One click: My layout back as it came, or a ready-made layout (the Arrange bar's own drawings).
                  <div role="group" aria-label="My layout: quick layouts" data-testid="layout-quick" style={{ display: 'flex', gap: 6, padding: '2px 2px 6px' }}>
                    <button type="button" role="menuitem" data-testid="layout-reset" className="krnl-layout-quick"
                      title="Reset: My layout back as it came (Laptop, the Calendar zoomed in)"
                      onClick={(e) => { e.stopPropagation(); setOpen(false); resetMyLayout(); }} style={quickBtn}>
                      <span style={{ color: 'var(--ink-2)', display: 'inline-flex' }}><ResetGlyph /></span>
                      Reset
                    </button>
                    {LAYOUT_PRESETS.map((p) => (
                      <button key={p.id} type="button" role="menuitem" data-testid={`layout-preset-${p.id}`} className="krnl-layout-quick"
                        title={`${p.label}: ${p.hint}`}
                        onClick={(e) => { e.stopPropagation(); setOpen(false); applyLayoutPreset(p.id); }} style={quickBtn}>
                        <span style={{ color: 'var(--ink-2)', display: 'inline-flex' }}><PresetGlyph tree={p.build(null).tree} /></span>
                        {QUICK_LABEL[p.id]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </span>
  );
}
