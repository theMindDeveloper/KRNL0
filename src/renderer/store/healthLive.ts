// Live heart rate over Bluetooth, the window's half (health-biometrics
// F63-F69). Installed once for the whole app, not in the Health window: the
// window can be hidden while a session runs.
//
//  1. Tells the main process whether the timer runs (it connects on running
//     and lets go on pause, a break or stop), at start and on every change.
//  2. Is the radio: Web Bluetooth lives in the page, so the main process calls
//     `window.__krnlLiveHr` (with a user gesture) to scan, connect and let go.
//  3. Keeps the newest view and this session's readings in a small store read
//     only by the heart-rate readout and the live chart, so the rest of the
//     Health window does not redraw every second.

import { create } from 'zustand';
import { useBoardStore } from './boardStore';
import { MAX_SESSION_SAMPLES, OFF_VIEW, parseHrMeasurement, type LiveDevice, type LiveSample, type LiveView } from '../../shared/health/liveHr';

interface LiveState { view: LiveView; samples: LiveSample[]; found: LiveDevice[] }

export const useLiveHr = create<LiveState>(() => ({ view: OFF_VIEW, samples: [], found: [] }));

const isView = (v: unknown): v is LiveView => !!v && typeof v === 'object' && typeof (v as LiveView).status === 'string';
const isSample = (v: unknown): v is LiveSample => !!v && typeof v === 'object' && typeof (v as LiveSample).t === 'number' && typeof (v as LiveSample).bpm === 'number';
const isDevices = (v: unknown): v is LiveDevice[] => Array.isArray(v) && v.every((d) => d && typeof d.id === 'string' && typeof d.name === 'string');

// ── the radio (Web Bluetooth) ────────────────────────────────────────────────

interface BtChar extends EventTarget { value?: DataView; startNotifications(): Promise<BtChar>; stopNotifications(): Promise<BtChar> }
interface BtService { getCharacteristic(name: string): Promise<BtChar> }
interface BtServer { connected: boolean; getPrimaryService(name: string): Promise<BtService>; disconnect(): void }
interface BtGatt { connected: boolean; connect(): Promise<BtServer>; disconnect(): void }
interface BtDevice extends EventTarget { id: string; name?: string; gatt?: BtGatt }
interface Bt { requestDevice(o: { filters: Array<{ services: string[] }> }): Promise<BtDevice> }

export interface LiveRadioApi { scan(): Promise<void>; connect(name: string): Promise<void>; disconnect(): void }

declare global {
  interface Window { __krnlLiveHr?: LiveRadioApi }
}

