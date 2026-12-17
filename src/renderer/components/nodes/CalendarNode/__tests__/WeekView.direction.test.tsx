// @vitest-environment jsdom
/**
 * calendar-clock-visuals F95–F104 — the same week both ways: days side by side
 * (columns) and days under each other (rows). Every gesture is said in time
 * and day and done on the screen of each direction.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, act, screen } from '@testing-library/react';
import React from 'react';
import { WeekView } from '../WeekView';
import { useBoardStore } from '../../../../store/boardStore';
import { PhoneAddContext } from '../../../ui/PhoneAdd';
import { setCalendarGhost, calendarGhost } from '../DropGhost';
import { carryIn, mockCalendarLayout, nextFrame, planItem, release, COL_PX, HOUR_PX } from './calendarLayout';
import { NOW, richBoard, richSleep } from './richBoard';
import { CALENDAR_REVEAL_EVENT } from '../../../../store/scheduleActions';
import type { CalendarConfig, CalendarState } from '../types';
import type { CalendarDirection } from '../calendarAxis';

const habitCmd = vi.fn(async (_cmd: string, _args: Record<string, unknown>) => undefined);
vi.mock('../../../../store/scheduleActions', async (orig) => ({
  ...(await orig<typeof import('../../../../store/scheduleActions')>()),
  habitMotherCommand: (cmd: string, args: Record<string, unknown>) => habitCmd(cmd, args),
}));

const config: CalendarConfig = { view: 'week', weekStartsOn: 'monday', showHabits: true, showPomoHeatmap: true, hourRange: { start: 0, end: 23 } };
const stateOf = (direction: CalendarDirection, extra: Partial<CalendarState> = {}): CalendarState => ({ selectedDate: null, anchorDate: '2026-05-13', zoom: 1, direction, ...extra });
const DAYS = ['2026-05-11', '2026-05-12', '2026-05-13', '2026-05-14', '2026-05-15', '2026-05-16', '2026-05-17'];
/** Pointer tests on the hours themselves use the view's own hour (unmeasured: 28 px), the drag engine the drawn one (40 px). */
const VIEW_HOUR = 28;

/** The screen point at a minute of a day (hourPx: which hour counts there). */
const at = (d: CalendarDirection, day: string, min: number, hourPx = HOUR_PX): { x: number; y: number } => {
  const time = (min / 60) * hourPx;
  const lane = DAYS.indexOf(day) * COL_PX + COL_PX / 2;
  return d === 'rows' ? { x: time, y: lane } : { x: lane, y: time };
};
const column = (day: string): HTMLElement => document.querySelector<HTMLElement>(`[data-cal-day="${day}"]`)!;
const onCommand = vi.fn();
let restore: () => void = () => undefined;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  useBoardStore.setState({ board: richBoard() as never });
  (window as unknown as { krnl?: unknown }).krnl = { healthSleep: async () => richSleep, onHealthChanged: () => () => undefined };
});
afterEach(() => { restore(); restore = () => undefined; vi.useRealTimers(); cleanup(); setCalendarGhost(null); useBoardStore.setState({ board: null }); onCommand.mockClear(); habitCmd.mockClear(); vi.restoreAllMocks(); delete (window as unknown as { krnl?: unknown }).krnl; });

