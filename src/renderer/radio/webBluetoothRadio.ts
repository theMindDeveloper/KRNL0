// The page's half of the live heart-rate radio (health-biometrics F63-F69):
// Web Bluetooth. It runs in its own hidden window (radio.html, opened by
// src/main/health/radioWindow.ts), never in the app's window, so the main
// process can throw that window away when Chromium's Bluetooth gets stuck
// (0.21.1): closing the only page that uses Bluetooth frees Chromium's adapter,
// as a restart of the app did. No store, React or Electron imports here.

import { parseHrMeasurement } from '../../shared/health/liveHr';

interface BtChar extends EventTarget { value?: DataView; startNotifications(): Promise<BtChar>; stopNotifications(): Promise<BtChar> }
interface BtService { getCharacteristic(name: string): Promise<BtChar> }
interface BtServer { connected: boolean; getPrimaryService(name: string): Promise<BtService>; disconnect(): void }
interface BtGatt { connected: boolean; connect(): Promise<BtServer>; disconnect(): void }
interface BtDevice extends EventTarget { id: string; name?: string; gatt?: BtGatt }
export interface Bt { requestDevice(o: { filters: Array<{ services: string[] }> }): Promise<BtDevice> }

export interface LiveRadioApi {
  /** `a`: the main process's attempt number, echoed in every report so it can drop late ones. */
  scan(a?: number): Promise<void>;
  /** `fresh`: always ask Chromium for the watch (a pick from the setup's list), never reuse the held one. */
  connect(name: string, a?: number, fresh?: boolean): Promise<void>;
  disconnect(a?: number): void;
}

declare global {
  interface Window { __krnlLiveHr?: LiveRadioApi }
}

/** The step an attempt failed at, for the log (one line per failure in the main process). */
type Stage = 'request' | 'connect' | 'service' | 'characteristic' | 'notify';
class StageError extends Error {
  constructor(readonly stage: Stage, cause: unknown) { super(cause instanceof Error ? cause.message : String(cause)); }
}
const step = async <T>(stage: Stage, p: Promise<T>): Promise<T> => {
  try { return await p; } catch (err) { throw err instanceof StageError ? err : new StageError(stage, err); }
};

/**
 * The page's half of the Bluetooth radio; the main process (bleRadio.ts) answers the chooser.
 *
 * 0.21.1: every attempt converges. Chromium 124 (Electron 30) cannot abort a GATT connect that is
 * still pending: `gatt.disconnect()` returns at once while not connected, and a second `connect()`
 * waits behind the first (device::BluetoothDevice::CreateGattConnection). On Windows a pending
 * connect has no time limit. So: one connect per watch at a time (a later attempt waits on the same
 * one and says so in the log), and an abandoned attempt never cuts a link a newer attempt is using.
 */
