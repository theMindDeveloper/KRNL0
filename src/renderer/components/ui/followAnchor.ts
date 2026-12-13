// A popup stays with what it was opened on (owner, 2026-12-13: "when you right
// click something ... and you zoom in and out in the canvas, it's still the
// same size and it does not track the element"; then "while you're zooming it
// just does not move ... after the zoom it snaps to where it should go";
// Decision 81, "Popups on the canvas").
//
// How: a popup opened on something on the Free canvas is moved by a transform
// written straight onto its own element, in the same moment React Flow's
// camera changes (utils/viewportBus `onViewportChange`), from arithmetic only:
// the followed point is kept in canvas units, so its screen spot is
//   canvas origin + camera offset + point x zoom
// with no layout read while zooming or panning, no React render, and no
// requestAnimationFrame loop. It is drawn at the canvas's zoom inside
// READABLE. The anchor is measured again only on events that can move it
// without the camera (a scroll, a resize, a drag, its own size), and nothing
// runs while no popup is open. A popup opened from a field inside such a popup
// (a time picker in a card) follows that popup the same way.
//
// React keeps owning left / top (and ui/keepInView may move them): a change
// there is read back (MutationObserver) and kept. Off the canvas (a Station
// cell, the top bar) nothing is followed: the popup stays exactly as it was.

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { onViewportChange } from '../../utils/viewportBus';

/**
 * How large a popup is drawn against the canvas zoom where it was opened:
 * exactly the zoom, never larger than its own size (1) and never smaller than
 * half (its 12 px text stays 6 px, still legible). From zoom 0.5 to 1 it keeps
 * the proportion it has to what it was opened on; only below 0.5 (down to the
 * canvas's 0.25 floor) is it larger than that, at most twice.
 */
export const READABLE = { min: 0.5, max: 1 } as const;
export const readableScale = (s: number): number => Math.min(READABLE.max, Math.max(READABLE.min, Number.isFinite(s) && s > 0 ? s : 1));

/** The element is on the zoomable Free canvas (not in a Station cell, not in the chrome). */
export function onCanvas(el: Element | null | undefined): boolean {
  return !!el && !!el.closest('.react-flow__viewport') && !el.closest('.station-cell');
}

/** How large the element is drawn on screen against its own layout size (the canvas zoom where it sits). */
export function screenScale(el: Element): number {
  if (el instanceof HTMLElement && el.offsetWidth > 0) {
    const s = el.getBoundingClientRect().width / el.offsetWidth;
    if (Number.isFinite(s) && s > 0) return s;
  }
  const vp = el.closest('.react-flow__viewport');
  if (vp) return readCamera(vp)?.zoom ?? 1;
  return 1;
}

// ── Frames: where a point is on screen ───────────────────────────────────────
// A frame maps its own units to the screen: screen = (x0, y0) + local x k.
// The canvas is one (local = canvas units, k = zoom); a following popup is
// another (local = its own layout pixels, k = the scale it is drawn at).

interface Mapping { x0: number; y0: number; k: number }
interface Frame {
  get(): Mapping;
  subscribe(fn: () => void): () => void;
  /** The element whose size or place moves this frame's contents (a popup), if any. */
  el: Element | null;
  /** Read the frame's own state back from the page (the canvas: its camera). */
  sync(): void;
}

const camera = { ox: 0, oy: 0, x: 0, y: 0, zoom: 1, vp: null as Element | null };
const cameraSubs = new Set<() => void>();
let busOff: (() => void) | null = null;

