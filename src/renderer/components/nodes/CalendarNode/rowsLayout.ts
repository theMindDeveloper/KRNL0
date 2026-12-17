// What only the Calendar's rows need (days under each other, F95-F104): how
// wide an hour is, where a short block's name goes, and how habits stand
// on a day's bottom line. Pure.

/** px: the narrowest hour in rows. An hour still holds a short name, and the 5-minute step still works; a window too narrow for 24 of them scrolls. */
export const ROW_MIN_HOUR = 52;
/** px: the scale of hours along the top. */
export const ROW_SCALE_H = 24;
/** px: room before 00:00 and after 24:00, so the first and last hour stand on their lines. */
export const ROW_PAD = 12;
/** px: the column with the days' names; narrow on a phone; a single day has its name in the header. */
export const ROW_NAMES_W = { wide: 72, narrow: 46, single: 44 } as const;
/** px: the any-time column, with something in it (wide, narrow) and empty (a slim drop strip, as above the columns). */
export const ROW_ANY_W = { wide: 112, narrow: 78, empty: 8 } as const;
// ── Names ────────────────────────────────────────────────────────────────────
// A name is never turned on its side, never cut to a letter and no word of it
// is broken: it wraps inside its block where the whole of it fits, and stands
// beside a block that is too short.

/** The small type names wrap in (.cal-wrap): px a letter, px a line, px kept at the block's sides and at its top and bottom. */
const LETTER_PX = 6;
export const NAME_LINE = 12;
const NAME_SIDE = 8;
const NAME_ENDS = 5;
/** Most lines a name takes in or beside a block that is not long (two: seven days must fit a window). */
const NAME_LINES = 2;
/** px: the widest a name beside its block gets. */
const BESIDE_MAX = 150;
/** px: a name up to this long stands on one line. */
const BESIDE_ONE = 96;
/** px: a block this long always keeps its name (it may take as many lines as there are). */
const LONG_PX = 120;
/** px: what the flag of a short block (its name beside it, on its colour) keeps at both sides of the name. */
export const FLAG_PAD = 5;
/** px: free after a flag. */
const FLAG_GAP = 3;
/** px: the thinnest a lane gets: one line of a name. */
const MIN_LANE = 17;

/** Lines a name takes in so many px, words whole; Infinity when a word alone is wider. */
export function wrappedLines(name: string, widthPx: number): number {
  const most = Math.floor(widthPx / LETTER_PX);
  let lines = 1;
  let used = 0;
  for (const word of name.trim().split(/\s+/)) {
    if (word.length > most) return Infinity;
    if (used > 0 && used + 1 + word.length > most) { lines += 1; used = word.length; } else used += (used > 0 ? 1 : 0) + word.length;
  }
  return lines;
}

/** How wide a name beside its block is: on one line when it is short, else as narrow as two lines (or its longest word) let it be. */
export function besideNamePx(name: string): number {
  const text = name.trim();
  const one = Math.ceil(text.length * LETTER_PX) + 3;
  if (one <= BESIDE_ONE) return Math.max(16, one);
  for (let w = 56; w < BESIDE_MAX; w += 8) if (wrappedLines(text, w) <= NAME_LINES) return w;
  return BESIDE_MAX;
}

/** Whether the time fits under a small name in a block: on one line, or broken at its dash. */
export function smallTimeFits(name: string, widthPx: number, heightPx: number): boolean {
  const inner = widthPx - NAME_SIDE;
  const lines = wrappedLines(name, inner);
  return inner >= 34 && heightPx >= lines * NAME_LINE + (inner >= 68 ? 13 : 26) + NAME_ENDS;
}

export type NamePlace = 'inside' | 'after' | 'before';
/** What a block takes up with its name. The lane plan keeps it free, so nothing is drawn over a name. */
export interface Reach {
  /** Minutes of the day. */
  from: number;
  to: number;
  name: NamePlace;
  /** px: how thick its lane must be for the name. */
  thick: number;
}

/** px: what a block leaves free of its lane at both sides. */
const BLOCK_INSET = 4;
const thickFor = (lines: number, most = NAME_LINES): number => Math.max(MIN_LANE, Math.min(most, lines) * NAME_LINE + NAME_ENDS);

/** Lines a name may take inside its block in days this high: more in a tall day, with room for two lanes of them. */
export const insideLines = (roomPx: number): number => Math.max(NAME_LINES, Math.min(4, Math.floor((roomPx / 2 - NAME_ENDS - BLOCK_INSET) / NAME_LINE)));

