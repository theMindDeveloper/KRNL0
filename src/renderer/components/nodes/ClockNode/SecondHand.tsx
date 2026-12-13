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
// Settings › Clock › Second hand (owner, 2026-12-08): "Sweep" turns the hand
// smoothly. It is NOT drawn here: rewriting the dial's SVG every frame cost
// ~2 ms of layer work on every frame of the whole page (measured: window drags
// in My layout stuttered with Sweep on). <SweepSecondHand> is a small SVG laid
// over the dial that the GPU turns with a CSS animation (one turn a minute,
// started at the current second): no work at all per frame. It is drawn again
// once the canvas zoom rests, so it is never soft after a zoom.

import { useEffect, useRef, useState } from 'react';
import { useStoreApi } from '@xyflow/react';
import { useBoardStore } from '../../../store/boardStore';

/** Degrees of the second hand at time `d`: whole seconds (tick) or with the milliseconds (sweep). */
export function secondHandAngle(d: Date, sweep: boolean): number {
  return (d.getSeconds() + (sweep ? d.getMilliseconds() / 1000 : 0)) * 6;
}

const reducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `overlay`: this dial has a <SweepSecondHand> over it (the main Clock); without one it always ticks. */
export function TickingSecondHand({ cx, cy, testId, overlay = false }: { cx: number; cy: number; testId?: string; overlay?: boolean }): JSX.Element | null {
  const ref = useRef<SVGGElement>(null);
  // In Sweep the overlay draws the hand (where the dial has one); here it ticks.
  const sweep = useBoardStore((s) => s.board?.clockSeconds === 'sweep') && overlay && !reducedMotion();
  useEffect(() => {
    const place = (d: Date): void => {
      ref.current?.setAttribute('transform', `rotate(${+secondHandAngle(d, sweep).toFixed(2)} ${cx} ${cy})`);
    };
    if (sweep) return undefined;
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
  if (sweep) return null;
  return (
    // The angle is on the element from its very first paint (owner, 2026-12-13: the hand
    // flashed at 12 while zooming): the timer above only moves it on from there.
    <g ref={ref} data-testid={testId ?? 'clock-second-hand'} pointerEvents="none" transform={`rotate(${secondHandAngle(new Date(), false)} ${cx} ${cy})`}>
      {/* Drawn pointing at 12; the rotation does the rest. */}
      {/* Thin and round-ended, from a short tail to the minute ticks (owner pick B). */}
      <line x1={cx} y1={cy + 14} x2={cx} y2={cy - 78} stroke="var(--rust)" strokeWidth={0.9} strokeLinecap="round" />
    </g>
  );
}

/** Seconds into the current minute, with the milliseconds. */
export function secondsIntoMinute(d: Date): number {
  return d.getSeconds() + d.getMilliseconds() / 1000;
}

/**
 * Sweep mode's hand: a square SVG with the dial's viewBox, laid over the dial
 * (position: absolute, inset: 0) and turned by the GPU around its middle (the
 * dial's centre). Rendered only in Sweep mode.
 */
export function SweepSecondHand({ viewBox, cx, cy }: { viewBox: string; cx: number; cy: number }): JSX.Element | null {
  const on = useBoardStore((s) => s.board?.clockSeconds === 'sweep') && !reducedMotion();
  const store = useStoreApi();
  // Started at the current second; again after the window was hidden, and once the zoom rests.
  const [epoch, setEpoch] = useState(() => secondsIntoMinute(new Date()));
  useEffect(() => {
    if (!on) return undefined;
    const restart = (): void => setEpoch(secondsIntoMinute(new Date()));
    const onVis = (): void => { if (document.visibilityState === 'visible') restart(); };
    document.addEventListener('visibilitychange', onVis);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = store.subscribe((st, prev) => {
      if (st.transform[2] === prev.transform[2]) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(restart, 180);
    });
    return () => { document.removeEventListener('visibilitychange', onVis); off(); if (timer) clearTimeout(timer); };
  }, [on, store]);
  if (!on) return null;
  return (
    <svg
      key={epoch}
      data-testid="clock-second-sweep"
      className="clock-sweep"
      viewBox={viewBox}
      aria-hidden
      // --m-turn: the angle without the animation. A new hand (key={epoch}: after
      // every zoom and when the window shows again) otherwise rested at the
      // property's initial 0deg, 12 o'clock, until its animation applied (owner,
      // 2026-12-13: the red hand flashed at 12 while zooming). The animation
      // takes over from the same angle.
      style={{ animationDelay: `-${epoch.toFixed(3)}s`, ['--m-turn' as string]: `${(epoch * 6).toFixed(2)}deg` }}
    >
      <line x1={cx} y1={cy + 14} x2={cx} y2={cy - 78} stroke="var(--rust)" strokeWidth={0.9} strokeLinecap="round" />
      <circle cx={cx} cy={cy} r={1.9} fill="var(--rust)" />
      <circle cx={cx} cy={cy} r={0.75} fill="var(--k-clock-face, var(--node-bg))" />
    </svg>
  );
}
