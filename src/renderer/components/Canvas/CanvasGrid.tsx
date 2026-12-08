// CanvasGrid — the dot grid behind the Free canvas (Decision 65).
//
// React Flow's <Background> moves its SVG pattern by changing the pattern's
// x/y on every pan frame, so the whole screen of dots is drawn again 60–144
// times a second, and at fractional offsets the tiny dots shimmer. Here the
// dots are drawn once per zoom into a layer one tile larger than the canvas
// on each side, and a pan only slides that layer (a GPU transform, snapped
// to whole device pixels, so the dots stay still and crisp).
//
// Same look as the two <Background> layers it replaces: minor dots every 32,
// major dots every 160 (flow units), the same sizes, colours and positions.

import { memo, useId, useLayoutEffect, useRef, useState } from 'react';
import { getCanvasOrigin } from '../../utils/viewportBus';
import { useStoreApi } from '@xyflow/react';

export const GRID_LAYERS = [
  { id: 'krnl-grid-minor', gap: 32, size: 1.6, color: 'var(--grid)' },
  { id: 'krnl-grid-major', gap: 160, size: 3.6, color: 'var(--grid-strong)' },
] as const;

/** One tile of the grid layer: the largest gap (every smaller gap divides it). */
const TILE = 160;

/**
 * Where the grid layer sits for a viewport (x, y, zoom): its origin lands on
 * the same phase as the viewport's translate, one tile up-left of the canvas,
 * with its place on the screen (`left` / `top` = the canvas's own offset)
 * rounded to whole device pixels.
 */
export function gridOffset(x: number, y: number, zoom: number, dpr = 1, left = 0, top = 0): { x: number; y: number } {
  const tile = TILE * zoom;
  const mod = (v: number): number => ((v % tile) + tile) % tile;
  const snap = (v: number, o: number): number => Math.round((o + v) * dpr) / dpr - o;
  return { x: snap(mod(x) - tile, left), y: snap(mod(y) - tile, top) };
}

/** The drawn grid is redrawn once the zoom is this far from the zoom it was drawn at. */
export const GRID_REDRAW_RATIO = 1.12;
/** And once the zoom has rested this long (so the dots end at their exact size). */
const GRID_SETTLE_MS = 150;

function CanvasGridImpl() {
  const store = useStoreApi();
  // canvas-smoothness F12 (owner, 2026-12-08: zoom was laggy) — the dots are
  // drawn at one zoom and the GPU scales that layer while the zoom changes; it
  // is drawn again only when the zoom moves past GRID_REDRAW_RATIO from it, or
  // comes to rest. Redrawing the screen-sized pattern on every wheel step was
  // part of each zoom frame.
  const [drawnZoom, setDrawnZoom] = useState(() => store.getState().transform[2]);
  // askedRef: the zoom a redraw was asked for; shownRef: the zoom the dots on
  // screen were drawn at. The layer is always scaled against shownRef, which
  // changes only once the redraw is on screen (owner, 2026-12-08: the grid
  // jumped for a frame on each redraw, scaled against a drawing not there yet).
  const askedRef = useRef(drawnZoom);
  const shownRef = useRef(drawnZoom);
  const ref = useRef<SVGSVGElement>(null);
  // Pattern ids unique per grid: two canvases on screen never share one.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  // Pans and zooms only move and scale the layer: written straight to the element, no render.
  useLayoutEffect(() => {
    let settle: ReturnType<typeof setTimeout> | undefined;
    const place = (t: readonly [number, number, number]): void => {
      const el = ref.current;
      if (!el) return;
      const origin = getCanvasOrigin();
      const o = gridOffset(t[0], t[1], t[2], window.devicePixelRatio || 1, origin.left, origin.top);
      const scale = t[2] / shownRef.current;
      el.style.transform = scale === 1 ? `translate3d(${o.x}px, ${o.y}px, 0)` : `translate3d(${o.x}px, ${o.y}px, 0) scale(${scale})`;
    };
    place(store.getState().transform);
    const off = store.subscribe((st, prev) => {
      if (st.transform === prev.transform) return;
      const z = st.transform[2];
      const ratio = z / askedRef.current;
      if (ratio > GRID_REDRAW_RATIO || ratio < 1 / GRID_REDRAW_RATIO) { askedRef.current = z; setDrawnZoom(z); }
      place(st.transform);
      if (z !== prev.transform[2]) {
        if (settle) clearTimeout(settle);
        settle = setTimeout(() => { const now = store.getState().transform[2]; if (now !== askedRef.current) { askedRef.current = now; setDrawnZoom(now); } }, GRID_SETTLE_MS);
      }
    });
    return () => { off(); if (settle) clearTimeout(settle); };
  }, [store]);
  // After a redraw at a new zoom, the layer's scale goes back to 1.
  useLayoutEffect(() => {
    shownRef.current = drawnZoom;
    const el = ref.current;
    if (!el) return;
    const t = store.getState().transform;
    const origin = getCanvasOrigin();
    const o = gridOffset(t[0], t[1], t[2], window.devicePixelRatio || 1, origin.left, origin.top);
    const scale = t[2] / drawnZoom;
    el.style.transform = scale === 1 ? `translate3d(${o.x}px, ${o.y}px, 0)` : `translate3d(${o.x}px, ${o.y}px, 0) scale(${scale})`;
  }, [drawnZoom, store]);

  const zoom = drawnZoom;
  const tile = TILE * zoom;
  return (
    <svg
      ref={ref}
      className="react-flow__background krnl-canvas-grid"
      data-testid="canvas-grid"
      aria-hidden
      style={{
        position: 'absolute', left: 0, top: 0,
        // Room for the layer to be scaled down by up to GRID_REDRAW_RATIO and still cover the canvas.
        width: `calc(${Math.ceil(GRID_REDRAW_RATIO * 100)}% + ${2 * tile * GRID_REDRAW_RATIO}px)`, height: `calc(${Math.ceil(GRID_REDRAW_RATIO * 100)}% + ${2 * tile * GRID_REDRAW_RATIO}px)`,
        pointerEvents: 'none', willChange: 'transform', transformOrigin: '0 0',
      }}
    >
      {GRID_LAYERS.map((l) => {
        const gap = l.gap * zoom;
        const r = (l.size * zoom) / 2;
        // React Flow's dot phase (offset 0): shifted back by 1 + gap / 2.
        const shift = 1 + gap / 2;
        return (
          <pattern key={l.id} id={`${l.id}-${uid}`} data-grid={l.id} x={0} y={0} width={gap} height={gap} patternUnits="userSpaceOnUse" patternTransform={`translate(-${shift},-${shift})`}>
            <circle cx={r} cy={r} r={r} style={{ fill: l.color }} />
          </pattern>
        );
      })}
      {GRID_LAYERS.map((l) => <rect key={l.id} x={0} y={0} width="100%" height="100%" fill={`url(#${l.id}-${uid})`} />)}
    </svg>
  );
}

export const CanvasGrid = memo(CanvasGridImpl);
