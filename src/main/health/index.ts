// Electron glue for Google Health (Decision 73): the service with the OS
// keychain and the system browser. Everything else goes through
// `krnl health …` (sys:run), the CLI's own path (hard rule 8).

import { app, ipcMain, safeStorage, shell } from 'electron';
import { getMainWindow } from '../mainWindow';
import { writeFileSync } from 'fs';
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
  });
  const svc = service;
  ipcMain.handle('health:assistantConsent', (_e, allowed: unknown) => { svc.setAssistantConsent(allowed === true); return true; });
  setHealth(service);
  service.start();
  return service;
}
