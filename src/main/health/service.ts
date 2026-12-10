// The Google Health service (Decision 73): sign-in, the 15-minute sync, the
// probe. Runs in the desktop app's main process. Tokens are sealed with the
// OS keychain in `userData/health-auth.json` (NF1); data goes to the health
// store beside the board (F5).

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import type { SecretBox } from '../sync/service';
import { writeFileAtomic } from '../persistence/board';
import { buildDay, dayHasData, utcDateOf, utcDates, utcDayStart, type HrSample, type HrvSample, type StepsInterval } from '../../shared/health/minutes';
import type { DailyHealth, HealthMode, HealthScopeKey, MinuteDay } from '../../shared/health/types';
import { DAY_MS } from '../../shared/health/types';
import type { HealthPort, HealthResult, SyncSummary } from '../../shared/health/port';
import { addDaysYMD, localYMD } from '../../shared/ymd';
import {
  DAILY_TYPES, GoogleHealthClient, HealthApiError, MINUTE_TYPES, NotLinkedError,
  parseDaily, parseHeartRate, parseHrv, parseSleep, parseSteps,
} from './googleHealth';
import { parseClientJson, revoke, sharedClient, signIn, SignInExpired, TokenSource, type HealthClient } from './oauth';
import { HealthStore, healthDirOf } from './store';
import { HEALTH_FAILED_PAGE, HEALTH_SIGNED_IN_PAGE } from './pages';

/** F4 */
export const SYNC_EVERY_MS = 15 * 60_000;
export const FIRST_SYNC_DAYS = 14;
export const MAX_SYNC_DAYS = 90;

interface AuthFile {
  /** Sealed HealthClient JSON (own mode). */
  own?: string;
  /** Sealed { mode, refreshToken, email?, scopes }. */
  auth?: string;
}

interface Auth { mode: HealthMode; refreshToken: string; email?: string; scopes: HealthScopeKey[] }

export interface HealthServiceDeps {
  boardPath: () => string;
  userDataDir: string;
  secrets: SecretBox;
  openBrowser: (url: string) => Promise<unknown>;
  fetchFn?: typeof fetch;
  now?: () => number;
  log?: (m: string) => void;
  /** Tests: skip the browser and hand back tokens. */
  signInFn?: (client: HealthClient) => Promise<{ refreshToken: string; email?: string; scopes: HealthScopeKey[]; accessToken?: string; expiresAt?: number }>;
  sleep?: (ms: number) => Promise<void>;
}

export class HealthService implements HealthPort {
  private readonly file: string;
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy: Promise<HealthResult> | null = null;
  private tokens: TokenSource | null = null;

  constructor(private readonly deps: HealthServiceDeps) {
    this.file = join(deps.userDataDir, 'health-auth.json');
  }

  private store(): HealthStore {
    return new HealthStore(healthDirOf(this.deps.boardPath()));
  }
  private now(): number { return this.deps.now?.() ?? Date.now(); }
  private log(m: string): void { this.deps.log?.(`[health] ${m}`); }
  private fetchFn(): typeof fetch { return this.deps.fetchFn ?? fetch; }

  start(): void {
    if (this.timer) return;
    setTimeout(() => { void this.tick(); }, 20_000);
    this.timer = setInterval(() => { void this.tick(); }, SYNC_EVERY_MS);
  }
  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  private async tick(): Promise<void> {
    if (!this.readAuth()) return;
    const r = await this.sync();
    if (!r.ok) this.log(r.message);
  }

  // ── secrets ───────────────────────────────────────────────────────────────

  private readFile(): AuthFile {
    try { return existsSync(this.file) ? (JSON.parse(readFileSync(this.file, 'utf8')) as AuthFile) : {}; } catch { return {}; }
  }
  private writeFile(f: AuthFile): void { writeFileAtomic(this.file, JSON.stringify(f, null, 2)); }
  private open<T>(sealed: string | undefined): T | null {
    if (!sealed) return null;
    try { return JSON.parse(this.deps.secrets.open(sealed)) as T; } catch { return null; }
  }
  private seal(v: unknown): string {
    if (!this.deps.secrets.available()) throw new Error('This computer has no keychain KRNL0 can use, so the sign-in cannot be kept safely.');
    return this.deps.secrets.seal(JSON.stringify(v));
  }
  private readAuth(): Auth | null { return this.open<Auth>(this.readFile().auth); }
  private ownClient(): HealthClient | null { return this.open<HealthClient>(this.readFile().own); }

