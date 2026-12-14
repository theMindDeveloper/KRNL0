// The Google Health service (Decision 76): sign-in, the 15-minute sync, the
// probe. Runs in the desktop app's main process. Tokens are sealed with the
// OS keychain in `userData/health-auth.json` (NF1); data goes to the health
// store beside the board (F5).

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import type { SecretBox } from '../sync/service';
import { writeFileAtomic } from '../persistence/board';
import { buildDay, dayHasData, mergeDayFrom, resyncFrom, utcDateOf, utcDates, utcDayStart, type HrSample, type HrvSample, type StepsInterval } from '../../shared/health/minutes';
import type { DailyHealth, HealthMode, HealthScopeKey, MinuteDay } from '../../shared/health/types';
import { DAY_MS } from '../../shared/health/types';
import type { HealthPort, HealthResult, SyncSummary } from '../../shared/health/port';
import { AiSetupLog, type AiLogEntry, type AiStep } from '../../shared/health/aiSetup';
import { addDaysYMD, localYMD } from '../../shared/ymd';
import {
  DAILY_TYPES, GoogleHealthClient, HealthApiError, isTruncated, MINUTE_TYPES, NotLinkedError,
  parseDaily, parseHeartRate, parseHrv, parseSleep, parseSteps,
} from './googleHealth';
import { parseClientJson, revoke, sharedClient, signIn, SignInExpired, TokenSource, type HealthClient } from './oauth';
import { HealthStore, healthDirOf } from './store';
import { forgetHealthInCoach } from '../coach/store';
import { HEALTH_FAILED_PAGE, HEALTH_SIGNED_IN_PAGE } from './pages';
import { FIRST_SYNC_DAYS, ForgottenDuringSync, MAX_SYNC_DAYS, runSyncCore } from '../../shared/health/syncCore';
import { serverHandles, serverHealthLine, type HealthServerLink, type ServerHealthStatus } from '../../shared/health/serverLink';

/** F23: a running session's hint is sent again this often (the server's lapses after 3 hours). */
export const HINT_RENEW_MS = 30 * 60_000;

/** F4 */
export const SYNC_EVERY_MS = 15 * 60_000;
/** F71: the timed sync skips a tick when a sync started less than this long ago (autoSync's MIN_GAP_MS). */
export const TICK_MIN_GAP_MS = 2 * 60_000;
/** F71: the timed sync runs unless a sync started less than TICK_MIN_GAP_MS ago. */
export const tickDue = (lastStart: number | null, now: number): boolean => lastStart === null || now - lastStart >= TICK_MIN_GAP_MS;
export { FIRST_SYNC_DAYS, MAX_SYNC_DAYS, STEP_LOOKBACK_MS, LATE_SYNC_DAYS } from '../../shared/health/syncCore';

/** F80: `krnl health forget` ran while this sync was reading: it stops, and writes nothing more. */
/** F17: "Not now" on the assistant question: it may be asked again after this long. */
export const CONSENT_AGAIN_MS = 30 * 60_000;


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
  /** Ask the window to show the one-time "may the assistant read your health data?" question. */
  askConsent?: () => void;
  /** F82: the window asks the user to confirm an assistant's command. */
  askConfirm?: (argv: readonly string[], what: string) => void;
  /** New data was stored (the Health window reloads). */
  onChanged?: () => void;
  /** A sync began or ended, the 15-minute one included (the window's sync button shows it). */
  onSyncState?: (s: SyncState) => void;
  /** Decision 77 phase C: the connected KRNL0 server's Google Health sync (null: none connected). */
  server?: () => HealthServerLink | null;
  /** F86: an AI tool reported a setup step (the window shows the log). */
  onSetupLog?: (entries: AiLogEntry[]) => void;
}

/** What the window's sync button shows (health-biometrics F53). */
export interface SyncState { running: boolean; since: number; ok?: boolean; message?: string; durationMs?: number; requests?: number }

export class HealthService implements HealthPort {
  /** F68: live heart rate over Bluetooth, set by ./index (it needs Electron). */
  live?: HealthPort['live'];
  private readonly file: string;
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy: Promise<HealthResult> | null = null;
  private tokens: TokenSource | null = null;
  private readonly aiLog: AiSetupLog;

