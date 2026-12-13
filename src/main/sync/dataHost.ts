// Decision 77: the desktop's health and coach files as sync documents
// (health-server-sync F1). Health is the person's, in `<dir>/health/`; the
// coach's log is per board (`<dir>/coach/` for the open board,
// `<dir>/boards/<id>/coach/` for parked ones) and travels as one document
// per month. Writes that came from the server are silent (no echo upload)
// and tell the open Health window that its data changed.

import { createHash } from 'crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'fs';
import { join } from 'path';
import { writeFileAtomic } from '../persistence/board';
import { BOARDS_DIRNAME } from '../persistence/boards';
import { HealthStore, FORGOTTEN_FILE } from '../health/store';
import {
  canonical, coachDocOf, coachLogDoc, dayOfDoc, HEALTH_DAILY, HEALTH_FORGOTTEN, HEALTH_STATUS, healthDayDoc, redactAfterForget, statusOf,
  type CoachMonthDoc, type HealthStatusDoc,
} from '../../shared/health/mirror';
import { DocUnreadableError, type DataHost, type Json } from '../../shared/sync/types';
import type { DailyFile, MinuteDay } from '../../shared/health/types';
import { quietly } from './observers';

const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;
const LOG_FILE = 'log.jsonl';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export interface DesktopDataDeps {
  boardDir: string;
  /** Ids of the boards in this folder (the board list). */
  boardIds: () => string[];
  /** The folder holding a board's files (the open board's is the root). */
  boardDirOf: (id: string) => string;
  /** The open Health window re-reads (new minutes, nights or coach events arrived). */
  notifyChanged?: () => void;
}

function stamp(path: string): string | null {
  try {
    const st = statSync(path);
    return `${st.size}:${Math.round(st.mtimeMs)}`;
  } catch { return null; }
}

const hash = (text: string): string => createHash('sha1').update(text).digest('hex').slice(0, 16);