/** React Flow's camera, read from its viewport element: `translate(x px, y px) scale(z)`. */
function readCamera(vp: Element): { x: number; y: number; zoom: number } | null {
  const t = vp instanceof HTMLElement ? vp.style.transform : '';
  const m = /translate\(\s*(-?[\d.e+-]+)px\s*,\s*(-?[\d.e+-]+)px\s*\)\s*scale\(\s*([\d.e+-]+)\s*\)/.exec(t);
  if (m) return { x: Number(m[1]), y: Number(m[2]), zoom: Number(m[3]) };
  if (typeof DOMMatrixReadOnly !== 'undefined') {
    try {
      const d = new DOMMatrixReadOnly(getComputedStyle(vp).transform);
      if (d.a > 0) return { x: d.e, y: d.f, zoom: d.a };
    } catch { /* no transform */ }
  }
  return null;
}

const canvasFrame: Frame = {
  el: null,
  get: () => ({ x0: camera.ox + camera.x, y0: camera.oy + camera.y, k: camera.zoom }),
  sync() {
    const vp = camera.vp;
    if (!vp || !vp.isConnected) return;
    const c = readCamera(vp);
    if (c) { camera.x = c.x; camera.y = c.y; camera.zoom = c.zoom; }
    const host = vp.parentElement;
    if (host) { const r = host.getBoundingClientRect(); camera.ox = r.left; camera.oy = r.top; }
  },
  subscribe(fn) {
    cameraSubs.add(fn);
    if (!busOff) {
      busOff = onViewportChange((x, y, zoom) => {
        camera.x = x; camera.y = y; camera.zoom = zoom;
        for (const f of [...cameraSubs]) f();
      });
    }
    return () => {
      cameraSubs.delete(fn);
      if (cameraSubs.size === 0 && busOff) { busOff(); busOff = null; }
    };
  },
};

/**
 * The following popups, by element: each is the frame of what is opened from
 * inside it. The frame outlives one run of its follower (a card that re-lays
 * itself out restarts its follower), so what hangs in it stays subscribed.
 */
interface Hub extends Frame { run: { get(): Mapping } | null; last: Mapping; subs: Set<() => void> }
const followers = new WeakMap<Element, Hub>();
function hubOf(pop: Element): Hub {
  let h = followers.get(pop);
  if (!h) {
    const hub: Hub = {
      el: pop, run: null, last: { x0: 0, y0: 0, k: 1 }, subs: new Set(),
      get: () => (hub.run ? hub.run.get() : hub.last),
      subscribe: (fn) => { hub.subs.add(fn); return () => { hub.subs.delete(fn); }; },
      sync: () => undefined,
    };
    followers.set(pop, hub);
    h = hub;
  }
  return h;
}
const FOLLOWS = 'data-follows';

/** The popup that follows something, around `el` (a field inside a card that follows). */
function followerAround(el: Element): Element | null {
  const p = el.closest(`[${FOLLOWS}]`);
  return p && followers.has(p) ? p : null;
}

/** Something a popup can follow: on the Free canvas, or inside a popup that follows. */
export function followable(el: Element | null | undefined): boolean {
  return !!el && (onCanvas(el) || followerAround(el) !== null);
}

function frameOf(el: Element): Frame | null {
  const host = followerAround(el);
  if (host) return followers.get(host) ?? null;
  if (!onCanvas(el)) return null;
  const vp = el.closest('.react-flow__viewport');
  if (!vp) return null;
  camera.vp = vp;
  canvasFrame.sync();
  return canvasFrame;
}

// ── What a popup was opened on ───────────────────────────────────────────────

interface Press { el: Element; x: number; y: number; t: number; inPopup: boolean }
// The last press or right-click, and the last one on the canvas: a card opened
// from a menu item (Edit…, Due…) of a menu that follows something follows that
// same thing. A press in the chrome never hands on an old canvas press.
let last: Press | null = null;
let lastOnCanvas: Press | null = null;
function notePress(el: Element, x: number, y: number): void {
  last = { el, x, y, t: Date.now(), inPopup: followerAround(el) !== null };
  if (onCanvas(el)) lastOnCanvas = last;
}
function note(e: MouseEvent): void {
  if (e.target instanceof Element) notePress(e.target, e.clientX, e.clientY);
}
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', note, true);
  window.addEventListener('contextmenu', note, true);
}
/** Test hook. */
export function notePointer(el: Element, x: number, y: number): void {
  notePress(el, x, y);
}

