// Decision 73 — the ready-made layouts the maker and `krnl window preset` offer.
// Each is built for a Station area: the sizes come from the windows' good
// minimums, so a preset that fits is never squeezed. Pure.
//
//   Laptop (default, Reset)       Calendar first
//   ┌──────┬──────┬──────┐       ┌──────┬──────────────┐
//   │Timer │Clock │Todos │       │Clock │              │
//   ├──────┴──────┴──────┤       ├──────┤   Calendar   │
//   │      Calendar      │       │Timer │              │
//   └────────────────────┘       ├──────┤              │
//                                │Todos │              │
//                                └──────┴──────────────┘

import type { Item, LayoutWindow, SplitLayout } from './splitLayout';
import { fitsArea, SPLIT_GAP, WINDOW_MINS, type Size } from './windowSizes';

export type PresetId = 'laptop' | 'calendar-first';

export interface LayoutPreset {
  id: PresetId;
  label: string;
  hint: string;
  build: (area: Size | null) => SplitLayout;
}

const minOf = (w: LayoutWindow): Size => WINDOW_MINS[w][0]!;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const leaf = (w: LayoutWindow): Item => ({ window: w });

/** Shares in proportion to each window's minimum along that direction. */
function sharesBy(ws: LayoutWindow[], axis: 'width' | 'height'): number[] {
  const t = ws.reduce((a, w) => a + minOf(w)[axis], 0);
  return ws.map((w) => minOf(w)[axis] / t);
}

const HIDDEN_BESIDE_CALENDAR = { analytics: { near: 'calendar', side: 'right' }, health: { near: 'calendar', side: 'right' }, term: { near: 'calendar', side: 'right' }, canvas: { near: 'calendar', side: 'right' } } as const;

function laptop(area: Size | null): SplitLayout {
  const top: LayoutWindow[] = ['pomo', 'clock', 'todo'];
  const topNeed = Math.max(...top.map((w) => minOf(w).height));
  const calWide = WINDOW_MINS.calendar[1]!.height;
  // The top row takes 45 % of the height, never under its windows' minimum,
  // and never so much that the Calendar strip falls under its own.
  const H = area ? area.height - SPLIT_GAP : 0;
  const topShare = area ? clamp(0.45, topNeed / H, 1 - calWide / H) : 0.45;
  return {
    tree: {
      dir: 'column',
      parts: [
        { share: topShare, item: { dir: 'row', parts: top.map((w, i) => ({ share: sharesBy(top, 'width')[i]!, item: leaf(w) })) } },
        { share: 1 - topShare, item: leaf('calendar') },
      ],
    },
    hidden: { habit: { near: 'todo', side: 'right' }, ...HIDDEN_BESIDE_CALENDAR },
  };
}

function calendarFirst(area: Size | null): SplitLayout {
  const stack: LayoutWindow[] = ['clock', 'pomo', 'todo'];
  const stackW = Math.max(...stack.map((w) => minOf(w).width));
  const W = area ? area.width - SPLIT_GAP : 0;
  const left = area ? clamp(0.31, stackW / W, 1 - minOf('calendar').width / W) : 0.31;
  return {
    tree: {
      dir: 'row',
      parts: [
        { share: left, item: { dir: 'column', parts: stack.map((w, i) => ({ share: sharesBy(stack, 'height')[i]!, item: leaf(w) })) } },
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
