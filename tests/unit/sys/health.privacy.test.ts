/**
 * Privacy audit (2026-12-12), kept as tests: what an assistant can see and do
 * through `krnl health`, `krnl coach` and `krnl analytics` (health-biometrics
 * F82, Decision 73, F17, F33, F58).
 */
import { describe, it, expect, vi } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { SysFacade } from '../../../src/sys/SysFacade';
import { HealthStore } from '../../../src/main/health/store';
import { CoachStore } from '../../../src/main/coach/store';
import type { HealthPort } from '../../../src/shared/health/port';
import { addDaysYMD, localYMD } from '../../../src/shared/ymd';
import type { HealthState } from '../../../src/shared/health/types';

vi.mock('electron', () => ({
  app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), getPath: vi.fn(() => tmpdir()), on: vi.fn() },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

const EMAIL = 'canary.person@example.com', HUID = '999888777666', CAL = 'CanaryCalendarName', EVT = 'CanaryDentistVisit';
const today = localYMD(new Date());

function board(): { dir: string; boardPath: string } {
  const dir = mkdtempSync(join(tmpdir(), 'krnl-priv-'));
  const boardPath = join(dir, 'board.json');
  const ev = (d: string, h: number) => ({ id: `g${d}${h}`, title: EVT, start: `${d}T${String(h).padStart(2, '0')}:00:00`, end: `${d}T${String(h + 1).padStart(2, '0')}:30:00` });
  writeFileSync(boardPath, JSON.stringify({ nodes: [], edges: [], calendarLinks: [{ id: 'L1', name: CAL, kind: 'google', on: true, color: 'lilac', events: [ev(today, 9), ev(addDaysYMD(today, -1), 14)] }] }));
  return { dir, boardPath };
}

interface Calls { sync: number; asked: number; confirm: Array<[string, string]> }
function port(calls: Calls): HealthPort {
  return {
    connect: async () => ({ ok: true, message: '' }), useOwnClient: async () => ({ ok: true, message: '' }),
    clients: () => ({ shared: true, own: null }),
    sync: async () => { calls.sync++; return { ok: true, message: 'synced' }; },
    disconnect: async () => ({ ok: true, message: '' }), probe: async () => ({ ok: true, message: '' }),
    requestAssistantConsent: () => { calls.asked++; },
    requestUserConfirm: (argv, what) => { calls.confirm.push([argv.join(' '), what]); },
  };
}
const sysOf = (boardPath: string, calls: Calls, ai: boolean): SysFacade => new SysFacade({ boardPath, hasOpenRenderer: () => false, health: port(calls), ...(ai ? { byAssistant: true } : {}) });
const fresh = (): Calls => ({ sync: 0, asked: 0, confirm: [] });

/** A board with real-looking stored data: the account, ids and an error holding the email. */
async function realBoard(): Promise<{ dir: string; boardPath: string; store: HealthStore }> {
  const b = board();
  await sysOf(b.boardPath, fresh(), false).run(['health', 'demo', '--range', '21']);
  const store = new HealthStore(join(b.dir, 'health'));
  store.patchState({ demo: undefined, connected: true, account: EMAIL, healthUserId: HUID, mode: 'own', devices: [{ id: `users/${HUID}/pairedDevices/1`, model: 'Fitbit Air', type: 'TRACKER', battery: 80 }], lastSyncAt: new Date(Date.now() - 3_600_000).toISOString(), lastSyncError: `token for ${EMAIL} expired` } as unknown as Partial<HealthState>);
  return { ...b, store };
}

const READS: string[][] = [
  ['health', 'status'], ['health', 'status', '--json'], ['health', 'brief'], ['health', 'brief', '--json'], ['health', 'now', '--json'], ['health', 'hr', '--json'],
  ['coach'], ['coach', '--json'], ['coach', 'brief', '--json'], ['coach', 'history', '--json'],
  ['analytics', 'series', '--by', 'day', '--sources', 'focus,linked', '--range', '3', '--json'], ['analytics', 'timeline', '--sources', 'linked', '--json'], ['analytics', 'timeline', '--sources', 'linked,health', '--range', '2'],
];

describe('F82 an assistant never sees the account, ids, error text or Google calendars', () => {
  for (const consent of [undefined, 'denied', 'allowed'] as const) {
    it(`in consent state "${consent ?? 'not asked'}"`, async () => {
      const { boardPath, store } = await realBoard();
      store.patchState({ assistant: consent });
      const calls = fresh();
      const ai = sysOf(boardPath, calls, true);
      for (const argv of READS) {
        const r = await ai.run(argv);
        const all = `${r.message ?? ''}${JSON.stringify(r.data ?? null)}`;
        for (const c of [EMAIL, HUID, CAL, EVT]) expect(all, `${argv.join(' ')} shows ${c}`).not.toContain(c);
      }
      // status, open to an assistant before consent, never starts a sync
      if (consent !== 'allowed') expect(calls.sync).toBe(0);
    });
  }

  it('status --json is an envelope without the account keys; the text says the sync failed but not why', async () => {
    const { boardPath } = await realBoard();
    const ai = sysOf(boardPath, fresh(), true);
    const j = JSON.parse((await ai.run(['health', 'status', '--json'])).message) as { schema: string; data: Record<string, unknown> };
    expect(j.schema).toBe('krnl.read/1');
    for (const k of ['account', 'healthUserId', 'lastSyncError', 'dataAccount']) expect(j.data).not.toHaveProperty(k);
    expect(j.data['lastSyncFailed']).toBe(true);
    expect((await ai.run(['health', 'status'])).message).toMatch(/failed: details hidden from the assistant/);
  });

  it('the user still sees their own calendar and account', async () => {
    const { boardPath } = await realBoard();
    const user = sysOf(boardPath, fresh(), false);
    expect((await user.run(['health', 'status'])).message).toContain(EMAIL);
  });
});

describe('F82 an assistant asks; the user confirms in the window', () => {
  it('forget, demo, disconnect and coach reset only ask, and change nothing', async () => {
    const { boardPath, store } = await realBoard();
    const calls = fresh();
    const ai = sysOf(boardPath, calls, true);
    const days = store.listDays().length;
    for (const argv of [['health', 'forget', '--yes'], ['health', 'demo', '--yes'], ['health', 'disconnect'], ['coach', 'reset', '--yes']]) {
      const r = await ai.run(argv);
      expect(r.ok).toBe(false);
      expect(r.message).toMatch(/Asked the user in KRNL0/);
    }
    expect(calls.confirm.map(([a]) => a)).toEqual(['health forget --yes', 'health demo --yes', 'health disconnect', 'coach reset --yes']);
    expect(store.listDays().length).toBe(days);
    expect(store.readState().connected).toBe(true);
  });

  it('with no app to ask, the assistant is told only the user can do it', async () => {
    const { boardPath } = await realBoard();
    const r = await new SysFacade({ boardPath, hasOpenRenderer: () => false, byAssistant: true }).run(['health', 'forget', '--yes']);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Only the user can do this/);
  });
});

