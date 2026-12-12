// Health store (F5): `<boardDir>/health/`. Pure fs, no Electron, so the sys
// CLI reads it without the app (F13). Holds nothing secret (NF1).
//
//   health/state.json               HealthState (connection, devices, cursors)
//   health/daily.json               DailyFile (nights, resting HR, HRV, …)
//   health/minutes/YYYY-MM-DD.json  MinuteDay per UTC day
//
// The folder sits beside board.json, outside the parked-board folders, so every
// board of this folder shares it; server sync and board backups never read it.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'fs';
import { dirname, join } from 'path';
import { writeFileAtomic } from '../persistence/board';
import { MINUTES_PER_DAY, type DailyFile, type DailyHealth, type HealthState, type MinuteDay, type WorkSpan } from '../../shared/health/types';
import { utcDates } from '../../shared/health/minutes';

export const HEALTH_DIRNAME = 'health';
/** health-server-sync F9: the time of the owner's last forget, travels as `health:forgotten`. */
export const FORGOTTEN_FILE = 'forgotten.json';
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;

export const healthDirOf = (boardPath: string): string => join(dirname(boardPath), HEALTH_DIRNAME);

/** F73: a file is missing, read well, or there but unreadable (half written, bad bytes): never the same thing. */
export type FileRead<T> = { kind: 'missing' } | { kind: 'ok'; value: T } | { kind: 'bad' };

function readFile<T>(path: string, valid: (v: unknown) => v is T): FileRead<T> {
  if (!existsSync(path)) return { kind: 'missing' };
  try {
    const v: unknown = JSON.parse(readFileSync(path, 'utf8'));
    return valid(v) ? { kind: 'ok', value: v } : { kind: 'bad' };
  } catch { return { kind: 'bad' }; }
}

function readJson<T>(path: string): T | null {
  try { return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null; } catch { return null; }
}
function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileAtomic(path, JSON.stringify(value));
}

/** F73: an unreadable file is moved aside (`daily.corrupt-<ts>.json`), never written over. Returns where it went. */
export function quarantine(path: string, now = Date.now()): string | null {
  const to = path.replace(/\.json$/, `.corrupt-${now}.json`);
  try { renameSync(path, to); return to; } catch { return null; }
}

/** F73: the last good copy of a small file, written with every save. */
const bakOf = (path: string): string => `${path}.bak`;

const isState = (v: unknown): v is HealthState => !!v && typeof v === 'object' && (v as HealthState).v === 1 && typeof (v as HealthState).connected === 'boolean';
const isDaily = (v: unknown): v is DailyFile => !!v && typeof v === 'object' && (v as DailyFile).v === 1 && !!(v as DailyFile).days && typeof (v as DailyFile).days === 'object';
/** A minute day: 1440 values in every series it has, numbers or null. */
const isDay = (date: string) => (v: unknown): v is MinuteDay => {
  const d = v as MinuteDay;
  if (!d || typeof d !== 'object' || d.v !== 1 || d.date !== date) return false;
  for (const k of ['hr', 'hrMin', 'hrMax', 'hrN', 'steps', 'hrv'] as const) {
    const a = d[k];
    if (!Array.isArray(a) || a.length !== MINUTES_PER_DAY || !a.every((x) => x === null || (typeof x === 'number' && Number.isFinite(x)))) return false;
  }
  return true;
};

export class HealthStore {
  constructor(readonly dir: string) {}

  private minutesDir(): string { return join(this.dir, 'minutes'); }

  readState(): HealthState {
    const path = join(this.dir, 'state.json');
    const r = readFile(path, isState);
    if (r.kind === 'ok') return r.value;
    if (r.kind === 'missing') return { v: 1, connected: false };
    // F73: unreadable: moved aside; the last good copy comes back, or the state is rebuilt from the files
    // (the app confirms the connection from the sealed sign-in, HealthService.repairState)
    quarantine(path);
    const bak = readFile(bakOf(path), isState);
    const days = this.listDays();
    const next: HealthState = bak.kind === 'ok'
      ? bak.value
      : { v: 1, connected: false, rebuiltAt: new Date().toISOString(), ...(days.length ? { minutesThrough: days[days.length - 1]! } : {}) };
    this.writeState(next);
    return next;
  }

  writeState(next: HealthState): void {
    const path = join(this.dir, 'state.json');
    writeJson(path, next);
    try { copyFileSync(path, bakOf(path)); } catch { /* the copy is a safety net */ }
  }

  /** Merge fields in; a field given as `undefined` is removed. */
  patchState(patch: { [K in keyof HealthState]?: HealthState[K] | undefined }): HealthState {
    const merged: Record<string, unknown> = { ...this.readState(), ...patch, v: 1 };
    for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
    const next = merged as unknown as HealthState;
    this.writeState(next);
    return next;
  }

  readDaily(): DailyFile {
    const path = join(this.dir, 'daily.json');
    const r = readFile(path, isDaily);
    if (r.kind === 'ok') return r.value;
    if (r.kind === 'missing') return { v: 1, days: {} };
    // F73: a half-written daily.json is never read as empty (the next merge would write back one night):
    // moved aside; the last good copy comes back, else the next sync reads 90 days of nights again
    quarantine(path);
    const bak = readFile(bakOf(path), isDaily);
    if (bak.kind === 'ok') { writeJson(path, bak.value); return bak.value; }
    this.patchState({ backfillDaily: true });
    return { v: 1, days: {} };
  }

