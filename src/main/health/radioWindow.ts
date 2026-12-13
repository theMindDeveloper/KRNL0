// Live heart rate's radio window (health-biometrics F63-F69, 0.21.1): a hidden
// BrowserWindow that runs only Web Bluetooth (src/renderer/radio.html). The app's
// own window never touches Bluetooth, so throwing this window away frees
// Chromium's Bluetooth adapter: the only way out of a GATT connect Chromium
// cannot cancel, short of restarting the app (bleRadio.ts decides when).
//
// Checked in the Chromium 124 / Electron 30.5.1 sources: `requestDevice` needs
// transient user activation (given by executeJavaScript(code, true)) and an
// origin that is not opaque, nothing about the window being shown or focused;
// Electron's chooser (select-bluetooth-device) has no visibility check either.
// The page loads over http from 127.0.0.1 / localhost like the app (a file://
// page has an opaque origin, which Web Bluetooth refuses).
//
// Never shown, never in the taskbar or Alt+Tab, never takes focus, never
// throttled (readings keep coming with the app minimised); closed with the
// app's window and on quit, so it never keeps the app open.

import { app, BrowserWindow, type WebContents } from 'electron';
import type { RadioWindowPort } from './bleRadio';
import { getMainWindow } from '../mainWindow';

/** A radio page that is not ready in this long counts as failed (the attempt retries). */
const LOAD_TIMEOUT_MS = 15_000;

export interface RadioWindowOptions {
  /** The radio page's URL (the renderer server, or Vite in development). */
  url: () => string;
  /** The radio window's own preload (out/preload/radio.js). */
  preload: string;
  log?: (m: string) => void;
}

export class RadioWindow implements RadioWindowPort {
  private win: BrowserWindow | null = null;
  private page: WebContents | null = null;
  private loading: Promise<WebContents> | null = null;
  private quitHooked = false;
  private quitting = false;
  private watchedMain = new WeakSet<BrowserWindow>();

  constructor(private readonly opts: RadioWindowOptions) {}

  ready(): WebContents | null {
    return this.page && !this.page.isDestroyed() ? this.page : null;
  }

  /** True when this webContents is the radio page (reports from anything else are ignored). */
  owns(wc: WebContents): boolean {
    return !!this.win && !this.win.isDestroyed() && this.win.webContents === wc;
  }

  open(): Promise<WebContents> {
    const ready = this.ready();
    if (ready) return Promise.resolve(ready);
    if (this.loading) return this.loading;
    this.hookQuit();
    // never a hidden window nobody owns: not while the app quits, nor without the app's window
    if (this.quitting) return Promise.reject(new Error('the app is quitting'));
    if (!getMainWindow()) return Promise.reject(new Error("the app's window is closed"));
    const win = new BrowserWindow({
      show: false,
      width: 1,
      height: 1,
      x: -32000,
      y: -32000,
      frame: false,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      title: 'KRNL0 Bluetooth',
      paintWhenInitiallyHidden: false,
      webPreferences: {
        preload: this.opts.preload,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        // notifications from the watch keep arriving while the app is hidden or minimised
        backgroundThrottling: false,
      },
    });
    this.win = win;
    this.page = null;
    // the app's window closing takes this one along (a hidden window would keep the app open)
    const main = getMainWindow();
    if (main && !this.watchedMain.has(main)) { this.watchedMain.add(main); main.once('closed', () => this.close()); }

    const loading = new Promise<WebContents>((resolve, reject) => {
      const wc = win.webContents;
      let done = false;
      const finish = (err: Error | null): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err) { if (this.win === win) this.close(); reject(err); return; }
        if (this.win !== win || win.isDestroyed()) { reject(new Error('closed while opening')); return; }
        this.page = wc;
        resolve(wc);
      };
      const timer = setTimeout(() => finish(new Error(`the page was not ready in ${LOAD_TIMEOUT_MS / 1000} s`)), LOAD_TIMEOUT_MS);
      // the page sets its title to "… ready" once its radio is installed
      win.on('page-title-updated', (e, title) => { e.preventDefault(); if (title.endsWith('ready')) finish(null); });
      wc.on('did-fail-load', (_e, _code, desc, _url, isMainFrame) => { if (isMainFrame) finish(new Error(`the page did not load (${desc})`)); });
      win.on('closed', () => {
        if (this.win === win) { this.win = null; this.page = null; this.loading = null; }
        finish(new Error('closed while opening'));
      });
    });
    this.loading = loading;
    loading.then(() => { if (this.loading === loading) this.loading = null; }, () => { if (this.loading === loading) this.loading = null; });
    void win.loadURL(this.opts.url()).catch(() => undefined); // did-fail-load says why
    return loading;
  }

  close(): void {
    const win = this.win;
    this.win = null;
    this.page = null;
    this.loading = null;
    if (win && !win.isDestroyed()) win.destroy();
  }

  private hookQuit(): void {
    if (this.quitHooked) return;
    this.quitHooked = true;
    app.on('before-quit', () => { this.quitting = true; this.close(); });
  }
}
