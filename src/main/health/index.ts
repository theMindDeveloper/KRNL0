// Electron glue for Google Health (Decision 73): the service with the OS
// keychain and the system browser. Everything else goes through
// `krnl health …` (sys:run), the CLI's own path (hard rule 8).

import { app, ipcMain, safeStorage, shell } from 'electron';
import { getMainWindow } from '../mainWindow';
import { writeFileSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { findClientFile, healthWindowData } from './report';
import { HealthService } from './service';
import { setHealth } from './registry';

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
      const w = getMainWindow();
      if (w && !w.isDestroyed()) w.webContents.send('health:changed');
    },
  });
  const svc = service;
  ipcMain.handle('health:assistantConsent', (_e, allowed: unknown) => { svc.setAssistantConsent(allowed === true); return true; });
  // The Health window (health-biometrics F18-F27). Reads come from the files; actions go through the service.
  ipcMain.handle('health:data', (_e, date: unknown, rangeDays: unknown) =>
    healthWindowData(deps.boardPath(), { date: typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10), rangeDays: [14, 30, 90].includes(Number(rangeDays)) ? Number(rangeDays) : 30 }));
  ipcMain.handle('health:connect', (_e, mode: unknown) => svc.connect(mode === 'own' ? 'own' : 'shared'));
  ipcMain.handle('health:sync', () => svc.sync());
  ipcMain.handle('health:disconnect', () => svc.disconnect());
  ipcMain.handle('health:clients', () => svc.clients());
  ipcMain.handle('health:findClient', async () => {
    const f = findClientFile(join(homedir(), 'Downloads'));
    if (!f) return { ok: false, message: 'No client_secret_….json in Downloads yet.' };
    return svc.useOwnClient(f);
  });
  // Only Google Cloud console pages (the own-project steps) open from here.
  ipcMain.handle('health:openConsole', (_e, url: unknown) => {
    if (typeof url === 'string' && /^https:\/\/console\.cloud\.google\.com\//.test(url)) void shell.openExternal(url);
  });
  setHealth(service);
  service.start();
  return service;
}
