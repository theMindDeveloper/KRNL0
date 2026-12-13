/**
 * health-biometrics F63-F69 — live heart rate never gets stuck (0.21.1).
 *
 * The owner's report: Set up → pick the watch → "Connecting…" forever, and only
 * a restart of the app helped. Every failed, hung or cancelled attempt must
 * leave a clean state, so the next attempt works without a restart.
 *
 * The fake watch follows Chromium 124 (Electron 30) exactly where it matters:
 * `gatt.disconnect()` does nothing while the link is not up (blink
 * BluetoothRemoteGATTServer::disconnect), and a connect asked while another is
 * still pending waits for it and then both get the same link
 * (device::BluetoothDevice::CreateGattConnection). On Windows a pending connect
 * has no time limit (GattSession.MaintainConnection).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LiveHr, CONNECT_TIMEOUT_MS, RETRY_MS, type Radio, type RadioEvents } from '../../../src/main/health/liveHr';
import { BleRadio, reportOf } from '../../../src/main/health/bleRadio';
import { makeWebBluetoothRadio, type LiveRadioApi } from '../../../src/renderer/store/healthLive';
import type { HealthStore } from '../../../src/main/health/store';
import type { HealthState } from '../../../src/shared/health/types';
import type { LiveDevice, LiveView } from '../../../src/shared/health/liveHr';

const AIR: LiveDevice = { id: 'AA:BB', name: 'Google Fitbit Air' };

// ── a watch as Chromium 124 on Windows shows it to the page ───────────────────
function chromiumWatch(name = AIR.name) {
  const ch = Object.assign(new EventTarget(), {
    value: undefined as DataView | undefined,
    startNotifications: vi.fn(async () => ch),
    stopNotifications: vi.fn(async () => ch),
  });
  let reachable = true;
  let waiting: Array<(s: unknown) => void> = [];
  const dev = Object.assign(new EventTarget(), { id: 'web-1', name, gatt: undefined as unknown as typeof gatt });
  const server = {
    get connected() { return gatt.connected; },
    disconnect: () => gatt.disconnect(),
    getPrimaryService: vi.fn(async () => {
      if (!gatt.connected) throw new Error('GATT Server is disconnected. Cannot retrieve services.');
      return { getCharacteristic: async () => { if (!gatt.connected) throw new Error('GATT Server is disconnected.'); return ch; } };
    }),
  };
  const gatt = {
    connected: false,
    connect: vi.fn(() => new Promise<typeof server>((res) => {
      if (gatt.connected) { res(server); return; } // "Already connected"
      if (reachable && waiting.length === 0) { gatt.connected = true; res(server); return; }
      waiting.push(res as (s: unknown) => void); // queued behind the pending connect
    })),
    // blink: returns at once when not connected; a pending connect goes on
    disconnect: vi.fn(() => { if (!gatt.connected) return; gatt.connected = false; dev.dispatchEvent(new Event('gattserverdisconnected')); }),
  };
  dev.gatt = gatt;
  return {
    dev, gatt, server, ch,
    pending: () => waiting.length,
    hang(): void { reachable = false; },
    /** The watch finally answers: every waiting connect gets the link. */
    answer(): void { reachable = true; const w = waiting; waiting = []; if (w.length) gatt.connected = true; for (const r of w) r(server); },
    beat(bpm: number): void { ch.value = new DataView(Uint8Array.from([0x00, bpm]).buffer); ch.dispatchEvent(new Event('characteristicvaluechanged')); },
  };
}

