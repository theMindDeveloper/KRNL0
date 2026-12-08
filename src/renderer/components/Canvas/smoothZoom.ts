// canvas-smoothness F13 (owner, 2026-12-08: "the zoom is not smooth at all,
// maybe an animation will smooth it"). A mouse wheel moves in notches of about
// 17%; applied at once, every notch was a jump. Now a notch sets where the zoom
// is heading and the camera glides there over ~60 ms, easing out, with the
// point under the pointer kept still. Notches that come quickly add up (the
// target moves on), so a fast spin is one smooth zoom. Trackpad pinch and
// Ctrl + wheel keep React Flow's own direct zoom.
//
// No added input lag (owner, 2026-12-08: "huge input latency"): the first
// step is taken inside the wheel event itself, so the camera moves in the
// very next frame the browser draws, and a third of the notch is done there.

export interface Viewport { x: number; y: number; zoom: number }

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
/** Time constant of the glide: ~63% of the way in TAU ms, ~95% in 3 TAU. */
export const ZOOM_TAU_MS = 20;
/** The first step, taken in the wheel event, counts as this long a frame. */
const FIRST_STEP_MS = 8;
/** Zoom factor per wheel delta unit: ~17% for a 120-unit notch. */
export const ZOOM_PER_DELTA = 0.0015;

export const clampZoom = (z: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** The zoom one wheel event aims for, from where the zoom is already heading. */
export function wheelTarget(heading: number, deltaY: number): number {
  return clampZoom(heading * Math.exp(-deltaY * ZOOM_PER_DELTA));
}

/** The viewport at zoom `next`, keeping screen point (cx, cy) over the same canvas point. */
export function zoomAround(vp: Viewport, next: number, cx: number, cy: number): Viewport {
  const k = next / vp.zoom;
  return { x: cx - (cx - vp.x) * k, y: cy - (cy - vp.y) * k, zoom: next };
}

/** One frame of the glide: eases the zoom toward `target` (in log space, so
 *  zooming in and out feel the same), anchored at (cx, cy). `done` once there. */
export function glideStep(vp: Viewport, target: number, cx: number, cy: number, dtMs: number): { vp: Viewport; done: boolean } {
  const lz = Math.log(vp.zoom);
  const lt = Math.log(target);
  const t = 1 - Math.exp(-Math.max(0, dtMs) / ZOOM_TAU_MS);
  const close = Math.abs(lt - lz) < 0.0015;
  const next = close ? target : Math.exp(lz + (lt - lz) * t);
  return { vp: zoomAround(vp, next, cx, cy), done: close };
}

/** Drives the glide with requestAnimationFrame. `get`/`set` read and write the
 *  live camera, so anything else moving it (a pan) is respected each frame. */
export function createSmoothZoom(get: () => Viewport, set: (vp: Viewport) => void) {
  let target = 0;
  let cx = 0;
  let cy = 0;
  let raf: number | null = null;
  let last = 0;
  const frame = (now: number): void => {
    // A frame's time is when the frame began, which can be just before the
    // wheel event's own step: count such a frame as one short frame, never 0.
    const dt = now > last ? Math.min(50, now - last) : FIRST_STEP_MS;
    last = now;
    const { vp, done } = glideStep(get(), target, cx, cy, dt);
    set(vp);
    raf = done ? null : requestAnimationFrame(frame);
  };
  return {
    /** A wheel notch at screen point (x, y) relative to the canvas. */
    wheel(deltaY: number, x: number, y: number, reduceMotion = false): void {
      const heading = raf !== null ? target : get().zoom;
      target = wheelTarget(heading, deltaY);
      cx = x;
      cy = y;
      if (reduceMotion) { stop(); set(zoomAround(get(), target, x, y)); return; }
      if (raf === null) {
        // Step now, in the event: the camera moves in the next frame drawn.
        const now = performance.now();
        last = now - FIRST_STEP_MS;
        frame(now);
      }
    },
    stop,
    get gliding(): boolean { return raf !== null; },
  };
  function stop(): void {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
  }
}
