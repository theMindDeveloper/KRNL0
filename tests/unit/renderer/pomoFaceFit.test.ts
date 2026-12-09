/** A short station Pomo sheds secondary rows so the time and START always show. */
import { describe, it, expect } from 'vitest';
import { compactLevelFor } from '../../../src/renderer/components/nodes/PomoNode/FaceFit';

describe('compactLevelFor', () => {
  it('keeps every row when there is room', () => {
    expect(compactLevelFor(349)).toBe(0); // 1920×1080 station slot
  });
  it('sheds log link, then cycles, then session dots as the slot gets shorter', () => {
    expect(compactLevelFor(300)).toBe(1);
    expect(compactLevelFor(286)).toBe(2); // 1440×900
    expect(compactLevelFor(251)).toBe(3); // 1280×800
  });
  it('never goes past the last level', () => {
    expect(compactLevelFor(0)).toBe(3);
  });
});

import { calcRemainingPct } from '../../../src/renderer/components/nodes/PomoNode/display';
describe('calcRemainingPct never returns NaN', () => {
  it('a zero or broken session length reads as nothing left, not NaN', () => {
    expect(calcRemainingPct('running', 0, 0)).toBe(0);
    expect(calcRemainingPct('paused', Number.NaN, 25 * 60_000)).toBe(0);
    expect(calcRemainingPct('running', 12.5 * 60_000, 25 * 60_000)).toBe(50);
    expect(calcRemainingPct('idle', 0, 0)).toBe(100);
  });
});

import { readFileSync } from 'node:fs';
import { fitScale } from '../../../src/renderer/components/nodes/PomoNode/FaceFit';
import { MIN_WINDOW } from '../../../src/renderer/components/Station/minSize';
// Owner, 2026-12-09: the Timer's digits were still cut off at the top in a
// short window (face 152 px tall at a 0.45 floor in 45 px of room).
describe('the Timer face always fits its room', () => {
  it('scales down exactly enough, with no floor that lets it overflow', () => {
    expect(fitScale(100, 200)).toBe(1);
    const s = fitScale(152, 45);
    expect(s).toBeLessThan(0.45);
    expect(152 * s).toBeLessThanOrEqual(45);
    expect(fitScale(1000, 20)).toBe(0.1);
  });
  it('the face is not widened as it shrinks (its digits are sized from the width)', () => {
    const src = readFileSync('src/renderer/components/nodes/PomoNode/FaceFit.tsx', 'utf8');
    expect(src).toMatch(/width: '100%',/);
    expect(src).not.toMatch(/100 \/ scale/);
  });
  it('a window in My layout is at least 240 px tall', () => {
    expect(MIN_WINDOW.height).toBe(240);
  });
});
