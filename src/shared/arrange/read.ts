// The board as an assistant can understand it: what stands where in words, in
// reading order, one card to a line. One to a line is also a privacy rule: a
// line that names an event from Google Calendar is left out whole before an
// assistant sees it (Decision 73), and that must take nothing else with it.

import { CARD_W, FRAME_PAD, STEP_GAP } from './constants';
import { boundsOf, readingOrder } from './geometry';
import { problemsOf, windowName, type Problem } from './check';
import { cardsIn, stackOf } from './bars';
import type { Draft } from './draft';
import type { Facts } from './facts';
import { groupsOf } from './flow';

export interface ReadCard {
  id: string;
  text: string;
  what: 'task' | 'habit' | 'event';
  /** Its column when it is one of several steps, counted from 1. */
  column?: number;
  /** What it waits for, by name. */
  after?: string[];
  kind?: string;
  when?: string;
  /** Its last day, for an event over several days. */
  until?: string;
  done?: boolean;
}
export interface ReadThing { id: string; text: string; what: string }
export interface ReadFrame {
  id: string;
  label: string;
  color: string | null;
  /** Wired steps, each group in columns. */
  steps: ReadCard[][];
  /** Cards no wire joins, in reading order. */
  cards: ReadCard[];
  things: ReadThing[];
  /** The label of the frame it is in. */
  inFrame?: string;
  /** How many more steps fit at its right end. */
  room: number;
}
export interface BoardRead {
  board: { id: string; name: string };
  windows: string[];
  frames: ReadFrame[];
  loose: { steps: ReadCard[][]; cards: ReadCard[]; things: ReadThing[] };
  habits: ReadCard[];
  freeRoom: string;
  problems: Problem[];
}

const what = (kind: string | undefined): string => (kind === 'text' ? 'note' : kind === 'image' ? 'picture' : kind ?? 'drawing');

