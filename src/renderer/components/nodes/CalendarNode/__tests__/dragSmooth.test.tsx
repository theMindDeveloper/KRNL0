// @vitest-environment jsdom
/**
 * Owner, 2026-12-13: "when you drag a task ... into the calendar, it's
 * extremely stuttery ... moving it from a day to another day is really
 * laggy". Two causes, both guarded here:
 *  - the drag told the Calendar its hover and preview on every frame, and a
 *    state setter called with the value it already had still re-drew the
 *    whole week (about one full WeekView render per pointer move);
 *  - what the eye followed was the snapped ghost, which jumps a step (and a
 *    whole day column) at a time. The block is now lifted and follows the
 *    pointer 1:1; the snapped ghost is the landing mark, and the drop lands
 *    exactly on it.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import React, { Profiler } from 'react';
import { WeekView } from '../WeekView';
import { useBoardStore } from '../../../../store/boardStore';
import { calendarGhost, setCalendarGhost, type GhostSpec } from '../DropGhost';
import { HOUR_PX, mockCalendarLayout, nextFrame, release } from './calendarLayout';
import type { CalendarState, CalendarConfig } from '../types';

const state: CalendarState = { selectedDate: null, anchorDate: '2026-05-11', zoom: 1 };
const config: CalendarConfig = { view: 'week', weekStartsOn: 'monday', showHabits: true, showPomoHeatmap: true, hourRange: { start: 0, end: 24 } };
function task(id: string, scheduledFor: string, plannedMin: number) {
  return {
    id, kind: 'todo.task', position: { x: 0, y: 0 }, isMother: false,
    state: {
      text: id, done: false, scheduledFor, durationMin: plannedMin, eta: '', sequenceNumber: 1, layer: 0,
      createdAt: '2026-05-01T00:00:00.000Z', parentTodoId: 'todo-1', parentTaskId: null, todoItemId: null,
      pomoSessionsCompleted: 0, plannedMin, secondsAccumulated: 0, currentSessionElapsedSec: 0, kind: 'event' as const,
    },
    config: { showDuration: true },
  };
}
const seed = (nodes: unknown[]) => useBoardStore.setState({ board: { version: 1, schemaVersion: 2, savedAt: '', viewport: { x: 0, y: 0, zoom: 1 }, nodes: nodes as never, edges: [], layoutMode: 'canvas' } });
const move = (x: number, y: number) => window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y }));
const blockEl = () => document.querySelector<HTMLElement>('[data-testid="task-block-t-a"]')!;
const liftEl = () => document.querySelector<HTMLElement>('[data-testid="carry-lift"]');
const liftAt = (): [number, number] => {
  const m = /translate3d\(([-\d.]+)px, ([-\d.]+)px/.exec(liftEl()?.style.transform ?? '');
  return m ? [Number(m[1]), Number(m[2])] : [NaN, NaN];
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-10T08:00:00'));
});
afterEach(() => { vi.useRealTimers(); cleanup(); setCalendarGhost(null); useBoardStore.setState({ board: null }); vi.restoreAllMocks(); });

describe('moving a block re-draws nothing in React', () => {
  it('pointer moves across slots and days: the week is not rendered again', async () => {
    seed([task('t-a', '2026-05-14T10:00', 60)]);
    let renders = 0;
    render(
      <Profiler id="week" onRender={() => { renders++; }}>
        <WeekView state={state} config={config} onCommand={() => undefined} />
      </Profiler>,
    );
    const restore = mockCalendarLayout();
    try {
      fireEvent.pointerDown(blockEl(), { button: 0, clientX: 350, clientY: 10.25 * HOUR_PX });
      move(350, 11 * HOUR_PX);
      // The start (the original steps back) may render once.
      await act(async () => { await nextFrame(); });
      const afterStart = renders;
      for (let k = 0; k < 12; k++) {
        move(350 - k * 20, 11 * HOUR_PX + k * 7);
        await act(async () => { await nextFrame(); });
      }
      expect(calendarGhost()?.day).toBe('2026-05-12');
      expect(renders).toBe(afterStart);
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    } finally { restore(); }
  });
});

describe('a step of a drag changes characters, never elements or test ids', () => {
  // Owner, 2026-12-13 ("still very, very laggy"): measured in the app, each
  // replaced text, added <svg> or changed data-testid made Chromium re-check
  // the page's :has() rules over the whole board (about 50 ms each), and the
  // ghost, its time line and the lifted block did that on every step.
  it('moving across slots and days adds or removes no node and changes no test id', async () => {
    seed([task('t-a', '2026-05-14T10:00', 60)]);
    render(<WeekView state={state} config={config} onCommand={() => undefined} />);
    const restore = mockCalendarLayout();
    try {
      fireEvent.pointerDown(blockEl(), { button: 0, clientX: 350, clientY: 10.25 * HOUR_PX });
      move(356, 10.3 * HOUR_PX);
      await act(async () => { await nextFrame(); });
      expect(liftEl()?.style.visibility).toBe('visible');
      const nodes: MutationRecord[] = [];
      const ids: MutationRecord[] = [];
      const texts: MutationRecord[] = [];
      const mo = new MutationObserver((rs) => {
        for (const r of rs) {
          if (r.type === 'childList') nodes.push(r);
          else if (r.type === 'attributes') ids.push(r);
          else texts.push(r);
        }
      });
      mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-testid'], characterData: true });
      for (let k = 0; k < 14; k++) {
        move(356 - k * 22, 10.3 * HOUR_PX + k * 9);
        await act(async () => { await nextFrame(); });
      }
      const seen = mo.takeRecords();
      mo.disconnect();
      for (const r of seen) (r.type === 'childList' ? nodes : r.type === 'attributes' ? ids : texts).push(r);
      // It crossed days (Thursday to Monday) and slots.
      expect(calendarGhost()?.day).toBe('2026-05-11');
      // The times did change (characters in the text nodes that were there).
      expect(texts.length).toBeGreaterThan(0);
      expect(nodes).toHaveLength(0);
      expect(ids).toHaveLength(0);
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    } finally { restore(); }
  });
});

describe('the block follows the pointer; the snap is the landing mark', () => {
  it('lifted at the spot it was grabbed by, it moves exactly with the pointer; the ghost is the landing mark', async () => {
    seed([task('t-a', '2026-05-14T10:00', 60)]);
    render(<WeekView state={state} config={config} onCommand={() => undefined} />);
    const restore = mockCalendarLayout();
    try {
      fireEvent.pointerDown(blockEl(), { button: 0, clientX: 350, clientY: 10.25 * HOUR_PX });
      move(356, 10.3 * HOUR_PX);
      await act(async () => { await nextFrame(); });
      expect(liftEl()?.style.visibility).toBe('visible');
      const [x1, y1] = liftAt();
      // A few pixels: the snapped ghost has not moved, the lifted block has.
      move(359.5, 10.3 * HOUR_PX + 1.5);
      await act(async () => { await nextFrame(); });
      const [x2, y2] = liftAt();
      expect(x2 - x1).toBeCloseTo(3.5, 5);
      expect(y2 - y1).toBeCloseTo(1.5, 5);
      expect(calendarGhost()).toMatchObject({ day: '2026-05-14', landing: true });
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
      expect(liftEl()?.style.visibility).toBe('hidden');
    } finally { restore(); }
  });

  it('let go: it lands exactly where the landing mark showed, and the lifted block is gone', async () => {
    seed([task('t-a', '2026-05-14T10:00', 60)]);
    const onCommand = vi.fn();
    render(<WeekView state={state} config={config} onCommand={onCommand} />);
    const restore = mockCalendarLayout();
    try {
      fireEvent.pointerDown(blockEl(), { button: 0, clientX: 350, clientY: 10.25 * HOUR_PX });
      move(150, 12.4 * HOUR_PX);
      await act(async () => { await nextFrame(); });
      const shown = calendarGhost() as GhostSpec;
      expect(shown.landing).toBe(true);
      await act(async () => { await release(150, 12.4 * HOUR_PX); });
      const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      expect(onCommand).toHaveBeenCalledWith('calendar.schedule', expect.objectContaining({ taskId: 't-a', scheduledFor: `${shown.day}T${hm(shown.startMin)}` }));
      expect(liftEl()?.style.visibility).toBe('hidden');
    } finally { restore(); }
  });

  it('an edge pulled is not lifted (the block stretches itself)', async () => {
    seed([task('t-a', '2026-05-14T10:00', 60)]);
    render(<WeekView state={state} config={config} onCommand={() => undefined} />);
    const restore = mockCalendarLayout();
    try {
      vi.spyOn(blockEl(), 'getBoundingClientRect').mockReturnValue({ left: 300, right: 400, top: 400, bottom: 440, width: 100, height: 40, x: 300, y: 400, toJSON: () => ({}) } as DOMRect);
      fireEvent.pointerDown(blockEl(), { button: 0, clientX: 350, clientY: 439 });
      move(350, 12 * HOUR_PX);
      await act(async () => { await nextFrame(); });
      expect(liftEl()?.style.visibility ?? 'hidden').toBe('hidden');
      expect(calendarGhost()?.landing).toBeUndefined();
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    } finally { restore(); }
  });
});