  /** Merge nights in: a value given replaces the stored one; values not given stay. */
  mergeDaily(days: Record<string, DailyHealth>, opts: { replaceDemo?: boolean } = {}): void {
    const cur = this.readDaily();
    for (const [date, v] of Object.entries(days)) {
      const prev = cur.days[date];
      const base = prev && !(opts.replaceDemo && prev.demo) ? prev : {};
      cur.days[date] = { ...base, ...v, ...(base.read || v.read ? { read: { ...base.read, ...v.read } } : {}) };
      if (!v.demo) delete cur.days[date]!.demo;
    }
    const path = join(this.dir, 'daily.json');
    writeJson(path, cur);
    try { copyFileSync(path, bakOf(path)); } catch { /* the copy is a safety net */ }
  }

  readDay(date: string): MinuteDay | null {
    const path = join(this.minutesDir(), `${date}.json`);
    const r = readFile(path, isDay(date));
    if (r.kind === 'ok') return r.value;
    if (r.kind === 'bad') {
      // F73: an unreadable minute file is moved aside, and the next sync reads that day whole again
      quarantine(path);
      const st = this.readState();
      const days = new Set(st.refetchDays ?? []);
      days.add(date);
      this.patchState({ refetchDays: [...days].sort().slice(-90) });
    }
    return null;
  }

  writeDay(day: MinuteDay): void {
    writeJson(join(this.minutesDir(), `${day.date}.json`), day);
  }

  /** UTC days from `from` to `to` that exist. */
  readDays(from: string, to: string): MinuteDay[] {
    return utcDates(from, to).map((d) => this.readDay(d)).filter((d): d is MinuteDay => d !== null);
  }

  listDays(): string[] {
    const dir = this.minutesDir();
    if (!existsSync(dir)) return [];
    return readdirSync(dir).map((f) => DAY_FILE.exec(f)?.[1]).filter((x): x is string => !!x).sort();
  }

  /** F16 — sessions made up by `krnl health demo` (never in the time log). */
  readDemoSpans(): WorkSpan[] {
    const j = readJson<WorkSpan[]>(join(this.dir, 'demo-spans.json'));
    return Array.isArray(j) ? j.filter((s) => s && typeof s.start === 'number' && typeof s.end === 'number') : [];
  }

  writeDemoSpans(spans: readonly WorkSpan[]): void {
    writeJson(join(this.dir, 'demo-spans.json'), spans);
  }

  /** health-server-sync F9: when the owner last forgot (ISO), or null. */
  readForgotten(): string | null {
    const j = readJson<{ v?: unknown; at?: unknown }>(join(this.dir, FORGOTTEN_FILE));
    return j && j.v === 1 && typeof j.at === 'string' && Number.isFinite(Date.parse(j.at)) ? j.at : null;
  }

  writeForgotten(at: string, floor = true): void {
    writeJson(join(this.dir, FORGOTTEN_FILE), floor ? { v: 1, at } : { v: 1, at, floor: false });
  }

  /** F25: the read floor the last forget set (ms): none after an account switch. */
  readForgottenFloor(): number | null {
    const j = readJson<{ v?: unknown; at?: unknown; floor?: unknown }>(join(this.dir, FORGOTTEN_FILE));
    if (!j || j.v !== 1 || typeof j.at !== 'string' || j.floor === false) return null;
    const t = Date.parse(j.at);
    return Number.isFinite(t) ? t : null;
  }

  /** The whole marker as it travels (health:forgotten). */
  readForgottenDoc(): { v: 1; at: string; floor?: boolean } | null {
    const j = readJson<{ v?: unknown; at?: unknown; floor?: unknown }>(join(this.dir, FORGOTTEN_FILE));
    return j && j.v === 1 && typeof j.at === 'string' ? (j.floor === false ? { v: 1, at: j.at, floor: false } : { v: 1, at: j.at }) : null;
  }

  /**
   * F15 — delete everything stored (not the sign-in). `byOwner`: the owner
   * asked (`krnl health forget`, the window): the forget marker is written so
   * the owner's server and other devices forget too (health-server-sync F9).
   * Demo data replaced, or another Google account, forget only here.
   */
  forget(opts: { byOwner?: boolean; at?: number; floor?: boolean } = {}): void {
    const st = this.readState();
    // F82: every file but the state goes: minutes, nights, demo spans, the coach's summaries
    // (F31), backups and files moved aside as unreadable (F73); the state is written anew
    if (existsSync(this.dir)) for (const f of readdirSync(this.dir)) if (f !== 'state.json' && f !== FORGOTTEN_FILE) rmSync(join(this.dir, f), { recursive: true, force: true });
    if (opts.byOwner) this.writeForgotten(new Date(opts.at ?? Date.now()).toISOString(), opts.floor !== false);
    this.writeState({ v: 1, connected: st.connected, forgetGen: (st.forgetGen ?? 0) + 1, ...(st.assistant ? { assistant: st.assistant } : {}), ...(st.assistantAt ? { assistantAt: st.assistantAt } : {}), ...(st.mode ? { mode: st.mode } : {}), ...(st.account ? { account: st.account } : {}), ...(st.scopes ? { scopes: st.scopes } : {}), ...(st.devices ? { devices: st.devices } : {}), ...(st.live ? { live: st.live } : {}) });
  }
}
