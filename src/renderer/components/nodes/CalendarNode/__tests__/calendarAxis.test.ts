import { describe, it, expect } from 'vitest';
import { COLUMNS, ROWS, axisOf, blockEdgeAt, dayPointAt, slotInDays, type CalendarAxis } from '../calendarAxis';

/** The same place said in time and lane, put on screen for a direction. */
const point = (axis: CalendarAxis, time: number, lane: number) => (axis.rows ? { clientX: time, clientY: lane } : { clientX: lane, clientY: time });
const rect = (axis: CalendarAxis, timeStart: number, laneStart: number, timeSize: number, laneSize: number) =>
  (axis.rows ? { left: timeStart, top: laneStart, width: timeSize, height: laneSize } : { left: laneStart, top: timeStart, width: laneSize, height: timeSize });

describe('calendar axis: names', () => {
  it('days side by side unless rows are asked for (an older board has no direction)', () => {
    expect(axisOf(undefined)).toBe(COLUMNS);
    expect(axisOf('columns')).toBe(COLUMNS);
    expect(axisOf('rows')).toBe(ROWS);
  });
  it('time is top and height in columns, left and width in rows; the lane the other two', () => {
    expect({ ...COLUMNS.time('calc(var(--rh) * 9)', 40), ...COLUMNS.lane(8, 3) }).toEqual({ top: 'calc(var(--rh) * 9)', height: 40, left: 8, right: 3 });
    expect({ ...ROWS.time('calc(var(--rh) * 9)', 40), ...ROWS.lane(8, 3) }).toEqual({ left: 'calc(var(--rh) * 9)', width: 40, top: 8, bottom: 3 });
    expect(COLUMNS.laneSized(3, 4)).toEqual({ left: 3, width: 4 });
    expect(ROWS.laneSized(3, 4)).toEqual({ top: 3, height: 4 });
  });
  it('flat corners are at the start or the end of the time', () => {
    expect(COLUMNS.corners(0, 4)).toBe('0px 0px 4px 4px');
    expect(ROWS.corners(0, 4)).toBe('0px 4px 4px 0px');
  });
  it('a block is as wide or as high as it lasts', () => {
    expect(COLUMNS.box(50, 120)).toEqual({ width: 120, height: 50 });
    expect(ROWS.box(50, 120)).toEqual({ width: 50, height: 120 });
  });
  it('scrolls the side the hours lie on', () => {
    const el = { scrollTop: 0, scrollLeft: 0, clientWidth: 300, clientHeight: 200, scrollWidth: 1200, scrollHeight: 900 };
    COLUMNS.setScrollPos(el, 50);
    ROWS.setScrollPos(el, 70);
    expect([el.scrollTop, el.scrollLeft]).toEqual([50, 70]);
    expect([COLUMNS.viewSize(el), COLUMNS.contentSize(el), ROWS.viewSize(el), ROWS.contentSize(el)]).toEqual([200, 900, 300, 1200]);
  });
});

describe.each([['columns', COLUMNS], ['rows', ROWS]] as const)('calendar axis: pointer, %s', (_name, axis) => {
  const day = rect(axis, 100, 40, 24 * 30, 200);

  it('a point is a minute and a place across the day', () => {
    const at = dayPointAt(axis, day, 1, 30, point(axis, 100 + 9.5 * 30, 40 + 50));
    expect(at.minute).toBeCloseTo(570);
    expect(at.frac).toBeCloseTo(0.25);
    expect(at.lanePx).toBeCloseTo(50);
  });
  it('on a zoomed canvas the screen px are undone', () => {
    const small = rect(axis, 100, 40, 24 * 30 * 0.5, 100);
    const at = dayPointAt(axis, small, 0.5, 30, point(axis, 100 + 9.5 * 15, 40 + 25));
    expect(at.minute).toBeCloseTo(570);
    expect(at.lanePx).toBeCloseTo(50);
  });
  it('before 00:00 is 00:00', () => {
    expect(dayPointAt(axis, day, 1, 30, point(axis, 20, 60)).minute).toBe(0);
  });
  it('finds the start and the end edge, and neither beside the block', () => {
    const block = rect(axis, 300, 40, 60, 50);
    const zone = { start: 7, end: 7 };
    expect(blockEdgeAt(axis, block, zone, point(axis, 303, 60))).toBe('start');
    expect(blockEdgeAt(axis, block, zone, point(axis, 330, 60))).toBeNull();
    expect(blockEdgeAt(axis, block, zone, point(axis, 357, 60))).toBe('end');
    expect(blockEdgeAt(axis, block, zone, point(axis, 375, 60))).toBeNull();
    expect(blockEdgeAt(axis, block, { start: 0, end: 7 }, point(axis, 303, 60))).toBeNull();
  });
  it('the slot is the day and minute under the point, none outside the days', () => {
    const box = (lane: number) => { const r = rect(axis, 0, lane, 24 * 40, 100); return { l: r.left, t: r.top, r: r.left + r.width, b: r.top + r.height }; };
    const days = [{ day: 'mon', box: box(0) }, { day: 'tue', box: box(101) }];
    const at = (time: number, lane: number) => { const p = point(axis, time, lane); return slotInDays(axis, days, 40, p.clientX, p.clientY); };
    expect(at(10 * 40, 150)).toEqual({ day: 'tue', min: 600 });
    expect(at(24 * 40, 50)).toEqual({ day: 'mon', min: 1439 });
    expect(at(10 * 40, 400)).toBeNull();
    expect(slotInDays(axis, days, 0, 10, 10)).toBeNull();
  });
});
