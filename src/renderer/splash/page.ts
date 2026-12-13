// The splash window's page (launch-experience.md F1–F3). The main process
// opens it before anything else, sends it the real loading steps
// (window.krnlSplash) and closes it once the board is on screen. It has no
// preload and no bridge: it only draws what it is told.

import { pickSplashArt, type SplashState } from '../../shared/splash';
import { SPLASH_ART } from './art';

declare global {
  interface Window {
    krnlSplash?: (state: SplashState) => void;
  }
}

const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';
const entry = pickSplashArt(version, SPLASH_ART);

const $ = (id: string): HTMLElement | null => document.getElementById(id);

const art = $('sp-art') as HTMLImageElement | null;
const panel = $('sp-panel');
if (entry && art) {
  if (panel) panel.style.background = entry.art.ground;
  art.src = entry.art.src;
}
const ver = $('sp-version');
if (ver) ver.textContent = version ? `Version ${version}` : '';
const artLine = $('sp-artline');
if (artLine && entry) artLine.textContent = `Art: ${entry.art.title}`;

window.krnlSplash = (state: SplashState): void => {
  const step = $('sp-step');
  if (step && step.textContent !== state.step) step.textContent = state.step;
  const pct = Math.round(Math.max(0, Math.min(1, state.progress)) * 100);
  const fill = $('sp-fill');
  if (fill) fill.style.width = `${pct}%`;
  $('sp-bar')?.setAttribute('aria-valuenow', String(pct));
  const label = $('sp-pct');
  if (label) label.textContent = `${pct}%`;
};

// Show the card, then tell the main process (it shows the window then), once the
// art and the wordmark's font are in. A dev server can take seconds to hand over
// the art; the long stop only covers art that never comes.
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const artIn = art && art.src ? art.decode().catch(() => undefined) : Promise.resolve();
const fontIn = document.fonts?.load ? document.fonts.load('760 64px "Geist Brand"', 'KRNL0').then(() => undefined, () => undefined) : Promise.resolve();
void Promise.race([Promise.all([artIn, fontIn]), wait(5000)]).then(async () => {
  document.documentElement.classList.add('is-ready');
  // One beat for the picture to be painted before the window is shown. A timer:
  // a hidden window gets no animation frames.
  await wait(60);
  document.title = 'KRNL0 · ready';
});
