import { app, BrowserWindow, Menu, protocol } from 'electron';
import { join, normalize, sep, extname } from 'path';
import { mkdirSync, copyFileSync, existsSync, chmodSync } from 'fs';
import { readFile, stat } from 'fs/promises';
import { tmpdir } from 'os';
import { createServer, type Server } from 'http';
import { registerHandlers, getCliDispatch, backfillTimeLogAtStartup, logAppSession, getBoardDir, switchBoardAndReload, runSys } from './ipc/handlers';
import { getAppPrefs, initAppState, onAppPrefsChange, registerAppStateHandlers, trackActivity } from './appState';
import { connectionFilePath, publishConnection, withdrawConnection } from './aiConnect';
import { isSplashOpen, openSplash, revealWhenReady, splashStep } from './splashWindow';
import { initTaskbar } from './taskbar';
import {
  registerAssetHandlers,
  registerAssetProtocol,
} from './ipc/assets';
import { createRpcServer } from './rpc/server';
import type { RpcServer } from './rpc/server';
import { initUpdater } from './updater';
import { initSync } from './sync';
import { notifyBoardChanged, BOARD_PATH } from './boardIo';
import { initCalendars } from './calendars';
import { initHealth, liveEffortNow } from './health';
import { initCoach } from './coach';
import { getMainWindow, revealMainWindow, setMainWindow } from './mainWindow';
import { attachMainWindow, initPocket, registerPocketSettings, setPocketPort } from './pocket';
import { startReminders } from './reminders';

// Force canonical display name. package.json's `name` stays lowercase per
// npm convention; this is what shows in the taskbar, window title, About
// dialog, and is returned by app.getName(). MUST run before any other
// `app.*` call so setPath / userData / Chromium cache all use the right
// folder name. On Windows + macOS default filesystems case is
// insensitive, so existing %APPDATA%/krnl0/ data is reused transparently.
app.setName('KRNL0');

// Per-worktree user-data isolation (scripts/dev.mjs sets KRNL0_USER_DATA).
// Without this, multiple worktrees of KRNL0 fight over `%APPDATA%/KRNL0/`
// Chromium cache → "Unable to move the cache: Access is denied".
if (process.env['KRNL0_USER_DATA']) {
  app.setPath('userData', process.env['KRNL0_USER_DATA']);
}

// One app instance per user-data folder. Two instances on the same board.json
// each keep their own lost-update guard and keep reverting each other's
// saves. A second launch focuses the running window instead. The lock is per
// userData, so isolated worktrees (scripts/dev.mjs) still run side by side.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // The main window by name — the first window may be the pocket timer.
    revealMainWindow();
  });
}

// ── macOS / Chromium GPU compositing hints ─────────────────────────────────
// MUST be set before app.whenReady() — Chromium reads these once at startup.
// Goal: keep the canvas, Orb glows, and xterm WebGL renderer on the GPU path
// instead of falling back to software compositing for backdrop-filter blurs
// and large drop-shadows.
//
//   --enable-zero-copy            : skip CPU readback of tile bitmaps; GPU
//                                   owns them end-to-end. Big win for
//                                   high-DPI Retina displays.
//   --enable-gpu-rasterization    : raster tiles on the GPU. Default-on in
//                                   most builds but force it everywhere.
//   --enable-features=Metal       : prefer Metal over the older OpenGL
//                                   backend on macOS — large reduction in
//                                   compositing latency for our blur-heavy
//                                   Orb / modals.
//   --ignore-gpu-blocklist        : Chromium's macOS GPU blocklist
//                                   occasionally disables features on
//                                   integrated Intel chips for stability
//                                   reasons that don't apply to a curated
//                                   Electron app shipping a single GPU path.
//
// Windows / Linux ignore the macOS-only feature flag; the rest are
// platform-neutral.
// #354: at 125-150 % Windows scaling Chromium otherwise gives every scroll box a GPU
// layer of its own to keep LCD text off; inside the zoomed canvas such a layer is
// redrawn a beat after each zoom step, so a window with a scrolling body stutters.
// Without it a scroll box is drawn with its window and stays sharp while zooming.
app.commandLine.appendSwitch('disable-prefer-compositing-to-lcd-text');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
if (process.platform === 'darwin') {
  app.commandLine.appendSwitch('enable-features', 'Metal');
}

