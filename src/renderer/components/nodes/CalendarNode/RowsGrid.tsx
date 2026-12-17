// The Calendar's days under each other (calendar-clock-visuals F95-F104): one
// box that scrolls, with the scale of hours kept at its top and the days'
// names kept at its left. It only places things: what a day shows is drawn by
// WeekView, the same for both directions.

import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { ROW_PAD, ROW_SCALE_H } from './rowsLayout';
import type { Css } from './calendarAxis';

export interface RowsGridProps {
  days: readonly string[];
  namesWidth: number;
  anyWidth: number;
  /** 24 hours, as CSS. */
  hoursLength: Css;
  /** Over the names: the week's number, or the hour pager. */
  corner: ReactNode;
  /** The hours' labels, placed from 00:00. */
  scale: ReactNode;
  onScaleDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  /** A day's name; null for a single day (the header names it). */
  name: ((day: string) => ReactNode) | null;
  anyTime: (day: string) => ReactNode;
  hours: (day: string) => ReactNode;
  /** Over all days: what is being carried. */
  overlay: ReactNode;
}

export function RowsGrid({ days, namesWidth, anyWidth, hoursLength, corner, scale, onScaleDown, name, anyTime, hours, overlay }: RowsGridProps) {
  return (
    <div className="cal-rows" style={{ ['--names' as string]: `${namesWidth}px`, ['--any' as string]: `${anyWidth}px` }}>
      <div className="cal-rows__top" style={{ height: ROW_SCALE_H }}>
        <div className="cal-rows__corner">{corner}</div>
        <div
          data-testid="calendar-gutter"
          className="cal-rows__scale nodrag"
          title="Drag left or right to zoom the hours (or pinch, or Ctrl + scroll)"
          onPointerDown={onScaleDown}
          style={{ width: hoursLength, margin: `0 ${ROW_PAD}px` }}
        >
          {scale}
        </div>
      </div>
      {days.map((day) => (
        <div key={day} className="cal-rows__day">
          <div className="cal-rows__name">{name?.(day)}</div>
          <div className="cal-rows__any">{anyTime(day)}</div>
          {hours(day)}
        </div>
      ))}
      {overlay}
    </div>
  );
}
