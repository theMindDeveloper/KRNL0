import { describe, it, expect } from 'vitest';
import { addableAround, awakeParts } from '../../../src/shared/health/sleepSpans';

// The recorded line of a day runs from waking up, around naps, to now.
describe('awakeParts', () => {
  const at = (startMin: number, endMin: number) => ({ startMin, endMin });
  it('starts where the night ended and stops now', () => {
    expect(awakeParts([at(0, 430)], 856)).toEqual([{ from: 430, to: 856 }]);
  });
  it('leaves a nap out, and the next night', () => {
    expect(awakeParts([at(1390, 1440), at(0, 430), at(900, 960)], 1440)).toEqual([{ from: 430, to: 900 }, { from: 960, to: 1390 }]);
  });
  it('a day without sleep data is whole; asleep until now there is none', () => {
    expect(awakeParts([], 600)).toEqual([{ from: 0, to: 600 }]);
    expect(awakeParts([at(0, 430)], 300)).toEqual([]);
  });
  it('no slivers between two pieces of one night', () => {
    expect(awakeParts([at(0, 200), at(203, 430)], 600)).toEqual([{ from: 430, to: 600 }]);
  });
});

// One rule for the Calendar and the Clock: they are two pictures of one day.
describe('addableAround', () => {
  const day = new Date(2026, 11, 17).getTime();
  const iso = (min: number) => new Date(day + min * 60_000).toISOString();
  const night = { start: iso(-13), end: iso(430), nap: false, minutesAsleep: 413 };
  const nap = { start: iso(780), end: iso(820), nap: true, minutesAsleep: 35 };
  it('nothing starts on sleep', () => {
    expect(addableAround([night], day, 240, 900)).toBeNull();
    expect(addableAround([nap], day, 800, 900)).toBeNull();
  });
  it('from the past it reaches back to waking up, on to the nap, and never past now', () => {
    expect(addableAround([night, nap], day, 600, 900)).toEqual({ from: 430, to: 780 });
    expect(addableAround([night, nap], day, 850, 900)).toEqual({ from: 820, to: 900 });
  });
  it('ahead of now it is free', () => {
    expect(addableAround([night], day, 1000, 900)).toEqual({ from: 430, to: Infinity });
    expect(addableAround([], day, 1000, 900)).toEqual({ from: -Infinity, to: Infinity });
  });
});
