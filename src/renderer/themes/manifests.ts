/**
 * Theme manifests, one per frame style (ADR 0009).
 *
 * CLASSIC_K holds the `--k-*` tokens that replace hard-coded literals. Their
 * Classic values equal the literals they replaced, so Classic — the original
 * green look and the default — renders exactly as before (requirement F3).
 *
 * Phase 1: Classic and Pro carry full manifests. The six legacy styles still
 * get their component colours from chassis.css; their manifests start from the
 * Classic `--k-*` set and are filled in during phase 4.
 */

import type { FrameStyleId } from '../../shared/frameStyles';
import type { ClockSkin, ThemeManifest, TokenMap, XtermColors } from './types';

/** Classic dial: no bezel, line hands, bare readout — exactly today's clock. */
export const CLASSIC_CLOCK: ClockSkin = { bezel: 'none', hand: 'line', readoutWindow: false };

export const CLASSIC_K: TokenMap = {
  '--k-now': '#ef4444',
  // Decision 55 — hour and day lines you can read, in every theme.
  '--k-cal-grid': 'color-mix(in srgb, var(--ink) 11%, transparent)',
  // Decision 55 — today's column is a neutral lift, not an olive wash.
  '--k-cal-today': 'color-mix(in srgb, var(--ink) 3.5%, transparent)',
  '--k-pointer-core': '#fff5ec',
  '--k-mother-radius': '8px',
  '--k-mother-wash': 'linear-gradient(180deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0) 30%)',
  '--k-mother-shadow': '0 2px 8px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.04)',
  '--k-term-border': '#2a241c',
};

const CLASSIC_XTERM: XtermColors = {
  background: '#05040a',
  foreground: '#d4cfc0',
  cursor: '#c9f158',
  cursorAccent: '#0e0d0b',
};

// Decision 57 — Analytics follows the theme in Classic too (it kept a fixed
// dark slate, even in the light theme).
const legacy = (): ThemeManifest => ({
  tokens: { light: { ...CLASSIC_K, ...AN_THEMED }, dark: { ...CLASSIC_K, ...AN_THEMED } },
  components: { pomo: {}, clock: CLASSIC_CLOCK, terminal: { xterm: { light: CLASSIC_XTERM, dark: CLASSIC_XTERM } } },
  slots: { panelToggles: 'topbar' },
});

/**
 * Analytics node palette for non-Classic styles: follow the style's own
 * surfaces and ink instead of the fixed dark slate Classic keeps.
 */
const AN_THEMED: TokenMap = {
  '--k-an-bg': 'var(--node-bg)', '--k-an-bg-2': 'var(--node-bg)', '--k-an-bg-2b': 'var(--paper-2)', '--k-an-bg-3': 'var(--paper-2)',
  '--k-an-line': 'var(--paper-3)', '--k-an-line-2': 'var(--paper-3)', '--k-an-line-3': 'var(--paper-3)',
  '--k-an-ink': 'var(--ink)', '--k-an-ink-1': 'var(--ink)', '--k-an-ink-2': 'var(--ink-2)', '--k-an-ink-2b': 'var(--ink-3)',
  '--k-an-ink-3': 'var(--ink-3)', '--k-an-ink-4': 'var(--ink-4)', '--k-an-warm': 'var(--rust)',
  '--k-an-tile': 'var(--paper-2)', '--k-an-tab-end': 'var(--paper-2)',
  // Text that sits on the accent / accent used as text: follow the style's
  // own readable pair instead of the slate defaults.
  '--k-an-on-accent': 'var(--ink-on-bright)', '--k-an-accent-ink': 'var(--acid-ink, var(--acid))',
};

/** Pro — matte graphite, one lit acid accent (design drafts "Pro screens"). */
const PRO_DARK: TokenMap = {
  ...AN_THEMED,
  '--paper': '#0b0b0b',
  '--paper-2': '#141414',
  '--paper-3': '#262626',
  '--node-bg': '#181818',
  '--ink': '#f2f2f2',
  '--ink-2': '#e6e6e6',
  '--ink-3': '#a8a8a8',
  '--ink-4': '#949494',
  '--acid': '#c9f158',
  '--acid-glow': '#d8ff6e',
  '--spine': '#7ea22b',
  '--spine-hot': '#a8d244',
  '--rust': '#ee8466',
  '--rust-deep': '#d05f47',
  '--cyan': '#22d3ee',
  '--cyan-glow': '#67e8f9',
  '--purple': '#a78bfa',
  '--term-bg': '#0b0b10',
  '--term-bg-2': '#15151b',
  '--term-fg': '#c9cfc6',
  '--term-dim': '#808080',
  '--grid': 'rgba(255, 255, 255, 0.05)',
  '--grid-strong': 'rgba(255, 255, 255, 0.11)',
  // Frames are just an outline in every style (owner, 2026-12-03).
  '--frame-edge': 'rgba(255, 255, 255, 0.30)',
  '--frame-bg': 'transparent',
  '--frame-shadow': 'none',
  '--btn-primary-bg': 'var(--acid)',
  '--btn-primary-bg-hover': '#d8ff6e',
  '--btn-primary-fg': '#1a1612',
  '--btn-primary-ring': 'color-mix(in srgb, var(--acid) 45%, transparent)',
  '--k-now': '#ef4444',
  // Decision 55 — hour lines you can read on #161616 (they were #202020).
  '--k-cal-grid': '#2c2c2c',
  '--k-cal-today': 'color-mix(in srgb, var(--ink) 3.5%, transparent)',
  '--k-pointer-core': '#fff5ec',
  '--k-mother-radius': '6px',
  '--k-mother-wash': 'linear-gradient(180deg, rgba(255,255,255,0.025) 0%, rgba(255,255,255,0) 18%)',
  '--k-mother-shadow': 'inset 0 1px 0 rgba(255,255,255,0.05), 0 0 0 1px #070707, 0 24px 48px rgba(0,0,0,0.5)',
  '--k-term-border': '#070707',
  '--k-clock-bezel': '#0d0d0d',
  '--k-clock-bezel-edge': '#050505',
  '--k-clock-face': '#161616',
  '--k-clock-face-edge': '#262626',
  '--k-clock-track': '#1e1e1e',
  '--k-clock-tick-major': '#bdbdbd',
  '--k-clock-tick-minor': '#3a3a3a',
  '--k-clock-num': '#8c8c8c',
  '--k-clock-hand': '#ededed',
  '--k-clock-readout': '#9a9a9a',
};

