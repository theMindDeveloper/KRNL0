// Decision 79 — sizes that honour the minimums. A drop gives the new window an
// even share (or half its neighbour), which can leave it, or a neighbour, under
// its minimum: a Calendar dropped beside the Timer got 50 %, under its 720 px.
// `fitShares` re-divides every split for a Station `area` big: each part gets at
// least what it needs (for the room it has the other way), and what is left
// goes to the part holding the Calendar first ("the calendar should be big"),
// then to the others in proportion to what they had. Pure.

import { contains, isLeaf, windowsIn, type Item } from './splitLayout';
import { floorFor, minAlong, QUARTER_WINDOWS, SPLIT_GAP, type Size } from './windowSizes';

/** At least this share of its row (or column) for the part holding the Calendar, when the others can give it. */
export const CALENDAR_SHARE = 0.58;

function divide(len: number, mins: number[], wants: number[], calendarAt: number): number[] {
  const room = Math.max(0, len - SPLIT_GAP * (mins.length - 1));
  const need = mins.reduce((a, b) => a + b, 0);
  // Not enough room for every minimum: everyone shrinks evenly (the Station does the same).
  if (need >= room || room === 0) return mins.map((m) => (need > 0 ? m / need : 1 / mins.length));
  // Start from what each wanted, raised to its minimum; then take the excess
  // back from the parts above their minimum, in proportion to what they have over.
  let px = wants.map((w, i) => Math.max(mins[i]!, w * room));
  let over = px.reduce((a, b) => a + b, 0) - room;
  for (let k = 0; k < 4 && over > 0.5; k++) {
    const spare = px.map((p, i) => p - mins[i]!);
    const total = spare.reduce((a, b) => a + b, 0);
    if (total <= 0) break;
    px = px.map((p, i) => p - (over * spare[i]!) / total);
    over = px.reduce((a, b) => a + b, 0) - room;
  }
  // The Calendar's part grows to its share, taken from the others' spare.
  if (calendarAt >= 0 && mins.length > 1) {
    const want = Math.min(room - mins.reduce((a, m, i) => (i === calendarAt ? a : a + m), 0), room * CALENDAR_SHARE);
    const gain = want - px[calendarAt]!;
    if (gain > 0) {
      const spare = px.map((p, i) => (i === calendarAt ? 0 : Math.max(0, p - mins[i]!)));
      const total = spare.reduce((a, b) => a + b, 0);
      const take = Math.min(gain, total);
      if (take > 0) px = px.map((p, i) => (i === calendarAt ? p + take : p - (take * spare[i]!) / total));
    }
  }
  const sum = px.reduce((a, b) => a + b, 0);
  return px.map((p) => p / sum);
}

/** `tree` with every split's shares re-divided for `area` (see above). */
export function fitShares(tree: Item | null, area: Size | null): Item | null {
  if (!tree || !area || !(area.width > 0) || !(area.height > 0)) return tree;
  const floor = floorFor(tree, area);
  const walk = (it: Item, w: number, h: number): Item => {
    if (isLeaf(it)) return it;
    const row = it.dir === 'row';
    const len = row ? w : h;
    const cross = row ? h : w;
    const mins = it.parts.map((p) => minAlong(p.item, row ? 'width' : 'height', cross, floor));
    const shares = divide(len, mins, it.parts.map((p) => p.share), it.parts.findIndex((p) => contains(p.item, 'calendar')));
    const room = len - SPLIT_GAP * (it.parts.length - 1);
    return {
      dir: it.dir,
      parts: it.parts.map((p, i) => ({
        share: shares[i]!,
        item: walk(p.item, row ? room * shares[i]! : w, row ? h : room * shares[i]!),
      })),
    };
  };
  return walk(tree, area.width, area.height);
}

/**
 * The quarter rule alone (saved and quick-moved layouts, `krnl`): only a split
 * whose Calendar or Canvas part is under its minimum is re-divided, the others
 * giving way; nothing grows beyond that. A layout that already holds comes
 * back as the same object.
 */
export function holdMins(tree: Item | null, area: Size | null): Item | null {
  const floor = floorFor(tree, area);
  if (!tree || !area || !floor) return tree;
  const walk = (it: Item, w: number, h: number): Item => {
    if (isLeaf(it)) return it;
    const row = it.dir === 'row';
    const len = row ? w : h;
    const mins = it.parts.map((p) => minAlong(p.item, row ? 'width' : 'height', row ? h : w, floor));
    const room = len - SPLIT_GAP * (it.parts.length - 1);
    // A gap's slack: a divider let go at its stop is saved a few px "under".
    const under = it.parts.some((p, i) => p.share * room < mins[i]! - SPLIT_GAP && windowsIn(p.item).some((x) => QUARTER_WINDOWS.has(x)));
    const shares = under ? divide(len, mins, it.parts.map((p) => p.share), -1) : it.parts.map((p) => p.share);
    const items = it.parts.map((p, i) => walk(p.item, row ? room * shares[i]! : w, row ? h : room * shares[i]!));
    if (!under && items.every((x, i) => x === it.parts[i]!.item)) return it;
    return { dir: it.dir, parts: items.map((item, i) => ({ share: shares[i]!, item })) };
  };
  return walk(tree, area.width, area.height);
}
