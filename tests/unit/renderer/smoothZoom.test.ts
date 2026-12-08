// @vitest-environment jsdom
// canvas-smoothness F13 (owner, 2026-12-08: "the zoom is not smooth at all"):
// a wheel notch glides to its zoom around the pointer; F9 amendment: the
// minimap's camera box stays on the map. Owner, 2026-12-08: the canvas in My
// layout has the same grip as every window.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createSmoothZoom, glideStep, wheelTarget, zoomAround, MAX_ZOOM, MIN_ZOOM, type Viewport } from '../../../src/renderer/components/Canvas/smoothZoom';
import { cameraBoxOnMap } from '../../../src/renderer/components/Canvas/CanvasMiniMap';

/** The canvas point under screen point (cx, cy). */
const under = (vp: Viewport, cx: number, cy: number) => ({ x: (cx - vp.x) / vp.zoom, y: (cy - vp.y) / vp.zoom });

describe('F13 one notch glides instead of jumping', () => {
  it('a 120-unit notch aims ~17% in or out, within the zoom limits', () => {
    expect(wheelTarget(1, -120)).toBeCloseTo(Math.exp(0.18), 5);
    expect(wheelTarget(1, 120)).toBeCloseTo(Math.exp(-0.18), 5);
    expect(wheelTarget(MAX_ZOOM, -120)).toBe(MAX_ZOOM);
    expect(wheelTarget(MIN_ZOOM, 120)).toBe(MIN_ZOOM);
  });

  it('keeps the canvas point under the pointer still', () => {
    const vp = { x: 40, y: -30, zoom: 0.8 };
    const next = zoomAround(vp, 1.3, 300, 200);
    const a = under(vp, 300, 200);
    const b = under(next, 300, 200);
    expect(b.x).toBeCloseTo(a.x, 9);
    expect(b.y).toBeCloseTo(a.y, 9);
  });

  it('moves part of the way each frame, easing out, and lands exactly', () => {
    let vp: Viewport = { x: 0, y: 0, zoom: 1 };
    const target = wheelTarget(1, -120);
    const zooms: number[] = [];
    let done = false;
    for (let i = 0; i < 60 && !done; i++) {
      const r = glideStep(vp, target, 100, 100, 1000 / 120);
      vp = r.vp; done = r.done; zooms.push(vp.zoom);
    }
    expect(done).toBe(true);
    expect(vp.zoom).toBe(target);
    // Several frames, not one jump; each step smaller than the one before.
    expect(zooms.length).toBeGreaterThan(5);
    const steps = zooms.map((z, i) => z - (i ? zooms[i - 1]! : 1));
    expect(steps[0]!).toBeLessThan(target - 1);
    for (let i = 2; i < steps.length - 1; i++) expect(steps[i]!).toBeLessThanOrEqual(steps[i - 1]! + 1e-12);
    // About 90% of the way within ~50 ms (6 frames at 120 Hz).
    expect(Math.log(zooms[5]!) / Math.log(target)).toBeGreaterThan(0.9);
  });
});