/**
 * Pro light — the same matte, squared-off frame in daylight: cool light-grey
 * panels, graphite ink, and the one lime accent kept as a fill (dark text on
 * it) with deep green where it is text. The terminal stays dark, as in every
 * style.
 */
const PRO_LIGHT: TokenMap = {
  ...AN_THEMED,
  '--paper': '#ebebe8',
  '--paper-2': '#e1e1dd',
  '--paper-3': '#cdcdc8',
  '--node-bg': '#f7f7f5',
  '--ink': '#141414',
  '--ink-2': '#2b2b2b',
  '--ink-3': '#4c4c4c',
  '--ink-4': '#5c5c5c',
  '--ink-on-bright': '#141414',
  '--acid': '#c9f158',
  '--acid-ink': '#3f5c0a',
  '--accent-on-dark': 'var(--acid)',
  '--acid-glow': '#b5dd3c',
  '--acid-faint': 'rgba(94, 125, 29, 0.10)',
  '--spine': '#5e7d1d',
  '--spine-hot': '#7ea22b',
  '--rust': '#c4512f',
  '--rust-deep': '#a83e2a',
  '--cyan': '#0e7490',
  '--cyan-glow': '#0891b2',
  '--purple': '#6d4fd6',
  '--term-bg': '#0b0b10',
  '--term-bg-2': '#15151b',
  '--term-fg': '#c9cfc6',
  '--term-dim': '#808080',
  '--grid': 'rgba(0, 0, 0, 0.06)',
  '--grid-strong': 'rgba(0, 0, 0, 0.12)',
  '--frame-edge': 'rgba(0, 0, 0, 0.40)',
  '--frame-bg': 'transparent',
  '--frame-shadow': 'none',
  '--btn-primary-bg': '#141414',
  '--btn-primary-bg-hover': '#2b2b2b',
  '--btn-primary-fg': 'var(--acid)',
  '--btn-primary-ring': 'rgba(94, 125, 29, 0.40)',
  '--k-now': '#dc2626',
  '--k-cal-grid': '#e2e2de',
  '--k-cal-today': 'color-mix(in srgb, var(--ink) 3.5%, transparent)',
  '--k-pointer-core': '#fff5ec',
  '--k-mother-radius': '6px',
  '--k-mother-wash': 'linear-gradient(180deg, rgba(255,255,255,0.6) 0%, rgba(255,255,255,0) 18%)',
  // No inset highlight: at 90% white it drew a bright crescent inside each rounded corner.
  '--k-mother-shadow': '0 0 0 1px #cfcfca, 0 18px 36px rgba(0,0,0,0.10)',
  '--k-term-border': '#1a1a1a',
  '--k-clock-bezel': '#e6e6e2',
  '--k-clock-bezel-edge': '#cdcdc8',
  '--k-clock-face': '#fbfbf9',
  '--k-clock-face-edge': '#d4d4cf',
  '--k-clock-track': '#ebebe8',
  '--k-clock-tick-major': '#3a3a3a',
  '--k-clock-tick-minor': '#c2c2bd',
  '--k-clock-num': '#5c5c5c',
  '--k-clock-hand': '#141414',
  '--k-clock-readout': '#5c5c5c',
};

const PRO: ThemeManifest = {
  tokens: { light: PRO_LIGHT, dark: PRO_DARK },
  components: {
    // No face of its own: the Timer shows its standard clock (window-frame.md, Timer A).
    pomo: {},
    clock: { bezel: 'ring', hand: 'line', readoutWindow: true },
    terminal: { xterm: { dark: { background: '#0b0b10', foreground: '#c9cfc6', cursor: '#c9f158', cursorAccent: '#0b0b10' } } },
  },
  slots: { panelToggles: 'topbar' },
};

// ── Legacy styles (phase 4) ──────────────────────────────────────────────────
// Palettes moved here from the `[data-dock] .mother-frame` blocks in
// chassis.css so they apply on <html> and reach every node, not only mothers.

const k = (extra: Record<`--${string}`, string>): TokenMap => ({ ...CLASSIC_K, ...AN_THEMED, ...extra });

