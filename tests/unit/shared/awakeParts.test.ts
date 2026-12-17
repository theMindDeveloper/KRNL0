import { describe, it, expect } from 'vitest';
import { awakeParts } from '../../../src/shared/health/sleepSpans';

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
