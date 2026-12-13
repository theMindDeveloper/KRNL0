/** health-biometrics F63-F69 — the live heart rate controller, the Bluetooth radio's glue and the page's radio. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { HealthStore } from '../../../src/main/health/store';
import { CONNECT_TIMEOUT_MS, LiveHr, RETRY_MS, SILENT_MS, type Radio } from '../../../src/main/health/liveHr';
import { matchDevice, reportOf } from '../../../src/main/health/bleRadio';
import { makeWebBluetoothRadio } from '../../../src/renderer/store/healthLive';
import type { LiveDevice, LiveView } from '../../../src/shared/health/liveHr';
import { utcDateOf, utcDayStart } from '../../../src/shared/health/minutes';

const AIR: LiveDevice = { id: 'AA:BB', name: 'Google Fitbit Air' };

class TestRadio implements Radio {
  readonly fake = true;
  calls: string[] = [];
  scan(): void { this.calls.push('scan'); }
  connect(d: LiveDevice): void { this.calls.push(`connect ${d.name}`); }
  disconnect(): void { this.calls.push('disconnect'); }
}

function setup(opts: { picked?: boolean; on?: boolean } = {}) {
  const store = new HealthStore(mkdtempSync(join(tmpdir(), 'krnl0-live-')));
  if (opts.picked) store.patchState({ live: { on: opts.on ?? true, device: AIR } });
  const views: LiveView[] = [];
  const live = new LiveHr({ store: () => store, now: () => Date.now(), setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>), emit: (v) => views.push(v) });
  const radio = new TestRadio();
  live.setRadio(radio);
  return { store, live, radio, views };
}

describe('F63 F64 the live heart rate controller', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-11T10:00:30Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('connects only while a session runs, and lets go on pause or stop', () => {
    const { live, radio } = setup({ picked: true });
    expect(live.view().status).toBe('waiting');
    expect(radio.calls).toEqual([]);
    live.setSession(true);
    expect(radio.calls).toEqual(['connect Google Fitbit Air']);
    expect(live.view().status).toBe('searching');
    live.onLink(true, AIR);
    live.onSample(68, Date.now());
    expect(live.view()).toMatchObject({ status: 'live', bpm: 68 });
    live.setSession(false); // paused
    expect(radio.calls.at(-1)).toBe('disconnect');
    expect(live.view().status).toBe('waiting');
  });

  it('does nothing when off or not set up', () => {
    const off = setup({ picked: true, on: false });
    off.live.setSession(true);
    expect(off.radio.calls).toEqual([]);
    expect(off.live.view().status).toBe('off');
    const none = setup();
    none.live.setSession(true);
    expect(none.radio.calls).toEqual([]);
    expect(none.live.setOn(true).ok).toBe(false);
  });

  it('a dropped link is retried quietly (lost, then live again); silence counts as a drop', () => {
    const { live, radio } = setup({ picked: true });
    live.setSession(true);
    live.onLink(true, AIR);
    live.onSample(70, Date.now());
    live.onLink(false);
    expect(live.view().status).toBe('lost');
    expect(radio.calls.filter((c) => c.startsWith('connect'))).toHaveLength(1);
    vi.advanceTimersByTime(RETRY_MS[0]!);
    expect(radio.calls.filter((c) => c.startsWith('connect'))).toHaveLength(2);
    live.onLink(true, AIR);
    live.onSample(71, Date.now());
    expect(live.view().status).toBe('live');
    // no reading for SILENT_MS: treated as dropped
    vi.advanceTimersByTime(SILENT_MS + 10);
    expect(live.view().status).toBe('lost');
    expect(radio.calls.at(-1)).toBe('disconnect');
  });

  it('a connect that never comes up is given up and tried again', () => {
    const { live, radio } = setup({ picked: true });
    live.setSession(true);
    vi.advanceTimersByTime(CONNECT_TIMEOUT_MS + RETRY_MS[0]! + 10);
    expect(radio.calls.filter((c) => c.startsWith('connect')).length).toBe(2);
    expect(live.view().status).toBe('searching');
  });

  it('stores one value per finished minute; Google\'s minute is never overwritten; the per-second readings stay in memory', () => {
    const { live, store } = setup({ picked: true });
    const date = utcDateOf(Date.now());
    const day = store.readDay(date);
    expect(day).toBeNull();
    live.setSession(true);
    live.onLink(true, AIR);
    const t0 = Date.parse('2026-12-11T10:01:00Z');
    for (let s = 0; s < 125; s++) live.onSample(70, t0 + s * 1000);
    const stored = store.readDay(date)!;
    const i = (t0 - utcDayStart(date)) / 60_000;
    expect(stored.hr[i]).toBe(70);
    expect(stored.hr[i + 1]).toBe(70);
    expect(stored.hr[i + 2]).toBeNull(); // still running
    expect(stored.ble?.[i]).toBe(1);
    expect(live.sessionSamples()).toHaveLength(125);
    live.setSession(false); // the running minute has only 5 readings: not stored
    expect(store.readDay(date)!.hr[i + 2]).toBeNull();
    expect(live.sessionSamples()).toHaveLength(125); // F83: kept for a resume within 5 minutes
    expect(live.view().bpm).toBeNull(); // and no reading shows as current
  });

  it('never mixes into demo data', () => {
    const { live, store } = setup({ picked: true });
    store.patchState({ demo: true });
    live.setSession(true);
    live.onLink(true, AIR);
    const t0 = Date.parse('2026-12-11T10:01:00Z');
    for (let s = 0; s < 125; s++) live.onSample(70, t0 + s * 1000);
    expect(store.readDay(utcDateOf(t0))).toBeNull();
  });

  it('the guided setup: scan, choose, the first reading remembers the watch and turns it on; closing lets go', () => {
    const { live, radio, store } = setup();
    live.scan();
    expect(radio.calls).toEqual(['scan']);
    live.onDevices([AIR, { id: 'CC', name: 'Polar H10' }]);
    expect(live.foundDevices()).toHaveLength(2);
    live.choose(AIR);
    expect(radio.calls.at(-1)).toBe('connect Google Fitbit Air');
    live.onLink(true, AIR);
    live.onSample(64, Date.now());
    expect(store.readState().live).toEqual({ on: true, device: AIR });
    expect(live.view().status).toBe('live');
    live.endTest();
    expect(radio.calls.at(-1)).toBe('disconnect');
    expect(live.view().status).toBe('waiting');
  });

  it('writes one log line per change of state, never per reading', () => {
    const store = new HealthStore(mkdtempSync(join(tmpdir(), 'krnl0-live-')));
    store.patchState({ live: { on: true, device: AIR } });
    const lines: string[] = [];
    const live = new LiveHr({ store: () => store, now: () => Date.now(), setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>), emit: () => undefined, log: (l) => lines.push(l) });
    live.setRadio(new TestRadio());
    live.setSession(true);
    live.onLink(true, AIR);
    for (let i = 0; i < 5; i++) live.onSample(70, Date.now() + i * 1000);
    live.setSession(false);
    expect(lines).toEqual([
      '[health] live heart rate: searching (attempt 1), Google Fitbit Air',
      '[health] live heart rate: live, Google Fitbit Air',
      '[health] live heart rate: waiting, Google Fitbit Air',
    ]);
  });

  it('closing the setup during a scan cancels it', () => {
    const { live, radio } = setup();
    live.scan();
    live.endTest();
    expect(radio.calls).toEqual(['scan', 'disconnect']);
    expect(live.view()).toMatchObject({ status: 'off', testing: false });
  });

  it('a watch with a rotating address keeps working: the link is used, the remembered watch stays (F83)', () => {
    const { live, store } = setup({ picked: true });
    live.setSession(true);
    live.onLink(true, { id: 'DD:EE', name: AIR.name });
    expect(live.view().status).toBe('live');
    // only the setup changes the watch: another watch with the same name must never take its place
    expect(store.readState().live?.device).toEqual(AIR);
  });
});

describe('F63 the Bluetooth radio', () => {
  it('finds the remembered watch by id, else by name', () => {
    expect(matchDevice([{ id: 'X', name: 'Other' }, AIR], AIR)).toEqual(AIR);
    expect(matchDevice([{ id: 'ZZ', name: AIR.name }], AIR)).toEqual({ id: 'ZZ', name: AIR.name });
    expect(matchDevice([{ id: 'ZZ', name: 'Polar' }], AIR)).toBeNull();
  });

  it('checks what the window reports', () => {
    expect(reportOf({ kind: 'sample', bpm: 70, t: 1 })).toEqual({ kind: 'sample', bpm: 70, t: 1 });
    expect(reportOf({ kind: 'link', up: true, name: 'A' })).toEqual({ kind: 'link', up: true, name: 'A' });
    expect(reportOf({ kind: 'sample', bpm: '70' })).toBeNull();
    expect(reportOf(null)).toBeNull();
  });

  it('the page\'s radio connects, subscribes to 0x2A37 and reports readings; letting go reports nothing', async () => {
    const reports: unknown[] = [];
    const ch = new EventTarget() as EventTarget & { value?: DataView; startNotifications: () => Promise<unknown>; stopNotifications: () => Promise<unknown> };
    ch.startNotifications = vi.fn(async () => ch);
    ch.stopNotifications = vi.fn(async () => ch);
    const server = { connected: true, disconnect: vi.fn(), getPrimaryService: vi.fn(async () => ({ getCharacteristic: vi.fn(async () => ch) })) };
    const dev = Object.assign(new EventTarget(), { id: 'web-1', name: 'Google Fitbit Air', gatt: { connected: false, connect: vi.fn(async () => { dev.gatt.connected = true; return server; }), disconnect: vi.fn(() => { dev.gatt.connected = false; dev.dispatchEvent(new Event('gattserverdisconnected')); }) } });
    const bt = { requestDevice: vi.fn(async () => dev) };
    const radio = makeWebBluetoothRadio((m) => reports.push(m), bt);
    await radio.connect('Google Fitbit Air');
    expect(bt.requestDevice).toHaveBeenCalledWith({ filters: [{ services: ['heart_rate'] }] });
    expect(server.getPrimaryService).toHaveBeenCalledWith('heart_rate');
    expect(reports).toContainEqual({ kind: 'link', up: true, name: 'Google Fitbit Air' });
    ch.value = new DataView(Uint8Array.from([0x00, 77]).buffer);
    ch.dispatchEvent(new Event('characteristicvaluechanged'));
    expect(reports.at(-1)).toMatchObject({ kind: 'sample', bpm: 77 });
    // the link drops by itself: reported
    dev.dispatchEvent(new Event('gattserverdisconnected'));
    expect(reports.at(-1)).toMatchObject({ kind: 'link', up: false });
    // the held watch reconnects without the chooser
    await radio.connect('Google Fitbit Air');
    expect(bt.requestDevice).toHaveBeenCalledTimes(1);
    const n = reports.length;
    radio.disconnect();
    expect(reports.length).toBe(n);
  });

  it('a watch that never answers is dropped: the next attempt looks for it again (its address may have changed)', async () => {
    const reports: unknown[] = [];
    let hang = false;
    let late: ((s: unknown) => void) | null = null;
    const ch = Object.assign(new EventTarget(), { startNotifications: vi.fn(async () => ch), stopNotifications: vi.fn(async () => ch) });
    const server = { connected: true, disconnect: vi.fn(), getPrimaryService: vi.fn(async () => ({ getCharacteristic: vi.fn(async () => ch) })) };
    // as in Chromium 124: gatt.disconnect() cannot end a pending connect; it finishes when the watch answers
    const dev = Object.assign(new EventTarget(), { id: 'web-1', name: 'Google Fitbit Air', gatt: { connected: false, connect: vi.fn(() => (hang ? new Promise<typeof server>((r) => { late = r as (s: unknown) => void; }) : Promise.resolve(server))), disconnect: vi.fn() } });
    const bt = { requestDevice: vi.fn(async () => dev) };
    const radio = makeWebBluetoothRadio((m) => reports.push(m), bt);
    await radio.connect('Google Fitbit Air');
    radio.disconnect(); // a pause: the watch is kept for the next session
    hang = true;
    void radio.connect('Google Fitbit Air'); // the held watch does not answer
    expect(bt.requestDevice).toHaveBeenCalledTimes(1);
    radio.disconnect(); // the controller gives up after 30 s
    expect(dev.gatt.disconnect).toHaveBeenCalled(); // asked to end it (Chromium may not)
    hang = false;
    const next = radio.connect('Google Fitbit Air');
    await Promise.resolve(); await Promise.resolve();
    expect(bt.requestDevice).toHaveBeenCalledTimes(2); // looked up again
    expect(dev.gatt.connect).toHaveBeenCalledTimes(2); // and waits on the pending connect instead of stacking another
    late!(server); // the watch answers
    await next;
    expect(reports.at(-1)).toEqual({ kind: 'link', up: true, name: 'Google Fitbit Air' });
  });
});
