// The hover readout of Health's and Analytics' charts: what the pointer is on,
// said in the chart's header. It must follow the pointer at once (owner,
// 2026-12-13: "about 1 second behind"), so nothing in it goes through React:
//
//  • The slot is mounted once with the header and never unmounted; the title
//    or key beside it is hidden by an attribute (`data-reading`) on the header.
//  • A new reading writes into the slot's existing text nodes and attributes,
//    and only what changed. No element is added or removed while pointing.
//
// Adding or removing elements, or replacing text nodes, makes Chromium re-check
// the app-wide :has() rules over the whole page (tokens.css' nowrap rule alone
// is about 40 ms on a board), and a React state for the reading re-rendered the
// whole chart on every cell. Guarded by tests/unit/renderer/chartHover.test.tsx.

import { memo, useCallback, useRef } from 'react';

/** One piece after the head: plain, a name (quiet, shortened first), more (quiet), or a value with its swatch. */
export interface ReadPart { text: string; kind?: 'name' | 'more' | 'value'; swatch?: string }
/** A reading: the head in ink, then up to three parts. */
export interface ReadLine { head: string; parts?: ReadPart[] }
/** Tells a chart's header what is under the pointer (null: the pointer left). */
export type Read = (line: ReadLine | null) => void;

/** At most this many parts after the head. */
export const READ_PARTS = 3;

/** The class each kind of part takes, per window. */
export type PartClasses = Partial<Record<NonNullable<ReadPart['kind']>, string>>;

const lineKey = (l: ReadLine | null): string => (l ? `${l.head}\u0001${(l.parts ?? []).map((p) => `${p.kind ?? ''}\u0002${p.text}\u0002${p.swatch ?? ''}`).join('\u0001')}` : '');

/** Sets an attribute only when it changes (a same-value write still costs a style check). */
export function setAttr(el: Element, name: string, value: string | null): void {
  if (value === null) { if (el.hasAttribute(name)) el.removeAttribute(name); return; }
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}
/** Writes into an element's existing first text node (never replaces it). */
function setText(el: Element, text: string): void {
  const t = el.firstChild;
  if (t && t.nodeType === 3) { if ((t as Text).data !== text) (t as Text).data = text; }
  else el.textContent = text; // first write into an empty element only
}

/** Writes a reading into a slot made by <ReadSlot>; the slot's parent is the header. */
export function writeReadout(slot: HTMLElement, line: ReadLine | null, classes: PartClasses): void {
  const head = slot.parentElement;
  if (!line) {
    setAttr(slot, 'hidden', '');
    if (head) setAttr(head, 'data-reading', null);
    return;
  }
  const b = slot.firstElementChild;
  if (b) setText(b, line.head);
  const parts = line.parts ?? [];
  for (let i = 0; i < READ_PARTS; i++) {
    const el = slot.children[i + 1] as HTMLElement | undefined;
    if (!el) break;
    const p = parts[i];
    if (!p) { setAttr(el, 'hidden', ''); continue; }
    setAttr(el, 'hidden', null);
    setAttr(el, 'class', (p.kind && classes[p.kind]) || 'kr-rp');
    const sw = el.firstElementChild as HTMLElement | null;
    if (sw) {
      setAttr(sw, 'hidden', p.swatch ? null : '');
      if (p.swatch && sw.style.background !== p.swatch) sw.style.background = p.swatch;
    }
    const t = sw?.nextSibling;
    if (t && t.nodeType === 3) { if ((t as Text).data !== p.text) (t as Text).data = p.text; }
  }
  setAttr(slot, 'hidden', null);
  if (head) setAttr(head, 'data-reading', '');
}

/**
 * The slot itself: a head and three parts, each part a swatch and a text node.
 * Memoised with no props that change, so React never touches it after mount;
 * the text React renders is a placeholder that writeReadout() writes over.
 */
export const ReadSlot = memo(function ReadSlot({ className, slotRef, testId }: { className: string; slotRef: (el: HTMLElement | null) => void; testId: string }): JSX.Element {
  return (
    <span ref={slotRef} className={className} aria-hidden hidden data-testid={testId}>
      <b>{' '}</b>
      {Array.from({ length: READ_PARTS }, (_, i) => <span key={i} className="kr-rp" hidden><i hidden />{' '}</span>)}
    </span>
  );
});

/** A header's readout: `read` is stable for the life of the header and cheap to call on every move (same reading: nothing happens). */
export function useReadSlot(classes: PartClasses): { read: Read; slotRef: (el: HTMLElement | null) => void } {
  const slot = useRef<HTMLElement | null>(null);
  const last = useRef('');
  const cls = useRef(classes);
  cls.current = classes;
  const slotRef = useCallback((el: HTMLElement | null) => { slot.current = el; last.current = ''; }, []);
  const read = useCallback<Read>((line) => {
    const k = lineKey(line);
    if (k === last.current) return;
    last.current = k;
    if (slot.current) writeReadout(slot.current, line, cls.current);
  }, []);
  return { read, slotRef };
}
