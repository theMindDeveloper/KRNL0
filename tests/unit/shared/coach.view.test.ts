// The Coach view and the coach box (Decision 75, study-coach F45-F52): what it
// learned, what it is trying, what came of each idea, the block rating, and the
// coach service that writes what the window shows.
import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { coachOf, makeCoachEvent, parseCoachLog, type CoachInput } from '../../../src/shared/coach';
import { demoCoachInput } from '../../../src/shared/coach/demo';
import { boxStateOf } from '../../../src/renderer/components/nodes/HealthNode/CoachParts';
import { coachForWindow } from '../../../src/main/coach/service';
import { runCoach } from '../../../src/sys/commands/coach';
import { resetTimeLogBackfillMemo } from '../../../src/main/persistence/timelog';

const NOW = new Date(2026, 11, 11, 9, 0).getTime();
const demo = (o: Partial<Parameters<typeof demoCoachInput>[0]> = {}): CoachInput => ({ ...demoCoachInput({ now: NOW, moment: 'open', running: null, withNights: true, ...o }), demo: false });

describe('F45-F47 what it learned, what it tries, what came of it', () => {
  const out = coachOf(demo());
  it('learned rules each rest on two bars, a base and how sure', () => {
    const hours = out.learned.find((r) => r.id === 'hours')!;
    expect(hours.text).toBe('Your blocks run their course more often before noon');
    expect(hours.bars[0].share).toBeGreaterThan(hours.bars[1].share);
    expect(['sure', 'fairly', 'checking']).toContain(hours.sure);
    expect(out.learned.find((r) => r.id === 'stretch')?.text).toMatch(/before a real break/);
    for (const r of out.learned) expect(r.text).not.toMatch(/\bbest\b|stress/i);
  });
  it('a running ABAB check shows its four weeks, which one is now, and the days left', () => {
    const x = out.checks.find((c) => c.design === 'abab')!;
    expect(x.title).toBe('Block length: 35 against 25 minutes');
    expect(x.weeks!.map((w) => w.state)).toEqual(['done', 'now', 'next', 'next']);
    expect(x.weeks![0]!.focusPerDay).toBeGreaterThan(0);
    expect(out.summary.trying).toBeGreaterThanOrEqual(2);
    expect(out.summary.nextResultDays).toBeGreaterThan(0);
  });
  it('history: what it offered, what you did, what came of it', () => {
    const h = out.history;
    expect(h.find((x) => x.kind === 'SC-12')).toMatchObject({ did: 'tried', outcome: 'helped', text: 'Plan 40 minutes for writing tasks' });
    expect(h.find((x) => x.kind === 'SC-41')).toMatchObject({ did: 'notNow', outcome: null });
    expect(h.find((x) => x.kind === 'SC-02')).toMatchObject({ did: 'tried', outcome: 'checking' });
    expect(out.summary.helped).toBe(2);
  });
  it('every suggestion has a short headline', () => {
    for (const s of out.suggestions) expect(s.headline.length).toBeGreaterThan(5);
  });
});

describe('F49-F50 the coach box: one state at a time', () => {
  it('a block that just ended asks for a one-tap rating, once', () => {
    const i = demo();
    i.spans = [...i.spans, { id: 'just', kind: 'work', start: NOW - 29 * 60_000, end: NOW - 4 * 60_000, tag: 'writing', taskId: null, label: 'x', manual: false, targetMin: 25, completed: true }];
    const o = coachOf(i);
    expect(o.rateBlock).toMatchObject({ minutes: 25 });
    expect(boxStateOf(o).state).toBe('rating');
    i.log = [...i.log, makeCoachEvent({ type: 'rated', rating: 'good', blockEnd: o.rateBlock!.end }, NOW - 60_000)];
    expect(coachOf(i).rateBlock).toBeNull();
  });
  it('the break nudge wins over everything; an experiment shows when nothing else does', () => {
    const run = demo({ moment: 'in-block', running: { start: NOW - 100 * 60_000, label: 'x', tag: null } });
    run.log = [...run.log, makeCoachEvent({ type: 'verdict', checkId: 'hb:SC-03', kind: 'SC-03', subject: 'x', result: 'helped', words: '', effect: 1, interval: [0, 1], unit: 'min', usesHealth: false }, NOW - DAY)];
    expect(boxStateOf(coachOf(run)).state).toBe('nudge');
    const quiet = demo({ moment: 'in-block', running: { start: NOW - 20 * 60_000, label: 'x', tag: null } });
    expect(boxStateOf(coachOf(quiet)).state).toBe('exp');
  });
});
const DAY = 86_400_000;

