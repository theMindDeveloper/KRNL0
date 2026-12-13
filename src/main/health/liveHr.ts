// Live heart rate over Bluetooth (health-biometrics F63-F69): the one owner of
// its state. It decides when to hold the watch (a session runs, or the guided
// setup tests it), keeps the session's per-second readings in memory, stores
// one value per minute in health/minutes/ (Google's own minute wins), and
// reconnects quietly when the link drops. The radio does the Bluetooth: Web
// Bluetooth in the window (bleRadio.ts) or the fake source (KRNL0_FAKE_HR).
// No Electron here, so tests drive it with a fake radio and fake timers.

import type { HealthStore } from './store';
import { foldLiveMinutes, mergeLiveMinutes, MAX_SESSION_SAMPLES, type LiveDevice, type LiveSample, type LiveStatus, type LiveView } from '../../shared/health/liveHr';
import { utcDateOf } from '../../shared/health/minutes';
import { MINUTE_MS, type MinuteDay } from '../../shared/health/types';

/** What the controller asks of a radio. Each call answers through RadioEvents. */
export interface Radio {
  readonly fake: boolean;
  /** List nearby watches that share heart rate (the guided setup); lists come through onDevices. */
  scan(): void;
  /** Connect to this watch (picked in the list, or remembered); readings come through onSample. */
  connect(device: LiveDevice): void;
  disconnect(): void;
  /** Nothing needs the watch now (off, no session, setup closed): the radio may free what it holds. */
  idle?(): void;
}

export interface RadioEvents {
  onDevices(list: LiveDevice[]): void;
  /** The link came up (with the watch it reached) or went down. */
  onLink(up: boolean, device?: LiveDevice): void;
  onSample(bpm: number, t: number): void;
}

/** The part of the health store live heart rate uses (the preview gives one in memory). */
export type LiveStore = Pick<HealthStore, 'readState' | 'patchState' | 'readDay' | 'writeDay'>;

export interface LiveHrDeps {
  store: () => LiveStore;
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  /** Every change of the view (status, a reading). */
  emit(view: LiveView): void;
  /** Tell the window that stored minutes changed. */
  stored?(): void;
  /** One line per change of state, for the app's log (never per reading). */
  log?(line: string): void;
}

/** Quiet retries after a failed connect or a dropped link, in ms; the last repeats. */
export const RETRY_MS = [3_000, 5_000, 10_000, 20_000, 30_000];
/** A link with no reading for this long is treated as dropped. */
export const SILENT_MS = 15_000;
/** A connect that has not brought the link up in this long is given up and retried. */
export const CONNECT_TIMEOUT_MS = 30_000;

/**
 * F83: a session that resumes within this long (a pause, a reload of the
 * window) is the same session: its readings and its unfinished minute stay.
 * The same 5 minutes join timer blocks into one stretch (spans.ts).
 */
export const RESUME_KEEP_MS = 5 * 60_000;

export class LiveHr implements RadioEvents {
  private radio: Radio | null = null;
  private session = false;
  private testing = false;
  private link: 'down' | 'connecting' | 'up' = 'down';
  private everUp = false;
  private attempt = 0;
  private retry: unknown = null;
  private watchdog: unknown = null;
  private connectTimer: unknown = null;
  private samples: LiveSample[] = [];
  /** Readings not yet stored as minutes. */
  private pending: LiveSample[] = [];
  private last: LiveSample | null = null;
  /** When the last session ended (F83: a resume soon after keeps its readings). */
  private endedAt: number | null = null;
  /** F83: when the setup last chose a watch; a reading must be newer to count as its test. */
  private chosenAt: number | null = null;
  /** The live settings as last read from state.json (read once, refreshed on change). */
  private cached: { on: boolean; device: LiveDevice | null } | null = null;
  private found: LiveDevice[] = [];
  private foundListeners = new Set<(l: LiveDevice[]) => void>();
  private sampleListeners = new Set<(s: LiveSample) => void>();

