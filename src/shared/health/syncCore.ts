// One Google Health sync, pure (Decision 76; Decision 77 phase C, F20): the
// desktop runs it over its health files (main/health/service.ts), the owner's
// server over its documents (engine/health.mjs). Everything outside comes in:
// a store, the Google client (with its fetch and token), the clock, the
// owner's local date and the last forget. Moved from service.ts's runSync.

import { buildDay, dayHasData, mergeDayFrom, resyncFrom, utcDateOf, utcDates, utcDayStart, type HrSample, type HrvSample, type StepsInterval } from './minutes';
import { DAY_MS, type DailyFile, type DailyHealth, type HealthScopeKey, type HealthState, type MinuteDay, type SleepNap } from './types';
import type { HealthResult, SyncSummary } from './port';
import { addDaysYMD } from '../ymd';
import {
  DAILY_TYPES, HealthApiError, isTruncated, MINUTE_TYPES, parseDaily, parseHeartRate, parseAnySleep, parseHrv, parseSteps, type GoogleHealthClient,
} from './google';
import { SignInExpired } from './token';
import { trimDayBefore } from './mirror';

export const FIRST_SYNC_DAYS = 14;
export const MAX_SYNC_DAYS = 90;
/** F79: a step interval may begin this long before the day (or the resume point) and still belong partly to it. */
export const STEP_LOOKBACK_MS = 15 * 60_000;
/** A watch that was offline syncs days late: re-read back to the last day that had heart rate, this far at most. */
export const LATE_SYNC_DAYS = 7;

/** F80: the stored data was forgotten while the sync ran: it stops, and writes nothing more. */
export class ForgottenDuringSync extends Error {
  constructor() { super('Stopped: your stored health data was forgotten while the sync ran.'); }
}

/** What the sync reads and writes (the desktop's HealthStore, the server's documents). */
export interface SyncStorePort {
  readState(): HealthState;
  /** A value of undefined removes the field. */
  patchState(patch: { [K in keyof HealthState]?: HealthState[K] | undefined }): void;
  readDay(date: string): MinuteDay | null;
  writeDay(day: MinuteDay): void;
  readDaily(): DailyFile;
  mergeDaily(days: Record<string, DailyHealth>, opts?: { replaceDemo?: boolean }): void;
}

export interface SyncCoreInput {
  store: SyncStorePort;
  api: GoogleHealthClient;
  scopes: readonly HealthScopeKey[];
  now: number;
  /** The owner's local date of a moment (the desktop's zone, or the server's configured one). */
  ymdOf: (ms: number) => string;
  /** Days asked for (`--days`); undefined = a routine sync. */
  days?: number;
  /** Throws when the sync must stop writing (a forget meanwhile). */
  alive?: () => void;
  /** Whether the sign-in still exists at the end (a disconnect during the sync wins). */
  signedIn: () => boolean;
  /** F25: the owner's last forget (ms); nothing from before it is read. */
  notBefore?: number | null;
  /** F25: the forget floor as it is now (a forget may arrive while the sync runs); asked before every write. */
  floorNow?: () => number | null;
}