// ── the whole chain: controller → main radio → window → Web Bluetooth ────────
function wire(opts: { remembered?: boolean } = {}) {
  const watch = chromiumWatch();
  let state: HealthState = { v: 1, connected: false } as HealthState;
  if (opts.remembered) state = { ...state, live: { on: true, device: AIR } } as HealthState;
  const store = {
    readState: () => JSON.parse(JSON.stringify(state)) as HealthState,
    patchState: (p: Partial<HealthState>) => { state = { ...state, ...p }; return state; },
    readDay: () => null,
    writeDay: () => undefined,
  } as unknown as HealthStore;
  const views: LiveView[] = [];
  const lines: string[] = [];
  const live = new LiveHr({ store: () => store, now: () => Date.now(), setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>), emit: (v) => views.push(v), log: (l) => lines.push(l) });

  const handlers: Record<string, (...a: unknown[]) => void> = {};
  const win: { __krnlLiveHr?: LiveRadioApi } = {};
  const wc = {
    isDestroyed: () => false,
    on: (n: string, f: (...a: unknown[]) => void) => { handlers[n] = f; },
    session: { setBluetoothPairingHandler: () => undefined },
    executeJavaScript: (code: string) => {
      try { return Promise.resolve(new Function('window', `return (${code});`)(win) as unknown); } catch (e) { return Promise.reject(e); }
    },
  };
  const ble = new BleRadio(live, () => wc as never, (m) => lines.push(m));
  live.setRadio(ble);

  // Chromium's chooser: Electron lists the watch in select-bluetooth-device a moment after requestDevice
  let failRequestAfterPick = false;
  const bt = {
    requestDevice: vi.fn(() => new Promise<typeof watch.dev>((res, rej) => {
      setTimeout(() => {
        handlers['select-bluetooth-device']!({ preventDefault: () => undefined }, [{ deviceId: AIR.id, deviceName: AIR.name }], (id: string) => {
          if (!id) { rej(new Error('User cancelled the requestDevice() chooser.')); return; }
          if (failRequestAfterPick) { rej(new Error('Bluetooth adapter not available.')); return; }
          res(watch.dev);
        });
      }, 200);
    })),
  };
  const page = (): LiveRadioApi => makeWebBluetoothRadio((m) => { const r = reportOf(m); if (r) ble.report(r); }, bt);
  win.__krnlLiveHr = page();
  /** Ctrl+R: a new page with a fresh radio; the old page's pending work can still finish (late). */
  const reload = (): void => { win.__krnlLiveHr = page(); handlers['did-navigate']!(); };
  return { live, ble, bt, watch, views, lines, handlers, store: () => state, failAfterPick: () => { failRequestAfterPick = true; }, reload };
}

