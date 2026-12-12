// The Bluetooth radio (health-biometrics F63-F69, research in
// docs/research/live-heart-rate-bluetooth.md). Web Bluetooth runs in the
// window; this side answers Chromium's device chooser with an app-styled list
// (never a native one) and starts every request from here with a user gesture
// (`executeJavaScript(code, true)`), because `requestDevice` refuses to run
// without one and the session start is not a click. The window's half is
// src/renderer/store/healthLiveRadio.ts.

import type { WebContents } from 'electron';
import type { LiveDevice } from '../../shared/health/liveHr';
import type { Radio, RadioEvents } from './liveHr';

/** What the window's half reports (IPC health:liveReport). */
export type RadioReport =
  | { kind: 'link'; up: boolean; name?: string }
  | { kind: 'sample'; bpm: number; t: number }
  | { kind: 'scanEnd' };

/** How long the chooser waits for a remembered watch, and for the user to pick one. */
const AUTO_WAIT_MS = 20_000;
const SCAN_WAIT_MS = 90_000;

interface ChooserDevice { deviceId: string; deviceName: string }

export function reportOf(v: unknown): RadioReport | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (o['kind'] === 'link' && typeof o['up'] === 'boolean') return { kind: 'link', up: o['up'], ...(typeof o['name'] === 'string' ? { name: o['name'].slice(0, 80) } : {}) };
  if (o['kind'] === 'sample' && typeof o['bpm'] === 'number' && typeof o['t'] === 'number') return { kind: 'sample', bpm: o['bpm'], t: o['t'] };
  if (o['kind'] === 'scanEnd') return { kind: 'scanEnd' };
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

export class BleRadio implements Radio {
  readonly fake = false;
  private attached = new WeakSet<WebContents>();
  private pairingSet = new WeakSet<object>();
  private mode: 'scan' | 'auto' | null = null;
  private target: LiveDevice | null = null;
  /** The watch the link is being made with (its id from the chooser). */
  private reaching: LiveDevice | null = null;
  private chooser: ((id: string) => void) | null = null;
  private chooserTimer: ReturnType<typeof setTimeout> | null = null;
  /** Watches sharing heart rate the open chooser has listed. */
  private seen = new Map<string, LiveDevice>();
  private settleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly ev: RadioEvents, private readonly wc: () => WebContents | null, private readonly log: (m: string) => void = () => undefined) {}

  private ensure(): WebContents | null {
    const w = this.wc();
    if (!w || w.isDestroyed()) return null;
    if (!this.attached.has(w)) {
      this.attached.add(w);
      w.on('select-bluetooth-device', (e, list: ChooserDevice[], cb: (id: string) => void) => { e.preventDefault(); this.onChooser(list, cb); });
    }
    const ses = w.session;
    if (!this.pairingSet.has(ses)) {
      this.pairingSet.add(ses);
      // "Just works" pairing for the watch KRNL0 is connecting to; a PIN is never guessed
      ses.setBluetoothPairingHandler((details, cb) => {
        const ok = details.pairingKind === 'confirm' && this.reaching !== null;
        this.log(`[health] live heart rate: pairing (${details.pairingKind}) ${ok ? 'confirmed' : 'refused'}`);
        cb(ok ? { confirmed: true } : { confirmed: false });
      });
    }
    return w;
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
          if (same > 1) { this.log(`[health] live heart rate: ${same} watches named "${target.name}" are nearby; none is used. Pick yours in Health → device card → Change watch.`); this.answer(''); }
        }, NAME_SETTLE_MS);
      }
    } else { this.answer(''); return; } // nobody asked: no chooser
    if (first) {
      const auto = this.mode === 'auto';
      this.chooserTimer = setTimeout(() => {
        if (auto) this.log(`[health] live heart rate: ${this.target?.name ?? 'the watch'} is not sharing heart rate nearby (${this.seen.size} other watch${this.seen.size === 1 ? '' : 'es'} sharing). On the phone: Share heart rate open, or Always visible on.`);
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

  private run(code: string, gesture: boolean): void {
    const w = this.ensure();
    if (!w) return;
    void w.executeJavaScript(code, gesture).catch((err: unknown) => this.log(`[health] live heart rate: ${(err as Error).message}`));
  }

  scan(): void {
    if (this.chooser) this.answer('');
    this.mode = 'scan';
    this.reaching = null;
    this.run('window.__krnlLiveHr && window.__krnlLiveHr.scan()', true);
  }

  connect(device: LiveDevice): void {
    if (this.mode === 'scan' && this.chooser) {
      // the guided setup picked from its list: answer the open chooser
      this.reaching = device;
      this.mode = null;
      this.answer(device.id);
      return;
    }
    this.mode = 'auto';
    this.target = device;
    this.reaching = device;
    this.run(`window.__krnlLiveHr && window.__krnlLiveHr.connect(${JSON.stringify(device.name)})`, true);
  }

  disconnect(): void {
    if (this.chooser) this.answer('');
    this.mode = null;
    this.target = null;
    this.reaching = null;
    this.run('window.__krnlLiveHr && window.__krnlLiveHr.disconnect()', false);
  }

  /** A report from the window's half. */
  report(r: RadioReport): void {
    if (r.kind === 'sample') { this.ev.onSample(r.bpm, r.t); return; }
    if (r.kind === 'scanEnd') return;
    if (r.up) {
      const name = r.name ?? this.reaching?.name ?? '';
      this.ev.onLink(true, { id: this.reaching?.id ?? name, name });
    } else this.ev.onLink(false);
  }
}