export function makeWebBluetoothRadio(report: (m: unknown) => void, bt: Bt | undefined = (globalThis.navigator as (Navigator & { bluetooth?: Bt }) | undefined)?.bluetooth): LiveRadioApi {
  let held: BtDevice | null = null;
  let ch: BtChar | null = null;
  let wanted = false;
  let gen = 0;
  /** The connect Chromium is still working on, per watch, and since when. */
  const inFlight = new Map<BtDevice, { p: Promise<BtServer>; since: number }>();
  /** The newest attempt working on each watch: only it may let go of the watch's link. */
  const owner = new Map<BtDevice, number>();
  const tag = (a: number | undefined, m: Record<string, unknown>): Record<string, unknown> => (a === undefined ? m : { ...m, a });

  const onValue = (e: Event): void => {
    const v = (e.target as BtChar).value;
    if (!v) return;
    const m = parseHrMeasurement(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    if (m) report({ kind: 'sample', bpm: m.bpm, t: Date.now() });
  };
  const onGone = (): void => {
    const was = ch;
    if (was) was.removeEventListener('characteristicvaluechanged', onValue);
    ch = null;
    // untagged: it is always the live link, which a newer attempt (the setup listing watches) may keep
    if (wanted && was) report({ kind: 'link', up: false, stage: 'connect', reason: 'the watch dropped the link' });
  };
  /** Forget the held watch: the next attempt looks again (its address may have changed). */
  const dropHeld = (): void => { held?.removeEventListener('gattserverdisconnected', onGone); held = null; };
  /** End the live subscription and let go of the held watch's link (a pending connect goes on in Chromium). */
  const stopAll = (): void => {
    if (ch) { ch.removeEventListener('characteristicvaluechanged', onValue); void ch.stopNotifications().catch(() => undefined); ch = null; }
    try { held?.gatt?.disconnect(); } catch { /* already gone */ }
  };
  const fail = (a: number | undefined, err: unknown): void => {
    const e = err instanceof StageError ? err : new StageError('connect', err);
    report(tag(a, { kind: 'link', up: false, stage: e.stage, reason: e.message.slice(0, 160) }));
  };

  const start = async (dev: BtDevice, my: number, a: number | undefined): Promise<void> => {
    if (held !== dev) {
      // another watch: the old one's link ends first (the setup picked a different watch)
      stopAll(); dropHeld();
      dev.addEventListener('gattserverdisconnected', onGone);
      held = dev;
    }
    const gatt = dev.gatt;
    if (!gatt) throw new StageError('connect', 'the watch has no GATT server');
    owner.set(dev, my);
    let f = inFlight.get(dev);
    if (f) {
      // Chromium cannot cancel the earlier connect: this attempt waits for the same one (the main process
      // logs it and starts a fresh radio window before the next attempt)
      report(tag(a, { kind: 'connecting', earlierS: Math.round((Date.now() - f.since) / 1000) }));
    } else {
      const p = gatt.connect();
      const entry = { p, since: Date.now() };
      const done = (): void => { if (inFlight.get(dev) === entry) inFlight.delete(dev); };
      p.then(done, done);
      inFlight.set(dev, entry);
      f = entry;
      report(tag(a, { kind: 'connecting' }));
    }
    const server = await step('connect', f.p);
    // an attempt that was superseded lets go only of a link no newer attempt is using
    const letGo = (): void => { if (owner.get(dev) === my) { owner.delete(dev); try { server.disconnect(); } catch { /* gone */ } } };
    if (my !== gen) { letGo(); return; }
    try {
      const service = await step('service', server.getPrimaryService('heart_rate'));
      if (my !== gen) { letGo(); return; }
      const c = await step('characteristic', service.getCharacteristic('heart_rate_measurement'));
      if (my !== gen) { letGo(); return; }
      if (ch && ch !== c) ch.removeEventListener('characteristicvaluechanged', onValue);
      c.addEventListener('characteristicvaluechanged', onValue);
      try { await step('notify', c.startNotifications()); } catch (err) { c.removeEventListener('characteristicvaluechanged', onValue); throw err; }
      if (my !== gen) { c.removeEventListener('characteristicvaluechanged', onValue); letGo(); return; }
      ch = c;
      report(tag(a, { kind: 'link', up: true, name: dev.name ?? '' }));
    } catch (err) {
      // a half-made link is let go, so the next attempt starts from nothing
      if (owner.get(dev) === my) { owner.delete(dev); try { server.disconnect(); } catch { /* gone */ } }
      throw err;
    }
  };
  const request = (): Promise<BtDevice> => {
    if (!bt) return Promise.reject(new StageError('request', 'no Web Bluetooth in this window'));
    return step('request', bt.requestDevice({ filters: [{ services: ['heart_rate'] }] }));
  };
  return {
    async scan(a) {
      const my = ++gen;
      // F83: a session's live link stays while the setup lists watches; anything else is let go
      if (!ch) { wanted = false; stopAll(); dropHeld(); }
      let d: BtDevice;
      try { d = await request(); } catch (err) {
        if (my === gen) report(tag(a, { kind: 'scanEnd', reason: (err instanceof Error ? err.message : String(err)).slice(0, 160) }));
        return;
      }
      if (my !== gen) return;
      wanted = true;
      try { await start(d, my, a); } catch (err) {
        if (my === gen) { if (!ch) dropHeld(); fail(a, err); }
      }
    },
    async connect(name, a, fresh) {
      const my = ++gen;
      wanted = true;
      try {
        // the watch held from before connects without the chooser; a pick from the list, or a failed attempt, looks again
        const d = !fresh && held && held.name === name ? held : await request();
        if (my !== gen) return;
        await start(d, my, a);
      } catch (err) {
        if (my === gen) { dropHeld(); fail(a, err); }
      }
    },
    disconnect() {
      ++gen; wanted = false;
      const wasUp = ch !== null;
      // the owner stays: a connect Chromium finishes later is let go by the attempt that asked for it
      stopAll();
      // an attempt that never came up (the controller gave up on it): look again next time
      if (!wasUp) dropHeld();
    },
  };
}

