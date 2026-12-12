// Electron glue for sync (Decision 51): start at launch, Settings › Sync over
// IPC, status pushed to every window, and the port `krnl sync` uses.

import { app, BrowserWindow, ipcMain, safeStorage } from 'electron';
import { SyncService, type SecretBox } from './service';
import { healthDataArrived } from '../health/index';
import type { HealthServerLink } from '../../shared/health/serverLink';
import type { SyncPort } from '../../shared/sync/port';
import { isViewName } from '../../shared/views/build';

let service: SyncService | null = null;

/** The running sync service, for SysFacade (krnl sync …). Undefined before init. */
/** Decision 77 phase C: the server's Google Health sync, for the health service (null without a server). */
export function healthServerLink(): HealthServerLink | null {
  return service ? service.healthServer : null;
}

export function getSync(): SyncPort | undefined {
  return service ?? undefined;
}

const secrets: SecretBox = {
  available: () => safeStorage.isEncryptionAvailable(),
  seal: (text) => safeStorage.encryptString(text).toString('base64'),
  open: (sealed) => safeStorage.decryptString(Buffer.from(sealed, 'base64')),
};

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) if (!win.isDestroyed()) win.webContents.send(channel, payload);
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export function initSync(deps: {
  boardDir: string;
  notifyBoardChanged: () => void;
  switchToBoard: (id: string) => boolean;
}): SyncService {
  if (service) return service;
  service = new SyncService({
    boardDir: deps.boardDir,
    userDataDir: app.getPath('userData'),
    appVersion: app.getVersion(),
    secrets,
    notifyBoardChanged: deps.notifyBoardChanged,
    switchToBoard: deps.switchToBoard,
    notifyHealthChanged: () => healthDataArrived(),
    onStatus: (info) => broadcast('sync:status', info),
    log: (m, f) => console.log(`[sync] ${m}`, f ? JSON.stringify(f) : ''),
  });
  const s = service;

  ipcMain.handle('sync:status', () => s.info());
  ipcMain.handle('sync:begin', async (_e, address: unknown) => {
    try { return { ok: true, ...(await s.begin(String(address ?? ''))) }; } catch (err) { return { ok: false, message: message(err) }; }
  });
  ipcMain.handle('sync:finish', async (_e, password: unknown, code: unknown) => {
    try { return { ok: true, info: await s.finish(String(password ?? ''), typeof code === 'string' && code ? code : undefined) }; } catch (err) { return { ok: false, message: message(err) }; }
  });
  ipcMain.handle('sync:disconnect', async () => ({ ok: true, info: await s.disconnect() }));
  ipcMain.handle('sync:retry', async () => ({ ok: true, info: await s.retry() }));
  ipcMain.handle('sync:devices', async () => s.devices());
  // Decision 71 F9 — the server's versions of the open board, and bringing one back.
  ipcMain.handle('sync:history', async () => { try { return { ok: true, ...(await s.history()) }; } catch (err) { return { ok: false, message: message(err) }; } });
  ipcMain.handle('sync:restore', async (_e, rev: unknown) => { try { return { ok: true, ...(await s.restore(Number(rev))) }; } catch (err) { return { ok: false, message: message(err) }; } });
  // server-updates F1–F6: the server's update state, one click, night updates.
  ipcMain.handle('sync:server', async (_e, check: unknown) => s.serverUpdate(check === true));
  ipcMain.handle('sync:server-update', async (_e, password: unknown, code: unknown) => s.startServerUpdate(String(password ?? ''), typeof code === 'string' && code ? code : undefined));
  ipcMain.handle('sync:service-keys', async () => s.serviceKeys());
  ipcMain.handle('sync:service-key-add', async (_e, name: unknown, views: unknown, boards: unknown) => s.addServiceKey(
    String(name ?? '').slice(0, 60),
    (Array.isArray(views) ? views : []).filter(isViewName),
    (Array.isArray(boards) ? boards : []).filter((b): b is string => typeof b === 'string').slice(0, 50),
  ));
  ipcMain.handle('sync:service-key-remove', async (_e, id: unknown) => s.removeServiceKey(String(id ?? '')));
  ipcMain.handle('sync:server-auto', async (_e, on: unknown, password: unknown, code: unknown) => s.setServerAuto(on === true, String(password ?? ''), typeof code === 'string' && code ? code : undefined));

  s.start();
  app.on('before-quit', () => s.stop());
  return s;
}