export async function runSyncCore(input: SyncCoreInput): Promise<HealthResult> {
  const { store, api, now, ymdOf } = input;
  const state = store.readState();
  const today = utcDateOf(now);
  const notBefore = input.notBefore !== null && input.notBefore !== undefined && Number.isFinite(input.notBefore) && input.notBefore < now ? input.notBefore : null;
  const nbDay = notBefore !== null ? utcDateOf(notBefore) : null;
  const asked = input.days !== undefined && Number.isFinite(input.days) ? input.days : undefined;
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
  let from = asked !== undefined || !state.minutesThrough
    ? utcDateOf(now - (days - 1) * DAY_MS)
    : utcDateOf(Math.max(lateFloor, Math.min(utcDayStart(state.minutesThrough) - DAY_MS, lastHr)));
  if (nbDay !== null && from < nbDay) from = nbDay; // F25
  const errors: string[] = [];
  const has = (k: HealthScopeKey): boolean => input.scopes.includes(k);
  const parse: Record<string, { raw: number; parsed: number }> = {};
  const count = (type: string, raw: number, parsed: number): void => {
    const c = parse[type] ?? (parse[type] = { raw: 0, parsed: 0 });
    c.raw += raw; c.parsed += parsed;
  };
  const summary: SyncSummary = { minuteDays: 0, heartRateMinutes: 0, nights: 0, devices: 0, errors, parse };
  const alive = (): void => { input.alive?.(); };
  // F80: a sync where no request got an answer (offline) is a failure, not a fresh sync
  let answered = 0;
  const incomplete = new Set<string>();

  try {
    // F73: days whose minute file was unreadable are read whole again (within 90 days)
    const floor90 = utcDateOf(now - (MAX_SYNC_DAYS - 1) * DAY_MS);
    const refetch = (state.refetchDays ?? []).filter((d) => d >= floor90 && d < from && (nbDay === null || d >= nbDay));
    for (const date of [...refetch, ...utcDates(from, today)]) {
      const prev = store.readDay(date);
      // F59: a routine sync reads the current day from the last stored minute minus an hour, not the whole day
      const partial = asked === undefined && date === today && state.minutesThrough === today && !!prev && !prev.demo;
      // F78: each type resumes from its own last stored minute (steps can run hours ahead of heart rate)
      const floor = date === nbDay && notBefore !== null ? notBefore : utcDayStart(date); // F25
      const aHr = Math.max(floor, partial ? resyncFrom(date, prev!, 'hr') : utcDayStart(date));
      const aSteps = Math.max(floor, partial ? resyncFrom(date, prev!, 'steps') : utcDayStart(date));
      const b = Math.min(utcDayStart(date) + DAY_MS, now + 60_000);
      const parts: { hr?: HrSample[]; steps?: StepsInterval[]; hrv?: HrvSample[] } = {};
      const fetchType = async <T>(kind: keyof typeof MINUTE_TYPES, parser: (x: unknown) => T | null, a: number): Promise<T[] | undefined> => {
        if (!has(MINUTE_TYPES[kind].scope)) return undefined;
        try {
          const raw = await api.minuteData(kind, a, b);
          answered++;
          // F79: a day Google pages past the page limit is not complete: said, and read again next time
          if (isTruncated(raw)) { errors.push(`${MINUTE_TYPES[kind].path} ${date}: more data than one read can hold; it is read again on the next sync`); incomplete.add(date); }
          const out = raw.map(parser).filter((x): x is T => x !== null);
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
      const steps = await fetchType('steps', parseSteps, aSteps - (aSteps === floor && floor !== utcDayStart(date) ? 0 : STEP_LOOKBACK_MS)); if (steps) parts.steps = steps;
      const hrv = await fetchType('hrv', parseHrv, aHr); if (hrv) parts.hrv = hrv;
      alive();
      // F67: read the day again, so Bluetooth minutes written while Google answered are kept
      const latest = store.readDay(date) ?? prev;
      let day: MinuteDay | null = partial
        ? mergeDayFrom(date, { ...(parts.steps ? { steps: parts.steps } : {}) }, mergeDayFrom(date, { ...(parts.hr ? { hr: parts.hr } : {}), ...(parts.hrv ? { hrv: parts.hrv } : {}) }, latest, aHr), aSteps)
        : buildDay(date, parts, latest?.demo ? null : latest);
      if (date === nbDay && notBefore !== null) day = trimDayBefore(day, notBefore); // F25
      // F25: a forget that arrived while this sync ran wins over what it read
      const fNow = input.floorNow?.() ?? null;
      if (day && fNow !== null && fNow < now + 60_000) {
        const fDay = utcDateOf(fNow);
        if (date < fDay) day = null;
        else if (date === fDay) day = trimDayBefore(day, fNow);
      }
      if (day && (dayHasData(day) || prev)) { store.writeDay(day); summary.minuteDays++; }
      if (day) summary.heartRateMinutes += day.hr.filter((x) => x !== null).length;
    }

    // Daily values, by the wearer's civil date (local).
    const localToday = ymdOf(now);
    const stored = Object.entries(store.readDaily().days).filter(([, v]) => !v.demo).map(([k]) => k).sort();
    const lastNight = stored[stored.length - 1];
    const dFloor = addDaysYMD(localToday, -(LATE_SYNC_DAYS + 3));
    const dSince = [addDaysYMD(state.dailyThrough ?? localToday, -3), lastNight ?? dFloor].sort()[0]!;
    // F73: after an unreadable daily.json with no good copy, 90 days of nights are read again
    let dFrom = store.readState().backfillDaily ? addDaysYMD(localToday, -MAX_SYNC_DAYS)
      : asked !== undefined || !state.dailyThrough ? addDaysYMD(localToday, -days) : (dSince < dFloor ? dFloor : dSince);
    // F25: no night up to the forget's day
    const nightFloor = notBefore !== null ? ymdOf(notBefore) : null;
    if (nightFloor !== null && dFrom <= nightFloor) dFrom = addDaysYMD(nightFloor, 1);
    const dTo = addDaysYMD(localToday, 1);
    const nights: Record<string, DailyHealth> = {};
    let sleepDetailRead = false;
    const readAt = new Date(now).toISOString();
    const put = (date: string, v: DailyHealth): void => {
      if (nightFloor !== null && date <= nightFloor) return;
      const read: Record<string, string> = { ...nights[date]?.read };
      for (const k of Object.keys(v)) if (k !== 'read' && k !== 'demo') read[k] = readAt;
      nights[date] = { ...nights[date], ...v, read };
    };
    if (dFrom < dTo) {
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
          // F88: data stored before naps were kept: one longer read brings them in
          let sFrom = asked === undefined && state.dailyThrough && !state.sleepDetailRead ? addDaysYMD(localToday, -MAX_SYNC_DAYS) : dFrom;
          if (nightFloor !== null && sFrom <= nightFloor) sFrom = addDaysYMD(nightFloor, 1);
          if (sFrom > dFrom) sFrom = dFrom;
          const raw = await api.sleepData(sFrom, dTo);
          answered++;
          // F79: a night already stored keeps its date (re-read after travel it would land on another
          // local date); a new night goes by Google's civil end date, else the owner's local date
          const filed = new Map<string, string>();
          for (const [date, v] of Object.entries(store.readDaily().days)) if (v.sleep?.end) filed.set(v.sleep.end, date);
          let ok = 0;
          const naps = new Map<string, SleepNap[]>();
          const nap = (date: string, n: { start: string; end: string; minutesAsleep: number }): void => {
            naps.set(date, [...(naps.get(date) ?? []), { start: n.start, end: n.end, minutesAsleep: n.minutesAsleep }]);
          };
          for (const dp of raw) {
            const r = parseAnySleep(dp, ymdOf);
            if (!r) continue;
            ok++;
            if (!r.main) { nap(r.date, r.night); continue; }
            const date = filed.get(r.night.end) ?? r.date;
            const cur = nights[date]?.sleep;
            // Two "main" sleeps on one day: the longer is the night, the other is kept as a nap
            if (cur && cur.start === r.night.start) continue;
            if (cur) nap(date, r.night.minutesAsleep > cur.minutesAsleep ? cur : r.night);
            if (!cur || r.night.minutesAsleep > cur.minutesAsleep) put(date, { sleep: r.night, ...(r.stages ? { stages: { start: r.night.start, seq: r.stages } } : {}) });
          }
          // Every day read gets its list as Google has it now, also when a nap was deleted there
          for (const [date, v] of Object.entries(store.readDaily().days)) if (v.naps?.length && !v.demo && date >= sFrom && date < dTo && !naps.has(date)) naps.set(date, []);
          for (const [date, list] of naps) put(date, { naps: list.sort((a, b) => a.start.localeCompare(b.start)) });
          sleepDetailRead = !isTruncated(raw);
          count('sleep', raw.length, ok);
        } catch (err) {
          if (err instanceof SignInExpired) throw err;
          errors.push(`sleep: ${(err as Error).message}`);
        }
      }
    }
    // NF2: a type Google sent but KRNL0 could not read is said, never silent.
    for (const [type, c] of Object.entries(parse)) {
      if (c.raw > 0 && c.parsed === 0 && type !== 'sleep') errors.push(`${type}: Google sent ${c.raw} values KRNL0 could not read (krnl health probe shows them)`);
    }
    // F25: a forget that arrived while this sync ran: no night up to its day
    const fLate = input.floorNow?.() ?? null;
    if (fLate !== null) { const fYmd = ymdOf(fLate); for (const d of Object.keys(nights)) if (d <= fYmd) delete nights[d]; }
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
    store.patchState({
      connected: input.signedIn(), lastSyncAt: new Date(now).toISOString(), minutesThrough: today, dailyThrough: localToday,
      ...(sleepDetailRead ? { sleepDetailRead: true } : {}),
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
  const hours = Math.round(summary.heartRateMinutes / 60);
  return {
    ok: true,
    message: `Synced ${summary.minuteDays} day${summary.minuteDays === 1 ? '' : 's'} (${hours} h of heart rate) and ${summary.nights} night${summary.nights === 1 ? '' : 's'}${errors.length ? ` · ${errors.length} part${errors.length === 1 ? '' : 's'} failed (krnl health status)` : ''}.`,
    data: summary,
  };
}
