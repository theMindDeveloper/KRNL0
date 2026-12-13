// The Bluetooth radio (health-biometrics F63-F69, research in
// docs/research/live-heart-rate-bluetooth.md). Web Bluetooth runs in a hidden
// window of its own (the radio window, radioWindow.ts; its page is
// src/renderer/radio/); this side answers Chromium's device chooser with an
// app-styled list (never a native one) and starts every request from here with
// a user gesture (`executeJavaScript(code, true)`), because `requestDevice`
// refuses to run without one and the session start is not a click.
//
// 0.21.1: Chromium cannot cancel a GATT connect that never finishes (on Windows
// it has no time limit), and every later connect to the watch waits behind it.
// Only freeing Chromium's Bluetooth adapter clears that, which happens when the
// last page using Bluetooth goes. So when a connect was left pending, or several
// attempts in a row failed, the radio window is thrown away and a fresh one made
// before the next attempt (at most once per 30 s). It is also closed when nothing
// needs the watch.

import type { WebContents } from 'electron';
import type { LiveDevice } from '../../shared/health/liveHr';
import type { Radio, RadioEvents } from './liveHr';

/** What the window's half reports (IPC health:liveReport). `a` is the attempt it belongs to. */
export type RadioReport =
  | { kind: 'link'; up: boolean; name?: string; a?: number; stage?: string; reason?: string }
  | { kind: 'sample'; bpm: number; t: number }
  | { kind: 'scanEnd'; a?: number; reason?: string }
  /** The attempt's GATT connect started; `earlierS`: it waits on an earlier connect, pending that long. */
  | { kind: 'connecting'; a?: number; earlierS?: number }
  | { kind: 'log'; text: string };

/** How long the chooser waits for a remembered watch, and for the user to pick one. */
const AUTO_WAIT_MS = 20_000;
const SCAN_WAIT_MS = 90_000;

interface ChooserDevice { deviceId: string; deviceName: string }

const str = (v: unknown, n: number): string | undefined => (typeof v === 'string' ? v.slice(0, n) : undefined);

export function reportOf(v: unknown): RadioReport | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const extra = {
    ...(typeof o['a'] === 'number' && Number.isFinite(o['a']) ? { a: o['a'] } : {}),
    ...(str(o['stage'], 20) !== undefined ? { stage: str(o['stage'], 20)! } : {}),
    ...(str(o['reason'], 160) !== undefined ? { reason: str(o['reason'], 160)! } : {}),
  };
  if (o['kind'] === 'link' && typeof o['up'] === 'boolean') return { kind: 'link', up: o['up'], ...(typeof o['name'] === 'string' ? { name: o['name'].slice(0, 80) } : {}), ...extra };
  if (o['kind'] === 'sample' && typeof o['bpm'] === 'number' && typeof o['t'] === 'number') return { kind: 'sample', bpm: o['bpm'], t: o['t'] };
  if (o['kind'] === 'scanEnd') { const { stage: _s, ...rest } = extra; void _s; return { kind: 'scanEnd', ...rest }; }
  if (o['kind'] === 'connecting') return { kind: 'connecting', ...(extra.a !== undefined ? { a: extra.a } : {}), ...(typeof o['earlierS'] === 'number' && Number.isFinite(o['earlierS']) ? { earlierS: o['earlierS'] } : {}) };
  if (o['kind'] === 'log' && typeof o['text'] === 'string') return { kind: 'log', text: o['text'].slice(0, 240) };
  return null;
}

/**
 * The remembered watch in a chooser list: the same id, else the one watch
 * with its name (watches often rotate their address). F83: when several
 * nearby watches share the name, none is taken: another person's heart rate
 * must never be stored as the user's. They pick theirs in the setup.
 */
export function matchDevice(list: readonly LiveDevice[], target: LiveDevice): LiveDevice | null {
  const exact = list.find((d) => d.id === target.id);
  if (exact) return exact;
  const named = list.filter((d) => !!d.name && d.name === target.name);
  return named.length === 1 ? named[0]! : null;
}

/** F83: how long the chooser collects watches before a name match is trusted (a second watch with the name may appear). */
export const NAME_SETTLE_MS = 3_000;

/** A GATT connect still pending this long when its attempt ends counts as stuck. */
export const STUCK_CONNECT_MS = 10_000;
/** This many failed attempts in a row also start a fresh radio window. */
export const RECYCLE_AFTER_FAILS = 3;
/** A fresh radio window at most this often. */
export const RECYCLE_MIN_MS = 30_000;
/** With nothing needing the watch this long, the radio window is closed. */
export const IDLE_CLOSE_MS = 15_000;