  clients(): { shared: boolean; own: string | null } {
    return { shared: sharedClient() !== null, own: this.ownClient()?.id ?? null };
  }

  private clientFor(mode: HealthMode): HealthClient | null {
    return mode === 'own' ? this.ownClient() : sharedClient();
  }

  // ── connect ───────────────────────────────────────────────────────────────

  async useOwnClient(filePath: string): Promise<HealthResult> {
    let client: HealthClient;
    try {
      client = parseClientJson(readFileSync(filePath, 'utf8'));
    } catch (err) {
      return { ok: false, reason: 'notSetUp', message: err instanceof Error && !/ENOENT/.test(err.message) ? err.message : `Cannot read ${filePath}.` };
    }
    try {
      this.writeFile({ ...this.readFile(), own: this.seal(client) });
    } catch (err) { return { ok: false, reason: 'failed', message: (err as Error).message }; }
    return { ok: true, message: `Your Google client is saved on this computer (${client.kind === 'installed' ? 'Desktop app' : 'Web app'}). Next: krnl health connect own`, data: { kind: client.kind } };
  }

  async connect(mode: HealthMode, opts: { days?: number } = {}): Promise<HealthResult> {
    const client = this.clientFor(mode);
    if (!client) {
      return mode === 'own'
        ? { ok: false, reason: 'notSetUp', message: 'No Google client of your own yet. Run `krnl health setup` for the steps, then `krnl health setup --client <file>`.' }
        : { ok: false, reason: 'notSetUp', message: 'This KRNL0 build has no shared Google Health client. Use your own: `krnl health setup`.' };
    }
    let got: Awaited<ReturnType<NonNullable<HealthServiceDeps['signInFn']>>>;
    try {
      got = this.deps.signInFn
        ? await this.deps.signInFn(client)
        : await signIn(client, this.deps.openBrowser, { ok: HEALTH_SIGNED_IN_PAGE, failed: HEALTH_FAILED_PAGE }, this.fetchFn());
    } catch (err) {
      return { ok: false, reason: 'signIn', message: (err as Error).message };
    }
    const auth: Auth = { mode, refreshToken: got.refreshToken, scopes: got.scopes, ...(got.email ? { email: got.email } : {}) };
    try {
      this.writeFile({ ...this.readFile(), auth: this.seal(auth) });
    } catch (err) { return { ok: false, reason: 'failed', message: (err as Error).message }; }
    this.tokens = new TokenSource(client, got.refreshToken, got.accessToken && got.expiresAt ? { token: got.accessToken, expiresAt: got.expiresAt } : undefined, this.fetchFn());

    const api = this.api();
    let healthUserId: string | undefined;
    try {
      healthUserId = (await api.identity()).healthUserId;
    } catch (err) {
      if (err instanceof NotLinkedError) {
        await this.disconnect();
        return { ok: false, reason: 'notLinked', message: `Google has no Google Health data for ${got.email ?? 'this account'} yet. Open the Google Health (Fitbit) app on your phone, sign in with this same Google account, then run \`krnl health connect\` again.` };
      }
      this.log(`identity: ${(err as Error).message}`);
    }
    const st = this.store();
    const wasDemo = st.readState().demo === true;
    if (wasDemo) st.forget();
    st.patchState({
      connected: true, mode, scopes: got.scopes, demo: undefined,
      ...(got.email ? { account: got.email } : {}),
      ...(healthUserId ? { healthUserId } : {}),
      minutesThrough: undefined, dailyThrough: undefined, lastSyncError: undefined,
    });
    const synced = await this.sync({ days: opts.days ?? FIRST_SYNC_DAYS, force: true });
    const off = (['activity', 'sleep', 'settings'] as const).filter((k) => !got.scopes.includes(k));
    const offNote = off.length ? ` Not allowed: ${off.join(', ')} (connect again and tick every box to add them).` : '';
    return synced.ok
      ? { ok: true, message: `Connected${got.email ? ` as ${got.email}` : ''}. ${synced.message}${offNote}`, data: synced.data }
      : { ok: false, reason: 'failed', message: `Connected, but the first sync failed: ${synced.message}` };
  }

