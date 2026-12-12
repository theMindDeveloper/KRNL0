// Decision 77 phase C (health-server-sync F21-F27, krnl0-server S17): what the
// app knows of its server's Google Health sync, and how it talks to it.

/** The server's answer to GET /api/v1/health-sync (the sign-in itself never comes back). */
export interface ServerHealthStatus {
  on: boolean;
  engineProblem: string | null;
  signedIn: boolean;
  mode: 'shared' | 'own' | null;
  needsSignIn: boolean;
  lastRunAt: string | null;
  ok: boolean | null;
  message: string | null;
  sessionUntil: string | null;
  nextRunAt: string | null;
  running: boolean;
}

export interface HealthHandOver {
  mode: 'shared' | 'own';
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  scopes: string[];
}

/** The app's side (the sync service implements it with the paired device's token). */
export interface HealthServerLink {
  /** null: no server connected, or it cannot sync health (older, switch off). */
  status(): Promise<ServerHealthStatus | null>;
  handOver(s: HealthHandOver): Promise<{ ok: boolean; message: string; status: ServerHealthStatus | null }>;
  takeBack(): Promise<{ ok: boolean; message: string }>;
  hint(running: boolean): Promise<void>;
}

/** F22: the server's last good sync is this recent: the computer skips its own timed sync. */
export const SERVER_FRESH_MS = 30 * 60_000;

export function serverHandles(s: ServerHealthStatus | null, now: number): boolean {
  if (!s || !s.on || !s.signedIn || s.needsSignIn || s.engineProblem) return false;
  if (s.ok !== true || !s.lastRunAt) return false;
  const at = Date.parse(s.lastRunAt);
  return Number.isFinite(at) && now - at < SERVER_FRESH_MS;
}

export function readServerHealthStatus(raw: unknown): ServerHealthStatus | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.on !== 'boolean' || typeof o.signedIn !== 'boolean') return null;
  const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
  return {
    on: o.on, signedIn: o.signedIn,
    engineProblem: str(o.engineProblem), mode: o.mode === 'own' || o.mode === 'shared' ? o.mode : null,
    needsSignIn: o.needsSignIn === true, lastRunAt: str(o.lastRunAt), ok: typeof o.ok === 'boolean' ? o.ok : null,
    message: str(o.message), sessionUntil: str(o.sessionUntil), nextRunAt: str(o.nextRunAt), running: o.running === true,
  };
}

/** One line for status texts (krnl health status, the device card). */
export function serverHealthLine(s: ServerHealthStatus | null, clock: (ms: number) => string): string {
  if (!s) return 'Your KRNL0 server does not sync health (none connected, older, or switched off).';
  if (s.engineProblem) return `Your KRNL0 server cannot sync health: ${s.engineProblem}`;
  if (s.needsSignIn) return 'Your KRNL0 server needs your Google sign-in again (Google ended it).';
  if (!s.signedIn) return 'Your KRNL0 server can sync health: turn it on to keep syncing when this computer is off.';
  const last = s.lastRunAt ? `, last ${clock(Date.parse(s.lastRunAt))}${s.ok === false ? ' (failed)' : ''}` : '';
  return `Your KRNL0 server syncs Google Health${s.sessionUntil ? ' every 5 minutes during the session' : ' every 15 minutes'}${last}.`;
}
