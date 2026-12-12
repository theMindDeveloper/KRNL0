// Decision 77, health-server-sync F2–F9: health and coach documents through the
// owner's server, local first. In-memory devices and server (fakes.ts).
import { afterEach, describe, expect, it } from 'vitest';
import { SyncEngine } from '../../../../src/shared/sync/engine';
import { DocUnreadableError, SyncError, type DataAgreed, type DataHost, type Json } from '../../../../src/shared/sync/types';
import { HEALTH_FORGOTTEN, healthDayDoc } from '../../../../src/shared/health/mirror';
import { MINUTES_PER_DAY, type MinuteDay } from '../../../../src/shared/health/types';
import { FakeServer, FakeTransport, MemoryHost, MemoryStore } from './fakes';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** A device's health folder in memory: each file has a write time. */
class MemoryData implements DataHost {
  files = new Map<string, { body: Json; at: number }>();
  demo = false;
  writes: string[] = [];
  unreadable = new Set<string>();
  constructor(private readonly clock: () => number) {}
  put(name: string, body: Json, at = this.clock()): void { this.files.set(name, { body: clone(body), at }); }
  list() { return this.demo ? [] : [...this.files.keys()]; }
  version(name: string) { const f = this.files.get(name); return f ? `${f.at}:${JSON.stringify(f.body).length}` : null; }
  read(name: string) {
    if (this.unreadable.has(name)) throw new DocUnreadableError(name, 'damaged');
    const f = this.files.get(name);
    return f ? clone(f.body) : null;
  }
  write(name: string, body: Json) { this.files.set(name, { body: clone(body), at: this.clock() }); this.writes.push(name); }
  remove(name: string) { this.files.delete(name); }
  forgottenAt() { const f = this.files.get(HEALTH_FORGOTTEN); return f ? String((f.body as { at: string }).at) : null; }
  dropBefore(at: string) {
    const limit = Date.parse(at);
    const out: string[] = [];
    for (const [name, f] of this.files) if (name.startsWith('health:day:') && f.at < limit) { this.files.delete(name); out.push(name); }
    return out;
  }
  paused() { return this.demo; }
}

class DataStore extends MemoryStore {
  agreed = new Map<string, DataAgreed>();
  dataAgreed(name: string) { const a = this.agreed.get(name); return a ? { ...a } : null; }
  setDataAgreed(name: string, a: DataAgreed | null) { if (a) this.agreed.set(name, { ...a }); else this.agreed.delete(name); }
}

let now = Date.parse('2026-12-12T10:00:00Z');
const clock = (): number => (now += 1000);

interface Dev { data: MemoryData; store: DataStore; transport: FakeTransport; engine: SyncEngine; host: MemoryHost }
const devices: Dev[] = [];
function device(server: FakeServer): Dev {
  const host = new MemoryHost();
  const data = new MemoryData(clock);
  host.data = data;
  const store = new DataStore();
  const transport = new FakeTransport(server);
  const engine = new SyncEngine({ transport, host, store, debounceMs: 5, dataDebounceMs: 5 });
  const d = { data, store, transport, engine, host };
  devices.push(d);
  return d;
}
afterEach(() => { for (const d of devices) d.engine.stop(); devices.length = 0; });

async function settle(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await tick(15);
    await Promise.all(devices.map((d) => d.engine.idle()));
  }
}

function day(date: string, minutes: Record<number, { hr: number; n?: number; ble?: boolean }>): MinuteDay {
  const n = (): Array<number | null> => new Array<number | null>(MINUTES_PER_DAY).fill(null);
  const d: MinuteDay = { v: 1, date, hr: n(), hrMin: n(), hrMax: n(), hrN: n(), steps: n(), hrv: n() };
  for (const [i, m] of Object.entries(minutes)) {
    const k = Number(i);
    d.hr[k] = m.hr; d.hrMin[k] = m.hr; d.hrMax[k] = m.hr; d.hrN[k] = m.n ?? 1;
    if (m.ble) { d.ble = d.ble ?? n(); d.ble[k] = 1; }
  }
  return d;
}
const hrAt = (body: Json | null | undefined, i: number): number | null => ((body as MinuteDay | null)?.hr[i] ?? null);