  async disconnect(): Promise<HealthResult> {
    const auth = this.readAuth();
    if (auth) await revoke(auth.refreshToken, this.fetchFn());
    const f = this.readFile();
    delete f.auth;
    this.writeFile(f);
    this.tokens = null;
    this.store().patchState({ connected: false, account: undefined, healthUserId: undefined, scopes: undefined });
    return { ok: true, message: 'Signed out of Google Health. Your stored health data stays until `krnl health forget --yes`.' };
  }

  private api(): GoogleHealthClient {
    const http = {
      fetchFn: this.fetchFn(),
      token: async (force?: boolean) => {
        if (!this.tokens) {
          const auth = this.readAuth();
          const client = auth ? this.clientFor(auth.mode) : null;
          if (!auth || !client) throw new SignInExpired('Not connected: run `krnl health connect`.');
          this.tokens = new TokenSource(client, auth.refreshToken, undefined, this.fetchFn());
        }
        return this.tokens.token(force);
      },
      ...(this.deps.sleep ? { sleep: this.deps.sleep } : {}),
    };
    return new GoogleHealthClient(http);
  }

  // ── sync ──────────────────────────────────────────────────────────────────

  sync(opts: { days?: number; force?: boolean } = {}): Promise<HealthResult> {
    if (this.busy) return this.busy;
    this.busy = this.runSync(opts).finally(() => { this.busy = null; });
    return this.busy;
  }

  private async runSync(opts: { days?: number; force?: boolean }): Promise<HealthResult> {
    const auth = this.readAuth();
    if (!auth) return { ok: false, reason: 'signIn', message: 'Not connected: run `krnl health connect`.' };
    const store = this.store();
    const state = store.readState();
    const api = this.api();
    const now = this.now();
    const today = utcDateOf(now);
    const days = Math.min(MAX_SYNC_DAYS, Math.max(1, Math.round(opts.days ?? FIRST_SYNC_DAYS)));
    // Watches sync late: always re-read the last synced day and the one before.
    const from = opts.days !== undefined || !state.minutesThrough
      ? utcDateOf(now - (days - 1) * DAY_MS)
      : utcDateOf(Math.max(utcDayStart(state.minutesThrough) - DAY_MS, now - MAX_SYNC_DAYS * DAY_MS));
    const errors: string[] = [];
    const has = (k: HealthScopeKey) => auth.scopes.includes(k);
    const summary: SyncSummary = { minuteDays: 0, heartRateMinutes: 0, nights: 0, devices: 0, errors };

    try {
      for (const date of utcDates(from, today)) {
        const a = utcDayStart(date);
        const b = Math.min(a + DAY_MS, now + 60_000);
        const parts: { hr?: HrSample[]; steps?: StepsInterval[]; hrv?: HrvSample[] } = {};
        const fetchType = async <T>(kind: keyof typeof MINUTE_TYPES, parse: (x: unknown) => T | null): Promise<T[] | undefined> => {
          if (!has(MINUTE_TYPES[kind].scope)) return undefined;
          try { return (await api.minuteData(kind, a, b)).map(parse).filter((x): x is T => x !== null); } catch (err) {
            if (err instanceof SignInExpired) throw err;
            errors.push(`${MINUTE_TYPES[kind].path} ${date}: ${(err as Error).message}`);
            return undefined;
          }
        };
        const hr = await fetchType('heartRate', parseHeartRate); if (hr) parts.hr = hr;
        const steps = await fetchType('steps', parseSteps); if (steps) parts.steps = steps;
        const hrv = await fetchType('hrv', parseHrv); if (hrv) parts.hrv = hrv;
        const prev = store.readDay(date);
        const day: MinuteDay = buildDay(date, parts, prev?.demo ? null : prev);
        if (dayHasData(day) || prev) { store.writeDay(day); summary.minuteDays++; }
        summary.heartRateMinutes += day.hr.filter((x) => x !== null).length;
      }

      // Daily values, by the wearer's civil date (local).
      const localToday = localYMD(new Date(now));
      const dFrom = opts.days !== undefined || !state.dailyThrough ? addDaysYMD(localToday, -days) : addDaysYMD(state.dailyThrough, -3);
      const dTo = addDaysYMD(localToday, 1);
      const nights: Record<string, DailyHealth> = {};
      const put = (date: string, v: DailyHealth) => { nights[date] = { ...nights[date], ...v }; };
      for (const kind of Object.keys(DAILY_TYPES) as Array<keyof typeof DAILY_TYPES>) {
        if (!has(DAILY_TYPES[kind].scope)) continue;
        try {
          for (const dp of await api.dailyData(kind, dFrom, dTo)) { const r = parseDaily(kind, dp); if (r) put(r[0], r[1]); }
        } catch (err) {
          if (err instanceof SignInExpired) throw err;
          errors.push(`${DAILY_TYPES[kind].path}: ${(err as Error).message}`);
        }
      }
      if (has('sleep')) {
        try {
          for (const dp of await api.sleepData(dFrom, dTo)) {
            const r = parseSleep(dp, (ms) => localYMD(new Date(ms)));
            if (!r) continue;
            const cur = nights[r[0]]?.sleep;
            if (!cur || r[1].minutesAsleep > cur.minutesAsleep) put(r[0], { sleep: r[1] });
          }
        } catch (err) {
          if (err instanceof SignInExpired) throw err;
          errors.push(`sleep: ${(err as Error).message}`);
        }
      }
      summary.nights = Object.keys(nights).length;
      if (summary.nights) store.mergeDaily(nights, { replaceDemo: true });

      let devices = state.devices;
      if (has('settings')) {
        try { devices = await api.devices(); summary.devices = devices.length; } catch (err) {
          if (err instanceof SignInExpired) throw err;
          errors.push(`devices: ${(err as Error).message}`);
        }
      }
      store.patchState({
        connected: true, lastSyncAt: new Date(now).toISOString(), minutesThrough: today, dailyThrough: localToday,
        lastSyncError: errors.length ? errors[0] : undefined, ...(devices ? { devices } : {}),
      });
    } catch (err) {
      const message = err instanceof SignInExpired ? err.message
        : err instanceof HealthApiError ? `Google Health: ${err.message}` : (err as Error).message;
      store.patchState({ lastSyncError: message, ...(err instanceof SignInExpired ? { connected: false } : {}) });
      return { ok: false, reason: err instanceof SignInExpired ? 'signIn' : 'failed', message };
    }
    const hours = Math.round(summary.heartRateMinutes / 60);
    return {
      ok: true,
      message: `Synced ${summary.minuteDays} day${summary.minuteDays === 1 ? '' : 's'} (${hours} h of heart rate) and ${summary.nights} night${summary.nights === 1 ? '' : 's'}${errors.length ? ` · ${errors.length} part${errors.length === 1 ? '' : 's'} failed (krnl health status)` : ''}.`,
      data: summary,
    };
  }

