// Cards on their way to a new place after a tidy (Decision 86). The canvas's own
// copy of the nodes is moved, as a drag does it, so the wires go along with the
// cards, and nothing new is animated in a window (no transform, no layer:
// canvas-smoothness F14). The board itself has the end result from the start.

import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { KrnlRFNode } from './rfAdapters';

/** Short enough to feel like an answer, long enough to see what went where. */
const GLIDE_MS = 320;
/** More than this at once is a jump: nobody follows it, and every frame would cost. */
const GLIDE_MAX = 160;

interface Spot { x: number; y: number; w: number | undefined; h: number | undefined }
const spotOf = (n: KrnlRFNode): Spot => ({ x: n.position.x, y: n.position.y, w: n.width ?? undefined, h: n.height ?? undefined });

/** No motion wanted, or nobody looking (a hidden window draws no frames, so nothing would ever arrive). */
const still = (): boolean => document.hidden || document.documentElement.dataset['motion'] === 'reduced'
  || (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/** `target` as it looks `k` of the way (0 to 1) from where each node was. */
export function between(target: readonly KrnlRFNode[], from: ReadonlyMap<string, Spot>, k: number): KrnlRFNode[] {
  return target.map((n) => {
    const a = from.get(n.id);
    const b = spotOf(n);
    if (!a || (a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h)) return n;
    const mix = (p: number, q: number): number => p + (q - p) * k;
    const size = a.w !== undefined && a.h !== undefined && b.w !== undefined && b.h !== undefined && (a.w !== b.w || a.h !== b.h)
      ? { width: mix(a.w, b.w), height: mix(a.h, b.h) } : null;
    return { ...n, position: { x: mix(a.x, b.x), y: mix(a.y, b.y) }, ...(size ? { ...size, measured: size } : {}) };
  });
}

export interface Glide {
  /** Call right before the board changes: from here on, moved nodes glide. */
  begin: (nodes: readonly KrnlRFNode[]) => void;
  /** The canvas's nodes changed: true when the glide draws them. */
  take: () => boolean;
  /** Everything at its end place now (a press on the canvas). */
  finish: () => void;
}

export function useGlide(setNodes: Dispatch<SetStateAction<KrnlRFNode[]>>, target: MutableRefObject<KrnlRFNode[]>): Glide {
  const from = useRef<Map<string, Spot> | null>(null);
  const started = useRef(0);
  const raf = useRef(0);
  const latest = useRef(0);

  const finish = useCallback((): void => {
    if (!from.current) return;
    cancelAnimationFrame(raf.current);
    window.clearTimeout(latest.current);
    from.current = null;
    started.current = 0;
    setNodes(target.current);
  }, [setNodes, target]);

  const step = useCallback((now: number): void => {
    if (!from.current) return;
    if (!started.current) started.current = now;
    const t = Math.min(1, (now - started.current) / GLIDE_MS);
    if (t >= 1) { finish(); return; }
    setNodes(between(target.current, from.current, 1 - (1 - t) ** 3));
    raf.current = requestAnimationFrame(step);
  }, [finish, setNodes, target]);

  const begin = useCallback((nodes: readonly KrnlRFNode[]): void => {
    finish();
    if (still()) return;
    from.current = new Map(nodes.map((n) => [n.id, spotOf(n)]));
  }, [finish]);

  const take = useCallback((): boolean => {
    const f = from.current;
    if (!f) return false;
    if (raf.current && started.current) return true; // on its way: the next step reads the new target
    const moving = target.current.filter((n) => { const a = f.get(n.id); return a && (a.x !== n.position.x || a.y !== n.position.y); }).length;
    if (!moving || moving > GLIDE_MAX) { from.current = null; return false; }
    setNodes(between(target.current, f, 0));
    raf.current = requestAnimationFrame(step);
    // Hidden on the way: they arrive all the same.
    window.clearTimeout(latest.current);
    latest.current = window.setTimeout(finish, GLIDE_MS * 3);
    return true;
  }, [finish, setNodes, step, target]);

  useEffect(() => () => { cancelAnimationFrame(raf.current); window.clearTimeout(latest.current); }, []);
  return useRef<Glide>({ begin, take, finish }).current;
}
