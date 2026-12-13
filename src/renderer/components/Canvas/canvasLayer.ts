// The Free canvas as one steady GPU layer (Decision 65,
// docs/06-requirements/canvas-smoothness.md).
//
// reactflow-theme.css keeps the viewport a GPU layer for as long as the
// canvas is shown (an opacity hint: a pan only slides it, a zoom draws it
// again at the new size, sharp). This module puts the layer on whole device
// pixels (a picture drawn between pixels is blurred a little differently
// every frame: text shimmered while it moved).

import { getCanvasOrigin } from '../../utils/viewportBus';

/** Corrections are kept to a millionth of a CSS px: far below what a float
 *  in the compositor can tell from a whole device pixel. */
const SNAP_PRECISION = 1e6;

/**
 * The correction that puts a translate of (x, y) CSS px on whole device
 * pixels: always under half a device pixel. `left` / `top` are the canvas's
 * own screen offset (a Station cell can sit at a fractional position), so it
 * is the layer's place on the screen that lands on a pixel.
 */
export function pixelSnapOffset(x: number, y: number, dpr: number, left = 0, top = 0): { x: number; y: number } {
  const d = dpr > 0 ? dpr : 1;
  const r = (v: number): number => {
    // SNAP_PRECISION, not thousandths (#353): at 125 % / 150 % scaling a device
    // pixel is 0.8 / 0.667 CSS px, and a correction cut to 0.001 px left the
    // layer a few ten-thousandths of a device pixel off, a different amount on
    // every pan frame. Chromium draws a layer again whenever that leftover
    // changes, so the whole canvas was re-rastered on most pan frames there
    // (measured: GPU time of a pan 4.7 s at 150 % against 1.0 s at 100 %).
    const o = Math.round((Math.round(v * d) / d - v) * SNAP_PRECISION) / SNAP_PRECISION;
    return o === 0 ? 0 : o; // never -0
  };
  return { x: r(left + x), y: r(top + y) };
}

/** Apply the correction with the CSS `translate` property (React Flow keeps writing `transform`). */
export function snapViewportToPixels(container: HTMLElement | null, x: number, y: number): void {
  const vp = container?.querySelector<HTMLElement>('.react-flow__viewport');
  if (!vp) return;
  const origin = getCanvasOrigin();
  const o = pixelSnapOffset(x, y, (typeof window !== 'undefined' && window.devicePixelRatio) || 1, origin.left, origin.top);
  const next = o.x === 0 && o.y === 0 ? '' : `${o.x}px ${o.y}px`;
  if (vp.style.translate !== next) vp.style.translate = next;
}

export interface CanvasLayer {
  /** Every viewport change (pan or zoom frame). */
  moved(x: number, y: number, zoom: number): void;
  dispose(): void;
}

/**
 * The layer itself needs nothing per frame (reactflow-theme.css: an opacity
 * hint keeps it a GPU layer that is drawn again at each zoom step, so there
 * is no redraw to time); each move only lands it on whole pixels.
 */
export function createCanvasLayer(getContainer: () => HTMLElement | null): CanvasLayer {
  return {
    moved(x, y) { snapViewportToPixels(getContainer(), x, y); },
    dispose() { /* nothing to undo */ },
  };
}

/**
 * canvas-smoothness F15 (owner, 2026-12-08: "everything inside Habits is
 * blurred out", after zooming with + / -). Chromium draws a big window on
 * the canvas as a GPU layer of its own when it overlaps other canvas content,
 * and such a layer resting between whole pixels is smoothed like a resized
 * picture: its text and lines looked blurred. Which window, and how much,
 * changed with every zoom level. Measured at 38 %: the Habits window at
 * x = 340.745 was smeared, at 341.000 sharp.
 *
 * The viewport already sits on whole pixels (above), so a window lands on one
 * when its own offset, position × zoom, does: this is the correction for that,
 * in the window's own (unzoomed) pixels, always under half a device pixel.
 */
export function nodeSnapOffset(x: number, y: number, zoom: number, dpr: number): { x: number; y: number } {
  const d = dpr > 0 ? dpr : 1;
  const z = zoom > 0 ? zoom : 1;
  const r = (v: number): number => {
    const s = v * z;
    const o = Math.round(((Math.round(s * d) / d - s) / z) * SNAP_PRECISION) / SNAP_PRECISION;
    return o === 0 ? 0 : o;
  };
  return { x: r(x), y: r(y) };
}

interface SnapStore {
  getState: () => { transform: readonly [number, number, number]; nodes: unknown; nodeLookup: Map<string, { internals: { positionAbsolute: { x: number; y: number } } }> };
  subscribe: (fn: (s: { transform: readonly [number, number, number]; nodes: unknown }, prev: { transform: readonly [number, number, number]; nodes: unknown }) => void) => () => void;
}

/** How long the zoom or the windows must rest before the windows are put on whole pixels. */
export const NODE_SNAP_SETTLE_MS = 120;

/**
 * Puts every window of this canvas on whole device pixels once the zoom has
 * rested and after windows move, appear or resize (a pan needs nothing: the
 * viewport moves by whole pixels, the windows' offsets stay). Written with
 * the CSS `translate` property, which React Flow leaves alone; a window
 * resize slides its neighbours with `translate` while you drag and clears it
 * after, and the next settle puts the correction back.
 */
export function installNodeSnap(store: SnapStore, getContainer: () => HTMLElement | null, settleMs = NODE_SNAP_SETTLE_MS, zoom?: { zooming: boolean; onSettle(fn: () => void): () => void }): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const snap = (): void => {
    timer = null;
    const root = getContainer();
    if (!root) return;
    const s = store.getState();
    const zoom = s.transform[2];
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    root.querySelectorAll<HTMLElement>('.react-flow__node').forEach((el) => {
      const id = el.getAttribute('data-id');
      const node = id ? s.nodeLookup.get(id) : undefined;
      if (!node) return;
      const p = node.internals.positionAbsolute;
      const o = nodeSnapOffset(p.x, p.y, zoom, dpr);
      const next = o.x === 0 && o.y === 0 ? '' : `${o.x}px ${o.y}px`;
      if (el.style.translate !== next) el.style.translate = next;
    });
  };
  const schedule = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(snap, settleMs);
  };
  const off = store.subscribe((s, prev) => {
    // A zoom step puts the windows on whole pixels in the same frame (#354): corrected
    // only after the zoom rested, each window was drawn a fraction of a pixel off for
    // the whole zoom and then jumped and was drawn again 120 ms later, a small shift
    // and a flicker in the heavy windows (Analytics, Habits). Moves and resizes still
    // wait for the rest (a resize slides its neighbours with `translate` meanwhile).
    // While a zoom is scaled as one picture (zoomRaster.ts) a window moved by a fraction
    // of a pixel would make the GPU draw it again on every frame: the windows are put on
    // whole pixels when the zoom stops, in the same frame it is drawn sharp.
    if (s.transform[2] !== prev.transform[2]) { if (timer !== null) { clearTimeout(timer); timer = null; } if (!zoom?.zooming) snap(); }
    else if (s.nodes !== prev.nodes) schedule();
  });
  const offSettle = zoom?.onSettle(snap);
  schedule();
  return () => { off(); offSettle?.(); if (timer !== null) clearTimeout(timer); };
}
