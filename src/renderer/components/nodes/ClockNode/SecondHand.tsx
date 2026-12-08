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

import { useEffect, useRef } from 'react';

export function TickingSecondHand({ cx, cy, testId }: { cx: number; cy: number; testId?: string }): JSX.Element {
  const ref = useRef<SVGGElement>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const set = (): void => {
      const d = new Date();
      ref.current?.setAttribute('transform', `rotate(${d.getSeconds() * 6} ${cx} ${cy})`);
      // The next whole second (a few ms late, so the hand never lands early).
      timer = setTimeout(set, 1005 - d.getMilliseconds());
    };
    set();
    return () => { if (timer) clearTimeout(timer); };
  }, [cx, cy]);
  return (
    <g ref={ref} data-testid={testId ?? 'clock-second-hand'} pointerEvents="none">
      {/* Drawn pointing at 12; the rotation does the rest. */}
      <line x1={cx} y1={cy + 14} x2={cx} y2={cy - 62} stroke="var(--rust)" strokeWidth={1} strokeLinecap="round" opacity={0.9} />
      <circle cx={cx} cy={cy - 60} r={2} fill="var(--rust)" />
    </g>
  );
}
