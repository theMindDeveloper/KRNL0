/** health-biometrics F68 — `krnl health live` (hard rule 8): on, off, status (the newest bpm), pick. */
import { describe, it, expect, vi } from 'vitest';
import { mkdtempSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { SysFacade } from '../../../src/sys/SysFacade';
import { HealthStore } from '../../../src/main/health/store';
import type { HealthPort, LiveOp } from '../../../src/shared/health/port';
import { OFF_VIEW } from '../../../src/shared/health/liveHr';

vi.mock('electron', () => ({
  app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), getPath: vi.fn(() => tmpdir()), on: vi.fn() },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

function board() {
  const dir = mkdtempSync(join(tmpdir(), 'krnl0-hlive-'));
  const boardPath = join(dir, 'board.json');
  writeFileSync(boardPath, '{"nodes":[],"edges":[]}');
  return { dir, boardPath };
}

function port(calls: Array<[LiveOp, string | undefined]>): HealthPort {
  return {
    connect: async () => ({ ok: true, message: '' }), useOwnClient: async () => ({ ok: true, message: '' }),
    clients: () => ({ shared: true, own: null }), sync: async () => ({ ok: true, message: '' }),
    disconnect: async () => ({ ok: true, message: '' }), probe: async () => ({ ok: true, message: '' }),
    requestAssistantConsent: () => {},
    live: async (op, arg) => {
      calls.push([op, arg]);
      const v = { ...OFF_VIEW, on: true, device: { id: 'a', name: 'Google Fitbit Air' }, status: 'live' as const, bpm: 72, at: Date.now() };
      return { ok: true, message: `live heart rate: on · Google Fitbit Air · live · 72 bpm (0 s ago)`, data: v };
    },
  };
}

describe('krnl health live', () => {
  it('with the app closed: status reads the setting and says nothing is read; on/off need the app', async () => {
    const { dir, boardPath } = board();
    new HealthStore(join(dir, 'health')).patchState({ live: { on: true, device: { id: 'a', name: 'Google Fitbit Air' } } });
    const sys = new SysFacade({ boardPath, hasOpenRenderer: () => false });
    const s = await sys.run(['health', 'live']);
    expect(s.ok).toBe(true);
    expect(s.message).toMatch(/live heart rate: on · Google Fitbit Air/);
    expect(s.message).toMatch(/KRNL0 is not running/);
    const j = await sys.run(['health', 'live', 'status', '--json']);
    // F83: a krnl.read/1 envelope
    expect(JSON.parse(j.message)).toMatchObject({ schema: 'krnl.read/1', data: { on: true, appOpen: false } });
    const on = await sys.run(['health', 'live', 'on']);
    expect(on.ok).toBe(false);
    expect(on.message).toMatch(/KRNL0 app/);
  });

  it('through the running app: status with the newest bpm, on, off, pick NAME; a wrong word says how', async () => {
    const { boardPath } = board();
    const calls: Array<[LiveOp, string | undefined]> = [];
    const sys = new SysFacade({ boardPath, hasOpenRenderer: () => false, health: port(calls) });
    expect((await sys.run(['health', 'live'])).message).toMatch(/72 bpm/);
    const j = JSON.parse((await sys.run(['health', 'live', '--json'])).message) as { schema: string; data: { bpm: number; appOpen: boolean } };
    expect(j).toMatchObject({ schema: 'krnl.read/1', data: { bpm: 72, appOpen: true } });
    await sys.run(['health', 'live', 'off']);
    await sys.run(['health', 'live', 'on']);
    await sys.run(['health', 'live', 'pick', 'Fitbit', 'Air']);
    expect(calls).toEqual([['status', undefined], ['status', undefined], ['off', undefined], ['on', undefined], ['pick', 'Fitbit Air']]);
    const bad = await sys.run(['health', 'live', 'loud']);
    expect(bad.ok).toBe(false);
    expect(bad.message).toMatch(/status\|on\|off\|pick/);
    expect((await sys.run(['health', 'help'])).message).toMatch(/live \[status\|on\|off\]/);
  });

  it('F17: the newest bpm is health data, so an assistant needs the user\'s OK; switching it is not a read', async () => {
    const { boardPath } = board();
    const calls: Array<[LiveOp, string | undefined]> = [];
    const ai = new SysFacade({ boardPath, hasOpenRenderer: () => false, health: port(calls), byAssistant: true });
    const r = await ai.run(['health', 'live', 'status']);
    expect(r.ok).toBe(false);
    expect((r.data as { exitCode: number }).exitCode).toBe(3);
    expect((await ai.run(['health', 'live', 'off'])).ok).toBe(true);
    expect(calls).toEqual([['off', undefined]]);
  });
});