const SYNTH_DARK: TokenMap = k({
  '--paper': '#1c1812', '--paper-2': '#221e18', '--paper-3': '#3a352c', '--node-bg': '#221e18',
  '--ink': '#ece4d0', '--ink-2': '#d8d0bc', '--ink-3': '#b3aa94', '--ink-4': '#9a917d',
  '--rust': '#ff8a4c', '--cyan': '#4fd6e0', '--purple': '#b9a0ff',
  '--grid': 'rgba(236, 228, 208, 0.07)', '--grid-strong': 'rgba(236, 228, 208, 0.14)',
  '--k-cal-grid': '#2a261f', '--k-term-border': '#0e0c09',
  '--k-clock-bezel': '#14110d', '--k-clock-bezel-hi': '#8a8478', '--k-clock-bezel-lo': '#1c1813',
  '--k-clock-face': '#1c1914', '--k-clock-face-edge': '#3a352c', '--k-clock-track': '#2a261f',
  '--k-clock-tick-major': '#d8d0bc', '--k-clock-tick-minor': '#3a352c', '--k-clock-num': '#a39a86',
  '--k-clock-hand': '#ece4d0', '--k-clock-readout': '#a39a86',
  '--k-vu-low': '#9be34a', '--k-vu-mid': '#ffd54a', '--k-vu-high': '#ff6a3d',
});

const TELEMETRY_DARK: TokenMap = k({
  '--k-clock-font': "'VT323', monospace", '--k-lcd-font': "'VT323', monospace",
  '--paper': '#0a0905', '--paper-2': '#12110a', '--paper-3': 'color-mix(in srgb, var(--acid) 22%, transparent)', '--node-bg': '#0d0c07',
  '--ink': '#d9f2a0', '--ink-2': '#c3db8a', '--ink-3': '#8fa560', '--ink-4': '#7f9452',
  '--rust': '#ff7a4a', '--cyan': '#67e8f9', '--purple': '#b4a0ff',
  '--grid': 'color-mix(in srgb, var(--acid) 7%, transparent)', '--grid-strong': 'color-mix(in srgb, var(--acid) 14%, transparent)',
  '--k-cal-grid': 'color-mix(in srgb, var(--acid) 10%, transparent)', '--k-cal-today': 'color-mix(in srgb, var(--acid) 7%, transparent)',
  '--k-term-border': 'color-mix(in srgb, var(--acid) 25%, transparent)',
  '--k-clock-bezel': '#060603', '--k-clock-bezel-edge': 'color-mix(in srgb, var(--acid) 45%, transparent)',
  '--k-clock-face': '#080805', '--k-clock-face-edge': 'color-mix(in srgb, var(--acid) 30%, transparent)', '--k-clock-track': 'color-mix(in srgb, var(--acid) 8%, transparent)',
  '--k-clock-tick-major': 'var(--acid)', '--k-clock-tick-minor': 'color-mix(in srgb, var(--acid) 25%, transparent)', '--k-clock-num': '#7f9452',
  '--k-clock-hand': 'var(--acid)', '--k-clock-readout': 'var(--acid)',
});

const KRNL_DOCK_DARK: TokenMap = k({
  '--k-clock-font': "'VT323', monospace", '--k-lcd-font': "'VT323', monospace",
  '--paper': '#14130f', '--paper-2': '#1f1d18', '--paper-3': '#2f2b24', '--node-bg': '#1c1a13',
  '--ink': '#f4efe2', '--ink-2': '#ddd6c6', '--ink-3': '#b3aa94', '--ink-4': '#9a917d',
  '--acid': '#b8d957', '--rust': '#ff5a3c', '--cyan': '#7ec8e3',
  '--k-clock-bezel': '#0f100d', '--k-clock-bezel-hi': '#9a9d94', '--k-clock-bezel-lo': '#252823',
  '--k-clock-face': '#141512', '--k-clock-face-edge': '#3a3d36', '--k-clock-track': '#1f211b',
  '--k-clock-tick-major': '#e8e4d4', '--k-clock-tick-minor': '#3a3d36', '--k-clock-num': '#9a9a88',
  '--k-clock-hand': '#d9a23a', '--k-clock-readout': '#b8d957',
});

const BLUEPRINT_LIGHT: TokenMap = k({
  '--paper': '#f0e6cc', '--paper-2': '#e2d6b6', '--paper-3': '#c8bb99', '--node-bg': '#f8eed4',
  '--ink': '#1f2a3a', '--ink-2': 'rgba(31, 42, 58, 0.82)', '--ink-3': 'rgba(31, 42, 58, 0.78)', '--ink-4': 'rgba(31, 42, 58, 0.66)',
  '--ink-on-bright': '#f8eed4', '--acid': '#52701a', '--acid-ink': '#3f5612', '--accent-on-dark': '#a8d05a',
  '--btn-primary-bg': '#1f2a3a', '--btn-primary-bg-hover': '#2c3b52', '--btn-primary-fg': '#f8eed4',
  '--k-status-ok': '#a8d05a', '--acid-glow': '#7ea22b', '--acid-faint': 'rgba(94, 125, 29, 0.10)',
  '--spine': '#5e7d1d', '--spine-hot': '#7ea22b', '--rust': '#c8553d', '--rust-deep': '#a83e2a', '--cyan': '#2f4012',
  '--frame-bg': 'transparent', '--frame-edge': 'rgba(94, 125, 29, 0.42)',
  '--k-cal-grid': 'rgba(94, 125, 29, 0.22)', '--k-cal-today': 'rgba(94, 125, 29, 0.07)',
  '--k-clock-face': 'transparent', '--k-clock-face-edge': '#5e7d1d', '--k-clock-bezel-edge': '#5e7d1d', '--k-clock-track': 'rgba(94, 125, 29, 0.14)',
  '--k-clock-tick-major': '#1f2a3a', '--k-clock-tick-minor': 'rgba(31, 42, 58, 0.35)', '--k-clock-num': 'rgba(31, 42, 58, 0.7)',
  '--k-clock-hand': '#1f2a3a', '--k-clock-readout': 'rgba(31, 42, 58, 0.7)',
});

