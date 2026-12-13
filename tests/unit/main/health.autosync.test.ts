// health-biometrics F57: syncs after what you do.
import { describe, it, expect } from 'vitest';
import { AutoSync, FOLLOW_UP_MS, MIN_GAP_MS, STALE_ON_RETURN_MS, type AutoSyncReason } from '../../../src/main/health/autoSync';

function rig(opts: { connected?: boolean; lastDone?: number | null } = {}) {
  const t = { now: 1_000_000_000 };
  let lastStart: number | null = null;
  const runs: AutoSyncReason[] = [];
  const timers: Array<{ at: number; fn: () => void; on: boolean }> = [];
  const auto = new AutoSync({
    now: () => t.now,
    canSync: () => opts.connected ?? true,
    lastStart: () => lastStart,
    lastDone: () => opts.lastDone ?? null,
    run: (r) => { runs.push(r); lastStart = t.now; },
    setTimer: (fn, ms) => { const h = { at: t.now + ms, fn, on: true }; timers.push(h); return h; },
    clearTimer: (h) => { (h as { on: boolean }).on = false; },
  });
  const advance = (ms: number): void => {
    t.now += ms;
    for (const h of timers) if (h.on && h.at <= t.now) { h.on = false; h.fn(); }
  };
  const syncNow = (): void => { lastStart = t.now; };
  return { auto, runs, advance, syncNow, t };
}

describe('AutoSync', () => {
  it('a session start and end each sync', () => {
    const r = rig();
    expect(r.auto.trigger('start')).toBe('ran');
    r.advance(30 * 60_000);
    expect(r.auto.trigger('end')).toBe('ran');
    expect(r.runs).toEqual(['start', 'end']);
  });

  it('nothing starts within 2 minutes of the last sync start', () => {
    const r = rig();
    r.auto.trigger('start');
    r.advance(MIN_GAP_MS - 1000);
    expect(r.auto.trigger('end')).toBe('tooSoon');
    r.advance(2000);
    expect(r.auto.trigger('start')).toBe('ran');
    expect(r.runs).toEqual(['start', 'start']);
  });

  it('the end of a session syncs again 10 minutes later', () => {
    const r = rig();
    r.auto.trigger('end');
    expect(r.auto.pendingFollowUp).toBe(true);
    r.advance(FOLLOW_UP_MS - 1);
    expect(r.runs).toEqual(['end']);
    r.advance(1);
    expect(r.runs).toEqual(['end', 'followUp']);
    expect(r.auto.pendingFollowUp).toBe(false);
  });

  it('the follow-up is cancelled by a new session', () => {
    const r = rig();
    r.auto.trigger('end');
    r.advance(5 * 60_000);
    r.auto.trigger('start');
    expect(r.auto.pendingFollowUp).toBe(false);
    r.advance(FOLLOW_UP_MS);
    expect(r.runs).toEqual(['end', 'start']);
  });

  it('the follow-up is skipped when another sync ran after the end', () => {
    const r = rig();
    r.auto.trigger('end');
    r.advance(6 * 60_000);
    r.syncNow(); // the 15-minute sync, or Sync now
    r.advance(FOLLOW_UP_MS);
    expect(r.runs).toEqual(['end']);
  });

  it('an end that comes too soon still sets the follow-up', () => {
    const r = rig();
    r.auto.trigger('start');
    r.advance(60_000);
    expect(r.auto.trigger('end')).toBe('tooSoon');
    r.advance(FOLLOW_UP_MS);
    expect(r.runs).toEqual(['start', 'followUp']);
  });

  it('focus and opening Health sync only when the last sync is more than 5 minutes old', () => {
    const r = rig();
    r.auto.trigger('start');
    r.advance(STALE_ON_RETURN_MS - 1000);
    expect(r.auto.trigger('focus')).toBe('fresh');
    expect(r.auto.trigger('open')).toBe('fresh');
    r.advance(2000);
    expect(r.auto.trigger('focus')).toBe('ran');
    expect(r.runs).toEqual(['start', 'focus']);
  });

  it('focus also counts a finished sync from before this run', () => {
    const r = rig({ lastDone: 1_000_000_000 - 60_000 });
    expect(r.auto.trigger('focus')).toBe('fresh');
  });

  it('never when not connected (or demo data)', () => {
    const r = rig({ connected: false });
    expect(r.auto.trigger('start')).toBe('notConnected');
    expect(r.auto.trigger('end')).toBe('notConnected');
    expect(r.auto.pendingFollowUp).toBe(false);
    expect(r.runs).toEqual([]);
  });
});
