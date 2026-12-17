// Google Health API adapter (Decision 76 §3, NF2). EVERY wire fact of
// health.googleapis.com lives in this file: paths, data-type names, filter
// fields, paging, field names and error reasons. Parsers are tolerant: Google
// sends int64 values as strings, and fields we do not know are ignored.
//
// Sources (read 2026-12-10): developers.google.com/health — endpoints, filters,
// data-types, vitals, rate-limits, setup, scopes, reference/rest/v4.
// Not documented there, so checked by `krnl health probe` on first use:
// the daily filter field's case, and daytime HRV from a Fitbit Air.

import type { HrSample, HrvSample, StepsInterval } from './minutes';
import { encodeStages } from './stages';
import type { DailyHealth, HealthScopeKey, PairedDevice, SleepNight } from './types';

export const HEALTH_API = 'https://health.googleapis.com/v4';
const SCOPE_PREFIX = 'https://www.googleapis.com/auth/googlehealth.';

export const HEALTH_SCOPES: Record<HealthScopeKey, string> = {
  metrics: `${SCOPE_PREFIX}health_metrics_and_measurements.readonly`,
  activity: `${SCOPE_PREFIX}activity_and_fitness.readonly`,
  sleep: `${SCOPE_PREFIX}sleep.readonly`,
  settings: `${SCOPE_PREFIX}settings.readonly`,
};
export const REQUIRED_SCOPE: HealthScopeKey = 'metrics';

/** Scopes Google granted → our keys. */
export function scopeKeysOf(granted: string): HealthScopeKey[] {
  const set = new Set(granted.split(/\s+/));
  return (Object.keys(HEALTH_SCOPES) as HealthScopeKey[]).filter((k) => set.has(HEALTH_SCOPES[k]));
}

export class HealthApiError extends Error {
  constructor(message: string, readonly status: number, readonly reason?: string) { super(message); }
}
export class NotLinkedError extends HealthApiError {}
export class AuthExpiredError extends HealthApiError {}

/** Minute types: kebab path, snake filter field. */
export const MINUTE_TYPES = {
  heartRate: { path: 'heart-rate', field: 'heart_rate.sample_time.physical_time', scope: 'metrics' },
  hrv: { path: 'heart-rate-variability', field: 'heart_rate_variability.sample_time.physical_time', scope: 'metrics' },
  steps: { path: 'steps', field: 'steps.interval.start_time', scope: 'activity' },
} as const;

/** Daily types (civil date filter). */
export const DAILY_TYPES = {
  restingHr: { path: 'daily-resting-heart-rate', field: 'daily_resting_heart_rate', scope: 'metrics' },
  hrv: { path: 'daily-heart-rate-variability', field: 'daily_heart_rate_variability', scope: 'metrics' },
  respRate: { path: 'daily-respiratory-rate', field: 'daily_respiratory_rate', scope: 'metrics' },
  spo2: { path: 'daily-oxygen-saturation', field: 'daily_oxygen_saturation', scope: 'metrics' },
  temp: { path: 'daily-sleep-temperature-derivations', field: 'daily_sleep_temperature_derivations', scope: 'metrics' },
} as const;

// ── value helpers ────────────────────────────────────────────────────────────

