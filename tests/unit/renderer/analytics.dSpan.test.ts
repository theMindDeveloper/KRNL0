// A period's label never reads backwards (owner, 2026-12-13: "15 Dec – 13 Dec" for a year-long span).
import { describe, it, expect } from 'vitest';
import { dSpan } from '../../../src/renderer/components/nodes/AnalyticsNode/kit';

describe('dSpan', () => {
  it('names the days only when both ends are in the same year', () => {
    expect(dSpan('2026-12-07', '2026-12-13')).toBe('7 Dec – 13 Dec');
  });
  it('gives each end its year when the span crosses a New Year', () => {
    expect(dSpan('2025-12-15', '2026-12-13')).toBe('15 Dec 2025 – 13 Dec 2026');
    expect(dSpan('2025-12-29', '2026-01-04')).toBe('29 Dec 2025 – 4 Jan 2026');
  });
});
