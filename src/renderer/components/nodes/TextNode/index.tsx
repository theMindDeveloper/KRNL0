/**
 * TextNode — text on the canvas: plain words, a sticky note or a shape.
 *
 * Click selects (and drags); double-click (or Enter) → edit mode: the text
 * opens. Debounced 400 ms autosave. Escape cancels. Right-click: what it is and
 * its colour, or, while writing, its words (ItemMenu.tsx).
 * NodeResizer becomes visible when `selected`. State.width/height persist;
 * absent values render with defaults (260 × 120).
 *
 * Plain text is just text (owner, 2026-12-17): no card behind it, in the app's
 * own font, as tall as its words. Right-click formats it (TextMenu.tsx): the
 * formatting lies beside the words as marks (marks.ts).
 */

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { NodeResizeControl } from '@xyflow/react';
import type { NodeProps } from '../types';
import type { TextState, TextConfig } from './types';
import { useCornerProximity } from '../../../hooks/useCornerProximity';
import { useShiftHeld } from '../../../hooks/useShiftHeld';
import { baseSizeOf, STICKY_COLORS, type TextLook } from './types';
import { normalizeRotation } from './commands';
import { TEXT_EDIT_EVENT } from './editEvent';
import { RichEditor, RichText } from './RichText';
import type { TextMark } from './marks';
import { useBoardStore } from '../../../store/boardStore';
import { saveBoard } from '../../../store/eventLog';

// Sticky notes are handwritten (Caveat, via Fontsource — loaded on demand).
const STICKY_FONT = "'Caveat', 'Segoe Print', 'Comic Sans MS', cursive";
let stickyFontLoaded = false;
function loadStickyFont(): void {
  if (stickyFontLoaded) return;
  stickyFontLoaded = true;
  void import('@fontsource/caveat/500.css').catch(() => { stickyFontLoaded = false; });
}

