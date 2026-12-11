// Carrying a window in the layout maker (layout-maker F6–F8): one pointer
// gesture for mouse, touch and pen. Imperative on purpose (split-layout NF4,
// NF7): the held copy only moves and scales on the GPU, every frame; the
// maker hears about a place only when the place under the pointer changes.
//
//   press ─(4 px)→ lift (copy scales up, casts a shadow)
//         → move   (copy follows; the place under it is looked up in boxes
//                   measured when the carry began)
//         → let go on a place: the board settles into it, the copy flies into
//                   the window's new box and hands over
//         → let go anywhere else, Escape: the copy flies home

import type { Target } from './boardGeometry';

export type Over = Target | 'tray' | null;

export interface CarryOptions {
  event: PointerEvent;
  source: HTMLElement;
  /** The board's element: target boxes are relative to its top left. */
  board: HTMLElement;
  /** The list of windows: letting go there hides the window (board windows only). */
  tray: HTMLElement | null;
  targets: readonly Target[];
  /** Where the copy is drawn (inside the maker, so the theme applies). */
  layer: HTMLElement;
  pick: (targets: readonly Target[], x: number, y: number) => Target | null;
  onLift: () => void;
  onOver: (over: Over) => void;
  /** Let go on a place. Return the element the copy should fly into once the board has settled. */
  onDrop: (over: Exclude<Over, null>) => () => HTMLElement | null;
  onCancel: () => void;
  /** The copy has landed (or flown home): the board shows the real window again. */
  onSettled: () => void;
}

const LIFT = 1.035;
const reducedMotion = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** Starts a carry from a pointer press; nothing happens until it moves 4 px (a click stays a click). */
export function carryWindow(o: CarryOptions): void {
  const e = o.event;
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  const startX = e.clientX;
  const startY = e.clientY;
  const from = o.source.getBoundingClientRect();
  const boardBox = o.board.getBoundingClientRect();
  const trayBox = o.tray?.getBoundingClientRect() ?? null;
  const reduce = reducedMotion();
  let ghost: HTMLElement | null = null;
  let over: Over = null;
  let px = startX;
  let py = startY;
  let raf = 0;
  let done = false;

  try { o.source.setPointerCapture(e.pointerId); } catch { /* not capturable (tests) */ }

  const keyOf = (v: Over): string => (v === null ? '' : v === 'tray' ? 'tray' : v.key);

  const lift = (): void => {
    ghost = o.source.cloneNode(true) as HTMLElement;
    ghost.classList.add('lm-ghost');
    ghost.removeAttribute('data-window');
    Object.assign(ghost.style, {
      position: 'fixed', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`,
      margin: '0', transform: `translate3d(0,0,0) scale(${LIFT})`, transformOrigin: `${startX - from.left}px ${startY - from.top}px`,
      pointerEvents: 'none', zIndex: '2',
    });
    o.layer.appendChild(ghost);
    if (!reduce) ghost.animate([{ transform: 'translate3d(0,0,0) scale(1)', boxShadow: '0 0 0 rgba(0,0,0,0)' }, { transform: `translate3d(0,0,0) scale(${LIFT})` }], { duration: 160, easing: EASE_OUT });
    document.body.classList.add('lm-carrying');
    o.onLift();
  };

  const frame = (): void => {
    raf = 0;
    if (!ghost) return;
    ghost.style.transform = `translate3d(${px - startX}px, ${py - startY}px, 0) scale(${LIFT})`;
    let next: Over = null;
    if (trayBox && px >= trayBox.left && px <= trayBox.right && py >= trayBox.top && py <= trayBox.bottom) next = 'tray';
    else next = o.pick(o.targets, px - boardBox.left, py - boardBox.top);
    if (keyOf(next) !== keyOf(over)) {
      over = next;
      ghost.classList.toggle('lm-ghost--placed', over !== null);
      o.onOver(over);
    }
  };

  const onMove = (ev: PointerEvent): void => {
    px = ev.clientX;
    py = ev.clientY;
    if (!ghost) {
      if (Math.hypot(px - startX, py - startY) < 4) return;
      lift();
    }
    if (!raf) raf = requestAnimationFrame(frame);
  };

  const finish = (): void => {
    done = true;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancelEv);
    window.removeEventListener('keydown', onKey, true);
    cancelAnimationFrame(raf);
    document.body.classList.remove('lm-carrying');
  };

  /** Flies the copy from where it is to `to` (a box on the page), then hands over. */
  const flyTo = (to: DOMRect | null): void => {
    const g = ghost;
    if (!g) { o.onSettled(); return; }
    const now = g.getBoundingClientRect();
    const target = to ?? from;
    if (reduce || !target.width) { g.remove(); o.onSettled(); return; }
    // From the copy's place now to the target box, scaling its size across.
    const sx = target.width / from.width;
    const sy = target.height / from.height;
    g.style.transformOrigin = '0 0';
    const startT = `translate3d(${now.left - from.left}px, ${now.top - from.top}px, 0) scale(${now.width / from.width}, ${now.height / from.height})`;
    const endT = `translate3d(${target.left - from.left}px, ${target.top - from.top}px, 0) scale(${sx}, ${sy})`;
    g.style.transform = endT;
    const a = g.animate([{ transform: startT }, { transform: endT }], { duration: to ? 300 : 360, easing: EASE_OUT });
    a.onfinish = () => {
      o.onSettled();
      // A short cross-fade into the real window.
      g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'linear' }).onfinish = () => g.remove();
    };
  };

  const onUp = (): void => {
    if (done) return;
    finish();
    if (!ghost) { o.onCancel(); return; }
    if (over === null) {
      o.onCancel();
      flyTo(null);
      return;
    }
    const landing = o.onDrop(over);
    // Wait for the board to draw the new layout (two frames), then fly into it.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = landing();
      flyTo(el ? el.getBoundingClientRect() : null);
    }));
  };

  const onCancelEv = (): void => {
    if (done) return;
    finish();
    o.onCancel();
    flyTo(null);
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation();
    onCancelEv();
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancelEv);
  window.addEventListener('keydown', onKey, true);
}
