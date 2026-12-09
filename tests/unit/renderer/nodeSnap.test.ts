// @vitest-environment jsdom
// canvas-smoothness F15 (owner, 2026-12-08: "everything inside Habits is
// blurred out" after zooming): a window drawn as its own GPU layer between
// whole pixels was smoothed like a resized picture. Once the zoom rests, every
// window is put on whole device pixels.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installNodeSnap, nodeSnapOffset, NODE_SNAP_SETTLE_MS } from '../../../src/renderer/components/Canvas/canvasLayer';

describe('nodeSnapOffset', () => {
  it('lands position x zoom on a whole pixel, in the window\'s own pixels', () => {
    // 1377 * 0.38 = 523.26 on screen -> 523: -0.26 screen px = -0.684 own px
    const o = nodeSnapOffset(1377, 400, 0.38, 1);
    expect(1377 * 0.38 + o.x * 0.38).toBeCloseTo(523, 3);
    expect(400 * 0.38 + o.y * 0.38).toBeCloseTo(152, 3);
  });
  it('is zero on whole pixels and never more than half a device pixel', () => {
    expect(nodeSnapOffset(100, 200, 1, 1)).toEqual({ x: 0, y: 0 });
    for (const z of [0.25, 0.38, 0.61, 1.086, 2.3]) {
      for (const x of [-280, 13.7, 541, 1700]) {
        const o = nodeSnapOffset(x, x, z, 2);
        expect(Math.abs(o.x * z)).toBeLessThanOrEqual(0.25 + 1e-3);
        const dev = (x * z + o.x * z) * 2;
        expect(Math.abs(dev - Math.round(dev))).toBeLessThan(0.005);
      }
    }
  });
});

describe('installNodeSnap', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = () => {
    let state = {
      transform: [0, 0, 0.38] as readonly [number, number, number],
      nodes: [] as unknown[],
      nodeLookup: new Map([['mother-habit', { internals: { positionAbsolute: { x: 1377, y: 400 } } }], ['t1', { internals: { positionAbsolute: { x: 100, y: 0 } } }]]),
    };
    const subs = new Set<(s: typeof state, p: typeof state) => void>();
    const store = {
      getState: () => state,
      subscribe: (fn: (s: typeof state, p: typeof state) => void) => { subs.add(fn); return () => subs.delete(fn); },
      set: (patch: Partial<typeof state>) => { const prev = state; state = { ...state, ...patch }; for (const f of subs) f(state, prev); },
    };
    const root = document.createElement('div');
    root.innerHTML = '<div class="react-flow__node" data-id="mother-habit"></div><div class="react-flow__node" data-id="t1"></div>';
    return { store, root };
  };

  it('snaps every window once the zoom has rested, not on each zoom step', () => {
    const { store, root } = setup();
    const off = installNodeSnap(store as never, () => root);
    vi.advanceTimersByTime(NODE_SNAP_SETTLE_MS);
    const habit = root.querySelector<HTMLElement>('[data-id=mother-habit]')!;
    const first = habit.style.translate;
    expect(first).not.toBe('');
    store.set({ transform: [0, 0, 0.5] });
    vi.advanceTimersByTime(NODE_SNAP_SETTLE_MS / 2);
    expect(habit.style.translate).toBe(first); // still zooming: unchanged
    vi.advanceTimersByTime(NODE_SNAP_SETTLE_MS);
    const o = nodeSnapOffset(1377, 400, 0.5, 1);
    expect(habit.style.translate).toBe(o.x === 0 && o.y === 0 ? '' : `${o.x}px ${o.y}px`);
    off();
  });

  it('a pan does nothing (the viewport moves by whole pixels)', () => {
    const { store, root } = setup();
    const off = installNodeSnap(store as never, () => root);
    vi.advanceTimersByTime(NODE_SNAP_SETTLE_MS);
    const habit = root.querySelector<HTMLElement>('[data-id=mother-habit]')!;
    habit.style.translate = '5px 5px';
    store.set({ transform: [12, 7, 0.38] });
    vi.advanceTimersByTime(NODE_SNAP_SETTLE_MS * 2);
    expect(habit.style.translate).toBe('5px 5px');
    off();
  });
});