describe('live heart rate recovers from a failed or hung attempt without a restart', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-13T10:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('the first connect hangs; when the watch answers, the newer attempt takes the link and keeps it', async () => {
    const w = wire();
    w.live.scan();
    await vi.advanceTimersByTimeAsync(300);
    expect(w.live.foundDevices()).toEqual([AIR]);
    w.watch.hang();
    w.live.choose(AIR);
    await vi.advanceTimersByTimeAsync(300);
    expect(w.watch.pending()).toBe(1);
    // the controller gives up after 30 s and tries again
    await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS + RETRY_MS[0]! + 500);
    expect(w.bt.requestDevice).toHaveBeenCalledTimes(2);
    // the retry does not stack another connect behind the one Windows still holds
    expect(w.watch.gatt.connect).toHaveBeenCalledTimes(1);
    // the watch answers: the link comes up and stays up (an abandoned attempt never cuts it)
    w.watch.answer();
    await vi.advanceTimersByTimeAsync(10);
    expect(w.live.view().status).toBe('live');
    expect(w.watch.gatt.connected).toBe(true);
    w.watch.beat(71);
    expect(w.live.view().bpm).toBe(71);
    expect(w.store().live?.device).toEqual(AIR);
    // and a pending connect is named in the log, so a report can be read
    expect(w.lines.some((l) => /still waiting for an earlier connect/.test(l))).toBe(true);
  });

  it('a request that fails after the pick is reported at once: the next try starts in seconds, not after 30 s', async () => {
    const w = wire();
    w.live.scan();
    await vi.advanceTimersByTimeAsync(300);
    w.failAfterPick();
    w.live.choose(AIR);
    await vi.advanceTimersByTimeAsync(RETRY_MS[0]! + 500);
    expect(w.bt.requestDevice).toHaveBeenCalledTimes(2);
    expect(w.lines.some((l) => /request/.test(l) && /Bluetooth adapter not available/.test(l))).toBe(true);
  });

  it('listing watches during a session leaves the page\'s link alone (readings keep coming)', async () => {
    const w = wire({ remembered: true });
    w.live.setSession(true);
    await vi.advanceTimersByTimeAsync(300);
    w.watch.beat(80);
    expect(w.live.view().status).toBe('live');
    w.live.scan();
    await vi.advanceTimersByTimeAsync(300);
    expect(w.watch.gatt.connected).toBe(true);
    w.watch.beat(82);
    expect(w.live.view().bpm).toBe(82);
    // picking the same watch from the list answers the list and the link stays
    w.live.choose(AIR);
    await vi.advanceTimersByTimeAsync(300);
    w.watch.beat(84);
    expect(w.live.view()).toMatchObject({ status: 'live', bpm: 84 });
    w.live.endTest();
    expect(w.live.view().status).toBe('live');
  });

  it('the session\'s kept link dropping while the setup lists watches is seen at once, and the list stays open for the pick', async () => {
    const w = wire({ remembered: true });
    w.live.setSession(true);
    await vi.advanceTimersByTimeAsync(300);
    w.watch.beat(80);
    w.live.scan();
    await vi.advanceTimersByTimeAsync(300);
    w.watch.gatt.disconnect(); // the watch drops the link by itself
    await vi.advanceTimersByTimeAsync(0);
    expect(w.live.view().status).not.toBe('live');
    // no retry answers the user's list with the remembered watch; the pick does
    await vi.advanceTimersByTimeAsync(RETRY_MS[0]! + 500);
    expect(w.bt.requestDevice).toHaveBeenCalledTimes(2);
    w.live.choose(AIR);
    await vi.advanceTimersByTimeAsync(10);
    expect(w.bt.requestDevice).toHaveBeenCalledTimes(2);
    w.watch.beat(77);
    expect(w.live.view()).toMatchObject({ status: 'live', bpm: 77 });
  });

  it('a window reload in the middle of a connect: the radio starts over and the next attempt works', async () => {
    const w = wire({ remembered: true });
    w.watch.hang();
    w.live.setSession(true);
    await vi.advanceTimersByTimeAsync(300);
    // Ctrl+R: a new page; the old page's connect finishes late and its "link up" is dropped
    w.reload();
    w.watch.answer();
    await vi.advanceTimersByTimeAsync(10);
    expect(w.live.view().status).not.toBe('live');
    w.watch.gatt.connected = false; // the old page's link went with it
    await vi.advanceTimersByTimeAsync(RETRY_MS[0]! + 500);
    expect(w.bt.requestDevice).toHaveBeenCalledTimes(2);
    w.watch.beat(66);
    expect(w.live.view()).toMatchObject({ status: 'live', bpm: 66 });
  });
});

// ── the page's radio on its own ───────────────────────────────────────────────
describe('the page\'s radio', () => {
  it('a watch picked from the list is always looked up again, never an older held one', async () => {
    const w = chromiumWatch();
    let call = 0;
    const bt = { requestDevice: vi.fn(() => (++call === 2 ? Promise.reject(new Error('User cancelled the requestDevice() chooser.')) : Promise.resolve(w.dev))) };
    const radio = makeWebBluetoothRadio(() => undefined, bt);
    await radio.connect(AIR.name); // a session's link, kept while the setup lists watches
    await radio.scan(2);           // the list's chooser ends without a pick
    await radio.connect(AIR.name, 3, true); // a pick from the list asks Chromium again
    expect(bt.requestDevice).toHaveBeenCalledTimes(3);
    await radio.connect(AIR.name, 4); // a reconnect reuses the held watch
    expect(bt.requestDevice).toHaveBeenCalledTimes(3);
  });

  it('a failure names its step and the reason', async () => {
    const w = chromiumWatch();
    w.server.getPrimaryService.mockRejectedValueOnce(new Error('No Services matching UUID found in Device.'));
    const reports: unknown[] = [];
    const radio = makeWebBluetoothRadio((m) => reports.push(m), { requestDevice: vi.fn(async () => w.dev) });
    await radio.connect(AIR.name, 3);
    expect(reports.at(-1)).toMatchObject({ kind: 'link', up: false, a: 3, stage: 'service', reason: 'No Services matching UUID found in Device.' });
    // the half-made link is let go
    expect(w.gatt.connected).toBe(false);
  });
});

