// The Calendar's two directions (calendar-clock-visuals F95-F104). The hours
// and the days are drawn by one view (WeekView); this file is the only place
// that knows which way they lie:
//
//  • columns (the usual one): days side by side, the hours run down;
//  • rows: days under each other, the hours run to the right.
//
// Everything else speaks of two axes and never of x and y: TIME (along the
// hours) and LANE (across one day: the recorded line, plans beside each other,
// the habits). Pure: no React, no page.

import type { CSSProperties } from 'react';

export type CalendarDirection = 'columns' | 'rows';

/** A CSS length: px as a number, or any CSS text. */
export type Css = number | string;
/** Where the pointer is, in screen px (any pointer, mouse or touch event). */
export interface ScreenPoint { clientX: number; clientY: number }
/** What is read and set of the box the hours scroll in (an element is one). */
export interface ScrollBox { scrollTop: number; scrollLeft: number; readonly clientWidth: number; readonly clientHeight: number; readonly scrollWidth: number; readonly scrollHeight: number }
/** An element's place on screen (a DOMRect is one). */
export interface ScreenRect { left: number; top: number; width: number; height: number }

export interface CalendarAxis {
  readonly direction: CalendarDirection;
  readonly rows: boolean;

  // ── CSS of something drawn in a day ──
  /** Where it starts on the hours and how long it is. */
  time(start: Css, length: Css): CSSProperties;
  /** Its distance to the day's two sides. */
  lane(start: Css, end: Css): CSSProperties;
  /** Its distance to the day's first side, and how thick it is. */
  laneSized(start: Css, thickness: Css): CSSProperties;
  /** Its corners, the two at the start of its time and the two at its end. */
  corners(start: Css, end: Css): string;
  /** The border at the end of its time. */
  endBorder(color: string): CSSProperties;
  /** A gradient's direction along the hours. */
  readonly towardsEnd: string;
  /** Moves it along the hours by so many px. */
  shift(px: number): string;
  /** The cursor on an edge that can be pulled. */
  readonly resizeCursor: string;
  /** A length along the hours and one across the day, as a width and a height. */
  box(timePx: number, lanePx: number): { width: number; height: number };

  // ── Screen places ──
  timeOf(p: ScreenPoint): number;
  laneOf(p: ScreenPoint): number;
  timeStart(r: ScreenRect): number;
  laneStart(r: ScreenRect): number;
  timeSize(r: { width: number; height: number }): number;
  laneSize(r: { width: number; height: number }): number;

  // ── The box the hours scroll in ──
  scrollPos(el: ScrollBox): number;
  setScrollPos(el: ScrollBox, px: number): void;
  viewSize(el: ScrollBox): number;
  contentSize(el: ScrollBox): number;
  scrollBy(px: number): { top?: number; left?: number; behavior: 'smooth' };
}

const px = (v: Css): string => (typeof v === 'number' ? `${v}px` : v);

export const COLUMNS: CalendarAxis = {
  direction: 'columns',
  rows: false,
  time: (top, height) => ({ top, height }),
  lane: (left, right) => ({ left, right }),
  laneSized: (left, width) => ({ left, width }),
  corners: (s, e) => `${px(s)} ${px(s)} ${px(e)} ${px(e)}`,
  endBorder: (color) => ({ borderBottomColor: color }),
  towardsEnd: 'to bottom',
  shift: (v) => `translateY(${v}px)`,
  resizeCursor: 'ns-resize',
  box: (timePx, lanePx) => ({ width: lanePx, height: timePx }),
  timeOf: (p) => p.clientY,
  laneOf: (p) => p.clientX,
  timeStart: (r) => r.top,
  laneStart: (r) => r.left,
  timeSize: (r) => r.height,
  laneSize: (r) => r.width,
  scrollPos: (el) => el.scrollTop,
  setScrollPos: (el, v) => { el.scrollTop = v; },
  viewSize: (el) => el.clientHeight,
  contentSize: (el) => el.scrollHeight,
  scrollBy: (top) => ({ top, behavior: 'smooth' }),
};