/** The hidden window Web Bluetooth runs in (radioWindow.ts); fakes in tests. */
export interface RadioWindowPort {
  /** Its page, when open and its radio installed. */
  ready(): WebContents | null;
  /** Open it (or wait for the one opening); resolves once its radio is installed. */
  open(): Promise<WebContents>;
  /** Throw it away: Chromium lets go of its Bluetooth adapter with the page. */
  close(): void;
}

/** A plain window getter as a port (it is never opened or closed here). */
function portOf(get: () => WebContents | null): RadioWindowPort {
  return {
    ready: () => { const w = get(); return w && !w.isDestroyed() ? w : null; },
    open: () => { const w = get(); return w && !w.isDestroyed() ? Promise.resolve(w) : Promise.reject(new Error('no window')); },
    close: () => undefined,
  };
}

/**
 * 0.21.1: every attempt has a number. A new request, a give-up, a failure, a closed setup or a
 * reload of the window ends the attempt before it: its chooser is answered, its reports are
 * dropped, and the next attempt starts from nothing. One log line per failure reason.
 */
export class BleRadio implements Radio {
  readonly fake = false;
  private attached = new WeakSet<WebContents>();
  private pairingSet = new WeakSet<object>();
  private mode: 'scan' | 'auto' | null = null;
  private target: LiveDevice | null = null;
  /** The last watch KRNL0 reached for (its id from the chooser). Kept after a give-up, so a pairing Windows asks late for the still-pending connect is confirmed; "confirm" pairing stays allowed for the rest of the run. */
  private reaching: LiveDevice | null = null;
  private chooser: ((id: string) => void) | null = null;
  private chooserTimer: ReturnType<typeof setTimeout> | null = null;
  /** Watches sharing heart rate the open chooser has listed. */
  private seen = new Map<string, LiveDevice>();
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  /** The current attempt's number: reports from older attempts are late and dropped. */
  private n = 0;
  /** What the current attempt does: listing watches, or reaching one (a pick or a reconnect). */
  private phase: 'idle' | 'scan' | 'reach' = 'idle';
  private up = false;
  /** The setup listed watches since the last pick or link: a pick is looked up fresh, never an older held watch. */
  private listing = false;
  /** When the current attempt's GATT connect started (it has not come up or failed yet). */
  private gattSince: number | null = null;
  /** Failed attempts in a row. */
  private fails = 0;
  /** Why the next attempt should start in a fresh radio window (null: no need). */
  private recycleWhy: string | null = null;
  private lastRecycle = Number.NEGATIVE_INFINITY;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly port: RadioWindowPort;

  constructor(private readonly ev: RadioEvents, port: RadioWindowPort | (() => WebContents | null), private readonly log: (m: string) => void = () => undefined) {
    this.port = typeof port === 'function' ? portOf(port) : port;
  }

  private say(m: string): void { this.log(`[health] live heart rate: ${m}`); }

  private attach(w: WebContents): void {
    if (!this.attached.has(w)) {
      this.attached.add(w);
      w.on('select-bluetooth-device', (e, list: ChooserDevice[], cb: (id: string) => void) => { e.preventDefault(); this.onChooser(list, cb); });
      // a reload or a crash of the page takes its requests and its link with it
      w.on('did-navigate', () => { if (this.port.ready() === w) this.pageGone('the Bluetooth window reloaded'); });
      w.on('render-process-gone', () => {
        if (this.port.ready() !== w) return;
        this.port.close(); // a crashed page never answers again: the next attempt opens a fresh one
        this.pageGone('the Bluetooth window stopped');
      });
    }
  }

  private onChooser(list: ChooserDevice[], cb: (id: string) => void): void {
    const first = this.chooser === null;
    this.chooser = cb;
    const devices = list.filter((d) => d && d.deviceId).map((d) => ({ id: d.deviceId, name: d.deviceName ?? '' }));
    if (first) this.seen.clear();
    for (const d of devices) this.seen.set(d.id, d);
    if (this.mode === 'scan') this.ev.onDevices(devices);
    else if (this.mode === 'auto' && this.target) {
      const target = this.target;
      const exact = devices.find((d) => d.id === target.id);
      if (exact) { this.reaching = exact; this.answer(exact.id); return; }
      // F83: a name match waits a moment, then counts only if no other watch has the name
      if (!this.settleTimer && devices.some((d) => d.name === target.name)) {
        this.settleTimer = setTimeout(() => {
          this.settleTimer = null;
          if (!this.chooser || this.mode !== 'auto') return;
          const m = matchDevice([...this.seen.values()], target);
          if (m) { this.reaching = m; this.answer(m.id); return; }
          const same = [...this.seen.values()].filter((d) => d.name === target.name).length;
          if (same > 1) { this.say(`${same} watches named "${target.name}" are nearby; none is used. Pick yours in Health → device card → Change watch.`); this.answer(''); }
        }, NAME_SETTLE_MS);
      }
    } else { this.answer(''); return; } // nobody asked: no chooser
    if (first) {
      const auto = this.mode === 'auto';
      this.chooserTimer = setTimeout(() => {
        if (auto) this.say(`${this.target?.name ?? 'the watch'} is not sharing heart rate nearby (${this.seen.size} other watch${this.seen.size === 1 ? '' : 'es'} sharing). On the phone: Share heart rate open, or Always visible on.`);
        else this.say('no watch was picked from the list in time; the list closed');
        this.answer('');
      }, auto ? AUTO_WAIT_MS : SCAN_WAIT_MS);
    }
  }

