/**
 * BrandMark: the KRNL0 "Shift" mark, an isometric 2x2x2 cube of rounded tiles
 * with black gaps between the tiles. The artwork is the official SVG file, used as it is
 * (never redrawn); the app icons are rendered from the same file
 * (scripts/generate-icons.mjs).
 */

import mark from '../../assets/brand/shift.svg';

/** The mark's own proportions: 96 x 110. */
export const MARK_RATIO = 96 / 110;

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
