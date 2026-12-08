// Decision 71 — one damaged device must never empty the other devices.
// The 2026-12-08 incident: a zeroed board.json was replaced by the first
// layout, sync uploaded it as an edit, the phone showed an empty board.
import { afterEach, describe, expect, it } from 'vitest';
import { FakeServer, makeDevice, settle, synced, type Device } from './fakes';
import { isBlankBoard } from '../../../../src/shared/sync/blank';
import type { Json } from '../../../../src/shared/sync/types';

const mother = (kind: string, state: Record<string, Json> = {}) => ({ id: `mother-${kind}`, kind, isMother: true, state });
/** The first layout: only mother windows, nothing in them. */
const blank = () => ({ schemaVersion: 2, nodes: [mother('todo', { items: [] }), mother('habit', { habits: [] })], edges: [] });
const withPlans = (...texts: string[]) => ({
  schemaVersion: 2,
  nodes: [mother('todo', { items: texts.map((t) => ({ id: `t-${t.replace(/\W+/g, '-')}`, text: t })) as unknown as Json }), mother('habit', { habits: [] })],
  edges: [],
});
const plans = (b: Json | null): string[] => {
  const todo = ((b as { nodes?: Array<{ kind: string; state: { items?: Array<{ text: string }> } }> } | null)?.nodes ?? []).find((n) => n.kind === 'todo');
  return (todo?.state.items ?? []).map((i) => i.text).sort();
};

let devices: Device[] = [];
afterEach(() => { for (const d of devices) d.engine.stop(); devices = []; });
const start = (...ds: Device[]) => { devices.push(...ds); for (const d of ds) d.engine.start(); };

/** A desktop and a phone that agree on a board with plans. */
async function twoDevices(): Promise<{ server: FakeServer; desk: Device; phone: Device }> {
  const server = new FakeServer();
  const desk = makeDevice(server, { 'board:b1': withPlans('Call Ana', 'Pay rent') });
  const phone = makeDevice(server);
  start(desk, phone);
  await settle([desk, phone]);
  expect(plans(synced(phone, 'board:b1'))).toEqual(['Call Ana', 'Pay rent']);
  return { server, desk, phone };
}

describe('isBlankBoard', () => {
  it('is true only for mother windows with nothing in them', () => {
    expect(isBlankBoard(blank())).toBe(true);
    expect(isBlankBoard(withPlans('x'))).toBe(false);
    expect(isBlankBoard({ ...blank(), edges: [{ id: 'e' }] })).toBe(false);
    expect(isBlankBoard({ ...blank(), nodes: [...blank().nodes, { id: 'n', kind: 'text', state: {} }] })).toBe(false);
    expect(isBlankBoard(null)).toBe(false);
  });
});

describe('a recovered board is not an edit (F4)', () => {
  it('the incident: a desktop that fell back to the first layout never empties the phone', async () => {
    const { server, desk, phone } = await twoDevices();
    // Power cut: board.json is damaged, nothing could be recovered, the first layout is shown and marked.
    desk.host.docs.set('board:b1', blank());
    desk.host.recoveredBodies.set('board:b1', blank());
    desk.engine.changed('board:b1');
    await settle([desk, phone]);
    expect(plans(server.docs.get('board:b1')!.body)).toEqual(['Call Ana', 'Pay rent']);
    expect(plans(synced(phone, 'board:b1'))).toEqual(['Call Ana', 'Pay rent']);
    expect(plans(synced(desk, 'board:b1'))).toEqual(['Call Ana', 'Pay rent']); // the desktop got its board back
    expect(desk.host.recovered('board:b1')).toBeNull();
  });

  it('an older recovered copy loses to the newer server board, and edits made after the recovery travel', async () => {
    const { server, desk, phone } = await twoDevices();
    phone.edit('board:b1', (b) => { b.nodes = withPlans('Call Ana', 'Pay rent', 'Book dentist').nodes; });
    await settle([desk, phone]);
    // The desktop's file breaks; it recovers last week's copy (no dentist) and then adds a plan.
    desk.engine.stop();
    const old = withPlans('Call Ana', 'Pay rent');
    desk.host.recoveredBodies.set('board:b1', old);
    desk.host.docs.set('board:b1', withPlans('Call Ana', 'Pay rent', 'Water plants'));
    desk.engine.start();
    await settle([desk, phone]);
    const want = ['Book dentist', 'Call Ana', 'Pay rent', 'Water plants'];
    expect(plans(server.docs.get('board:b1')!.body)).toEqual(want);
    expect(plans(synced(phone, 'board:b1'))).toEqual(want);
    expect(plans(synced(desk, 'board:b1'))).toEqual(want);
  });

  it('a recovered board the server has never seen uploads as usual', async () => {
    const server = new FakeServer();
    const desk = makeDevice(server, { 'board:b9': withPlans('Only here') });
    desk.host.recoveredBodies.set('board:b9', withPlans('Only here'));
    start(desk);
    await settle([desk]);
    expect(plans(server.docs.get('board:b9')!.body)).toEqual(['Only here']);
    expect(desk.host.recovered('board:b9')).toBeNull();
  });
});