  private answer(id: string): void {
    if (this.chooserTimer) clearTimeout(this.chooserTimer);
    this.chooserTimer = null;
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = null;
    const c = this.chooser;
    this.chooser = null;
    if (!id) this.mode = null;
    try { c?.(id); } catch { /* the request is gone */ }
  }

  /** Ends whatever the last request left open: a new request starts from nothing. */
  private reset(): void {
    // Chromium closes an older chooser when a new request comes; answering it is harmless and frees our side
    if (this.chooser || this.chooserTimer || this.settleTimer) this.answer('');
    this.seen.clear();
  }

  /** The current attempt failed (the window could not start it, or reported a failure). */
  private failed(a: number, why: string): void {
    if (a !== this.n) return;
    const reach = this.phase === 'reach';
    this.say(`${this.phase === 'scan' ? 'listing watches' : this.phase === 'reach' ? 'connect' : 'letting go'} failed: ${why}`);
    if (this.chooser) this.answer('');
    if (this.phase !== 'idle') this.mode = null;
    this.phase = 'idle';
    if (reach) { this.up = false; this.attemptFailed(); this.ev.onLink(false); }
  }

  /** One more failed attempt in a row; enough of them want a fresh radio window. */
  private attemptFailed(): void {
    this.endGatt();
    this.fails++;
    if (this.fails >= RECYCLE_AFTER_FAILS && !this.recycleWhy) this.recycleWhy = `${this.fails} attempts in a row failed`;
  }

  /** The attempt ends: a GATT connect it left pending is stuck in Chromium (it cannot be cancelled). */
  private endGatt(): void {
    if (this.gattSince === null) return;
    const s = Math.round((Date.now() - this.gattSince) / 1000);
    if (Date.now() - this.gattSince >= STUCK_CONNECT_MS && !this.recycleWhy) this.recycleWhy = `a connect to the watch was still pending after ${s} s`;
    this.gattSince = null;
  }

  /** Before a new request: a fresh radio window when the last one is stuck (never under a live link, at most once per 30 s). */
  private maybeRecycle(): void {
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    if (!this.recycleWhy || this.up) return;
    const now = Date.now();
    if (now - this.lastRecycle < RECYCLE_MIN_MS) return; // the reason stays for the next attempt
    this.say(`starting a fresh Bluetooth window (${this.recycleWhy}); this frees Chromium's Bluetooth as a restart did`);
    this.lastRecycle = now;
    this.recycleWhy = null;
    this.fails = 0;
    if (this.chooser || this.chooserTimer || this.settleTimer) this.answer('');
    this.port.close();
  }