// krnl-asset:// — used for <img src="krnl-asset://..."> (Decision 21).
// MUST be registered before app.whenReady() so Chromium treats responses as
// standard, secure-origin content.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'krnl-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: false,
    },
  },
]);

// Resolve the BrowserWindow icon for the current platform. Windows requires a
// .ico file for crisp taskbar / alt-tab rendering; everywhere else .png works.
// In packaged builds the `build/` directory is inside app.asar (see
// electron-builder.json `files`), so __dirname-relative paths reach it the
// same way as in dev. If the resolved file is missing we fall back to the PNG
// rather than crashing — Electron just shows the default icon in that case.
function resolveWindowIcon(): string {
  const buildDir = join(__dirname, '../../build');
  const preferred = process.platform === 'win32'
    ? join(buildDir, 'icon.ico')
    : join(buildDir, 'icon.png');
  if (existsSync(preferred)) return preferred;
  const fallback = join(buildDir, 'icon.png');
  return existsSync(fallback) ? fallback : preferred;
}

// ── Local renderer HTTP server ─────────────────────────────────────────────
// In dev the renderer is served by Vite on http://localhost:<port>. In
// packaged builds it used to load via win.loadFile (→ file://), which broke
// the YouTube embed: YouTube's iframe rejects the postMessage handshake
// from any non-http(s) parent origin (even Chromium-"secure" custom
// schemes like app:// or krnl-app://). Spinning up a real loopback HTTP
// server gives the renderer a true http://127.0.0.1:<port>/ origin that
// YouTube — and every other third-party embed — accepts.
//
// Bound to 127.0.0.1 only, so no firewall prompt and not reachable off
// the box. Port is 0 (OS-assigned) so two instances never collide.

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm':  'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.mjs':  'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg':  'image/svg+xml',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif':  'image/gif',
  '.ico':  'image/x-icon',
  '.mp3':  'audio/mpeg',
  '.wav':  'audio/wav',
  '.ogg':  'audio/ogg',
  '.webm': 'video/webm',
  '.mp4':  'video/mp4',
  '.woff2':'font/woff2',
  '.woff': 'font/woff',
  '.ttf':  'font/ttf',
  '.txt':  'text/plain; charset=utf-8',
  '.map':  'application/json; charset=utf-8',
};

let rendererServer: Server | undefined;

async function startRendererServer(): Promise<number> {
  const rendererRoot = join(__dirname, '../renderer');
  const rootWithSep = rendererRoot.endsWith(sep) ? rendererRoot : rendererRoot + sep;

  return new Promise<number>((resolve, reject) => {
    const server = createServer((req, res) => {
      void (async () => {
        try {
          const url = new URL(req.url ?? '/', 'http://127.0.0.1');
          let pathname = decodeURIComponent(url.pathname).replace(/^\/+/, '');
          if (pathname === '' || pathname.endsWith('/')) pathname += 'index.html';
          const filePath = normalize(join(rendererRoot, pathname));
          if (filePath !== rendererRoot && !filePath.startsWith(rootWithSep)) {
            res.writeHead(403); res.end('forbidden'); return;
          }
          let s;
          try { s = await stat(filePath); }
          catch { res.writeHead(404); res.end('not found'); return; }
          if (!s.isFile()) { res.writeHead(404); res.end('not found'); return; }
          const mime = MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
          const bytes = await readFile(filePath);
          res.writeHead(200, {
            'Content-Type': mime,
            'Content-Length': bytes.length.toString(),
            'Cache-Control': 'no-cache',
          });
          res.end(bytes);
        } catch (err) {
          console.warn('[renderer-server]', err);
          try { res.writeHead(500); res.end('error'); } catch { /* response already sent */ }
        }
      })();
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        rendererServer = server;
        resolve(addr.port);
      } else {
        reject(new Error('renderer-server: listen failed'));
      }
    });
  });
}

let rendererPort = 0;