// ── the main process's radio on its own ───────────────────────────────────────
function mainRadio(exec: (code: string) => Promise<unknown> = () => Promise.resolve(true)) {
  const handlers: Record<string, (...a: unknown[]) => void> = {};
  let pairing: ((d: { pairingKind: string; deviceId: string }, cb: (r: { confirmed: boolean }) => void) => void) | null = null;
  const wc = { isDestroyed: () => false, on: (n: string, f: (...a: unknown[]) => void) => { handlers[n] = f; }, session: { setBluetoothPairingHandler: (h: typeof pairing) => { pairing = h; } }, executeJavaScript: vi.fn(exec) };
  const links: boolean[] = [];
  const ev: RadioEvents = { onDevices: () => undefined, onLink: (up) => { links.push(up); }, onSample: () => undefined };
  const lines: string[] = [];
  const ble = new BleRadio(ev, () => wc as never, (m) => lines.push(m));
  const chooser = (list: Array<{ deviceId: string; deviceName: string }>, cb: (id: string) => void): void => handlers['select-bluetooth-device']!({ preventDefault: () => undefined }, list, cb);
  return { ble, wc, links, lines, chooser, handlers, pair: (kind: string) => new Promise<boolean>((r) => pairing!({ pairingKind: kind, deviceId: AIR.id }, (x) => r(x.confirmed))) };
}

describe('the main process\'s radio', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('the window failing to start a request is a failed attempt at once', async () => {
    const m = mainRadio(() => Promise.reject(new Error('Script failed to execute')));
    m.ble.connect(AIR);
    await vi.advanceTimersByTimeAsync(0);
    expect(m.links).toEqual([false]);
    expect(m.lines.some((l) => /Script failed to execute/.test(l))).toBe(true);
  });

  it('a window without its radio (still loading) is a failed attempt at once', async () => {
    const m = mainRadio(() => Promise.resolve(false));
    m.ble.connect(AIR);
    await vi.advanceTimersByTimeAsync(0);
    expect(m.links).toEqual([false]);
  });

  it('a pick after the list\'s chooser ended asks the window to look the watch up fresh', async () => {
    const m = mainRadio();
    m.ble.scan();
    m.chooser([{ deviceId: AIR.id, deviceName: AIR.name }], () => undefined);
    await vi.advanceTimersByTimeAsync(91_000); // nobody picked in time: the chooser is answered and closed
    m.ble.connect(AIR);
    expect(String(m.wc.executeJavaScript.mock.calls.at(-1)![0])).toContain(`connect("${AIR.name}", 2, true)`);
    m.ble.connect(AIR); // a retry after that may reuse the held watch
    expect(String(m.wc.executeJavaScript.mock.calls.at(-1)![0])).toContain(`connect("${AIR.name}", 3, false)`);
  });

  it('a report from an older attempt is dropped', () => {
    const m = mainRadio();
    m.ble.connect(AIR);
    m.ble.disconnect();
    m.ble.connect(AIR);
    m.ble.report(reportOf({ kind: 'link', up: true, a: 1 })!);
    expect(m.links).toEqual([]);
    m.ble.report(reportOf({ kind: 'link', up: true, a: 3 })!);
    expect(m.links).toEqual([true]);
  });

  it('every new request gets its own chooser wait, even when Chromium dropped the last one unanswered', async () => {
    const m = mainRadio();
    const answers: string[] = [];
    m.ble.connect(AIR);
    m.chooser([{ deviceId: 'X', deviceName: 'Polar' }], (id) => answers.push(`1:${id}`));
    await vi.advanceTimersByTimeAsync(15_000);
    // that request ended without its chooser being answered (Chromium closed it, the page reports the failure); the controller tries again
    m.ble.report(reportOf({ kind: 'link', up: false, a: 1 })!);
    m.ble.connect(AIR);
    m.chooser([{ deviceId: 'X', deviceName: 'Polar' }], (id) => answers.push(`2:${id}`));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(answers.filter((a) => a.startsWith('2:'))).toEqual([]); // not cut short by the old request's timer
    await vi.advanceTimersByTimeAsync(11_000);
    expect(answers.filter((a) => a.startsWith('2:'))).toEqual(['2:']);
  });

  it('a pairing Windows asks for after the controller gave up on the connect is still confirmed for the watch', async () => {
    const m = mainRadio();
    m.ble.connect(AIR);
    m.ble.disconnect(); // the 30 s give-up; Windows keeps the connect pending
    expect(await m.pair('confirm')).toBe(true);
    expect(await m.pair('providePin')).toBe(false);
  });

  it('a reload of the window ends an open chooser and the attempt', () => {
    const m = mainRadio();
    const answers: string[] = [];
    m.ble.connect(AIR);
    m.chooser([{ deviceId: 'X', deviceName: 'Polar' }], (id) => answers.push(id));
    m.handlers['did-navigate']!();
    expect(answers).toEqual(['']);
    expect(m.links).toEqual([false]);
  });
});

