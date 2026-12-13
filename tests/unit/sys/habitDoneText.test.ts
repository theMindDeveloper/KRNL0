// 0.21.1: "1 done of 4 due (0%)" read as a wrong sum; the rate counts check-ins on due days only.
import { describe, expect, it } from 'vitest';
import { habitDoneText } from '../../../src/sys/commands/analyticsReads';

describe('habit check-ins in words (0.21.1)', () => {
  it('a check-in on a day that was not due is named apart', () => {
    expect(habitDoneText({ done: 1, doneOnDue: 0, due: 4, rate: 0 })).toBe('0 of 4 due days done (0%) · 1 more on other days');
  });
  it('the numbers agree with the rate', () => {
    expect(habitDoneText({ done: 3, doneOnDue: 1, due: 5, rate: 0.2 })).toBe('1 of 5 due days done (20%) · 2 more on other days');
    expect(habitDoneText({ done: 2, doneOnDue: 2, due: 2, rate: 1 })).toBe('2 of 2 due days done (100%)');
  });
  it('a habit with nothing due just counts', () => {
    expect(habitDoneText({ done: 3, doneOnDue: 0, due: 0, rate: null })).toBe('3 done');
  });
});
