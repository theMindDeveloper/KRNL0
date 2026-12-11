// Health store (F5): `<boardDir>/health/`. Pure fs, no Electron, so the sys
// CLI reads it without the app (F13). Holds nothing secret (NF1).
//
//   health/state.json               HealthState (connection, devices, cursors)
//   health/daily.json               DailyFile (nights, resting HR, HRV, …)
//   health/minutes/YYYY-MM-DD.json  MinuteDay per UTC day
//
// The folder sits beside board.json, outside the parked-board folders, so every
// board of this folder shares it; server sync and board backups never read it.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'fs';
import { dirname, join } from 'path';
import { writeFileAtomic } from '../persistence/board';
import { MINUTES_PER_DAY, type DailyFile, type DailyHealth, type HealthState, type MinuteDay, type WorkSpan } from '../../shared/health/types';
import { utcDates } from '../../shared/health/minutes';

export const HEALTH_DIRNAME = 'health';
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;

export const healthDirOf = (boardPath: string): string => join(dirname(boardPath), HEALTH_DIRNAME);

function readJson<T>(path: string): T | null {
  try { return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null; } catch { return null; }
}
function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileAtomic(path, JSON.stringify(value));
}

export class HealthStore {
  constructor(readonly dir: string) {}

  private minutesDir(): string { return join(this.dir, 'minutes'); }

  readState(): HealthState {
    const s = readJson<HealthState>(join(this.dir, 'state.json'));
    return s && s.v === 1 ? s : { v: 1, connected: false };
  }

  writeState(next: HealthState): void {
    writeJson(join(this.dir, 'state.json'), next);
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
    const d = readJson<DailyFile>(join(this.dir, 'daily.json'));
    return d && d.v === 1 && d.days && typeof d.days === 'object' ? d : { v: 1, days: {} };
  }

  /** Merge nights in: a value given replaces the stored one; values not given stay. */
  mergeDaily(days: Record<string, DailyHealth>, opts: { replaceDemo?: boolean } = {}): void {
    const cur = this.readDaily();
    for (const [date, v] of Object.entries(days)) {
      const prev = cur.days[date];
      const base = prev && !(opts.replaceDemo && prev.demo) ? prev : {};
      cur.days[date] = { ...base, ...v };
      if (!v.demo) delete cur.days[date]!.demo;
    }
    writeJson(join(this.dir, 'daily.json'), cur);
  }

  readDay(date: string): MinuteDay | null {
    const d = readJson<MinuteDay>(join(this.minutesDir(), `${date}.json`));
    if (!d || d.v !== 1 || d.date !== date || !Array.isArray(d.hr) || d.hr.length !== MINUTES_PER_DAY) return null;
    return d;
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

  /** F15 — delete everything stored (not the sign-in). */
  forget(): void {
    rmSync(this.minutesDir(), { recursive: true, force: true });
    rmSync(join(this.dir, 'daily.json'), { force: true });
    rmSync(join(this.dir, 'demo-spans.json'), { force: true });
    const st = this.readState();
    this.writeState({ v: 1, connected: st.connected, ...(st.assistant ? { assistant: st.assistant } : {}), ...(st.assistantAt ? { assistantAt: st.assistantAt } : {}), ...(st.mode ? { mode: st.mode } : {}), ...(st.account ? { account: st.account } : {}), ...(st.scopes ? { scopes: st.scopes } : {}), ...(st.devices ? { devices: st.devices } : {}), ...(st.live ? { live: st.live } : {}) });
  }
}
