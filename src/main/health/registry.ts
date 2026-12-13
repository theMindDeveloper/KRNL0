// The running health service, for the CLI's RPC server. Kept apart from
// `./index` so importing it does not load Electron.

import type { HealthPort } from '../../shared/health/port';

let current: HealthPort | null = null;

export function setHealth(port: HealthPort | null): void {
  current = port;
}

export function getHealth(): HealthPort | undefined {
  return current ?? undefined;
}