  constructor(private readonly deps: LiveHrDeps) {}

  setRadio(radio: Radio): void { this.radio = radio; }

  // ── settings (health/state.json) ──
  private settings(): { on: boolean; device: LiveDevice | null } {
    // F83: read from disk once, not once per heart-rate reading; refreshed when this controller
    // writes them and when the health files change (refreshSettings, from the service)
    if (!this.cached) {
      const l = this.deps.store().readState().live;
      this.cached = { on: !!l?.on, device: l?.device ?? null };
    }
    return this.cached;
  }

  /** The health state changed on disk (a CLI command, a forget): read the live settings again. */
  refreshSettings(): void { this.cached = null; }

  private saveSettings(live: { on: boolean; device?: LiveDevice }): void {
    this.deps.store().patchState({ live });
    this.cached = null;
  }

  /** Turn live heart rate on or off; on needs a picked watch. */
  setOn(on: boolean): { ok: boolean; message: string } {
    const s = this.settings();
    if (on && !s.device) return { ok: false, message: 'Pick your watch first: Health → device card → Live heart rate, or krnl health live pick.' };
    this.saveSettings({ on, ...(s.device ? { device: s.device } : {}) });
    this.reconcile();
    return { ok: true, message: on ? (this.session ? 'Live heart rate is on.' : 'Live heart rate is on. It connects when a session starts.') : 'Live heart rate is off.' };
  }

  /** Remember the watch (the guided setup or krnl health live pick) and turn live heart rate on. */
  remember(device: LiveDevice, on = true): void {
    this.saveSettings({ on, device });
    this.reconcile();
  }

  /** The timer runs (true) or not (paused, on a break, stopped). */
  setSession(running: boolean): void {
    if (running === this.session) return;
    this.session = running;
    if (!running) this.endSession();
    else if (this.endedAt === null || this.deps.now() - this.endedAt > RESUME_KEEP_MS) { this.samples = []; this.pending = []; this.last = null; }
    this.reconcile();
  }

  /** The guided setup is open: list nearby watches. */
  scan(): void {
    this.found = [];
    this.testing = true;
    this.last = null; // F83: an old reading never passes for a new watch's test
    // 0.21.1: an earlier pick ("Look again") is forgotten, so a late failure of it never retries it
    this.pendingPick = null;
    this.chosenAt = null;
    // F83: a session's link stays while the setup lists watches; it changes only when another is chosen
    const keep = this.link === 'up' && this.session && this.settings().on;
    if (!keep) {
      this.clearConnectTimer();
      this.clearWatchdog();
      if (this.link !== 'down') { this.radio?.disconnect(); this.setLink('down'); }
    }
    this.clearRetry();
    this.radio?.scan();
    this.emit();
  }

  /** The guided setup picked a watch: connect to test it (it is remembered when the first reading comes). */
  choose(device: LiveDevice): void {
    this.testing = true;
    this.pendingPick = device;
    this.last = null;
    this.chosenAt = this.deps.now();
    // 0.21.1: no disconnect first: it would cancel the list the pick answers. The radio's connect
    // answers the open list, or lets go of the old link itself.
    this.clearWatchdog();
    this.setLink('down');
    this.startConnect(device);
  }
  private pendingPick: LiveDevice | null = null;

  /** The guided setup closed: let go of the watch unless a session wants it. */
  endTest(): void {
    if (!this.testing) return;
    this.testing = false;
    this.pendingPick = null;
    // an open scan or a test connect ends here; a link a session still wants stays
    if (this.link !== 'up' || !this.wants()) {
      this.clearConnectTimer();
      this.clearRetry();
      this.radio?.disconnect();
      this.setLink('down');
    }
    this.reconcile();
  }

  view(): LiveView {
    const s = this.settings();
    return {
      on: s.on, device: s.device, status: this.status(s), bpm: this.last?.bpm ?? null, at: this.last?.t ?? null,
      testing: this.testing, samples: this.samples.length, fake: this.radio?.fake ?? false,
    };
  }