function createWindow(): BrowserWindow {
  Menu.setApplicationMenu(null);

  // Behind the splash the window loads hidden and shows once its board is on screen.
  const withSplash = isSplashOpen();
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    show: !withSplash,
    // Below this the top bar's right-hand buttons (Help, Settings) no longer fit beside the board name.
    minWidth: 600,
    minHeight: 420,
    backgroundColor: '#0e0d0b',
    icon: resolveWindowIcon(),
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#1a1814',
      symbolColor: '#c9f158',
      height: 44,
    },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // The first-day tour starts by itself and its guide speaks from the first step, before any click.
      autoplayPolicy: 'no-user-gesture-required',
    },
  });

  if (process.env['NODE_ENV'] === 'development') {
    void win.loadURL(rendererUrl());
    win.webContents.openDevTools();
  } else {
    void win.loadURL(rendererUrl());
  }

  if (withSplash) revealWhenReady(win);
  setMainWindow(win);
  attachMainWindow(win);
  trackActivity(win);
  initTaskbar(win);
  return win;
}

/** The renderer bundle's URL; `query` picks a view (the pocket timer uses `pocket=1`). */
function rendererUrl(query = ''): string {
  const q = query ? `?${query}` : '';
  if (process.env['NODE_ENV'] === 'development') {
    const devPort = process.env['KRNL0_DEV_PORT'] ?? '5173';
    return `http://localhost:${devPort}/${q}`;
  }
  return `http://127.0.0.1:${rendererPort}/index.html${q}`;
}

// ── CLI dir setup + RPC server ─────────────────────────────────────────────
// Must happen before windows open (TNF1).

function setupCliDir(): string {
  // Use a per-launch temp dir so each Electron instance gets its own krnl bin.
  const cliDir = join(tmpdir(), `krnl0-cli-${process.pid}`);
  try {
    mkdirSync(cliDir, { recursive: true });
  } catch { /* ignore — already exists */ }

  // Source: bin/ dir relative to the compiled main entrypoint.
  // In dev:        out/main/index.js → ../../bin
  // In packaged:   resources/app.asar/out/main/index.js → ../../bin
  const srcBin = join(__dirname, '../../bin');

  // POSIX shell shims (krnl, claude) need the executable bit preserved across
  // the copy. copyFileSync preserves mode on POSIX, but on packaged builds the
  // bin/ ships from inside app.asar where mode bits aren't guaranteed — force
  // them with chmod after copying.
  const posixShims = new Set(['krnl', 'claude']);
  for (const file of ['krnl.js', 'krnl', 'krnl.cmd', 'sys.js', 'package.json', 'krnl-init.ps1', 'claude']) {
    const src = join(srcBin, file);
    const dst = join(cliDir, file);
    try {
      if (existsSync(src)) {
        copyFileSync(src, dst);
        if (posixShims.has(file) && process.platform !== 'win32') {
          // 0o755 — owner rwx, group/others rx.
          try { chmodSync(dst, 0o755); } catch { /* non-fatal */ }
        }
      }
    } catch { /* non-fatal — krnl binary may be missing in some builds */ }
  }

  process.env['KRNL0_CLI_DIR'] = cliDir;
  return cliDir;
}

let rpcServer: RpcServer | undefined;