  constructor(private readonly deps: HealthServiceDeps) {
    this.file = join(deps.userDataDir, 'health-auth.json');
    this.aiLog = new AiSetupLog(() => this.now());
  }

  private store(): HealthStore {
    return new HealthStore(healthDirOf(this.deps.boardPath()));
  }
  private now(): number { return this.deps.now?.() ?? Date.now(); }
  private log(m: string): void { this.deps.log?.(`[health] ${m}`); }
  /** F60: requests sent during the current sync (Google and the token refresh). */
  private requests = 0;
  private fetchFn(): typeof fetch {
    const f = this.deps.fetchFn ?? fetch;
    return ((...a: Parameters<typeof fetch>) => { this.requests++; return f(...a); }) as typeof fetch;
  }

  /**
   * F73: a state.json rebuilt from the files (it was unreadable and had no good
   * copy) says "not connected"; the sealed sign-in decides: still signed in
   * means connected, with the account and permissions from the sign-in.
   */
  repairState(): void {
    const st = this.store().readState();
    if (!st.rebuiltAt) return;
    const auth = this.readAuth();
    this.store().patchState(auth
      ? { connected: true, mode: auth.mode, scopes: auth.scopes, ...(auth.email ? { account: auth.email } : {}), rebuiltAt: undefined }
      : { rebuiltAt: undefined });
  }

