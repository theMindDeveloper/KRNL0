/**
 * BrandMark: the KRNL0 "Core four" mark, the four main windows (timer, to-do,
 * habits, terminal) in their four colours on a black tile. The artwork is the
 * official SVG file, used as it is (never redrawn); the app icons are rendered
 * from the same file (scripts/generate-icons.mjs).
 */

import mark from '../../assets/brand/core-four.svg';

/** The mark's own proportions: square. */
export const MARK_RATIO = 1;

export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <img
      data-testid="topbar-brand-mark"
      src={mark}
      alt=""
      aria-hidden
      draggable={false}
      width={size * MARK_RATIO}
      height={size}
      style={{ display: 'block', flexShrink: 0 }}
    />
  );
}