export function readDraft(d: Draft, facts: Facts, name: string, boardFlag = ''): BoardRead {
  const isHabit = new Set(facts.habitCards([...d.items.keys()]));
  const card = (id: string, column?: number): ReadCard => {
    const n = d.node(id)!;
    const s = (n.state ?? {}) as { done?: unknown; scheduledFor?: unknown };
    const after = column === undefined ? [] : d.wires.filter(([, b]) => b === id).map(([a]) => facts.nameOf(a));
    const kind = n.kind === 'todo.task' ? facts.kindOf(id)?.label : undefined;
    const when = facts.dateOf(id);
    return {
      id, text: facts.nameOf(id), what: n.kind === 'todo.task' ? 'task' : isHabit.has(id) ? 'habit' : 'event',
      ...(column !== undefined ? { column } : {}), ...(after.length ? { after } : {}), ...(kind ? { kind } : {}),
      ...(when && when !== '9999' ? { when } : {}), ...(facts.untilOf(id) ? { until: facts.untilOf(id)! } : {}), ...(s.done === true ? { done: true } : {}),
    };
  };
  const split = (ids: readonly string[]): { steps: ReadCard[][]; cards: ReadCard[] } => {
    const groups = groupsOf(ids.map((id) => ({ id, w: d.box(id).w, h: d.box(id).h })), d.wires, d.rank);
    return {
      steps: groups.filter((g) => g.wired).map((g) => [...g.ids]
        .sort((a, b) => g.column.get(a)! - g.column.get(b)! || d.box(a).y - d.box(b).y)
        .map((id) => card(id, g.column.get(id)! + 1))),
      cards: groups.filter((g) => !g.wired).map((g) => card(g.ids[0]!)),
    };
  };
  const things = (ids: readonly string[]): ReadThing[] => readingOrder(ids.filter((id) => d.items.get(id)!.kind === 'thing'), (id) => d.box(id))
    .map((id) => ({ id, text: facts.nameOf(id), what: what(d.node(id)?.kind) }));

  const frames = readingOrder(d.frames(), (id) => d.box(id)).map((f): ReadFrame => {
    const inner = d.members(f);
    const all = boundsOf(inner.filter((id) => d.items.get(id)!.kind !== 'frame').map((id) => d.box(id)));
    const b = d.box(f);
    const left = (all ? b.x + b.w - FRAME_PAD - (all.x + all.w) : b.w - 2 * FRAME_PAD + STEP_GAP) / (CARD_W + STEP_GAP);
    const tint = (d.node(f)!.config as { tint?: unknown } | null | undefined)?.tint;
    const up = d.parent.get(f);
    return {
      id: f, label: d.label(f), color: typeof tint === 'string' && tint !== 'neutral' ? tint : null,
      ...split(cardsIn(d, f)), things: things(inner), ...(up ? { inFrame: facts.nameOf(up) } : {}), room: Math.max(0, Math.floor(left + 0.01)),
    };
  });
  const loose = readingOrder(d.loose('card'), (id) => d.box(id));
  const stack = stackOf(d);
  return {
    board: { id: d.canvasId, name },
    windows: [...new Set(d.windows.map((w) => windowName(w.kind)))],
    frames,
    loose: { ...split(loose.filter((id) => !isHabit.has(id))), things: things(d.loose()) },
    habits: loose.filter((id) => isHabit.has(id)).map((id) => card(id)),
    freeRoom: stack
      ? `under the last bar (${facts.nameOf(stack.frames[stack.frames.length - 1]!)}), as much as you need`
      : 'under the windows, as much as you need',
    problems: problemsOf(d, facts, boardFlag),
  };
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "Sat 19 Dec 14:00" */
export function whenWords(iso: string): string {
  const d = new Date(iso.length > 10 ? iso : `${iso}T00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  return iso.length > 10 ? `${day} ${iso.slice(11, 16)}` : day;
}

function cardLine(c: ReadCard, short: (id: string) => string): string {
  const extra = [c.what === 'task' ? null : c.what, c.kind ?? null, c.when ? `${whenWords(c.when)}${c.until ? ` to ${whenWords(c.until)}` : ''}` : null, c.done ? 'done' : null,
    c.after?.length ? `after ${c.after.map((a) => `"${a}"`).join(' and ')}` : null].filter(Boolean);
  return `"${c.text}"${extra.length ? `, ${extra.join(', ')}` : ''}  [${short(c.id)}]`;
}

function cardLines(steps: readonly ReadCard[][], cards: readonly ReadCard[], short: (id: string) => string, pad: string): string[] {
  const out: string[] = [];
  for (const g of steps) {
    out.push(`${pad}steps, left to right:`);
    const inColumn = new Map<number, number>();
    for (const c of g) inColumn.set(c.column!, (inColumn.get(c.column!) ?? 0) + 1);
    for (const c of g) {
      const n = inColumn.get(c.column!)!;
      out.push(`${pad}  ${c.column}. ${cardLine(c, short)}${n > 1 ? `  (one of ${n} at the same time)` : ''}`);
    }
  }
  if (cards.length) {
    if (steps.length) out.push(`${pad}on their own:`);
    for (const c of cards) out.push(`${pad}${steps.length ? '  ' : ''}- ${cardLine(c, short)}`);
  }
  return out;
}

export function frameLines(f: ReadFrame, short: (id: string) => string, pad = '  '): string[] {
  const n = f.steps.reduce((s, g) => s + g.length, 0) + f.cards.length;
  const head = [n ? plural(n, 'card') : 'empty', f.color, f.inFrame ? `inside "${f.inFrame}"` : null,
    f.room ? `room for ${f.room} more` : 'full: it grows when something is added'].filter(Boolean).join(', ');
  return [
    `${pad}"${f.label || '(no name)'}"  ${head}  [${short(f.id)}]`,
    ...cardLines(f.steps, f.cards, short, `${pad}  `),
    ...f.things.map((t) => `${pad}  ${t.what}: "${t.text}"  [${short(t.id)}]`),
  ];
}

export function boardWords(r: BoardRead, short: (id: string) => string): string {
  const L: string[] = [];
  L.push(`Board "${r.board.name}": ${plural(r.frames.length, 'frame')}, ${r.problems.length ? plural(r.problems.length, 'problem') : 'nothing wrong with the layout'}`);
  L.push('', `Windows, left to right (they never move): ${r.windows.join(', ') || 'none shown'}`);
  L.push('', r.frames.length ? 'Frames, top to bottom:' : 'Frames: none yet');
  for (const f of r.frames) L.push(...frameLines(f, short));
  const { steps, cards, things } = r.loose;
  if (steps.length || cards.length || things.length) {
    L.push('', 'In no frame:');
    L.push(...cardLines(steps, cards, short, '  '), ...things.map((t) => `  ${t.what}: "${t.text}"  [${short(t.id)}]`));
  }
  if (r.habits.length) {
    L.push('', 'Habit cards, under the Habits window:');
    L.push(...r.habits.map((h) => `  - ${cardLine({ ...h, what: 'task' }, short)}`));
  }
  L.push('', `Free room: ${r.freeRoom}`);
  if (r.problems.length) L.push('', 'Problems:', ...problemLines(r.problems));
  return L.join('\n');
}

export const problemLines = (ps: readonly Problem[]): string[] => ps.map((p) => `  - ${p.text}. Fix: ${p.fix}`);