describe('unreadable is not deleted (F6)', () => {
  it('a damaged board file sends no delete and leaves the server alone', async () => {
    const { server, desk, phone } = await twoDevices();
    desk.host.docs.delete('board:b1');
    desk.host.unreadable.add('board:b1');
    desk.engine.changed('board:b1');
    await settle([desk, phone]);
    await desk.engine.syncNow();
    await settle([desk, phone]);
    expect(server.deletes).not.toContain('board:b1');
    expect(server.docs.get('board:b1')!.deleted).toBe(false);
    expect(plans(synced(phone, 'board:b1'))).toEqual(['Call Ana', 'Pay rent']);
  });

  it('a damaged board list deletes nothing', async () => {
    const { server, desk, phone } = await twoDevices();
    desk.host.docs.set('boards', { activeId: 'b1', boards: [{ id: 'b1', name: 'Board' }] });
    desk.engine.changed('boards');
    await settle([desk, phone]);
    desk.host.docs.delete('boards');
    desk.host.unreadable.add('boards');
    desk.engine.changed('boards');
    await desk.engine.syncNow();
    await settle([desk, phone]);
    expect(server.deletes).toEqual([]);
  });
});

describe('an empty board on purpose (F7)', () => {
  it('a reset says so, and the server takes it', async () => {
    const { server, desk, phone } = await twoDevices();
    desk.edit('board:b1', (b) => { b.nodes = blank().nodes; });
    await settle([desk, phone]);
    expect(server.intents).toContain('empty');
    expect(plans(server.docs.get('board:b1')!.body)).toEqual([]);
    expect(plans(synced(phone, 'board:b1'))).toEqual([]);
  });

  it('a board with content never carries the intent', async () => {
    const { server, desk, phone } = await twoDevices();
    desk.edit('board:b1', (b) => { b.nodes = withPlans('Only one').nodes; });
    await settle([desk, phone]);
    expect(server.intents.filter((i) => i === 'empty')).toEqual([]);
  });
});

describe('the server refuses a silent wipe (S15)', () => {
  it('a device that gets "wipe" takes the server\'s board instead of looping', async () => {
    const { server, desk, phone } = await twoDevices();
    // A device that would upload an empty board without saying so (an older app's path).
    const realPut = desk.transport.putDoc.bind(desk.transport);
    desk.transport.putDoc = (name, baseRev, body) => realPut(name, baseRev, body);
    desk.host.docs.set('board:b1', blank());
    desk.engine.changed('board:b1');
    await settle([desk, phone]);
    expect(plans(server.docs.get('board:b1')!.body)).toEqual(['Call Ana', 'Pay rent']);
    expect(plans(synced(desk, 'board:b1'))).toEqual(['Call Ana', 'Pay rent']);
    expect(desk.engine.getStatus().state).not.toBe('paused');
  });
});
