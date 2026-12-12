// health-server-sync F13: `krnl sync status` says what of health is on the server.
import { describe, expect, it } from 'vitest';
import { syncStatus } from '../../../src/sys/commands/sync';
import type { SyncPort, SyncInfo } from '../../../src/shared/sync/port';

const info: SyncInfo = { configured: true, origin: 'https://home:8443', fingerprint: null, deviceName: 'Laptop', state: 'synced', lastSyncedAt: Date.now(), clockOffsetMs: 0, readOnly: [], message: null };
const port = (h?: { stored: number; waiting: number; serverOld?: boolean }): SyncPort => ({ info: () => info, ...(h ? { healthSync: () => h } : {}) } as unknown as SyncPort);

describe('krnl sync status: health (F13)', () => {
  it('says how much is on the server, or what waits', () => {
    expect(syncStatus(port({ stored: 40, waiting: 0 }), false).message).toContain('health: 40 days, nights and coach months on the server');
    expect(syncStatus(port({ stored: 38, waiting: 2 }), false).message).toContain('health: 2 changes waiting to be sent (38 on the server)');
  });
  it('says when the server is too old to keep health (F12)', () => {
    expect(syncStatus(port({ stored: 0, waiting: 12, serverOld: true }), false).message).toContain('health: stays on this computer');
  });
  it('says nothing without health data, or on an app without it', () => {
    expect(syncStatus(port({ stored: 0, waiting: 0 }), false).message).not.toContain('health');
    expect(syncStatus(port(), false).message).not.toContain('health');
  });
});
