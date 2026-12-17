// Formatted text, shown and edited (text-node F12, F13).
//
// The editor is one contenteditable whose DOM this file writes and reads: a
// span per run, its formatting in `data-m`. What the browser puts in besides
// (its own tags when text is deleted or pasted) is never kept: reading takes
// the words and our `data-m` only. Line breaks and pasting go in as plain text.

import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { cleanStyle, formatRange, fromRuns, patchStyle, replaceRange, runCss, styleAt, toRuns, type StylePatch, type TextMark, type TextRun, type TextStyle } from './marks';
import { isTextFont } from './fonts';
import { loadTextFont } from './fontLoad';
import { useOpenTextEditor } from './textEditor';

interface Doc { text: string; marks: TextMark[] }
interface Sel { from: number; to: number }

/** The typefaces these marks use, loaded the first time. */
const loadFonts = (marks: readonly TextMark[] | undefined): void => { for (const m of marks ?? []) if (isTextFont(m.font)) loadTextFont(m.font); };

export function RichText({ text, marks, lineStep }: { text: string; marks: readonly TextMark[] | undefined; lineStep?: number | undefined }) {
  useEffect(() => loadFonts(marks), [marks]);
  if (!marks?.length) return <>{text}</>;
  return <>{toRuns(text, marks).map((r, i) => <span key={i} style={runCss(r.style, lineStep)}>{r.text}</span>)}</>;
}

/** Words and formatting of a piece of the editor's DOM. */
function readDom(root: Node): Doc {
  const runs: TextRun[] = [];
  const walk = (n: Node, style: TextStyle): void => {
    if (n.nodeType === Node.TEXT_NODE) { runs.push({ text: n.textContent ?? '', style }); return; }
    if (n instanceof HTMLElement) {
      if (n.tagName === 'BR') { if (!n.dataset['end']) runs.push({ text: '\n', style }); return; }
      const m = n.dataset['m'];
      if (m) { try { style = cleanStyle(JSON.parse(m)); } catch { /* not ours */ } }
    }
    n.childNodes.forEach((c) => walk(c, style));
  };
  walk(root, {});
  return fromRuns(runs);
}

function writeDom(root: HTMLElement, doc: Doc, lineStep: number | undefined): void {
  loadFonts(doc.marks);
  const parts: Node[] = toRuns(doc.text, doc.marks).map((r) => {
    if (!Object.keys(r.style).length) return document.createTextNode(r.text);
    const span = document.createElement('span');
    span.dataset['m'] = JSON.stringify(r.style);
    Object.assign(span.style, runCss(r.style, lineStep));
    span.textContent = r.text;
    return span;
  });
  // Gives an empty last line its height; not part of the text.
  const end = document.createElement('br');
  end.dataset['end'] = '1';
  root.replaceChildren(...parts, end);
}

function offsetOf(root: HTMLElement, node: Node, offset: number): number {
  const r = document.createRange();
  r.selectNodeContents(root);
  r.setEnd(node, offset);
  return readDom(r.cloneContents()).text.length;
}

function pointAt(root: HTMLElement, offset: number): [Node, number] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let left = offset;
  let last: Text | null = null;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (left <= n.length) return [n, left];
    left -= n.length;
    last = n;
  }
  return last ? [last, last.length] : [root, 0];
}

const same = (a: Doc, b: Doc): boolean => a.text === b.text && JSON.stringify(a.marks) === JSON.stringify(b.marks);
/** Typing within this time is one undo step. */
const TYPING_MS = 700;

export interface RichEditorProps {
  nodeId: string;
  text: string;
  marks: readonly TextMark[] | undefined;
  lineStep?: number | undefined;
  onChange: (doc: Doc) => void;
  onCommit: () => void;
  onCancel: () => void;
  style: CSSProperties;
  label: string;
}

