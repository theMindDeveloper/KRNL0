// The Clock's second hand (canvas-smoothness F8).
//
// It ticks once a second, like a quartz clock, set straight on the element
// (no React render, no CSS animation). Measured 2026-12-08 on the owner's
// board: a sweeping hand inside the SVG repainted the whole Clock on every
// frame (up to 218 a second on their screen) and made the canvas re-raster
// while the camera moved; moving it onto its own GPU layer instead made
// Chromium promote ~20 more canvas elements to layers ("overlaps other
// composited content"), which slowed every pan and zoom frame. One repaint a
// second costs neither.
//
// Settings › Clock › Second hand (owner, 2026-12-08): "Sweep" moves it every
// frame instead, still set straight on the element (never a CSS animation or a
// GPU layer of its own, which would make it soft after a zoom). It repaints the
// Clock each frame, so it is the owner's choice, not the default.

import { useEffect, useRef } from 'react';
import { useBoardStore } from '../../../store/boardStore';

/** Degrees of the second hand at time `d`: whole seconds (tick) or with the milliseconds (sweep). */
export function secondHandAngle(d: Date, sweep: boolean): number {
  return (d.getSeconds() + (sweep ? d.getMilliseconds() / 1000 : 0)) * 6;
}

export function TickingSecondHand({ cx, cy, testId }: { cx: number; cy: number; testId?: string }): JSX.Element {
  const ref = useRef<SVGGElement>(null);
  const sweep = useBoardStore((s) => s.board?.clockSeconds === 'sweep');
  useEffect(() => {
    const place = (d: Date): void => {
      ref.current?.setAttribute('transform', `rotate(${+secondHandAngle(d, sweep).toFixed(2)} ${cx} ${cy})`);
    };
    if (sweep) {
      // Every frame the browser draws (none while the window is hidden).
      let raf = 0;
      const frame = (): void => { place(new Date()); raf = requestAnimationFrame(frame); };
      frame();
      return () => cancelAnimationFrame(raf);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const set = (): void => {
      const d = new Date();
      place(d);
      // The next whole second (a few ms late, so the hand never lands early).
      timer = setTimeout(set, 1005 - d.getMilliseconds());
    };
    set();
    return () => { if (timer) clearTimeout(timer); };
  }, [cx, cy, sweep]);
  return (
    <g ref={ref} data-testid={testId ?? 'clock-second-hand'} pointerEvents="none">
      {/* Drawn pointing at 12; the rotation does the rest. */}
      {/* Thin and round-ended, from a short tail to the minute ticks (owner pick B). */}
      <line x1={cx} y1={cy + 14} x2={cx} y2={cy - 78} stroke="var(--rust)" strokeWidth={0.9} strokeLinecap="round" />
    </g>
  );
}