const show = async (d: CalendarDirection, extra: Partial<CalendarState> = {}, single = false): Promise<void> => {
  render(<WeekView state={stateOf(d, extra)} config={config} singleDay={single} onCommand={onCommand} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  restore = mockCalendarLayout({ rows: d === 'rows' });
};

describe.each(['columns', 'rows'] as const)('the week in %s', (d) => {
  it('shows everything a week can hold', async () => {
    await show(d);
    for (const id of ['task-block-t1', 'task-block-t5', 'task-block-t7', 'task-block-t7-cont', 'task-block-t8', 'calendar-linked-x1', 'calendar-linked-allday-x2', 'calendar-routine-e1', 'calendar-routine-e4-spill', 'calendar-nap', 'calendar-day-only-i1', 'calendar-deadline-i2', 'calendar-gutter', 'calendar-now-time', 'now-line', 'now-line-today', 'now-line-dot', 'calendar-reality-block', 'habit-block-h1-2026-05-13']) {
      expect(document.querySelector(`[data-testid="${id}"]`), id).toBeTruthy();
    }
    for (const day of DAYS) {
      expect(column(day)).toBeTruthy();
      expect(screen.getByTestId(`week-col-header-${day}`)).toBeTruthy();
      expect(document.querySelector(`[data-cal-anytime="${day}"]`)).toBeTruthy();
    }
    expect(screen.getByTestId('calendar-grid-body').dataset['calDir']).toBe(d);
  });

  it('moves a plan to another day and time, keeping the spot it was grabbed by', async () => {
    await show(d);
    const block = screen.getByTestId('task-block-t2');
    const from = at(d, '2026-05-13', 15 * 60 + 30);
    const to = at(d, '2026-05-15', 10 * 60 + 30);
    fireEvent.pointerDown(block, { button: 0, clientX: from.x, clientY: from.y });
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: to.x, clientY: to.y }));
    await act(async () => { await nextFrame(); });
    expect(calendarGhost()).toMatchObject({ day: '2026-05-15', startMin: 600, endMin: 690 });
    await act(async () => { await release(to.x, to.y); });
    expect(onCommand).toHaveBeenCalledWith('calendar.schedule', expect.objectContaining({ taskId: 't2', scheduledFor: '2026-05-15T10:00' }));
  });

  it('reads nothing from the page while a plan is carried (measured once, when it starts)', async () => {
    await show(d);
    const from = at(d, '2026-05-13', 15 * 60 + 30);
    fireEvent.pointerDown(screen.getByTestId('task-block-t2'), { button: 0, clientX: from.x, clientY: from.y });
    const go = async (min: number): Promise<void> => {
      const p = at(d, '2026-05-15', min);
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: p.x, clientY: p.y }));
      await act(async () => { await nextFrame(); });
    };
    await go(600);
    const read = vi.mocked(HTMLElement.prototype.getBoundingClientRect);
    const before = read.mock.calls.length;
    for (const min of [620, 640, 700, 760]) await go(min);
    expect(read.mock.calls.length).toBe(before);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('a search result or "Show on calendar" scrolls its hours into view', async () => {
    await show(d, { zoom: 4 });
    const grid = screen.getByTestId('calendar-grid-body');
    act(() => { window.dispatchEvent(new CustomEvent(CALENDAR_REVEAL_EVENT, { detail: { startISO: '2026-05-15T15:00:00' } })); });
    expect(d === 'rows' ? grid.scrollLeft : grid.scrollTop).toBe(14 * VIEW_HOUR * 4);
    expect(d === 'rows' ? grid.scrollTop : grid.scrollLeft).toBe(0);
  });

  it('a click on the recorded line opens what was recorded', async () => {
    await show(d);
    const p = at(d, '2026-05-12', 12 * 60, VIEW_HOUR);
    const line = d === 'rows' ? { x: p.x, y: p.y - COL_PX / 2 + 4 } : { x: p.x - COL_PX / 2 + 4, y: p.y };
    fireEvent.click(column('2026-05-12'), { clientX: line.x, clientY: line.y });
    expect(screen.getByTestId('calendar-reality-popup').textContent).toContain('recorded');
  });

  it('a plan from outside lands at the slot under the pointer', async () => {
    await show(d);
    const to = at(d, '2026-05-16', 12 * 60);
    await act(async () => { await carryIn(planItem('t3', 60), to); });
    expect(onCommand).toHaveBeenCalledWith('calendar.schedule', expect.objectContaining({ taskId: 't3', scheduledFor: '2026-05-16T12:00' }));
  });

  it('pulls the end of an event', async () => {
    await show(d);
    // Thursday 14:00–15:30: just before its end.
    const p = at(d, '2026-05-14', 15 * 60 + 30, VIEW_HOUR);
    const edge = d === 'rows' ? { x: p.x - 2, y: p.y - COL_PX / 2 + 10 } : { x: p.x - COL_PX / 2 + 10, y: p.y - 2 };
    fireEvent.pointerDown(column('2026-05-14'), { button: 0, clientX: edge.x, clientY: edge.y });
    const to = d === 'rows' ? { x: edge.x + HOUR_PX, y: edge.y } : { x: edge.x, y: edge.y + HOUR_PX };
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: to.x, clientY: to.y }));
    await act(async () => { await nextFrame(); });
    await act(async () => { await release(to.x, to.y); });
    const set = habitCmd.mock.calls.find((c) => c[0] === 'habit.setSchedule');
    expect(set?.[1]).toMatchObject({ habitId: 'e1', schedule: { timeOfDay: '14:00', durationMin: 150 } });
  });

  it('time asleep is not time to add: no box starts on a nap', async () => {
    await show(d);
    const a = at(d, '2026-05-14', 13 * 60 + 20, VIEW_HOUR);
    fireEvent.pointerDown(column('2026-05-14'), { button: 0, clientX: a.x, clientY: a.y });
    act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: a.x + 40, clientY: a.y + 40 })); });
    expect(screen.queryByTestId('cal-drag-box')).toBeNull();
    act(() => { window.dispatchEvent(new MouseEvent('pointerup', { clientX: a.x + 40, clientY: a.y + 40 })); });
  });

  it('dragging over empty time draws a box, into the next day too', async () => {
    await show(d);
    const a = at(d, '2026-05-16', 20 * 60, VIEW_HOUR);
    const b = at(d, '2026-05-17', 2 * 60, VIEW_HOUR);
    fireEvent.pointerDown(column('2026-05-16'), { button: 0, clientX: a.x, clientY: a.y });
    act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: b.x, clientY: b.y })); });
    expect(column('2026-05-16').querySelector('[data-testid="cal-drag-box"]')!.textContent).toBe('20:00 → 02:00');
    expect(column('2026-05-17').querySelector('[data-testid="cal-drag-box-more"]')).toBeTruthy();
    act(() => { window.dispatchEvent(new MouseEvent('pointerup', { clientX: b.x, clientY: b.y })); });
    expect(screen.getByTestId('cal-drag-when').textContent).toContain('20:00 → 02:00');
  });

  it('a right-click and a double-click know the time under them', async () => {
    await show(d);
    const p = at(d, '2026-05-17', 13 * 60 + 2, VIEW_HOUR);
    fireEvent.contextMenu(column('2026-05-17'), { clientX: p.x, clientY: p.y });
    expect(document.body.textContent).toContain('13:00');
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.doubleClick(column('2026-05-17'), { clientX: p.x, clientY: p.y });
    expect(screen.getByTestId('event-card').textContent).toContain('Sun 17');
  });

  it('pointing at a night shows its stages, once stages are asked for (hidden at first)', async () => {
    await show(d, { layers: { sleepStages: true } as never });
    const p = at(d, '2026-05-13', 3 * 60, VIEW_HOUR);
    // (jsdom has no PointerEvent: the pointer's kind is put on the event.)
    const move = new MouseEvent('pointermove', { bubbles: true, clientX: p.x, clientY: p.y });
    Object.defineProperty(move, 'pointerType', { value: 'mouse' });
    fireEvent(column('2026-05-13'), move);
    // The whole night: its piece after midnight and the one before it.
    const peeked = [...document.querySelectorAll<HTMLElement>('[data-night][data-peek]')];
    expect(peeked.map((n) => n.closest<HTMLElement>('[data-cal-day]')!.dataset['calDay'])).toEqual(['2026-05-12', '2026-05-13']);
    expect(peeked[1]!.querySelector('.sb')!.classList.contains('sb--lying')).toBe(d === 'rows');
  });

  it('the menu has one switch for the direction: a click changes it (Easy too)', async () => {
    useBoardStore.setState({ board: { ...(richBoard() as object), uiMode: 'easy' } as never });
    const menuRef: { current: ((x: number, y: number) => void) | null } = { current: null };
    render(<WeekView state={stateOf(d)} config={config} onCommand={onCommand} menuRef={menuRef} />);
    act(() => menuRef.current!(10, 10));
    const item = screen.getByTestId('calendar-menu-direction');
    expect(item.textContent).toContain('Days under each other');
    act(() => { fireEvent.click(item); });
    expect(onCommand).toHaveBeenCalledWith('calendar.setDirection', { direction: d === 'rows' ? 'columns' : 'rows' });
  });
});