// Fine paper grain (SVG noise) for sticky notes.
const PAPER_GRAIN = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.07 0'/></filter><rect width='120' height='120' filter='url(#n)'/></svg>")}")`;

const AUTOSAVE_MS = 400;
/** The ruled paper's line height (the lines are drawn this far apart). */
const PAPER_LINE = 28;
/** A turn this close to straight, or to a quarter, lands on it. */
const TURN_SNAP = 3;

const NO_MARKS: TextMark[] = [];
interface Draft { text: string; marks: TextMark[] }
const sameDraft = (a: Draft, b: Draft): boolean => a.text === b.text && JSON.stringify(a.marks) === JSON.stringify(b.marks);
/** The formatting is sent only when there is some, or some to take away. */
const textArgs = (d: Draft, before: readonly TextMark[]): Record<string, unknown> => ({ text: d.text, ...(d.marks.length || before.length ? { marks: d.marks } : {}) });

export function TextNode({
  node,
  selected,
  onCommand,
}: NodeProps<TextState, TextConfig>) {
  const state = node.state as TextState;
  const text = state.text ?? '';
  // Brainstorming look: plain note, coloured sticky, or a shape.
  const look: TextLook = state.look ?? { kind: 'note' };
  const lookColor = look.color ?? (look.kind === 'sticky' ? STICKY_COLORS[0] : '#a8e6ff');
  const isSticky = look.kind === 'sticky';
  if (isSticky) loadStickyFont();
  const isNote = look.kind === 'note';
  const isShape = look.kind === 'rect' || look.kind === 'ellipse' || look.kind === 'diamond';
  // Padding that keeps text inside the shape's inscribed box (a diamond's is
  // the middle 50%, an ellipse's roughly the middle 70%).
  const shapePad = look.kind === 'diamond' ? '25%' : look.kind === 'ellipse' ? '15%' : '12px 14px';
  const shapeFill = `color-mix(in srgb, ${lookColor} 42%, var(--paper))`;
  const marks = state.marks ?? NO_MARKS;
  const align = state.align ?? (isShape ? 'center' : 'left');
  const lineStep = isSticky ? PAPER_LINE : undefined;
  /** The words, the same at rest and while editing (nothing may move when it opens). */
  const textStyle: CSSProperties = {
    padding: isShape ? 0 : isSticky ? '6px 14px 10px 40px' : '4px 6px',
    fontFamily: isSticky ? STICKY_FONT : 'var(--font-read, var(--font-sans))',
    fontSize: baseSizeOf(look.kind),
    ...(isSticky || isShape ? { fontWeight: 500 } : {}),
    lineHeight: isSticky ? `${PAPER_LINE}px` : 1.4,
    color: isSticky ? '#2a2620' : 'var(--ink)',
    textAlign: align,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    boxSizing: 'border-box',
    position: 'relative',
  };

  // Sticky notes turn: drag the round handle above the note (Shift: 15-degree steps).
  const [liveRot, setLiveRot] = useState<number | null>(null);
  const rot = liveRot ?? state.rotation ?? 0;
  const turnFrom = useRef<{ cx: number; cy: number; offset: number } | null>(null);
  const pointerDeg = (e: { clientX: number; clientY: number }, cx: number, cy: number): number =>
    (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
  const onTurnDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    e.stopPropagation();
    e.preventDefault();
    const box = corner.rootRef.current?.getBoundingClientRect();
    if (!box) return;
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    turnFrom.current = { cx, cy, offset: pointerDeg(e, cx, cy) - rot };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onTurnMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const t = turnFrom.current;
    if (!t) return;
    let deg = normalizeRotation(pointerDeg(e, t.cx, t.cy) - t.offset);
    const quarter = Math.round(deg / 90) * 90;
    if (e.shiftKey) deg = normalizeRotation(Math.round(deg / 15) * 15);
    else if (Math.abs(deg - quarter) <= TURN_SNAP) deg = normalizeRotation(quarter);
    setLiveRot(deg);
  };
  const onTurnUp = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (!turnFrom.current) return;
    turnFrom.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    if (liveRot !== null && liveRot !== (state.rotation ?? 0)) onCommand('text.setRotation', { deg: liveRot });
    setLiveRot(null);
  };

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>({ text, marks });
  const [hover, setHover] = useState(false);
  // Text at the moment editing began. The 400 ms autosave may already have
  // written part of the edit, so Escape restores this, not the live text.
  const originalRef = useRef<Draft>({ text, marks });
  const cancellingRef = useRef(false);
  // Text taller than the box fades out at the bottom, so "there is more" is
  // visible without opening the note.
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [overflowing, setOverflowing] = useState(false);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || editing) return;
    const check = () => setOverflowing(el.scrollHeight > el.clientHeight + 1);
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, editing]);

  // Debounced autosave while editing.
  useEffect(() => {
    if (!editing) return;
    if (sameDraft(draft, { text, marks })) return;
    const t = setTimeout(() => {
      onCommand('text.setText', textArgs(draft, marks));
    }, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [draft, editing, text, marks, onCommand]);

  // Plain text is as tall as its words. After a change made here (never on
  // load: opening a board writes nothing) its stored height follows, as part
  // of that change's undo step. Undoing brings back the old height with the
  // old words, so nothing is left to write then.
  const shownAs = `${look.kind}|${state.width ?? ''}|${align}|${text}|${JSON.stringify(marks)}`;
  const fittedFor = useRef(shownAs);
  useEffect(() => {
    if (editing || fittedFor.current === shownAs) return;
    fittedFor.current = shownAs;
    if (!isNote || !bodyRef.current) return;
    const range = document.createRange();
    range.selectNodeContents(bodyRef.current);
    const rect = typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : null;
    const box = bodyRef.current.getBoundingClientRect();
    // Screen pixels to the board's own (the canvas may be zoomed).
    const zoom = box.width / (bodyRef.current.offsetWidth || 1);
    if (!rect || !rect.height || !zoom) return;
    const height = Math.max(34, Math.ceil(rect.height / zoom) + 10);
    if (Math.abs(height - (state.height ?? 120)) <= 1) return;
    const store = useBoardStore.getState();
    const now = store.board?.nodes.find((n) => n.id === node.id);
    if (!now) return;
    store.updateNode(node.id, { state: { ...(now.state as TextState), width: state.width ?? 260, height } }, { skipHistory: true });
    const saved = useBoardStore.getState().board;
    if (saved) void saveBoard(saved);
  }, [shownAs, editing, isNote, node.id, state.width, state.height]);

  const enterEdit = () => {
    if (editing) return;
    originalRef.current = { text, marks };
    cancellingRef.current = false;
    setDraft({ text, marks });
    setEditing(true);
  };

  // Enter / F2 on the canvas with this note selected (CanvasFlow).
  const enterEditRef = useRef(enterEdit);
  enterEditRef.current = enterEdit;
  useEffect(() => {
    const onEdit = (e: Event) => {
      if ((e as CustomEvent<{ nodeId: string }>).detail?.nodeId === node.id) enterEditRef.current();
    };
    window.addEventListener(TEXT_EDIT_EVENT, onEdit);
    return () => window.removeEventListener(TEXT_EDIT_EVENT, onEdit);
  }, [node.id]);

  const commit = () => {
    // The editor may blur as it closes after Escape; that blur must not
    // re-save the abandoned draft.
    if (cancellingRef.current) return;
    if (!sameDraft(draft, { text, marks })) onCommand('text.setText', textArgs(draft, marks));
    setEditing(false);
  };

  const cancel = () => {
    cancellingRef.current = true;
    const original = originalRef.current;
    if (!sameDraft(original, { text, marks })) onCommand('text.setText', textArgs(original, marks));
    setDraft(original);
    setEditing(false);
  };

  const onResizeEnd = (
    _e: unknown,
    p: { width: number; height: number },
  ): void => {
    onCommand('text.setSize', { width: p.width, height: p.height });
  };

  // Proximity reveal for the corner resize handle — invisible until the
  // cursor is within ~48px of the bottom-right corner.
  const corner = useCornerProximity({ threshold: 48 });
  const showHandle = corner.near || selected === true;
  // Kept mounted for a whole resize, even when the pointer leaves the corner.
  const [resizing, setResizing] = useState(false);
  const shiftHeld = useShiftHeld(showHandle || resizing);

  return (
    <div
      ref={corner.rootRef}
      className="krnl-text-node"
      data-testid="text-node-root"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => { setHover(false); corner.onMouseLeave(); }}
      onMouseMove={corner.onMouseMove}
      data-look={look.kind}
      style={{
        width: '100%',
        // Text grows with its words, its outline with it.
        ...(isNote ? { height: 'auto', minHeight: '100%' } : { height: '100%' }),
        // Just the words. A thin line shows where the text's box is only while
        // you point at it, select it or write in it.
        background: 'transparent',
        border: 'none',
        borderRadius: 6,
        boxShadow: selected || editing
          ? '0 0 0 1.5px var(--acid)'
          : hover ? '0 0 0 1px color-mix(in srgb, var(--ink) 16%, transparent)' : 'none',
        position: 'relative',
        boxSizing: 'border-box',
        ...(isSticky && rot ? { rotate: `${rot}deg` } : {}),
        ...(isSticky ? {
          // Paper note. ONE `background` shorthand (colour last): mixing the
          // shorthand with backgroundColor let a re-render drop the paper
          // colour, leaving the lines on black.
          background: [
            'linear-gradient(90deg, transparent 29px, rgba(214,72,72,0.45) 29px, rgba(214,72,72,0.45) 30.5px, transparent 30.5px) 0 0',
            'repeating-linear-gradient(180deg, transparent 0 27px, rgba(60,90,140,0.13) 27px 28px) 0 10px',
            'linear-gradient(180deg, rgba(255,255,255,0.35), rgba(255,255,255,0) 40%) 0 0',
            `${PAPER_GRAIN} 0 0`,
            lookColor,
          ].join(', '),
          border: 'none', borderRadius: '2px 2px 14px 2px',
          boxShadow: selected
            ? '0 0 0 2px var(--acid), 0 14px 26px rgba(0,0,0,0.38)'
            : '0 1px 1px rgba(0,0,0,0.12), 0 6px 10px rgba(0,0,0,0.16), 0 16px 28px rgba(0,0,0,0.26)',
        } : {}),
        ...(look.kind === 'rect' || look.kind === 'ellipse' ? {
          background: shapeFill,
          border: `2px solid ${lookColor}`,
          borderRadius: look.kind === 'ellipse' ? '50%' : 12,
          boxShadow: selected ? '0 0 0 2px var(--acid)' : 'none',
        } : {}),
        ...(look.kind === 'diamond' ? { background: 'transparent', border: 'none', boxShadow: 'none' } : {}),
      }}
    >
      {look.kind === 'diamond' && (
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
          <polygon points="50,1 99,50 50,99 1,50" fill={shapeFill} stroke={selected ? 'var(--acid)' : lookColor} strokeWidth={2} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {isSticky && (
        // Folded corner.
        <span aria-hidden style={{
          position: 'absolute', right: 0, bottom: 0, width: 22, height: 22, pointerEvents: 'none',
          background: 'linear-gradient(135deg, rgba(0,0,0,0.16) 0%, rgba(0,0,0,0.05) 45%, rgba(255,255,255,0.55) 50%, rgba(255,255,255,0.15) 100%)',
          borderTopLeftRadius: 6, borderBottomRightRadius: 14,
        }} />
      )}
      {isSticky && selected === true && !editing && (
        <div
          className="nodrag nopan krnl-turn"
          data-testid="text-turn-handle"
          data-turning={liveRot !== null || undefined}
          role="slider"
          tabIndex={0}
          aria-label="Turn note"
          aria-valuemin={-180}
          aria-valuemax={180}
          aria-valuenow={rot}
          aria-valuetext={`${rot} degrees`}
          title="Drag to turn · Shift for 15° steps · double-click to straighten"
          onPointerDown={onTurnDown}
          onPointerMove={onTurnMove}
          onPointerUp={onTurnUp}
          onPointerCancel={onTurnUp}
          onDoubleClick={(e) => { e.stopPropagation(); if (state.rotation) onCommand('text.setRotation', { deg: 0 }); }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault(); e.stopPropagation();
            onCommand('text.setRotation', { deg: rot + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 15 : 5) });
          }}
        >
          {/* The key stays upright whatever the note's turn. */}
          <span className="krnl-turn__key" style={rot ? { rotate: `${-rot}deg` } : undefined}>
            {liveRot !== null ? <span className="krnl-turn__deg">{rot}°</span> : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M19.5 10.5A7.8 7.8 0 0 0 5.3 8M4.6 4.2V8.4h4.2M4.5 13.5A7.8 7.8 0 0 0 18.7 16M19.4 19.8v-4.2h-4.2" />
              </svg>
            )}
          </span>
        </div>
      )}
      {/* Resize handle — single bottom-right control with a diagonal-stripe
          glyph. Matches AnalyticsNode for visual consistency; cleaner than
          the 4-corner + 4-side NodeResizer chrome that selected text nodes
          used to grow. */}
      {/* canvas-smoothness F11: mounted only while the corner is near or the card selected — React Flow
          re-scales every mounted handle on each zoom step, and an idle one is a GPU layer of its own. */}
      {(showHandle || resizing) && (
        <NodeResizeControl
          position="bottom-right"
          minWidth={isNote ? 60 : 180}
          minHeight={isNote ? 34 : 80}
          maxWidth={1200}
          maxHeight={2000}
          // Shift keeps the proportions while resizing (a square stays square).
          keepAspectRatio={shiftHeld}
          onResizeStart={() => setResizing(true)}
          onResizeEnd={(e, params) => { setResizing(false); onResizeEnd(e, params); }}
          style={{
            background: 'transparent',
            border: 'none',
            width: 18,
            height: 18,
            right: 2,
            bottom: 2,
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            style={{
              position: 'absolute',
              right: 2,
              bottom: 2,
              cursor: 'nwse-resize',
              color: 'var(--ink-4)',
              pointerEvents: 'none',
              ['--m-fade' as string]: showHandle ? 1 : 0,
              opacity: 'var(--m-fade)',
              transition: '--m-fade 140ms ease',
            }}
            aria-hidden
          >
            <path d="M13 5L5 13M13 9L9 13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </NodeResizeControl>
      )}
      {editing ? (
        <div style={isShape ? { position: 'absolute', inset: 0, padding: shapePad, boxSizing: 'border-box', display: 'flex', alignItems: 'center' } : { width: '100%', height: '100%' }}>
          <RichEditor
            nodeId={node.id}
            label="Note text"
            text={draft.text}
            marks={draft.marks}
            lineStep={lineStep}
            onChange={setDraft}
            onCommit={commit}
            onCancel={cancel}
            style={{
              ...textStyle,
              width: '100%',
              ...(isShape ? { maxHeight: '100%', overflow: 'auto' } : isSticky ? { height: '100%', overflow: 'auto' } : { minHeight: '100%' }),
              outline: 'none',
              cursor: 'text',
            }}
          />
        </div>
      ) : (
        <div
          className="text-body"
          ref={bodyRef}
          data-testid="text-node-body"
          data-overflowing={overflowing || undefined}
          // One click only selects (and drags); a double-click opens it.
          onDoubleClick={enterEdit}
          // Keyboard: Tab to the note, Enter (or F2) to edit it.
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'F2') {
              e.preventDefault();
              e.stopPropagation();
              enterEdit();
            }
          }}
          style={{
            ...textStyle,
            width: '100%',
            height: '100%',
            ...(isShape ? { padding: shapePad } : {}),
            // Plain text is never cut: the note is as tall as its words (fitHeight).
            overflow: isNote ? 'visible' : 'hidden',
            cursor: 'inherit',
            ...(isShape ? { display: 'flex', alignItems: 'center', justifyContent: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center' } : {}),
            // Decision 60 — no fade at the bottom (it read as a blur); the note is clipped cleanly.
          }}
        >
          {text ? (isShape ? <span style={{ minWidth: 0 }}><RichText text={text} marks={state.marks} /></span> : <RichText text={text} marks={state.marks} lineStep={lineStep} />) : (
            <span style={{ color: 'var(--ink-4)', fontStyle: 'italic' }}>
              write...
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default TextNode;
