/**
 * dockRegistry — single source of truth for dock-frame styles.
 *
 * Every consumer (CanvasChassis bounds, StationLayout padding/chrome, Dock
 * picker tiles, TopBar dark-only gating, useDockStyle persistence) reads from
 * this file. Both canvas and station mode share the same Chrome component
 * per style — design once, both layouts pick it up.
 *
 * ───────────────────────────────────────────────────────────────────────────
 * HOW TO ADD A NEW DOCK STYLE  (e.g. "brutalist", "hologram", "warm-paper")
 * ───────────────────────────────────────────────────────────────────────────
 *
 * 1) WRITE THE CHROME COMPONENT (optional — omit for chromeless styles like
 *    classic). Mirror the existing SynthesizerChrome/TelemetryChrome/
 *    KrnlDockChrome files — a plain React component that renders the
 *    decorative SVG/HTML inside whatever container CanvasChassis +
 *    StationLayout give it (they wrap it in `.dock-chassis dock-<id>` so
 *    your component just paints inside that box):
 *
 *      // BrutalistChrome.tsx
 *      export function BrutalistChrome() {
 *        return <div className="md-brutalist-frame">...</div>;
 *      }
 *
 * 2) ADD ONE ENTRY TO DOCK_REGISTRY BELOW:
 *
 *      brutalist: {
 *        id: 'brutalist',
 *        label: 'Brutalist',
 *        sublabel: 'Concrete slab',
 *        glyph: BRUTALIST_GLYPH,                       // small SVG, see CLASSIC_GLYPH for the pattern
 *        Chrome: BrutalistChrome,                       // optional
 *        canvasBounds: { kind: 'static', rect: {...} } // or 'fit-mothers' — see KRNL Dock
 *                  | { kind: 'fit-mothers', topOffset, height, sidePad, minWidth },
 *        stationPadding: { top: 60, bottom: 60 },       // pixels reserved at top/bottom of station shell
 *        theme: 'dark-only',                            // optional — TopBar hides theme toggle
 *      },
 *
 * 3) WRITE THE CSS in `src/renderer/styles/chassis.css` scoped to
 *    `.dock-chassis.dock-<id>` for the visual decoration (rails, gradients,
 *    rivets, etc.). For station-mode-only overrides use
 *    `.dock-chassis.dock-<id>[data-station] ...`.
 *
 * That's it. NO other file needs editing. TypeScript will narrow `DockStyle`
 * to the new keyset automatically, the picker will show the new tile, and
 * both Canvas and Station modes will render the chrome.
 */

import type { ReactNode } from 'react';
import { SynthesizerChrome } from './SynthesizerChrome';
import { TelemetryChrome } from './TelemetryChrome';
import { KrnlDockChrome } from './KrnlDockChrome';
import { BlueprintChrome } from './BlueprintChrome';
import { SubmarineChrome } from './SubmarineChrome';
import { MANIFESTS } from '../../themes/manifests';
import type { ThemeManifest } from '../../themes/types';

// ── Types ────────────────────────────────────────────────────────────────────

/** How CanvasChassis sizes/positions the chrome rect in flow-space. */
export type DockCanvasBounds =
  // Fixed rectangle in flow-space — used by synth & telemetry.
  | { kind: 'static'; rect: { left: number; top: number; width: number; height: number } }
  // Hugs the mother row's x-span — used by KRNL Dock.
  | { kind: 'fit-mothers'; topOffset: number; height: number; sidePad: number; minWidth: number };

export interface DockStyleDef {
  id: string;
  label: string;
  sublabel: string;
  glyph: ReactNode;
  /** Chrome component shared between canvas & station modes. Omit for the
   *  classic style (no chrome — just the underlying paper). */
  Chrome?: React.ComponentType;
  /** Required when Chrome is defined. */
  canvasBounds?: DockCanvasBounds;
  /** Padding the chrome reserves at top/bottom of the station shell. */
  stationPadding: { top: number; bottom: number };
  /** If set, TopBar hides the light/dark toggle and forces dark. */
  theme?: 'dark-only';
  /** Theme manifest: tokens, component variants, slots (ADR 0009). */
  manifest: ThemeManifest;
}

// ── Glyphs (24x24 viewBox, shared grid) ──────────────────────────────────────

const CLASSIC_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="6" width="18" height="12" rx="2" />
    <path d="M7 10h10M7 14h6" opacity="0.7" />
  </svg>
);

const PRO_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <path d="M3 9h18" opacity="0.6" />
    <rect x="6" y="12" width="5" height="4" rx="1" />
    <path d="M14 13h4M14 15.5h3" opacity="0.7" />
  </svg>
);

const SYNTH_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="5" width="18" height="14" rx="1.5" />
    <circle cx="7"  cy="14" r="1.6" />
    <circle cx="12" cy="14" r="1.6" />
    <circle cx="17" cy="14" r="1.6" />
    <path d="M5 8h14" opacity="0.5" />
  </svg>
);

