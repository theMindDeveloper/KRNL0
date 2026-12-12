// @vitest-environment jsdom
/**
 * Owner, 2026-12-12: the ring in Now read "NaN:NaN on task", full lime. The
 * window had new code while the main process still sent the session without
 * `stretchFrom`. No value in Now may ever show NaN: the ring, the live chart
 * and the session the window draws are checked with missing and bad numbers.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { LiveRing, TotRing } from '../../../src/renderer/components/nodes/HealthNode/CoachParts';
import { LiveChart } from '../../../src/renderer/components/nodes/HealthNode/V4Charts';
import { safeLive, safeMin, type LiveSession } from '../../../src/shared/health/meaning';

afterEach(() => cleanup());

/** A running session as an older main process sent it: no stretch data at all. */
const old = { name: 'Frontend VL', tag: 'study', from: 1, elapsed: 1, trace: [null], now: null, before: null, dataAgeMin: null } as unknown as LiveSession;

describe('Now never shows NaN', () => {
  it('the ring with a running session and no stretch data reads a real number', () => {
    const { container } = render(<LiveRing from={(old as Partial<LiveSession>).stretchFrom as number} minutes={old.stretch} due={90} />);
    expect(container.textContent).not.toMatch(/NaN/);
    expect(container.querySelector('.hw-tot-lb b')!.textContent).toBe('0');
    expect(container.innerHTML).not.toMatch(/NaN/);
  });

  it('the ring with bad minutes or a bad due time', () => {
    for (const [m, d] of [[NaN, 90], [Number.NaN, NaN], [-5, 0], [Infinity, 90]] as Array<[number, number]>) {
      const { container } = render(<TotRing minutes={m} due={d} />);
      expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
      cleanup();
    }
  });

  it('the session the window draws: every number checked', () => {
    const s = safeLive(old, Date.parse('2026-12-12T00:05:00Z'));
    for (const k of ['elapsed', 'stretch', 'breakIn', 'stretchFrom', 'from'] as const) expect(Number.isFinite(s[k])).toBe(true);
    expect(s.stretch).toBeGreaterThanOrEqual(s.elapsed);
    expect(`${s.stretch} min`).toBe('1 min');
    expect(safeMin(undefined)).toBe(0);
    expect(safeMin(NaN)).toBe(0);
  });

  it('the live chart with a missing break time and elapsed draws no NaN', () => {
    const { container } = render(<div style={{ width: 400, height: 200 }}><LiveChart live={{ ...old, elapsed: NaN } as LiveSession} usual={[]} breakAt={NaN} fine={[[0.5, 20]]} /></div>);
    expect(container.innerHTML).not.toMatch(/NaN/);
  });
});
