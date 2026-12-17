// What only the Calendar's rows need (days under each other, F95-F104): how
// wide an hour is, where a short block's name goes, and how habits stand
// on a day's bottom line. Pure.

/** px: the narrowest hour in rows. An hour still holds a short name, and the 5-minute step still works; a window too narrow for 24 of them scrolls. */
export const ROW_MIN_HOUR = 52;
/** px: the scale of hours along the top. */
export const ROW_SCALE_H = 24;
/** px: room before 00:00 and after 24:00, so the first and last hour stand on their lines. */
export const ROW_PAD = 12;
/** px: the column with the days' names, their date and what was recorded under each other (owner, 2026-12-17: "make this much smaller so the day has more"); narrow on a phone; a single day has its name in the header. */
export const ROW_NAMES_W = { wide: 44, narrow: 36, single: 44 } as const;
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
/** px between a block and the name beside it, and after that name. */
export const NAME_GAP = 4;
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
  if (one <= BESIDE_ONE) return Math.max(34, one);
  for (let w = 56; w < BESIDE_MAX; w += 8) if (wrappedLines(text, w) <= NAME_LINES) return w;
  return BESIDE_MAX;
}

/** The small time under a name (.cal-smalltime): px a letter, px a line, and "14:00–14:40" on one line. */
const TIME_LETTER = 6;
export const TIME_LINE = 13;
const RANGE_PX = 11 * TIME_LETTER;

/** Whether the time fits under a small name in a block: on one line, or broken at its dash. */
export function smallTimeFits(name: string, widthPx: number, heightPx: number): boolean {
  const inner = widthPx - NAME_SIDE;
  return inner >= 34 && heightPx >= wrappedLines(name, inner) * NAME_LINE + (inner >= RANGE_PX ? 1 : 2) * TIME_LINE + NAME_ENDS;
}

/** px: how wide what stands beside a short block is: its name, and its time on one line under it. */
export const besidePx = (name: string): number => Math.max(besideNamePx(name), RANGE_PX + 2);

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

/** A block from startMin to endMin. A name beside it goes after it; at the very end of the day, before it. `most`: lines it may take inside (insideLines); 0: beside it, also where it would fit. */
export function rowReach(startMin: number, endMin: number, hourPx: number, name: string, most = NAME_LINES): Reach {
  const px = ((endMin - startMin) / 60) * hourPx;
  const lines = wrappedLines(name, px - 3 - NAME_SIDE);
  if (px >= LONG_PX || lines <= most) return { from: startMin, to: endMin, name: 'inside', thick: thickFor(lines, most) + BLOCK_INSET };
  const width = besidePx(name);
  const extra = ((width + 2 * NAME_GAP) / hourPx) * 60;
  const thick = thickFor(wrappedLines(name, width)) + BLOCK_INSET;
  if (endMin + extra <= 1440) return { from: startMin, to: endMin + extra, name: 'after', thick };
  return { from: Math.max(0, startMin - extra), to: endMin, name: 'before', thick };
}

/** A block whose name fits in it while its time does not: in a lane this thick it reads better beside it, like its shorter neighbours. Never a long one. */
export const betterBeside = (startMin: number, endMin: number, hourPx: number, name: string, lanePx: number): boolean => {
  const px = ((endMin - startMin) / 60) * hourPx;
  return px < LONG_PX && !smallTimeFits(name, px - 3, lanePx - BLOCK_INSET);
};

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

/**
 * Habits stand on their time on the day's bottom line, over the plans: their
 * ticks only (the name is in the tooltip), so a habit lies at the same place in
 * every day. Two at (nearly) the same time stand above each other.
 */
export function placeHabits(habits: ReadonlyArray<{ id: string; startMin: number }>, hourPx: number): { lane: Map<string, number>; lanes: number } {
  const ends: number[] = [];
  const lane = new Map<string, number>();
  for (const h of [...habits].sort((a, b) => a.startMin - b.startMin || a.id.localeCompare(b.id))) {
    const at = (h.startMin / 60) * hourPx;
    let n = ends.findIndex((end) => at >= end);
    if (n === -1) { n = ends.length; ends.push(0); }
    ends[n] = at + HABIT_PX + 2;
    lane.set(h.id, n);
  }
  return { lane, lanes: ends.length };
}
