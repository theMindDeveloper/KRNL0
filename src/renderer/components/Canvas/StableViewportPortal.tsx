// A portal into React Flow's viewport (it pans and zooms with the canvas) that
// stops looking once it has found its target (canvas-smoothness F11). React
// Flow's own <ViewportPortal> runs `domNode.querySelector('.react-flow__viewport-portal')`
// in a store selector, so it searched the canvas on every store change: every
// step of a drag, a pan or a zoom, once per portal. This one listens to the
// store only until the target exists (and again if it is ever replaced).

import { useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useStoreApi } from '@xyflow/react';

const PORTAL = '.react-flow__viewport-portal';

export function StableViewportPortal({ children }: { children: ReactNode }) {
  const store = useStoreApi();
  const [target, setTarget] = useState<Element | null>(() => store.getState().domNode?.querySelector(PORTAL) ?? null);
  useLayoutEffect(() => {
    if (target?.isConnected) return;
    const find = (): boolean => {
      const t = store.getState().domNode?.querySelector(PORTAL) ?? null;
      if (t) setTarget(t);
      return t !== null;
    };
    if (find()) return;
    const off = store.subscribe(() => { if (find()) off(); });
    return off;
  }, [target, store]);
  return target ? createPortal(children, target) : null;
}
