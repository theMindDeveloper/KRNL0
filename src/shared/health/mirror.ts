// Health and the coach's log through the owner's server (Decision 77,
// health-server-sync.md F1, F2, F9). Document names and the merges.
//
// Every merge here is commutative and idempotent: merge(a, b) equals
// merge(b, a), and merge(a, merge(a, b)) equals merge(a, b). So two devices
// that exchange copies in any order end with the same document, and sync
// needs no base copy. Pure: no fs, no clock.

import { MINUTES_PER_DAY, type DailyFile, type DailyHealth, type HealthState, type MinuteDay, type PairedDevice } from './types';

// ── Names ─────────────────────────────────────────────────────────────────

export const HEALTH_DAILY = 'health:daily';
export const HEALTH_STATUS = 'health:status';
export const HEALTH_FORGOTTEN = 'health:forgotten';
const DAY_DOC = /^health:day:(\d{4}-\d{2}-\d{2})$/;
const COACH_DOC = /^coach:([A-Za-z0-9_-]{1,64}):log:(\d{4}-\d{2})$/;

export const healthDayDoc = (date: string): string => `health:day:${date}`;
export const coachLogDoc = (boardId: string, month: string): string => `coach:${boardId}:log:${month}`;
export const dayOfDoc = (name: string): string | null => DAY_DOC.exec(name)?.[1] ?? null;
export const coachDocOf = (name: string): { boardId: string; month: string } | null => {
  const m = COACH_DOC.exec(name);
  return m && m[1] && m[2] ? { boardId: m[1], month: m[2] } : null;
};

/** A document this module merges (health or the coach's log), not a board. */
export function isDataDoc(name: string): boolean {
  return name === HEALTH_DAILY || name === HEALTH_STATUS || name === HEALTH_FORGOTTEN || DAY_DOC.test(name) || COACH_DOC.test(name);
}

/** Health documents the owner's forget removes (the marker stays). */
export const isForgettable = (name: string): boolean => name.startsWith('health:') && name !== HEALTH_FORGOTTEN;

/** Today first, then the newest days, the rest by name (F5: the useful part arrives first). */
export function dataDocOrder(a: string, b: string): number {
  const rank = (n: string): number => (n === HEALTH_FORGOTTEN ? 0 : n === HEALTH_STATUS ? 1 : n === HEALTH_DAILY ? 2 : DAY_DOC.test(n) ? 3 : 4);
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  return b.localeCompare(a); // newest day / month first
}

