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
import { addDaysYMD, localYMD } from '../../shared/ymd';
import {
  DAILY_TYPES, GoogleHealthClient, HealthApiError, isTruncated, MINUTE_TYPES, NotLinkedError,
  parseDaily, parseHeartRate, parseHrv, parseSleep, parseSteps,
} from './googleHealth';
import { parseClientJson, revoke, sharedClient, signIn, SignInExpired, TokenSource, type HealthClient } from './oauth';
import { HealthStore, healthDirOf } from './store';
import { forgetHealthInCoach } from '../coach/store';
import { HEALTH_FAILED_PAGE, HEALTH_SIGNED_IN_PAGE } from './pages';

/** F4 */
export const SYNC_EVERY_MS = 15 * 60_000;
/** F71: the timed sync skips a tick when a sync started less than this long ago (autoSync's MIN_GAP_MS). */
export const TICK_MIN_GAP_MS = 2 * 60_000;
/** F71: the timed sync runs unless a sync started less than TICK_MIN_GAP_MS ago. */
export const tickDue = (lastStart: number | null, now: number): boolean => lastStart === null || now - lastStart >= TICK_MIN_GAP_MS;
export const FIRST_SYNC_DAYS = 14;
export const MAX_SYNC_DAYS = 90;
/** F79: a step interval may begin this long before the day (or the resume point) and still belong partly to it. */
export const STEP_LOOKBACK_MS = 15 * 60_000;

/** F80: `krnl health forget` ran while this sync was reading: it stops, and writes nothing more. */
/** F17: "Not now" on the assistant question: it may be asked again after this long. */
export const CONSENT_AGAIN_MS = 30 * 60_000;