  // ── probe (F14) ───────────────────────────────────────────────────────────

  async probe(date?: string): Promise<HealthResult> {
    if (!this.readAuth()) return { ok: false, reason: 'signIn', message: 'Not connected: run `krnl health connect`.' };
    const api = this.api();
    const day = date ?? utcDateOf(this.now() - DAY_MS);
    const a = utcDayStart(day);
    const out: Record<string, unknown> = {};
    const sample = async (name: string, f: () => Promise<unknown[]>) => {
      try {
        const pts = await f();
        out[name] = { count: pts.length, first: pts.slice(0, 2) };
      } catch (err) {
        out[name] = { error: (err as Error).message, ...(err instanceof HealthApiError ? { status: err.status, reason: err.reason } : {}) };
      }
    };
    for (const kind of Object.keys(MINUTE_TYPES) as Array<keyof typeof MINUTE_TYPES>) await sample(MINUTE_TYPES[kind].path, () => api.minuteData(kind, a, a + DAY_MS));
    for (const kind of Object.keys(DAILY_TYPES) as Array<keyof typeof DAILY_TYPES>) await sample(DAILY_TYPES[kind].path, () => api.dailyData(kind, addDaysYMD(day, -2), addDaysYMD(day, 1)));
    await sample('sleep', () => api.sleepData(addDaysYMD(day, -1), addDaysYMD(day, 1)));
    await sample('pairedDevices', async () => api.devices());
    await sample('identity', async () => [await api.identity()]);
    return { ok: true, message: JSON.stringify({ date: day, types: out }, null, 2), data: { date: day, types: out } };
  }
}
