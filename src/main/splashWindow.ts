// The startup splash window (launch-experience.md F1–F3).
//
// A small frameless, transparent window that holds only the splash card, so
// the card floats on the desktop with nothing behind it. It opens first, the
// main window loads hidden behind it. When its renderer says the board is on
// screen the card stays a moment (read, and the app settles), fades away, and
// only then the main window appears: the two are never on screen together.
//
// Steps come from main itself (starting, backup) and from the main window's
// renderer (`splash:step`); the state is kept here so a step that arrives
// before the splash page has loaded is not lost. Progress only moves forward.

import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron';
import { advanceSplash, SPLASH_START, type SplashState } from '../shared/splash';

/** The card is 760 × 440; the window adds room for its shadow. */
const CARD = { width: 760, height: 440 };
const SHADOW_MARGIN = 36;
/** Never keep the main window hidden longer than this, whatever happens. */
const FAILSAFE_MS = 20_000;
/** The card is on screen at least this long, and the loaded app settles behind it at least SETTLE_MS. */
const MIN_SPLASH_MS = 2400;
const SETTLE_MS = 500;
const FADE_MS = 180;

let splash: BrowserWindow | null = null;
let pageReady = false;
let state: SplashState = SPLASH_START;
let target: BrowserWindow | null = null;
let failsafe: ReturnType<typeof setTimeout> | null = null;
let handlersOn = false;
let shownAt: number | null = null;
let finishing = false;

function push(): void {
  if (!splash || splash.isDestroyed() || !pageReady) return;
  const js = `window.krnlSplash && window.krnlSplash(${JSON.stringify(state)})`;
  splash.webContents.executeJavaScript(js).catch(() => { /* closing */ });
}

/** Record a step (from main or the renderer) and draw it. */
export function splashStep(next: { step?: string | undefined; progress?: number | undefined }): void {
  state = advanceSplash(state, next);
  push();
}

/** True while the splash window is open. */
export function isSplashOpen(): boolean {
  return splash !== null && !splash.isDestroyed();
}

export interface SplashWindowOptions {
  /** Dev: the Vite URL of splash.html. */
  url?: string | undefined;
  /** Packaged: the built splash.html on disk. */
  file?: string;
  icon: string;
}

/** Open the splash. Call first in app.whenReady(). */
export function openSplash(opts: SplashWindowOptions): void {
  registerSplashHandlers();
  if (isSplashOpen()) return;
  state = SPLASH_START;
  pageReady = false;
  shownAt = null;
  finishing = false;
  const win = new BrowserWindow({
    width: CARD.width + SHADOW_MARGIN * 2,
    height: CARD.height + SHADOW_MARGIN * 2,
    useContentSize: true,
    center: true,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    // The card draws its own shadow; a native one would outline the whole window.
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    title: 'KRNL0',
    icon: opts.icon,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  splash = win;
  // The page sets its title to "… ready" once the art and the wordmark's font are in.
  win.on('page-title-updated', (e, title) => {
    e.preventDefault();
    if (!title.endsWith('ready') || win.isDestroyed()) return;
    pageReady = true;
    push();
    // Behind a main window that is already up (it was revealed early), stay hidden.
    if (!target || !target.isVisible()) { win.show(); shownAt = Date.now(); }
  });
  // A page that never loads (dev server gone) must not leave the splash up.
  win.webContents.on('did-fail-load', () => closeSplash());
  win.on('closed', () => {
    if (splash === win) splash = null;
  });
  if (opts.url) void win.loadURL(opts.url);
  else if (opts.file) void win.loadFile(opts.file);
}

/** The main window was created hidden: show it when the board is on screen. */
export function revealWhenReady(win: BrowserWindow): void {
  target = win;
  // A hidden window (or one covered by a full-screen app) gets no animation
  // frames, and the renderer's "board painted" signal waits for two of them.
  // Keep it running until it is shown.
  win.webContents.setBackgroundThrottling(false);
  // Whatever goes wrong in the renderer, the window still shows.
  win.webContents.on('did-fail-load', (_e, _code, _desc, _url, isMainFrame) => { if (isMainFrame) finishSplash(); });
  win.webContents.on('render-process-gone', () => finishSplash());
  if (failsafe) clearTimeout(failsafe);
  failsafe = setTimeout(finishSplash, FAILSAFE_MS);
}

function closeSplash(): void {
  const win = splash;
  splash = null;
  pageReady = false;
  if (win && !win.isDestroyed()) win.close();
}

/** Fade a window's opacity (a no-op on Linux, where it simply appears or goes). */
function fade(win: BrowserWindow, from: number, to: number, done: () => void): void {
  const start = Date.now();
  const tick = (): void => {
    if (win.isDestroyed()) return done();
    const t = Math.min(1, (Date.now() - start) / FADE_MS);
    win.setOpacity(from + (to - from) * t);
    if (t < 1) setTimeout(tick, 16); else done();
  };
  tick();
}

function showMain(): void {
  const win = target;
  if (!win || win.isDestroyed()) return;
  win.webContents.setBackgroundThrottling(true);
  // No fade on this window: on Windows, setOpacity makes it a "layered" window for good,
  // and every frame after (a zoom, a drag) can cost more.
  if (!win.isVisible()) win.show();
}

/** The board is on screen: let the card be seen, fade it away, then show the app. Safe to call any number of times. */
export function finishSplash(): void {
  if (failsafe) { clearTimeout(failsafe); failsafe = null; }
  if (finishing) return;
  const s = splash;
  if (!s || s.isDestroyed()) { showMain(); return; }
  finishing = true;
  const asked = Date.now();
  const handOver = (): void => {
    // The card's art may still be on its way: give it a moment to be seen at all.
    if (shownAt === null && Date.now() - asked < 3000 && splash === s) { setTimeout(handOver, 100); return; }
    const left = Math.max(SETTLE_MS - (Date.now() - asked), shownAt === null ? 0 : MIN_SPLASH_MS - (Date.now() - shownAt));
    if (left > 0 && splash === s) { setTimeout(handOver, left); return; }
    if (s.isDestroyed()) { showMain(); return; }
    fade(s, 1, 0, () => { if (splash === s) closeSplash(); showMain(); });
  };
  handOver();
}

/** Only the main window's renderer may drive the splash (the pocket shares the preload). */
function fromMain(e: IpcMainEvent): boolean {
  return target !== null && !target.isDestroyed() && e.sender === target.webContents;
}

function registerSplashHandlers(): void {
  if (handlersOn) return;
  handlersOn = true;
  ipcMain.on('splash:step', (e, raw: unknown) => {
    if (!fromMain(e) || typeof raw !== 'object' || raw === null) return;
    const r = raw as Record<string, unknown>;
    splashStep({
      step: typeof r['step'] === 'string' ? r['step'] : undefined,
      progress: typeof r['progress'] === 'number' ? r['progress'] : undefined,
    });
  });
  ipcMain.on('splash:ready', (e) => {
    if (!fromMain(e)) return;
    splashStep({ step: 'Ready', progress: 1 });
    finishSplash();
  });
}
