// What `krnl health …` asks of the running app (Decision 76). Reads of stored
// data do not go through here: the CLI reads the files itself (F13).

import type { HealthMode } from './types';
import type { AiLogEntry, AiStep } from './aiSetup';

export type HealthResult = { ok: true; message: string; data?: unknown } | { ok: false; message: string; reason?: 'notSetUp' | 'notLinked' | 'signIn' | 'scope' | 'busy' | 'failed' };

export interface SyncSummary {
  minuteDays: number;
  heartRateMinutes: number;
  nights: number;
  devices: number;
  errors: string[];
  /** Per type: values Google sent and values KRNL0 could read (NF2). Sleep counts naps too (F88). */
  parse: Record<string, { raw: number; parsed: number }>;
}

export interface HealthPort {
  /** F1/F2 — sign in (the browser opens) and run the first sync. */
  connect(mode: HealthMode, opts?: { days?: number; /** Wait for the first sync (tests); else it runs in the background. */ wait?: boolean }): Promise<HealthResult>;
  /** F2 — read and seal an own client from Google's downloaded JSON. */
  useOwnClient(filePath: string): Promise<HealthResult>;
  /** Which clients this device can use. */
  clients(): { shared: boolean; own: string | null };
  /** F4 — sync now. */
  sync(opts?: { days?: number }): Promise<HealthResult>;
  /** F15 — sign out and delete the tokens (stored data stays). */
  disconnect(): Promise<HealthResult>;
  /** F17 — the assistant asked for health data and the user has not answered yet: the window asks once. */
  requestAssistantConsent(): void;
  /**
   * F82 — the assistant ran a command that deletes or replaces the user's data
   * (forget, demo, disconnect, coach reset): the window asks the user, and the
   * app runs it only on their yes. Absent when no window can ask.
   */
  requestUserConfirm?: ((argv: readonly string[], what: string) => void) | undefined;
  /** F14 — one day of every type, raw shapes. */
  probe(date?: string): Promise<HealthResult>;
  /** F68 — live heart rate over Bluetooth: status (with the newest bpm), on, off, or pick a watch whose name holds `arg`. */
  live?: ((op: LiveOp, arg?: string) => Promise<HealthResult>) | undefined;
  /** F86-F87: an AI tool reports a setup step; the Health window shows the log live. */
  setupLog?: ((step: AiStep, opts?: { agent?: string | undefined; note?: string | undefined }) => AiLogEntry) | undefined;
  /** F86: the setup log so far. */
  setupLogRead?: (() => AiLogEntry[]) | undefined;
  /** health-server-sync F21, F27: the KRNL0 server's Google Health sync: status, hand the sign-in over (on), take it back (off). */
  server?: ((op: 'status' | 'on' | 'off') => Promise<HealthResult>) | undefined;
}

export type LiveOp = 'status' | 'on' | 'off' | 'pick';

/**
 * F82 — the commands an assistant may only ask for: the window shows a card and
 * the app runs the command on the user's yes. Never run silently for an assistant.
 */
export const CONFIRM_COMMANDS: ReadonlyArray<readonly [string, string]> = [['health', 'forget'], ['health', 'demo'], ['health', 'disconnect'], ['health', 'server'], ['coach', 'reset']];
export const isConfirmCommand = (argv: readonly string[]): boolean => CONFIRM_COMMANDS.some(([a, b]) => argv[0] === a && argv[1] === b);

/** F82 — the reply an assistant gets: it asked, nothing happened yet. */
export function askedUserReply(what: string, canAsk: boolean): { ok: false; message: string; data: { exitCode: 3; asked: boolean } } {
  return canAsk
    ? { ok: false, message: `Asked the user in KRNL0 to confirm: ${what}. Nothing has changed yet; it runs only if they say yes there. Tell them to look at the Health window.`, data: { exitCode: 3, asked: true } }
    : { ok: false, message: `Only the user can do this (${what}): KRNL0 is not running to ask them. Ask them to type the command themselves.`, data: { exitCode: 3, asked: false } };
}