const BLUEPRINT_DARK: TokenMap = k({
  '--paper': '#0c1a2e', '--paper-2': '#142441', '--paper-3': '#1e3358', '--node-bg': '#0e1c34',
  '--ink': '#d8eaff', '--ink-2': 'rgba(216, 234, 255, 0.78)', '--ink-3': 'rgba(216, 234, 255, 0.74)', '--ink-4': 'rgba(216, 234, 255, 0.62)',
  '--ink-on-bright': '#0a1525', '--acid': '#7ec8e3', '--accent-on-dark': '#7ec8e3', '--acid-glow': '#a8e0ff', '--acid-faint': 'rgba(126, 200, 227, 0.12)',
  '--spine': '#7ec8e3', '--spine-hot': '#a8e0ff', '--rust': '#e87a5f', '--rust-deep': '#c8553d', '--cyan': '#7ec8e3',
  '--frame-bg': 'transparent', '--frame-edge': 'rgba(126, 200, 227, 0.40)',
  '--k-cal-grid': 'rgba(126, 200, 227, 0.16)', '--k-cal-today': 'rgba(241, 196, 99, 0.06)', '--k-term-border': 'rgba(126, 200, 227, 0.4)',
  '--k-clock-face': 'transparent', '--k-clock-face-edge': '#7ec8e3', '--k-clock-bezel-edge': '#7ec8e3', '--k-clock-track': 'rgba(126, 200, 227, 0.12)',
  '--k-clock-tick-major': '#cfe7ff', '--k-clock-tick-minor': 'rgba(126, 200, 227, 0.35)', '--k-clock-num': '#7f9bb8',
  '--k-clock-hand': '#cfe7ff', '--k-clock-readout': '#7f9bb8',
});

const MAC_LIGHT: TokenMap = k({
  '--font-mono': "'Pixelify Sans', 'JetBrains Mono', monospace", '--font-sans': "'Pixelify Sans', 'JetBrains Mono', monospace", '--k-clock-font': "'Pixelify Sans', monospace",
  // Modern-retro: off-white windows and charcoal ink instead of 1-bit black.
  '--paper': '#f4f3ef', '--paper-2': '#ecebe6', '--paper-3': '#d6d4cd', '--node-bg': '#fbfbf8',
  '--ink': '#1d1d1f', '--ink-2': '#2c2c2e', '--ink-3': 'rgba(29, 29, 31, 0.78)', '--ink-4': 'rgba(29, 29, 31, 0.66)',
  '--ink-on-bright': '#fbfbf8', '--acid': '#1d1d1f', '--acid-ink': '#1d1d1f', '--accent-on-dark': '#fbfbf8',
  /* acid is black here, so text on it is paper and the primary button inverts. */
  '--btn-primary-bg': '#1d1d1f', '--btn-primary-bg-hover': '#3a3a3c', '--btn-primary-fg': '#fbfbf8',
  // Finder footer: light bar, ink text.
  '--k-status-bg': '#fbfbf8', '--k-status-line': 'rgba(29, 29, 31, 0.35)', '--k-status-label': 'rgba(29, 29, 31, 0.66)',
  '--k-status-value': '#1d1d1f', '--k-status-ok': '#1d1d1f', '--k-status-warn': '#8a2a10', '--acid-glow': '#2a2a2a', '--acid-faint': 'rgba(5, 5, 5, 0.10)',
  '--spine': '#1f1f1f', '--spine-hot': '#050505', '--rust': '#2a1a14', '--rust-deep': '#050505', '--cyan': '#050505', '--plum': '#1f1f1f',
  '--frame-bg': 'transparent', '--frame-edge': 'rgba(5, 5, 5, 0.55)',
  '--k-now': '#050505', '--k-cal-grid': 'rgba(5, 5, 5, 0.25)', '--k-cal-today': 'rgba(5, 5, 5, 0.06)', '--k-pointer-core': '#fffbe8',
  '--k-term-border': '#050505',
  '--k-clock-bezel': '#fffbe8', '--k-clock-face': '#fffbe8', '--k-clock-face-edge': '#050505', '--k-clock-track': '#e6dcbc',
  '--k-clock-tick-major': '#050505', '--k-clock-tick-minor': '#050505', '--k-clock-num': '#050505',
  '--k-clock-hand': '#050505', '--k-clock-readout': '#050505',
});

