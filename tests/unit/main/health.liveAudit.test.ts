/**
 * Live heart-rate audit (2026-12-12), kept as tests: the controller with a
 * manual clock and an in-memory store (health-biometrics F83).
 */
import { describe, it, expect } from 'vitest';
import { LiveHr, RESUME_KEEP_MS } from '../../../src/main/health/liveHr';
import { BleRadio, NAME_SETTLE_MS, matchDevice } from '../../../src/main/health/bleRadio';
import type { HealthStore } from '../../../src/main/health/store';
import type { LiveDevice } from '../../../src/shared/health/liveHr';
import type { Radio, RadioEvents } from '../../../src/main/health/liveHr';
import type { HealthState, MinuteDay } from '../../../src/shared/health/types';
import { vi } from 'vitest';

let now = Date.UTC(2026, 11, 12, 9, 0, 0);
interface T { at: number; fn: () => void; id: number }
let timers: T[] = []; let tid = 0;
const setTimer = (fn: () => void, ms: number): number => { const t = { at: now + ms, fn, id: ++tid }; timers.push(t); return t.id; };
const clearTimer = (h: unknown): void => { timers = timers.filter((t) => t.id !== h); };

function mkStore(): { store: HealthStore; days: Map<string, MinuteDay>; reads: () => number } {
  let state: HealthState = { v: 1, connected: false };
  const days = new Map<string, MinuteDay>();
  let reads = 0;
  const store = {
    readState: () => { reads++; return JSON.parse(JSON.stringify(state)) as HealthState; },
    patchState: (p: Partial<HealthState>) => { state = { ...state, ...p }; return state; },
    readDay: (d: string) => days.get(d) ?? null,
    writeDay: (d: MinuteDay) => { days.set(d.date, d); },
  } as unknown as HealthStore;
  return { store, days, reads: () => reads };
}
function setup(): { live: LiveHr; store: HealthStore; days: Map<string, MinuteDay>; reads: () => number; radio: string[] } {
  timers = [];
  const s = mkStore();
  const radio: string[] = [];
  const live = new LiveHr({ store: () => s.store, now: () => now, setTimer, clearTimer, emit: () => undefined });
  live.setRadio({ fake: true, scan: () => radio.push('scan'), connect: (d: LiveDevice) => radio.push(`connect ${d.id}`), disconnect: () => radio.push('disconnect') } as unknown as Radio);
  return { live, ...s, radio };
}
const W1 = { id: 'AA', name: 'Fitbit Air' };
const tick = (live: LiveHr, n: number, bpm: number): void => { for (let i = 0; i < n; i++) { now += 1000; live.onSample(bpm, now); } };

describe('F83 a session survives a reload or a short pause', () => {
  it('stopping and starting again within 5 minutes keeps the readings; later it starts fresh', () => {
    const { live, store } = setup();
    store.patchState({ live: { on: true, device: W1 } });
    live.setSession(true); live.onLink(true, W1);
    tick(live, 300, 80);
    live.setSession(false); live.setSession(true);
    expect(live.sessionSamples()).toHaveLength(300);
    live.setSession(false); now += RESUME_KEEP_MS + 1000; live.setSession(true);
    expect(live.sessionSamples()).toHaveLength(0);
  });
});

describe('F83 an old reading never passes for a new one', () => {
  it('the reading is cleared when the session ends and when the setup scans or chooses', () => {
    const { live, store } = setup();
    store.patchState({ live: { on: true, device: W1 } });
    live.setSession(true); live.onLink(true, W1);
    tick(live, 30, 91);
    live.setSession(false);
    expect(live.view().bpm).toBeNull();
    now += 3_600_000;
    live.scan(); live.choose({ id: 'BB', name: 'Other' }); live.onLink(true, { id: 'BB', name: 'Other' });
    expect(live.view().bpm).toBeNull();
    expect(store.readState().live?.device?.id).toBe('AA'); // not remembered before a reading
    tick(live, 1, 70);
    expect(store.readState().live?.device?.id).toBe('BB');
    live.endTest();
  });
});

describe('F83 the setup during a session', () => {
  it('listing watches keeps the session\'s link', () => {
    const { live, store, radio } = setup();
    store.patchState({ live: { on: true, device: W1 } });
    live.setSession(true); live.onLink(true, W1);
    tick(live, 20, 80);
    radio.length = 0;
    live.scan();
    expect(radio).toEqual(['scan']);
    expect(live.view().status).toBe('live');
    live.endTest();
  });
});