type J = Record<string, unknown>;
const obj = (x: unknown): J | undefined => (x && typeof x === 'object' && !Array.isArray(x) ? (x as J) : undefined);
export const num = (x: unknown): number | undefined => {
  const n = typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' ? Number(x) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
const str = (x: unknown): string | undefined => (typeof x === 'string' && x ? x : undefined);
/** First present key of `o` among `keys` (Google's JSON is camelCase; snake is accepted too). */
const pick = (o: J | undefined, ...keys: string[]): unknown => {
  if (!o) return undefined;
  for (const k of keys) if (o[k] !== undefined) return o[k];
  return undefined;
};
const timeOf = (x: unknown): number | undefined => {
  if (typeof x === 'string') { const t = Date.parse(x); return Number.isFinite(t) ? t : undefined; }
  const o = obj(x);
  if (!o) return undefined;
  return timeOf(pick(o, 'physicalTime', 'physical_time'));
};
/** Civil date {year, month, day} or "YYYY-MM-DD" → YYYY-MM-DD. */
export function civilDate(x: unknown): string | undefined {
  if (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x)) return x.slice(0, 10);
  const o = obj(x);
  if (!o) return undefined;
  const inner = obj(o['date']) ?? o;
  const y = num(inner['year']); const m = num(inner['month']); const d = num(inner['day']);
  if (!y || !m || !d) return undefined;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// ── parsers ──────────────────────────────────────────────────────────────────

export function parseHeartRate(dp: unknown): HrSample | null {
  const hr = obj(pick(obj(dp), 'heartRate', 'heart_rate'));
  const t = timeOf(pick(hr, 'sampleTime', 'sample_time'));
  const bpm = num(pick(hr, 'beatsPerMinute', 'beats_per_minute'));
  if (t === undefined || bpm === undefined) return null;
  const motion = str(pick(obj(pick(hr, 'metadata')), 'motionContext', 'motion_context'));
  return { t, bpm, ...(motion && motion !== 'MOTION_CONTEXT_UNSPECIFIED' ? { moving: motion !== 'SEDENTARY' } : {}) };
}

export function parseHrv(dp: unknown): HrvSample | null {
  const h = obj(pick(obj(dp), 'heartRateVariability', 'heart_rate_variability'));
  const t = timeOf(pick(h, 'sampleTime', 'sample_time'));
  const rmssd = num(pick(h, 'rootMeanSquareOfSuccessiveDifferencesMilliseconds', 'root_mean_square_of_successive_differences_milliseconds', 'rmssd'));
  if (t === undefined || rmssd === undefined) return null;
  return { t, rmssd };
}

export function parseSteps(dp: unknown): StepsInterval | null {
  const s = obj(pick(obj(dp), 'steps'));
  const iv = obj(pick(s, 'interval'));
  const start = timeOf(pick(iv, 'startTime', 'start_time'));
  const end = timeOf(pick(iv, 'endTime', 'end_time'));
  const count = num(pick(s, 'count'));
  if (start === undefined || end === undefined || count === undefined) return null;
  return { start, end, count };
}

/** One daily data point → [date, the values it holds]. */
export function parseDaily(kind: keyof typeof DAILY_TYPES, dp: unknown): [string, DailyHealth] | null {
  const o = obj(dp);
  const body = obj(pick(o, ...({
    restingHr: ['dailyRestingHeartRate', 'daily_resting_heart_rate'],
    hrv: ['dailyHeartRateVariability', 'daily_heart_rate_variability'],
    respRate: ['dailyRespiratoryRate', 'daily_respiratory_rate'],
    spo2: ['dailyOxygenSaturation', 'daily_oxygen_saturation'],
    temp: ['dailySleepTemperatureDerivations', 'daily_sleep_temperature_derivations'],
  } as const)[kind]));
  const date = civilDate(pick(body, 'date'));
  if (!body || !date) return null;
  const out: DailyHealth = {};
  if (kind === 'restingHr') { const v = num(pick(body, 'beatsPerMinute')); if (v) out.restingHr = v; }
  if (kind === 'hrv') {
    const v = num(pick(body, 'averageHeartRateVariabilityMilliseconds'));
    const deep = num(pick(body, 'deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds'));
    const nonRem = num(pick(body, 'nonRemHeartRateBeatsPerMinute'));
    if (v) out.hrvRmssd = v;
    if (deep) out.hrvDeepRmssd = deep;
    if (nonRem) out.nonRemHr = nonRem;
  }
  if (kind === 'respRate') {
    const v = num(pick(body, 'breathsPerMinute', 'averageBreathsPerMinute', 'fullSleepBreathsPerMinute'));
    if (v) out.respRate = v;
  }
  if (kind === 'spo2') {
    const v = num(pick(body, 'averagePercentage', 'percentage', 'averageOxygenSaturationPercentage'));
    if (v) out.spo2 = v;
  }
  if (kind === 'temp') {
    // DailySleepTemperatureDerivations: nightlyTemperatureCelsius (always), baselineTemperatureCelsius
    // (the median of the last 30 nights, once there are enough), relativeNightlyStddev30dCelsius
    const nightly = num(pick(body, 'nightlyTemperatureCelsius', 'nightly_temperature_celsius'));
    const base = num(pick(body, 'baselineTemperatureCelsius', 'baseline_temperature_celsius'));
    if (nightly !== undefined) out.tempNightly = nightly;
    if (base !== undefined) out.tempBaseline = base;
    if (nightly !== undefined && base !== undefined) out.tempDelta = Math.round((nightly - base) * 100) / 100;
  }
  return Object.keys(out).length ? [date, out] : null;
}

/** A sleep session → [the civil date it ends on, the night]. Main sleep only. */
export function parseSleep(dp: unknown, ymdOf: (ms: number) => string): [string, SleepNight] | null {
  const r = parseAnySleep(dp, ymdOf);
  return r && r.main ? [r.date, r.night] : null;
}

/** Any sleep session, with whether Google calls it the night's main one (F88: the others are naps). */
export function parseAnySleep(dp: unknown, ymdOf: (ms: number) => string): { date: string; night: SleepNight; main: boolean; stages: string | null } | null {
  const s = obj(pick(obj(dp), 'sleep'));
  const iv = obj(pick(s, 'interval'));
  // F79: Google's own civil end date (the wearer's clock when the night ended) files the night, when it is there
  const civilEnd = pick(iv, 'civilEndTime', 'civil_end_time');
  const civilDay = typeof civilEnd === 'string' && /^\d{4}-\d{2}-\d{2}/.test(civilEnd) ? civilEnd.slice(0, 10) : civilDate(pick(obj(civilEnd), 'date'));
  const start = timeOf(pick(iv, 'startTime', 'start_time'));
  const end = timeOf(pick(iv, 'endTime', 'end_time'));
  if (start === undefined || end === undefined || end <= start) return null;
  const meta = obj(pick(s, 'metadata'));
  // Google's field is `mainSleep`, and it leaves out a false one: what is not called a nap may be the
  // night (the sync takes the day's longest).
  const main = pick(meta, 'mainSleep', 'main_sleep', 'main') !== false && pick(meta, 'nap') !== true;
  const sum = obj(pick(s, 'summary'));
  const inBed = num(pick(sum, 'minutesInSleepPeriod')) ?? Math.round((end - start) / 60_000);
  // A short nap can come without a summary: its length then.
  const asleep = num(pick(sum, 'minutesAsleep')) ?? (main ? undefined : inBed);
  const awake = num(pick(sum, 'minutesAwake')) ?? (asleep !== undefined ? inBed - asleep : undefined);
  if (asleep === undefined) return null;
  const stages = Array.isArray(pick(sum, 'stagesSummary')) ? (pick(sum, 'stagesSummary') as unknown[]) : [];
  const stageMin = (t: string): number | undefined => {
    const row = stages.map(obj).find((r) => pick(r, 'type') === t);
    return row ? num(pick(row, 'minutes')) : undefined;
  };
  const wakeRow = stages.map(obj).find((r) => pick(r, 'type') === 'AWAKE');
  const night: SleepNight = {
    start: new Date(start).toISOString(), end: new Date(end).toISOString(),
    minutesAsleep: asleep, minutesAwake: awake ?? 0, minutesInBed: inBed,
    efficiency: inBed > 0 ? Math.min(1, asleep / inBed) : 0,
  };
  const deep = stageMin('DEEP'); const light = stageMin('LIGHT'); const rem = stageMin('REM');
  if (deep !== undefined) night.deepMin = deep;
  if (light !== undefined) night.lightMin = light;
  if (rem !== undefined) night.remMin = rem;
  const wc = wakeRow ? num(pick(wakeRow, 'count')) : undefined;
  if (wc !== undefined) night.wakeCount = wc;
  const fall = num(pick(sum, 'minutesToFallAsleep'));
  if (fall !== undefined) night.minutesToFallAsleep = fall;
  // F89: every stage with its start and end
  const segs = (Array.isArray(pick(s, 'stages')) ? (pick(s, 'stages') as unknown[]) : []).map(obj)
    .map((x) => ({ start: timeOf(pick(x, 'startTime', 'start_time')) ?? NaN, end: timeOf(pick(x, 'endTime', 'end_time')) ?? NaN, type: str(pick(x, 'type')) ?? '' }))
    .filter((x) => Number.isFinite(x.start) && Number.isFinite(x.end));
  return { date: civilDay ?? ymdOf(end), night, main, stages: encodeStages(segs, start, end) };
}

export function parseDevice(x: unknown): PairedDevice | null {
  const o = obj(x);
  const id = str(pick(o, 'name'));
  if (!o || !id) return null;
  const d: PairedDevice = { id, model: str(pick(o, 'deviceVersion', 'displayName', 'model')) ?? 'Fitbit device' };
  const type = str(pick(o, 'deviceType')); if (type) d.type = type;
  const bl = num(pick(o, 'batteryLevel')); if (bl !== undefined) d.battery = bl;
  const bs = str(pick(o, 'batteryStatus')); if (bs) d.batteryStatus = bs;
  const ls = str(pick(o, 'lastSyncTime')); if (ls) d.lastSyncTime = ls;
  return d;
}

// ── client ───────────────────────────────────────────────────────────────────

export interface HealthHttp {
  /** A fresh access token (force = refresh even if the current one looks valid). */
  token(force?: boolean): Promise<string>;
  fetchFn: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** F79: lists that stopped with pages left (never a whole day). */
const TRUNCATED = new WeakSet<unknown[]>();
export const isTruncated = (list: unknown[]): boolean => TRUNCATED.has(list);
/** NF3 — at most 5 requests a second per user. */
const MIN_GAP_MS = 200;

export class GoogleHealthClient {
  private last = 0;
  constructor(private readonly http: HealthHttp) {}

  private async throttle(): Promise<void> {
    const gap = this.last + MIN_GAP_MS - Date.now();
    if (gap > 0) await (this.http.sleep ?? wait)(gap);
    this.last = Date.now();
  }

  async get(path: string, query: Record<string, string> = {}): Promise<J> {
    const q = new URLSearchParams(query).toString();
    const url = `${HEALTH_API}${path}${q ? `?${q}` : ''}`;
    let authRetry = false;
    let flaky = 0;
    for (let attempt = 0; attempt < 5; attempt++) {
      await this.throttle();
      const token = await this.http.token(authRetry);
      let res: Response;
      try {
        res = await this.http.fetchFn(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
      } catch (err) {
        // F80: a network error (fetch rejects with a TypeError) is tried once more after a short wait
        if (!(err instanceof TypeError) || flaky++ >= 1) throw err;
        await (this.http.sleep ?? wait)(1000 + Math.random() * 500);
        continue;
      }
      if (res.status === 401 && !authRetry) { authRetry = true; continue; }
      // F80: a server error (500, 502) is tried once more after a short wait
      if ((res.status === 500 || res.status === 502) && flaky++ < 1) { await (this.http.sleep ?? wait)(1000 + Math.random() * 500); continue; }
      if (res.status === 429 || res.status === 503 || res.status === 504) {
        await (this.http.sleep ?? wait)(Math.min(30_000, 1000 * 2 ** attempt + Math.random() * 500));
        continue;
      }
      let body: J = {};
      try { body = (await res.json()) as J; } catch { /* empty */ }
      if (res.ok) return body;
      const err = obj(body['error']);
      const reason = reasonOf(err);
      const message = str(err?.['message']) ?? `Google Health answered ${res.status}`;
      if (reason === 'ACCOUNT_NOT_LINKED') throw new NotLinkedError(message, res.status, reason);
      if (res.status === 401) throw new AuthExpiredError(message, res.status, reason);
      throw new HealthApiError(message, res.status, reason);
    }
    throw new HealthApiError('Google Health is busy; try again in a minute.', 429);
  }

  /** Every page of a list (bounded: `maxPages`). F79: when pages remain, the list is marked truncated (`isTruncated`). */
  async listAll(type: string, filter: string, pageSize: number, maxPages = 40): Promise<unknown[]> {
    const out: unknown[] = [];
    let token: string | undefined;
    for (let i = 0; i < maxPages; i++) {
      const page = await this.get(`/users/me/dataTypes/${type}/dataPoints`, { filter, pageSize: String(pageSize), ...(token ? { pageToken: token } : {}) });
      if (Array.isArray(page['dataPoints'])) out.push(...(page['dataPoints'] as unknown[]));
      token = str(page['nextPageToken']);
      if (!token) break;
    }
    if (token) TRUNCATED.add(out);
    return out;
  }

  /** Physical-time window [from, to) of a sample or interval type. */
  minuteData(kind: keyof typeof MINUTE_TYPES, fromMs: number, toMs: number): Promise<unknown[]> {
    const t = MINUTE_TYPES[kind];
    const filter = `${t.field} >= "${new Date(fromMs).toISOString()}" AND ${t.field} < "${new Date(toMs).toISOString()}"`;
    // a day of per-second samples is ~86 400 points: enough pages for it even when Google pages at 1 000
    return this.listAll(t.path, filter, 10_000, 200);
  }

  private dailyCamel = false;
  /** Civil dates [from, to] of a daily type. The filter field's case is undocumented: snake first, camel on a filter error. */
  async dailyData(kind: keyof typeof DAILY_TYPES, from: string, toExclusive: string): Promise<unknown[]> {
    const t = DAILY_TYPES[kind];
    const make = (camel: boolean) => {
      const f = camel ? t.field.replace(/_([a-z])/g, (_m, c: string) => c.toUpperCase()) : t.field;
      return `${f}.date >= "${from}" AND ${f}.date < "${toExclusive}"`;
    };
    try {
      return await this.listAll(t.path, make(this.dailyCamel), 1000);
    } catch (err) {
      if (!(err instanceof HealthApiError) || err.status !== 400 || this.dailyCamel) throw err;
      this.dailyCamel = true;
      return this.listAll(t.path, make(true), 1000);
    }
  }

  /** Sleep sessions ending in [from, to) (civil end time). Page size max 25. */
  sleepData(from: string, toExclusive: string): Promise<unknown[]> {
    return this.listAll('sleep', `sleep.interval.civil_end_time >= "${from}T00:00:00" AND sleep.interval.civil_end_time < "${toExclusive}T00:00:00"`, 25);
  }

  async identity(): Promise<{ healthUserId?: string }> {
    const j = await this.get('/users/me/identity');
    const id = str(j['healthUserId']);
    return id ? { healthUserId: id } : {};
  }

  async devices(): Promise<PairedDevice[]> {
    const j = await this.get('/users/me/pairedDevices', { pageSize: '100' });
    return (Array.isArray(j['pairedDevices']) ? (j['pairedDevices'] as unknown[]) : []).map(parseDevice).filter((d): d is PairedDevice => d !== null);
  }
}

function reasonOf(err: J | undefined): string | undefined {
  const details = Array.isArray(err?.['details']) ? (err!['details'] as unknown[]) : [];
  for (const d of details) { const r = str(obj(d)?.['reason']); if (r) return r; }
  const status = str(err?.['status']);
  const msg = str(err?.['message']) ?? '';
  if (/ACCOUNT_NOT_LINKED/.test(msg)) return 'ACCOUNT_NOT_LINKED';
  return status;
}
