// Making room downwards (rule 8 of canvas-arrange.md).
//
// A frame that grows down sends what stands below it down by exactly what is
// needed, each frame with everything in it as one piece, and so on down the
// board; a gap that is already there is used up first. Loose things go only
// when they would be covered, with their neighbours. Nothing moves sideways,
// nothing inside a frame changes its place in it, windows never move.

import { LINK_GAP } from '../pushAside';
import { CLEAR } from './constants';
import { clearBelow, type Draft } from './draft';
import { near, type Box } from './geometry';

interface Unit { ids: string[]; boxes: Box[]; /** Where it stood before anything moved. */ was: Box[]; loose: boolean }
interface Pusher { box: Box; /** Its lower edge before anything grew or moved. */ bottom: number }

/** Everything below `line`: each outer frame, and each bunch of loose things. */
function unitsBelow(d: Draft, line: number, not: ReadonlySet<string>): Unit[] {
  const out: Unit[] = [];
  const loose: string[] = [];
  for (const i of d.items.values()) {
    if (not.has(i.id) || d.parent.has(i.id) || d.box(i.id).y < line) continue;
    if (i.kind === 'frame') out.push({ ids: [i.id], boxes: [d.box(i.id)], was: [d.box(i.id)], loose: false });
    else loose.push(i.id);
  }
  const left = new Set(loose);
  for (const first of loose) {
    if (!left.delete(first)) continue;
    const ids = [first];
    for (let k = 0; k < ids.length; k++) {
      for (const other of left) if (near(d.box(ids[k]!), d.box(other), LINK_GAP)) { left.delete(other); ids.push(other); }
    }
    out.push({ ids, boxes: ids.map((id) => d.box(id)), was: ids.map((id) => d.box(id)), loose: true });
  }
  return out;
}

/** `box` (which is or will be `self`) now reaches below `bottom`: what it covers there makes way. */
export function makeWay(d: Draft, box: Box, bottom: number, self: ReadonlySet<string>): void {
  const units = unitsBelow(d, bottom, self);
  // Only what stood lower to begin with is pushed, so this comes to an end. Two
  // bunches of loose things that stand between each other could still push in
  // turns: the count stops that.
  let left = 40 * (units.length + 1);
  const queue: Array<Pusher & { unit?: Unit }> = [{ box, bottom }];
  while (queue.length && left-- > 0) {
    const p = queue.shift()!;
    for (const u of units) {
      if (u === p.unit) continue;
      const need = Math.max(0, ...u.boxes.map((b, i) => (u.was[i]!.y >= p.bottom && near(p.box, b, u.loose ? 0 : CLEAR) ? p.box.y + p.box.h + CLEAR - b.y : 0)));
      if (!need) continue;
      // A window in the way is passed, not pushed.
      const wins = d.windows.map((w) => ({ box: w.box, gapX: CLEAR, gapY: CLEAR }));
      let by = need;
      for (const b of u.boxes) by = Math.max(by, clearBelow({ ...b, y: b.y + by }, wins) - b.y);
      for (const id of u.ids) { d.shift(id, 0, by); d.wentDown.add(id); }
      u.boxes = u.ids.map((id) => d.box(id));
      u.boxes.forEach((b, i) => queue.push({ unit: u, box: b, bottom: u.was[i]!.y + u.was[i]!.h }));
    }
  }
}

/** The frame in its new size, or null when that would meet a window, or something that is not below it. */
export function grownBy(d: Draft, frame: string, add: Box, pad: number): Box | null {
  const f = d.box(frame);
  const to = { ...f, w: Math.max(f.w, add.x + add.w + pad - f.x), h: Math.max(f.h, add.y + add.h + pad - f.y) };
  if (to.w === f.w && to.h === f.h) return f;
  // A frame inside another one would have to make that one grow too.
  if (d.parent.has(frame)) return null;
  for (const o of d.obstacles(new Set([frame]))) {
    // What it touches already is not this step's doing.
    if (!near(to, o.box, o.gapX, CLEAR) || near(f, o.box, o.gapX, CLEAR)) continue;
    if (d.windows.some((w) => w.box === o.box) || o.box.y < f.y + f.h) return null;
  }
  return to;
}