describe('F83 two watches with the same name', () => {
  it('a name shared by two nearby watches matches neither; the exact id always wins', () => {
    const mine = { id: 'old-rotated', name: 'Fitbit Air' };
    expect(matchDevice([{ id: 'roommate', name: 'Fitbit Air' }, { id: 'mine-new', name: 'Fitbit Air' }], mine)).toBeNull();
    expect(matchDevice([{ id: 'roommate', name: 'Fitbit Air' }, { id: 'old-rotated', name: 'Fitbit Air' }], mine)?.id).toBe('old-rotated');
    expect(matchDevice([{ id: 'mine-new', name: 'Fitbit Air' }], mine)?.id).toBe('mine-new');
  });

  it('a link never changes the remembered watch', () => {
    const { live, store } = setup();
    store.patchState({ live: { on: true, device: { id: 'old-rotated', name: 'Fitbit Air' } } });
    live.setSession(true);
    live.onLink(true, { id: 'roommate', name: 'Fitbit Air' });
    expect(store.readState().live?.device?.id).toBe('old-rotated');
  });

  it('the radio waits, then answers no watch when two share the name', () => {
    vi.useFakeTimers();
    try {
      const handlers: Record<string, (...a: unknown[]) => void> = {};
      const wc = { isDestroyed: () => false, on: (n: string, f: (...a: unknown[]) => void) => { handlers[n] = f; }, session: { setBluetoothPairingHandler: () => undefined }, executeJavaScript: () => Promise.resolve() };
      const ev: RadioEvents = { onDevices: () => undefined, onLink: () => undefined, onSample: () => undefined };
      const ble = new BleRadio(ev, () => wc as never);
      ble.connect({ id: 'old', name: 'Fitbit Air' });
      const answers: string[] = [];
      handlers['select-bluetooth-device']!({ preventDefault: () => undefined }, [{ deviceId: 'roommate', deviceName: 'Fitbit Air' }], (id: string) => answers.push(id));
      handlers['select-bluetooth-device']!({ preventDefault: () => undefined }, [{ deviceId: 'roommate', deviceName: 'Fitbit Air' }, { deviceId: 'mine', deviceName: 'Fitbit Air' }], (id: string) => answers.push(id));
      expect(answers).toEqual([]);
      vi.advanceTimersByTime(NAME_SETTLE_MS + 10);
      expect(answers).toEqual(['']);
    } finally { vi.useRealTimers(); }
  });
});

describe('F83 a pause inside a minute', () => {
  it('readings on both sides are added, never overwritten (30 + 15 = 45, mean 80)', () => {
    const { live, store, days } = setup();
    store.patchState({ live: { on: true, device: W1 } });
    now = Date.UTC(2026, 11, 12, 11, 0, 0);
    live.setSession(true); live.onLink(true, W1);
    tick(live, 30, 60);
    live.setSession(false); live.setSession(true); live.onLink(true, W1);
    tick(live, 15, 120);
    now = Date.UTC(2026, 11, 12, 11, 1, 1); live.onSample(100, now);
    const d = days.get('2026-12-12')!;
    expect(d.hrN[660]).toBe(45);
    expect(d.hr[660]).toBe(80);
  });

  it('6 + 6 readings across a pause make a stored minute', () => {
    const { live, store, days } = setup();
    store.patchState({ live: { on: true, device: W1 } });
    now = Date.UTC(2026, 11, 12, 10, 0, 0);
    live.setSession(true); live.onLink(true, W1);
    tick(live, 6, 100);
    live.setSession(false); live.setSession(true); live.onLink(true, W1);
    tick(live, 6, 100);
    now = Date.UTC(2026, 11, 12, 10, 1, 1); live.onSample(100, now);
    expect(days.get('2026-12-12')?.hr[600]).toBe(100);
  });
});

describe('F83 the settings are not read from disk per reading', () => {
  it('a hundred readings read the state about once', () => {
    const { live, store, reads } = setup();
    store.patchState({ live: { on: true, device: W1 } });
    live.setSession(true); live.onLink(true, W1);
    const r0 = reads();
    tick(live, 100, 80);
    expect(reads() - r0).toBeLessThanOrEqual(2);
  });
});
