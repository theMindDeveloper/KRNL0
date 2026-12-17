// What the engine needs to know about the cards besides their boxes: their
// names, which are events and when, the habits in the window's order, and what
// kind of task each one is.

import { isAllDayEvent, isRoutine, routineOccurrence, toYMD, type Habit } from '../../renderer/components/nodes/HabitNode/types';
import type { TodoState } from '../../renderer/components/nodes/TodoNode/types';
import { isBlockColor } from '../blockColors';
import { findTag, fixedTagColor, mergeTagLibrary } from '../tags/classify';
import { makeTagOrNull, tagCompletionsOf } from '../tags/resolver';
import { labelOfFrame, type ABoard, type ANode } from './draft';

export interface CardKind { id: string; label: string; /** A frame colour (a palette id), when the kind's colour is one. */ tint: string | null }

const stateOf = (n: { state?: unknown } | undefined): Record<string, unknown> =>
  (typeof n?.state === 'object' && n.state !== null ? (n.state as Record<string, unknown>) : {});

const pad = (n: number): string => String(n).padStart(2, '0');
const stamp = (ymd: string, min: number): string => `${ymd}T${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

/** The next time an event happens ("2026-12-20T17:00"), or the last when it is over; '9999' when it never does. */
export function nextDateOf(h: Habit, now: Date): string {
  const today = toYMD(now);
  // A row of events runs by when each one starts, also while a long one is on.
  if (isAllDayEvent(h)) return h.startsOn;
  const minute = now.getHours() * 60 + now.getMinutes();
  for (let i = 0; i < 400; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const ymd = toYMD(d);
    if (h.endsOn && ymd > h.endsOn) break;
    const occ = routineOccurrence(h, ymd);
    if (occ && !occ.skipped && (ymd > today || occ.endMin > minute)) return stamp(ymd, occ.startMin);
  }
  return h.endsOn && h.endsOn <= today ? stamp(h.endsOn, 0) : '9999';
}

export class Facts {
  readonly habits: readonly Habit[];
  private readonly byHabit: ReadonlyMap<string, Habit>;
  private readonly nodes: ReadonlyMap<string, ANode>;
  private kinds: Map<string, CardKind | null> | null = null;
  private tagOf: ((taskId: string | null, text: string, stored: string | null) => string | null) | null = null;

  constructor(private readonly board: ABoard, readonly now: Date = new Date()) {
    this.nodes = new Map(board.nodes.map((n) => [n.id, n]));
    const mother = board.nodes.find((n) => n.kind === 'habit' && n.isMother) ?? board.nodes.find((n) => n.kind === 'habit');
    const list = stateOf(mother)['habits'];
    this.habits = Array.isArray(list) ? (list as Habit[]) : [];
    this.byHabit = new Map(this.habits.map((h) => [h.id, h]));
  }

  habitOf(cardId: string): Habit | undefined {
    const id = stateOf(this.nodes.get(cardId))['habitId'];
    return typeof id === 'string' ? this.byHabit.get(id) : undefined;
  }

  isEvent(cardId: string): boolean { return isRoutine(this.habitOf(cardId)); }

  /** What the row of events is sorted by: an event's next date, a planned task's day and time. */
  readonly dateOf = (cardId: string): string | null => {
    const n = this.nodes.get(cardId);
    if (n?.kind === 'todo.task') {
      const at = stateOf(n)['scheduledFor'];
      return typeof at === 'string' && at ? at : null;
    }
    const h = this.habitOf(cardId);
    return h && isRoutine(h) ? nextDateOf(h, this.now) : null;
  };

  /** The last day of an event over several days. */
  untilOf(cardId: string): string | null {
    const h = this.habitOf(cardId);
    return h && isAllDayEvent(h) && h.endsOn !== h.startsOn ? h.endsOn : null;
  }

  /** The given habit cards in the Habits window's order (events are not among them). */
  habitCards(cardIds: readonly string[]): string[] {
    const at = new Map(this.habits.map((h, i) => [h.id, i]));
    const of = (id: string): number => at.get(this.habitOf(id)?.id ?? '') ?? Number.MAX_SAFE_INTEGER;
    return cardIds.filter((id) => this.nodes.get(id)?.kind === 'habit.lane' && !this.isEvent(id)).sort((a, b) => of(a) - of(b));
  }

  nameOf(id: string): string {
    const n = this.nodes.get(id);
    if (!n) return id;
    const s = stateOf(n);
    const short = (v: unknown): string => {
      const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
      return t.length > 80 ? `${t.slice(0, 79)}…` : t;
    };
    if (n.kind === 'todo.task') return short(s['text']) || 'a task without a name';
    if (n.kind === 'habit.lane') return short(this.habitOf(id)?.name) || 'a habit that is gone';
    if (n.kind === 'frame') return labelOfFrame(n) || 'a frame without a name';
    if (n.kind === 'text') return short(s['text']) || 'an empty note';
    if (n.kind === 'image') return short(s['alt']) || 'a picture';
    return short(s['title']) || n.kind;
  }

  /** A task's kind: the one on its card (its Todo row's, else what its words say). */
  kindOf(taskId: string): CardKind | null {
    this.kinds ??= new Map();
    const hit = this.kinds.get(taskId);
    if (hit !== undefined) return hit;
    const n = this.nodes.get(taskId);
    let out: CardKind | null = null;
    if (n?.kind === 'todo.task') {
      this.tagOf ??= makeTagOrNull(this.board.nodes as unknown as Array<Record<string, unknown>>, tagCompletionsOf(this.board));
      // A card made just now is not linked to its Todo row yet: its own tag speaks.
      const own = stateOf(n)['tag'];
      const tag = this.tagOf(taskId, String(stateOf(n)['text'] ?? ''), typeof own === 'string' ? own : null);
      const todo = this.board.nodes.find((x) => x.kind === 'todo' && x.isMother);
      const def = tag ? findTag(mergeTagLibrary((stateOf(todo) as Partial<TodoState>).tagLibrary), tag) : undefined;
      if (def) out = { id: def.id, label: def.label, tint: tintOf(def.color) };
    }
    this.kinds.set(taskId, out);
    return out;
  }
}

/** `var(--pick-lilac)` is a frame colour too; a kind with a colour of its own is not. */
function tintOf(color: string): string | null {
  const id = /^var\(--pick-([a-z]+)\)$/.exec(fixedTagColor(color))?.[1];
  return isBlockColor(id) ? id : null;
}
