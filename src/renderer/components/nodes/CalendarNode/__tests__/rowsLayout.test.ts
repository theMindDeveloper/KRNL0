import { describe, it, expect } from 'vitest';
import { besideNamePx, insideLines, namingDay, placeHabits, rowReach, stacksOf, wrappedLines, ROW_MIN_HOUR, HABIT_PX } from '../rowsLayout';
import { dragStepFor } from '../calendarDrag';
import { sleepFitRows } from '../sleepFit';

describe('rows: names', () => {
  it('wraps whole words, and says when a word alone is too wide', () => {
    expect(wrappedLines('Gym', 40)).toBe(1);
    expect(wrappedLines('Call with Sam', 60)).toBe(2);
    expect(wrappedLines('Algorithms', 40)).toBe(Infinity);
  });
  it('a name stays in its block when it fits there', () => {
    expect(rowReach(600, 660, 52, 'Gym')).toMatchObject({ from: 600, to: 660, name: 'inside' });
    // A long block always keeps it, however long the name.
    expect(rowReach(600, 900, 52, 'A very long name that goes on and on for many more words than fit').name).toBe('inside');
  });
  it('a short block has its name after it, and the lane plan keeps that room free', () => {
    const r = rowReach(600, 615, 52, 'Groceries');
    expect(r.name).toBe('after');
    expect(((r.to - 615) / 60) * 52).toBeGreaterThanOrEqual(besideNamePx('Groceries'));
  });
  it('at the very end of the day the name goes before it', () => {
    const r = rowReach(1420, 1435, 52, 'Last thing');
    expect(r).toMatchObject({ to: 1435, name: 'before' });
    expect(r.from).toBeLessThan(1420);
  });
  it('an hour is wide enough for the 5-minute step', () => {
    expect(dragStepFor(ROW_MIN_HOUR)).toBe(5);
  });
});

describe('rows: the foot of a day', () => {
  const at = (from: number, to: number, lanes = 1) => ({ from, to, lanes });
  it('plans reach the day\'s line; a habit lies over them, as in a column', () => {
    expect(stacksOf([at(540, 600), at(700, 760)], [{ from: 550, to: 600 }], 70, 24).map((g) => g.keep)).toEqual([0, 0]);
    // Two lanes with room for a name and a habit.
    expect(stacksOf([at(540, 600, 2), at(550, 620, 2)], [{ from: 550, to: 600 }], 120, 24)[0]!.keep).toBe(0);
  });
  it('only a stack of thin lanes keeps its foot free, and only where a habit is', () => {
    const stack = [at(540, 600, 3), at(550, 620, 3), at(560, 640, 3)];
    expect(stacksOf(stack, [{ from: 600, to: 650 }], 70, 24)).toEqual([{ from: 540, to: 640, keep: 24 }]);
    expect(stacksOf(stack, [{ from: 700, to: 720 }], 70, 24)[0]!.keep).toBe(0);
  });
  it('one day of the week says a habit\'s name: today, else the next, else the last before', () => {
    const days = ['1', '2', '3', '4'];
    expect(namingDay(days, () => true, '3')).toBe('3');
    expect(namingDay(days, (d) => d === '1' || d === '4', '2')).toBe('4');
    expect(namingDay(days, (d) => d === '1', '3')).toBe('1');
    expect(namingDay(days, () => true, '0')).toBe('1');
    expect(namingDay(days, () => false, '2')).toBeUndefined();
  });
});

describe('rows: a tall day', () => {
  it('lets a name take more lines inside its block, so it does not stand beside an empty one', () => {
    expect(insideLines(60)).toBe(2);
    expect(insideLines(96)).toBe(3);
    const name = 'Outline thesis chapter 3';
    expect(rowReach(570, 660, 52, name).name).toBe('after');
    expect(rowReach(570, 660, 52, name, 3).name).toBe('inside');
  });
});

describe('rows: habits', () => {
  const at = (id: string, startMin: number, namePx = 90) => ({ id, startMin, namePx });
  it('shows a name where the next habit leaves room, the tick alone where not', () => {
    const { spots, lanes } = placeHabits([at('a', 420), at('b', 480), at('c', 900)], 52);
    expect(lanes).toBe(1);
    expect(spots.get('a')!.named).toBe(false);
    expect(spots.get('b')!.named).toBe(true);
    expect(spots.get('c')!.named).toBe(true);
  });
  it('two at the same time stand above each other, never on top of each other', () => {
    const { spots, lanes } = placeHabits([at('a', 420), at('b', 420), at('c', 430)], 52);
    expect(lanes).toBe(3);
    expect(new Set([...spots.values()].map((s) => s.lane)).size).toBe(3);
  });
  it('the last one keeps inside the day', () => {
    expect(placeHabits([at('a', 1430)], 52).spots.get('a')!.named).toBe(false);
    expect(HABIT_PX).toBeGreaterThan(0);
  });
});

describe('rows: a night', () => {
  it('keeps its words over the stages in a usual row', () => {
    const f = sleepFitRows({ long: 370, thick: 76, graph: true, main: true, nap: false, name: 'Sleep' });
    expect(f.band).toBeGreaterThanOrEqual(12);
    expect(f.withTimes).toBe(true);
    expect(76 - f.band).toBeGreaterThanOrEqual(36);
  });
  it('a thin row has the length only, a tall one the stages by name', () => {
    expect(sleepFitRows({ long: 370, thick: 44, graph: true, main: true, nap: false, name: 'Sleep' }).withTimes).toBe(false);
    expect(sleepFitRows({ long: 370, thick: 600, graph: true, main: true, nap: false, name: 'Sleep' }).withKey).toBe(true);
  });
});
