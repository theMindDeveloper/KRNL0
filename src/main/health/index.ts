// Electron glue for Google Health (Decision 73): the service with the OS
// keychain and the system browser. Everything else goes through
// `krnl health …` (sys:run), the CLI's own path (hard rule 8).

import { app, ipcMain, safeStorage, shell } from 'electron';
import { getMainWindow } from '../mainWindow';
import { statSync, writeFileSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { findClientFile, healthWindowData } from './report';
import { gcloudSetup, gcloudStatus } from './gcloud';
import { localYMD } from '../../shared/ymd';
import type { HealthWindowData, LiveSpanInput } from '../../shared/health/window';

const windowCache = new Map<string, { at: number; data: HealthWindowData }>();
/** The running timer from the renderer, checked. */
function liveOf(v: unknown): LiveSpanInput | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o['start'] !== 'number' || !Number.isFinite(o['start'])) return null;
  return { start: o['start'], label: typeof o['label'] === 'string' ? o['label'].slice(0, 200) : '', tag: typeof o['tag'] === 'string' ? o['tag'] : null, taskId: typeof o['taskId'] === 'string' ? o['taskId'] : null };
}
/** When the board (its sessions) or the stored health data last changed: a CLI demo, forget or consent change shows at once. */
function stampOf(boardPath: string): string {
  const dir = healthDirOf(boardPath);
  return [boardPath, join(dir, 'state.json'), join(dir, 'daily.json'), join(dir, 'minutes'), join(dir, 'demo-spans.json')]
    .map((f) => { try { return Math.round(statSync(f).mtimeMs); } catch { return 0; } }).join('.');
}
import { HealthService } from './service';
import { AutoSync, type AutoSyncReason } from './autoSync';
import { setHealth } from './registry';
import { HealthStore, healthDirOf } from './store';

export { getHealth } from './registry';

let service: HealthService | null = null;

export function initHealth(deps: { boardPath: () => string }): HealthService {
  if (service) return service;
  service = new HealthService({
    boardPath: deps.boardPath,
    userDataDir: app.getPath('userData'),
    secrets: {
      available: () => safeStorage.isEncryptionAvailable(),
      seal: (text) => safeStorage.encryptString(text).toString('base64'),
      open: (sealed) => safeStorage.decryptString(Buffer.from(sealed, 'base64')),
    },
    // Development only: KRNL0_OAUTH_URL_FILE hands the sign-in page to another browser.
    openBrowser: async (url) => {
      const to = !app.isPackaged ? process.env['KRNL0_OAUTH_URL_FILE'] : undefined;
      if (to) { writeFileSync(to, url); return; }
      await shell.openExternal(url);
    },
    log: (m) => console.log(m),
    // F17: the window shows the one-time question (its design comes with the Health window).
    askConsent: () => {
      const w = getMainWindow();
      if (w && !w.isDestroyed()) w.webContents.send('health:assistantConsentRequested');
    },
    onChanged: () => {
      windowCache.clear();
      const w = getMainWindow();
      if (w && !w.isDestroyed()) w.webContents.send('health:changed');
    },
    onSyncState: (st) => {
      const w = getMainWindow();
      if (w && !w.isDestroyed()) w.webContents.send('health:syncState', st);
    },
  });
  const svc = service;
  ipcMain.handle('health:assistantConsent', (_e, allowed: unknown) => { svc.setAssistantConsent(allowed === true); return true; });
  // The Health window (health-biometrics F18-F27). Reads come from the files; actions go through the service.
  // Scoring weeks of minutes is heavy and blocks this process, so a result is
  // kept until new data arrives (onChanged) or five minutes pass (today moves on).
  ipcMain.handle('health:data', (_e, date: unknown, rangeDays: unknown, liveIn: unknown) => {
    const d = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : localYMD(new Date());
    const r = [14, 30, 90].includes(Number(rangeDays)) ? Number(rangeDays) : 30;
    const live = liveOf(liveIn);
    // While a session runs, the window wants fresher data: sync every 5 minutes instead of 15.
    if (live) { const st = new HealthStore(healthDirOf(deps.boardPath())).readState(); const last = st.lastSyncAt ? Date.parse(st.lastSyncAt) : 0; if (st.connected && Date.now() - last > 5 * 60_000) void svc.sync().catch(() => undefined); }
    const key = `${deps.boardPath()}|${d}|${r}|${stampOf(deps.boardPath())}|${live ? `${live.start}|${Math.floor(Date.now() / 60_000)}` : ''}`;
    const hit = windowCache.get(key);
    if (hit && Date.now() - hit.at < 5 * 60_000) return hit.data;
    const data = healthWindowData(deps.boardPath(), { date: d, rangeDays: r, live });
    if (windowCache.size > 24) windowCache.clear();
    windowCache.set(key, { at: Date.now(), data });
    return data;
  });
  // Steps 1 and 2 by the gcloud tool (health-biometrics F48)
  ipcMain.handle('health:gcloud', () => gcloudStatus());
  ipcMain.handle('health:gcloudSetup', () => gcloudSetup());
  ipcMain.handle('health:connect', (_e, mode: unknown) => svc.connect(mode === 'own' ? 'own' : 'shared'));
  ipcMain.handle('health:sync', () => svc.sync());
  ipcMain.handle('health:syncState', () => svc.lastSyncState());
  ipcMain.handle('health:disconnect', () => svc.disconnect());
  ipcMain.handle('health:clients', () => svc.clients());
  // The guided setup watches Downloads for a key newer than the step (sinceMs); without it, the newest key.
  ipcMain.handle('health:findClient', async (_e, sinceMs: unknown) => {
    const f = findClientFile(join(homedir(), 'Downloads'), typeof sinceMs === 'number' && Number.isFinite(sinceMs) ? sinceMs : 0);
    if (!f) return { ok: false, message: 'No key file in Downloads yet.' };
    return svc.useOwnClient(f);
  });
  // Only Google Cloud console pages (the own-project steps) open from here.
  ipcMain.handle('health:openConsole', (_e, url: unknown) => {
    if (typeof url === 'string' && /^https:\/\/console\.cloud\.google\.com\//.test(url)) void shell.openExternal(url);
  });
  // F57: syncs after what you do (a session starting or ending, coming back to KRNL0, opening Health)
  const auto = new AutoSync({
    now: () => Date.now(),
    canSync: () => { const st = new HealthStore(healthDirOf(deps.boardPath())).readState(); return st.connected && !st.demo; },
    lastStart: () => svc.lastSyncState()?.since ?? null,
    lastDone: () => { const at = new HealthStore(healthDirOf(deps.boardPath())).readState().lastSyncAt; return at ? Date.parse(at) : null; },
    run: (reason) => { void svc.sync().then((r) => { if (!r.ok) console.log(`[health] ${reason} sync: ${r.message}`); }).catch(() => undefined); },
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  });
  ipcMain.handle('health:trigger', (_e, reason: unknown) => {
    const ok: AutoSyncReason[] = ['start', 'end', 'open'];
    return typeof reason === 'string' && (ok as string[]).includes(reason) ? auto.trigger(reason as AutoSyncReason) : 'ignored';
  });
  app.on('browser-window-focus', () => { auto.trigger('focus'); });
  setHealth(service);
  service.start();
  return service;
}