const TELEMETRY_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="5" width="18" height="14" rx="1.5" />
    <path d="M4 13l3-3 3 2 4-5 3 4 3-2" />
    <circle cx="7" cy="10" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="14" cy="7" r="0.9" fill="currentColor" stroke="none" />
  </svg>
);

const KRNL_DOCK_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="16" rx="1" />
    <path d="M3 8h18M3 16h18" />
    <circle cx="6" cy="6" r="0.6" fill="currentColor" stroke="none" />
    <circle cx="18" cy="6" r="0.6" fill="currentColor" stroke="none" />
    <circle cx="6" cy="18" r="0.6" fill="currentColor" stroke="none" />
    <circle cx="18" cy="18" r="0.6" fill="currentColor" stroke="none" />
  </svg>
);

const BLUEPRINT_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="16" rx="0.5" />
    {/* dimension arrow along the top */}
    <path d="M5 7h14" />
    <path d="M5 7l1.4 -1M5 7l1.4 1M19 7l-1.4 -1M19 7l-1.4 1" />
    {/* schematic line + a small detail node */}
    <path d="M6 12h7M16 12h2" opacity="0.7" />
    <circle cx="14.5" cy="12" r="1.1" />
    {/* title-block corner */}
    <path d="M14 16h5M14 18h5M14 16v2" opacity="0.7" />
  </svg>
);

const MACINTOSH_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    {/* 1984 Mac 128K silhouette: chunky body, screen, floppy slot */}
    <rect x="5" y="2" width="14" height="20" rx="1.2" />
    <rect x="7" y="4" width="10" height="8" rx="0.5" />
    <rect x="9" y="14" width="6" height="1" />
    <circle cx="17" cy="15" r="0.6" fill="currentColor" stroke="none" />
    <path d="M8 19h8" opacity="0.6" />
  </svg>
);

const SUBMARINE_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    {/* depth gauge dial + needle + helm spokes */}
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
    <path d="M12 12l4 -3" />
    <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2" />
    <path d="M5.8 5.8l1.4 1.4M16.8 16.8l1.4 1.4M5.8 18.2l1.4 -1.4M16.8 7.2l1.4 -1.4" opacity="0.6" />
  </svg>
);

const CINEMA_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="M3 9h18" opacity="0.6" />
    <circle cx="5.6" cy="7" r="0.6" fill="currentColor" stroke="none" />
    <circle cx="7.6" cy="7" r="0.6" fill="currentColor" stroke="none" />
    <rect x="7" y="12" width="10" height="4" rx="1" />
  </svg>
);

const LAGOON_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="16" rx="6" />
    <path d="M6.5 15c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0" />
    <path d="M6.5 11c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0" opacity="0.6" />
  </svg>
);

const TONAL_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="16" rx="6" />
    <rect x="7" y="14" width="10" height="3" rx="1.5" />
    <path d="M7 9h6" opacity="0.7" />
  </svg>
);

const STUDIO_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <rect x="6" y="7" width="5" height="10" rx="1" />
    <path d="M14 8h4M14 11h4M14 14h2.5" opacity="0.7" />
  </svg>
);

const INK_GLYPH = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="3" width="16" height="18" rx="1.5" />
    <path d="M7.5 8h9M7.5 11.5h9M7.5 15h5" opacity="0.75" />
  </svg>
);

// ── Registry ─────────────────────────────────────────────────────────────────

// Helper preserves literal keys (so DockStyle is a narrow union) while typing
// each value uniformly as DockStyleDef — so optional fields like `Chrome`,
// `canvasBounds`, and `theme` remain accessible at consumer sites even when
// an individual entry omits them.
function defineRegistry<K extends string>(r: Record<K, DockStyleDef>): Record<K, DockStyleDef> {
  return r;
}