describe('a narrow single day, side by side', () => {
  it('keeps its list, and the note about the other calendars beside a deadline', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    // Thursday has a deadline and nothing from the other calendar.
    await show('columns', { anchorDate: '2026-05-14' }, true);
    expect(document.querySelector('[data-testid="calendar-agenda"]')).toBeTruthy();
    expect(document.body.textContent).toContain('Nothing from Work');
  });
});

describe('only in rows', () => {
  it('a short plan is as long as its time, its name beside it; a habit is its tick only', async () => {
    await show('rows');
    const tiny = screen.getByTestId('task-block-t8');
    expect(tiny.querySelector('.cal-beside')!.textContent).toContain('Tiny');
    expect(parseFloat(tiny.style.width)).toBeLessThanOrEqual(0.5 * VIEW_HOUR);
    expect(screen.getByTestId('habit-block-h1-2026-05-13').dataset['iconOnly']).toBe('true');
  });

  it('no name is turned, cut to a letter or left out, and overlapping plans lie in lanes of their own', async () => {
    await show('rows');
    expect(document.querySelector('.cal-letter')).toBeNull();
    expect(document.querySelector('[data-cal-dir="rows"]')!.innerHTML).not.toContain('writing-mode');
    for (const [id, name] of [['t2', 'Algorithms exercise'], ['t3', 'Read chapter B'], ['t4', 'Call mum'], ['t8', 'Tiny'], ['t6', 'Done thing']] as const) {
      expect(screen.getByTestId(`task-block-${id}`).textContent, id).toContain(name);
    }
    const lanes = ['t2', 't3', 't4'].map((id) => screen.getByTestId(`task-block-${id}`));
    expect(new Set(lanes.map((b) => b.style.top)).size).toBe(3);
  });

  it('places a block by left and width, across the day by its lane (a plan uses the height its day has)', async () => {
    await show('rows');
    const b = screen.getByTestId('task-block-t2').style;
    expect(b.left).toBe(`${15 * VIEW_HOUR}px`);
    expect(b.width).toBe(`${1.5 * VIEW_HOUR - 3}px`);
    expect(b.top).toContain('calc(');
    expect(b.bottom).toContain('calc(');
    expect(b.height).toBe('');
  });

  it('a day with many plans beside each other is thicker', async () => {
    await show('rows');
    expect(parseFloat(column('2026-05-13').style.minHeight)).toBeGreaterThan(parseFloat(column('2026-05-17').style.minHeight));
  });

  it('a lone event reaches from the top of its day to its line: it answers anywhere in between', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    await show('rows', { anchorDate: '2026-05-11' }, true);
    const rect = { left: 0, top: 0, right: 24 * VIEW_HOUR, bottom: 600, width: 24 * VIEW_HOUR, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    vi.spyOn(column('2026-05-11'), 'getBoundingClientRect').mockReturnValue(rect);
    fireEvent.contextMenu(column('2026-05-11'), { clientX: 14.5 * VIEW_HOUR, clientY: 560 });
    expect(document.body.textContent).toContain('Skip this one');
  });

  it('a single day keeps its hours (no list in a narrow window)', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    await show('rows', {}, true);
    expect(document.querySelector('[data-testid="calendar-agenda"]')).toBeNull();
    expect(column('2026-05-13')).toBeTruthy();
  });

  it('a phone shows all seven days; its sideways day strip is only for columns', async () => {
    const phone = (d: CalendarDirection) => <PhoneAddContext.Provider value={true}><WeekView state={stateOf(d)} config={config} onCommand={onCommand} /></PhoneAddContext.Provider>;
    const { unmount } = render(phone('rows'));
    expect(screen.queryByTestId('calendar-phone-week-row')).toBeNull();
    expect(document.querySelectorAll('.cal-rows__day')).toHaveLength(7);
    unmount();
    render(phone('columns'));
    expect(screen.getByTestId('calendar-phone-week-row')).toBeTruthy();
  });
});
