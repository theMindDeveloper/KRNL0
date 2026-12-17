/** Decision 76 — `krnl health …` (health-biometrics F12, F13, F15, F16; hard rule 8). */
import { describe, it, expect, vi } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { SysFacade } from '../../../src/sys/SysFacade';
import { HealthStore } from '../../../src/main/health/store';
import { healthWindowData } from '../../../src/main/health/report';
import { addDaysYMD, localYMD } from '../../../src/shared/ymd';
import { findClientFile } from '../../../src/sys/commands/health';
import type { HealthPort } from '../../../src/shared/health/port';

vi.mock('electron', () => ({
  app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), getPath: vi.fn(() => tmpdir()), on: vi.fn() },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

function board() {
  const dir = mkdtempSync(join(tmpdir(), 'krnl0-hcli-'));
  const boardPath = join(dir, 'board.json');
  writeFileSync(boardPath, '{"nodes":[],"edges":[]}');
  return { dir, boardPath, sys: new SysFacade({ boardPath, hasOpenRenderer: () => false }) };
}

describe('krnl health', () => {
  it('reads work without the app; connecting says it needs the app', async () => {
    const { sys } = board();
    expect((await sys.run(['health', 'status'])).message).toMatch(/Not connected/);
    expect((await sys.run(['health', 'connect', '--days', 'x'])).ok).toBe(false);
    const c = await sys.run(['health', 'connect']);
    expect(c.ok).toBe(false);
    expect(c.message).toMatch(/KRNL0 app/);
  });

  it('setup without a file prints the steps with links', async () => {
    const { sys } = board();
    const r = await sys.run(['health', 'setup']);
    expect(r.ok).toBe(true);
    expect(r.message).toContain('health.googleapis.com');
    expect(r.message).toContain('auth/overview/personal');
    expect(r.message).not.toContain('In production');
    const p = await sys.run(['health', 'setup', '--prompt', '--os', 'mac']);
    expect(p.ok).toBe(true);
    expect(p.message).toContain('~/.krnl0/bin/krnl health setup ai start');
    expect((await sys.run(['health', 'setup', 'ai', 'nonsense'])).ok).toBe(false);
    expect((await sys.run(['health', 'setup', 'ai', 'start', '--agent', 'Codex'])).message).toMatch(/KRNL0 app/);
  });

  it('F16 → F12: demo data, then a compact brief with at most six findings', async () => {
    const { sys } = board();
    const d = await sys.run(['health', 'demo', '--days', '21']);
    expect(d.ok).toBe(true);
    const b = await sys.run(['health', 'brief', '--range', '21']);
    expect(b.ok).toBe(true);
    expect(b.message).toMatch(/DEMO DATA/);
    expect(b.message).toMatch(/not a measure of how you feel/);
    expect(b.message.split('\n').length).toBeLessThan(80);
    const j = await sys.run(['health', 'brief', '--json']);
    const data = (JSON.parse(j.message) as { data: { findings: unknown[]; topSessions: Array<Record<string, unknown>> } }).data;
    expect(data.findings.length).toBeLessThanOrEqual(6);
    expect(data.topSessions[0]).not.toHaveProperty('bins');
  });

  it('F51: krnl health now gives the newest heart rate, its age and an effort word, in the read envelope', async () => {
    const { sys } = board();
    const none = await sys.run(['health', 'now']);
    expect(none.ok).toBe(true);
    expect(none.message).toMatch(/No heart rate in the last 12 hours/);
    await sys.run(['health', 'demo', '--days', '21']);
    const j = await sys.run(['health', 'now', '--json']);
    const env = JSON.parse(j.message) as { command: string; data: { bpm: number; ageMin: number; effort: string | null; lastHour: unknown[] } | null; notes: string[] };
    expect(env.command).toBe('krnl health now');
    expect(env.notes.join(' ')).toMatch(/minutes old/);
    if (env.data) { expect(env.data.bpm).toBeGreaterThan(30); expect(env.data.lastHour).toHaveLength(60); }
  });

  it('F54: krnl health hr reads a stretch of a day: lowest, average, highest, per 10 minutes', async () => {
    const { sys } = board();
    await sys.run(['health', 'demo', '--days', '21']);
    const bad = await sys.run(['health', 'hr', 'yesterday', '--from', '20:00', '--to', '19:00']);
    expect(bad.ok).toBe(false);
    const j = await sys.run(['health', 'hr', 'yesterday', '--from', '18:00', '--to', '20:00', '--json']);
    const env = JSON.parse(j.message) as { command: string; data: { min: number; avg: number; max: number; from: string; to: string; tenMinutes: unknown[] } | null };
    expect(env.command).toMatch(/^krnl health hr/);
    expect(env.data).not.toBeNull();
    expect(env.data!.from).toBe('18:00'); expect(env.data!.to).toBe('20:00');
    expect(env.data!.tenMinutes).toHaveLength(12);
    expect(env.data!.min).toBeLessThanOrEqual(env.data!.avg); expect(env.data!.avg).toBeLessThanOrEqual(env.data!.max);
    const t = await sys.run(['health', 'hr', 'yesterday', '--from', '18:00', '--to', '20:00']);
    expect(t.message).toMatch(/18:00-20:00: \d+-\d+ bpm, average \d+/);
  });

  it('F58: reads sync first through the app when the data is over 10 minutes old; --fresh, --no-sync; the age is always said', async () => {
    const { boardPath, dir } = board();
    const store = new HealthStore(join(dir, 'health'));
    const at = (minAgo: number) => new Date(Date.now() - minAgo * 60_000).toISOString();
    store.patchState({ connected: true, lastSyncAt: at(30), lastSyncMs: 2400, lastSyncRequests: 13 });
    // the app is not running: stored data, said in one line
    const closed = new SysFacade({ boardPath, hasOpenRenderer: () => false });
    const c = await closed.run(['health', 'now']);
    expect(c.message).toMatch(/KRNL0 is not running, so this is the stored data, synced 30 min ago/);
    // the app is running: it syncs first
    let syncs = 0;
    const port = { sync: async () => { syncs++; store.patchState({ lastSyncAt: at(0) }); return { ok: true as const, message: 'Synced.' } }, clients: () => ({ shared: true, own: null }), requestAssistantConsent: () => {} } as unknown as HealthPort;
    const open = new SysFacade({ boardPath, hasOpenRenderer: () => false, health: port });
    const r = await open.run(['health', 'now']);
    expect(syncs).toBe(1);
    expect(r.message).toMatch(/synced just now .*; synced for this answer/);
    // fresh data: no sync, unless --fresh
    await open.run(['health', 'hr', 'today']);
    expect(syncs).toBe(1);
    await open.run(['health', 'day', '--fresh']);
    expect(syncs).toBe(2);
    store.patchState({ lastSyncAt: at(45) });
    const skip = await open.run(['health', 'now', '--no-sync']);
    expect(syncs).toBe(2);
    expect(skip.message).toMatch(/Data synced 45 min ago/);
    // the envelope carries it as a note
    const j = JSON.parse((await open.run(['health', 'now', '--json', '--no-sync'])).message) as { notes: string[] };
    expect(j.notes.join(' ')).toMatch(/Data synced 45 min ago/);
    // F60: status says how long the last sync took
    expect((await open.run(['health', 'status', '--no-sync'])).message).toMatch(/took 2\.4 s, 13 requests/);
  });

  it('F21: the window data (main process) from stored demo data', async () => {
    const { sys, boardPath } = board();
    await sys.run(['health', 'demo', '--days', '21']);
    const today = localYMD(new Date());
    const yesterday = addDaysYMD(today, -1);
    const w = healthWindowData(boardPath, { date: yesterday, rangeDays: 30 });
    expect(w.state.demo).toBe(true);
    expect(w.storedDays).toBeGreaterThanOrEqual(21);
    expect(w.report.days.length).toBe(30);
    expect(Object.keys(w.stages)).toHaveLength(w.report.days.length);
    expect(w.day.date).toBe(yesterday);
    expect(w.day.curve).toHaveLength(288);
    expect(w.day.curve.some((v) => v !== null)).toBe(true);
    expect(w.day.sessions.every((x) => localYMD(new Date(x.start)) === yesterday)).toBe(true);
    // A day after today is read as today; a short range still reads two weeks.
    expect(healthWindowData(boardPath, { date: addDaysYMD(today, 3), rangeDays: 14 }).day.date).toBe(today);
    expect(healthWindowData(boardPath, { date: today, rangeDays: 14 }).report.days.length).toBe(14);
    // the running timer is scored as Now
    const now = Date.now();
    // It starts after the last session in the log (F70), and the demo may have one in this half hour.
    const ends = healthWindowData(boardPath, { date: today, rangeDays: 14 }).report.sessions.map((x) => Date.parse(x.end)).filter((t) => t <= now);
    const from = Math.max(now - 30 * 60_000, ...ends);
    const live = healthWindowData(boardPath, { date: today, rangeDays: 14, live: { start: now - 30 * 60_000, label: 'Exam practice', tag: 'study', taskId: null } });
    expect(live.meaning.live?.name).toBe('Exam practice');
    expect(Math.abs(live.meaning.live!.elapsed - (now - from) / 60_000)).toBeLessThanOrEqual(1);
  });

  it('F13: sessions, one session by id prefix, day, tags, nights, insights', async () => {
    const { sys } = board();
    await sys.run(['health', 'demo']);
    const list = (JSON.parse((await sys.run(['health', 'sessions', '--range', '14', '--json'])).message) as { data: { rows: Array<{ id: string }> } }).data.rows;
    expect(list.length).toBeGreaterThan(5);
    const one = await sys.run(['health', 'session', `#${list[0]!.id}`]);
    expect(one.ok).toBe(true);
    expect(one.message).toMatch(/every 5 min/);
    expect((await sys.run(['health', 'day', 'yesterday'])).message).toMatch(/hour {2}hr/);
    expect((await sys.run(['health', 'tags'])).ok).toBe(true);
    expect((await sys.run(['health', 'nights', '--range', '3'])).message.split('\n')).toHaveLength(3);
    expect((await sys.run(['health', 'insights'])).ok).toBe(true);
    expect((await sys.run(['health', 'sessions', '--range', '0'])).ok).toBe(false);
  });

  it('F15: export writes every minute with its session; forget needs --yes and empties the store', async () => {
    const { sys, dir } = board();
    await sys.run(['health', 'demo', '--days', '3']);
    const out = join(dir, 'h.csv');
    const e = await sys.run(['health', 'export', '--out', out, '--range', '3']);
    expect(e.ok).toBe(true);
    const csv = readFileSync(out, 'utf8').split('\n');
    expect(csv[0]).toBe('utc_time,local_time,heart_rate,steps,hrv_rmssd,still,session_id,task,tag');
    expect(csv.some((l) => /demo-/.test(l))).toBe(true);
    expect((await sys.run(['health', 'forget'])).ok).toBe(false);
    expect((await sys.run(['health', 'forget', '--yes'])).ok).toBe(true);
    const store = new HealthStore(join(dir, 'health'));
    expect(store.listDays()).toEqual([]);
    expect(store.readState().demo).toBeUndefined();
    expect(existsSync(join(dir, 'health', 'demo-spans.json'))).toBe(false);
  });

  it('F16: demo never silently replaces real data', async () => {
    const { sys, dir } = board();
    const store = new HealthStore(join(dir, 'health'));
    const real = { v: 1 as const, date: '2026-12-01', hr: new Array(1440).fill(60), hrMin: new Array(1440).fill(null), hrMax: new Array(1440).fill(null), hrN: new Array(1440).fill(1), steps: new Array(1440).fill(0), hrv: new Array(1440).fill(null) };
    store.writeDay(real);
    const r = await sys.run(['health', 'demo']);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/1 days of your real health data/);
    expect(store.readDay('2026-12-01')).not.toBeNull();
    expect((await sys.run(['health', 'demo', '--yes'])).ok).toBe(true);
  });

  it('F16: no demo while connected', async () => {
    const { sys, dir } = board();
    new HealthStore(join(dir, 'health')).patchState({ connected: true });
    expect((await sys.run(['health', 'demo'])).ok).toBe(false);
  });

  it('appears in help', async () => {
    const { sys } = board();
    expect((await sys.run(['help'])).message).toMatch(/health/);
    expect((await sys.run(['health'])).message).toMatch(/brief/);
  });

  it('setup --find picks the newest client file in a folder', () => {
    const dir = mkdtempSync(join(tmpdir(), 'krnl0-dl-'));
    writeFileSync(join(dir, 'client_secret_1.apps.googleusercontent.com.json'), '{}');
    expect(findClientFile(dir)).toMatch(/client_secret_1/);
    expect(findClientFile(join(dir, 'nope'))).toBeNull();
  });

  describe('F17: the assistant asks once', () => {
    function withAssistant() {
      const b = board();
      let asked = 0;
      const port: HealthPort = {
        connect: async () => ({ ok: true, message: '' }), useOwnClient: async () => ({ ok: true, message: '' }),
        clients: () => ({ shared: true, own: null }), sync: async () => ({ ok: true, message: '' }),
        disconnect: async () => ({ ok: true, message: '' }), probe: async () => ({ ok: true, message: '' }),
        requestAssistantConsent: () => { asked++; },
      };
      const ai = new SysFacade({ boardPath: b.boardPath, hasOpenRenderer: () => false, health: port, byAssistant: true });
      return { ...b, ai, asked: () => asked };
    }

    it('not answered: assistant reads are refused (exit 3) and the window is asked; the user is never gated', async () => {
      const { sys, ai, asked } = withAssistant();
      await sys.run(['health', 'demo']);
      const r = await ai.run(['health', 'brief']);
      expect(r.ok).toBe(false);
      expect((r.data as { exitCode: number }).exitCode).toBe(3);
      expect(r.message).toMatch(/AI provider/);
      expect(asked()).toBe(1);
      expect((await sys.run(['health', 'brief'])).ok).toBe(true);
      expect((await ai.run(['health', 'status'])).ok).toBe(true);
    });

    it('the assistant cannot answer for the user', async () => {
      const { ai } = withAssistant();
      expect((await ai.run(['health', 'assistant', 'allow'])).ok).toBe(false);
      expect((await ai.run(['health', 'brief'])).ok).toBe(false);
    });

    it('allowed by the user: reads work; denied: refused without asking again; reset asks again', async () => {
      const { sys, ai, asked } = withAssistant();
      await sys.run(['health', 'demo']);
      expect((await sys.run(['health', 'assistant', 'allow'])).ok).toBe(true);
      expect((await ai.run(['health', 'brief'])).ok).toBe(true);
      await sys.run(['health', 'assistant', 'deny']);
      const d = await ai.run(['health', 'sessions']);
      expect(d.ok).toBe(false);
      expect(d.message).toMatch(/chose not to share/);
      expect(asked()).toBe(0);
      await sys.run(['health', 'assistant', 'reset']);
      expect((await sys.run(['health', 'assistant'])).message).toMatch(/asked once/);
      expect((await ai.run(['health', 'day'])).ok).toBe(false);
      expect(asked()).toBe(1);
    });

    it('forget keeps the answer', async () => {
      const { sys, dir } = withAssistant();
      await sys.run(['health', 'assistant', 'allow']);
      await sys.run(['health', 'forget', '--yes']);
      expect(new HealthStore(join(dir, 'health')).readState().assistant).toBe('allowed');
    });
  });
});
