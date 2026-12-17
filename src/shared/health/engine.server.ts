// The health engine for the owner's KRNL0 server (Decision 77 phase C,
// krnl0-server S17), built into the web bundle as dist-web/engine/health.mjs.
// The server loads it from the web bundle it ships and calls `serverSync`
// with its documents, a fetch limited to Google, the sealed sign-in and the
// owner's time zone. Pure: no DOM, no Node, no I/O of its own.

import { runSyncCore, type SyncStorePort } from './syncCore';
import { GoogleHealthClient } from './google';
import { SignInExpired, TokenSource } from './token';
import { floorOf, HEALTH_DAILY, HEALTH_FORGOTTEN, HEALTH_STATUS, healthDayDoc, isDataDoc, mergeDataDoc, sameData, statusOf, trimDailyBefore, trimDayBefore } from './mirror';
import type { DailyFile, DailyHealth, HealthScopeKey, HealthState, MinuteDay } from './types';

/** What this module offers; the server refuses another number. */
export const HEALTH_ENGINE = 1;

export { mergeDataDoc, isDataDoc };

/**
 * F25, asked by the server right before it writes: a forget that arrived
 * after the sync read Google wins. The body as it may be written, or null
 * (nothing of it is left).
 */
export function beforeWrite(name: string, body: unknown, readDoc: (name: string) => unknown): unknown {
  const floor = floorOf(readDoc(HEALTH_FORGOTTEN));
  if (floor === null || !isObj(body)) return body;
  if (name.startsWith('health:day:')) return trimDayBefore(body as unknown as MinuteDay, floor);
  if (name === HEALTH_DAILY) {
    const kept = trimDailyBefore(body as unknown as DailyFile, floor);
    return Object.keys(kept.days).length ? kept : null;
  }
  return body;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export interface ServerSyncInput {
  /** The current body of a document, or null. */
  readDoc: (name: string) => unknown;
  /** The server's own sync state (never a synced document): read-through dates, last error. */
  state: unknown;
  fetch: typeof fetch;
  client: { id: string; secret: string };
  refreshToken: string;
  scopes: readonly string[];
  now: number;
  /** The owner's IANA time zone (the server's `timeZone`). */
  timeZone: string;
  /** Tests: no real waits between Google requests. */
  sleep?: (ms: number) => Promise<void>;
}

export interface ServerSyncResult {
  ok: boolean;
  message: string;
  /** Google ended the sign-in (invalid_grant): drop it and ask for a new one. */
  needsSignIn: boolean;
  /** Documents to write (merge with the stored body on a conflict: `mergeDataDoc`). */
  writes: Array<{ name: string; body: unknown }>;
  /** The server's sync state to keep. */
  state: unknown;
}

const SCOPES: readonly HealthScopeKey[] = ['metrics', 'activity', 'sleep', 'settings'];

/** One sync for the server: Google read into the health documents, as a computer would. */
export async function serverSync(input: ServerSyncInput): Promise<ServerSyncResult> {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: input.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const ymdOf = (ms: number): string => ymd.format(new Date(ms));
  const days = new Map<string, MinuteDay>();
  let daily: DailyFile | null = null;
  let state: HealthState = { v: 1, connected: true, ...(isObj(input.state) ? (input.state as Partial<HealthState>) : {}) };
  const store: SyncStorePort = {
    readState: () => clone(state),
    patchState: (p) => {
      const m: Obj = { ...state, ...p, v: 1 };
      for (const k of Object.keys(m)) if (m[k] === undefined) delete m[k];
      state = m as unknown as HealthState;
    },
    readDay: (date) => {
      const mine = days.get(date);
      if (mine) return clone(mine);
      const b = input.readDoc(healthDayDoc(date));
      return isObj(b) && b.v === 1 && b.date === date && Array.isArray(b.hr) ? (b as unknown as MinuteDay) : null;
    },
    writeDay: (day) => { days.set(day.date, clone(day)); },
    readDaily: () => {
      if (daily) return clone(daily);
      const b = input.readDoc(HEALTH_DAILY);
      return isObj(b) && isObj(b.days) ? (b as unknown as DailyFile) : { v: 1, days: {} };
    },
    mergeDaily: (nights: Record<string, DailyHealth>) => {
      const cur = store.readDaily();
      for (const [date, v] of Object.entries(nights)) { const base = cur.days[date]; cur.days[date] = { ...base, ...v, ...(base?.read || v.read ? { read: { ...base?.read, ...v.read } } : {}) }; }
      daily = cur;
    },
  };
  const tokens = new TokenSource(input.client, input.refreshToken, undefined, input.fetch);
  const api = new GoogleHealthClient({ fetchFn: input.fetch, token: (force) => tokens.token(force), ...(input.sleep ? { sleep: input.sleep } : {}) });
  const notBefore = floorOf(input.readDoc(HEALTH_FORGOTTEN));
  const scopes = SCOPES.filter((s) => input.scopes.includes(s));
  let r;
  try {
    r = await runSyncCore({ store, api, scopes, now: input.now, ymdOf, signedIn: () => true, notBefore, floorNow: () => floorOf(input.readDoc(HEALTH_FORGOTTEN)) });
  } catch (err) {
    r = { ok: false, reason: err instanceof SignInExpired ? 'signIn' as const : 'failed' as const, message: (err as Error).message };
  }
  const writes: Array<{ name: string; body: unknown }> = [];
  for (const [date, day] of days) {
    const name = healthDayDoc(date);
    const before = input.readDoc(name);
    if (!sameData(before, day)) writes.push({ name, body: day });
  }
  if (daily && !sameData(input.readDoc(HEALTH_DAILY), daily)) writes.push({ name: HEALTH_DAILY, body: daily });
  if (r.ok) {
    const status = statusOf(state);
    const before = input.readDoc(HEALTH_STATUS);
    const merged = isObj(before) ? mergeDataDoc(HEALTH_STATUS, before, status) : status;
    if (!sameData(before, merged)) writes.push({ name: HEALTH_STATUS, body: merged });
  }
  // The server keeps no account, consent or device ids beyond what the status carries.
  const keep: Obj = {};
  for (const k of ['minutesThrough', 'dailyThrough', 'lastSyncAt', 'lastSyncError', 'refetchDays', 'devices', 'sleepDetailRead'] as const) if (state[k] !== undefined) keep[k] = state[k];
  return { ok: r.ok, message: r.message, needsSignIn: !r.ok && 'reason' in r && r.reason === 'signIn', writes, state: keep };
}
