import { describe, it, expect } from 'vitest';
import { besideNamePx, insideLines, laneThick, placeHabits, rowReach, rowRoom, wrappedLines, ROW_MIN_HOUR, HABIT_PX } from '../rowsLayout';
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

describe('rows: the height of a day', () => {
  it('a tall day uses what its lanes need, from the top; the rest is calm ground', () => {
    expect(rowRoom(600, 8, 24, 1, 76)).toEqual({ rail: 8, lanes: 76, strip: 24, free: 492 });
    expect(rowRoom(600, 8, 24, 5, 76)).toMatchObject({ lanes: 380, free: 188 });
    // Nothing planned: the room of one lane, so a night still has its place.
    expect(rowRoom(600, 8, 24, 0, 76).lanes).toBe(76);
  });
  it('a usual row is used whole', () => {
    expect(rowRoom(84, 8, 24, 2, 76)).toEqual({ rail: 8, lanes: 52, strip: 24, free: 0 });
  });
  it('lanes share the room, none past the thickest', () => {
    expect(laneThick(52, 2, 76)).toBe(26);
    // Beside a crowd elsewhere that day, a lone plan is still one lane.
    expect(laneThick(380, 1, 76)).toBe(76);
  });
});

describe('rows: a tall day', () => {
  it('lets a name take more lines inside its block, so it does not stand beside an empty one', () => {
    expect(insideLines(60)).toBe(2);
    expect(insideLines(150)).toBe(3);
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
