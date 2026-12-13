/**
 * health-biometrics F63-F69 — live heart rate's hidden Bluetooth window (0.21.1).
 *
 * Web Bluetooth runs in a window of its own. Chromium cannot cancel a GATT
 * connect that never finishes, and only freeing its Bluetooth adapter (the last
 * page using Bluetooth going away) clears it, so the radio throws that window
 * away and opens a fresh one before the next attempt: after a stuck connect or
 * several failures in a row, at most once per 30 s, never under a live link. The
 * window is opened only when needed and closed when nothing needs the watch.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BleRadio, IDLE_CLOSE_MS, RECYCLE_AFTER_FAILS, RECYCLE_MIN_MS, reportOf, type RadioWindowPort } from '../../../src/main/health/bleRadio';
import { LiveHr, CONNECT_TIMEOUT_MS, type RadioEvents } from '../../../src/main/health/liveHr';
import type { HealthStore } from '../../../src/main/health/store';
import type { HealthState } from '../../../src/shared/health/types';
import type { LiveDevice } from '../../../src/shared/health/liveHr';

const AIR: LiveDevice = { id: 'AA:BB', name: 'Google Fitbit Air' };

/** A radio window that opens at once and runs every call. */
function fakeWindow() {
  const st = { opens: 0, closes: 0, wc: null as unknown };
  const calls: string[] = [];
  const make = () => ({
    isDestroyed: () => false,
    on: () => undefined,
    session: { setBluetoothPairingHandler: () => undefined },
    executeJavaScript: (code: string) => { calls.push(code); return Promise.resolve(true); },
  });
  const port: RadioWindowPort = {
    ready: () => st.wc as never,
    open: () => { st.opens++; st.wc = make(); return Promise.resolve(st.wc as never); },
    close: () => { if (st.wc) st.closes++; st.wc = null; },
  };
  return { st, port, calls };
}

function radio() {
  const w = fakeWindow();
  const links: boolean[] = [];
  const lines: string[] = [];
  const ev: RadioEvents = { onDevices: () => undefined, onLink: (up) => { links.push(up); }, onSample: () => undefined };
  const ble = new BleRadio(ev, w.port, (m) => lines.push(m));
  return { ...w, ble, links, lines };
}

const send = (ble: BleRadio, m: unknown): void => { const r = reportOf(m); if (r) ble.report(r); };

