// canvas-smoothness F14 (owner, 2026-12-08: "the zoom is very, very unsmooth
// ... find the root solution"; then "you choose").
//
// Root cause, measured on the owner's board: every zoom frame redrew the
// windows' pixels at the new size (~1840 tiles, ~7 ms of GPU raster a frame),
// so a frame took 12.5-21 ms against the screen's 4.2 ms. Chromium keeps far-
// apart windows on layers of their own (to save memory), and anything drawn
// over one of those gets a layer too, so one hint on the canvas layer reached
// none of them.
//
// While the zoom changes, every window, the wires and the canvas overlay carry
// `will-change: transform` (class `krnl-zooming` on the canvas): the GPU scales
// what is already drawn instead of drawing it again (measured: 1840 -> 430
// tiles, 0.8-1.2 ms raster, frames 12.5 -> 4.2 ms median, worst 21 -> 8.4 ms).
// 200 ms after the last zoom change the class goes and the windows are drawn
// sharp once. Zooming in is a little soft until then; zooming out stays sharp.
// The 200 ms spans the gap between wheel notches, so a scroll sharpens once at
// the end, not after every notch (the "blur flicker" the owner saw in Nov).
// A pan never sets it.

/** How long the zoom must be still before the windows are drawn sharp again. */
export const ZOOM_SETTLE_MS = 200;
export const ZOOMING_CLASS = 'krnl-zooming';

interface ZoomStore {
  getState: () => { transform: readonly [number, number, number] };
  subscribe: (fn: (s: { transform: readonly [number, number, number] }, prev: { transform: readonly [number, number, number] }) => void) => () => void;
}

/** Marks `el` while the camera's zoom is changing. Returns the way to stop. */
export function installZoomHint(store: ZoomStore, el: HTMLElement, settleMs = ZOOM_SETTLE_MS): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const rest = (): void => { timer = null; el.classList.remove(ZOOMING_CLASS); };
  const off = store.subscribe((s, prev) => {
    if (s.transform[2] === prev.transform[2]) return; // a pan: nothing to do
    if (timer === null) el.classList.add(ZOOMING_CLASS);
    else clearTimeout(timer);
    timer = setTimeout(rest, settleMs);
  });
  return () => { off(); if (timer !== null) clearTimeout(timer); rest(); };
}
