// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createZoomRaster, REFRESH_MS, SETTLE_MS } from '../../../src/renderer/components/Canvas/zoomRaster';

describe('zoomRaster (#353): scaled while the zoom moves, sharp at intervals and when it stops', () => {
  let t = 0;
  let el: HTMLElement;
  beforeEach(() => { vi.useFakeTimers(); t = 0; el = document.createElement('div'); });
  afterEach(() => vi.useRealTimers());

  it('hints transform while zooming and goes back to the stylesheet hint when it stops', () => {
    const z = createZoomRaster(() => el, () => t);
    const settled = vi.fn();
    z.onSettle(settled);
    z.step();
    expect(el.style.willChange).toBe('transform');
    expect(z.zooming).toBe(true);
    t += 16; z.step();
    vi.advanceTimersByTime(SETTLE_MS);
    expect(el.style.willChange).toBe('');
    expect(z.zooming).toBe(false);
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('a long zoom is drawn sharp for a frame every REFRESH_MS', () => {
    const z = createZoomRaster(() => el, () => t);
    z.step();
    t += REFRESH_MS; z.step();
    expect(el.style.willChange).toBe(''); // this frame draws it sharp at the current size
    vi.advanceTimersByTime(20); // the next animation frame scales again
    expect(el.style.willChange).toBe('transform');
    z.dispose();
  });
});
