// Fits the timer face into the space its window has left, so START and the
// task picker under it are never cut off (the station's Pomo slot is shorter
// than a face plus its controls: at 1280×800 START sat 148 px below the edge).
//
// The face keeps its own design and is scaled down as a whole. Below
// COMPACT_BELOW its small labels would drop under the 11 px floor (at 0.45 a
// 11 px label is 5 px), so the panel shows `compact` instead — big digits, a
// progress bar, one label — and returns to the face when there's room again.
// Measured with ResizeObserver; the face's natural height comes from
// offsetHeight, which a transform doesn't change, so there's no feedback loop.

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * The scale that fits a face `natural` px tall into `room` px (4 px spare:
 * big digits' line boxes run a little past their container). No floor above
 * what fits (owner, 2026-12-09: "this is unacceptable if something is
 * clipping"): a 0.45 floor let the face overflow a short window and lose its
 * top. Never below 0.1, never above 1.
 */
export function fitScale(natural: number, room: number): number {
  if (!(natural > 0) || !(room > 0)) return 1;
  if (natural <= room) return 1;
  return Math.max(0.1, Math.floor(((room - 4) / natural) * 100) / 100);
}
/** Under this the face's labels are too small to read: show the compact face. */
export const COMPACT_BELOW = 0.85;

/**
 * How many secondary rows a station Pomo of body height `h` px sheds so the
 * face, the time and START fit: 0 = none, 1 = "log past time", 2 = + the
 * cycles strip, 3 = + the session dots.
 */
export function compactLevelFor(h: number): 0 | 1 | 2 | 3 {
  return h >= 330 ? 0 : h >= 295 ? 1 : h >= 262 ? 2 : 3;
}

export function FaceFit({ children, grow = true }: { children: ReactNode; compact?: ReactNode; /** False: take only the face's own height, so the face and what follows it sit together in the middle. */ grow?: boolean }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  // The face you picked always stays: a short window scales it down, and when
  // its small labels would fall under the 11 px floor they are left out
  // (never drawn over the digits). No switch to another look on resize.
  const [labelsOff, setLabelsOff] = useState(false);
  const labelsOffRef = useRef(false);
  /** The face's natural height with its labels (kept while they are off). */
  const withLabelsRef = useRef(0);

  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i || typeof ResizeObserver === 'undefined') return;
    const fit = (): void => {
      const room = o.clientHeight;
      const cur = i.offsetHeight;
      if (!labelsOffRef.current) withLabelsRef.current = cur;
      const withLabels = withLabelsRef.current;
      if (withLabels <= 0 || room <= 0 || cur <= 0) return;
      const wantFull = fitScale(withLabels, room);
      const off = wantFull < COMPACT_BELOW;
      if (off !== labelsOffRef.current) {
        labelsOffRef.current = off;
        setLabelsOff(off);
        // Measure again once the face has re-laid out (its height may not change,
        // so the observer alone would not call back).
        requestAnimationFrame(fit);
      }
      const next = fitScale(off ? cur : withLabels, room);
      setScale((c) => (Math.abs(c - next) < 0.01 ? c : next));
    };
    const ro = new ResizeObserver(fit);
    ro.observe(o);
    ro.observe(i);
    fit();
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={outer}
      data-testid="pomo-face-fit"
      data-scale={scale}
      data-labels={labelsOff ? 'off' : undefined}
      // Takes what's left after the controls; never forces the window taller.
      style={{ flex: grow ? '1 1 auto' : '0 1 auto', minHeight: 0, overflow: 'hidden', display: 'flex', justifyContent: 'center' }}
    >
      <div
        ref={inner}
        data-face="full"
        style={{
          // Scaled from its top centre at the window's own width. It was widened
          // by 1/scale, but the clock's digits are sized from that width, so
          // widening made them grow as the face shrank and the face never fit
          // (owner, 2026-12-09: the digits were still cut off at the top).
          width: '100%',
          flexShrink: 0,
          // With room to spare the face sits in the middle of it (window-frame.md, Timer).
          alignSelf: scale >= 1 ? 'center' : 'flex-start',
          transform: scale < 1 ? `scale(${scale})` : undefined,
          transformOrigin: 'top center',
          // Labels inside the face are drawn at 11 px / scale, so after the
          // scale they still read at the 11 px floor (the big digits scale);
          // with no room for them they are left out.
          ['--face-label' as string]: labelsOff ? '0px' : `${(11 / scale).toFixed(2)}px`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * The face for a short window (FaceFit `compact`): the time at a size that
 * reads, a thin progress line, and one label — all at or above the 11 px floor.
 */
export function CompactFace({ time, label, pct }: { time: string; label: string; pct: number | null }) {
  return (
    <div data-testid="pomo-compact-face" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '2px 0' }}>
      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 34, lineHeight: 1, fontWeight: 300, letterSpacing: '-0.02em', color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{time}</span>
      {pct !== null && (
        <span aria-hidden style={{ width: '70%', height: 3, borderRadius: 2, background: 'color-mix(in srgb, var(--ink) 12%, transparent)', overflow: 'hidden' }}>
          <span style={{ display: 'block', height: '100%', width: `${Math.max(0, Math.min(100, pct))}%`, background: 'var(--acid)' }} />
        </span>
      )}
      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, lineHeight: 1.2, color: 'var(--ink-3)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>{label}</span>
    </div>
  );
}
