// "Welcome back" (launch-experience.md F12–F15, F14c): after two or more days
// away, once, a checklist of what was planned meanwhile. You know what you did,
// so ticking comes first: a tick counts on the day it was planned. Only what is
// still open gets Move / Won't do. Nothing moves by itself, and the main button
// moves nothing. A broken streak is said plainly, with the best run, no guilt.
//
// Drawn in the day moments' family (DayMoments/cards.tsx Shell, framed): the
// days away as a sky, one moon per night, today the sun; under each night the
// plans that waited, lit as you tick them. The list sits calmly on the app's
// paper below and scrolls; the action bar stays.

import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Z } from '../ui/layers';
import { Shell } from '../DayMoments/cards';
import { AWAY_ART, AwaySky, type AwayDay } from '../DayMoments/arts';
import { closeWelcomeBack, refreshWelcomeBack, todayYMD, useLaunchStore } from '../../launch/launchStore';
import { landingTimes, type Catchup, type SlippedTask } from '../../launch/catchup';
import { useBoardStore } from '../../store/boardStore';
import { focusNode } from '../../store/scheduleActions';
import { dayLabel, setPlanDone, todoRowOf, wontDoTask } from '../../store/planActions';
import { ContextMenu, type ContextMenuItem } from '../ContextMenu';
import { MenuIcon } from '../ui/menuIcons';
import type { TodoState } from '../nodes/TodoNode/types';
import { toneVarForTask } from '../../utils/taskColor';

const DAY = 86_400_000;