// ── Helpers ───────────────────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** A canonical JSON text: object keys sorted, so equal content gives equal text. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : canonical(x))).join(',')}]`;
  if (isObj(v)) {
    const keys = Object.keys(v).filter((k) => v[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

export const sameData = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);

/** The bigger of two by canonical text: a deterministic tie-break that ignores order. */
function pick<T>(a: T, b: T): T {
  return canonical(a) >= canonical(b) ? a : b;
}

// ── Minute days ───────────────────────────────────────────────────────────

const ARRAYS = ['hr', 'hrMin', 'hrMax', 'hrN', 'steps', 'hrv', 'move', 'ble'] as const;

function arr(d: Obj, k: string): Array<number | null> {
  const a = d[k];
  const out: Array<number | null> = new Array<number | null>(MINUTES_PER_DAY).fill(null);
  if (!Array.isArray(a)) return out;
  for (let i = 0; i < MINUTES_PER_DAY; i++) out[i] = num(a[i]);
  return out;
}

/**
 * F2 for one minute: a Google reading beats a Bluetooth one; between two of
 * the same kind, more samples win; then the bigger values. Steps, HRV and the
 * moving share each keep the larger value. Every part is a join (max on a
 * total order), so the merge is commutative, associative and idempotent: any
 * number of devices end with the same day, whatever order copies meet in.
 */
export function mergeMinuteDays(a: MinuteDay, b: MinuteDay): MinuteDay {
  const A = a as unknown as Obj;
  const B = b as unknown as Obj;
  const ax = Object.fromEntries(ARRAYS.map((k) => [k, arr(A, k)])) as Record<(typeof ARRAYS)[number], Array<number | null>>;
  const bx = Object.fromEntries(ARRAYS.map((k) => [k, arr(B, k)])) as Record<(typeof ARRAYS)[number], Array<number | null>>;
  const out = Object.fromEntries(ARRAYS.map((k) => [k, new Array<number | null>(MINUTES_PER_DAY).fill(null)])) as Record<(typeof ARRAYS)[number], Array<number | null>>;
  let anyMove = false;
  let anyBle = false;
  for (let i = 0; i < MINUTES_PER_DAY; i++) {
    const ah = ax.hr[i] ?? null;
    const bh = bx.hr[i] ?? null;
    // The heart-rate reading is chosen whole by one total order (a join, so the
    // merge is associative too): any reading beats none, Google beats
    // Bluetooth, more samples beat fewer, then the larger values.
    const keyOf = (x: typeof ax): number[] => {
      const h = x.hr[i] ?? null;
      return h === null ? [0] : [1, (x.ble[i] ?? 0) > 0 ? 0 : 1, x.hrN[i] ?? 0, h, x.hrMin[i] ?? -1, x.hrMax[i] ?? -1];
    };
    const ka = keyOf(ax);
    const kb = keyOf(bx);
    let bWins = false;
    for (let k = 0; k < Math.max(ka.length, kb.length); k++) {
      const d = (kb[k] ?? -Infinity) - (ka[k] ?? -Infinity);
      if (d !== 0) { bWins = d > 0; break; }
    }
    const s = bWins ? bx : ax;
    out.hr[i] = s.hr[i] ?? null;
    out.hrMin[i] = out.hr[i] === null ? null : s.hrMin[i] ?? null;
    out.hrMax[i] = out.hr[i] === null ? null : s.hrMax[i] ?? null;
    out.hrN[i] = out.hr[i] === null ? null : s.hrN[i] ?? null;
    out.ble[i] = out.hr[i] !== null && (s.ble[i] ?? 0) > 0 ? 1 : null;
    // HRV and the moving share: both sides read the same Google values; the larger is kept (a join).
    const larger = (x: number | null | undefined, y: number | null | undefined): number | null => {
      const v = [x, y].filter((n): n is number => n !== null && n !== undefined);
      return v.length ? Math.max(...v) : null;
    };
    out.hrv[i] = larger(ax.hrv[i], bx.hrv[i]);
    out.move[i] = larger(ax.move[i], bx.move[i]);
    const st = [ax.steps[i], bx.steps[i]].filter((x): x is number => x !== null && x !== undefined);
    out.steps[i] = st.length ? Math.max(...st) : null;
    if (out.move[i] !== null) anyMove = true;
    if (out.ble[i] !== null) anyBle = true;
  }
  const date = typeof A.date === 'string' ? A.date : String(B.date ?? '');
  const day: MinuteDay = { v: 1, date, hr: out.hr, hrMin: out.hrMin, hrMax: out.hrMax, hrN: out.hrN, steps: out.steps, hrv: out.hrv };
  if (anyMove) day.move = out.move;
  if (anyBle) day.ble = out.ble;
  return day;
}

// ── Nights and daily values ───────────────────────────────────────────────

/** The larger of two field values on one total order: numbers by value, a night by time in bed, then its text. */
function largerValue(a: unknown, b: unknown): unknown {
  if (a === undefined) return b;
  if (b === undefined) return a;
  if (typeof a === 'number' && typeof b === 'number') return a >= b ? a : b;
  const bed = (x: unknown): number => (isObj(x) && typeof x.minutesInBed === 'number' ? x.minutesInBed : -1);
  if (bed(a) !== bed(b)) return bed(a) > bed(b) ? a : b;
  return pick(a, b);
}

/**
 * F2: per date, every field either side has; where both have one, the larger
 * value (both normally hold the same Google value). A join per field, so the
 * merge is order-free.
 */
export function mergeDailyHealth(a: DailyHealth, b: DailyHealth): DailyHealth {
  const out: Obj = {};
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    if (k === 'demo') continue;
    const v = largerValue((a as Obj)[k], (b as Obj)[k]);
    if (v !== undefined) out[k] = v;
  }
  return out as DailyHealth;
}

export function mergeDailyFiles(a: DailyFile, b: DailyFile): DailyFile {
  const days: Record<string, DailyHealth> = {};
  const da = isObj(a.days) ? a.days : {};
  const db = isObj(b.days) ? b.days : {};
  for (const date of [...new Set([...Object.keys(da), ...Object.keys(db)])].sort()) {
    const x = da[date];
    const y = db[date];
    const v = x && y ? mergeDailyHealth(x, y) : (x ?? y);
    if (v) days[date] = v;
  }
  return { v: 1, days };
}

// ── The watch's status ────────────────────────────────────────────────────

/**
 * What of state.json travels (F1): the watch and when Google was last read.
 * No email, no Google user id, no error text, no consent, no sign-in, and
 * not how far this device has read (each device keeps its own).
 */
export interface HealthStatusDoc {
  v: 1;
  devices?: PairedDevice[];
  lastSyncAt?: string;
}

export function statusOf(state: HealthState): HealthStatusDoc {
  const out: HealthStatusDoc = { v: 1 };
  if (state.devices) out.devices = state.devices.map((d) => {
    const o: PairedDevice = { id: d.id, model: d.model };
    if (d.type !== undefined) o.type = d.type;
    if (d.battery !== undefined) o.battery = d.battery;
    if (d.batteryStatus !== undefined) o.batteryStatus = d.batteryStatus;
    if (d.lastSyncTime !== undefined) o.lastSyncTime = d.lastSyncTime;
    return o;
  });
  if (state.lastSyncAt) out.lastSyncAt = state.lastSyncAt;
  return out;
}

const maxStr = (a?: string, b?: string): string | undefined => (a === undefined ? b : b === undefined ? a : a >= b ? a : b);

/** F2: the devices of the later sync, and that sync's time. A join. */
export function mergeStatus(a: HealthStatusDoc, b: HealthStatusDoc): HealthStatusDoc {
  const keyA = [a.lastSyncAt ?? '', canonical(a.devices ?? null)];
  const keyB = [b.lastSyncAt ?? '', canonical(b.devices ?? null)];
  const newer = keyA[0] !== keyB[0] ? (keyA[0]! > keyB[0]! ? a : b) : keyA[1]! >= keyB[1]! ? a : b;
  const out: HealthStatusDoc = { v: 1 };
  if (newer.devices) out.devices = newer.devices;
  const last = maxStr(a.lastSyncAt, b.lastSyncAt);
  if (last) out.lastSyncAt = last;
  return out;
}

// ── The forget marker ─────────────────────────────────────────────────────

export interface ForgottenDoc { v: 1; at: string }

export function mergeForgotten(a: ForgottenDoc, b: ForgottenDoc): ForgottenDoc {
  return { v: 1, at: maxStr(a.at, b.at) ?? a.at };
}

// ── The coach's log ───────────────────────────────────────────────────────

/** One month of the coach's log: raw events (unknown kinds from a newer app are kept as they are). */
export interface CoachMonthDoc { v: 1; events: Obj[] }

const idOf = (e: Obj): string | null => (typeof e.id === 'string' && e.id ? e.id : null);
const atOf = (e: Obj): string => (typeof e.at === 'string' ? e.at : '');

/**
 * F82 of health-biometrics, made order-free: a health-based headline or
 * verdict older than the newest `healthForgotten` keeps no health words.
 */
export function redactAfterForget(events: Obj[], forgottenAt: string | null): Obj[] {
  if (!forgottenAt) return events;
  return events.map((e) => {
    if (e.usesHealth !== true || atOf(e) > forgottenAt) return e;
    if (e.type === 'shown' && e.text !== '' && e.text !== undefined) return { ...e, text: '' };
    if (e.type === 'verdict' && e.words !== REDACTED_WORDS) return { ...e, words: REDACTED_WORDS, effect: 0, interval: [0, 0] };
    return e;
  });
}

export const REDACTED_WORDS = 'Based on health data that was deleted.';

const isRedacted = (e: Obj): boolean => (e.type === 'shown' && e.text === '') || (e.type === 'verdict' && e.words === REDACTED_WORDS);

/** The newest `healthForgotten` in a list of events, or null. */
export function lastForgottenAt(events: Obj[]): string | null {
  let last: string | null = null;
  for (const e of events) if (e.type === 'healthForgotten' && (last === null || atOf(e) > last)) last = atOf(e);
  return last;
}

/**
 * F2 and F9: every event by id, in time order; for the same id the redacted
 * copy wins, else a deterministic pick. `forgottenAt` is the newest forget
 * known on this device (any month), so the redaction reaches older months.
 */
export function mergeCoachMonths(a: CoachMonthDoc, b: CoachMonthDoc, forgottenAt: string | null = null): CoachMonthDoc {
  const byId = new Map<string, Obj>();
  for (const e of [...(Array.isArray(a.events) ? a.events : []), ...(Array.isArray(b.events) ? b.events : [])]) {
    if (!isObj(e)) continue;
    const id = idOf(e);
    if (!id) continue;
    const prev = byId.get(id);
    if (!prev) { byId.set(id, e); continue; }
    const pr = isRedacted(prev);
    const er = isRedacted(e);
    byId.set(id, pr !== er ? (pr ? prev : e) : pick(prev, e));
  }
  const all = [...byId.values()];
  const forgot = maxStr(lastForgottenAt(all) ?? undefined, forgottenAt ?? undefined) ?? null;
  const events = redactAfterForget(all, forgot).sort((x, y) => atOf(x).localeCompare(atOf(y)) || (idOf(x) ?? '').localeCompare(idOf(y) ?? ''));
  return { v: 1, events };
}

// ── A forget seen from another device (F9) ────────────────────────────────

/** The day without its minutes before `atMs` (by the minute's own UTC time); null when nothing is left. */
export function trimDayBefore(day: MinuteDay, atMs: number): MinuteDay | null {
  const dayStart = Date.parse(`${day.date}T00:00:00Z`);
  if (!Number.isFinite(dayStart)) return null;
  const cut = Math.floor((atMs - dayStart) / 60_000);
  if (cut <= 0) return day;
  if (cut >= MINUTES_PER_DAY) return null;
  const out = JSON.parse(JSON.stringify(day)) as unknown as Obj;
  let any = false;
  for (const k of ARRAYS) {
    const a = out[k];
    if (!Array.isArray(a)) continue;
    for (let i = 0; i < a.length; i++) {
      if (i < cut) a[i] = null;
      else if (k === 'hr' && a[i] !== null) any = true;
    }
  }
  return any ? (out as unknown as MinuteDay) : null;
}

/** Nights after the forget's day only (the earlier ones ended before it). */
export function trimDailyBefore(daily: DailyFile, atMs: number): DailyFile {
  const forgetDay = new Date(atMs).toISOString().slice(0, 10);
  return { v: 1, days: Object.fromEntries(Object.entries(isObj(daily.days) ? daily.days : {}).filter(([date]) => date > forgetDay)) };
}

// ── One entry point for the sync engine ───────────────────────────────────

/** Merges two copies of a data document; null when the name is not one. */
export function mergeDataDoc(name: string, a: unknown, b: unknown, ctx: { forgottenAt?: string | null } = {}): unknown {
  if (!isObj(a)) return b;
  if (!isObj(b)) return a;
  if (DAY_DOC.test(name)) return mergeMinuteDays(a as unknown as MinuteDay, b as unknown as MinuteDay);
  if (name === HEALTH_DAILY) return mergeDailyFiles(a as unknown as DailyFile, b as unknown as DailyFile);
  if (name === HEALTH_STATUS) return mergeStatus(a as unknown as HealthStatusDoc, b as unknown as HealthStatusDoc);
  if (name === HEALTH_FORGOTTEN) return mergeForgotten(a as unknown as ForgottenDoc, b as unknown as ForgottenDoc);
  if (COACH_DOC.test(name)) return mergeCoachMonths(a as unknown as CoachMonthDoc, b as unknown as CoachMonthDoc, ctx.forgottenAt ?? null);
  return null;
}
