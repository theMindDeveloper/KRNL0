// Fast and sharp zoom (#353), the way canvas apps (Figma, Miro, tldraw) do it.
//
// At rest and while panning, the canvas is one GPU layer hinted with opacity
// (Decision 65): a pan only slides it. A zoom used to draw every window again at
// each step so text stayed sharp, 25-35 ms a frame with a full board in view:
// the zoom lagged. Now, while the zoom changes, the layer is hinted with
// `transform`, so the GPU scales the picture it has (about 4 ms a frame). It is
// drawn sharp again every REFRESH_MS of a long zoom, so it never turns visibly
// soft, and the moment the zoom stops (SETTLE_MS after the last step). Both hints
// keep the layer, so text keeps one kind of smoothing throughout.

/** A long zoom is drawn sharp at its current size this often. */
export const REFRESH_MS = 180;
/** The zoom counts as stopped this long after its last step. */
export const SETTLE_MS = 90;

export interface ZoomRaster {
  /** Call on every zoom change. */
  step(): void;
  /** Runs `fn` each time a zoom stops (after the layer is sharp again). */
  onSettle(fn: () => void): () => void;
  readonly zooming: boolean;
  dispose(): void;
}

/**
 * `refreshMs`: how often a long zoom is drawn sharp (REFRESH_MS). A phone passes
 * Infinity (CanvasFlow, owner 2026-12-14: the pinch lagged): each sharp drawing is
 * the whole canvas again at three device pixels per CSS pixel, mid-gesture, so a
 * pinch there is drawn sharp only once it stops.
 */
export function createZoomRaster(getViewportEl: () => HTMLElement | null, now: () => number = () => performance.now(), refreshMs: number = REFRESH_MS): ZoomRaster {
  let zooming = false;
  let sharpAt = 0;
  let settle: ReturnType<typeof setTimeout> | null = null;
  let refresh: number | null = null;
  const settled = new Set<() => void>();
  const hint = (v: string): void => { const el = getViewportEl(); if (el && el.style.willChange !== v) el.style.willChange = v; };
  const stop = (): void => {
    settle = null;
    zooming = false;
    if (refresh !== null) { cancelAnimationFrame(refresh); refresh = null; }
    hint(''); // back to the stylesheet's opacity hint: drawn sharp at the final zoom
    settled.forEach((fn) => fn());
  };
  return {
    step() {
      const t = now();
      if (!zooming) { zooming = true; sharpAt = t; hint('transform'); }
      else if (t - sharpAt >= refreshMs && refresh === null) {
        // one frame with the opacity hint draws it sharp at this size, then it scales again
        sharpAt = t;
        hint('');
        refresh = requestAnimationFrame(() => { refresh = null; if (zooming) hint('transform'); });
      }
      if (settle !== null) clearTimeout(settle);
      settle = setTimeout(stop, SETTLE_MS);
    },
    onSettle(fn) { settled.add(fn); return () => settled.delete(fn); },
    get zooming() { return zooming; },
    dispose() {
      if (settle !== null) clearTimeout(settle);
      if (refresh !== null) cancelAnimationFrame(refresh);
      settle = null; refresh = null; zooming = false; settled.clear();
    },
  };
}
