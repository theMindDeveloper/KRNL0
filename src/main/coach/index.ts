// The coach service's IPC (Decision 75): coach:get for the Health window. The
// work is in service.ts (no Electron, so it is tested directly).

import { ipcMain } from 'electron';
import { coachDueNow, coachForWindow, type CoachServiceDeps } from './service';

export { coachDueNow, coachForWindow, type CoachServiceDeps } from './service';

/** How often the main process does what the coach has due (an experiment's week, a revert). */
export const COACH_DUE_EVERY_MS = 10 * 60_000;

export function initCoach(deps: CoachServiceDeps): void {
  ipcMain.handle('coach:get', (_e, moment: unknown, live: unknown) => coachForWindow(deps, moment, live));
  // audit: what is due runs without any window asking (the Health window is hidden by default)
  const tick = (): void => { void coachDueNow(deps).catch(() => undefined); };
  setTimeout(tick, 20_000);
  setInterval(tick, COACH_DUE_EVERY_MS);
}