app.whenReady().then(async () => {
  if (!gotSingleInstanceLock) return;
  // Windows taskbar icon — without a unique AppUserModelID, Windows groups
  // our window under Electron's generic model ID and pins the default
  // Electron icon to the taskbar even when BrowserWindow({ icon }) is set.
  // Setting an explicit ID (matches electron-builder.json `appId`) tells
  // Windows this is its own application and the BrowserWindow icon wins.
  // A Microsoft Store (MSIX) package already has its own identity from the
  // package; overriding it would split the taskbar icon and notifications.
  if (process.platform === 'win32' && !process.windowsStore) {
    // A dev run has its own ID: sharing the installed app's makes Windows show the
    // installed app's taskbar icon, so a new logo could not be seen before release.
    app.setAppUserModelId(app.isPackaged ? 'com.theminddevlab.krnl0' : 'com.theminddevlab.krnl0.dev');
  }

  // launch-experience F1: the splash card first, before anything else loads.
  openSplash({
    url: process.env['NODE_ENV'] === 'development' ? rendererUrl().replace(/\/(\?.*)?$/, '/splash.html') : undefined,
    file: join(__dirname, '../renderer/splash.html'),
    icon: resolveWindowIcon(),
  });

  setupCliDir();

  // Decision 38: before anything can load or save the board — copy it aside
  // when this version differs from the last one that opened it.
  const launch = initAppState(getBoardDir());
  splashStep(launch.backupFile
    ? { step: `Board backed up for ${launch.version}`, progress: 0.14 }
    : { step: 'Checking your board…', progress: 0.12 });
  registerAppStateHandlers();

  // TNF1: RPC server starts before any window opens.
  const boardPath = process.env['KRNL0_BOARD_PATH'] ?? '';
  rpcServer = createRpcServer(boardPath, getCliDispatch);

  registerHandlers(rpcServer);
  // Decision 84: AI tools on this computer reach this app through krnl from any folder, while Settings › AI tools is on.
  const connectFile = connectionFilePath(process.env, app.isPackaged);
  if (connectFile) {
    const rpc = rpcServer;
    const follow = (on: boolean): void => {
      if (on) publishConnection({ file: connectFile, socket: rpc.socketPath, token: rpc.token, version: app.getVersion(), cliDir: process.env['KRNL0_CLI_DIR'] ?? '' });
      else withdrawConnection(connectFile);
    };
    let was = getAppPrefs().aiTools;
    follow(was);
    onAppPrefsChange((s) => { if (s.aiTools !== was) { was = s.aiTools; follow(was); } });
    app.on('will-quit', () => withdrawConnection(connectFile));
  }
  // Decision 35 / time-log F4: one-time backfill of the time log from the
  // board, before the window (and so any renderer append) exists.
  backfillTimeLogAtStartup();
  logAppSession('app.opened');
  registerAssetHandlers();
  registerAssetProtocol();
  // Decision 36: update checks + IPC. Before the window, so its first
  // update:get is answered; off in dev and isolated worktrees.
  initUpdater(getCliDispatch);
  // Decision 51: sync with the owner's KRNL0 server (stays off until connected).
  initSync({ boardDir: getBoardDir(), notifyBoardChanged, switchToBoard: (id) => switchBoardAndReload(id).ok });
  // Decision 64: calendar links of the open board, checked every 15 minutes.
  initCalendars({ boardPath: () => BOARD_PATH, boardDir: getBoardDir, notifyBoardChanged });
  // Decision 76: Google Health (heart rate, sleep, steps), synced every 15 minutes once connected.
  initHealth({
    boardPath: () => BOARD_PATH,
    runSys,
    // live heart rate's hidden Bluetooth window: served like the app (a file:// page cannot use Web Bluetooth)
    radioWindow: { url: () => rendererUrl().replace(/(index\.html)?(\?.*)?$/, 'radio.html'), preload: join(__dirname, '../preload/radio.js') },
  });
  // Decision 75: the study coach for the Health window (the CLI is `krnl coach`).
  initCoach({ boardPath: () => BOARD_PATH, runSys, liveEffort: () => liveEffortNow() });

  // Only the packaged path needs the local renderer server; dev uses Vite.
  if (process.env['NODE_ENV'] !== 'development') {
    try {
      rendererPort = await startRendererServer();
    } catch (err) {
      console.error('[renderer-server] failed to start:', err);
      // Window will fail to load — surfaced visibly rather than silently.
    }
  }

  // Decision 37: the floating pocket timer — a view of the Pomo node.
  const pocketPort = initPocket({
    url: () => rendererUrl('pocket=1'),
    preload: join(__dirname, '../preload/index.js'),
    icon: resolveWindowIcon(),
  });
  setPocketPort(pocketPort);
  registerPocketSettings(pocketPort);
  // Review 4.1 — plan reminders, window open or closed to the tray.
  startReminders();

  splashStep({ step: 'Loading the app…', progress: 0.24 });
  createWindow();

  app.on('activate', () => {
    // A hidden pocket window doesn't count as the app being open.
    if (!getMainWindow()) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// TNF1: teardown on quit
app.on('before-quit', () => {
  logAppSession('app.closed');
  rpcServer?.close();
  rendererServer?.close();
});