export function RichEditor({ nodeId, text, marks, lineStep, onChange, onCommit, onCancel, style, label }: RichEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const doc = useRef<Doc>({ text, marks: [...(marks ?? [])] });
  // The listeners below live as long as the editor; they always call the newest handlers.
  const live = useRef({ onChange, onCommit, onCancel });
  live.current = { onChange, onCommit, onCancel };

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    // Formatting picked with the caret between letters: what is typed next gets it.
    let pending: StylePatch | null = null;
    let sel: Sel = { from: doc.current.text.length, to: doc.current.text.length };
    const past: Array<{ doc: Doc; sel: Sel }> = [];
    const future: Array<{ doc: Doc; sel: Sel }> = [];
    let typedAt = 0;

    const readSel = (): Sel | null => {
      const s = document.getSelection();
      if (!s?.anchorNode || !s.focusNode || !root.contains(s.anchorNode) || !root.contains(s.focusNode)) return null;
      const a = offsetOf(root, s.anchorNode, s.anchorOffset);
      const b = offsetOf(root, s.focusNode, s.focusOffset);
      return { from: Math.min(a, b), to: Math.max(a, b) };
    };
    const select = (next: Sel): void => {
      sel = next;
      const s = document.getSelection();
      if (!s) return;
      const [a, ao] = pointAt(root, next.from);
      const [b, bo] = pointAt(root, next.to);
      s.setBaseAndExtent(a, ao, b, bo);
    };
    const publish = (): void => {
      const at = styleAt(doc.current.text, doc.current.marks, sel.from, sel.to);
      useOpenTextEditor.setState({ open: { nodeId, style: pending ? patchStyle(at, pending) : at, hasSelection: sel.from !== sel.to, apply } });
    };
    const remember = (typing: boolean): void => {
      const now = Date.now();
      if (!typing || now - typedAt > TYPING_MS || !past.length) past.push({ doc: doc.current, sel });
      typedAt = typing ? now : 0;
      future.length = 0;
    };
    const set = (next: Doc, at: Sel, typing: boolean): void => {
      remember(typing);
      doc.current = next;
      writeDom(root, next, lineStep);
      select(at);
      publish();
      live.current.onChange(next);
    };
    const insert = (words: string, typing: boolean): void => {
      const at = readSel() ?? sel;
      const base = styleAt(doc.current.text, doc.current.marks, at.from, at.to);
      const next = replaceRange(doc.current.text, doc.current.marks, at.from, at.to, words, pending ? patchStyle(base, pending) : base);
      pending = null;
      const caret = at.from + words.length;
      set(next, { from: caret, to: caret }, typing);
    };
    function apply(patch: StylePatch, opts?: { whole?: boolean }): void {
      const { text: t, marks: m } = doc.current;
      const at = readSel() ?? sel;
      const whole = at.from === at.to && opts?.whole === true && t.length > 0;
      if (at.from === at.to && !whole) { pending = { ...pending, ...patch }; publish(); return; }
      const range = whole ? { from: 0, to: t.length } : at;
      set({ text: t, marks: formatRange(t, m, range.from, range.to, patch) }, at, false);
    }
    const toggle = (k: 'b' | 'i' | 'u'): void => { apply({ [k]: useOpenTextEditor.getState().open?.style[k] !== true }); };
    const step = (from: typeof past, to: typeof past): void => {
      const snap = from.pop();
      if (!snap) return;
      to.push({ doc: doc.current, sel });
      typedAt = 0;
      doc.current = snap.doc;
      writeDom(root, snap.doc, lineStep);
      select(snap.sel);
      publish();
      live.current.onChange(snap.doc);
    };

    const onBeforeInput = (e: InputEvent): void => {
      if (e.isComposing) return;
      const plain = e.dataTransfer?.getData('text/plain');
      switch (e.inputType) {
        case 'insertParagraph':
        case 'insertLineBreak': e.preventDefault(); insert('\n', false); return;
        case 'insertFromPaste':
        case 'insertFromDrop': e.preventDefault(); if (plain) insert(plain.replace(/\r\n?/g, '\n'), false); return;
        case 'insertText': if (pending && e.data) { e.preventDefault(); insert(e.data, true); } return;
        case 'historyUndo': e.preventDefault(); step(past, future); return;
        case 'historyRedo': e.preventDefault(); step(future, past); return;
        case 'formatBold': e.preventDefault(); toggle('b'); return;
        case 'formatItalic': e.preventDefault(); toggle('i'); return;
        case 'formatUnderline': e.preventDefault(); toggle('u'); return;
        default: if (e.inputType.startsWith('format')) e.preventDefault();
      }
    };
    const onInput = (): void => {
      const next = readDom(root);
      if (same(next, doc.current)) return;
      remember(true);
      doc.current = next;
      sel = readSel() ?? sel;
      publish();
      live.current.onChange(next);
    };
    const onSelect = (): void => {
      const now = readSel();
      if (!now || (now.from === sel.from && now.to === sel.to)) return;
      sel = now;
      pending = null;
      publish();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { e.preventDefault(); live.current.onCancel(); return; }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'b' || k === 'i' || k === 'u') { e.preventDefault(); e.stopPropagation(); toggle(k); }
      else if (k === 'z') { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) step(future, past); else step(past, future); }
      else if (k === 'y') { e.preventDefault(); e.stopPropagation(); step(future, past); }
    };
    const onBlur = (): void => { live.current.onCommit(); };

    writeDom(root, doc.current, lineStep);
    root.focus({ preventScroll: true });
    select(sel);
    publish();
    root.addEventListener('beforeinput', onBeforeInput);
    root.addEventListener('input', onInput);
    root.addEventListener('keydown', onKey);
    root.addEventListener('blur', onBlur);
    document.addEventListener('selectionchange', onSelect);
    return () => {
      root.removeEventListener('beforeinput', onBeforeInput);
      root.removeEventListener('input', onInput);
      root.removeEventListener('keydown', onKey);
      root.removeEventListener('blur', onBlur);
      document.removeEventListener('selectionchange', onSelect);
      if (useOpenTextEditor.getState().open?.nodeId === nodeId) useOpenTextEditor.setState({ open: null });
    };
    // One editing session: what it starts from is read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={ref}
      // nodrag: selecting text with the mouse must not move the note.
      className="text-body krnl-text-edit nodrag nopan"
      data-testid="text-node-editor"
      role="textbox"
      aria-multiline="true"
      aria-label={label}
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      style={style}
    />
  );
}