export const ROWS: CalendarAxis = {
  direction: 'rows',
  rows: true,
  time: (left, width) => ({ left, width }),
  lane: (top, bottom) => ({ top, bottom }),
  laneSized: (top, height) => ({ top, height }),
  corners: (s, e) => `${px(s)} ${px(e)} ${px(e)} ${px(s)}`,
  endBorder: (color) => ({ borderRightColor: color }),
  towardsEnd: 'to right',
  shift: (v) => `translateX(${v}px)`,
  resizeCursor: 'ew-resize',
  box: (timePx, lanePx) => ({ width: timePx, height: lanePx }),
  timeOf: (p) => p.clientX,
  laneOf: (p) => p.clientY,
  timeStart: (r) => r.left,
  laneStart: (r) => r.top,
  timeSize: (r) => r.width,
  laneSize: (r) => r.height,
  scrollPos: (el) => el.scrollLeft,
  setScrollPos: (el, v) => { el.scrollLeft = v; },
  viewSize: (el) => el.clientWidth,
  contentSize: (el) => el.scrollWidth,
  scrollBy: (left) => ({ left, behavior: 'smooth' }),
};

export const axisOf = (direction: CalendarDirection | undefined): CalendarAxis => (direction === 'rows' ? ROWS : COLUMNS);

// ── A point on a day ─────────────────────────────────────────────────────────

export interface DayPoint {
  /** Minutes from this day's 00:00 (not below 0; past 1440 below the last hour). */
  minute: number;
  /** Across the day, 0..1 (which of the plans beside each other). */
  frac: number;
  /** Across the day, in the Calendar's own px (the recorded line is so many px in). */
  lanePx: number;
}

/**
 * The minute and the lane under a screen point. `day` is the day's box on
 * screen, `scale` the canvas zoom it is drawn at, `hourPx` one hour in the
 * Calendar's own px.
 */
export function dayPointAt(axis: CalendarAxis, day: ScreenRect, scale: number, hourPx: number, p: ScreenPoint): DayPoint {
  const along = Math.max(0, axis.timeOf(p) - axis.timeStart(day)) / scale;
  const across = axis.laneOf(p) - axis.laneStart(day);
  return { minute: (along / hourPx) * 60, frac: across / Math.max(1, axis.laneSize(day)), lanePx: across / scale };
}

/** The edge of a block under a screen point: the start or the end of its time, within so many screen px; null: its body. */
export function blockEdgeAt(axis: CalendarAxis, block: ScreenRect, zone: { start: number; end: number }, p: ScreenPoint): 'start' | 'end' | null {
  const at = axis.timeOf(p) - axis.timeStart(block);
  const len = axis.timeSize(block);
  // Beside the block (a short plan's name in rows): never an edge.
  if (at < 0 || at > len) return null;
  if (len - at <= zone.end) return 'end';
  if (zone.start > 0 && at <= zone.start) return 'start';
  return null;
}

// ── Places measured once per drag ────────────────────────────────────────────

export interface Box { l: number; t: number; r: number; b: number }
export const inBox = (b: Box, x: number, y: number): boolean => x >= b.l && x <= b.r && y >= b.t && y <= b.b;
export const boxRect = (b: Box): ScreenRect => ({ left: b.l, top: b.t, width: b.r - b.l, height: b.b - b.t });

/** The day and minute under a screen point, from the days' measured boxes; null between or beside them. */
export function slotInDays(axis: CalendarAxis, days: ReadonlyArray<{ box: Box; day: string }>, hourScreenPx: number, x: number, y: number): { day: string; min: number } | null {
  const hit = days.find((d) => inBox(d.box, x, y));
  if (!hit || !(hourScreenPx > 0)) return null;
  const { minute } = dayPointAt(axis, boxRect(hit.box), 1, hourScreenPx, { clientX: x, clientY: y });
  return { day: hit.day, min: Math.min(1439, minute) };
}
