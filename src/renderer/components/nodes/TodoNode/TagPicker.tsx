/**
 * TagPicker — ADR 0016. Portal popover for choosing a TodoItem's tag.
 *
 * The classifier's best guesses for this item's text are listed first, then
 * the rest of the library. Typing filters; Enter picks the first match, or
 * creates a new custom tag when nothing matches. "Auto" hands the item back
 * to the classifier. A kind gives its tasks their colour (Decision 85), so its
 * dot opens the colours for it. Dismisses on click-outside or ESC.
 */

import { LineGlyph } from '../../ui/LineGlyph';
import { BLOCK_COLORS } from '../../../../shared/blockColors';
import { fixedTagColor } from '../../../../shared/tags/classify';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { TodoItem, TodoState } from './types';
import { tagExamples, todoTagLibrary } from './commands';
import { scoreTags } from '../../../../shared/tags/classify';
import type { TagDef } from '../../../../shared/tags/classify';
import { Z } from '../../ui/layers';
import { floatingSurface, popRadiusSm } from '../../ui/surface';
import './tagPicker.css';
import { useFollowAnchor } from '../../ui/followAnchor';

export interface TagPickerProps {
  x: number;
  y: number;
  item: TodoItem;
  state: TodoState;
  /** Tag id or new label; null = back to auto. */
  onPick: (tag: string | null) => void;
  /** A kind's new colour (a palette id; null = a built-in's own). */
  onColor: (tag: string, color: string | null) => void;
  onDismiss: () => void;
}

const SUGGESTION_COUNT = 3;

export function TagPicker({ x, y, item, state, onPick, onColor, onDismiss }: TagPickerProps) {
  const ref = useRef<HTMLDivElement>(null);
  // Stays on its task while the canvas pans and zooms (ui/followAnchor.ts).
  useFollowAnchor(ref, true, { onGone: onDismiss });
  const [query, setQuery] = useState('');
  const [colouring, setColouring] = useState<string | null>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onDismiss();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [onDismiss]);

  const library = todoTagLibrary(state);
  const { suggested, rest } = useMemo(() => {
    const ranked = scoreTags(item.text, library, tagExamples(state, item.id))
      .slice(0, SUGGESTION_COUNT)
      .map((m) => library.find((t) => t.id === m.tagId))
      .filter((t): t is TagDef => t !== undefined);
    const ids = new Set(ranked.map((t) => t.id));
    return { suggested: ranked, rest: library.filter((t) => !ids.has(t.id)) };
  }, [item.text, item.id, library, state]);

  const q = query.trim().toLowerCase();
  const matches = (t: TagDef) => !q || t.label.toLowerCase().includes(q) || t.id.includes(q);
  const shownSuggested = suggested.filter(matches);
  const shownRest = rest.filter(matches);
  const exact = library.some((t) => t.label.toLowerCase() === q || t.id === q);

  const pick = (tag: string | null) => {
    onPick(tag);
    onDismiss();
  };

  const row = (t: TagDef) => {
    const color = fixedTagColor(t.color);
    const at = /^var\(--pick-(\w+)\)$/.exec(color)?.[1] ?? null;
    return (
      <div key={t.id} className="tp-kind" data-on={item.tag === t.id || undefined}>
        <div className="tp-row">
          <button type="button" className="tp-dot" data-testid={`tag-color-${t.id}`} aria-expanded={colouring === t.id} aria-label={`Colour of ${t.label}`} title={`Colour of every ${t.label} task`}
            onClick={() => setColouring((c) => (c === t.id ? null : t.id))}><i style={{ background: color }} /></button>
          <button type="button" className="tp-name" data-testid={`tag-option-${t.id}`} onClick={() => pick(t.id)}>
            <span>{t.label}</span>
            {item.tag === t.id && <LineGlyph name="check" size={12} />}
          </button>
        </div>
        {colouring === t.id && (
          <div className="tp-colours" role="group" aria-label={`Colour of every ${t.label} task`}>
            {BLOCK_COLORS.map((c) => <button key={c.id} type="button" title={c.label} aria-label={c.label} aria-pressed={at === c.id} data-testid={`tag-color-${t.id}-${c.id}`} style={{ background: `var(--pick-${c.id})` }} onClick={() => onColor(t.id, c.id)} />)}
          </div>
        )}
      </div>
    );
  };

  const sectionLabel = (text: string) => <div className="tp-label">{text}</div>;

  // Keep the popover on-screen: flip up/left when it would overflow.
  const W = 248;
  const H = 380;
  const left = typeof window !== 'undefined' ? Math.min(x, window.innerWidth - W - 8) : x;
  const top = typeof window !== 'undefined' && y + H > window.innerHeight ? Math.max(8, y - H) : y;

  const picker = (
    <div
      ref={ref}
      data-testid="tag-picker"
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left,
        top,
        zIndex: Z.contextMenu,
        width: W,
        maxHeight: H,
        display: 'flex',
        flexDirection: 'column',
        ...floatingSurface(popRadiusSm(12)),
        overflow: 'hidden',
      }}
    >
      <input
        autoFocus
        className="tp-find"
        data-testid="tag-picker-input"
        value={query}
        placeholder="Find or make a kind"
        aria-label="Find or make a kind"
        onChange={(e) => { setQuery(e.target.value); setColouring(null); }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.stopPropagation();
          const first = shownSuggested[0] ?? shownRest[0];
          if (q && !exact && query.trim()) pick(query.trim());
          else if (first) pick(first.id);
        }}
      />
      <div className="tp-list">
        {shownSuggested.length > 0 && sectionLabel('Best for this task')}
        {shownSuggested.map(row)}
        {shownSuggested.length > 0 && shownRest.length > 0 && sectionLabel('All kinds')}
        {shownRest.map(row)}
      </div>
      <div className="tp-foot">
        {q && !exact && <button type="button" data-testid="tag-picker-create" onClick={() => pick(query.trim())}>Make “{query.trim()}”</button>}
        <button type="button" data-testid="tag-option-auto" onClick={() => pick(null)}>Choose for me{item.tagSource === 'auto' || item.tag === undefined ? ' (on)' : ''}</button>
      </div>
    </div>
  );

  return createPortal(picker, document.body);
}