describe('F13 the glide driver', () => {
  let frames: Array<(t: number) => void> = [];
  let now = 0;
  beforeEach(() => {
    frames = []; now = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => { frames.push(cb); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
  });
  afterEach(() => vi.unstubAllGlobals());
  const run = (n: number): void => { for (let i = 0; i < n; i++) { now += 1000 / 60; const f = frames; frames = []; for (const cb of f) cb(now); } };

  it('quick notches add up to one smooth zoom; grabbing the canvas stops it', () => {
    let vp: Viewport = { x: 0, y: 0, zoom: 1 };
    const g = createSmoothZoom(() => vp, (v) => { vp = v; });
    g.wheel(-120, 50, 50);
    run(2);
    g.wheel(-120, 50, 50); // a second notch while gliding aims from the first target
    run(60);
    expect(g.gliding).toBe(false);
    expect(vp.zoom).toBeCloseTo(wheelTarget(wheelTarget(1, -120), -120), 9);
    g.wheel(120, 50, 50);
    run(1);
    g.stop();
    expect(g.gliding).toBe(false);
    expect(frames).toHaveLength(0);
  });

  it('with reduced motion a notch applies at once', () => {
    let vp: Viewport = { x: 0, y: 0, zoom: 1 };
    const g = createSmoothZoom(() => vp, (v) => { vp = v; });
    g.wheel(-120, 0, 0, true);
    expect(vp.zoom).toBeCloseTo(wheelTarget(1, -120), 9);
    expect(frames).toHaveLength(0);
  });
});

describe('F9 the minimap camera box stays on the map', () => {
  it('is the camera box when it fits', () => {
    expect(cameraBoxOnMap({ x: 0, y: 0, w: 100, h: 50 }, 0.5, 10, 20)).toEqual({ x: 10, y: 20, w: 50, h: 25 });
  });
  it('is clipped to the map and keeps a 4 px sliver when the camera is far away', () => {
    const b = cameraBoxOnMap({ x: 5000, y: 5000, w: 100, h: 100 }, 0.1, 0, 0);
    expect(b.x).toBe(156);
    expect(b.y).toBe(116);
    expect(b.w).toBe(4);
    expect(b.h).toBe(4);
    const big = cameraBoxOnMap({ x: -5000, y: -5000, w: 20000, h: 20000 }, 0.1, 0, 0);
    expect(big).toEqual({ x: 0, y: 0, w: 160, h: 120 });
  });
});

describe('the canvas in My layout has the window grip', () => {
  it('My layout mounts the canvas movable; the phone does not', () => {
    expect(readFileSync('src/renderer/components/Station/SplitStationLayout.tsx', 'utf8')).toMatch(/<EmbeddedCanvasCell movable \/>/);
    expect(readFileSync('src/renderer/components/Mobile/MobileShell.tsx', 'utf8')).toMatch(/<EmbeddedCanvasCell \/>/);
    expect(readFileSync('src/renderer/components/Station/EmbeddedCanvasCell.tsx', 'utf8')).toMatch(/beginCanvasHold/);
  });
});

describe('F14 the windows are scaled as drawn while the zoom changes, drawn sharp after', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const makeStore = () => {
    let state = { transform: [0, 0, 1] as readonly [number, number, number] };
    const subs = new Set<(s: typeof state, p: typeof state) => void>();
    return {
      getState: () => state,
      subscribe: (fn: (s: typeof state, p: typeof state) => void) => { subs.add(fn); return () => subs.delete(fn); },
      set: (t: readonly [number, number, number]) => { const prev = state; state = { transform: t }; for (const f of subs) f(state, prev); },
    };
  };

  it('a zoom marks the canvas until it has been still for the settle time; a pan never does', async () => {
    const { installZoomHint, ZOOMING_CLASS, ZOOM_SETTLE_MS } = await import('../../../src/renderer/components/Canvas/zoomHint');
    const store = makeStore();
    const el = document.createElement('div');
    const off = installZoomHint(store, el);
    store.set([10, 0, 1]); // pan
    expect(el.classList.contains(ZOOMING_CLASS)).toBe(false);
    store.set([10, 0, 1.1]);
    expect(el.classList.contains(ZOOMING_CLASS)).toBe(true);
    vi.advanceTimersByTime(ZOOM_SETTLE_MS - 50);
    store.set([10, 0, 1.2]); // the next notch keeps it on: one sharpening at the end
    vi.advanceTimersByTime(ZOOM_SETTLE_MS - 50);
    expect(el.classList.contains(ZOOMING_CLASS)).toBe(true);
    vi.advanceTimersByTime(60);
    expect(el.classList.contains(ZOOMING_CLASS)).toBe(false);
    store.set([10, 0, 1.3]);
    off();
    expect(el.classList.contains(ZOOMING_CLASS)).toBe(false);
  });

  it('the hint is on every window, the wires and the overlay, only while zooming', () => {
    const css = readFileSync('src/renderer/styles/reactflow-theme.css', 'utf8');
    expect(css).toMatch(/\.krnl-zooming \.react-flow__node,\s*\.krnl-zooming \.react-flow__edges,\s*\.krnl-zooming \.react-flow__viewport-portal \{ will-change: transform; \}/);
    expect(css).toMatch(/\.krnl-canvas \.react-flow__viewport \{ will-change: opacity; \}/);
  });
});