describe('F82 forget leaves no health data behind', () => {
  it('blanks health-based headlines in the coach log and deletes every file but the state and the forget time', async () => {
    const { dir, boardPath } = await realBoard();
    const hdir = join(dir, 'health');
    writeFileSync(join(hdir, 'summaries.json'), '{"v":1}');
    writeFileSync(join(hdir, 'daily.json.corrupt-1.json'), '{}');
    new CoachStore(join(dir, 'coach')).append([{ type: 'shown', suggestionId: 's1', kind: 'SC-20', subject: 'sleep', usesHealth: true, text: 'After 5.2 h of sleep your effort ran 14 bpm over calm', proactive: true }]);
    await sysOf(boardPath, fresh(), false).run(['health', 'forget', '--yes']);
    expect(readFileSync(join(dir, 'coach', 'log.jsonl'), 'utf8')).not.toContain('5.2 h of sleep');
    // health-server-sync F9: only the time of the forget stays, so the server and other devices forget too.
    expect(readdirSync(hdir).filter((f) => !f.startsWith('state.json'))).toEqual(['forgotten.json']);
    expect(Object.keys(JSON.parse(readFileSync(join(hdir, 'forgotten.json'), 'utf8')) as object).sort()).toEqual(['at', 'v']);
    expect(existsSync(join(hdir, 'minutes'))).toBe(false);
  });

  it('forgetting demo data stays on this computer: no forget marker for the server (health-server-sync F9)', async () => {
    const { dir, boardPath, store } = await realBoard();
    store.patchState({ demo: true });
    const r = await sysOf(boardPath, fresh(), false).run(['health', 'forget', '--yes']);
    expect(r.message).toContain('Demo data deleted');
    expect(existsSync(join(dir, 'health', 'forgotten.json'))).toBe(false);
  });
});

describe('F33 the coach before consent', () => {
  it('a never-asked user is "not asked", and the assistant does not learn how many nights there are', async () => {
    const { boardPath } = await realBoard();
    const o = JSON.parse((await sysOf(boardPath, fresh(), true).run(['coach', 'brief', '--json'])).message) as { sources: { health: string }; data: { coverage: Record<string, unknown> } };
    expect(o.sources.health).toBe('not asked');
    expect(o.data.coverage['nights with sleep']).toBe('not shared');
  });
});

describe('F58 the data age is always said', () => {
  it('demo data says so in brief and now; stored data without a connection says how old it is', async () => {
    const b = board();
    const user = sysOf(b.boardPath, fresh(), false);
    await user.run(['health', 'demo', '--range', '14']);
    expect((await user.run(['health', 'brief'])).message).toMatch(/DEMO DATA/);
    expect((await user.run(['health', 'now'])).message).toMatch(/DEMO DATA/);
    new HealthStore(join(b.dir, 'health')).patchState({ demo: undefined, connected: false, lastSyncAt: new Date(Date.now() - 5 * 86_400_000).toISOString() });
    expect((await user.run(['health', 'brief'])).message).toMatch(/Not connected to Google Health: this is the stored data, synced 5 days ago/);
  });

  it('a day that has not happened is refused', async () => {
    const b = board();
    const r = await sysOf(b.boardPath, fresh(), false).run(['health', 'day', '2030-01-01']);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/has not happened yet/);
  });
});