export interface FollowTarget { el: Element; x: number; y: number }

const NEAR = 48;
const near = (p: Press, x: number, y: number): boolean => Math.abs(p.x - x) <= NEAR && Math.abs(p.y - y) <= NEAR;

/**
 * What the popup at (x, y) was opened on: the element of the last press or
 * right-click near that point, if it is on the canvas (or, for a card opened
 * from a menu item, the last press on the canvas near it). A popup opened from
 * a key (`anchorRect`) follows that key. `loose`: the last press on the
 * canvas in the last moments, wherever it was (a card opened beside a drag).
 */
export function findFollowTarget(x: number, y: number, anchorRect?: { left: number; right: number; top: number; bottom: number } | null, loose = false): FollowTarget | null {
  const now = Date.now();
  if (anchorRect) {
    if (!last || now - last.t > 2500 || !last.el.isConnected) return null;
    const key = last.el.closest('button, [role="button"]') ?? last.el;
    const r = key.getBoundingClientRect();
    if (Math.abs(r.left - anchorRect.left) > 2 || Math.abs(r.top - anchorRect.top) > 2) return null;
    return onCanvas(key) ? { el: key, x, y } : null;
  }
  if (last && now - last.t <= 2500 && last.el.isConnected && near(last, x, y) && onCanvas(last.el)) return { el: last.el, x: last.x, y: last.y };
  const c = lastOnCanvas;
  if (c && c.el.isConnected && onCanvas(c.el) && last && (last === c || last.inPopup)) {
    if (now - c.t <= 60_000 && near(c, x, y)) return { el: c.el, x: c.x, y: c.y };
    if (loose && now - c.t <= 2500) return { el: c.el, x, y };
  }
  return null;
}

// ── The transform ────────────────────────────────────────────────────────────

export interface FollowFrame {
  /** The followed point on screen now. */
  at: { x: number; y: number };
  /** The zoom where it is (the anchor's size on screen against its own). */
  scale: number;
  /** The popup's own layout box (before the transform). */
  box: { left: number; top: number; width: number; height: number };
  /** Where in the popup's box the followed point sits (its transform origin). */
  origin: { x: number; y: number };
  view: { width: number; height: number };
}

const M = 4;

/**
 * One axis: the drawn box starts at `nat`; it is moved back inside the window,
 * but never off the followed point (it may slide along it, never leave it). So
 * when the point itself leaves the window, the popup goes with it, and comes
 * back with it: it is never left stuck at an edge, unrelated.
 */
function tether(nat: number, size: number, p: number, room: number): number {
  const want = size > room - 2 * M ? M : Math.min(Math.max(nat, M), room - M - size);
  const lo = Math.min(nat, p - size);
  const hi = Math.max(nat, p);
  return Math.min(Math.max(want, lo), hi);
}

/** The transform that puts the popup's origin on the followed point, at a readable size. */
export function followTransform(f: FollowFrame): { tx: number; ty: number; k: number } {
  const k = readableScale(f.scale);
  const left = tether(f.at.x - f.origin.x * k, f.box.width * k, f.at.x, f.view.width);
  const top = tether(f.at.y - f.origin.y * k, f.box.height * k, f.at.y, f.view.height);
  // A point q of the box lands at box + origin + t + (q - origin) x k; q = 0 at (left, top).
  return { tx: left - f.box.left - f.origin.x * (1 - k), ty: top - f.box.top - f.origin.y * (1 - k), k };
}

// ── Following ────────────────────────────────────────────────────────────────

/**
 * Keep `pop` on `target` until stopped. `point` is the screen point (at open)
 * the popup hangs from; `onGone` runs if the target leaves. 'point': React
 * lays the popup out from that fixed point (a menu at the click, flipped at an
 * edge), and that layout is kept as it moves. 'box': React lays it out from
 * the target's live position (it re-measures on each render), so the popup's
 * spot in its own box is fixed at open.
 */
