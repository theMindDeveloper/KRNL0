// The look of everything that floats over the board: cards (add or edit one
// thing), menus, pickers, small dialogs (theme-engine F31; owner, 2026-12-09:
// "you did not adjust the window popups for themes … make it clean and SOLID
// so new themes are easier").
//
// One contract (Decision 81). A floating surface (popover, context menu,
// submenu, dropdown list, date/time picker, dialog, toast) reads only these;
// a theme changes how every popup looks by setting them in its manifest, never
// by editing a component. Themes that set none get them from their own ramp in
// styles/tokens.css ("Floating surfaces"): one tonal step above the window,
// soft corners, no hairline box. floatingSurfaceGuard.test fails when a
// floating surface hard-codes its own colours.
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
//   --k-pop-pad        the inset of a menu's rows (tokens.css default)
//   --k-pop-row-radius a menu row's corner: the surface's minus that inset
//   --k-pop-scrim      what dims the board behind a dialog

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

/** A menu: the small surface with its rows inset (context menus, submenus, dropdown lists). */
export function menuSurface(): CSSProperties {
  return { ...floatingSurface(popRadiusSm(12)), padding: 'var(--k-pop-pad, 6px)' };
}

/** A dialog or card: the large surface. */
export function dialogSurface(): CSSProperties {
  return floatingSurface(popRadius(16));
}

/** A row in a menu, concentric with the menu's corner; `hover` fills it. */
export const ROW = {
  radius: 'var(--k-pop-row-radius, 6px)',
  hover: SURFACE.sel,
  /** A soft rule between groups (no hairline box around anything). */
  rule: SURFACE.line,
} as const;

/** What dims the board behind a dialog. */
export const SCRIM = 'var(--k-pop-scrim, rgba(0,0,0,0.45))';

/** The tokens a theme sets to style every popup (themes2026.test checks the 2026 themes set them all). */
export const SURFACE_TOKENS = ['--k-pop-bg', '--k-pop-line', '--k-pop-shadow', '--k-pop-radius', '--k-pop-radius-sm', '--k-pop-fill', '--k-pop-ctl', '--k-pop-sel', '--k-ctl-radius'] as const;
