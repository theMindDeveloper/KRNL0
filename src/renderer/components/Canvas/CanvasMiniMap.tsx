// The Free canvas's minimap (canvas-smoothness F9).
//
// React Flow's <MiniMap> fits its picture to the windows AND the camera, so a
// pan changed its viewBox on every frame: every window's rectangle was laid
// out and painted again, and that paint made the page re-layer (measured
// 2026-12-08: the only repaint left in a pan, 13 rects x every frame).
//
// Here the picture is drawn when the windows change (fitted to them only); what follows the camera while it moves is one small HTML box moved by
// `transform` alone, which the GPU does with no repaint. Same behaviour as
// before: drag on it to pan, click to jump there, scroll on it to zoom.

import { memo, useEffect, useMemo, useRef } from 'react';
import { Panel, useReactFlow, useStore, useStoreApi, type InternalNode, type Node, type ReactFlowState } from '@xyflow/react';

const W = 160;
const H = 120;
const PAD = 8;

interface Box { x: number; y: number; w: number; h: number }

const viewportBox = (s: ReactFlowState): Box => {
  const [tx, ty, z] = s.transform;
  return { x: -tx / z, y: -ty / z, w: s.width / z, h: s.height / z };
};
const union = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** Where flow coordinates land in the minimap (and back). */
/** The camera box on the map, clipped to it and never thinner than 4 px, so
 *  some of it always shows on the map's edge. */
export function cameraBoxOnMap(v: Box, scale: number, ox: number, oy: number): Box {
  const MIN = 4;
  let x0 = ox + v.x * scale;
  let y0 = oy + v.y * scale;
  let x1 = x0 + v.w * scale;
  let y1 = y0 + v.h * scale;
  x0 = Math.min(Math.max(x0, 0), W - MIN); y0 = Math.min(Math.max(y0, 0), H - MIN);
  x1 = Math.max(Math.min(x1, W), x0 + MIN); y1 = Math.max(Math.min(y1, H), y0 + MIN);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function miniMapFit(frame: Box): { scale: number; ox: number; oy: number } {
  const w = Math.max(1, frame.w);
  const h = Math.max(1, frame.h);
  const scale = Math.min((W - 2 * PAD) / w, (H - 2 * PAD) / h);
  return { scale, ox: (W - w * scale) / 2 - frame.x * scale, oy: (H - h * scale) / 2 - frame.y * scale };
}

// React Flow changes `nodeLookup` in place, so it never told the map that
// windows had been measured: the map stayed empty (owner, 2026-12-08). The
// nodes array is replaced whenever a window moves, appears or gets its size.
const selectNodes = (s: ReactFlowState) => s.nodes;

function CanvasMiniMapImpl<N extends Node>({ nodeColor }: { nodeColor: (n: N) => string }) {
  const store = useStoreApi();
  const rf = useReactFlow();
  const nodes = useStore(selectNodes);

  const rects = useMemo(() => {
    const out: Array<{ id: string; x: number; y: number; w: number; h: number; color: string }> = [];
    const lookup = store.getState().nodeLookup;
    for (const n of lookup.values() as IterableIterator<InternalNode>) {
      if (n.hidden) continue;
      const w = n.measured?.width ?? n.width ?? 0;
      const h = n.measured?.height ?? n.height ?? 0;
      if (w <= 0 || h <= 0) continue;
      out.push({ id: n.id, x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y, w, h, color: nodeColor(n.internals.userNode as N) });
    }
    return out;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, nodeColor, store]);

  // Fitted to the windows only, so its scale never jumps while you pan or zoom
  // (it refitted to "windows + camera" 200 ms after the camera stopped: the
  // map grew and snapped). The camera box is kept on the map's edge when the
  // camera is away from every window.
  const frame = useMemo<Box>(() => {
    let b: Box | null = null;
    for (const r of rects) b = b ? union(b, r) : { x: r.x, y: r.y, w: r.w, h: r.h };
    const all = b ?? viewportBox(store.getState());
    const m = Math.max(all.w, all.h) * 0.08;
    return { x: all.x - m, y: all.y - m, w: all.w + 2 * m, h: all.h + 2 * m };
  }, [rects, store]);
  const { scale, ox, oy } = miniMapFit(frame);

  // The "you are here" box: a 1x1 px element placed and sized by transform only.
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const place = (s: ReactFlowState): void => {
      const el = boxRef.current;
      if (!el) return;
      const b = cameraBoxOnMap(viewportBox(s), scale, ox, oy);
      el.style.transform = `translate(${b.x}px, ${b.y}px) scale(${b.w}, ${b.h})`;
    };
    place(store.getState());
    const off = store.subscribe((s, prev) => {
      if (s.transform === prev.transform && s.width === prev.width && s.height === prev.height) return;
      place(s);
    });
    return off;
  }, [store, ox, oy, scale]);

  // Drag to pan, click to jump: the camera centres on the flow point under the pointer.
  const rootRef = useRef<HTMLDivElement>(null);
  const centreAt = (clientX: number, clientY: number): void => {
    const r = rootRef.current?.getBoundingClientRect();
    if (!r) return;
    const fx = (clientX - r.left - ox) / scale;
    const fy = (clientY - r.top - oy) / scale;
    void rf.setCenter(fx, fy, { zoom: store.getState().transform[2], duration: 0 });
  };
  // Scroll on it to zoom around the camera's centre (a non-passive listener: the page must not scroll).
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const z = store.getState().transform[2];
      void rf.zoomTo(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), { duration: 0 });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [rf, store]);

  return (
    <Panel position="bottom-right" className="react-flow__minimap krnl-minimap" style={{ width: W, height: H, padding: 0 }}>
      <div
        ref={rootRef}
        data-testid="canvas-minimap"
        role="img"
        aria-label="Map of the canvas"
        style={{ position: 'relative', width: W, height: H, overflow: 'hidden', cursor: 'pointer', touchAction: 'none' }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          centreAt(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => { if (e.buttons & 1) centreAt(e.clientX, e.clientY); }}
      >
        <svg width={W} height={H} aria-hidden style={{ display: 'block' }}>
          {rects.map((r) => (
            <rect key={r.id} x={ox + r.x * scale} y={oy + r.y * scale} width={Math.max(1, r.w * scale)} height={Math.max(1, r.h * scale)} rx={2} fill={r.color} />
          ))}
        </svg>
        <div
          ref={boxRef}
          aria-hidden
          style={{
            position: 'absolute', left: 0, top: 0, width: 1, height: 1, transformOrigin: '0 0',
            background: 'color-mix(in srgb, var(--acid) 22%, transparent)', willChange: 'transform', pointerEvents: 'none',
          }}
        />
      </div>
    </Panel>
  );
}

export const CanvasMiniMap = memo(CanvasMiniMapImpl) as typeof CanvasMiniMapImpl;