  /** This session's readings (memory only), for the window's chart. */
  sessionSamples(): LiveSample[] { return this.samples.slice(); }
  foundDevices(): LiveDevice[] { return this.found.slice(); }

  onFound(cb: (l: LiveDevice[]) => void): () => void { this.foundListeners.add(cb); return () => { this.foundListeners.delete(cb); }; }
  onReading(cb: (s: LiveSample) => void): () => void { this.sampleListeners.add(cb); return () => { this.sampleListeners.delete(cb); }; }

  // ── radio events ──
  onDevices(list: LiveDevice[]): void {
    const seen = new Map(this.found.map((d) => [d.id, d] as const));
    for (const d of list) if (d && typeof d.id === 'string' && d.id) seen.set(d.id, { id: d.id, name: (d.name || 'Unnamed watch').slice(0, 80) });
    this.found = [...seen.values()];
    for (const cb of this.foundListeners) cb(this.found);
    this.emit();
  }

  onLink(up: boolean, device?: LiveDevice): void {
    this.clearConnectTimer();
    if (up) {
      if (!this.wants()) { this.radio?.disconnect(); this.setLink('down'); return; }
      this.attempt = 0;
      this.everUp = true;
      this.setLink('up');
      // F83: the remembered id is never changed here: another watch with the same name must not take
      // its place. Only the setup changes the watch (the radio finds a rotated address by a name no
      // other nearby watch shares).
      void device;
      this.armWatchdog();
      this.emit();
      return;
    }
    this.clearWatchdog();
    this.setLink('down');
    if (this.wants()) this.scheduleRetry();
    this.emit();
  }

  onSample(bpm: number, t: number): void {
    if (!Number.isFinite(bpm) || bpm < 25 || bpm > 240) return;
    if (this.link !== 'up') { if (!this.wants()) return; this.setLink('up'); this.everUp = true; this.attempt = 0; this.clearConnectTimer(); }
    const s = { t, bpm: Math.round(bpm) };
    this.last = s;
    // F83: the chosen watch is remembered on its first reading after the choice, never an older one
    if (this.pendingPick && (this.chosenAt === null || t >= this.chosenAt)) { this.remember(this.pendingPick, true); this.pendingPick = null; }
    if (this.session) {
      this.samples.push(s);
      if (this.samples.length > MAX_SESSION_SAMPLES) this.samples.splice(0, this.samples.length - MAX_SESSION_SAMPLES);
      this.pending.push(s);
      this.storeFinishedMinutes(t);
    }
    this.armWatchdog();
    for (const cb of this.sampleListeners) cb(s);
    this.emit();
  }

  // ── inside ──
  private wants(): boolean {
    if (this.testing) return true;
    const s = this.settings();
    return s.on && !!s.device && this.session;
  }

  private status(s: { on: boolean; device: LiveDevice | null }): LiveStatus {
    if (this.testing) return this.link === 'up' ? 'live' : this.everUp ? 'lost' : 'searching';
    if (!s.on || !s.device) return 'off';
    if (!this.session) return 'waiting';
    if (this.link === 'up') return 'live';
    return this.everUp ? 'lost' : 'searching';
  }

  private reconcile(): void {
    if (this.wants()) {
      if (this.link === 'down' && this.retry === null && !this.testing) {
        const d = this.settings().device;
        if (d) this.startConnect(d);
      }
    } else {
      this.clearRetry();
      this.clearWatchdog();
      this.clearConnectTimer();
      if (this.link !== 'down') this.radio?.disconnect();
      this.setLink('down');
      this.everUp = false;
      this.attempt = 0;
      this.radio?.idle?.();
    }
    this.emit();
  }

