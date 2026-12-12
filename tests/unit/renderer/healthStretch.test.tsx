// @vitest-environment jsdom
/**
 * Owner, 2026-12-12: the ring read "1:04 on task", looked like a slow timer and
 * kept stepping back to 1:04. Time on task is written in words (never a
 * clock), comes from one stretch start, and never steps back while one stretch
 * runs; the ring, the cards and the coach box read the same number.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { hm, TotRing, useStretchMinutes } from '../../../src/renderer/components/nodes/HealthNode/CoachParts';
import { steadyStretch, stretchOf } from '../../../src/shared/health/meaning';

afterEach(() => { cleanup(); vi.useRealTimers(); });

const MIN = 60_000;

describe('time on task in words', () => {
  it('"45 min" under an hour, "1 h 5 m" over, "2 h" on the hour, never a colon', () => {
    expect(hm(45)).toBe('45 min');
    expect(hm(65)).toBe('1 h 5 m');
    expect(hm(120)).toBe('2 h');
    for (const m of [0, 9, 64, 65, 125]) {
      const { container } = render(<TotRing minutes={m} due={90} />);
      expect(container.textContent).not.toContain(':');
      cleanup();
    }
    const { container } = render(<TotRing minutes={65} due={90} />);
    expect(container.textContent).toMatch(/1 h 5 m\s*on task/);
  });
});

describe('one number that never steps back', () => {
  it('the cards and the break countdown come from the same stretch start', () => {
    const from = Date.parse('2026-12-11T23:55:06Z'), now = Date.parse('2026-12-12T01:00:04Z');
    const s = stretchOf(from, now, 90);
    expect(s.stretch).toBe(64);
    expect(s.breakIn).toBe(90 - s.stretch);
  });

  it('a reload with a start a little later keeps the higher count; a new stretch starts over', () => {
    const from = Date.parse('2026-12-12T00:00:00Z');
    let st = steadyStretch(null, from, from + 65 * MIN + 2000);
    expect(st.value).toBe(65);
    st = steadyStretch(st, from + 40_000, from + 65 * MIN + 10_000); // reload: 64.5 by its own start
    expect(st.value).toBe(65);
    st = steadyStretch(st, from + 40_000, from + 66 * MIN + 41_000);
    expect(st.value).toBe(66);
    expect(steadyStretch(st, from + 80 * MIN, from + 81 * MIN).value).toBe(1); // after a real break
  });

  it('the hook ticks on the minute and does not step back across reloads of the session', () => {
    vi.useFakeTimers();
    const from = Date.parse('2026-12-12T00:00:00Z');
    vi.setSystemTime(from + 64 * MIN + 59_000);
    const seen: number[] = [];
    function Probe({ start }: { start: number }): JSX.Element { const v = useStretchMinutes(start, 0); seen.push(v); return <span>{v}</span>; }
    const { rerender } = render(<Probe start={from} />);
    act(() => { vi.advanceTimersByTime(2_000); }); // crosses 65 min
    rerender(<Probe start={from + 30_000} />); // a reload with a later start
    act(() => { vi.advanceTimersByTime(60_000); });
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThanOrEqual(seen[i - 1]!);
    expect(seen[0]).toBe(64);
    expect(seen[seen.length - 1]).toBe(66);
  });
});
