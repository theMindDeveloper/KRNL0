// Owner, 2026-12-09: "when the calendar is small … I'm trying to start it at
// 8:30, but it's not snapping to 8:30". A drag steps by 5 minutes wherever 5
// minutes can be aimed at (owner, 2026-11-24: "15 was too coarse"), by 15 or
// 30 in a small Calendar, so a half hour can always be hit; another block's
// edge never pulls further than half a step.
import { describe, expect, it } from 'vitest';
import { dragStepFor, dragTarget, MIN_STEP_PX } from '../../../src/renderer/components/nodes/CalendarNode/calendarDrag';

describe('dragStepFor', () => {
  it('5 minutes in a normal Calendar (56 px an hour), 15 then 30 as it gets small', () => {
    expect(dragStepFor(56)).toBe(5);
    expect(dragStepFor(30)).toBe(15);
    expect(dragStepFor(12)).toBe(30);
    // A size that could not be measured: the usual 5 minutes.
    expect(dragStepFor(0)).toBe(5);
    expect(dragStepFor(Number.NaN)).toBe(5);
  });
  it('a step is at least MIN_STEP_PX on screen unless it is already 30 minutes', () => {
    for (const h of [8, 16, 24, 40, 56, 90, 140]) {
      const s = dragStepFor(h);
      if (s < 30) expect(s * (h / 60)).toBeGreaterThanOrEqual(MIN_STEP_PX);
    }
  });
  it('in a small Calendar a plan dropped near 8:30 lands on 8:30', () => {
    const t = dragTarget({ mode: 'move', origin: null, startMin: null, now: { day: '2026-12-09', min: 8 * 60 + 37 }, lenMin: 60, gran: dragStepFor(12), dayChange: false });
    expect(t.startMin).toBe(8 * 60 + 30);
  });
});
