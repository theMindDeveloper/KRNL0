/** Decision 69 — `krnl view …` and `krnl service-key …` (views-api.md F4, F6). */
import { describe, expect, it } from 'vitest';
import { SysParser } from '../../../src/sys/parser';
import { serviceKeyAdd, serviceKeyList, serviceKeyRemove } from '../../../src/sys/commands/views';
import type { SyncPort } from '../../../src/shared/sync/port';
import type { ServiceKeysState } from '../../../src/shared/sync/serviceKeys';

describe('parser', () => {
  it('view', () => {
    expect(SysParser.parse(['view', 'today'])).toEqual({ kind: 'view', view: 'today', board: undefined, json: false });
    expect(SysParser.parse(['view', 'week', '--board', 'Work', '--json'])).toEqual({ kind: 'view', view: 'week', board: 'Work', json: true });
    expect(SysParser.parse(['view'])).toEqual({ kind: 'view', view: undefined, board: undefined, json: false });
  });

  it('service-key', () => {
    expect(SysParser.parse(['service-key'])).toEqual({ kind: 'service-key', sub: 'list', json: false });
    expect(SysParser.parse(['service-key', 'list', '--json'])).toEqual({ kind: 'service-key', sub: 'list', json: true });
    expect(SysParser.parse(['service-key', 'add', 'Hall', 'screen', '--views', 'today,timer', '--board', 'Home']))
      .toEqual({ kind: 'service-key', sub: 'add', name: 'Hall screen', views: 'today,timer', board: 'Home' });
    expect(SysParser.parse(['service-key', 'remove', 'abc123'])).toEqual({ kind: 'service-key', sub: 'remove', id: 'abc123' });
    expect(SysParser.parse(['service-key', 'nope'])).toMatchObject({ kind: 'invalid' });
  });
});

function port(state: ServiceKeysState, calls: unknown[] = []): SyncPort {
  return {
    serviceKeys: async () => state,
    addServiceKey: async (name, views, boards) => {
      calls.push({ name, views, boards });
      return { ok: true, key: 'k0v_example', origin: 'https://krnl0.home.lan', info: { id: 'k1', name, views, boards, createdAt: 0, lastUsedAt: null } };
    },
    removeServiceKey: async (id) => (id === 'k1' ? { ok: true, message: null } : { ok: false, message: 'No such key.' }),
  } as unknown as SyncPort;
}

const ON: ServiceKeysState = {
  kind: 'on',
  origin: 'https://krnl0.home.lan',
  boards: [{ id: 'b1', name: 'Home' }, { id: 'b2', name: 'Work' }],
  keys: [{ id: 'k1', name: 'Hall screen', views: ['today'], boards: [], createdAt: 0, lastUsedAt: null }],
};

describe('commands', () => {
  it('list says what each key reads, or how to turn sharing on', async () => {
    expect((await serviceKeyList(port(ON), false)).message).toMatch(/Hall screen\s+·\s+today\s+·\s+first board\s+·\s+never used/);
    const off = await serviceKeyList(port({ kind: 'off', origin: 'x' }), false);
    expect(off.ok).toBe(false);
    expect(off.message).toContain('krnl0 config set viewsApi on');
    expect((await serviceKeyList(port({ kind: 'not-connected' }), false)).message).toContain('krnl sync connect');
  });

  it('add checks the views, finds the board by name and prints the key once with its address', async () => {
    const calls: unknown[] = [];
    expect((await serviceKeyAdd(port(ON, calls), 'Hall', 'today,secrets', undefined)).ok).toBe(false);
    const r = await serviceKeyAdd(port(ON, calls), 'Work screen', 'today,timer', 'work');
    expect(r.ok).toBe(true);
    expect(calls).toEqual([{ name: 'Work screen', views: ['today', 'timer'], boards: ['b2'] }]);
    expect(r.message).toContain('k0v_example');
    expect(r.message).toContain('https://krnl0.home.lan/api/v1/views/today');
  });

  it('remove', async () => {
    expect((await serviceKeyRemove(port(ON), 'k1')).ok).toBe(true);
    expect((await serviceKeyRemove(port(ON), 'zz')).message).toBe('No such key.');
  });
});
