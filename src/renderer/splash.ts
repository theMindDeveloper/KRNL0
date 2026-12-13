// Startup splash, renderer side (launch-experience.md F1–F3).
//
// The splash is its own small window (src/renderer/splash.html, opened by
// src/main/splashWindow.ts); this window loads hidden behind it. This file
// reports what is really happening — the board loading, the backup after an
// update, the canvas opening — and says "ready" the moment the board is on
// screen, which shows this window and closes the splash. It never waits for
// show: the only hold is for a simulated launch (KRNL0_SIMULATE_*), so a
// preview can be looked at. Without the desktop bridge (web, phone, browser
// preview) every call does nothing: there is no splash window there.

import type { LaunchInfo } from '../shared/appState';

/** A simulated launch holds the splash this long so it can be seen. */
const PREVIEW_HOLD_MS = 2600;

let done = false;
let holdUntil = 0;
let pendingHide: ReturnType<typeof setTimeout> | null = null;

function report(step: string, progress: number): void {
  if (done) return;
  window.krnl?.splashStep?.({ step, progress });
}

/** Launch info arrived: the version, and the backup made after an update. */
export function splashLaunch(info: LaunchInfo): void {
  if (done) return;
  if (info.simulated) holdUntil = performance.now() + PREVIEW_HOLD_MS;
  const updated = info.previousVersion !== null && (info.kind === 'feature' || info.kind === 'patch');
  if (updated) report(`Getting your board ready for ${info.version}…`, 0.4);
  else report('Reading board.json…', 0.4);
}

/** The board is loaded: say what is on it, then the canvas. */
export function splashBoard(counts: { mothers: number; nodes: number; wires: number }): void {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  report(`Board loaded: ${plural(counts.nodes, 'node')}, ${plural(counts.wires, 'wire')}`, 0.7);
  report('Drawing the canvas…', 0.84);
}

/** The canvas painted: show the window (after a simulated launch's hold). */
export function hideSplash(): void {
  if (done || pendingHide) return;
  const wait = Math.max(0, holdUntil - performance.now());
  if (wait === 0) removeNow();
  else pendingHide = setTimeout(removeNow, wait);
}

/**
 * Two frames after the board is set — the canvas has painted — then hideSplash.
 * A window still hidden behind the splash window gets no animation frames
 * (Chromium only draws what is on screen), so a short timer stands in for
 * them there; on screen the frames come first. Returns a cancel function.
 */
export function hideSplashAfterPaint(fallbackMs = 250): () => void {
  let raf = 0;
  let fired = false;
  const go = (): void => { if (!fired) { fired = true; hideSplash(); } };
  raf = requestAnimationFrame(() => { raf = requestAnimationFrame(go); });
  const timer = setTimeout(go, fallbackMs);
  return () => { fired = true; cancelAnimationFrame(raf); clearTimeout(timer); };
}

/** Show the window at once (load error, or a view that never shows the board). */
export function removeNow(): void {
  if (done) return;
  done = true;
  window.krnl?.splashReady?.();
}
