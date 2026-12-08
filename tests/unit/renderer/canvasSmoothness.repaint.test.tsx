// @vitest-environment jsdom
// canvas-smoothness F8–F10 (2026-12-08): nothing repaints on its own every
// frame, the minimap does not redraw while the camera moves, and the shared
// frame loop runs only on demand.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { TickingSecondHand } from '../../../src/renderer/components/nodes/ClockNode/SecondHand';
import { miniMapFit } from '../../../src/renderer/components/Canvas/CanvasMiniMap';

describe('F8 the Clock second hand ticks once a second, with no CSS animation', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-08T10:00:15.200Z')); });
  afterEach(() => vi.useRealTimers());

  it('is set on the element at the current second and moves on the next one', () => {
    const { container } = render(<svg><TickingSecondHand cx={120} cy={120} /></svg>);
    const g = container.querySelector('[data-testid=clock-second-hand]')!;
    expect(g.getAttribute('transform')).toBe('rotate(90 120 120)');
    expect(g.getAttribute('style') ?? '').not.toMatch(/animation/);
    vi.advanceTimersByTime(1000);
    expect(g.getAttribute('transform')).toBe('rotate(96 120 120)');
  });
});

describe('F8 no endless animation inside the Clock or Orb SVGs', () => {
  it('the source has no infinite CSS animation on an SVG element', async () => {
    const { readFileSync } = await import('node:fs');
    for (const f of ['src/renderer/components/nodes/ClockNode/index.tsx', 'src/renderer/components/nodes/ClockNode/ClockWeek.tsx']) {
      expect(readFileSync(f, 'utf8')).not.toMatch(/animation: '[^']*infinite/);
    }
  });
});

describe('F9 minimap fit', () => {
  it('centres the frame in the 160 x 120 map with an 8 px margin', () => {
    const { scale, ox, oy } = miniMapFit({ x: 0, y: 0, w: 1440, h: 900 });
    expect(scale).toBeCloseTo(144 / 1440, 5);
    expect(ox).toBeCloseTo(8, 5);
    expect(oy).toBeCloseTo((120 - 900 * scale) / 2, 5);
  });
});

describe('F10 the shared frame loop runs on demand', () => {
  let frames: Array<() => void> = [];
  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => { frames.push(cb); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
    vi.resetModules();
  });
  afterEach(() => vi.unstubAllGlobals());
  const runFrame = (): void => { const f = frames; frames = []; for (const cb of f) cb(); };

  it('places a new tracker once, then stops until something moves', async () => {
    const { scheduleBatch, wakeBatches, batchesPending } = await import('../../../src/renderer/utils/rafBatcher');
    let reads = 0;
    const off = scheduleBatch({ read: () => { reads++; }, write: () => {} });
    expect(batchesPending()).toBe(true);
    runFrame();
    expect(reads).toBe(1);
    expect(batchesPending()).toBe(false); // nothing moved: no more frames
    wakeBatches();
    runFrame();
    expect(reads).toBe(2);
    expect(batchesPending()).toBe(false);
    off();
  });

  it('keeps running while the camera moves', async () => {
    const { scheduleBatch, batchesPending } = await import('../../../src/renderer/utils/rafBatcher');
    const { updateViewport } = await import('../../../src/renderer/utils/viewportBus');
    let reads = 0;
    const off = scheduleBatch({ read: () => { reads++; updateViewport(reads, 0, 1); }, write: () => {} });
    runFrame(); runFrame(); runFrame();
    expect(reads).toBe(3);
    expect(batchesPending()).toBe(true);
    off();
    expect(batchesPending()).toBe(false);
  });
});