const MAC_DARK: TokenMap = k({
  '--font-mono': "'Pixelify Sans', 'JetBrains Mono', monospace", '--font-sans': "'Pixelify Sans', 'JetBrains Mono', monospace", '--k-clock-font': "'Pixelify Sans', monospace",
  '--paper': '#14110c', '--paper-2': '#1f1b14', '--paper-3': '#2c261c', '--node-bg': '#0a0807',
  '--ink': '#f5efde', '--ink-2': '#d4cdb8', '--ink-3': 'rgba(245, 239, 222, 0.76)', '--ink-4': 'rgba(245, 239, 222, 0.62)',
  '--ink-on-bright': '#0a0807', '--acid': '#f5efde', '--accent-on-dark': '#f5efde', '--acid-glow': '#ffffff', '--acid-faint': 'rgba(245, 239, 222, 0.10)',
  '--spine': '#d4cdb8', '--spine-hot': '#f5efde', '--rust': '#e8d8b0', '--rust-deep': '#f5efde', '--cyan': '#f5efde', '--plum': '#d4cdb8',
  '--frame-bg': 'transparent', '--frame-edge': 'rgba(245, 239, 222, 0.40)',
  '--k-now': '#f5efde', '--k-cal-grid': 'rgba(245, 239, 222, 0.2)', '--k-cal-today': 'rgba(245, 239, 222, 0.06)', '--k-pointer-core': '#0a0807',
  '--k-term-border': '#f5efde',
  '--k-clock-bezel': '#0a0807', '--k-clock-face': '#0a0807', '--k-clock-face-edge': '#f5efde', '--k-clock-track': '#2c261c',
  '--k-clock-tick-major': '#f5efde', '--k-clock-tick-minor': '#f5efde', '--k-clock-num': '#f5efde',
  '--k-clock-hand': '#f5efde', '--k-clock-readout': '#f5efde',
});

const SUBMARINE_DARK: TokenMap = k({
  '--k-lcd-font': "'VT323', monospace",
  '--paper': '#1a1410', '--paper-2': '#261c14', '--paper-3': '#38291c', '--node-bg': '#110a06',
  '--ink': '#d4c69e', '--ink-2': 'rgba(212, 198, 158, 0.82)', '--ink-3': 'rgba(212, 198, 158, 0.80)', '--ink-4': 'rgba(212, 198, 158, 0.66)',
  '--ink-on-bright': '#1a1408', '--acid': '#f0b850', '--accent-on-dark': '#f0b850', '--acid-glow': '#f0d090', '--acid-faint': 'rgba(240, 184, 80, 0.12)',
  '--spine': '#b88a3a', '--spine-hot': '#f0b850', '--rust': '#ff6450', '--rust-deep': '#c8553d', '--cyan': '#8aff5a', '--plum': '#e8d8a8',
  '--frame-bg': 'transparent', '--frame-edge': 'rgba(232, 200, 118, 0.40)',
  '--k-now': '#ff6450', '--k-cal-grid': 'rgba(184, 138, 58, 0.16)', '--k-cal-today': 'rgba(240, 184, 80, 0.06)', '--k-term-border': '#3a2a0e',
  '--k-clock-bezel': '#0a0805', '--k-clock-face': '#0d0a06', '--k-clock-face-edge': 'rgba(232, 200, 118, 0.25)', '--k-clock-track': '#1c140c',
  '--k-clock-tick-major': '#e8d8a8', '--k-clock-tick-minor': '#5a4a30', '--k-clock-num': '#e8d8a8',
  '--k-clock-hand': '#f0b850', '--k-clock-readout': '#a8956a',
});

const xt = (background: string, foreground: string, cursor: string): XtermColors => ({ background, foreground, cursor, cursorAccent: background });

/** Bundled fonts (Fontsource packages) — loaded on demand per style (F10). */
const fonts = {
  vt323: () => import('@fontsource/vt323/400.css'),
  stencil: () => Promise.all([import('@fontsource/stardos-stencil/400.css'), import('@fontsource/stardos-stencil/700.css')]),
  pixel: () => Promise.all([import('@fontsource/pixelify-sans/400.css'), import('@fontsource/pixelify-sans/700.css')]),
};

// ── The 2026 themes (owner, 2026-12-09: four dark themes, "be creative", no
// gradients). Each has one idea and keeps the chrome quiet: neutral surfaces
// in tone steps, one accent used rarely, nothing glows. Shapes and the one
// material each theme owns live in styles/themes-2026.css.

/** A dark ramp: ground, raised, control, line, the window, then three text roles. */
const ramp = (g: string, raised: string, control: string, win: string, ink: [string, string, string, string]): TokenMap => ({
  '--paper': g, '--paper-2': raised, '--paper-3': control, '--node-bg': win,
  '--ink': ink[0], '--ink-2': ink[1], '--ink-3': ink[2], '--ink-4': ink[3],
});
const font = (f: string): TokenMap => ({ '--font-sans': f, '--font-read': f, '--font-mono': f, '--k-clock-font': f, '--font-clock': f });
const accent = (hex: string, on: string): TokenMap => ({
  '--acid': hex, '--acid-glow': `color-mix(in srgb, ${hex} 80%, white)`, '--acid-ink': hex,
  '--acid-faint': `color-mix(in srgb, ${hex} 6%, transparent)`, '--spine': hex, '--spine-hot': `color-mix(in srgb, ${hex} 80%, white)`,
  '--on-acid': on, '--ink-on-bright': on,
});
const QUIET: TokenMap = {
  '--frame-bg': 'transparent', '--frame-shadow': 'none',
  '--k-mother-wash': 'none', '--k-mother-shadow': 'none', '--k-term-border': 'transparent',
  '--k-status-line': 'transparent', '--k-pointer-core': '#ffffff',
  '--k-clock-bezel': 'transparent', '--k-clock-bezel-edge': 'transparent', '--k-clock-face-edge': 'transparent',
  '--btn-primary-ring': 'transparent',
};

