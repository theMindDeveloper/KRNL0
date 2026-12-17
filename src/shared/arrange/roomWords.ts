// What a command did to make room, for its answer: "Math grew; Thesis moved
// down to make room".

import { boardFlagOf, frameRef } from './check';
import type { Draft } from './draft';
import type { Facts } from './facts';
import { holds } from './geometry';

export interface Room {
  /** Frames that grew, by name. */
  grew: string[];
  /** Frames that went down, by name. */
  down: string[];
  /** Loose cards and notes that went down. */
  loose: number;
  /** A card that found no room in its frame, and the command that brings it in. */
  outside: Array<{ card: string; frame: string; fix: string }>;
}

export const NO_ROOM: Room = { grew: [], down: [], loose: 0, outside: [] };

export function roomOf(d: Draft, facts: Facts, ids: readonly string[]): Room {
  const isFrame = (id: string): boolean => d.items.get(id)?.kind === 'frame';
  const inOrder = (set: ReadonlySet<string>): string[] => [...set].filter(isFrame).sort((a, b) => d.box(a).y - d.box(b).y).map((f) => facts.nameOf(f));
  return {
    grew: inOrder(d.grew),
    down: inOrder(d.wentDown),
    loose: [...d.wentDown].filter((id) => !isFrame(id)).length,
    outside: ids.flatMap((id) => {
      const f = d.parent.get(id);
      return f && !holds(d.box(f), d.box(id), 1) ? [{ card: facts.nameOf(id), frame: facts.nameOf(f), fix: `krnl arrange tidy ${frameRef(d, f)}${boardFlagOf(d.board, d.canvasId)}` }] : [];
    }),
  };
}

const list = (names: readonly string[]): string => names.map((n) => `"${n}"`).join(', ').replace(/, (?=[^,]*$)/, ' and ');

/** Empty when there is nothing to say. */
export function roomWords(r: Room): string {
  const out: string[] = [];
  const down = [...(r.down.length ? [list(r.down)] : []), ...(r.loose ? [`${r.loose} loose ${r.loose === 1 ? 'thing' : 'things'}`] : [])].join(' and ');
  if (r.grew.length) out.push(`${list(r.grew)} grew${down ? `; ${down} moved down to make room` : ''}.`);
  else if (down) out.push(`${down} moved down to make room.`);
  for (const o of r.outside) out.push(`"${o.card}" found no room in "${o.frame}" and stands outside it for now. ${o.fix} brings it in.`);
  return out.join(' ');
}