  start(): void {
    try { this.repairState(); } catch { /* the next sync tries again */ }
    if (this.timer) return;
    setTimeout(() => { void this.tick(); }, 20_000);
    this.timer = setInterval(() => { void this.tick(); }, SYNC_EVERY_MS);
  }
  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  private async tick(): Promise<void> {
    if (!this.readAuth()) return;
    // health-server-sync F22: while the owner's server syncs Google and did so lately, this computer steps back
    if (serverHandles(await this.serverStatus(true), this.now())) return;
    // F71: no timed sync within 2 minutes of the last one's start (a session, focus or Sync now one)
    if (!tickDue(this.syncState?.since ?? null, this.now())) return;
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

  async connect(mode: HealthMode, opts: { days?: number; wait?: boolean } = {}): Promise<HealthResult> {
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
    const before = st.readState();
    const wasDemo = before.demo === true;
    // F80: another Google account's days are not mixed with this one's: its stored data is cleared
    const had = before.dataAccount ?? before.account;
    const otherAccount = !!had && !!got.email && had.toLowerCase() !== got.email.toLowerCase();
    // F80 + health-server-sync F9: another account's days go everywhere (else sync would bring them back); demo data only here.
    // (an account switch is no floor: the new account's last days are read as for a first sign-in)
    if (otherAccount) st.forget({ byOwner: true, at: this.now(), floor: false });
    else if (wasDemo) st.forget();
    if (otherAccount) { try { forgetHealthInCoach(this.deps.boardPath(), this.now()); } catch { /* the coach forgets on its next read */ } }
    st.patchState({
      connected: true, mode, scopes: got.scopes, demo: undefined,
      ...(got.email ? { account: got.email, dataAccount: got.email } : {}),
      ...(healthUserId ? { healthUserId } : {}),
      minutesThrough: undefined, dailyThrough: undefined, lastSyncError: undefined,
    });
    const off = (['activity', 'sleep', 'settings'] as const).filter((k) => !got.scopes.includes(k));
    const offNote = off.length ? ` Not allowed: ${off.join(', ')} (connect again and tick every box to add them).` : '';
    const first = this.sync({ days: opts.days ?? FIRST_SYNC_DAYS, force: true });
    // The first read can take a minute; the CLI's request queue must not wait on it.
    if (!opts.wait) {
      void first.then((r) => { if (!r.ok) this.log(`first sync: ${r.message}`); });
      return { ok: true, message: `Connected${got.email ? ` as ${got.email}` : ''}. Reading the last ${opts.days ?? FIRST_SYNC_DAYS} days now: \`krnl health status\` shows when it is done.${offNote}` };
    }
    const synced = await first;
    return synced.ok
      ? { ok: true, message: `Connected${got.email ? ` as ${got.email}` : ''}. ${synced.message}${offNote}`, data: synced.data }
      : { ok: false, reason: 'failed', message: `Connected, but the first sync failed: ${synced.message}` };
  }

  // ── Decision 77 phase C: the server syncs Google Health (F21-F27) ─────────

  private serverCache: { at: number; status: ServerHealthStatus | null } | null = null;
  private lastHint: boolean | null = null;
  private lastHintAt = 0;

  /** The server's health sync, asked at most once a minute (or now, `fresh`). */
  async serverStatus(fresh = false): Promise<ServerHealthStatus | null> {
    const link = this.deps.server?.() ?? null;
    if (!link) return null;
    if (!fresh && this.serverCache && this.now() - this.serverCache.at < 60_000) return this.serverCache.status;
    const status = await link.status().catch(() => null);
    this.serverCache = { at: this.now(), status };
    return status;
  }

  /** F22: the last known answer, without asking (the session auto-sync decides with it). */
  serverHandlesNow(): boolean {
    return serverHandles(this.serverCache?.status ?? null, this.now());
  }

  /**
   * F23: a session started or ended here. Sent on each change, and again
   * every 30 minutes while a session runs (the server's hint lapses after 3
   * hours, and a failed send or a switch turned on mid-session is mended).
   */
  async serverHint(running: boolean): Promise<void> {
    const now = this.now();
    if (this.lastHint === running && (!running || now - this.lastHintAt < HINT_RENEW_MS)) return;
    this.lastHint = running;
    this.lastHintAt = now;
    const link = this.deps.server?.() ?? null;
    if (!link || !(await this.serverStatus())?.signedIn) return;
    await link.hint(running).catch(() => undefined);
  }

  /** F23: the renewal tick (main calls it every few minutes). */
  renewServerHint(): Promise<void> {
    return this.lastHint === true ? this.serverHint(true) : Promise.resolve();
  }

  /** F21, F27: `krnl health server [status|on|off]` and the device card's switch. On sends this computer's sign-in, on the owner's word only. */
  async server(op: 'status' | 'on' | 'off'): Promise<HealthResult> {
    const link = this.deps.server?.() ?? null;
    const clock = (ms: number): string => new Date(ms).toTimeString().slice(0, 5);
    if (op === 'status') {
      const s = await this.serverStatus(true);
      return { ok: true, message: serverHealthLine(s, clock), data: { server: s } };
    }
    if (!link) return { ok: false, reason: 'notSetUp', message: 'No KRNL0 server is connected: connect one first (krnl sync connect <address>).' };
    if (op === 'off') {
      const r = await link.takeBack();
      this.serverCache = null;
      return r.ok ? { ok: true, message: r.message } : { ok: false, reason: 'failed', message: r.message };
    }
    const s = await this.serverStatus(true);
    if (!s) return { ok: false, reason: 'notSetUp', message: 'Your KRNL0 server cannot sync health: update it and turn health sync on there (krnl0 config set healthSync on).' };
    if (s.engineProblem) return { ok: false, reason: 'failed', message: `Your KRNL0 server cannot sync health: ${s.engineProblem}` };
    const auth = this.readAuth();
    const client = auth ? this.clientFor(auth.mode) : null;
    if (!auth || !client) return { ok: false, reason: 'signIn', message: 'Connect Google Health on this computer first (krnl health connect): the server uses the same sign-in.' };
    const r = await link.handOver({ mode: auth.mode, clientId: client.id, clientSecret: client.secret, refreshToken: auth.refreshToken, scopes: [...auth.scopes] });
    this.serverCache = r.status ? { at: this.now(), status: r.status } : null;
    // turned on mid-session: the server hears of the session now
    if (r.ok && this.lastHint === true) { this.lastHintAt = 0; await this.serverHint(true); }
    return r.ok ? { ok: true, message: r.message, data: { server: r.status } } : { ok: false, reason: 'failed', message: r.message };
  }

  async disconnect(): Promise<HealthResult> {
    // F24: the server's copy of the sign-in goes too (Google ends it anyway once it is revoked)
    const s = await this.serverStatus(true).catch(() => null);
    if (s?.signedIn) await this.deps.server?.()?.takeBack().catch(() => undefined);
    this.serverCache = null;
    const auth = this.readAuth();
    if (auth) await revoke(auth.refreshToken, this.fetchFn());
    const f = this.readFile();
    delete f.auth;
    this.writeFile(f);
    this.tokens = null;
    this.store().patchState({ connected: false, account: undefined, healthUserId: undefined, scopes: undefined });
    this.deps.onChanged?.();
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
    // F80: a routine request shares a running sync; one asking for more (days, a forced read) runs after it
    if (this.busy) {
      if (opts.days === undefined && !opts.force) return this.busy;
      const queued = this.busy.then(() => undefined, () => undefined).then(() => this.sync(opts));
      return queued;
    }
    const since = this.now();
    const t0 = Date.now();
    this.requests = 0;
    this.syncState = { running: true, since };
    this.deps.onSyncState?.(this.syncState);
    this.busy = this.runSync(opts)
      .catch((err: unknown): HealthResult => ({ ok: false, reason: 'failed', message: (err as Error).message }))
      .then((r) => {
        // F60: how long it took and how many requests it sent, kept for the hover and krnl health status
        const durationMs = Date.now() - t0, requests = this.requests;
        try { this.store().patchState({ lastSyncMs: durationMs, lastSyncRequests: requests }); } catch { /* the numbers are a courtesy */ }
        this.syncState = { running: false, since, ok: r.ok, message: r.message, durationMs, requests };
        this.deps.onSyncState?.(this.syncState);
        return r;
      })
      .finally(() => { this.busy = null; });
    return this.busy;
  }

  /** The current or last sync (the window asks when it opens). */
  private syncState: SyncState | null = null;
  lastSyncState(): SyncState | null { return this.syncState;
  }

  private async runSync(opts: { days?: number; force?: boolean }): Promise<HealthResult> {
    const auth = this.readAuth();
    if (!auth) return { ok: false, reason: 'signIn', message: 'Not connected: run `krnl health connect`.' };
    this.repairState();
    const store = this.store();
    const state = store.readState();
    // F80: `forget` during the sync wins: nothing more is written once the stored data was forgotten
    const gen0 = state.forgetGen ?? 0;
    const floor = store.readForgottenFloor();
    // health-server-sync F20: the one sync core, over this computer's files
    const r = await runSyncCore({
      store,
      api: this.api(),
      scopes: auth.scopes,
      now: this.now(),
      ymdOf: (ms) => localYMD(new Date(ms)),
      ...(opts.days !== undefined ? { days: opts.days } : {}),
      alive: () => { if ((store.readState().forgetGen ?? 0) !== gen0) throw new ForgottenDuringSync(); },
      signedIn: () => !!this.readAuth(),
      // F25: nothing from before the owner's last forget is read again, also when it arrives mid-sync
      notBefore: floor,
      floorNow: () => store.readForgottenFloor(),
    });
    if (r.ok) this.deps.onChanged?.();
    return r;
  }

  // ── assistant consent (F17) ─────────────────────────────────────────────

  private consentAskedAt: number | null = null;

  /**
   * Tell the window to ask the user (the answer is kept in health/state.json).
   * F17: "Not now" only closes the card, so the question comes back, but at
   * most once every 30 minutes, however often the assistant asks.
   */
  requestAssistantConsent(): void {
    const now = this.now();
    if (this.consentAskedAt !== null && now - this.consentAskedAt < CONSENT_AGAIN_MS) return;
    this.consentAskedAt = now;
    this.deps.askConsent?.();
  }

  /** F86-F87: an AI tool's setup step, kept in memory and shown in the window. */
  setupLog(step: AiStep, opts: { agent?: string | undefined; note?: string | undefined } = {}): AiLogEntry {
    const e = this.aiLog.add(step, opts);
    this.deps.onSetupLog?.(this.aiLog.list());
    return e;
  }

  setupLogRead(): AiLogEntry[] {
    return this.aiLog.list();
  }

  /** F82: the assistant asked for a command that deletes or replaces data: the window asks the user. */
  requestUserConfirm(argv: readonly string[], what: string): void {
    this.deps.askConfirm?.(argv, what);
  }

  /** The window's answer (IPC health:assistantConsent). */
  setAssistantConsent(allowed: boolean): void {
    this.store().patchState({ assistant: allowed ? 'allowed' : 'denied', assistantAt: new Date(this.now()).toISOString() });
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
