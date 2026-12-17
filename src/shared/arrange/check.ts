// What is wrong with how a board looks, in words, each with the command that
// puts it right.

import { rolesOf } from './steps';
import { holds, near, wireEnds, wireHits } from './geometry';
import { activeCanvasOf } from '../canvas';
import type { ABoard, Draft } from './draft';
import type { Facts } from './facts';

export type ProblemKind = 'overlap' | 'under-window' | 'out-of-frame' | 'frames-cross' | 'step-left' | 'wire-behind';

export interface Problem {
  kind: ProblemKind;
  about: Array<{ id: string; label: string }>;
  text: string;
  /** The command that fixes it. */
  fix: string;
}

const WINDOW_NAMES: Readonly<Record<string, string>> = {
  pomo: 'Timer', todo: 'Todos', habit: 'Habits', calendar: 'Calendar', clock: 'Clock', analytics: 'Analytics', health: 'Health', term: 'Terminal',
};
export const windowName = (kind: string): string => WINDOW_NAMES[kind] ?? kind;

/** ` --board "Name"` for a command about a board that is not the open one. */
export function boardFlagOf(board: ABoard, canvasId: string): string {
  if (canvasId === activeCanvasOf(board)) return '';
  return ` --board "${board.canvases?.find((c) => c.id === canvasId)?.name ?? canvasId}"`;
}

/** How a frame is named in a command: its label when only it has that, else its id. */
export function frameRef(d: Draft, frame: string): string {
  const l = d.label(frame);
  const same = d.board.nodes.filter((n) => n.kind === 'frame' && String((n.state as { label?: unknown } | null)?.label ?? '').trim().toLowerCase() === l.toLowerCase());
  return l && same.length === 1 && !l.startsWith('-') ? `"${l.replace(/(["\\$`])/g, '\\$1')}"` : frame;
}

export function problemsOf(d: Draft, facts: Facts, boardFlag = ''): Problem[] {
  const out: Problem[] = [];
  const name = (id: string): string => `"${facts.nameOf(id)}"`;
  const about = (...ids: string[]): Problem['about'] => ids.map((id) => ({ id, label: facts.nameOf(id) }));
  const all = `krnl arrange tidy --all${boardFlag}`;
  /** The frame both are in, or the whole board. */
  const fixFor = (...ids: string[]): string => {
    const frames = new Set(ids.map((id) => topOf(d, id)));
    const f = [...frames][0];
    return frames.size === 1 && f ? `krnl arrange tidy ${frameRef(d, f)}${boardFlag}` : all;
  };
  const cards = [...d.items.values()].filter((i) => i.kind === 'card').map((i) => i.id);
  const frames = d.frames();

  for (let i = 0; i < cards.length; i++) {
    for (let k = i + 1; k < cards.length; k++) {
      const a = cards[i]!; const b = cards[k]!;
      if (near(d.box(a), d.box(b))) out.push({ kind: 'overlap', about: about(a, b), text: `${name(a)} and ${name(b)} lie on top of each other`, fix: fixFor(a, b) });
    }
  }
  for (const i of d.items.values()) {
    if (i.kind === 'stroke') continue;
    const w = d.windows.find((x) => near(d.box(i.id), x.box));
    // What is in a frame that is under a window is said once, for the frame.
    if (w && !(d.parent.has(i.id) && near(d.box(d.parent.get(i.id)!), w.box))) {
      out.push({ kind: 'under-window', about: about(i.id), text: `${i.kind === 'frame' ? 'The frame ' : ''}${name(i.id)} is partly under the ${windowName(w.kind)} window`, fix: all });
    }
  }
  for (const i of d.items.values()) {
    if (i.kind === 'stroke' || i.kind === 'frame') continue;
    const b = d.box(i.id);
    const f = d.parent.get(i.id);
    if (f) {
      if (!holds(d.box(f), b, 1)) out.push({ kind: 'out-of-frame', about: about(i.id, f), text: `${name(i.id)} is not wholly inside its frame ${name(f)}`, fix: fixFor(i.id) });
      continue;
    }
    const over = frames.find((x) => near(d.box(x), b));
    if (over) out.push({ kind: 'out-of-frame', about: about(i.id, over), text: `${name(i.id)} lies across the edge of the frame ${name(over)}`, fix: all });
  }
  for (let i = 0; i < frames.length; i++) {
    for (let k = i + 1; k < frames.length; k++) {
      const a = d.box(frames[i]!); const b = d.box(frames[k]!);
      if (near(a, b) && !holds(a, b) && !holds(b, a)) {
        out.push({ kind: 'frames-cross', about: about(frames[i]!, frames[k]!), text: `The frames ${name(frames[i]!)} and ${name(frames[k]!)} lie across each other`, fix: all });
      }
    }
  }
  // A wire that closes a circle has to run back: that is the person's drawing,
  // not a fault of the layout, and the draft leaves it out. The same goes for a
  // wire from one frame to another: bars stand under each other, so it has to
  // go down and back.
  // In a block of steps with one job (layoutSteps) the wires of the ones behind
  // run behind their neighbours: that is how a block is drawn.
  const role = rolesOf(cards, d.wires);
  for (const [a, b] of d.wires) {
    if (d.parent.get(a) !== d.parent.get(b)) continue;
    const from = d.box(a); const to = d.box(b);
    if (to.x < from.x + from.w) {
      out.push({ kind: 'step-left', about: about(b, a), text: `${name(b)} comes after ${name(a)} but does not stand to the right of it`, fix: fixFor(a, b) });
      continue;
    }
    const { p, q } = wireEnds(from, to);
    for (const c of cards) {
      if (c !== a && c !== b && role.get(c) !== role.get(a) && role.get(c) !== role.get(b) && wireHits(p, q, d.box(c))) {
        out.push({ kind: 'wire-behind', about: about(c, a, b), text: `The wire from ${name(a)} to ${name(b)} runs behind ${name(c)}`, fix: fixFor(a, b, c) });
      }
    }
  }
  return out;
}

/** The outermost frame something is in. */
export function topOf(d: Draft, id: string): string | undefined {
  let f = d.parent.get(id);
  while (f && d.parent.has(f)) f = d.parent.get(f);
  return f;
}
