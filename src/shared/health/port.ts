// What `krnl health …` asks of the running app (Decision 73). Reads of stored
// data do not go through here: the CLI reads the files itself (F13).

import type { HealthMode } from './types';

export type HealthResult = { ok: true; message: string; data?: unknown } | { ok: false; message: string; reason?: 'notSetUp' | 'notLinked' | 'signIn' | 'scope' | 'busy' | 'failed' };

export interface SyncSummary {
  minuteDays: number;
  heartRateMinutes: number;
  nights: number;
  devices: number;
  errors: string[];
}

export interface HealthPort {
  /** F1/F2 — sign in (the browser opens) and run the first sync. */
  connect(mode: HealthMode, opts?: { days?: number }): Promise<HealthResult>;
  /** F2 — read and seal an own client from Google's downloaded JSON. */
  useOwnClient(filePath: string): Promise<HealthResult>;
  /** Which clients this device can use. */
  clients(): { shared: boolean; own: string | null };
  /** F4 — sync now. */
  sync(opts?: { days?: number }): Promise<HealthResult>;
  /** F15 — sign out and delete the tokens (stored data stays). */
  disconnect(): Promise<HealthResult>;
  /** F14 — one day of every type, raw shapes. */
  probe(date?: string): Promise<HealthResult>;
}
