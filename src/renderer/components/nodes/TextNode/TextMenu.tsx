// The small text editor (text-node F13): right-click a text, or the words you
// are writing in a sticky note or a shape (ItemMenu.tsx decides). One bar beside it; your own words are the preview: the fonts are
// written in them, the colours and highlights are put on them. Formats the
// selected words while you write, else everything.

import { useEffect, useState } from 'react';
import { CanvasBar, BarKey, BarRule } from '../../ui/CanvasBar';
import { MenuIcon } from '../../ui/menuIcons';
import { useBoardStore } from '../../../store/boardStore';
import { makeCommandHandler } from '../../Canvas/commandDispatch';
import { CLEAR_PATCH, stepSize, styleAt, TEXT_ALIGNS, TEXT_COLORS, type StylePatch, type TextAlign } from './marks';
import { textFont, TEXT_FONTS } from './fonts';
import { loadTextFont } from './fontLoad';
import { baseSizeOf, type TextState } from './types';
import { useOpenTextEditor } from './textEditor';
import { LookIcon } from './LookMenu';

const ALIGN_ICON: Record<TextAlign, string> = {
  left: 'M4 6h16M4 12h10M4 18h13',
  center: 'M4 6h16M7 12h10M5.5 18h13',
  right: 'M4 6h16M10 12h10M7 18h13',
};
const ALIGN_WORD: Record<TextAlign, string> = { left: 'Left', center: 'Centred', right: 'Right' };
const Caret = () => <svg className="cb-caret" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 9l7 7 7-7" /></svg>;

type Tray = 'font' | 'color' | 'hl' | null;

