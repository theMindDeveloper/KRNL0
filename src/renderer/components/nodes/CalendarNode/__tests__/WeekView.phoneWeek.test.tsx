// @vitest-environment jsdom
/**
 * The phone's week (owner, 2026-12-14): on a phone the week shows about three
 * and a half days and scrolls sideways under a fixed hour column; the day
 * names and the any-time strip follow in strips of their own. The desktop,
 * the iPad and the phone on its side keep all seven days as before.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import React from 'react';
import { WeekView } from '../WeekView';
import { PhoneAddContext } from '../../../ui/PhoneAdd';
import { useBoardStore } from '../../../../store/boardStore';
import type { CalendarState, CalendarConfig } from '../types';

const state: CalendarState = { selectedDate: null, anchorDate: '2026-05-11', zoom: 2 };
const config: CalendarConfig = { view: 'week', weekStartsOn: 'monday', showHabits: true, showPomoHeatmap: true, hourRange: { start: 0, end: 24 } };

beforeEach(() => {
  useBoardStore.setState({
    board: { version: 1, schemaVersion: 2, savedAt: new Date().toISOString(), viewport: { x: 0, y: 0, zoom: 1 }, nodes: [], edges: [], layoutMode: 'canvas' },
  } as never);
  vi.stubGlobal('ResizeObserver', class { observe() { /* none */ } unobserve() { /* none */ } disconnect() { /* none */ } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
  useBoardStore.setState({ board: null });
});

describe('WeekView on a phone', () => {
  it('scrolls the days sideways with snapping, the hours fixed, and the day names in a strip that follows', () => {
    render(<PhoneAddContext.Provider value><WeekView state={state} config={config} onCommand={() => undefined} /></PhoneAddContext.Provider>);
    const grid = screen.getByTestId('calendar-grid-body');
    expect(grid.dataset['phoneWeek']).toBe('true');
    expect(grid.style.overflowX).toBe('auto');
    expect(grid.style.scrollSnapType).toBe('x mandatory');
    expect(screen.getByTestId('calendar-phone-week-row')).toBeTruthy();
    expect(screen.getByTestId('calendar-gutter').style.position).toBe('sticky');
    expect(screen.getByTestId('week-col-2026-05-11').style.scrollSnapAlign).toBe('start');
    // The day names and the any-time cells sit in strips that take the sideways scroll.
    expect(screen.getByTestId('week-col-header-2026-05-11').closest('.cal-pweek-strip')).toBeTruthy();
    expect(screen.getByTestId('calendar-anytime-2026-05-11').closest('[data-cal-anystrip]')).toBeTruthy();
  });

  it('keeps the seven-day week everywhere else (no sideways scroll, no strips)', () => {
    render(<WeekView state={state} config={config} onCommand={() => undefined} />);
    const grid = screen.getByTestId('calendar-grid-body');
    expect(grid.dataset['phoneWeek']).toBeUndefined();
    expect(grid.style.overflowX).toBe('hidden');
    expect(screen.queryByTestId('calendar-phone-week-row')).toBeNull();
    expect(screen.getByTestId('calendar-gutter').style.position).toBe('relative');
    expect(document.querySelector('.cal-pweek-strip')).toBeNull();
  });

  it('keeps the day view as it is on a phone', () => {
    render(<PhoneAddContext.Provider value><WeekView state={state} config={{ ...config, view: 'day' }} singleDay onCommand={() => undefined} /></PhoneAddContext.Provider>);
    expect(screen.getByTestId('calendar-grid-body').dataset['phoneWeek']).toBeUndefined();
    expect(screen.queryByTestId('calendar-phone-week-row')).toBeNull();
  });
});
