// The Timer face's row: the room its window has left after START and the task
// picker under it, so those are never cut off (the station's Pomo slot is
// shorter than a face plus its controls: at 1280x800 START sat 148 px below the
// edge).
//
// Since 0.21.2 the fit is CSS only: the row is a size container that takes the
// free height, and the clock sizes its figures from it (clockFit in
// ObserveDash.tsx). It used to measure the face with a ResizeObserver and
// scale it with a transform; during My layout's animated resize that lagged a
// frame and the figures grew, shrank and snapped.

import type { ReactNode } from 'react';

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

export function FaceFit({ children, row }: { children: ReactNode; compact?: ReactNode; /** Kept for callers; the row always takes the room it is given. */ grow?: boolean; /** The row's max-height (clockFit().row): the room the figures need at the window's width. */ row?: string | undefined }) {
  // Pure CSS (0.21.2): the row takes the height the other rows leave (flex,
  // never its content) up to `row`, and is a size container, so the clock's
  // figures size from its height in cqh in the same layout pass as the
  // window's own resize. No ResizeObserver, no scale(): a measured fit lagged a
  // frame behind My layout's animated resize and the figures grew, shrank and
  // snapped. No transform either (Decision 65: it blurs on the zoomed canvas).
  return (
    <div
      data-testid="pomo-face-fit"
      style={{
        flex: '1 1 0px',
        minHeight: 0,
        maxHeight: row,
        overflow: 'hidden',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        container: 'pomoface / size',
      }}
    >
      <div
        data-face="full"
        // At the window's own width: the clock's digits are sized from it.
        style={{ width: '100%', flexShrink: 0 }}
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