export function followAnchor(pop: HTMLElement, target: Element, point: { x: number; y: number }, onGone?: () => void, mode: 'point' | 'box' = 'point', hang?: Hang): () => void {
  const frame = frameOf(target);
  if (!frame) return () => undefined;

  // The followed point in the target's own units (fixed), and in the frame's
  // units (measured again only when the target can have moved).
  const r0 = target.getBoundingClientRect();
  const s0 = screenScale(target);
  const inTarget = hang
    ? { x: hang.at.x * (r0.width / s0), y: hang.at.y * (r0.height / s0) }
    : { x: (point.x - r0.left) / s0, y: (point.y - r0.top) / s0 };
  let local = { x: 0, y: 0 };
  let inner = 1;
  const measure = (): void => {
    frame.sync();
    const m = frame.get();
    const r = target.getBoundingClientRect();
    const s = screenScale(target);
    inner = s / m.k;
    local = { x: (r.left + inTarget.x * s - m.x0) / m.k, y: (r.top + inTarget.y * s - m.y0) / m.k };
  };
  measure();

  const readBox = () => ({ left: pop.offsetLeft, top: pop.offsetTop, width: pop.offsetWidth, height: pop.offsetHeight });
  let box = readBox();
  const fixedOrigin = hang ? hang.origin : { x: point.x - box.left, y: point.y - box.top };
  let origin = fixedOrigin;
  let placed = { left: pop.style.left, top: pop.style.top };
  const reread = (): void => {
    box = readBox();
    if (mode === 'point' && !hang) origin = { x: point.x - box.left, y: point.y - box.top };
    placed = { left: pop.style.left, top: pop.style.top };
  };

  let cur = { tx: 0, ty: 0, k: 1 };
  let prev = '';
  let stopped = false;
  // This popup is the frame of what opens from inside it.
  const hub = hubOf(pop);
  const run = { get: (): Mapping => ({ x0: box.left + cur.tx + origin.x * (1 - cur.k), y0: box.top + cur.ty + origin.y * (1 - cur.k), k: cur.k }) };
  hub.run = run;
  pop.setAttribute(FOLLOWS, '');
  const write = (): void => {
    if (stopped) return;
    if (!target.isConnected) { stop(); onGone?.(); return; }
    const m = frame.get();
    cur = followTransform({
      at: { x: m.x0 + local.x * m.k, y: m.y0 + local.y * m.k }, scale: m.k * inner,
      box, origin, view: { width: window.innerWidth, height: window.innerHeight },
    });
    const r1 = (v: number): number => Math.round(v * 10) / 10;
    const o = `${r1(origin.x)}px ${r1(origin.y)}px`;
    const t = `translate(${r1(cur.tx)}px, ${r1(cur.ty)}px) scale(${Math.round(cur.k * 1000) / 1000})`;
    if (o + t !== prev) {
      pop.style.transformOrigin = o;
      pop.style.transform = t;
      prev = o + t;
    }
    hub.last = run.get();
    for (const f of [...hub.subs]) f();
  };

  // The camera (or the popup this one hangs in) moved: same moment, no reads.
  const offFrame = frame.subscribe(write);

  // Things that move the target without the camera: measure again, once a frame at most.
  let pending = 0;
  const later = (): void => {
    if (pending || stopped) return;
    pending = requestAnimationFrame(() => { pending = 0; if (!stopped) { measure(); write(); } });
  };
  const onResize = (): void => { measure(); reread(); write(); };
  // A drag that started on the window the target is in (moving that window).
  const host = target.closest('.react-flow__node');
  let dragging = false;
  const onDown = (e: PointerEvent): void => { dragging = !!host && e.target instanceof Node && host.contains(e.target); };
  const onDrag = (e: PointerEvent): void => { if (dragging && e.buttons) later(); };
  window.addEventListener('resize', onResize);
  window.addEventListener('scroll', later, true);
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointermove', onDrag, true);
  const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { if (!stopped) { measure(); reread(); write(); } });
  sized?.observe(target);
  sized?.observe(pop);
  if (frame.el) sized?.observe(frame.el);
  // React (or keepInView) moved the popup's left / top: keep that layout.
  const moved = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => {
    if (stopped || (pop.style.left === placed.left && pop.style.top === placed.top)) return;
    reread();
    write();
  });
  moved?.observe(pop, { attributes: true, attributeFilter: ['style'] });
  // A target removed while nothing moves (deleted elsewhere) still closes it.
  const alive = window.setInterval(() => { if (!target.isConnected) write(); }, 400);

  write();

  function stop(): void {
    if (stopped) return;
    stopped = true;
    offFrame();
    if (pending) cancelAnimationFrame(pending);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', later, true);
    window.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('pointermove', onDrag, true);
    sized?.disconnect();
    moved?.disconnect();
    window.clearInterval(alive);
    if (hub.run === run) { hub.last = run.get(); hub.run = null; pop.removeAttribute(FOLLOWS); }
  }
  return stop;
}