/**
 * Cinema — a pro editing app at night (the dark of Apple's pro apps): mid
 * graphite panels with a light top edge, toolbar-like headers, a lit thumb in
 * the segmented switch, push buttons with a soft top edge, the system font
 * (SF Pro on a Mac), system blue on the main action.
 */
const CINEMA_DARK: TokenMap = {
  ...AN_THEMED, ...QUIET,
  ...ramp('#161618', '#2c2c2f', '#3a3a3d', '#202022', ['#f2f2f4', '#d6d6da', '#b4b4b9', '#a0a0a5']),
  ...font("-apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, 'Segoe UI Variable Text', 'Segoe UI', sans-serif"),
  ...accent('#0a6ee0', '#ffffff'), '--acid-ink': '#4aa3ff', '--accent-on-dark': '#4aa3ff',
  '--rust': '#ffc24b', '--rust-deep': '#e8a33a', '--cyan': '#64d2ff', '--cyan-glow': '#8ce0ff', '--purple': '#bf8cff',
  '--term-bg': '#121214', '--term-bg-2': '#202022', '--term-fg': '#d6d6da', '--term-dim': '#8e8e93',
  '--grid': 'rgba(242, 242, 244, 0.045)', '--grid-strong': 'rgba(242, 242, 244, 0.09)',
  '--frame-edge': 'rgba(242, 242, 244, 0.22)',
  '--btn-primary-bg': 'var(--acid)', '--btn-primary-bg-hover': 'var(--acid-glow)', '--btn-primary-fg': 'var(--on-acid)',
  '--k-status-bg': '#1c1c1e', '--k-now': '#ffc24b',
  '--k-cal-grid': '#2a2a2d', '--k-cal-today': 'rgba(10, 132, 255, 0.05)',
  '--k-mother-radius': '12px',
  '--k-mother-shadow': 'inset 0 1px 0 rgba(255, 255, 255, 0.07), 0 0 0 1px rgba(0, 0, 0, 0.55)',
  '--k-clock-face': '#1a1a1c', '--k-clock-track': '#2a2a2d', '--k-clock-tick-major': '#e5e5ea', '--k-clock-tick-minor': '#48484c',
  '--k-clock-num': '#a1a1a6', '--k-clock-hand': '#f2f2f4', '--k-clock-readout': '#a1a1a6',
};

/**
 * Tonal — Android's Material 3 taken calm: neutral tonal containers stepped by
 * level, big soft windows against full pills, Roboto Flex, one clear blue.
 */
const TONAL_DARK: TokenMap = {
  ...AN_THEMED, ...QUIET,
  ...ramp('#111214', '#25262a', '#303237', '#1b1c1f', ['#eceef1', '#d7d9de', '#b2b5bc', '#9599a1']),
  ...font("'Roboto Flex Variable', 'Roboto', system-ui, sans-serif"),
  ...accent('#9ecaff', '#062541'),
  '--rust': '#e9c08b', '--rust-deep': '#d6a86c', '--cyan': '#80d5d4', '--cyan-glow': '#a3e7e6', '--purple': '#c6c2f2',
  '--term-bg': '#0c0d0f', '--term-bg-2': '#1b1c1f', '--term-fg': '#d7d9de', '--term-dim': '#9599a1',
  '--grid': 'rgba(236, 238, 241, 0.045)', '--grid-strong': 'rgba(236, 238, 241, 0.09)',
  '--frame-edge': 'rgba(236, 238, 241, 0.22)',
  '--btn-primary-bg': 'var(--acid)', '--btn-primary-bg-hover': 'var(--acid-glow)', '--btn-primary-fg': 'var(--on-acid)',
  '--k-status-bg': '#111214', '--k-now': '#e9c08b',
  '--k-cal-grid': '#27282c', '--k-cal-today': 'rgba(236, 238, 241, 0.025)',
  '--k-mother-radius': '24px',
  '--k-clock-face': '#25262a', '--k-clock-track': '#303237', '--k-clock-tick-major': '#d7d9de', '--k-clock-tick-minor': '#45484e',
  '--k-clock-num': '#b2b5bc', '--k-clock-hand': '#eceef1', '--k-clock-readout': '#b2b5bc',
};

/**
 * Studio — black and white, like a well-made instrument: pure black
 * ground, soft black windows, switches that behave like hardware keys (the
 * pressed one inverts to white), round icon keys with a fine ring; no colour in
 * the chrome at all: white is the accent (the main action, today, now). Instrument Sans.
 */