export const DOCK_REGISTRY = defineRegistry({
  classic: {
    id: 'classic',
    manifest: MANIFESTS.classic,
    label: 'Paper',
    sublabel: 'Cream & lime',
    glyph: CLASSIC_GLYPH,
    stationPadding: { top: 0, bottom: 0 },
  },
  pro: {
    id: 'pro',
    manifest: MANIFESTS.pro,
    label: 'Pro',
    sublabel: 'Matte graphite',
    glyph: PRO_GLYPH,
    stationPadding: { top: 0, bottom: 0 },
    // Light and dark (PRO_LIGHT): choosing Light no longer swaps to Paper.
  },
  synthesizer: {
    id: 'synthesizer',
    manifest: MANIFESTS.synthesizer,
    label: 'Synthesizer',
    sublabel: 'Eurorack panel',
    glyph: SYNTH_GLYPH,
    Chrome: SynthesizerChrome,
    canvasBounds: { kind: 'static', rect: { left: -1410, top: -50, width: 3360, height: 678 } },
    stationPadding: { top: 50, bottom: 88 },
  },
  telemetry: {
    id: 'telemetry',
    manifest: MANIFESTS.telemetry,
    label: 'Telemetry',
    sublabel: 'Mission control',
    glyph: TELEMETRY_GLYPH,
    Chrome: TelemetryChrome,
    canvasBounds: { kind: 'static', rect: { left: -1410, top: -76, width: 3360, height: 686 } },
    stationPadding: { top: 76, bottom: 70 },
  },
  'krnl-dock': {
    id: 'krnl-dock',
    manifest: MANIFESTS['krnl-dock'],
    label: 'Nuclear',
    sublabel: 'Rack chassis',
    glyph: KRNL_DOCK_GLYPH,
    Chrome: KrnlDockChrome,
    canvasBounds: { kind: 'fit-mothers', topOffset: -102, height: 744, sidePad: 10, minWidth: 600 },
    stationPadding: { top: 102, bottom: 102 },
    theme: 'dark-only',
  },
  blueprint: {
    id: 'blueprint',
    manifest: MANIFESTS.blueprint,
    label: 'Blueprint',
    sublabel: 'Drafting table',
    glyph: BLUEPRINT_GLYPH,
    Chrome: BlueprintChrome,
    canvasBounds: { kind: 'static', rect: { left: -1410, top: -68, width: 3360, height: 678 } },
    stationPadding: { top: 68, bottom: 68 },
  },
  macintosh: {
    id: 'macintosh',
    manifest: MANIFESTS.macintosh,
    label: 'Macintosh',
    sublabel: '1984 hardware',
    glyph: MACINTOSH_GLYPH,
    // Chromeless: the top bar is the menu bar, the status bar the footer.
    stationPadding: { top: 0, bottom: 0 },
  },
  submarine: {
    id: 'submarine',
    manifest: MANIFESTS.submarine,
    label: 'Submarine',
    sublabel: 'Periscope console',
    glyph: SUBMARINE_GLYPH,
    Chrome: SubmarineChrome,
    canvasBounds: { kind: 'static', rect: { left: -1410, top: -120, width: 3360, height: 780 } },
    stationPadding: { top: 120, bottom: 116 },
    theme: 'dark-only',
  },
  // The 2026 themes (owner, 2026-12-09). Chromeless and dark only.
  cinema: {
    id: 'cinema',
    manifest: MANIFESTS.cinema,
    label: 'Cinema',
    sublabel: 'Pro app graphite',
    glyph: CINEMA_GLYPH,
    stationPadding: { top: 0, bottom: 0 },
    theme: 'dark-only',
  },
  tonal: {
    id: 'tonal',
    manifest: MANIFESTS.tonal,
    label: 'Tonal',
    sublabel: 'Soft shapes, one blue',
    glyph: TONAL_GLYPH,
    stationPadding: { top: 0, bottom: 0 },
    theme: 'dark-only',
  },
  lagoon: {
    id: 'lagoon',
    manifest: MANIFESTS.lagoon,
    label: 'Lagoon',
    sublabel: 'Soft shapes in greens and teals',
    glyph: LAGOON_GLYPH,
    stationPadding: { top: 0, bottom: 0 },
    theme: 'dark-only',
  },
  studio: {
    id: 'studio',
    manifest: MANIFESTS.studio,
    label: 'Studio',
    sublabel: 'Black and signal orange',
    glyph: STUDIO_GLYPH,
    stationPadding: { top: 0, bottom: 0 },
    theme: 'dark-only',
  },
  ink: {
    id: 'ink',
    manifest: MANIFESTS.ink,
    label: 'Ink',
    sublabel: 'Ruled sheets, ink cyan',
    glyph: INK_GLYPH,
    stationPadding: { top: 0, bottom: 0 },
    theme: 'dark-only',
  },
});

// ── Derived ──────────────────────────────────────────────────────────────────

export type DockStyle = keyof typeof DOCK_REGISTRY;
export const DOCK_STYLES = Object.keys(DOCK_REGISTRY) as DockStyle[];
export const DEFAULT_DOCK_STYLE: DockStyle = 'pro';
/** The styles a person can pick (Settings → General → Appearance). The others
 *  stay in the code but are not offered, and a saved one falls back to Pro
 *  (owner, 2026-11-20: "keep just Paper and Pro"). */
export const VISIBLE_DOCK_STYLES: DockStyle[] = ['classic', 'pro', 'cinema', 'tonal', 'lagoon', 'studio', 'ink'];

/** Convenience: read theme constraint for a given style (TopBar dark-only). */
export function isDarkOnly(style: DockStyle): boolean {
  return DOCK_REGISTRY[style].theme === 'dark-only';
}