/** How many popups are following now (tests: nothing runs while none is open). */
export function cameraListeners(): number {
  return cameraSubs.size;
}

/**
 * Where a popup hangs from its target, in layout terms only (no screen point
 * read at some other moment): `at` is a spot on the target as a fraction of
 * its box (0, 1 = its bottom-left), `origin` the spot in the popup's own box
 * that sits there (0, -4 = its top-left, 4 px below).
 */
export interface Hang { at: { x: number; y: number }; origin: { x: number; y: number } }

export interface FollowOptions {
  /** What it hangs from, when known (a field, a key). Otherwise: what was pressed near `at`. */
  target?: (() => Element | null) | undefined;
  /** The screen point it was opened from (a click). Default: the popup's own top-left. */
  at?: { x: number; y: number } | null | undefined;
  /** Without a target: the last press on the canvas a moment ago, wherever it was (a card beside a drag). */
  loose?: boolean | undefined;
  /** With a target: how it hangs from it, in layout terms (a list under its field). */
  hang?: Hang | null | undefined;
  onGone?: (() => void) | undefined;
}

/**
 * The hook form: while `active`, the popup in `ref` follows what it was opened
 * on (given, or found from the last press near `at`). Does nothing off the
 * canvas, so Station layouts and the top bar are unchanged. Every popup that
 * can open from something on the canvas uses it (popupFollowGuard.test.ts).
 */
export function useFollowAnchor(ref: RefObject<HTMLElement>, active: boolean, opts: FollowOptions = {}): void {
  const gone = useRef(opts.onGone);
  gone.current = opts.onGone;
  const target = useRef(opts.target);
  target.current = opts.target;
  const ax = opts.at?.x;
  const ay = opts.at?.y;
  const loose = !!opts.loose;
  const hang = opts.hang ?? null;
  const hangKey = hang ? `${hang.at.x},${hang.at.y},${hang.origin.x},${hang.origin.y}` : '';
  const hangRef = useRef(hang);
  hangRef.current = hang;
  useLayoutEffect(() => {
    const pop = ref.current;
    if (!active || !pop) return;
    const b = pop.getBoundingClientRect();
    const at = ax !== undefined && ay !== undefined ? { x: ax, y: ay } : { x: b.left, y: b.top };
    const given = target.current?.();
    if (given) return followable(given) ? followAnchor(pop, given, at, () => gone.current?.(), 'box', hangRef.current ?? undefined) : undefined;
    const found = findFollowTarget(at.x, at.y, null, loose);
    if (!found) return;
    return followAnchor(pop, found.el, at, () => gone.current?.());
  }, [active, ref, ax, ay, loose, hangKey]);
}
