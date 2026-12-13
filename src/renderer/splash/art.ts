// Splash art, one per release (docs/releases/RELEASING.md, "Splash art").
// Each feature release adds one line: its major.minor, the rendered image
// (880 × 880 webp in assets/splash/) and the colour of its ground, which
// fills the panel for the moment before the image is decoded. A version
// without its own line shows the newest art before it (pickSplashArt).

import type { SplashArtEntry } from '../../shared/splash';
import art021 from '../assets/splash/0.21.webp';

export interface SplashArt {
  src: string;
  /** What the art shows, in a few words (the footer's art line). */
  title: string;
  /** The ground colour of the render. */
  ground: string;
}

export const SPLASH_ART: ReadonlyArray<SplashArtEntry<SplashArt>> = [
  { since: '0.21', art: { src: art021, title: 'More colour, deeper statistics', ground: '#0d0d11' } },
];