describe('F48 the coach service and F51 krnl coach rate', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-svc-'));
  const boardPath = join(dir, 'board.json');
  const base = new Date();
  const at = (d: number, h: number): Date => new Date(base.getFullYear(), base.getMonth(), base.getDate() - d, h, 0);
  const hist: unknown[] = [];
  for (let d = 1; d <= 30; d++) for (const h of [9, 11]) { const s = at(d, h); hist.push({ id: `w${d}-${h}`, startedAt: s.toISOString(), endedAt: new Date(s.getTime() + 70 * 60_000).toISOString(), durationMin: 70, label: 'Thesis', completed: true, taskId: null, kind: 'work' }); }
  const justEnded = { id: 'just', startedAt: new Date(Date.now() - 34 * 60_000).toISOString(), endedAt: new Date(Date.now() - 4 * 60_000).toISOString(), durationMin: 30, label: 'Thesis', completed: true, taskId: null, kind: 'work' };
  writeFileSync(boardPath, JSON.stringify({ version: 1, schemaVersion: 2, viewport: { x: 0, y: 0, zoom: 1 }, edges: [], nodes: [{ id: 'pomo', kind: 'pomo', isMother: true, position: { x: 0, y: 0 }, config: { sessionMin: 70 }, state: { status: 'idle', durationMin: 70, history: [...hist, justEnded] } }] }));
  resetTimeLogBackfillMemo();

  it('logs what the window shows once, with its headline, and runs what is due', async () => {
    const ran: string[][] = [];
    const deps = { boardPath: () => boardPath, runSys: async (argv: string[]) => { ran.push(argv); return { ok: true, message: '' }; } };
    // an experiment whose week has not set the timer yet: the service runs it once
    const logPath = join(dir, 'coach', 'log.jsonl');
    const out = await coachForWindow(deps, 'open', null);
    expect(out.due).toEqual([]);
    const log = parseCoachLog(readFileSync(logPath, 'utf8'));
    const shown = log.filter((e) => e.type === 'shown');
    expect(shown.length).toBe(out.suggestions.length);
    if (shown[0] && shown[0].type === 'shown') expect(shown[0].text).toBe(out.suggestions[0]!.headline);
    expect(log.some((e) => e.type === 'config.seen')).toBe(true);
    await coachForWindow(deps, 'open', null);
    expect(parseCoachLog(readFileSync(logPath, 'utf8')).filter((e) => e.type === 'shown').length).toBe(shown.length);
    writeFileSync(logPath, readFileSync(logPath, 'utf8') + JSON.stringify(makeCoachEvent({ type: 'experiment.started', experimentId: 'x9', kind: 'SC-02', a: 70, b: 60, startDay: new Date().toISOString().slice(0, 10), order: ['b', 'a', 'b', 'a'], weekDays: 7 }, Date.now() - 1000)) + '\n');
    await coachForWindow(deps, 'open', null);
    expect(ran).toContainEqual(['pomo', 'config', '--session', '60']);
  });

  it('krnl coach rate records the block that just ended, once', async () => {
    const ctx = { boardPath };
    expect((await runCoach(ctx, 'rate', ['good'])).ok).toBe(true);
    expect(readFileSync(join(dir, 'coach', 'log.jsonl'), 'utf8')).toContain('"type":"rated"');
    expect((await runCoach(ctx, 'rate', ['good'])).ok).toBe(false);
    expect((await runCoach(ctx, 'rate', ['meh'])).ok).toBe(false);
    expect(existsSync(boardPath)).toBe(true);
  });
});