class ForgottenDuringSync extends Error {
  constructor() { super('Stopped: your stored health data was forgotten while the sync ran.'); }
}
/** A watch that was offline syncs days late: re-read back to the last day that had heart rate, this far at most. */
export const LATE_SYNC_DAYS = 7;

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

  constructor(private readonly deps: HealthServiceDeps) {
    this.file = join(deps.userDataDir, 'health-auth.json');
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
    if (otherAccount) st.forget({ byOwner: true, at: this.now() });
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

  async disconnect(): Promise<HealthResult> {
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
    const api = this.api();
    const now = this.now();
    const today = utcDateOf(now);
    const asked = opts.days !== undefined && Number.isFinite(opts.days) ? opts.days : undefined;
    const days = Math.min(MAX_SYNC_DAYS, Math.max(1, Math.round(asked ?? FIRST_SYNC_DAYS)));
    // Watches sync late (hours, or days after a trip without the phone): re-read
    // from the last synced day, and back to the last day that has heart rate,
    // so days that were empty when first read are filled in when they arrive.
    const lateFloor = utcDayStart(today) - LATE_SYNC_DAYS * DAY_MS;
    let lastHr = lateFloor;
    for (let t = utcDayStart(today); t >= lateFloor; t -= DAY_MS) {
      const d = store.readDay(utcDateOf(t));
      // F78: Bluetooth minutes are not Google's: a day the phone has not uploaded yet stays "missing"
      if (d && !d.demo && d.hr.some((x, i) => x !== null && d.ble?.[i] !== 1)) { lastHr = t; break; }
    }
    const from = asked !== undefined || !state.minutesThrough
      ? utcDateOf(now - (days - 1) * DAY_MS)
      : utcDateOf(Math.max(lateFloor, Math.min(utcDayStart(state.minutesThrough) - DAY_MS, lastHr)));
    const errors: string[] = [];
    const has = (k: HealthScopeKey) => auth.scopes.includes(k);
    const parse: Record<string, { raw: number; parsed: number }> = {};
    const count = (type: string, raw: number, parsed: number) => {
      const c = parse[type] ?? (parse[type] = { raw: 0, parsed: 0 });
      c.raw += raw; c.parsed += parsed;
    };
    const summary: SyncSummary = { minuteDays: 0, heartRateMinutes: 0, nights: 0, devices: 0, errors, parse };
    // F80: `forget` during the sync wins: nothing more is written once the stored data was forgotten
    const gen0 = state.forgetGen ?? 0;
    const alive = (): void => { if ((store.readState().forgetGen ?? 0) !== gen0) throw new ForgottenDuringSync(); };
    // F80: a sync where no request got an answer (offline) is a failure, not a fresh sync
    let answered = 0;
    const incomplete = new Set<string>();

    try {
      // F73: days whose minute file was unreadable are read whole again (within 90 days)
      const floor90 = utcDateOf(now - (MAX_SYNC_DAYS - 1) * DAY_MS);
      const refetch = (state.refetchDays ?? []).filter((d) => d >= floor90 && d < from);
      for (const date of [...refetch, ...utcDates(from, today)]) {
        const prev = store.readDay(date);
        // F59: a routine sync reads the current day from the last stored minute minus an hour, not the whole day
        const partial = asked === undefined && date === today && state.minutesThrough === today && !!prev && !prev.demo;
        // F78: each type resumes from its own last stored minute (steps can run hours ahead of heart rate)
        const aHr = partial ? resyncFrom(date, prev, 'hr') : utcDayStart(date);
        const aSteps = partial ? resyncFrom(date, prev, 'steps') : utcDayStart(date);
        const b = Math.min(utcDayStart(date) + DAY_MS, now + 60_000);
        const parts: { hr?: HrSample[]; steps?: StepsInterval[]; hrv?: HrvSample[] } = {};
        const fetchType = async <T>(kind: keyof typeof MINUTE_TYPES, parse: (x: unknown) => T | null, a: number): Promise<T[] | undefined> => {
          if (!has(MINUTE_TYPES[kind].scope)) return undefined;
          try {
            const raw = await api.minuteData(kind, a, b);
            answered++;
            // F79: a day Google pages past the page limit is not complete: said, and read again next time
            if (isTruncated(raw)) { errors.push(`${MINUTE_TYPES[kind].path} ${date}: more data than one read can hold; it is read again on the next sync`); incomplete.add(date); }
            const out = raw.map(parse).filter((x): x is T => x !== null);
            count(MINUTE_TYPES[kind].path, raw.length, out.length);
            return out;
          } catch (err) {
            if (err instanceof SignInExpired) throw err;
            errors.push(`${MINUTE_TYPES[kind].path} ${date}: ${(err as Error).message}`);
            return undefined;
          }
        };
        const hr = await fetchType('heartRate', parseHeartRate, aHr); if (hr) parts.hr = hr;
        // F79: a step interval that began before midnight (or before the resume point) is read too,
        // and folded by overlap, so its part in this day is not lost
        const steps = await fetchType('steps', parseSteps, aSteps - STEP_LOOKBACK_MS); if (steps) parts.steps = steps;
        const hrv = await fetchType('hrv', parseHrv, aHr); if (hrv) parts.hrv = hrv;
        alive();
        // F67: read the day again, so Bluetooth minutes written while Google answered are kept
        const latest = store.readDay(date) ?? prev;
        const day: MinuteDay = partial
          ? mergeDayFrom(date, { ...(parts.steps ? { steps: parts.steps } : {}) }, mergeDayFrom(date, { ...(parts.hr ? { hr: parts.hr } : {}), ...(parts.hrv ? { hrv: parts.hrv } : {}) }, latest, aHr), aSteps)
          : buildDay(date, parts, latest?.demo ? null : latest);
        if (dayHasData(day) || prev) { store.writeDay(day); summary.minuteDays++; }
        summary.heartRateMinutes += day.hr.filter((x) => x !== null).length;
      }

      // Daily values, by the wearer's civil date (local).
      const localToday = localYMD(new Date(now));
      const stored = Object.entries(store.readDaily().days).filter(([, v]) => !v.demo).map(([k]) => k).sort();
      const lastNight = stored[stored.length - 1];
      const dFloor = addDaysYMD(localToday, -(LATE_SYNC_DAYS + 3));
      const dSince = [addDaysYMD(state.dailyThrough ?? localToday, -3), lastNight ?? dFloor].sort()[0]!;
      // F73: after an unreadable daily.json with no good copy, 90 days of nights are read again
      const dFrom = store.readState().backfillDaily ? addDaysYMD(localToday, -MAX_SYNC_DAYS)
        : asked !== undefined || !state.dailyThrough ? addDaysYMD(localToday, -days) : (dSince < dFloor ? dFloor : dSince);
      const dTo = addDaysYMD(localToday, 1);
      const nights: Record<string, DailyHealth> = {};
      const put = (date: string, v: DailyHealth) => { nights[date] = { ...nights[date], ...v }; };
      for (const kind of Object.keys(DAILY_TYPES) as Array<keyof typeof DAILY_TYPES>) {
        if (!has(DAILY_TYPES[kind].scope)) continue;
        try {
          const raw = await api.dailyData(kind, dFrom, dTo);
          answered++;
          let ok = 0;
          for (const dp of raw) { const r = parseDaily(kind, dp); if (r) { put(r[0], r[1]); ok++; } }
          count(DAILY_TYPES[kind].path, raw.length, ok);
        } catch (err) {
          if (err instanceof SignInExpired) throw err;
          errors.push(`${DAILY_TYPES[kind].path}: ${(err as Error).message}`);
        }
      }
      if (has('sleep')) {
        try {
          const raw = await api.sleepData(dFrom, dTo);
          answered++;
          // F79: a night already stored keeps its date (re-read after travel it would land on another
          // local date); a new night goes by Google's civil end date, else this computer's
          const filed = new Map<string, string>();
          for (const [date, v] of Object.entries(store.readDaily().days)) if (v.sleep?.end) filed.set(v.sleep.end, date);
          let ok = 0;
          for (const dp of raw) {
            const r = parseSleep(dp, (ms) => localYMD(new Date(ms)));
            if (!r) continue;
            ok++;
            const date = filed.get(r[1].end) ?? r[0];
            const cur = nights[date]?.sleep;
            if (!cur || r[1].minutesAsleep > cur.minutesAsleep) put(date, { sleep: r[1] });
          }
          count('sleep', raw.length, ok);
        } catch (err) {
          if (err instanceof SignInExpired) throw err;
          errors.push(`sleep: ${(err as Error).message}`);
        }
      }
      // NF2: a type Google sent but KRNL0 could not read is said, never silent.
      for (const [type, c] of Object.entries(parse)) {
        if (c.raw > 0 && c.parsed === 0 && type !== 'sleep') errors.push(`${type}: Google sent ${c.raw} values KRNL0 could not read (krnl health probe shows them)`);
      }
      summary.nights = Object.keys(nights).length;
      alive();
      if (summary.nights) store.mergeDaily(nights, { replaceDemo: true });

      let devices = state.devices;
      if (has('settings')) {
        try { devices = await api.devices(); answered++; summary.devices = devices.length; } catch (err) {
          if (err instanceof SignInExpired) throw err;
          errors.push(`devices: ${(err as Error).message}`);
        }
      }
      alive();
      // F80: nothing answered (no network, Google down): a failure, and the last good sync time stays
      if (answered === 0 && errors.length) {
        const message = `Could not reach Google Health (${errors[0]}).`;
        store.patchState({ lastSyncError: message });
        return { ok: false, reason: 'failed', message };
      }
      // F80: signed out while this sync ran (disconnect): not "connected" again without a sign-in
      const signedIn = !!this.readAuth();
      store.patchState({
        connected: signedIn, lastSyncAt: new Date(now).toISOString(), minutesThrough: today, dailyThrough: localToday,
        refetchDays: incomplete.size ? [...incomplete].sort() : undefined, backfillDaily: undefined,
        lastSyncError: errors.length ? errors[0] : undefined, ...(devices ? { devices } : {}), lastSyncParse: parse,
      });
    } catch (err) {
      if (err instanceof ForgottenDuringSync) return { ok: false, reason: 'failed', message: err.message };
      const message = err instanceof SignInExpired ? err.message
        : err instanceof HealthApiError ? `Google Health: ${err.message}` : (err as Error).message;
      store.patchState({ lastSyncError: message, ...(err instanceof SignInExpired ? { connected: false } : {}) });
      return { ok: false, reason: err instanceof SignInExpired ? 'signIn' : 'failed', message };
    }
    this.deps.onChanged?.();
    const hours = Math.round(summary.heartRateMinutes / 60);
    return {
      ok: true,
      message: `Synced ${summary.minuteDays} day${summary.minuteDays === 1 ? '' : 's'} (${hours} h of heart rate) and ${summary.nights} night${summary.nights === 1 ? '' : 's'}${errors.length ? ` · ${errors.length} part${errors.length === 1 ? '' : 's'} failed (krnl health status)` : ''}.`,
      data: summary,
    };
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
