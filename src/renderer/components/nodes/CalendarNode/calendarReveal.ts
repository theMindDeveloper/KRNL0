// A search result, shown: after the Calendar has moved to its day, scroll the
// hours to it and ring it (owner, 2026-12-13). It finds what the views already
// draw by their data attributes and uses the app's one highlight ring, which
// sits above the window: nothing inside a window is restyled or animated.

import { CALENDAR_LAYOUT_EVENT, CALENDAR_REVEAL_EVENT, showTaskOnCanvas } from '../../../store/scheduleActions';
import { highlightElement, nodeElement } from '../../../store/highlight';
import { useBoardStore } from '../../../store/boardStore';
import type { CalendarHit } from './calendarSearch';
import type { CalendarView } from './types';

/** Three pulses of the ring, ending on its faint phase. */
const RING_MS = 2400;
const SETTLE_MS = 120;
const RETRY_MS = 60;
const TRIES = 25;

let timer: number | undefined;
let removeRing: (() => void) | null = null;

const q = (root: ParentNode, selector: string): HTMLElement | null => root.querySelector<HTMLElement>(selector);
const testId = (id: string): string => `[data-testid="${CSS.escape(id)}"]`;

/** The drawn block, chip or day cell of a hit in this view; null when it is not drawn. */
export function findHitElement(root: ParentNode, hit: CalendarHit, view: CalendarView): HTMLElement | null {
  const date = hit.date;
  if (!date) return null;
  if (view === 'year') return q(root, testId(`calendar-year-day-${date}`));
  if (view === 'month') {
    const cell = q(root, testId(`month-cell-${date}`));
    const key = hit.linkedId ?? hit.taskId ?? hit.itemId ?? hit.habitId;
    return (cell && key ? q(cell, `[data-cal-item="${CSS.escape(key)}"]`) ?? (hit.itemId ? q(cell, `[data-cal-item="${CSS.escape(hit.itemId)}"]`) : null) : null) ?? cell;
  }
  const column = q(root, `[data-cal-day="${date}"]`);
  const anytime = q(root, `[data-cal-anytime="${date}"]`);
  const inColumn = (id: string) => (column ? q(column, testId(id)) : null);
  const inBand = (id: string) => (anytime ? q(anytime, testId(id)) : null);
  if (hit.habitId) return inColumn(`calendar-routine-${hit.habitId}`) ?? inBand(`calendar-allday-${hit.habitId}`);
  if (hit.linkedId) return inColumn(`calendar-linked-${hit.linkedId}`) ?? inBand(`calendar-linked-allday-${hit.linkedId}`);
  if (hit.time && hit.taskId) return inColumn(`task-block-${hit.taskId}`) ?? inColumn(`task-block-${hit.taskId}-cont`);
  return hit.itemId ? inBand(`calendar-day-only-${hit.itemId}`) ?? inBand(`calendar-deadline-${hit.itemId}`) : null;
}

/** Scrolls a chip into a full month cell's own list (never the window around it). */
function scrollWithin(el: HTMLElement): void {
  const list = el.parentElement;
  if (!list || list.scrollHeight <= list.clientHeight) return;
  list.scrollTop = Math.max(0, el.offsetTop - list.offsetTop);
}

function ring(el: HTMLElement): void {
  removeRing?.();
  removeRing = highlightElement(el, { ms: RING_MS });
}

/** A hit with no day: ring it where it lives (its To-do line, its card, or Habits). */
function showHome(hit: CalendarHit): void {
  const row = hit.itemId ? q(document, `[data-item-id="${CSS.escape(hit.itemId)}"]`) : null;
  if (row) { ring(row); return; }
  if (hit.taskId) { showTaskOnCanvas(hit.taskId); return; }
  const kind = hit.habitId ? 'habit' : 'todo';
  const home = useBoardStore.getState().board?.nodes.find((n) => n.kind === kind && n.isMother);
  const el = home ? nodeElement(home.id) : null;
  if (el) ring(el);
}

/**
 * Call right after asking the Calendar to move to `hit.date`. `root` is the
 * Calendar window. Calling again (even for the same hit) starts over.
 */
export function revealHit(root: HTMLElement, hit: CalendarHit, view: CalendarView): void {
  window.clearTimeout(timer);
  removeRing?.();
  removeRing = null;
  if (!hit.date) { showHome(hit); return; }
  const hours = view === 'day' || view === 'week';
  let tries = 0;
  let asked = false;
  const look = () => {
    tries += 1;
    // A narrow Day view lists the day: switch to the hours to show the block.
    if (hours && q(root, '[data-testid="calendar-agenda"]') && tries < TRIES) {
      window.dispatchEvent(new CustomEvent(CALENDAR_LAYOUT_EVENT, { detail: { pref: 'grid' } }));
      timer = window.setTimeout(look, RETRY_MS);
      return;
    }
    if (hours && hit.time && !asked) {
      asked = true;
      window.dispatchEvent(new CustomEvent(CALENDAR_REVEAL_EVENT, { detail: { startISO: `${hit.date}T${hit.time}:00` } }));
      timer = window.setTimeout(look, RETRY_MS);
      return;
    }
    const el = findHitElement(root, hit, view);
    if (el) {
      if (view === 'month') scrollWithin(el);
      ring(el);
      return;
    }
    if (tries < TRIES) { timer = window.setTimeout(look, RETRY_MS); return; }
    // Not drawn (that layer is hidden): ring the day itself.
    const day = q(root, testId(`week-col-header-${hit.date}`)) ?? q(root, testId(`month-cell-${hit.date}`)) ?? q(root, `[data-cal-day="${hit.date}"]`);
    if (day) ring(day);
  };
  timer = window.setTimeout(look, SETTLE_MS);
}
