// Decision 79 — the ready-made layouts the maker and `krnl window preset` offer.
// Each is built for a Station area: the owner's own sizes (2026-12-13), raised
// to the windows' good minimums where the screen is too small for them, so a
// preset that fits is never squeezed. Pure.
//
//   Laptop (default, Reset)            Calendar first
//   ┌─────┬────┬──────────┐            ┌────┬────────────────┐
//   │Timer│Clk │  Todos   │ 27/21/52   │Clk │                │
//   ├─────┴────┴──────────┤            ├────┤                │
//   │      Calendar       │            │Tmr │    Calendar    │
//   └─────────────────────┘            ├────┤                │
//                                      │Todo│                │
//                                      └────┴────────────────┘
//                                       20 %  thirds, full height

import { LAPTOP_TOP_SHARES, type Item, type LayoutWindow, type SplitLayout } from './splitLayout';
import { fitsArea, SPLIT_GAP, WINDOW_MINS, type Size } from './windowSizes';

export type PresetId = 'laptop' | 'calendar-first';

export interface LayoutPreset {
  id: PresetId;
  label: string;
  hint: string;
  build: (area: Size | null) => SplitLayout;
}

/** Calendar first: the left column's share of the width, and Clock / Timer / Todos down it. */
export const CALENDAR_FIRST_LEFT = 0.2;
export const CALENDAR_FIRST_STACK: Readonly<Record<'clock' | 'pomo' | 'todo', number>> = { clock: 0.33, pomo: 0.33, todo: 0.34 };

const minOf = (w: LayoutWindow): Size => WINDOW_MINS[w][0]!;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const leaf = (w: LayoutWindow): Item => ({ window: w });

/**
 * The shares `wants` along `len` px, each window at least its minimum: a window
 * under it is raised, and the others give the room back in proportion to what
 * they have over theirs. No length known: `wants` as they are.
 */
export function sharesNear(ws: readonly LayoutWindow[], axis: 'width' | 'height', wants: readonly number[], len: number | null): number[] {
  if (!len || !(len > 0)) return wants.slice();
  const room = Math.max(1, len - SPLIT_GAP * (ws.length - 1));
  const mins = ws.map((w) => minOf(w)[axis]);
  const need = mins.reduce((a, b) => a + b, 0);
  // Not enough room for every minimum: everyone shrinks evenly (the Station does the same).
  if (need >= room) return mins.map((m) => m / need);
  let px = wants.map((s, i) => Math.max(mins[i]!, s * room));
  let over = px.reduce((a, b) => a + b, 0) - room;
  for (let k = 0; k < 4 && over > 0.5; k++) {
    const spare = px.map((p, i) => p - mins[i]!);
    const total = spare.reduce((a, b) => a + b, 0);
    if (total <= 0) break;
    px = px.map((p, i) => p - (over * spare[i]!) / total);
    over = px.reduce((a, b) => a + b, 0) - room;
  }
  const sum = px.reduce((a, b) => a + b, 0);
  return px.map((p) => p / sum);
}

const HIDDEN_BESIDE_CALENDAR = { analytics: { near: 'calendar', side: 'right' }, health: { near: 'calendar', side: 'right' }, term: { near: 'calendar', side: 'right' }, canvas: { near: 'calendar', side: 'right' } } as const;

function laptop(area: Size | null): SplitLayout {
  const top = ['pomo', 'clock', 'todo'] as const;
  const topNeed = Math.max(...top.map((w) => minOf(w).height));
  const calWide = WINDOW_MINS.calendar[1]!.height;
  // The top row takes 45 % of the height, never under its windows' minimum,
  // and never so much that the Calendar strip falls under its own.
  const H = area ? area.height - SPLIT_GAP : 0;
  const topShare = area ? clamp(0.45, topNeed / H, 1 - calWide / H) : 0.45;
  // Timer 27 %, Clock 21 %, Todos 52 % of the width (a Clock or Timer under its minimum takes it from the Todos).
  const widths = sharesNear(top, 'width', top.map((w) => LAPTOP_TOP_SHARES[w]), area?.width ?? null);
  return {
    tree: {
      dir: 'column',
      parts: [
        { share: topShare, item: { dir: 'row', parts: top.map((w, i) => ({ share: widths[i]!, item: leaf(w) })) } },
        { share: 1 - topShare, item: leaf('calendar') },
      ],
    },
    hidden: { habit: { near: 'todo', side: 'right' }, ...HIDDEN_BESIDE_CALENDAR },
  };
}

function calendarFirst(area: Size | null): SplitLayout {
  const stack = ['clock', 'pomo', 'todo'] as const;
  const stackW = Math.max(...stack.map((w) => minOf(w).width));
  const W = area ? area.width - SPLIT_GAP : 0;
  // The left column takes 20 % of the width, never under its windows' minimum.
  const left = area ? clamp(CALENDAR_FIRST_LEFT, stackW / W, 1 - minOf('calendar').width / W) : CALENDAR_FIRST_LEFT;
  // Clock and Timer about a third each, the Todos the rest.
  const heights = sharesNear(stack, 'height', stack.map((w) => CALENDAR_FIRST_STACK[w]), area?.height ?? null);
  return {
    tree: {
      dir: 'row',
      parts: [
        { share: left, item: { dir: 'column', parts: stack.map((w, i) => ({ share: heights[i]!, item: leaf(w) })) } },
        { share: 1 - left, item: leaf('calendar') },
      ],
    },
    hidden: { habit: { near: 'todo', side: 'bottom' }, ...HIDDEN_BESIDE_CALENDAR },
  };
}

export const LAYOUT_PRESETS: readonly LayoutPreset[] = [
  { id: 'laptop', label: 'Laptop', hint: 'Timer, Clock and Todos on top; the Calendar across the bottom.', build: laptop },
  { id: 'calendar-first', label: 'Calendar first', hint: 'Clock, Timer and Todos stacked on the left; the Calendar top to bottom.', build: calendarFirst },
];

export const DEFAULT_PRESET: PresetId = 'laptop';

export function presetOf(id: string | undefined): LayoutPreset | null {
  const k = id?.trim().toLowerCase().replace(/\s+/g, '-');
  return LAYOUT_PRESETS.find((p) => p.id === k || (k === 'calendar' && p.id === 'calendar-first')) ?? null;
}

/** Can this preset show every window at its minimum on a Station `area` big? (null: unknown, yes) */
export const presetFits = (p: LayoutPreset, area: Size | null): boolean => !area || fitsArea(p.build(area).tree, area);
