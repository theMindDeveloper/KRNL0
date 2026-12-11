// The coach in the briefs (Decision 74 F19, study-coach F29, F33): both briefs
// carry what `krnl coach` offers, in the shared Suggestion shape; an assistant
// without the user's OK gets no health-based suggestion, only a note.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { runAnalyticsRead } from '../../../src/sys/commands/analyticsReads';
import { runHealth } from '../../../src/sys/commands/health';
import { runCoach } from '../../../src/sys/commands/coach';
import { coachSlot, HELD_BACK_NOTE } from '../../../src/main/coach/slot';
import { HealthStore } from '../../../src/main/health/store';
import { READ_SCHEMA, fieldsWithoutUnit } from '../../../src/shared/insight/envelope';
import { resetTimeLogBackfillMemo } from '../../../src/main/persistence/timelog';
import { localYMD } from '../../../src/shared/ymd';

const dir = mkdtempSync(join(tmpdir(), 'krnl0-coachslot-'));
const boardPath = join(dir, 'board.json');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const base = new Date();
const at = (daysAgo: number, hh: number, mm = 0): Date => new Date(base.getFullYear(), base.getMonth(), base.getDate() - daysAgo, hh, mm);
const NINE = at(0, 9).getTime();

beforeAll(() => {
  // 30 days in a row with two 70-minute blocks: "No day off" (SC-41) is due this morning.
  const hist: unknown[] = [];
  for (let d = 1; d <= 30; d++) {
    for (const h of [9, 11]) {
      const s = at(d, h);
      hist.push({ id: `w${d}-${h}`, startedAt: s.toISOString(), endedAt: new Date(s.getTime() + 70 * 60_000).toISOString(), durationMin: 70, label: 'Thesis', completed: true, taskId: null, kind: 'work' });
    }
  }
  writeFileSync(boardPath, JSON.stringify({ version: 1, schemaVersion: 2, viewport: { x: 0, y: 0, zoom: 1 }, edges: [], nodes: [
    { id: 'pomo', kind: 'pomo', isMother: true, position: { x: 0, y: 0 }, config: { sessionMin: 70 }, state: { status: 'idle', durationMin: 70, history: hist } },
  ] }));
  resetTimeLogBackfillMemo();
});

describe('F19 the briefs carry the coach', () => {
  it('analytics brief and health brief carry the same suggestions as krnl coach, in the shared shape', async () => {
    const coach = JSON.parse((await runCoach({ boardPath, now: () => NINE }, 'now', ['--json'])).message!);
    expect(coach.schema).toBe(READ_SCHEMA);
    const ids = (coach.data.suggestions as Array<{ id: string }>).map((s) => s.id);
    expect(ids.some((id) => id.startsWith('SC-41:'))).toBe(true);

    const a = JSON.parse(runAnalyticsRead({ boardPath, now: () => NINE }, 'brief', ['--json']).message!);
    expect(a.schema).toBe(READ_SCHEMA);
    expect(a.data.suggestions.map((s: { id: string }) => s.id)).toEqual(ids);
    const s = a.data.suggestions[0];
    expect(Object.keys(s).sort()).toEqual(['actions', 'confidence', 'createdAt', 'evidence', 'id', 'kind', 'source', 'status', 'text', 'usesHealth', 'why']);
    expect(fieldsWithoutUnit(a.data)).toEqual([]);

    const h = JSON.parse((await runHealth({ boardPath, now: () => NINE }, 'brief', ['--json'])).message!);
    expect(h.data.suggestions.map((x: { id: string }) => x.id)).toEqual(ids);
  });

  it('the text briefs list them, and a brief writes nothing to the coach log', async () => {
    const text = runAnalyticsRead({ boardPath, now: () => NINE }, 'brief', []).message!;
    expect(text).toMatch(/\[SC-41\]/);
    const htext = (await runHealth({ boardPath, now: () => NINE }, 'brief', [])).message!;
    expect(htext).toMatch(/## What to try \(coach\)/);
    expect(existsSync(join(dir, 'coach', 'log.jsonl'))).toBe(false);
  });
});

describe('F33 consent', () => {
  it('an assistant without the OK gets no health-based suggestion, only the note', () => {
    const hs = new HealthStore(join(dir, 'health'));
    const days: Record<string, { sleep: { start: string; end: string; minutesAsleep: number; minutesAwake: number; minutesInBed: number; efficiency: number } }> = {};
    for (let d = 0; d < 20; d++) {
      const end = at(d, 7), m = d === 0 ? 300 : 450;
      days[localYMD(end)] = { sleep: { start: new Date(end.getTime() - (m + 20) * 60_000).toISOString(), end: end.toISOString(), minutesAsleep: m, minutesAwake: 20, minutesInBed: m + 20, efficiency: 0.95 } };
    }
    hs.mergeDaily(days);
    hs.patchState({ connected: true, lastSyncAt: new Date(NINE - 3_600_000).toISOString(), assistant: undefined });
    const ai = coachSlot(boardPath, { now: NINE, byAssistant: true });
    expect(ai.heldBack).toBe(true);
    expect(ai.suggestions.some((x) => x.usesHealth)).toBe(false);
    const a = JSON.parse(runAnalyticsRead({ boardPath, now: () => NINE, byAssistant: true }, 'brief', ['--json']).message!);
    expect(a.notes).toContain(HELD_BACK_NOTE);
    hs.patchState({ assistant: 'allowed' });
    expect(coachSlot(boardPath, { now: NINE, byAssistant: true }).heldBack).toBe(false);
  });
});