  private startConnect(d: LiveDevice): void {
    this.clearRetry();
    if (!this.radio) return;
    this.setLink('connecting');
    this.clearConnectTimer();
    this.connectTimer = this.deps.setTimer(() => {
      this.connectTimer = null;
      if (this.link !== 'connecting') return;
      this.deps.log?.(`[health] live heart rate: no link after ${CONNECT_TIMEOUT_MS / 1000} s with ${d.name} (attempt ${this.attempt + 1}); letting go and trying again`);
      this.radio?.disconnect();
      this.onLink(false);
    }, CONNECT_TIMEOUT_MS);
    this.radio.connect(d);
    this.emit();
  }

  private scheduleRetry(): void {
    if (this.retry !== null) return;
    const ms = RETRY_MS[Math.min(this.attempt, RETRY_MS.length - 1)]!;
    this.attempt++;
    this.retry = this.deps.setTimer(() => {
      this.retry = null;
      if (!this.wants() || this.link !== 'down') return;
      // 0.21.1: while the setup's list is open and nothing is picked, the list is in charge: a retry
      // would answer it with the remembered watch. Closing the setup or a pick connects again.
      const d = this.testing ? this.pendingPick : this.pendingPick ?? this.settings().device;
      if (d) this.startConnect(d);
    }, ms);
  }

  private armWatchdog(): void {
    this.clearWatchdog();
    this.watchdog = this.deps.setTimer(() => {
      this.watchdog = null;
      if (this.link !== 'up') return;
      this.radio?.disconnect();
      this.onLink(false);
    }, SILENT_MS);
  }

  private setLink(l: 'down' | 'connecting' | 'up'): void { this.link = l; }
  private clearRetry(): void { if (this.retry !== null) this.deps.clearTimer(this.retry); this.retry = null; }
  private clearWatchdog(): void { if (this.watchdog !== null) this.deps.clearTimer(this.watchdog); this.watchdog = null; }
  private clearConnectTimer(): void { if (this.connectTimer !== null) this.deps.clearTimer(this.connectTimer); this.connectTimer = null; }

  /** Minutes that ended before `t` are folded and stored; the running minute waits. */
  private storeFinishedMinutes(t: number): void {
    const cur = Math.floor(t / MINUTE_MS) * MINUTE_MS;
    const done = this.pending.filter((s) => s.t < cur);
    if (done.length === 0) return;
    this.pending = this.pending.filter((s) => s.t >= cur);
    this.writeMinutes(done);
  }

  private endSession(): void {
    // the running minute is stored too, when it has enough readings; a minute with too few waits
    // (F83: a resume within 5 minutes adds to it), the session's readings stay for the same reason
    if (this.pending.length) {
      const stored = new Set(this.writeMinutes(this.pending));
      this.pending = this.pending.filter((s) => !stored.has(Math.floor(s.t / MINUTE_MS) * MINUTE_MS));
    }
    this.endedAt = this.deps.now();
    this.last = null; // F83: no reading is shown as current once the session ends
  }

  /** Stores the readings' minutes; returns the starts of the minutes stored. */
  private writeMinutes(samples: LiveSample[]): number[] {
    const mins = foldLiveMinutes(samples);
    if (mins.length === 0) return [];
    try {
      const store = this.deps.store();
      if (store.readState().demo) return []; // never mixed into demo data
      const dates = [...new Set(mins.map((m) => utcDateOf(m.start)))];
      const days = new Map<string, MinuteDay | null>(dates.map((d) => [d, store.readDay(d)]));
      for (const d of mergeLiveMinutes(days, mins)) store.writeDay(d);
      this.deps.stored?.();
    } catch { /* a full disk never stops the session */ }
    return mins.map((m) => m.start);
  }

  private loggedStatus: LiveStatus | null = null;
  private emit(): void {
    const v = this.view();
    if (v.status !== this.loggedStatus) {
      this.loggedStatus = v.status;
      this.deps.log?.(`[health] live heart rate: ${v.status}${v.status === 'searching' || v.status === 'lost' ? ` (attempt ${this.attempt + 1})` : ''}${v.device ? `, ${v.device.name}` : ''}${v.testing ? ', setup open' : ''}`);
    }
    this.deps.emit(v);
  }
}
