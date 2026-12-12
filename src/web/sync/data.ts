// Decision 77 phase B: this browser's copy of the owner's health and the
// coach's log, as the sync engine's data documents (health-server-sync F1).
// In memory and in IndexedDB (`h:<doc>` → { body, at }), like the boards.
// The website never makes health data (no Google, no watch): it keeps what
// the computers sent, for the Health window.

import {
  coachDocOf, dayOfDoc, HEALTH_DAILY, HEALTH_FORGOTTEN, HEALTH_STATUS, isDataDoc, redactAfterForget, trimDailyBefore, trimDayBefore,
  type CoachMonthDoc, type HealthStatusDoc,
} from '../../shared/health/mirror';
import { parseCoachEvent, type CoachLogEvent } from '../../shared/coach';
import type { DataHost, Json } from '../../shared/sync/types';
import type { DailyFile, HealthState, MinuteDay } from '../../shared/health/types';
import type { Kv } from './kv';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Days of minutes the website keeps: Patterns' 90 days and their baseline, with room (NF1). */
export const WEB_KEEP_DAYS = 150;

export class WebDataHost implements DataHost {
  private docs = new Map<string, { body: Json; at: number }>();
  private seq = 0;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly kv: Kv) {}

  /** Fills memory from what this browser stored (`h:` keys). */
  load(all: Map<string, unknown>): void {
    for (const [k, v] of all) {
      if (!k.startsWith('h:') || !isObj(v)) continue;
      const name = k.slice(2);
      if (!isDataDoc(name) || typeof v.at !== 'number') continue;
      if (!this.wants(name)) { this.kv.del(k); continue; } // a day that has grown too old for the browser
      this.docs.set(name, { body: v.body as Json, at: v.at });
      this.seq = Math.max(this.seq, v.at);
    }
  }

  /** The Health window listens: new data arrived (F7). */
  onChanged(cb: () => void): () => void { this.listeners.add(cb); return () => { this.listeners.delete(cb); }; }

  private changed(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; for (const cb of this.listeners) cb(); }, 250);
  }

  private set(name: string, body: Json | null): void {
    if (body === null) { this.docs.delete(name); this.kv.del(`h:${name}`); }
    else { const v = { body: clone(body), at: ++this.seq }; this.docs.set(name, v); this.kv.set(`h:${name}`, v); }
    this.changed();
  }

  // ── DataHost ────────────────────────────────────────────────────────────

  /** Only recent minute days come to the browser (a phone need not hold a year). */
  wants(name: string, now = Date.now()): boolean {
    const d = dayOfDoc(name);
    if (!d) return true;
    return d >= new Date(now - WEB_KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  }

  list(): string[] { return [...this.docs.keys()]; }
  version(name: string): string | null { const d = this.docs.get(name); return d ? String(d.at) : null; }
  read(name: string): Json | null { const d = this.docs.get(name); return d ? clone(d.body) : null; }
  write(name: string, body: Json): void { if (isDataDoc(name) && isObj(body)) this.set(name, body); }
  remove(name: string): void { if (this.docs.has(name)) this.set(name, null); }

  forgottenAt(): string | null {
    const b = this.docs.get(HEALTH_FORGOTTEN)?.body;
    return isObj(b) && typeof b.at === 'string' ? b.at : null;
  }

  dropBefore(at: string): string[] {
    const limit = Date.parse(at);
    if (!Number.isFinite(limit)) return [];
    const removed: string[] = [];
    for (const [name, d] of [...this.docs]) {
      if (dayOfDoc(name) && isObj(d.body)) {
        const kept = trimDayBefore(d.body as unknown as MinuteDay, limit);
        if (kept === null) { this.set(name, null); removed.push(name); }
        else if (JSON.stringify(kept) !== JSON.stringify(d.body)) this.set(name, kept as unknown as Json);
      } else if (name === HEALTH_DAILY && isObj(d.body)) {
        const kept = trimDailyBefore(d.body as unknown as DailyFile, limit);
        if (Object.keys(kept.days).length === 0) { this.set(name, null); removed.push(name); }
        else this.set(name, kept as unknown as Json);
      } else if (coachDocOf(name) && isObj(d.body) && Array.isArray(d.body.events)) {
        this.set(name, { v: 1, events: redactAfterForget(d.body.events.filter(isObj), at) } as unknown as Json);
      }
    }
    return removed;
  }

  // ── What the Health window and the coach read ───────────────────────────

  day(date: string): MinuteDay | null {
    const b = this.docs.get(`health:day:${date}`)?.body;
    return isObj(b) && b.v === 1 && b.date === date && Array.isArray(b.hr) ? (b as unknown as MinuteDay) : null;
  }

  days(): string[] {
    return [...this.docs.keys()].map((n) => dayOfDoc(n)).filter((d): d is string => d !== null).sort();
  }

  daily(): DailyFile {
    const b = this.docs.get(HEALTH_DAILY)?.body;
    return isObj(b) && isObj(b.days) ? (b as unknown as DailyFile) : { v: 1, days: {} };
  }

  /** The state the window reads: "connected" when a computer has sent anything; the watch and the last sync from its status. */
  state(): HealthState {
    const s = this.docs.get(HEALTH_STATUS)?.body as HealthStatusDoc | undefined;
    const any = this.days().length > 0 || Object.keys(this.daily().days).length > 0 || !!s;
    const out: HealthState = { v: 1, connected: any };
    if (s?.devices) out.devices = s.devices;
    if (s?.lastSyncAt) out.lastSyncAt = s.lastSyncAt;
    return out;
  }

  /** A board's coach log (every month), parsed as the coach reads it. */
  coachLog(boardId: string): CoachLogEvent[] {
    const out: CoachLogEvent[] = [];
    for (const [name, d] of this.docs) {
      const c = coachDocOf(name);
      if (!c || c.boardId !== boardId || !isObj(d.body)) continue;
      for (const e of (d.body as unknown as CoachMonthDoc).events ?? []) { const p = parseCoachEvent(e); if (p) out.push(p); }
    }
    return out.sort((a, b) => a.at.localeCompare(b.at));
  }
}