export class DesktopDataHost implements DataHost {
  private readonly healthDir: string;
  private readonly store: HealthStore;
  /** Parsed coach logs by path, kept while the file's size and time stay the same. */
  private coachCache = new Map<string, { stamp: string; months: Map<string, Obj[]> }>();
  private notifyTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly deps: DesktopDataDeps) {
    this.healthDir = join(deps.boardDir, 'health');
    this.store = new HealthStore(this.healthDir);
  }

  /** Demo data never travels (F1), nor does anything while it is on. */
  paused(): boolean {
    try { return this.store.readState().demo === true; } catch { return true; }
  }

  // ── Paths ───────────────────────────────────────────────────────────────

  private dayPath(date: string): string { return join(this.healthDir, 'minutes', `${date}.json`); }
  private dailyPath(): string { return join(this.healthDir, 'daily.json'); }
  private statePath(): string { return join(this.healthDir, 'state.json'); }
  private forgottenPath(): string { return join(this.healthDir, FORGOTTEN_FILE); }
  private coachLogPath(boardId: string): string { return join(this.deps.boardDirOf(boardId), 'coach', LOG_FILE); }

  /** The document a written file belongs to (the write observer), or null. Coach logs: every month of it. */
  docsForPath(path: string): string[] {
    const p = path.replace(/\\/g, '/');
    const h = this.healthDir.replace(/\\/g, '/');
    if (p.startsWith(`${h}/`)) {
      const rest = p.slice(h.length + 1);
      const d = /^minutes\/(\d{4}-\d{2}-\d{2})\.json$/.exec(rest);
      if (d?.[1]) return [healthDayDoc(d[1])];
      if (rest === 'daily.json') return [HEALTH_DAILY];
      if (rest === 'state.json') return [HEALTH_STATUS];
      if (rest === FORGOTTEN_FILE) return [HEALTH_FORGOTTEN];
      return [];
    }
    if (p.endsWith(`/coach/${LOG_FILE}`)) {
      for (const id of this.deps.boardIds()) {
        if (this.coachLogPath(id).replace(/\\/g, '/') === p) return [...this.coachMonths(id).keys()].map((m) => coachLogDoc(id, m));
      }
    }
    return [];
  }

  // ── DataHost ────────────────────────────────────────────────────────────

  list(): string[] {
    if (this.paused()) return [];
    const out: string[] = [];
    const minutes = join(this.healthDir, 'minutes');
    if (existsSync(minutes)) for (const f of readdirSync(minutes)) { const m = DAY_FILE.exec(f); if (m?.[1]) out.push(healthDayDoc(m[1])); }
    if (existsSync(this.dailyPath())) out.push(HEALTH_DAILY);
    if (this.statusVersion() !== null) out.push(HEALTH_STATUS);
    if (existsSync(this.forgottenPath())) out.push(HEALTH_FORGOTTEN);
    for (const id of this.deps.boardIds()) for (const m of this.coachMonths(id).keys()) out.push(coachLogDoc(id, m));
    return out;
  }

  version(name: string): string | null {
    const date = dayOfDoc(name);
    if (date) return stamp(this.dayPath(date));
    if (name === HEALTH_DAILY) return stamp(this.dailyPath());
    if (name === HEALTH_FORGOTTEN) return stamp(this.forgottenPath());
    if (name === HEALTH_STATUS) return this.statusVersion();
    const c = coachDocOf(name);
    if (c) {
      const events = this.coachMonths(c.boardId).get(c.month);
      return events ? hash(canonical(events)) : null;
    }
    return null;
  }

  read(name: string): Json | null {
    const date = dayOfDoc(name);
    if (date) return this.readJsonFile(name, this.dayPath(date), (v) => isObj(v) && v.v === 1 && v.date === date && v.demo !== true);
    if (name === HEALTH_DAILY) return this.readJsonFile(name, this.dailyPath(), (v) => isObj(v) && v.v === 1 && isObj(v.days));
    if (name === HEALTH_FORGOTTEN) return this.store.readForgottenDoc() as Json | null;
    if (name === HEALTH_STATUS) {
      if (!existsSync(this.statePath())) return null;
      const s = statusOf(this.store.readState());
      return s.devices || s.lastSyncAt ? (s as unknown as Json) : null;
    }
    const c = coachDocOf(name);
    if (c) {
      const events = this.coachMonths(c.boardId).get(c.month);
      // F9: health words older than the last forget never leave, even from a log written offline.
      return events ? ({ v: 1, events: redactAfterForget(events, this.forgottenAt()) } satisfies CoachMonthDoc as unknown as Json) : null;
    }
    return null;
  }

  write(name: string, body: Json): void {
    if (!isObj(body)) return;
    const date = dayOfDoc(name);
    if (date) {
      if (body.date !== date) return;
      this.quiet(() => { mkdirSync(join(this.healthDir, 'minutes'), { recursive: true }); writeFileAtomic(this.dayPath(date), JSON.stringify(body as unknown as MinuteDay)); });
    } else if (name === HEALTH_DAILY) {
      if (!isObj(body.days)) return;
      this.quiet(() => {
        mkdirSync(this.healthDir, { recursive: true });
        writeFileAtomic(this.dailyPath(), JSON.stringify(body as unknown as DailyFile));
        writeFileAtomic(`${this.dailyPath()}.bak`, JSON.stringify(body as unknown as DailyFile));
      });
    } else if (name === HEALTH_FORGOTTEN) {
      if (typeof body.at !== 'string') return;
      const at = body.at;
      const floor = body.floor !== false;
      this.quiet(() => { mkdirSync(this.healthDir, { recursive: true }); this.store.writeForgotten(at, floor); });
    } else if (name === HEALTH_STATUS) {
      const s = body as unknown as HealthStatusDoc;
      const patch: Record<string, unknown> = {};
      if (Array.isArray(s.devices)) patch.devices = s.devices;
      if (typeof s.lastSyncAt === 'string') patch.lastSyncAt = s.lastSyncAt;
      if (Object.keys(patch).length === 0) return;
      this.quiet(() => { mkdirSync(this.healthDir, { recursive: true }); this.store.patchState(patch); });
    } else {
      const c = coachDocOf(name);
      if (!c || !Array.isArray(body.events) || !this.deps.boardIds().includes(c.boardId)) return;
      this.writeCoachMonth(c.boardId, c.month, body.events.filter(isObj));
    }
    this.changedSoon();
  }

  remove(name: string): void {
    const date = dayOfDoc(name);
    const path = date ? this.dayPath(date) : name === HEALTH_DAILY ? this.dailyPath() : null;
    if (path) { this.quiet(() => rmSync(path, { force: true })); this.changedSoon(); return; }
    const c = coachDocOf(name);
    if (c && this.deps.boardIds().includes(c.boardId)) { this.writeCoachMonth(c.boardId, c.month, []); this.changedSoon(); }
    // The status and the forget marker are never removed by sync.
  }

  forgottenAt(): string | null {
    return this.store.readForgotten();
  }

  dropBefore(at: string): string[] {
    const limit = Date.parse(at);
    if (!Number.isFinite(limit)) return [];
    const removed: string[] = [];
    let changed = false;
    // Minutes: by their own time (UTC days), not the file's: a day written after the forget keeps only what came after it.
    const forgetDay = new Date(limit).toISOString().slice(0, 10);
    const cut = Math.floor((limit - Date.parse(`${forgetDay}T00:00:00Z`)) / 60_000);
    const minutes = join(this.healthDir, 'minutes');
    if (existsSync(minutes)) {
      for (const f of readdirSync(minutes)) {
        const date = DAY_FILE.exec(f)?.[1];
        if (!date || date > forgetDay) continue;
        const path = join(minutes, f);
        if (date < forgetDay) { this.quiet(() => rmSync(path, { force: true })); removed.push(healthDayDoc(date)); continue; }
        const day = this.store.readDay(date);
        if (!day) continue;
        const d = day as unknown as Record<string, unknown>;
        let any = false;
        for (const k of ['hr', 'hrMin', 'hrMax', 'hrN', 'steps', 'hrv', 'move', 'ble']) {
          const arr = d[k];
          if (!Array.isArray(arr)) continue;
          for (let i = 0; i < arr.length; i++) {
            if (i < cut) arr[i] = null;
            else if (k === 'hr' && arr[i] !== null) any = true;
          }
        }
        if (!any) { this.quiet(() => rmSync(path, { force: true })); removed.push(healthDayDoc(date)); continue; }
        this.quiet(() => writeFileAtomic(path, JSON.stringify(day)));
        changed = true;
      }
    }
    // Nights up to the forget's day (they ended before it).
    const daily = this.store.readDaily();
    const keep = Object.fromEntries(Object.entries(daily.days).filter(([date]) => date > forgetDay));
    if (Object.keys(keep).length !== Object.keys(daily.days).length) {
      if (Object.keys(keep).length === 0) { this.quiet(() => { rmSync(this.dailyPath(), { force: true }); rmSync(`${this.dailyPath()}.bak`, { force: true }); }); removed.push(HEALTH_DAILY); }
      else { this.quiet(() => { writeFileAtomic(this.dailyPath(), JSON.stringify({ v: 1, days: keep })); writeFileAtomic(`${this.dailyPath()}.bak`, JSON.stringify({ v: 1, days: keep })); }); changed = true; }
    }
    // The coach's health words from before it (written here while offline, say).
    for (const id of this.deps.boardIds()) {
      for (const [month, events] of this.coachMonths(id)) {
        const red = redactAfterForget(events, at);
        if (canonical(red) !== canonical(events)) { this.writeCoachMonth(id, month, red); changed = true; }
      }
    }
    if (removed.length || changed) this.changedSoon();
    return removed;
  }

  // ── Coach log ───────────────────────────────────────────────────────────

  /** A board's coach log by month (raw events: unknown kinds from a newer app stay as they are). */
  private coachMonths(boardId: string): Map<string, Obj[]> {
    const path = this.coachLogPath(boardId);
    const st = stamp(path);
    if (st === null) return new Map();
    const hit = this.coachCache.get(path);
    if (hit && hit.stamp === st) return hit.months;
    const months = new Map<string, Obj[]>();
    let text = '';
    try { text = readFileSync(path, 'utf8'); } catch { return new Map(); }
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      let e: unknown;
      try { e = JSON.parse(line); } catch { continue; } // a torn line (F81)
      if (!isObj(e) || typeof e.id !== 'string' || typeof e.at !== 'string' || !/^\d{4}-\d{2}/.test(e.at)) continue;
      const m = e.at.slice(0, 7);
      const list = months.get(m) ?? [];
      list.push(e);
      months.set(m, list);
    }
    for (const list of months.values()) list.sort((a, b) => String(a.at).localeCompare(String(b.at)) || String(a.id).localeCompare(String(b.id)));
    this.coachCache.set(path, { stamp: st, months });
    return months;
  }

  /** Rewrites one month of a board's coach log (other months stay), atomically. */
  private writeCoachMonth(boardId: string, month: string, events: Obj[]): void {
    const path = this.coachLogPath(boardId);
    const months = new Map(this.coachMonths(boardId));
    if (events.length) months.set(month, events.filter((e) => typeof e.at === 'string' && e.at.startsWith(month)));
    else months.delete(month);
    const all = [...months.values()].flat().sort((a, b) => String(a.at).localeCompare(String(b.at)) || String(a.id).localeCompare(String(b.id)));
    this.quiet(() => {
      mkdirSync(join(this.deps.boardDirOf(boardId), 'coach'), { recursive: true });
      writeFileAtomic(path, all.map((e) => JSON.stringify(e)).join('\n') + (all.length ? '\n' : ''));
    });
    this.coachCache.delete(path);
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  private statusVersion(): string | null {
    if (!existsSync(this.statePath())) return null;
    const s = statusOf(this.store.readState());
    return s.devices || s.lastSyncAt ? hash(canonical(s)) : null;
  }

  private readJsonFile(name: string, path: string, valid: (v: unknown) => boolean): Json | null {
    let text: string;
    try { text = readFileSync(path, 'utf8'); } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw new DocUnreadableError(name, `${name} could not be read`);
    }
    let v: unknown;
    try { v = JSON.parse(text); } catch { throw new DocUnreadableError(name, `${name} is damaged`); }
    if (!valid(v)) throw new DocUnreadableError(name, `${name} is not a health file this app can send`);
    return v as Json;
  }

  private quiet(fn: () => void): void {
    quietly(fn);
  }

  /** One window refresh for a burst of writes (a catch-up writes many days). */
  private changedSoon(): void {
    if (!this.deps.notifyChanged || this.notifyTimer) return;
    this.notifyTimer = setTimeout(() => { this.notifyTimer = null; this.deps.notifyChanged?.(); }, 250);
  }
}

/** Board folder of a board id: the open one is the root (Decision 49). */
export function boardDirIn(root: string, activeId: string | null, id: string): string {
  return activeId === id ? root : join(root, BOARDS_DIRNAME, id);
}