const STUDIO_DARK: TokenMap = {
  ...AN_THEMED, ...QUIET,
  ...ramp('#000000', '#1a1a1a', '#262626', '#0f0f0f', ['#f5f5f3', '#deded9', '#b3b3ae', '#93938e']),
  ...font("'Instrument Sans Variable', 'Instrument Sans', system-ui, sans-serif"),
  ...accent('#f5f5f3', '#000000'),
  '--rust': '#f5f5f3', '--rust-deep': '#cfcfca', '--cyan': '#8fd3e8', '--cyan-glow': '#b0e2f0', '--purple': '#c9b8ff',
  '--term-bg': '#050505', '--term-bg-2': '#0f0f0f', '--term-fg': '#deded9', '--term-dim': '#93938e',
  '--grid': 'rgba(255, 255, 255, 0.05)', '--grid-strong': 'rgba(255, 255, 255, 0.10)',
  '--frame-edge': 'rgba(255, 255, 255, 0.24)',
  '--btn-primary-bg': 'var(--acid)', '--btn-primary-bg-hover': 'var(--acid-glow)', '--btn-primary-fg': 'var(--on-acid)',
  '--k-status-bg': '#000000', '--k-now': '#f5f5f3',
  '--k-cal-grid': '#1c1c1c', '--k-cal-today': 'rgba(255, 255, 255, 0.025)',
  '--k-mother-radius': '16px',
  '--k-clock-face': '#141414', '--k-clock-track': '#1f1f1f', '--k-clock-tick-major': '#f5f5f3', '--k-clock-tick-minor': '#333333',
  '--k-clock-num': '#b3b3ae', '--k-clock-hand': '#f5f5f3', '--k-clock-readout': '#b3b3ae',
};

/**
 * Lagoon — Tonal's soft shapes in a set of vibrant greens and teals: mint for
 * the main action, teal for the chosen view and today, green, aqua and sea
 * glass for the windows and data, on calm neutral containers.
 */
const LAGOON_DARK: TokenMap = {
  ...AN_THEMED, ...QUIET,
  ...ramp('#0f1211', '#232827', '#2e3432', '#181c1b', ['#eaf0ee', '#d3dbd8', '#aeb8b4', '#93a09b']),
  ...font("'Roboto Flex Variable', 'Roboto', system-ui, sans-serif"),
  ...accent('#6cc2b0', '#06231e'),
  '--spine': '#22c55e', '--spine-hot': '#4ade80',
  '--rust': '#e6c497', '--rust-deep': '#d2ab76', '--cyan': '#6cc2b0', '--cyan-glow': '#94d6c8', '--purple': '#8fcfd8',
  '--k-teal': '#2dd4bf', '--k-aqua': '#67e8f9', '--k-green': '#22c55e',
  '--term-bg': '#0a0e0d', '--term-bg-2': '#171e1c', '--term-fg': '#d2ddd9', '--term-dim': '#8fa09a',
  '--grid': 'rgba(233, 242, 239, 0.045)', '--grid-strong': 'rgba(233, 242, 239, 0.09)',
  '--frame-edge': 'rgba(45, 212, 191, 0.35)',
  '--btn-primary-bg': '#1f5a51', '--btn-primary-bg-hover': '#266a60', '--btn-primary-fg': '#e3f6f1',
  '--k-status-bg': '#0f1211', '--k-now': '#6cc2b0',
  '--k-cal-grid': '#232b29', '--k-cal-today': 'rgba(108, 194, 176, 0.035)',
  '--k-mother-radius': '24px',
  '--k-clock-face': '#222a28', '--k-clock-track': '#2d3634', '--k-clock-tick-major': '#d2ddd9', '--k-clock-tick-minor': '#3f4a47',
  '--k-clock-num': '#a9b8b3', '--k-clock-hand': '#e9f2ef', '--k-clock-readout': '#a9b8b3',
};

/**
 * Ink — a notes vault, Obsidian taken calm: windows as flat sheets ruled by
 * hairlines, compact rows, Geist, a cool ink-cyan for links and the main action.
 */
const INK_DARK: TokenMap = {
  ...AN_THEMED, ...QUIET,
  ...ramp('#0e0f11', '#1c1e22', '#272a2f', '#14161a', ['#e8e9ec', '#cfd1d6', '#a7aab2', '#8d919a']),
  ...font("'Geist', system-ui, sans-serif"),
  ...accent('#6fd0de', '#05262b'),
  '--rust': '#e0b07f', '--rust-deep': '#c99766', '--cyan': '#6fd0de', '--cyan-glow': '#9be2ec', '--purple': '#b8b2ef',
  '--term-bg': '#0b0c0e', '--term-bg-2': '#14161a', '--term-fg': '#cfd1d6', '--term-dim': '#8d919a',
  '--grid': 'rgba(232, 233, 236, 0.04)', '--grid-strong': 'rgba(232, 233, 236, 0.08)',
  '--frame-edge': 'rgba(232, 233, 236, 0.22)',
  '--btn-primary-bg': '#23343a', '--btn-primary-bg-hover': '#2f434a', '--btn-primary-fg': 'var(--acid)',
  '--k-status-bg': '#0e0f11', '--k-now': '#e0b07f',
  '--k-cal-grid': '#1f2226', '--k-cal-today': 'rgba(111, 208, 222, 0.03)',
  '--k-mother-radius': '6px',
  '--k-clock-face': '#181a1e', '--k-clock-track': '#1f2226', '--k-clock-tick-major': '#cfd1d6', '--k-clock-tick-minor': '#33363c',
  '--k-clock-num': '#a7aab2', '--k-clock-hand': '#e8e9ec', '--k-clock-readout': '#a7aab2',
};