/** A block from startMin to endMin. A name beside it goes after it; at the very end of the day, before it. `most`: lines it may take inside (insideLines). */
export function rowReach(startMin: number, endMin: number, hourPx: number, name: string, most = NAME_LINES): Reach {
  const px = ((endMin - startMin) / 60) * hourPx;
  const lines = wrappedLines(name, px - 3 - NAME_SIDE);
  if (px >= LONG_PX || lines <= most) return { from: startMin, to: endMin, name: 'inside', thick: thickFor(lines, most) + BLOCK_INSET };
  const width = besideNamePx(name);
  const extra = ((width + 2 * FLAG_PAD + FLAG_GAP) / hourPx) * 60;
  const thick = thickFor(wrappedLines(name, width));
  if (endMin + extra <= 1440) return { from: startMin, to: endMin + extra, name: 'after', thick };
  return { from: Math.max(0, startMin - extra), to: endMin, name: 'before', thick };
}

// ── Stacks ───────────────────────────────────────────────────────────────────
// As in a column, plans fill their day from side to side and habits lie over
// them, on the day's bottom line. Only a stack of thin lanes keeps its foot
// free for a habit: there one would cover a whole name.

/** px: a lane this thick has room for its name and a habit under it. */
const LANE_WITH_HABIT = 46;

export interface Stacked { /** Minutes it takes up with its name. */ from: number; to: number; lanes: number }
export interface Stack { from: number; to: number; /** px kept free at the day's bottom under it. */ keep: number }

/** The groups of things that overlap on a day, with what each keeps free under it. `pills`: where habits are, in minutes. */
export function stacksOf(things: readonly Stacked[], pills: ReadonlyArray<{ from: number; to: number }>, roomPx: number, stripPx: number): Stack[] {
  const groups: Array<{ from: number; to: number; lanes: number }> = [];
  for (const t of [...things].sort((x, y) => x.from - y.from || x.to - y.to)) {
    const last = groups[groups.length - 1];
    if (last && t.from < last.to) { last.to = Math.max(last.to, t.to); last.lanes = Math.max(last.lanes, t.lanes); } else groups.push({ ...t });
  }
  return groups.map(({ from, to, lanes }) => ({
    from, to,
    keep: lanes > 1 && roomPx / lanes < LANE_WITH_HABIT && pills.some((p) => p.from < to && p.to > from) ? stripPx : 0,
  }));
}

// ── Habits ───────────────────────────────────────────────────────────────────

/** px: a habit, and the line of them it stands in. */
export const HABIT_PX = 22;
export const HABIT_STRIP = 24;

export interface HabitSpot { id: string; startMin: number; /** px its pill takes with the name. */ namePx: number }
export interface PlacedHabit { lane: number; named: boolean }

/**
 * The day of a week that says a habit's name. Its time is the same on every
 * day, so its ticks lie under each other and one name is enough: today's, else
 * the next day it is on, else the last one before.
 */
export function namingDay(days: readonly string[], isOn: (day: string) => boolean, today: string): string | undefined {
  const on = days.filter(isOn);
  return on.find((d) => d >= today) ?? on[on.length - 1];
}

/**
 * Habits stand on their time on the day's bottom line, over the plans. One
 * shows its name where the next leaves room (`namePx` Infinity: never); two at
 * (nearly) the same time stand above each other.
 */
export function placeHabits(habits: readonly HabitSpot[], hourPx: number): { spots: Map<string, PlacedHabit>; lanes: number } {
  const at = (h: HabitSpot): number => (h.startMin / 60) * hourPx;
  const sorted = [...habits].sort((a, b) => a.startMin - b.startMin || a.id.localeCompare(b.id));
  const rows: HabitSpot[][] = [];
  const spots = new Map<string, PlacedHabit>();
  for (const h of sorted) {
    let lane = rows.findIndex((r) => at(h) - at(r[r.length - 1]!) >= HABIT_PX + 2);
    if (lane === -1) { lane = rows.length; rows.push([]); }
    rows[lane]!.push(h);
    spots.set(h.id, { lane, named: false });
  }
  for (const r of rows) r.forEach((h, i) => {
    const next = r[i + 1];
    const room = (next ? at(next) : 24 * hourPx + HABIT_PX / 2) - at(h);
    if (h.namePx + 4 <= room) spots.get(h.id)!.named = true;
  });
  return { spots, lanes: rows.length };
}