describe('the radio window', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-13T10:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('is opened only when the watch is first needed, then reused', async () => {
    const r = radio();
    r.ble.disconnect(); // nothing open: nothing to let go, nothing opened for it
    await vi.advanceTimersByTimeAsync(0);
    expect(r.st.opens).toBe(0);
    r.ble.scan();
    await vi.advanceTimersByTimeAsync(0);
    expect(r.st.opens).toBe(1);
    expect(r.calls.at(-1)).toContain('scan(');
    r.ble.connect(AIR);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.st.opens).toBe(1);
    expect(r.calls.at(-1)).toContain('connect(');
  });

  it('a connect left pending in Chromium: a fresh window before the next attempt, with one log line', async () => {
    const r = radio();
    r.ble.connect(AIR);
    await vi.advanceTimersByTimeAsync(0);
    send(r.ble, { kind: 'connecting' }); // the page's GATT connect started, and never finishes
    await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS);
    r.ble.disconnect(); // the controller gives up
    expect(r.st.closes).toBe(0);
    r.ble.connect(AIR); // the retry
    await vi.advanceTimersByTimeAsync(0);
    expect(r.st.closes).toBe(1);
    expect(r.st.opens).toBe(2);
    expect(r.calls.at(-1)).toContain('connect(');
    expect(r.lines.filter((l) => /fresh Bluetooth window/.test(l))).toHaveLength(1);
    expect(r.lines.some((l) => /still pending after 30 s/.test(l))).toBe(true);
  });

  it('a page waiting on an earlier connect asks for a fresh window too', async () => {
    const r = radio();
    r.ble.connect(AIR);
    await vi.advanceTimersByTimeAsync(0);
    send(r.ble, { kind: 'connecting', earlierS: 42 });
    expect(r.lines.some((l) => /still waiting for an earlier connect/.test(l))).toBe(true);
    r.ble.disconnect();
    r.ble.connect(AIR);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.st.closes).toBe(1);
  });

  it('never more than once per 30 s; the reason waits for the next attempt after that', async () => {
    const r = radio();
    const stuck = async (ms: number): Promise<void> => {
      r.ble.connect(AIR);
      await vi.advanceTimersByTimeAsync(0);
      send(r.ble, { kind: 'connecting' });
      await vi.advanceTimersByTimeAsync(ms);
      r.ble.disconnect();
    };
    await stuck(CONNECT_TIMEOUT_MS);
    r.ble.connect(AIR); // fresh window 1
    await vi.advanceTimersByTimeAsync(0);
    expect(r.st.closes).toBe(1);
    send(r.ble, { kind: 'connecting' });
    await vi.advanceTimersByTimeAsync(12_000);
    r.ble.disconnect();
    r.ble.connect(AIR); // 12 s later: too soon
    await vi.advanceTimersByTimeAsync(0);
    expect(r.st.closes).toBe(1);
    await vi.advanceTimersByTimeAsync(RECYCLE_MIN_MS - 12_000);
    r.ble.disconnect();
    r.ble.connect(AIR); // past 30 s: now
    await vi.advanceTimersByTimeAsync(0);
    expect(r.st.closes).toBe(2);
  });

  it(`${RECYCLE_AFTER_FAILS} failed attempts in a row: a fresh window; a working link resets the count`, async () => {
    const r = radio();
    for (let i = 0; i < RECYCLE_AFTER_FAILS - 1; i++) {
      r.ble.connect(AIR);
      await vi.advanceTimersByTimeAsync(0);
      send(r.ble, { kind: 'link', up: false, stage: 'request', reason: 'Bluetooth adapter not available.' });
    }
    r.ble.connect(AIR);
    await vi.advanceTimersByTimeAsync(0);
    send(r.ble, { kind: 'link', up: true, name: AIR.name }); // it worked after all
    send(r.ble, { kind: 'link', up: false, stage: 'connect', reason: 'the watch dropped the link' });
    r.ble.connect(AIR);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.st.closes).toBe(0);
    for (let i = 0; i < RECYCLE_AFTER_FAILS; i++) {
      send(r.ble, { kind: 'link', up: false, stage: 'connect', reason: 'GATT operation failed for unknown reason.' });
      r.ble.connect(AIR);
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(r.st.closes).toBe(1);
    expect(r.lines.some((l) => /3 attempts in a row failed/.test(l))).toBe(true);
  });

  it('a request or a discovery that never answers (no reports at all) also leads to a fresh window', async () => {
    const r = radio();
    for (let i = 0; i < RECYCLE_AFTER_FAILS; i++) {
      r.ble.connect(AIR);
      await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS);
      r.ble.disconnect(); // the controller gives up: nothing ever came back from the page
    }
    r.ble.connect(AIR);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.st.closes).toBe(1);
    expect(r.st.opens).toBe(2);
  });

  it('a live link is never cut by a fresh window (the setup lists watches during a session)', async () => {
    const r = radio();
    r.ble.connect(AIR);
    await vi.advanceTimersByTimeAsync(0);
    send(r.ble, { kind: 'connecting', earlierS: 40 }); // wants a fresh window…
    send(r.ble, { kind: 'link', up: true, name: AIR.name }); // …but the link came up: the window works
    r.ble.scan();
    await vi.advanceTimersByTimeAsync(0);
    expect(r.st.closes).toBe(0);
  });

  it('is closed when nothing needs the watch, and kept when a session starts again soon', async () => {
    let state = { v: 1, connected: false, live: { on: true, device: AIR } } as HealthState;
    const store = { readState: () => state, patchState: (p: Partial<HealthState>) => { state = { ...state, ...p }; return state; }, readDay: () => null, writeDay: () => undefined } as unknown as HealthStore;
    const w = fakeWindow();
    const live = new LiveHr({ store: () => store, now: () => Date.now(), setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>), emit: () => undefined });
    const ble = new BleRadio(live, w.port);
    live.setRadio(ble);
    expect(w.st.opens).toBe(0);
    live.setSession(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(w.st.opens).toBe(1);
    send(ble, { kind: 'link', up: true, name: AIR.name });
    // a short pause: the window stays for the resume
    live.setSession(false);
    await vi.advanceTimersByTimeAsync(5_000);
    live.setSession(true);
    await vi.advanceTimersByTimeAsync(IDLE_CLOSE_MS);
    expect(w.st.closes).toBe(0);
    send(ble, { kind: 'link', up: true, name: AIR.name });
    // the session ends: closed after a while
    live.setSession(false);
    await vi.advanceTimersByTimeAsync(IDLE_CLOSE_MS + 10);
    expect(w.st.closes).toBe(1);
    expect(w.st.wc).toBeNull();
    // live heart rate off with no session: nothing is opened again
    live.setOn(false);
    await vi.advanceTimersByTimeAsync(IDLE_CLOSE_MS + 10);
    expect(w.st.opens).toBe(1);
  });

  it('the setup closing with no session closes it too', async () => {
    const w = fakeWindow();
    let state = { v: 1, connected: false } as HealthState;
    const store = { readState: () => state, patchState: (p: Partial<HealthState>) => { state = { ...state, ...p }; return state; }, readDay: () => null, writeDay: () => undefined } as unknown as HealthStore;
    const live = new LiveHr({ store: () => store, now: () => Date.now(), setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>), emit: () => undefined });
    const ble = new BleRadio(live, w.port);
    live.setRadio(ble);
    live.scan();
    await vi.advanceTimersByTimeAsync(0);
    expect(w.st.opens).toBe(1);
    live.endTest();
    await vi.advanceTimersByTimeAsync(IDLE_CLOSE_MS + 10);
    expect(w.st.closes).toBe(1);
  });
});
