// Swapping two windows by carrying one onto the other (Station panels and
// canvas mothers share this).
//
// Press the grip and move: the window lifts off its slot and you hold it. It
// rises a little (a big one draws in to a size you can carry) and casts a soft
// shadow, and its slot stays behind as an empty well. The window under the
// pointer lights up with "Swap here" and the held one draws in a touch, ready
// to drop. Let go on it: the two trade places at once, the held window settling
// into its new slot while the other glides into the one you emptied. Let go
// anywhere else (or press Esc) and it settles back.
//
// Owner, 2026-12-12: "laggy, not snappy" and "just like an image being
// dragged". Letting go used to block the page for about 200 ms before anything
// moved (a copy of the other window was built, the held copy was moved into the
// zoomed canvas, and the board was saved, all before the first frame). Now
// letting go only swaps the board: the canvas glides the other windows by
// itself, the held copy (fixed above the page, never re-parented) flies to the
// window's new place, measured on the next frame, and the save waits until the
// windows have landed. The held window is a plain copy with its own shape and a
// lift shadow, no square backing.
//
// While you carry, the windows underneath are left alone: a clear shield takes
// the pointer, and the highlight is drawn above the page. Before, the window you
// pointed at answered the pointer (its chart read-outs re-rendered on every
// move) and was repainted to light up, which dropped frames.
//
// Free canvas, owner 2026-12-13: "put it under another node, not only on the
// right or on the left of it or swap with it", and "drop it actually beneath
// the node that I want to put it beneath ... that also goes for on top of it".
// Over a window: a band along its left or right side puts the held window
// beside its column, its middle swaps. In the empty space under a window (as
// wide as it, below its real bottom: Health is taller than the rest) the held
// window goes under it; in the space above it, above it. The place it would
// take is outlined at the held window's own size with "Put under" (and so on);
// letting go docks it (boardStore.dockMother), and the cards in its new way
// move aside in the same undo step.
//
// Motion is transform / opacity on the copy only (it lives in <body>, outside
// every window); with prefers-reduced-motion the swap just happens.

import { useBoardStore } from '../../../store/boardStore';
import { saveBoard } from '../../../store/eventLog';
import { changeSplit, changeFits } from '../../../store/splitLayout';
import { dropAt, zoneOf, type Drop, type Rect } from '../../Station/dropZones';
import { previewEl, showPreview } from '../../Station/dropPreview';
import { startWindowCarry } from '../../Station/arrange/ArrangeLayer';
import { holdToDraw } from '../CalendarNode/holdToDraw';
import { isWindow, moveBeside, moveToEdge, swapWindows, type LayoutWindow, type Side } from '../../../../shared/splitLayout';

/** Kept for code that still recognises the old native drag payload. */
export const MOTHER_DRAG_MIME = 'application/x-krnl0-mother';

const PICKUP_PX = 4;          // movement before a press becomes a pick-up
const HOLD_MAX_W = 520;       // a held window is at most this wide on screen
const LIFT = 1.03;            // a small window rises this much as you take it
const OVER = 0.94;            // over a window it can swap with, it draws in this much
const SIZE_MS = 70;           // how quickly the held window reaches its size (time constant)
const FLY_MS = 220;           // the landing: starts at full speed, settles softly
const FADE_MS = 90;
const SETTLE = 'cubic-bezier(0.23, 1, 0.32, 1)';
// The held window only moves and scales (owner, 2026-12-08: "lag or stutter
// when you point it at other windows"). Any rotation changed on every frame,
// a 3D tilt or a 2D lean, made Chromium re-decide every GPU layer of the page
// each frame (measured in a 5 s drag: 4.1-4.4 s of layer work with it,
// 0.8 s without); a move and a scale are done by the GPU alone.

interface Box { left: number; top: number; width: number; height: number }

