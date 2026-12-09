// The look of everything that floats over the board: cards (add or edit one
// thing), menus, pickers, small dialogs (theme-engine F31; owner, 2026-12-09:
// "you did not adjust the window popups for themes … make it clean and SOLID
// so new themes are easier").
//
// One contract, nine tokens. A floating surface reads only these; a theme
// changes how every popup looks by setting them in its manifest, never by
// editing a component. Each falls back to what the older styles always had
// (the ground colour, a paper-3 line, a deep shadow), so Pro, Paper and the
// legacy styles look exactly as before.
//
//   --k-pop-bg         the surface
//   --k-pop-line       its outline
//   --k-pop-shadow     its shadow
//   --k-pop-radius     its corner (cards, dialogs)
//   --k-pop-radius-sm  the corner of small menus and pickers
//   --k-pop-fill       a filled block inside it (a card's lines, a search field)
//   --k-pop-ctl        a control inside that block (time field, stepper, chip)
//   --k-pop-sel        the chosen row or option
//   --k-ctl-radius     the corner of controls inside it

import type { CSSProperties } from 'react';

export const SURFACE = {
  bg: 'var(--k-pop-bg, var(--paper))',
  line: 'var(--k-pop-line, var(--paper-3))',
  shadow: 'var(--k-pop-shadow, 0 16px 40px rgba(0,0,0,0.5))',
  fill: 'var(--k-pop-fill, var(--paper-2))',
  ctl: 'var(--k-pop-ctl, var(--paper-3))',
  sel: 'var(--k-pop-sel, var(--paper-3))',
} as const;

/** A corner that a theme can set, with the size this surface always had. */
export const popRadius = (fallbackPx: number): string => `var(--k-pop-radius, ${fallbackPx}px)`;
export const popRadiusSm = (fallbackPx: number): string => `var(--k-pop-radius-sm, ${fallbackPx}px)`;
export const ctlRadius = (fallbackPx: number): string => `var(--k-ctl-radius, ${fallbackPx}px)`;

/** The shell of a floating surface: its colour, outline, shadow and corner. */
export function floatingSurface(radius: string): CSSProperties {
  return { background: SURFACE.bg, border: `1px solid ${SURFACE.line}`, boxShadow: SURFACE.shadow, borderRadius: radius, color: 'var(--ink)' };
}

/** The tokens a theme sets to style every popup (themes2026.test checks the 2026 themes set them all). */
export const SURFACE_TOKENS = ['--k-pop-bg', '--k-pop-line', '--k-pop-shadow', '--k-pop-radius', '--k-pop-radius-sm', '--k-pop-fill', '--k-pop-ctl', '--k-pop-sel', '--k-ctl-radius'] as const;
