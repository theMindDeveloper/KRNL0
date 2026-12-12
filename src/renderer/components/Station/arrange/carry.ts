// Carrying a window down from the bar above into the Station while arranging
// (Decision 73). One pointer gesture for mouse, touch and pen. Imperative on
// purpose (split-layout NF4, NF7): the held button only MOVES (translate, on
// the GPU), never changes its size or shape; the Station hears about a place
// only when the place under the pointer changes.
//
//   press ─(4 px)→ lift   (the button rises: a shadow, nothing scales)
//         → move   (it follows the pointer; the place under it is looked up
//                   in boxes measured when the carry began)
//         → let go on a place: the window appears there; the button fades out
//         → let go anywhere else, Escape: the button slides back home

import type { Target } from './boardGeometry';

export interface CarryOptions {
  event: PointerEvent;
  source: HTMLElement;
  /** The Station's area: target boxes are relative to its top left. */
  area: HTMLElement;
  targets: readonly Target[];
  pick: (targets: readonly Target[], x: number, y: number) => Target | null;
  onLift: () => void;
  onOver: (over: Target | null) => void;
  onDrop: (over: Target) => void;
  onCancel: () => void;
  /** A press that never moved 4 px: a click (show / hide, as always). */
  onClick?: () => void;
}

const reducedMotion = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

export function carryWindow(o: CarryOptions): void {
  const e = o.event;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const startX = e.clientX;
  const startY = e.clientY;
  const from = o.source.getBoundingClientRect();
  const areaBox = o.area.getBoundingClientRect();
  const reduce = reducedMotion();
  let ghost: HTMLElement | null = null;
  let over: Target | null = null;
  let px = startX;
  let py = startY;
  let raf = 0;
  let done = false;

  const lift = (): void => {
    ghost = o.source.cloneNode(true) as HTMLElement;
    ghost.classList.add('ar-ghost');
    ghost.removeAttribute('data-testid');
    Object.assign(ghost.style, {
      position: 'fixed', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`,
      margin: '0', transform: 'translate3d(0,0,0)', pointerEvents: 'none', zIndex: '6000',
    });
    document.body.appendChild(ghost);
    document.body.classList.add('ar-carrying');
    o.source.classList.add('is-carried');
    o.onLift();
  };

  const frame = (): void => {
    raf = 0;
    if (!ghost) return;
    ghost.style.transform = `translate3d(${px - startX}px, ${py - startY}px, 0)`;
    const inArea = px >= areaBox.left && px <= areaBox.right && py >= areaBox.top && py <= areaBox.bottom;
    const next = inArea ? o.pick(o.targets, px - areaBox.left, py - areaBox.top) : null;
    if ((next?.key ?? '') !== (over?.key ?? '')) {
      over = next;
      ghost.classList.toggle('is-over', over !== null);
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
    document.body.classList.remove('ar-carrying');
  };

  const fadeOut = (g: HTMLElement): void => {
    if (reduce) { g.remove(); return; }
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out' }).onfinish = () => g.remove();
  };

  /** Back home: the same size all the way, only moved. */
  const slideHome = (g: HTMLElement): void => {
    o.source.classList.remove('is-carried');
    if (reduce) { g.remove(); return; }
    const now = g.style.transform;
    g.style.transform = 'translate3d(0,0,0)';
    g.animate([{ transform: now }, { transform: 'translate3d(0,0,0)' }], { duration: 320, easing: EASE_OUT }).onfinish = () => g.remove();
  };

  const onUp = (): void => {
    if (done) return;
    finish();
    const g = ghost;
    if (!g) { o.onClick?.(); return; }
    o.source.classList.remove('is-carried');
    if (over) { o.onDrop(over); fadeOut(g); return; }
    o.onCancel();
    slideHome(g);
  };

  const onCancelEv = (): void => {
    if (done) return;
    finish();
    o.onCancel();
    if (ghost) slideHome(ghost);
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key !== 'Escape' || !ghost) return;
    ev.preventDefault();
    ev.stopPropagation();
    onCancelEv();
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancelEv);
  window.addEventListener('keydown', onKey, true);
}