// ── the controller on its own ────────────────────────────────────────────────
describe('the controller', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function ctl(remembered = false) {
    let state = { v: 1, connected: false, ...(remembered ? { live: { on: true, device: AIR } } : {}) } as HealthState;
    const store = { readState: () => state, patchState: (p: Partial<HealthState>) => { state = { ...state, ...p }; return state; }, readDay: () => null, writeDay: () => undefined } as unknown as HealthStore;
    const calls: string[] = [];
    const live = new LiveHr({ store: () => store, now: () => Date.now(), setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>), emit: () => undefined });
    live.setRadio({ fake: false, scan: () => calls.push('scan'), connect: (d: LiveDevice) => calls.push(`connect ${d.id}`), disconnect: () => calls.push('disconnect') } as Radio);
    return { live, calls };
  }

  it('picking a watch while the session\'s link is up answers the open list (no disconnect that would cancel it)', () => {
    const { live, calls } = ctl(true);
    live.setSession(true);
    live.onLink(true, AIR);
    live.onSample(70, Date.now());
    calls.length = 0;
    live.scan();
    live.choose({ id: 'CC', name: 'Polar H10' });
    expect(calls).toEqual(['scan', 'connect CC']);
  });

  it('"Look again" forgets the earlier pick: a late failure of it never retries the old watch', async () => {
    const { live, calls } = ctl();
    live.scan();
    live.choose({ id: 'CC', name: 'Polar H10' });
    live.scan(); // Look again
    live.onLink(false); // the old pick's attempt fails late
    await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS + RETRY_MS.at(-1)! * 2);
    expect(calls.filter((c) => c === 'connect CC')).toHaveLength(1);
  });

  it('a connect that never comes up names the reason in the log', async () => {
    const lines: string[] = [];
    let state = { v: 1, connected: false, live: { on: true, device: AIR } } as HealthState;
    const store = { readState: () => state, patchState: (p: Partial<HealthState>) => { state = { ...state, ...p }; return state; }, readDay: () => null, writeDay: () => undefined } as unknown as HealthStore;
    const live = new LiveHr({ store: () => store, now: () => Date.now(), setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>), emit: () => undefined, log: (l) => lines.push(l) });
    live.setRadio({ fake: false, scan: () => undefined, connect: () => undefined, disconnect: () => undefined } as Radio);
    live.setSession(true);
    await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS + 10);
    expect(lines.some((l) => /no link after 30 s/.test(l))).toBe(true);
  });
});