const themeFonts = {
  tonal: () => import('@fontsource-variable/roboto-flex'),
  studio: () => import('@fontsource-variable/instrument-sans'),
};
const plainClock: ClockSkin = { bezel: 'none', hand: 'line', readoutWindow: false };
const xtermOf = (bg: string, fg: string, cursor: string): XtermColors => ({ background: bg, foreground: fg, cursor, cursorAccent: bg });
const CINEMA: ThemeManifest = { tokens: { dark: CINEMA_DARK }, components: { pomo: {}, clock: plainClock, terminal: { xterm: { dark: xtermOf('#121214', '#d6d6da', '#0a84ff') } } }, slots: { panelToggles: 'topbar' } };
const TONAL: ThemeManifest = { tokens: { dark: TONAL_DARK }, loadFonts: themeFonts.tonal, components: { pomo: {}, clock: plainClock, terminal: { xterm: { dark: xtermOf('#0c0d0f', '#d7d9de', '#9ecaff') } } }, slots: { panelToggles: 'topbar' } };
const STUDIO: ThemeManifest = { tokens: { dark: STUDIO_DARK }, loadFonts: themeFonts.studio, components: { pomo: {}, clock: plainClock, terminal: { xterm: { dark: xtermOf('#050505', '#deded9', '#f5f5f3') } } }, slots: { panelToggles: 'topbar' } };
const INK: ThemeManifest = { tokens: { dark: INK_DARK }, components: { pomo: {}, clock: plainClock, terminal: { xterm: { dark: xtermOf('#0b0c0e', '#cfd1d6', '#6fd0de') } } }, slots: { panelToggles: 'topbar' } };
const LAGOON: ThemeManifest = { tokens: { dark: LAGOON_DARK }, loadFonts: themeFonts.tonal, components: { pomo: {}, clock: plainClock, terminal: { xterm: { dark: xtermOf('#0a0e0d', '#d2ddd9', '#3ee6a8') } } }, slots: { panelToggles: 'topbar' } };

export const MANIFESTS: Record<FrameStyleId, ThemeManifest> = {
  classic: legacy(),
  pro: PRO,
  synthesizer: {
    tokens: { light: CLASSIC_K, dark: SYNTH_DARK },
    components: {
      pomo: { face: 'vu' },
      clock: { bezel: 'metal', hand: 'line', readoutWindow: true },
      terminal: { xterm: { light: CLASSIC_XTERM, dark: xt('#100d0a', '#ece4d0', '#c9f158') } },
    },
    slots: { panelToggles: 'topbar' },
  },
  telemetry: {
    tokens: { light: CLASSIC_K, dark: TELEMETRY_DARK },
    loadFonts: fonts.vt323,
    components: {
      pomo: { face: 'lcd' },
      clock: { bezel: 'line', hand: 'line', readoutWindow: true },
      terminal: { xterm: { light: CLASSIC_XTERM, dark: xt('#050503', '#b9d98a', '#c9f158') } },
    },
    slots: { panelToggles: 'topbar' },
  },
  'krnl-dock': {
    tokens: { dark: KRNL_DOCK_DARK },
    loadFonts: () => Promise.all([fonts.vt323(), fonts.stencil()]),
    components: {
      pomo: { face: 'lcd' },
      clock: { bezel: 'metal', hand: 'line', readoutWindow: true },
      terminal: { xterm: { dark: CLASSIC_XTERM } },
    },
    slots: { panelToggles: 'topbar' },
  },
  blueprint: {
    tokens: { light: BLUEPRINT_LIGHT, dark: BLUEPRINT_DARK },
    components: {
      pomo: { face: 'outline' },
      clock: { bezel: 'line', hand: 'line', readoutWindow: false },
      terminal: { xterm: { light: xt('#f0e6cc', '#1f2a3a', '#5e7d1d'), dark: xt('#0c1a2e', '#d8eaff', '#f1c463') } },
    },
    slots: { panelToggles: 'topbar' },
  },
  macintosh: {
    tokens: { light: MAC_LIGHT, dark: MAC_DARK },
    loadFonts: fonts.pixel,
    components: {
      pomo: { face: 'mac' },
      clock: { bezel: 'pixel', hand: 'block', readoutWindow: true },
      terminal: { xterm: { light: xt('#fffbe8', '#050505', '#050505'), dark: xt('#0a0807', '#f5efde', '#f5efde') } },
    },
    slots: { panelToggles: 'topbar' },
  },
  submarine: {
    tokens: { dark: SUBMARINE_DARK },
    loadFonts: fonts.vt323,
    components: {
      pomo: { face: 'lcd' },
      clock: { bezel: 'brass', hand: 'sword', readoutWindow: true },
      terminal: { xterm: { dark: xt('#050803', '#8aff5a', '#f0b850') } },
    },
    slots: { panelToggles: 'topbar' },
  },
  cinema: CINEMA,
  tonal: TONAL,
  lagoon: LAGOON,
  studio: STUDIO,
  ink: INK,
};