describe('health through the server (Decision 77)', () => {
  it('F2 F5 two laptops end with the same day; Google beats Bluetooth', async () => {
    const server = new FakeServer();
    const a = device(server);
    const b = device(server);
    const D = healthDayDoc('2026-12-12');
    a.data.put(D, day('2026-12-12', { 50: { hr: 80, n: 3 }, 60: { hr: 70, n: 2 } }));
    b.data.put(D, day('2026-12-12', { 50: { hr: 95, n: 40, ble: true }, 100: { hr: 90, n: 30, ble: true } }));
    a.engine.start();
    b.engine.start();
    await settle();
    for (const d of [a, b]) {
      const body = d.data.read(D);
      expect(hrAt(body, 50)).toBe(80);
      expect(hrAt(body, 60)).toBe(70);
      expect(hrAt(body, 100)).toBe(90);
    }
    expect(JSON.stringify(server.docs.get(D)?.body)).toBe(JSON.stringify(a.data.read(D)));
  });

  it('F3 F4 offline: minutes written while offline arrive later, without errors', async () => {
    const server = new FakeServer();
    const a = device(server);
    const b = device(server);
    a.transport.online = false;
    a.engine.start();
    b.engine.start();
    await settle();
    const D = healthDayDoc('2026-12-12');
    a.data.put(D, day('2026-12-12', { 600: { hr: 72 } }));
    a.engine.changed(D);
    await settle();
    expect(server.docs.has(D)).toBe(false);
    expect(['offline', 'connecting']).toContain(a.engine.getStatus().state);
    a.transport.setOnline(true);
    await settle();
    expect(hrAt(server.docs.get(D)?.body, 600)).toBe(72);
    expect(hrAt(b.data.read(D), 600)).toBe(72);
  });

  it('F4 the connection drops right after the server took a day: sent again, stored once, the same', async () => {
    const server = new FakeServer();
    const a = device(server);
    a.engine.start();
    await settle();
    const D = healthDayDoc('2026-12-12');
    const put = a.transport.putDoc.bind(a.transport);
    let cut = true;
    a.transport.putDoc = async (name, baseRev, body, opts) => {
      const r = await put(name, baseRev, body, opts);
      if (cut && name === D) { cut = false; a.transport.setOnline(false); throw new SyncError('network', 'connection lost'); }
      return r;
    };
    a.data.put(D, day('2026-12-12', { 10: { hr: 66 } }));
    a.engine.changed(D);
    await settle();
    expect(server.docs.get(D)?.rev).toBe(1);
    a.transport.setOnline(true);
    await settle();
    expect(server.docs.get(D)?.rev).toBe(1); // the same content: nothing new written
    expect(a.store.dataAgreed(D)?.rev).toBe(1);
    expect(hrAt(a.data.read(D), 10)).toBe(66);
  });

  it('F5 a laptop with nothing catches up, newest day first; boards still sync', async () => {
    const server = new FakeServer();
    const a = device(server);
    for (let i = 1; i <= 30; i++) a.data.put(healthDayDoc(`2026-11-${String(i).padStart(2, '0')}`), day(`2026-11-${String(i).padStart(2, '0')}`, { 0: { hr: 60 + (i % 5) } }));
    a.engine.start();
    await settle();
    const b = device(server);
    const order: string[] = [];
    const write = b.data.write.bind(b.data);
    b.data.write = (name, body) => { order.push(name); write(name, body); };
    b.host.docs.set('boards', { activeId: 'b1', boards: [{ id: 'b1', name: 'Home' }] });
    b.engine.start();
    await settle();
    expect(b.data.list().length).toBe(30);
    expect(order[0]).toBe(healthDayDoc('2026-11-30'));
    expect(order[order.length - 1]).toBe(healthDayDoc('2026-11-01'));
    expect(server.docs.has('boards')).toBe(true);
  });

  it('F9 forget on one laptop: the server and the other laptop lose the days; the marker stays', async () => {
    const server = new FakeServer();
    const a = device(server);
    const b = device(server);
    const D1 = healthDayDoc('2026-12-10');
    const D2 = healthDayDoc('2026-12-11');
    a.data.put(D1, day('2026-12-10', { 1: { hr: 61 } }));
    b.data.put(D2, day('2026-12-11', { 2: { hr: 62 } }));
    a.engine.start();
    b.engine.start();
    await settle();
    expect(a.data.list().sort()).toEqual([D1, D2]);
    // a forgets: its files go, the marker is written, sync is told
    a.data.files.clear();
    a.data.put(HEALTH_FORGOTTEN, { v: 1, at: new Date(clock()).toISOString() });
    a.engine.changed(HEALTH_FORGOTTEN);
    await settle();
    expect(server.docs.get(D1)?.deleted).toBe(true);
    expect(server.docs.get(D2)?.deleted).toBe(true);
    expect(server.docs.get(HEALTH_FORGOTTEN)?.deleted).toBe(false);
    expect(b.data.list()).toEqual([HEALTH_FORGOTTEN]);
    expect(a.data.list()).toEqual([HEALTH_FORGOTTEN]);
  });

  it('F9 a laptop offline during the forget drops what it had, sends only what came after', async () => {
    const server = new FakeServer();
    const a = device(server);
    const b = device(server);
    const old = healthDayDoc('2026-12-10');
    b.data.put(old, day('2026-12-10', { 1: { hr: 61 } }));
    a.engine.start();
    b.engine.start();
    await settle();
    b.transport.setOnline(false);
    a.data.files.clear();
    a.data.put(HEALTH_FORGOTTEN, { v: 1, at: new Date(clock()).toISOString() });
    a.engine.changed(HEALTH_FORGOTTEN);
    await settle();
    // b, offline, keeps working: a session after the forget
    const fresh = healthDayDoc('2026-12-12');
    b.data.put(fresh, day('2026-12-12', { 700: { hr: 77, ble: true } }));
    b.engine.changed(fresh);
    await settle();
    b.transport.setOnline(true);
    await settle();
    expect(b.data.list().sort()).toEqual([HEALTH_FORGOTTEN, fresh].sort());
    expect(server.docs.get(old)?.deleted).toBe(true);
    expect(hrAt(server.docs.get(fresh)?.body, 700)).toBe(77);
    expect(hrAt(a.data.read(fresh), 700)).toBe(77);
  });

  it('F9 a forget made while the server was down purges when it is back', async () => {
    const server = new FakeServer();
    const a = device(server);
    const D = healthDayDoc('2026-12-10');
    a.data.put(D, day('2026-12-10', { 1: { hr: 61 } }));
    a.engine.start();
    await settle();
    a.transport.setOnline(false);
    a.data.files.clear();
    a.data.put(HEALTH_FORGOTTEN, { v: 1, at: new Date(clock()).toISOString() });
    a.engine.forgetHealth();
    await settle();
    expect(server.docs.get(D)?.deleted).toBe(false);
    a.transport.setOnline(true);
    await settle();
    expect(server.docs.get(D)?.deleted).toBe(true);
    expect(a.data.list()).toEqual([HEALTH_FORGOTTEN]);
  });

  it('a file lost here (not forgotten) comes back from the server', async () => {
    const server = new FakeServer();
    const a = device(server);
    const D = healthDayDoc('2026-12-10');
    a.data.put(D, day('2026-12-10', { 5: { hr: 65 } }));
    a.engine.start();
    await settle();
    a.data.files.delete(D);
    a.engine.scanData();
    a.transport.setOnline(false);
    a.transport.setOnline(true);
    await settle();
    expect(hrAt(a.data.read(D), 5)).toBe(65);
    expect(server.docs.get(D)?.deleted).toBe(false);
  });

  it('a delete with no forget (an older app, a mistake) never removes data here: it goes back up', async () => {
    const server = new FakeServer();
    const a = device(server);
    const D = healthDayDoc('2026-12-10');
    a.data.put(D, day('2026-12-10', { 5: { hr: 65 } }));
    a.engine.start();
    await settle();
    expect(server.del(D, 1, 'old-app').ok).toBe(true);
    await settle();
    expect(hrAt(a.data.read(D), 5)).toBe(65);
    expect(server.docs.get(D)?.deleted).toBe(false);
    expect(hrAt(server.docs.get(D)?.body, 5)).toBe(65);
  });

  it('F12 a server that does not keep health gets none of it; boards still sync', async () => {
    const server = new FakeServer();
    server.features = [];
    const a = device(server);
    const D = healthDayDoc('2026-12-10');
    a.data.put(D, day('2026-12-10', { 5: { hr: 65 } }));
    a.host.docs.set('boards', { activeId: 'b1', boards: [{ id: 'b1', name: 'Home' }] });
    a.engine.start();
    await settle();
    a.data.put(D, day('2026-12-10', { 6: { hr: 66 } }));
    a.engine.changed(D);
    a.engine.scanData();
    await settle();
    expect(server.docs.has(D)).toBe(false);
    expect(server.docs.has('boards')).toBe(true);
    expect(a.engine.serverKeepsData()).toBe(false);
  });

  it('demo data never travels, and the server copy is left alone', async () => {
    const server = new FakeServer();
    const a = device(server);
    const D = healthDayDoc('2026-12-10');
    a.data.put(D, day('2026-12-10', { 5: { hr: 65 } }));
    a.engine.start();
    await settle();
    a.data.demo = true;
    a.data.files.clear();
    a.data.put(D, { ...day('2026-12-10', { 5: { hr: 99 } }), demo: true });
    a.engine.changed(D);
    a.engine.scanData();
    await settle();
    expect(hrAt(server.docs.get(D)?.body, 5)).toBe(65);
  });

  it('a damaged local file is left alone, never sent, and the rest keeps going', async () => {
    const server = new FakeServer();
    const a = device(server);
    // The damaged day sorts first (newest), so the pass must go on past it.
    const bad = healthDayDoc('2026-12-11');
    const good = healthDayDoc('2026-12-10');
    a.data.put(bad, day('2026-12-11', { 5: { hr: 65 } }));
    a.data.put(good, day('2026-12-10', { 6: { hr: 66 } }));
    a.data.unreadable.add(bad);
    a.engine.start();
    await settle();
    expect(server.docs.has(bad)).toBe(false);
    expect(hrAt(server.docs.get(good)?.body, 6)).toBe(66);
  });

  it('a running session: the same day written every minute on two laptops converges', async () => {
    const server = new FakeServer();
    const a = device(server);
    const b = device(server);
    a.engine.start();
    b.engine.start();
    const D = healthDayDoc('2026-12-12');
    for (let m = 0; m < 10; m++) {
      const mine = (a.data.read(D) as MinuteDay | null) ?? day('2026-12-12', {});
      mine.hr[600 + m] = 70 + m; mine.hrN[600 + m] = 30; mine.ble = mine.ble ?? new Array<number | null>(MINUTES_PER_DAY).fill(null); mine.ble[600 + m] = 1;
      a.data.put(D, mine);
      a.engine.changed(D);
      const theirs = (b.data.read(D) as MinuteDay | null) ?? day('2026-12-12', {});
      theirs.hr[300 + m] = 60; theirs.hrN[300 + m] = 2;
      b.data.put(D, theirs);
      b.engine.changed(D);
      await tick(8);
    }
    await settle(12);
    const sa = JSON.stringify(a.data.read(D));
    expect(sa).toBe(JSON.stringify(b.data.read(D)));
    expect(sa).toBe(JSON.stringify(server.docs.get(D)?.body));
    for (let m = 0; m < 10; m++) { expect(hrAt(a.data.read(D), 600 + m)).toBe(70 + m); expect(hrAt(a.data.read(D), 300 + m)).toBe(60); }
  });
});