const esc = (v: string): string =>
  (typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(v) : v.replace(/["\\]/g, '\\$&'));
function frameOf(nodeId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.mother-frame[data-tour="${esc(nodeId)}"]`);
}
const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
};
const reducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const canAnimate = (el: HTMLElement): boolean => typeof el.animate === 'function' && !reducedMotion();
const nextFrame = (fn: () => void): void => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => fn());
  else setTimeout(fn, 16);
};

// ── drop-target marks ──────────────────────────────────────────────────────
let currentTarget: HTMLElement | null = null;
/** Free canvas: which band of the target the pointer is in (null: its middle, a swap). */
let currentSide: Side | null = null;

const SWAP_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4L3 8l4 4"/><path d="M3 8h13"/><path d="M17 20l4-4-4-4"/><path d="M21 16H8"/></svg>';

/** An arrow pointing where the held window goes (down: under). */
const DOCK_ARROW: Record<Side, string> = {
  bottom: 'M12 4v15M6 13l6 6 6-6',
  top: 'M12 20V5M6 11l6-6 6 6',
  left: 'M20 12H5M11 6l-6 6 6 6',
  right: 'M4 12h15M13 6l6 6-6 6',
};
const dockIcon = (side: Side): string =>
  `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${DOCK_ARROW[side]}"/></svg>`;
export const DOCK_LABEL: Record<Side, string> = { bottom: 'Put under', top: 'Put above', left: 'Put on the left', right: 'Put on the right' };

/** The part of `b` a window dropped on `side` of it is shown in (the whole of it for a swap). */
function partOf(b: Box, side: Side | null): Box {
  if (side === 'left') return { ...b, width: b.width / 2 };
  if (side === 'right') return { ...b, left: b.left + b.width / 2, width: b.width / 2 };
  return b;
}

/** Space (screen px, at least) under and above a window that means "under it" / "above it". */
export const BENEATH_MIN_PX = 140;
/** The Free canvas's gap between windows (motherLayout MOTHER_GAP), in flow px. */
const COLUMN_GAP = 20;

interface Spot { el: HTMLElement; box: Box; k: number }

/**
 * The empty space just under or above a window, where letting go stacks the
 * held window there (`held`: its own size in flow px). Null: none here.
 */
export function beneathAt(spots: readonly Spot[], held: { width: number; height: number }, x: number, y: number): { spot: Spot; side: 'top' | 'bottom'; place: Box } | null {
  let best: { spot: Spot; side: 'top' | 'bottom'; place: Box } | null = null;
  let bestD = Infinity;
  for (const s of spots) {
    const b = s.box;
    if (x < b.left || x > b.left + b.width) continue;
    const reach = Math.max(BENEATH_MIN_PX, held.height * s.k * 0.6);
    const below = y - (b.top + b.height);
    const above = b.top - y;
    const w = held.width * s.k;
    const h = held.height * s.k;
    const gap = COLUMN_GAP * s.k;
    if (below > 0 && below <= reach && below < bestD) {
      bestD = below;
      best = { spot: s, side: 'bottom', place: { left: b.left, top: b.top + b.height + gap, width: w, height: h } };
    }
    if (above > 0 && above <= reach && above < bestD) {
      bestD = above;
      best = { spot: s, side: 'top', place: { left: b.left, top: b.top - gap - h, width: w, height: h } };
    }
  }
  return best;
}

/** The highlight over the target window: a ring in its corner shape and the
 *  "Swap here" pill (or, on a band of it, the half the held window goes to and
 *  "Put under" and so on), drawn in <body> so the window itself is never
 *  repainted. The pill keeps its size at any canvas zoom. */
let markEl: HTMLElement | null = null;
let pillEl: HTMLElement | null = null;

function clearMark(): void {
  markEl?.remove();
  pillEl?.remove();
  markEl = null;
  pillEl = null;
}

function drawMark(el: HTMLElement, side: Side | null = null, place: Box | null = null): void {
  clearMark();
  const whole = boxOf(el);
  const box = place ?? partOf(whole, side);
  const mark = document.createElement('div');
  mark.className = 'krnl-swap-mark';
  Object.assign(mark.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  // The ring is drawn at the window's own size and scaled like it, so its
  // corners match at any zoom.
  const ring = document.createElement('span');
  ring.className = 'krnl-swap-mark__ring';
  const fullW = el.offsetWidth || whole.width;
  const k = whole.width / (fullW || 1) || 1;
  const w = place ? place.width / k : side === 'left' || side === 'right' ? fullW / 2 : fullW;
  const h = place ? place.height / k : (el.offsetHeight || whole.height / k);
  Object.assign(ring.style, { width: `${w}px`, height: `${h}px`, transform: `scale(${k})` });
  mark.appendChild(ring);
  const label = document.createElement('span');
  label.className = 'krnl-swap-label';
  label.innerHTML = side ? dockIcon(side) : SWAP_ICON; // a fixed drawing, no outside text
  label.appendChild(document.createTextNode(side ? DOCK_LABEL[side] : 'Swap here'));
  if (side) mark.dataset.side = side;
  // The pill sits above the held window, in the middle of the part of the
  // target that is on screen.
  const midX = (Math.max(0, box.left) + Math.min(window.innerWidth || box.left + box.width, box.left + box.width)) / 2;
  const midY = (Math.max(0, box.top) + Math.min(window.innerHeight || box.top + box.height, box.top + box.height)) / 2;
  Object.assign(label.style, { left: `${midX}px`, top: `${midY}px` });
  document.body.append(mark, label);
  markEl = mark;
  pillEl = label;
}

/** The attribute is for code and tests; nothing is styled from it. */
function unmark(el: HTMLElement | null): void {
  if (!el) return;
  delete el.dataset.dropTarget;
  clearMark();
}

/** The held window is over this window (on a band of it: `side`). */
export function markDropTarget(el: HTMLElement, side: Side | null = null, place: Box | null = null): void {
  if (el.dataset.motherDragging === 'true') return; // its own slot
  if (currentTarget === el && currentSide === side) return;
  if (currentTarget !== el) unmark(currentTarget);
  currentTarget = el;
  currentSide = side;
  el.dataset.dropTarget = side ?? 'true';
  drawMark(el, side, place);
}

/** Left this window (ignores moves onto its own children). */
export function leaveDropTarget(el: HTMLElement, related: EventTarget | null): void {
  if (related instanceof Node && el.contains(related)) return;
  if (currentTarget === el) { unmark(el); currentTarget = null; currentSide = null; }
}

/** Clear every mark. */
export function endMotherDrag(): void {
  unmark(currentTarget);
  currentTarget = null;
  currentSide = null;
  document.querySelectorAll<HTMLElement>('.mother-frame[data-mother-dragging]').forEach((f) => { delete f.dataset.motherDragging; });
  document.querySelectorAll<HTMLElement>('.mother-frame[data-drop-target]').forEach((f) => unmark(f));
  delete document.body.dataset.motherDrag;
}

// ── the held window ────────────────────────────────────────────────────────
/** A copy of the window, drawn in `box` (its content scaled to fit), with a
 *  lift shadow under it in the window's own corner shape (chassis.css). No
 *  backing and no clip of its own: the copy keeps the window's shape. */
function ghostOf(frame: HTMLElement, box: Box, z: number): HTMLElement {
  const w = frame.offsetWidth || 1;
  const h = frame.offsetHeight || 1;
  const ghost = document.createElement('div');
  ghost.className = 'krnl-swap-ghost';
  ghost.dataset.w = String(w);
  ghost.dataset.h = String(h);
  Object.assign(ghost.style, {
    position: 'fixed', zIndex: String(z), pointerEvents: 'none', margin: '0', willChange: 'transform',
  } satisfies Partial<CSSStyleDeclaration>);
  const lift = document.createElement('div');
  lift.className = 'krnl-swap-ghost__lift';
  ghost.appendChild(lift);
  const clone = frame.cloneNode(true) as HTMLElement;
  clone.removeAttribute('data-tour');
  clone.removeAttribute('data-mother-dragging');
  clone.removeAttribute('data-drop-target');
  clone.classList.add('krnl-swap-ghost__win');
  Object.assign(clone.style, {
    position: 'absolute', left: '0', top: '0', width: `${w}px`, height: `${h}px`, margin: '0', opacity: '1', visibility: 'visible', transformOrigin: 'top left',
  } satisfies Partial<CSSStyleDeclaration>);
  ghost.appendChild(clone);
  setBox(ghost, box);
  return ghost;
}

function setBox(ghost: HTMLElement, box: Box): void {
  Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  const clone = ghost.querySelector<HTMLElement>(':scope > .krnl-swap-ghost__win');
  const w = Number(ghost.dataset.w) || 1;
  const h = Number(ghost.dataset.h) || 1;
  if (clone) clone.style.transform = `scale(${box.width / w}, ${box.height / h})`;
}

const liftOf = (ghost: HTMLElement): HTMLElement | null => ghost.querySelector<HTMLElement>(':scope > .krnl-swap-ghost__lift');

/** Fly the held picture (drawn at `base`, now moved by its transform) into `to`:
 *  one ease-out move that starts at full speed from where you let go, keeping
 *  its proportions; its shadow sinks as it lands. */
function settle(ghost: HTMLElement, base: Box, to: Box): Animation {
  const k = Math.min(to.width / base.width, to.height / base.height);
  const tx = to.left + (to.width - base.width * k) / 2 - base.left;
  const ty = to.top + (to.height - base.height * k) / 2 - base.top;
  const lift = liftOf(ghost);
  if (lift) lift.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FLY_MS, easing: SETTLE, fill: 'forwards' });
  return ghost.animate(
    [{ transform: ghost.style.transform || 'none' }, { transform: `translate(${tx}px, ${ty}px) scale(${k})` }],
    { duration: FLY_MS, easing: SETTLE, fill: 'forwards' },
  );
}

/** The picture goes; the real window is already drawn under it. */
function fadeAway(ghost: HTMLElement): void {
  if (!canAnimate(ghost)) { ghost.remove(); return; }
  const out = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' });
  out.onfinish = () => ghost.remove();
  setTimeout(() => ghost.remove(), FADE_MS + 200);
}

/** My layout: real windows drawn in their new places, the pictures fade over them. */
function land(frames: HTMLElement[], ghosts: HTMLElement[]): void {
  for (const f of frames) { f.style.opacity = ''; f.style.visibility = ''; }
  for (const g of ghosts) fadeAway(g);
}

function swapInStore(a: string, b: string, inSplit = false): void {
  // Decision 70 — in My layout the split tree swaps the two windows' places and sizes.
  if (inSplit) {
    const nodes = useBoardStore.getState().board?.nodes ?? [];
    const ka = nodes.find((n) => n.id === a)?.kind;
    const kb = nodes.find((n) => n.id === b)?.kind;
    if (isWindow(ka) && isWindow(kb)) { changeSplit((l) => swapWindows(l, ka, kb)); return; }
  }
  useBoardStore.getState().swapMotherSlots(a, b);
}

/** The board is saved once the windows have landed: sending it to the main
 *  process on the frame you let go made that frame wait (it carries the whole board). */
function saveSoon(): void {
  setTimeout(() => {
    const board = useBoardStore.getState().board;
    if (board) void saveBoard(board);
  }, FLY_MS + 120);
}

// ── holding a window ───────────────────────────────────────────────────────
let holding = false;

/**
 * Press on a window's grip. Nothing happens until the pointer moves a few
 * pixels (a plain click stays a click); then the window is picked up.
 */
export function beginHold(e: React.PointerEvent, nodeId: string): void {
  holdWindow(e, nodeId);
}

/** The canvas in My layout is no node: it is carried by its cell (owner,
 *  2026-12-08: the canvas had no grip, so it could not change places). */
export function beginCanvasHold(e: React.PointerEvent): void {
  holdWindow(e, '');
}

function holdWindow(e: React.PointerEvent, nodeId: string): void {
  if (e.button !== 0 || holding) return;
  // My layout: one way of moving a window everywhere (owner, 2026-12-11), the
  // carry of Arrange as a quick move: the circle with its icon, the two rows,
  // the gap that parts; no halves, no swap, no zones that flip.
  const pressed = e.currentTarget as HTMLElement | null;
  const inSplit = (typeof pressed?.closest === 'function' ? pressed.closest<HTMLElement>('[data-split-window]')?.dataset.splitWindow : undefined)
    ?? (nodeId ? frameOf(nodeId)?.closest<HTMLElement>('[data-split-window]')?.dataset.splitWindow : undefined);
  if (isWindow(inSplit) && document.querySelector('[data-split-area]')) {
    startWindowCarry(e as React.PointerEvent<HTMLElement>, inSplit);
    return;
  }
  // A finger on the Free canvas (owner, 2026-12-14): the grip is picked up
  // after a hold (Decision 68); a finger that moves at once pans the canvas.
  if (e.pointerType === 'touch' && typeof pressed?.closest === 'function' && pressed.closest('.react-flow__viewport')) {
    holdToDraw({ pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY }, (at) => carryWindow(nodeId, at.clientX, at.clientY));
    return;
  }
  e.preventDefault();
  e.stopPropagation(); // the canvas must not start a pan
  carryWindow(nodeId, e.clientX, e.clientY);
}

/** Pressed (or held, by a finger) on a window's grip at (startX, startY): it is carried once the pointer moves. */
function carryWindow(nodeId: string, startX: number, startY: number): void {
  if (holding) return;
  let picked = false;
  let px = startX;
  let py = startY;

  // set at pick-up
  let source: HTMLElement | null = null;
  let ghost: HTMLElement | null = null;
  let origin: Box | null = null;
  let gx = 0; let gy = 0;           // grab point inside the window
  let s = 1; let sTarget = 1;       // hold scale
  let raf = 0;
  let lastT = 0;
  let prevCursor = '';
  // Decision 70 — in My layout: the window rectangles (measured once, at pick-up),
  // the drop under the pointer, and its see-through preview.
  let split: { area: Rect; windows: Array<{ window: LayoutWindow; rect: Rect }>; carried: LayoutWindow } | null = null;
  let drop: Drop | null = null;
  let preview: HTMLElement | null = null;
  let shield: HTMLElement | null = null;
  // Free canvas: the window under the pointer and its box (read when it is reached).
  let overFrame: HTMLElement | null = null;
  let overBox: Box | null = null;
  // Free canvas: every other window's box and zoom (read once, at pick-up) and
  // the held window's own size, for the space under and above each one.
  let spots: Spot[] = [];
  let heldSize = { width: 0, height: 0 };

  // The held window follows the pointer exactly; its size eases (by time, so
  // it feels the same on a 60 Hz and a 240 Hz screen): up as you lift it, in a
  // touch over a window it can swap with.
  const frameLoop = (t: number): void => {
    if (!ghost) return;
    const dt = lastT ? Math.min(50, t - lastT) : 16;
    lastT = t;
    const want = currentTarget ? sTarget * OVER : sTarget;
    s += (want - s) * (1 - Math.exp(-dt / SIZE_MS));
    if (Math.abs(want - s) < 0.0005) s = want;
    const dx = px - startX;
    const dy = py - startY;
    ghost.style.transform =
      `translate(${dx}px, ${dy}px) scale(${s})`;
    raf = requestAnimationFrame(frameLoop);
  };

  const pickUp = (): void => {
    source = nodeId ? frameOf(nodeId) : document.querySelector<HTMLElement>('[data-split-window="canvas"]');
    if (!source) return;
    picked = true;
    holding = true;
    origin = boxOf(source);
    if (source.closest('.react-flow__viewport')) {
      heldSize = { width: source.offsetWidth || origin.width, height: source.offsetHeight || origin.height };
      spots = [];
      document.querySelectorAll<HTMLElement>('.react-flow__viewport .mother-frame[data-tour]').forEach((el) => {
        if (el === source) return;
        const box = boxOf(el);
        if (box.width > 0 && box.height > 0) spots.push({ el, box, k: box.width / (el.offsetWidth || box.width) || 1 });
      });
    }
    // My layout's rectangles are read now too, before anything is written.
    const areaEl = source.closest<HTMLElement>('[data-split-area]');
    const carried = source.closest<HTMLElement>('[data-split-window]')?.dataset.splitWindow;
    if (areaEl && isWindow(carried)) {
      const windows: Array<{ window: LayoutWindow; rect: Rect }> = [];
      areaEl.querySelectorAll<HTMLElement>('[data-split-window]').forEach((el) => {
        const w = el.dataset.splitWindow;
        if (isWindow(w)) windows.push({ window: w, rect: boxOf(el) });
      });
      split = { area: boxOf(areaEl), windows, carried };
    }
    gx = startX - origin.left;
    gy = startY - origin.top;
    sTarget = Math.min(LIFT, Math.max(0.35, HOLD_MAX_W / origin.width));
    // Windows under the pointer get no hover while you carry one.
    shield = document.createElement('div');
    shield.className = 'krnl-carry-shield';
    document.body.appendChild(shield);
    ghost = ghostOf(source, origin, 9001);
    ghost.style.transformOrigin = `${gx}px ${gy}px`; // grows and shrinks around your hand
    document.body.appendChild(ghost);
    const lift = liftOf(ghost);
    if (lift && canAnimate(lift)) lift.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: SETTLE });
    source.dataset.motherDragging = 'true';
    document.body.dataset.motherDrag = 'true';
    prevCursor = document.body.style.cursor;
    document.body.style.cursor = 'grabbing';
    if (reducedMotion()) s = sTarget;
    raf = requestAnimationFrame(frameLoop);
    if (split) {
      preview = previewEl();
      document.body.appendChild(preview);
    }
  };

  const hitTest = (): void => {
    if (split) {
      drop = dropAt(split.area, split.windows, split.carried, px, py);
      // A place that would squeeze windows under their minimum is not offered
      // (owner, 2026-12-11: "enforce"): no preview, and letting go there puts it back.
      if (drop) {
        const d = drop;
        const carried = split.carried;
        if (!changeFits((l) => (d.kind === 'swap' ? swapWindows(l, carried, d.target) : d.kind === 'edge' ? moveToEdge(l, carried, d.side) : moveBeside(l, carried, d.target, d.side)))) drop = null;
      }
      showPreview(preview, drop);
      return;
    }
    // What is under the pointer, looking through the shield.
    const under = typeof document.elementsFromPoint === 'function'
      ? document.elementsFromPoint(px, py).find((el) => el !== shield)
      : document.elementFromPoint(px, py);
    const frame = under?.closest<HTMLElement>('.mother-frame[data-tour]') ?? null;
    if (frame && frame !== source) {
      // Its box is read once when the pointer reaches it, not on every move.
      if (frame !== overFrame) { overFrame = frame; overBox = boxOf(frame); }
      const r = overBox!;
      // Only the Free canvas has columns; elsewhere a window can only swap.
      const inBox = frame.closest('.react-flow__viewport') !== null && r.width > 0 && r.height > 0 && px >= r.left && px <= r.left + r.width && py >= r.top && py <= r.top + r.height;
      // Inside a window only its sides mean "beside"; under and above are outside it.
      const zone = inBox ? zoneOf(r, px, py) : null;
      markDropTarget(frame, zone === 'left' || zone === 'right' ? zone : null);
      return;
    }
    overFrame = null;
    const spot = frame === source ? null : beneathAt(spots, heldSize, px, py);
    if (spot) markDropTarget(spot.spot.el, spot.side, spot.place);
    else if (currentTarget) { unmark(currentTarget); currentTarget = null; currentSide = null; }
  };

  function cleanup(): void {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey, true);
    cancelAnimationFrame(raf);
    if (picked) document.body.style.cursor = prevCursor;
    holding = false;
    preview?.remove();
    preview = null;
    shield?.remove();
    shield = null;
  }

  /** My layout: let go on a drop (beside, along the edge, swap), or nowhere (back). */
  function releaseSplit(d: Drop | null): void {
    if (!d || !split) { release(null); return; }
    const carried = split.carried;
    if (d.kind === 'swap') {
      const target = useBoardStore.getState().board?.nodes.find((n) => n.isMother && n.kind === d.target);
      if (target && nodeId) { release(target.id); return; } // the swap flight, as before
      // The canvas is no node: just change places.
      cleanup();
      endMotherDrag();
      changeSplit((l) => swapWindows(l, carried, d.target));
      if (source && ghost) land([source], [ghost]);
      return;
    }
    cleanup();
    endMotherDrag();
    changeSplit((l) => (d.kind === 'edge' ? moveToEdge(l, carried, d.side) : moveBeside(l, carried, d.target, d.side)));
    // The window is drawn in its new place; the picture fades away over it.
    if (source && ghost) land([source], [ghost]);
  }

  function release(targetId: string | null, side: Side | null = null): void {
    cleanup();
    if (!picked || !ghost || !source || !origin) return;
    const held = ghost;
    const src = source;
    const from0 = origin;
    // Where the held window is now, written so the flight can start from it
    // (origin at the corner; nothing moves on screen).
    const dx = px - startX;
    const dy = py - startY;
    held.style.transformOrigin = '0 0';
    held.style.transform = `translate(${dx + gx * (1 - s)}px, ${dy + gy * (1 - s)}px) scale(${s})`;

    const other = targetId ? frameOf(targetId) : null;
    const otherBox = other ? boxOf(other) : null; // read before anything is written
    const onCanvas = src.closest('.react-flow__viewport') !== null;
    const wrap = onCanvas ? src.closest<HTMLElement>('.react-flow__node') : null;
    const still = !canAnimate(held);

    // The real window stays hidden until the picture has landed on it.
    src.style.visibility = 'hidden';
    endMotherDrag();

    const show = (): void => {
      src.style.visibility = '';
      if (wrap) nextFrame(() => nextFrame(() => { wrap.style.transition = ''; }));
    };

    if (!targetId || !other) {
      // Back to its own slot (it never moved).
      if (still) { show(); held.remove(); return; }
      let done = false;
      const finish = (): void => { if (done) return; done = true; show(); held.remove(); };
      settle(held, from0, from0).finished.then(finish, finish);
      setTimeout(finish, FLY_MS + 200); // never leave a window hidden
      return;
    }

    // The swap: the board changes now; the canvas glides every window that
    // moves by itself (reactflow-theme.css), except the held one, which jumps
    // to its new slot unseen while its picture flies there.
    if (wrap) wrap.style.transition = 'none';
    const wrapBefore = wrap?.style.transform ?? '';
    if (side) useBoardStore.getState().dockMother(nodeId, targetId, side);
    else swapInStore(nodeId, targetId, split !== null);
    saveSoon();
    if (still) { show(); held.remove(); return; }

    let landed = false;
    let tries = 0;
    const finish = (exact: boolean): void => {
      if (landed) return;
      landed = true;
      show();
      if (exact) held.remove(); else fadeAway(held);
    };
    // The window's new place, once the canvas has drawn the swap (within a
    // frame or two): a slot of the same size gets the picture exactly; another
    // size (a Station panel) fades the picture over the real window.
    const fly = (): void => {
      const moved = wrap ? wrap.style.transform !== wrapBefore : true;
      if (!moved && tries++ < 3) { nextFrame(fly); return; }
      // A dock that changed nothing settles back into its own place.
      const to = moved ? boxOf(src) : side ? from0 : (otherBox ?? from0);
      const exact = Math.abs(to.width - from0.width) < 1.5 && Math.abs(to.height - from0.height) < 1.5;
      settle(held, from0, to).finished.then(() => finish(exact), () => finish(exact));
      setTimeout(() => finish(exact), FLY_MS + 200);
    };
    nextFrame(fly);
  }

  function onMove(ev: PointerEvent): void {
    px = ev.clientX; py = ev.clientY;
    if (!picked) {
      if (Math.hypot(px - startX, py - startY) < PICKUP_PX) return;
      pickUp();
      if (!picked) { cleanup(); return; }
    }
    hitTest();
  }
  function onUp(): void {
    if (!picked) { cleanup(); return; }
    if (split) { releaseSplit(drop); return; }
    release(nodeId ? currentTarget?.dataset.tour ?? null : null, nodeId ? currentSide : null);
  }
  function onCancel(): void { release(null); }
  function onKey(ev: KeyboardEvent): void {
    if (ev.key !== 'Escape' || !picked) return;
    ev.preventDefault();
    ev.stopPropagation();
    release(null);
  }

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', onKey, true);
}
