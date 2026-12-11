// The coach service's IPC (Decision 75): coach:get for the Health window. The
// work is in service.ts (no Electron, so it is tested directly).

import { ipcMain } from 'electron';
import { coachForWindow, type CoachServiceDeps } from './service';

export { coachForWindow, type CoachServiceDeps } from './service';

export function initCoach(deps: CoachServiceDeps): void {
  ipcMain.handle('coach:get', (_e, moment: unknown, live: unknown) => coachForWindow(deps, moment, live));
}
