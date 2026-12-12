// health-server-sync F1, F9, F11: the desktop's health and coach files as sync documents.
import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { DesktopDataHost } from '../../../src/main/sync/dataHost';
import { HealthStore } from '../../../src/main/health/store';
import { CoachStore } from '../../../src/main/coach/store';
import { MINUTES_PER_DAY } from '../../../src/shared/health/types';

function folder(): { dir: string; host: DesktopDataHost; health: HealthStore; notified: () => number } {
  const dir = mkdtempSync(join(tmpdir(), 'krnl0-datahost-'));
  mkdirSync(join(dir, 'boards', 'b2'), { recursive: true });
  let n = 0;
  const host = new DesktopDataHost({ boardDir: dir, boardIds: () => ['b1', 'b2'], boardDirOf: (id) => (id === 'b1' ? dir : join(dir, 'boards', id)), notifyChanged: () => { n++; } });
  return { dir, host, health: new HealthStore(join(dir, 'health')), notified: () => n };
}
const blank = (): Array<number | null> => new Array<number | null>(MINUTES_PER_DAY).fill(null);

describe('DesktopDataHost', () => {
  it('names files as documents, and paths back to them', () => {
    const { dir, host, health } = folder();
    health.writeDay({ v: 1, date: '2026-12-12', hr: blank(), hrMin: blank(), hrMax: blank(), hrN: blank(), steps: blank(), hrv: blank() });
    health.mergeDaily({ '2026-12-12': { restingHr: 58 } });
    new CoachStore(join(dir, 'coach')).append([{ type: 'coach', on: true }], Date.parse('2026-11-30T10:00:00Z'));
    new CoachStore(join(dir, 'boards', 'b2', 'coach')).append([{ type: 'coach', on: false }], Date.parse('2026-12-01T10:00:00Z'));
    expect(host.list().sort()).toEqual(['coach:b1:log:2026-11', 'coach:b2:log:2026-12', 'health:daily', 'health:day:2026-12-12']);
    expect(host.docsForPath(join(dir, 'health', 'minutes', '2026-12-12.json'))).toEqual(['health:day:2026-12-12']);
    expect(host.docsForPath(join(dir, 'health', 'live.json'))).toEqual([]);
    expect(host.docsForPath(join(dir, 'boards', 'b2', 'coach', 'log.jsonl'))).toEqual(['coach:b2:log:2026-12']);
  });

  it('the status carries the watch and the sync time only (F1); an incoming one patches just those', () => {
    const { host, health } = folder();
    health.writeState({ v: 1, connected: true, account: 'me@example.com', healthUserId: 'u1', lastSyncError: 'x', assistant: 'allowed', lastSyncAt: '2026-12-12T09:00:00Z', devices: [{ id: 'd', model: 'Fitbit Air', battery: 70 }], minutesThrough: '2026-12-11' });
    expect(host.read('health:status')).toEqual({ v: 1, lastSyncAt: '2026-12-12T09:00:00Z', devices: [{ id: 'd', model: 'Fitbit Air', battery: 70 }] });
    host.write('health:status', { v: 1, lastSyncAt: '2026-12-12T10:00:00Z', devices: [{ id: 'd', model: 'Fitbit Air', battery: 65 }], account: 'other@example.com' });
    const st = health.readState();
    expect(st.account).toBe('me@example.com');
    expect(st.minutesThrough).toBe('2026-12-11');
    expect(st.assistant).toBe('allowed');
    expect(st.devices?.[0]?.battery).toBe(65);
  });

  it('a coach month written from the server keeps the other months and unknown events', () => {
    const { dir, host } = folder();
    new CoachStore(join(dir, 'coach')).append([{ type: 'coach', on: true }], Date.parse('2026-11-30T10:00:00Z'));
    host.write('coach:b1:log:2026-12', { v: 1, events: [{ v: 1, id: 'x', at: '2026-12-02T00:00:00.000Z', type: 'fromANewerApp', n: 1 }] });
    const lines = readFileSync(join(dir, 'coach', 'log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { type: string });
    expect(lines.map((l) => l.type)).toEqual(['coach', 'fromANewerApp']);
    expect(host.version('coach:b1:log:2026-12')).not.toBeNull();
  });

  it('demo data pauses everything (F1); a forget elsewhere drops older files (F9)', async () => {
    const { host, health, notified } = folder();
    health.writeDay({ v: 1, date: '2026-12-10', hr: blank(), hrMin: blank(), hrMax: blank(), hrN: blank(), steps: blank(), hrv: blank() });
    health.patchState({ demo: true });
    expect(host.paused()).toBe(true);
    expect(host.list()).toEqual([]);
    health.patchState({ demo: false });
    await new Promise((r) => setTimeout(r, 20));
    const at = new Date().toISOString();
    expect(host.dropBefore(at)).toEqual(['health:day:2026-12-10']);
    expect(health.listDays()).toEqual([]);
    await new Promise((r) => setTimeout(r, 300));
    expect(notified()).toBeGreaterThan(0);
  });

  it('an owner forget leaves the marker; demo or another account forget only here', () => {
    const { host, health } = folder();
    health.forget();
    expect(host.forgottenAt()).toBeNull();
    health.forget({ byOwner: true, at: Date.parse('2026-12-12T11:00:00Z') });
    expect(host.forgottenAt()).toBe('2026-12-12T11:00:00.000Z');
    health.forget();
    expect(host.forgottenAt()).toBe('2026-12-12T11:00:00.000Z');
  });

  it('a damaged day is unreadable, never sent as empty', () => {
    const { dir, host } = folder();
    mkdirSync(join(dir, 'health', 'minutes'), { recursive: true });
    writeFileSync(join(dir, 'health', 'minutes', '2026-12-10.json'), '{"v":1,"date":"2026-12-10","hr":[');
    expect(() => host.read('health:day:2026-12-10')).toThrow(/damaged/);
  });
});
