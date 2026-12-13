// Carrying a window while arranging (Decision 79): from its button in the bar
// above, or its card on the board. One pointer gesture for mouse, touch and pen.
//
//   press ─(4 px)→ lift: a circle in the window's colour, its icon inside,
//                   pops up under the pointer
//         → move: it is moved in the same event as the pointer (no easing, no
//           frame of delay); the place under it is looked up once a frame
//         → let go on a place: the circle sinks into it (the place fills
//           with its colour, ArrangeLayer)
//         → let go anywhere else, Escape: the circle shrinks away; nothing changes
//
// The circle is built fresh (never a clone of the button: the button's own
// transitions would make it trail the pointer). Its position is `transform`;
// the pop and sink use `scale` on the inner disc, so they never fight.

import type { DropTarget } from './boardGeometry';

export interface CarryOptions {
  event: PointerEvent;
  source: HTMLElement;
  /** The Station's area: the look-up gets coordinates relative to its top left. */
  area: HTMLElement;
  label: string;
  /** Which window (its colour comes from the theme, styles/arrange.css). */
  window: string;
  /** The window's icon, copied into the circle. */
  icon: Element | null;
  pick: (x: number, y: number, inArea: boolean) => DropTarget | null;
  onLift: () => void;
  onOver: (over: DropTarget | null) => void;
  /** Let go on a place; (x, y) in the Station's coordinates. */
  onDrop: (over: DropTarget, x: number, y: number) => void;
  onCancel: () => void;
  /** A press that never moved 4 px: a click. */
  onClick?: (() => void) | undefined;
}

const reduced = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function carryWindow(o: CarryOptions): void {
  const e = o.event;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const startX = e.clientX;
  const startY = e.clientY;
  const areaBox = o.area.getBoundingClientRect();
  let ghost: HTMLElement | null = null;
  let over: DropTarget | null = null;
  let px = startX;
  let py = startY;
  let raf = 0;
  let done = false;

  const place = (): void => {
    if (ghost) ghost.style.transform = `translate3d(${px - 23}px, ${py - 23}px, 0)`;
  };

  const lift = (): void => {
    ghost = document.createElement('div');
    ghost.className = 'ar-ghost';
    ghost.setAttribute('data-window', o.window);
    ghost.setAttribute('aria-hidden', 'true');
    const disc = document.createElement('div');
    disc.className = 'ar-ghost__disc';
    if (o.icon) disc.appendChild(o.icon.cloneNode(true));
    else disc.textContent = o.label.slice(0, 1);
    ghost.appendChild(disc);
    document.body.appendChild(ghost);
    place();
    if (typeof disc.animate === 'function' && !reduced()) {
      disc.animate([{ scale: '0.4', opacity: 0 }, { scale: '1.12', opacity: 1, offset: 0.6 }, { scale: '1', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
    document.body.classList.add('ar-carrying');
    o.source.classList.add('is-carried');
    o.onLift();
  };

  const look = (): void => {
    raf = 0;
    const inArea = px >= areaBox.left && px <= areaBox.right && py >= areaBox.top && py <= areaBox.bottom;
    const next = o.pick(px - areaBox.left, py - areaBox.top, inArea);
    if (next !== over) {
      over = next;
      ghost?.classList.toggle('is-over', !!over?.next);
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
    place();
    if (!raf) raf = requestAnimationFrame(look);
  };

  const finish = (): void => {
    done = true;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancelEv);
    window.removeEventListener('keydown', onKey, true);
    cancelAnimationFrame(raf);
    document.body.classList.remove('ar-carrying');
    o.source.classList.remove('is-carried');
  };

  /** Landed: the circle sinks into the place. Missed: it shrinks away. */
  const dropGhost = (landed: boolean): void => {
    const g = ghost;
    const disc = g?.firstElementChild as HTMLElement | null;
    if (!g) return;
    if (!disc || typeof disc.animate !== 'function' || reduced()) { g.remove(); return; }
    const frames = landed
      ? [{ scale: '1', opacity: 1 }, { scale: '1.35', opacity: 0.9, offset: 0.35 }, { scale: '0.2', opacity: 0 }]
      : [{ scale: '1', opacity: 1 }, { scale: '0.3', opacity: 0 }];
    disc.animate(frames, { duration: landed ? 260 : 180, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }).onfinish = () => g.remove();
  };

  const onUp = (): void => {
    if (done) return;
    if (ghost) look();
    finish();
    if (!ghost) { o.onClick?.(); return; }
    const ok = !!over?.next;
    if (over && ok) o.onDrop(over, px - areaBox.left, py - areaBox.top);
    else o.onCancel();
    dropGhost(ok);
  };

  const onCancelEv = (): void => {
    if (done) return;
    finish();
    o.onCancel();
    dropGhost(false);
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
