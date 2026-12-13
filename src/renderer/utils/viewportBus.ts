/**
 * viewportBus — module-level RF viewport state for zero-layout-read badge tracking.
 *
 * Problem: badge and swap-button trackers called getBoundingClientRect() every
 * frame during pan. Even when batched (rafBatcher), each frame still requires
 * one layout flush because the previous frame's style.top/left writes dirty the
 * layout tree, and getBoundingClientRect forces a sync re-layout to resolve them.
 *
 * Fix: remove all getBoundingClientRect calls from the hot path entirely.
 * The RF viewport transform is known (x, y, zoom) and the RF canvas container's
 * screen offset is known (canvasLeft, canvasTop). The screen position of any
 * node-local point (rfX, rfY) is pure arithmetic:
 *
 *   screenX = canvasLeft + rfX * zoom + vpX
 *   screenY = canvasTop  + rfY * zoom + vpY
 *
 * CanvasFlow calls updateViewport() from its onMove handler (every pan frame)
 * and updateCanvasRect() from a ResizeObserver on the canvas container element.
 * Badge and swap-button write callbacks call rfToScreen() — no DOM access.
 */

import { wakeBatches } from './rafBatcher';

let _vpX = 0;
let _vpY = 0;
let _zoom = 1;
let _canvasLeft = 0;
let _canvasTop = 0;
// Popups that follow the canvas (ui/followAnchor.ts) listen here: they are
// told in the same moment React Flow's camera changes, before the frame is
// drawn, so they never trail it by a frame. No listeners: no work.
const _listeners = new Set<(x: number, y: number, zoom: number) => void>();

/** Called by CanvasFlow's onMove (every viewport change during pan/zoom). */
export function updateViewport(x: number, y: number, zoom: number): void {
  // Told twice for one change (React Flow's store, then onMove): once is enough.
  if (x === _vpX && y === _vpY && zoom === _zoom) return;
  _vpX = x;
  _vpY = y;
  _zoom = zoom;
  wakeBatches(); // trackers follow the camera (rafBatcher runs on demand)
  for (const fn of _listeners) fn(x, y, zoom);
}

/** Be told of every camera change, synchronously (pan, zoom, glide steps). Returns the unsubscribe. */
export function onViewportChange(fn: (x: number, y: number, zoom: number) => void): () => void {
  _listeners.add(fn);
  return () => { _listeners.delete(fn); };
}

/** Called by CanvasFlow's ResizeObserver on the canvas container div. */
export function updateCanvasRect(left: number, top: number): void {
  _canvasLeft = left;
  _canvasTop = top;
  wakeBatches();
}

/**
 * Convert RF flow-space coordinates to screen (fixed-position) pixels.
 * Safe to call in rAF write callbacks — reads only module-level scalars.
 */
export function rfToScreen(rfX: number, rfY: number): { x: number; y: number } {
  return {
    x: Math.round(_canvasLeft + rfX * _zoom + _vpX),
    y: Math.round(_canvasTop + rfY * _zoom + _vpY),
  };
}

/** Current RF zoom — for components that need to scale with the viewport. */
export function getZoom(): number {
  return _zoom;
}

/** The canvas container's screen offset (CSS px), for snapping to device pixels. */
export function getCanvasOrigin(): { left: number; top: number } {
  return { left: _canvasLeft, top: _canvasTop };
}
