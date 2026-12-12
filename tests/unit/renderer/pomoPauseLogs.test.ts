/**
 * health-biometrics F70 (QA D5, 2026-12-12): a pause records the work so far at
 * once, so the Clock, Calendar, Analytics and Health see it during the pause.
 * Resume, stop, break and cancel then use that record instead of making a
 * second one; discard takes it away.
 */
import { describe, it, expect } from 'vitest';
import { pomoBreak, pomoCancel, pomoDiscard, pomoPause, pomoResume, pomoStart, pomoStop, type PomoEnv } from '../../../src/renderer/components/nodes/PomoNode/commands';
import { defaultPomoState } from '../../../src/renderer/components/nodes/PomoNode/types';
import { selectPomoReality } from '../../../src/renderer/store/pomoReality';
import type { Board } from '../../../src/shared/types';

const T0 = Date.parse('2026-12-12T14:00:00.000Z');
const MIN = 60_000;
let n = 0;
const e = (nowMs: number): PomoEnv => ({ now: () => nowMs, uuid: () => `id-${++n}` });
const paused = () => pomoPause(pomoStart({ ...defaultPomoState(), durationMin: 25 }, {}, e(T0)), {}, e(T0 + 20 * MIN));
const work = (s: ReturnType<typeof defaultPomoState>) => s.history.filter((r) => r.kind === 'work');

describe('F70 a pause records the work at once', () => {
  it('pausing records the 20 minutes so far', () => {
    const p = paused();
    expect(p.status).toBe('paused');
    expect(work(p)).toHaveLength(1);
    expect(work(p)[0]).toMatchObject({ startedAt: new Date(T0).toISOString(), endedAt: new Date(T0 + 20 * MIN).toISOString(), durationMin: 20, completed: false });
    expect(p.pauseRecordId).toBe(work(p)[0]!.id);
  });

  it('resuming does not record it again; the worked time carries over', () => {
    const r = pomoResume(paused(), {}, e(T0 + 22 * MIN));
    expect(work(r)).toHaveLength(1);
    expect(r.status).toBe('running');
    expect(r.sessionWorkSec).toBe(20 * 60);
    expect(r.pauseRecordId).toBeNull();
  });

  it('stopping or breaking from a pause marks the same record (no second one)', () => {
    const p = { ...paused(), durationMin: 20 };
    const s = pomoStop(p, {}, e(T0 + 30 * MIN));
    expect(work(s)).toHaveLength(1);
    expect(work(s)[0]!.completed).toBe(true); // 20 of 20 minutes
    expect(s.sessionsCompleted).toBe(1);
    const b = pomoBreak(paused(), {}, e(T0 + 30 * MIN));
    expect(work(b)).toHaveLength(1);
    expect(b.status).toBe('break');
  });

  it('cancelling keeps the one record; discarding takes it away', () => {
    expect(work(pomoCancel(paused(), {}, e(T0 + 25 * MIN)))).toHaveLength(1);
    expect(work(pomoDiscard(paused()))).toHaveLength(0);
  });

  it('the Clock and Calendar draw the paused work once', () => {
    const board = { nodes: [{ id: 'mother-pomo', kind: 'pomo', isMother: true, state: paused() }] } as unknown as Board;
    const spans = selectPomoReality(board, T0 + 25 * MIN).filter((s) => s.kind === 'work');
    expect(spans).toHaveLength(1);
  });
});
