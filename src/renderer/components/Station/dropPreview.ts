// Decision 70 — the see-through box where a window would land in My layout
// (split-layout F2), shared by dragging (motherDrag.ts) and the keyboard
// (keyboardMove.ts). Drawn on one fixed element, moved by the caller: no
// React state while the pointer or the keys move it (NF4).

import { dropLabel, type Drop } from './dropZones';
import { windowName } from '../../../shared/splitLayout';

const reducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One box with a short label, hidden until a drop is shown. */
export function previewEl(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'krnl-split-preview';
  el.dataset.testid = 'split-drop-preview';
  const label = document.createElement('span');
  label.className = 'krnl-split-preview__label';
  el.appendChild(label);
  el.style.display = 'none';
  if (reducedMotion()) el.style.transition = 'none';
  return el;
}

/** Shows `d` on the box (or hides it); returns the label it shows. */
export function showPreview(el: HTMLElement | null, d: Drop | null): string {
  if (!el) return '';
  if (!d) { el.style.display = 'none'; return ''; }
  const r = d.preview;
  // Moved with transform (the GPU slides it); the size changes at once.
  // Animating left/top/width/height laid the page out on every frame of a
  // drag (owner, 2026-12-08: windows stuttered while carried).
  Object.assign(el.style, { display: 'flex', transform: `translate(${r.left}px, ${r.top}px)`, width: `${r.width}px`, height: `${r.height}px` });
  const text = dropLabel(d, windowName);
  const label = el.firstElementChild as HTMLElement | null;
  // Only when it changes: a text change re-checks the page's :has() rules.
  if (label && label.textContent !== text) label.textContent = text;
  const drop = d.kind === 'edge' ? `edge-${d.side}` : d.kind === 'swap' ? `swap-${d.target}` : `${d.side}-${d.target}`;
  if (el.dataset.drop !== drop) el.dataset.drop = drop;
  return text;
}