export function TextMenu({ x, y, nodeIds, onLook, onDelete, onDismiss }: { x: number; y: number; nodeIds: readonly string[]; /** To the thing's own bar: what it is, its colour. */ onLook: () => void; onDelete: () => void; onDismiss: () => void }) {
  const [tray, setTray] = useState<Tray>(null);
  const nodes = useBoardStore((s) => s.board?.nodes);
  const picked = (nodes ?? []).filter((n) => nodeIds.includes(n.id));
  const state = picked[0]?.state as TextState | undefined;
  const open = useOpenTextEditor((s) => (s.open && nodeIds.length === 1 && s.open.nodeId === nodeIds[0] ? s.open : null));

  useEffect(() => { if (tray === 'font') TEXT_FONTS.forEach((f) => loadTextFont(f.id)); }, [tray]);

  if (!state) return null;
  const text = state.text ?? '';
  const kind = state.look?.kind ?? 'note';
  const style = open && (open.hasSelection || !text) ? open.style : styleAt(text, state.marks, 0, text.length);
  const size = style.size ?? baseSizeOf(kind);
  const align = state.align ?? (kind === 'note' || kind === 'sticky' ? 'left' : 'center');
  const font = textFont(style.font ?? (kind === 'sticky' ? 'hand' : 'app'));
  const formatted = !!state.marks?.length;

  const selected = open?.hasSelection ? (document.getSelection()?.toString() ?? '') : '';
  const words = (selected || text).trim().split('\n')[0]?.trim() ?? '';
  const sample = words ? (words.length > 20 ? `${words.slice(0, 20).trimEnd()}…` : words) : 'Your words';
  const two = [...(words || 'Aa')].slice(0, 2).join('');

  const format = (patch: StylePatch): void => {
    if (open) { open.apply(patch, { whole: true }); return; }
    for (const n of picked) makeCommandHandler(n.id)('text.format', { patch });
  };
  const nextAlign = TEXT_ALIGNS[(TEXT_ALIGNS.indexOf(align) + 1) % TEXT_ALIGNS.length]!;
  const toggle = (t: Exclude<Tray, null>): void => setTray((cur) => (cur === t ? null : t));
  const ink = style.color ? `var(--pick-${style.color})` : 'currentColor';

  const trays = {
    font: (
      <div className="cb-fonts" role="listbox" aria-label="Font">
        {TEXT_FONTS.map((f) => (
          <button key={f.id} type="button" role="option" aria-selected={font.id === f.id} data-testid={`text-menu-font-${f.id}`} onClick={() => format({ font: f.id })}>
            <span className="cb-fonts__words" style={{ fontFamily: f.family }}>{sample}</span>
            <span className="cb-fonts__name">{f.label}</span>
          </button>
        ))}
      </div>
    ),
    color: (
      <div className="cb-inks" role="listbox" aria-label="Text colour">
        {[{ id: null, label: 'Automatic' }, ...TEXT_COLORS].map((c) => (
          <button key={c.id ?? 'none'} type="button" role="option" aria-selected={(style.color ?? null) === c.id} aria-label={c.label} title={c.label} data-testid={`text-menu-color-${c.id ?? 'none'}`}
            onClick={() => format({ color: c.id })} style={{ color: c.id ? `var(--pick-${c.id})` : 'var(--ink)', fontFamily: font.family }}>{two}</button>
        ))}
      </div>
    ),
    hl: (
      <div className="cb-inks" role="listbox" aria-label="Highlight">
        {[{ id: null, label: 'No highlight' }, ...TEXT_COLORS].map((c) => (
          <button key={c.id ?? 'none'} type="button" role="option" aria-selected={(style.hl ?? null) === c.id} aria-label={c.label} title={c.label} data-testid={`text-menu-hl-${c.id ?? 'none'}`}
            onClick={() => format({ hl: c.id })} style={{ fontFamily: font.family }}>
            <mark style={c.id ? { background: `color-mix(in srgb, var(--pick-${c.id}) 42%, transparent)` } : undefined}>{two}</mark>
          </button>
        ))}
      </div>
    ),
  };

  return (
    <CanvasBar x={x} y={y} nodeId={nodeIds[0]} label="Text" testId="text-menu" onDismiss={onDismiss} tray={tray ? trays[tray] : null}>
      <BarKey id="text-menu-look" label="Shape and colour" act={onLook}><LookIcon kind={kind === 'note' ? 'sticky' : kind} {...(kind !== 'note' && state.look?.color ? { fill: state.look.color } : {})} /></BarKey>
      <BarRule />
      <BarKey id="text-menu-font" label={`Font: ${font.label}`} wide open={tray === 'font'} act={() => toggle('font')}>
        <span className="cb-font" style={{ fontFamily: font.family }}>{font.label}</span><Caret />
      </BarKey>
      <BarRule />
      <span className="cb-step">
        <BarKey id="text-menu-smaller" label="Smaller" act={() => format({ size: stepSize(size, -1) })}><MenuIcon name="minus" size={13} /></BarKey>
        <span data-testid="text-menu-size" aria-label={`Size ${size}`}>{size}</span>
        <BarKey id="text-menu-bigger" label="Bigger" act={() => format({ size: stepSize(size, 1) })}><MenuIcon name="plus" size={13} /></BarKey>
      </span>
      <BarRule />
      <span className="cb-group">
        <BarKey id="text-menu-bold" label="Bold (Ctrl+B)" on={!!style.b} act={() => format({ b: !style.b })}><b>B</b></BarKey>
        <BarKey id="text-menu-italic" label="Italic (Ctrl+I)" on={!!style.i} act={() => format({ i: !style.i })}><i>I</i></BarKey>
        <BarKey id="text-menu-underline" label="Underline (Ctrl+U)" on={!!style.u} act={() => format({ u: !style.u })}><u>U</u></BarKey>
        <BarKey id="text-menu-strike" label="Strikethrough" on={!!style.s} act={() => format({ s: !style.s })}><s>S</s></BarKey>
      </span>
      <BarRule />
      <span className="cb-group">
        <BarKey id="text-menu-color" label="Text colour" open={tray === 'color'} act={() => toggle('color')}>
          <span className="cb-ink">A<i style={{ background: ink }} /></span>
        </BarKey>
        <BarKey id="text-menu-hl" label="Highlight" open={tray === 'hl'} act={() => toggle('hl')}>
          <span className="cb-ink">
            <svg width="16" height="15" viewBox="0 0 24 22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden><path d="M9 14l-3 5h5l1.5-2M9 14l7.5-11.5 5 3.3L14 17.2zM9 14l5 3.2" /></svg>
            <i style={{ background: style.hl ? `var(--pick-${style.hl})` : 'color-mix(in srgb, var(--ink) 22%, transparent)' }} />
          </span>
        </BarKey>
        <BarKey id="text-menu-align" label={`${ALIGN_WORD[align]}. Press for ${ALIGN_WORD[nextAlign].toLowerCase()}`} act={() => { for (const n of picked) makeCommandHandler(n.id)('text.setAlign', { align: nextAlign }); }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d={ALIGN_ICON[align]} /></svg>
        </BarKey>
      </span>
      <BarRule />
      <span className="cb-group">
        <BarKey id="text-menu-clear" label="Back to plain text" disabled={!formatted} act={() => format(CLEAR_PATCH)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 5h13M12.5 5L9 19M15 15l5 5M20 15l-5 5" /></svg>
        </BarKey>
        <BarKey id="text-menu-delete" label={picked.length > 1 ? `Delete ${picked.length} items` : 'Delete'} danger act={() => { onDismiss(); onDelete(); }}><MenuIcon name="delete" size={16} /></BarKey>
      </span>
    </CanvasBar>
  );
}