/** The page's half of the Bluetooth radio; the main process (bleRadio.ts) answers the chooser. */
export function makeWebBluetoothRadio(report: (m: unknown) => void, bt: Bt | undefined = (navigator as Navigator & { bluetooth?: Bt }).bluetooth): LiveRadioApi {
  let held: BtDevice | null = null;
  let ch: BtChar | null = null;
  let wanted = false;
  let gen = 0;
  const onValue = (e: Event): void => {
    const v = (e.target as BtChar).value;
    if (!v) return;
    const m = parseHrMeasurement(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    if (m) report({ kind: 'sample', bpm: m.bpm, t: Date.now() });
  };
  const onGone = (): void => { ch = null; if (wanted) report({ kind: 'link', up: false }); };
  /** Forget the held watch: the next attempt looks again (its address may have changed). */
  const dropHeld = (): void => { held?.removeEventListener('gattserverdisconnected', onGone); held = null; };
  const stopAll = (): void => {
    if (ch) { ch.removeEventListener('characteristicvaluechanged', onValue); void ch.stopNotifications().catch(() => undefined); ch = null; }
    // also ends a connect still waiting for the watch
    try { held?.gatt?.disconnect(); } catch { /* already gone */ }
  };
  const start = async (dev: BtDevice, my: number): Promise<void> => {
    if (held !== dev) { held?.removeEventListener('gattserverdisconnected', onGone); dev.addEventListener('gattserverdisconnected', onGone); held = dev; }
    if (!dev.gatt) throw new Error('no GATT');
    const server = await dev.gatt.connect();
    if (my !== gen) { server.disconnect(); return; }
    const c = await (await server.getPrimaryService('heart_rate')).getCharacteristic('heart_rate_measurement');
    if (my !== gen) { server.disconnect(); return; }
    c.addEventListener('characteristicvaluechanged', onValue);
    try { await c.startNotifications(); } catch (err) { c.removeEventListener('characteristicvaluechanged', onValue); server.disconnect(); throw err; }
    ch = c;
    report({ kind: 'link', up: true, name: dev.name ?? '' });
  };
  const request = (): Promise<BtDevice> => {
    if (!bt) return Promise.reject(new Error('no Web Bluetooth'));
    return bt.requestDevice({ filters: [{ services: ['heart_rate'] }] });
  };
  return {
    async scan() {
      const my = ++gen;
      wanted = false;
      stopAll();
      let picked = false;
      try {
        const d = await request();
        if (my !== gen) return;
        picked = true; wanted = true;
        await start(d, my);
      } catch {
        if (my === gen) report(picked ? { kind: 'link', up: false } : { kind: 'scanEnd' });
      }
    },
    async connect(name: string) {
      const my = ++gen;
      wanted = true;
      try {
        // the watch held from before connects without the chooser; a failed attempt drops it, so the next one looks again
        const d = held && held.name === name ? held : await request();
        if (my !== gen) return;
        await start(d, my);
      } catch {
        if (my === gen) { dropHeld(); report({ kind: 'link', up: false }); }
      }
    },
    disconnect() {
      ++gen; wanted = false;
      const wasUp = ch !== null;
      stopAll();
      // an attempt that never came up (the controller gave up on it): look again next time
      if (!wasUp) dropHeld();
    },
  };
}

// ── install ──────────────────────────────────────────────────────────────────

const pomoRunning = (board: ReturnType<typeof useBoardStore.getState>['board']): boolean =>
  (board?.nodes.find((n) => n.kind === 'pomo' && n.isMother)?.state as { status?: string } | undefined)?.status === 'running';

let installed: (() => void) | null = null;

export function installHealthLive(): () => void {
  if (installed) return installed;
  const api = window.krnl;
  if (!api?.healthLive) { installed = () => { installed = null; }; return installed; }
  window.__krnlLiveHr = makeWebBluetoothRadio((m) => api.healthLiveReport?.(m));

  const offs: Array<() => void> = [];
  offs.push(api.onHealthLive?.((v) => {
    if (!isView(v)) return;
    useLiveHr.setState((s) => ({ view: v, samples: v.status === 'off' || v.status === 'waiting' ? [] : s.samples }));
  }) ?? (() => undefined));
  offs.push(api.onHealthLiveSample?.((smp) => {
    if (!isSample(smp)) return;
    useLiveHr.setState((s) => {
      const next = s.samples.length >= MAX_SESSION_SAMPLES ? s.samples.slice(-MAX_SESSION_SAMPLES + 1) : s.samples.slice();
      next.push(smp);
      return { samples: next };
    });
  }) ?? (() => undefined));
  offs.push(api.onHealthLiveFound?.((l) => { if (isDevices(l)) useLiveHr.setState({ found: l }); }) ?? (() => undefined));
  void api.healthLive('view').then((v) => { if (isView(v)) useLiveHr.setState({ view: v }); }).catch(() => undefined);
  void api.healthLive('samples').then((l) => { if (Array.isArray(l)) useLiveHr.setState({ samples: l.filter(isSample) }); }).catch(() => undefined);

  // F83: a reload (Ctrl+R) while the setup was open leaves nothing open in main
  void api.healthLive('endTest').catch(() => undefined);

  // the timer's state, now and on every change. F83: nothing is reported until a board is loaded:
  // a reload during a session would otherwise say "not running" and end the session's chart
  const first = useBoardStore.getState().board;
  let running: boolean | null = first ? pomoRunning(first) : null;
  if (running !== null) api.healthLiveSession?.(running);
  offs.push(useBoardStore.subscribe((state) => {
    try {
      if (!state.board) return;
      const r = pomoRunning(state.board);
      if (r !== running) { running = r; api.healthLiveSession?.(r); }
    } catch { /* never break the store */ }
  }));

  installed = () => { for (const off of offs) off(); window.__krnlLiveHr?.disconnect(); delete window.__krnlLiveHr; installed = null; };
  return installed;
}