  /** Nothing needs the watch (live heart rate off, no session, setup closed): close the radio window after a while. */
  idle(): void {
    if (this.idleTimer) return;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.phase !== 'idle' || this.up || !this.port.ready()) return;
      this.say('closing the Bluetooth window (nothing needs the watch)');
      this.port.close();
    }, IDLE_CLOSE_MS);
  }

  private pageGone(why: string): void {
    const was = this.phase === 'reach' || this.up;
    this.gattSince = null; // the page and its pending connect went together
    this.n++; // whatever the old page still reports is late
    this.answer('');
    this.mode = null;
    this.phase = 'idle';
    this.up = false;
    if (was) { this.say(`${why}; the attempt ends, the next one starts fresh`); this.ev.onLink(false); }
  }

  /** Runs one call on the radio window's page (opening it first when `open`); it answers at once whether the radio was there. */
  private run(call: string, gesture: boolean, a: number, open = true): void {
    const w = this.port.ready();
    if (w) { this.exec(w, call, gesture, a); return; }
    if (!open) return; // nothing open: nothing to let go of
    this.port.open().then(
      (pw) => { if (a === this.n) this.exec(pw, call, gesture, a); },
      (err: unknown) => this.failed(a, `the Bluetooth window could not open (${err instanceof Error ? err.message : String(err)})`),
    );
  }

  private exec(w: WebContents, call: string, gesture: boolean, a: number): void {
    this.attach(w);
    const ses = w.session;
    if (ses && !this.pairingSet.has(ses)) {
      this.pairingSet.add(ses);
      // "Just works" pairing for the watch KRNL0 is connecting to; a PIN is never guessed
      ses.setBluetoothPairingHandler((details, cb) => {
        const ok = details.pairingKind === 'confirm' && this.reaching !== null;
        this.say(`pairing (${details.pairingKind}) with ${details.deviceId} ${ok ? 'confirmed' : 'refused'}`);
        cb(ok ? { confirmed: true } : { confirmed: false });
      });
    }
    const code = `(function (r) { if (!r) return false; r.${call}; return true; })(window.__krnlLiveHr)`;
    let p: Promise<unknown>;
    try { p = w.executeJavaScript(code, gesture); } catch (err) { p = Promise.reject(err); }
    p.then(
      (ok) => { if (ok === false) this.failed(a, "the window's radio is not ready (the window is loading)"); },
      (err: unknown) => this.failed(a, `the window could not start it (${err instanceof Error ? err.message : String(err)})`),
    );
  }

  scan(): void {
    this.endGatt();
    this.maybeRecycle();
    this.reset();
    this.mode = 'scan';
    this.phase = 'scan';
    this.listing = true;
    const a = ++this.n;
    this.run(`scan(${a})`, true, a);
  }

  connect(device: LiveDevice): void {
    if (this.mode === 'scan' && this.chooser) {
      // the guided setup picked from its list: answer the open chooser (the same attempt goes on)
      this.reaching = device;
      this.mode = null;
      this.phase = 'reach';
      this.listing = false;
      this.answer(device.id);
      return;
    }
    // the setup's list is shown but its chooser has ended: the pick is looked up again, never an older held watch
    const fresh = this.listing;
    this.listing = false;
    this.endGatt();
    this.maybeRecycle();
    this.reset();
    this.mode = 'auto';
    this.target = device;
    this.reaching = device;
    this.phase = 'reach';
    const a = ++this.n;
    this.run(`connect(${JSON.stringify(device.name)}, ${a}, ${fresh})`, true, a);
  }

  disconnect(): void {
    // an attempt let go before it came up (the controller's 30 s give-up, or the setup closed) counts as
    // failed: a request or a discovery that never answers must lead to a fresh window too
    if (this.phase === 'reach') this.attemptFailed(); else this.endGatt();
    this.reset();
    this.mode = null;
    this.target = null;
    this.phase = 'idle';
    this.up = false;
    this.listing = false;
    const a = ++this.n;
    this.run(`disconnect(${a})`, false, a, false);
  }

  /** A report from the window's half. */
  report(r: RadioReport): void {
    if (r.kind === 'sample') { this.ev.onSample(r.bpm, r.t); return; }
    if (r.kind === 'log') { this.say(r.text); return; }
    if (r.a !== undefined && r.a !== this.n) return; // an attempt already given up
    if (r.kind === 'connecting') {
      if (r.earlierS !== undefined) {
        this.say(`still waiting for an earlier connect to the watch (${r.earlierS} s); Chromium cannot cancel it, a fresh Bluetooth window comes before the next attempt`);
        if (!this.recycleWhy) this.recycleWhy = `a connect to the watch was still pending after ${r.earlierS} s`;
      }
      if (this.gattSince === null) this.gattSince = Date.now();
      return;
    }
    if (r.kind === 'scanEnd') {
      // the request ended without a watch: its chooser is gone
      const reach = this.phase === 'reach';
      if (this.chooser) this.answer('');
      this.mode = null;
      this.phase = 'idle';
      if (reach) { this.say(`connect failed at request: ${r.reason ?? 'no watch'}`); this.attemptFailed(); this.ev.onLink(false); }
      else if (r.reason && !/cancel/i.test(r.reason)) this.say(`listing watches ended: ${r.reason}`);
      return;
    }
    if (r.up) {
      this.up = true;
      this.listing = false;
      this.gattSince = null;
      this.fails = 0;
      this.recycleWhy = null; // the window works
      if (this.phase === 'reach') this.phase = 'idle';
      const name = r.name ?? this.reaching?.name ?? '';
      this.ev.onLink(true, { id: this.reaching?.id ?? name, name });
      return;
    }
    if (r.stage || r.reason) this.say(`${this.up ? 'link lost' : 'connect failed'} at ${r.stage ?? 'connect'}: ${r.reason ?? 'no reason given'}`);
    if (this.up) this.gattSince = null; else this.attemptFailed();
    // a kept link dropping while the setup lists watches leaves the list open
    if (this.phase !== 'scan') {
      if (this.chooser) this.answer('');
      this.phase = 'idle';
    }
    this.up = false;
    this.ev.onLink(false);
  }
}