function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00`);
  d.setDate(d.getDate() + n);
  return todayYMD(d);
}

function dayParts(ymd: string): { dow: string; num: string } {
  const d = new Date(`${ymd}T00:00:00`);
  return { dow: d.toLocaleDateString('en-GB', { weekday: 'short' }), num: String(d.getDate()) };
}

/** How long a task's block is, from the board (its plan, else 30 minutes). */
function lengthOf(id: string): number {
  const n = useBoardStore.getState().board?.nodes.find((x) => x.id === id);
  const s = (n?.state ?? {}) as { scheduledDurationMin?: unknown; plannedMin?: unknown };
  const v = typeof s.scheduledDurationMin === 'number' ? s.scheduledDurationMin : typeof s.plannedMin === 'number' ? s.plannedMin : 30;
  return v > 0 ? v : 30;
}

/** Every task that moves: the heads, and the followers that slipped too. */
function moving(tasks: readonly SlippedTask[]): Array<{ id: string; time: string; lengthMin: number }> {
  const out: Array<{ id: string; time: string; lengthMin: number }> = [];
  for (const t of tasks) {
    // Followers without their own time run right after the head: the head's
    // landing slot must hold the whole chain, or they land on another plan.
    const chained = t.followers.filter((f) => f.time === undefined).reduce((sum, f) => sum + lengthOf(f.id), 0);
    out.push({ id: t.id, time: t.time, lengthMin: lengthOf(t.id) + chained });
    for (const f of t.followers) if (f.time !== undefined) out.push({ id: f.id, time: f.time, lengthMin: lengthOf(f.id) });
  }
  return out;
}

/**
 * Re-plan tasks through their own node's command (the store path, rule 5).
 * A follower that slipped too moves with its head. Moving to today never
 * lands on a time already past (F27): those line up from now.
 */
/** The day's other open plans, as spans, so moved tasks land around them. */
function plansOn(day: string, moving: ReadonlySet<string>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const n of useBoardStore.getState().board?.nodes ?? []) {
    if (n.kind !== 'todo.task' || moving.has(n.id)) continue;
    const s = n.state as { scheduledFor?: unknown; done?: unknown };
    if (s.done === true || typeof s.scheduledFor !== 'string' || !s.scheduledFor.startsWith(`${day}T`)) continue;
    const at = new Date(s.scheduledFor).getTime();
    if (Number.isFinite(at)) out.push([at, at + lengthOf(n.id) * 60_000]);
  }
  return out;
}

async function plan(tasks: readonly SlippedTask[], day: string | null): Promise<void> {
  const { makeCommandHandler } = await import('../Canvas/commandDispatch');
  const items = moving(tasks);
  const at = day === null ? null : landingTimes(items, day, todayYMD(), Date.now(), plansOn(day, new Set(items.map((i) => i.id))));
  for (const it of items) makeCommandHandler(it.id)('task.setSchedule', { scheduledFor: at === null ? null : at.get(it.id) ?? null });
  refreshWelcomeBack();
}


/** One checklist row: a slipped task, or an open follower listed under it. */
interface Row {
  id: string;
  text: string;
  /** "Fri 13 · 10:00", or "after <head>" for a follower with no time of its own. */
  when: string;
  tag?: string;
  /** The head's id for a follower row. */
  headId: string | null;
  /** How this row moves on its own (a follower moves alone once its head is settled). */
  move: SlippedTask;
}

/** The rows, fixed when the dialog opens, so ticked rows stay in view. */
function rowsOf(tasks: readonly SlippedTask[]): Row[] {
  const out: Row[] = [];
  for (const t of tasks) {
    const d = dayParts(t.wasDay);
    out.push({ id: t.id, text: t.text, when: `${d.dow} ${d.num} · ${t.time}`, ...(t.tag ? { tag: t.tag } : {}), headId: null, move: t });
    for (const f of t.followers) {
      out.push({
        id: f.id, text: f.text, headId: t.id,
        when: f.time ? `${d.dow} ${d.num} · ${f.time}` : `after ${t.text}`,
        move: { id: f.id, text: f.text, wasDay: t.wasDay, time: f.time ?? t.time, followers: [] },
      });
    }
  }
  return out;
}

type RowState = 'open' | 'done' | 'dropped' | 'moved' | 'gone';

const MOVE_WORD: Record<string, string> = { today: 'today', tomorrow: 'tomorrow', off: 'off the calendar' };

const PATHS: Record<string, ReactNode> = {
  today: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" /></>,
  tomorrow: <path d="M5 12h12M13 7l5 5-5 5" />,
  unplan: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4M10 13.5l4 4M14 13.5l-4 4" /></>,
  bring: <path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5M4.5 19.5h15" />,
  follows: <path d="M6 4v8a3 3 0 0 0 3 3h10M15 11l4 4-4 4" />,
  flame: <path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.6 3-5.3 3.6-8.8 2.6 1.4 4 3.6 4.1 5.6 1-.6 1.6-1.7 1.8-3 1.9 1.6 3.5 3.8 3.5 6.3 0 3.5-2.6 6.1-6.5 6.1z" />,
  locate: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  drop: <><circle cx="12" cy="12" r="8.5" /><path d="M6 18L18 6" /></>,
};

function Icon({ name, size = 14 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0 }}>
      {PATHS[name]}
    </svg>
  );
}


/** The checklist's live state, shared by the rows, the picture and the footer. */
function useChecklist(rows: readonly Row[], today: string) {
  const board = useBoardStore((st) => st.board);
  const [moved, setMoved] = useState<ReadonlyMap<string, string>>(new Map());

  const stateOf = (r: Row): RowState => {
    const node = board?.nodes.find((x) => x.id === r.id && x.kind === 'todo.task');
    if (!node) return 'gone';
    const ts = node.state as { done?: boolean; todoItemId?: string | null; parentTodoId?: string };
    if (ts.done === true) return 'done';
    const todo = board?.nodes.find((x) => x.id === ts.parentTodoId && x.kind === 'todo');
    if ((todo?.state as TodoState | undefined)?.items.some((i) => i.id === ts.todoItemId && i.droppedAt !== undefined)) return 'dropped';
    return moved.has(r.id) ? 'moved' : 'open';
  };
  const states = new Map(rows.map((r) => [r.id, stateOf(r)]));
  const live = rows.filter((r) => states.get(r.id) !== 'gone');
  const open = live.filter((r) => states.get(r.id) === 'open');
  const doneCount = live.filter((r) => states.get(r.id) === 'done').length;

  /** What moves when `rows` move: a head takes its open followers along. */
  const units = (picked: readonly Row[]): SlippedTask[] => {
    const ids = new Set(picked.map((r) => r.id));
    const out: SlippedTask[] = [];
    for (const r of picked) {
      if (r.headId !== null && ids.has(r.headId)) continue; // moves with its head
      out.push(r.headId === null
        ? { ...r.move, followers: r.move.followers.filter((f) => states.get(f.id) === 'open') }
        : r.move);
    }
    return out;
  };
  const placeRows = (picked: readonly Row[], where: 'today' | 'tomorrow' | 'off') => {
    const day = where === 'today' ? today : where === 'tomorrow' ? addDays(today, 1) : null;
    const us = units(picked);
    void plan(us, day);
    const next = new Map(moved);
    for (const u of us) {
      next.set(u.id, MOVE_WORD[where]!);
      for (const f of u.followers) next.set(f.id, MOVE_WORD[where]!);
    }
    setMoved(next);
  };
  return { board, moved, states, live, open, doneCount, placeRows };
}
type Checklist = ReturnType<typeof useChecklist>;

/** F14c — the loose ends as a checklist: tick first, then place what is left. */
function ChecklistRows({ cl }: { cl: Checklist }) {
  const [menu, setMenu] = useState<{ x: number; y: number; row: Row } | null>(null);
  const openMenu = (e: MouseEvent, row: Row) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({ x: r.left, y: r.bottom + 4, row });
  };
  const menuItems = (row: Row): ContextMenuItem[] => [
    { label: 'Today', icon: <MenuIcon name="day" />, hint: 'around today’s plans', onSelect: () => cl.placeRows([row], 'today') },
    { label: 'Tomorrow', icon: <MenuIcon name="when" />, hint: 'same time', onSelect: () => cl.placeRows([row], 'tomorrow') },
    { label: 'Off the calendar', icon: <MenuIcon name="unschedule" />, hint: 'stays in the list', divider: true, onSelect: () => cl.placeRows([row], 'off') },
  ];

  return (
    <>
    <ul className="dmw-list" data-testid="welcome-checklist" aria-label="Plans that waited">
      {cl.live.map((r) => {
        const st = cl.states.get(r.id)!;
        const tone = toneVarForTask(r.id);
        const node = cl.board?.nodes.find((x) => x.id === r.id);
        const doneAt = (node?.state as { completedAt?: string } | undefined)?.completedAt;
        const status = st === 'done' ? `done · counts ${doneAt ? dayLabel(Date.parse(doneAt)) : 'today'}`
          : st === 'dropped' ? "won't do"
          : st === 'moved' ? `moved · ${cl.moved.get(r.id)}`
          : null;
        return (
          <li key={r.id} className={`dmw-row is-${st}${r.headId ? ' is-follower' : ''}`} data-testid={`welcome-row-${r.id}`}>
            <button
              type="button"
              className={`task-check${st === 'done' ? ' task-check--done' : ''}`}
              style={{ marginTop: 0 }}
              role="checkbox"
              aria-checked={st === 'done'}
              aria-label={`Did it: ${r.text}`}
              data-testid={`welcome-check-${r.id}`}
              disabled={st === 'dropped'}
              onClick={() => { void setPlanDone(r.id, st !== 'done'); }}
            >
              {st === 'done' && <span className="task-check__mark"><Icon name="check" size={11} /></span>}
            </button>
            <div className="dmw-row__main">
              <span className="dmw-row__title" title={r.text}>
                {r.headId && <span className="dmw-row__follows" aria-label="follows the task above"><Icon name="follows" size={12} /></span>}
                {r.text}
              </span>
              <span className="dmw-row__meta">
                {r.tag && <span className="dmw-tag" style={{ color: `color-mix(in srgb, ${tone} 70%, var(--ink))` }}><i style={{ background: tone }} />{r.tag.toLowerCase()}</span>}
                <span className={status ? `dmw-status is-${st}` : 'dmw-when'}>{status ?? r.when}</span>
              </span>
            </div>
            <div className="dmw-row__actions">
              {st === 'open' && (
                <>
                  <button type="button" className="ln-btn ln-btn--xs ln-btn--line dmw-ic" data-testid={`welcome-move-${r.id}`} aria-haspopup="menu" onClick={(e) => openMenu(e, r)}>Move<Icon name="tomorrow" size={12} /></button>
                  {todoRowOf(r.id) && <button type="button" className="ln-btn ln-btn--xs dmw-quiet" data-testid={`welcome-wontdo-${r.id}`} onClick={() => { wontDoTask(r.id); }} title="Skip it on purpose: kept in your list as won't do, not counted as missed">Won't do</button>}
                </>
              )}
              <button type="button" className="ln-btn ln-btn--xs dmw-icon" onClick={() => { closeWelcomeBack(); focusNode(r.id); }} title="Show it on the canvas" aria-label="Show on the canvas"><Icon name="locate" size={14} /></button>
            </div>
          </li>
        );
      })}
    </ul>
    {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.row)} onDismiss={() => setMenu(null)} />}
    </>
  );
}

export function WelcomeBack() {
  const welcome = useLaunchStore((s) => s.welcome);

  useEffect(() => {
    if (!welcome) return;
    // Escape over an open Move menu closes only the menu (it is still in the page when this runs).
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[role="menu"]')) closeWelcomeBack(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [welcome]);

  if (!welcome) return null;
  return createPortal(
    <div className="ln-scrim" style={{ zIndex: Z.modal }} onClick={closeWelcomeBack} data-testid="welcome-back">
      <WelcomeCard key={welcome.catchup.today} welcome={welcome} onClose={closeWelcomeBack} />
    </div>,
    document.body,
  );
}

type Welcome = NonNullable<ReturnType<typeof useLaunchStore.getState>['welcome']>;

/** The most nights the picture draws (a longer absence keeps its last nights). */
const MAX_NIGHTS = 60;

/** The card itself, without the scrim (the dev gallery shows it side by side with the day cards). */
export function WelcomeCard({ welcome, onClose }: { welcome: Welcome; onClose: () => void }) {
  const { catchup, awayMs } = welcome;
  // Fixed when the dialog opens: a ticked or moved row stays, marked.
  const [rows] = useState(() => rowsOf(catchup.tasks));
  const today = catchup.today;
  const cl = useChecklist(rows, today);
  const days = awayMs !== null ? Math.max(1, Math.floor(awayMs / DAY)) : null;
  const fromDay = awayMs !== null ? todayYMD(new Date(Date.now() - awayMs)) : addDays(today, -3);
  const from = dayParts(fromDay);
  const to = dayParts(today);

  // The picture: one entry per day from the day you left to today, each with its plans.
  const sky: AwayDay[] = [];
  for (let d = fromDay < addDays(today, -MAX_NIGHTS) ? addDays(today, -MAX_NIGHTS) : fromDay; d <= today; d = addDays(d, 1)) sky.push({ date: d, marks: [] });
  if (sky.length === 1) sky.unshift({ date: addDays(today, -1), marks: [] });
  for (const r of cl.live) {
    const st = cl.states.get(r.id);
    const at = sky.findIndex((d) => d.date >= r.move.wasDay);
    const slot = sky[Math.max(0, Math.min(sky.length - 2, at < 0 ? sky.length - 2 : at))];
    slot?.marks.push(st === 'done' ? 'done' : st === 'open' ? 'open' : 'off');
  }

  const due = catchup.due ?? [];
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  // The month only when the absence crosses one, so "Fri 13 to Sun 13" never reads as the same day.
  const month = (ymd: string) => (fromDay.slice(0, 7) === today.slice(0, 7) ? '' : ` ${new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { month: 'short' })}`);
  const date = days !== null
    ? `Away ${days} day${days === 1 ? '' : 's'}, ${from.dow} ${from.num}${month(fromDay)} to ${to.dow} ${to.num}${month(today)}`
    : `Since ${from.dow} ${from.num}${month(fromDay)}`;

  return (
    <Shell
      label="Welcome back"
      testId="welcome-card"
      className="dmw"
      art={AWAY_ART}
      layout="framed"
      scene={<AwaySky days={sky} />}
      date={date}
      headline="Welcome back."
      wordsAt="top"
      action={rows.length > 0 ? 'Close' : 'Plan today'}
      ctaTestId="welcome-done"
      footer={(
        <>
          {rows.length > 0 && <span className="dmw-tally" data-testid="welcome-tally"><b>{cl.doneCount} done</b> · {cl.open.length} open</span>}
          <span className="dmw-spacer" />
          {/* The main button never moves anything (F14b/F14c); this one says what it moves. */}
          {cl.open.length > 0 && (
            <button type="button" className="ln-btn ln-btn--sm ln-btn--line dmw-ic" data-testid="welcome-move-all" onClick={() => cl.placeRows(cl.open, 'today')}>
              <Icon name="bring" size={13} />Move the {cl.open.length} open to today
            </button>
          )}
        </>
      )}
      onClose={onClose}
    >
      {rows.length > 0
        ? <>
            <p className="dmw-lead">Tick what you did. It counts on the day you planned it.</p>
            <ChecklistRows cl={cl} />
          </>
        : due.length === 0 && <p className="dmw-lead">Nothing slipped. Your board is as you left it.</p>}

      {due.length > 0 && (
        <section className="dmw-group" data-testid="welcome-due">
          <h3>Due</h3>
          <ul className="dmw-list">
            {due.map((d) => {
              const was = dayParts(d.dueOn);
              return (
                <li key={d.id} className="dmw-row">
                  <div className="dmw-row__main">
                    <span className="dmw-row__title" title={d.text}>{d.text}</span>
                    <span className="dmw-row__meta"><span className={d.overdue ? 'dmw-when is-late' : 'dmw-when'}>{d.overdue ? `was due ${was.dow} ${was.num}` : 'due today'}</span></span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {catchup.habits.length > 0 && (
        <section className="dmw-group" data-testid="welcome-habits">
          <h3>Habits</h3>
          <ul className="dmw-habits">
            {catchup.habits.map((h) => {
              const colour = `var(--pick-${h.color})`;
              return (
                <li key={h.id} className="dmw-habit">
                  <span className="dmw-habit__name" title={h.name}>{h.name}</span>
                  <span className="dmw-habit__week" aria-hidden>
                    {week.map((d) => <i key={d} className={d === today ? 'is-today' : undefined} style={h.log.includes(d) ? { background: colour, boxShadow: 'none' } : undefined} />)}
                  </span>
                  <span className={h.broken ? 'dmw-habit__say' : 'dmw-habit__say is-going'}>
                    {h.broken
                      ? <>Start again {h.unit === 'week' ? 'this week' : 'today'}<span> · best {h.best}{h.unit === 'week' ? 'w' : ''}</span></>
                      : <><Icon name="flame" size={12} />{h.current} {h.unit === 'week' ? (h.current === 1 ? 'week' : 'weeks') : h.current === 1 ? 'day' : 'days'}, still going</>}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </Shell>
  );
}
