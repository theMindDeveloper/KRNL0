// DEV-ONLY browser preview bridge.
//
// `vite --config vite.preview.config.ts` serves the renderer in a plain
// browser where Electron's preload (window.krnl) is missing, so no board ever
// loads. index.tsx installs this fake bridge only when import.meta.env.DEV is
// true and window.krnl is absent, so production builds never include it.
//
// `?fixture=<name>` picks the board. Fixtures are built relative to "today" so
// the week/day views always have something to show.

import { pulseOf } from '../../shared/health/pulse';
import { answerSleep } from '../../shared/health/sleepSpans';
import { makeDemo } from '../../shared/health/synthetic';
import { buildHealthReport } from '../../shared/health/engine';
import { buildDayDetail } from '../../shared/health/dayDetail';
import { LIVE_ID, meaningOf } from '../../shared/health/meaning';
import type { LiveSpanInput } from '../../shared/health/window';
import { coachOf, type CoachMoment } from '../../shared/coach';
import { demoCoachInput } from '../../shared/coach/demo';
import { addDaysYMD, localYMD } from '../../shared/ymd';
import { applyPlan, parsePlan, tidyBoard, type ABoard } from '../../shared/arrange';
import { LiveHr, type LiveStore } from '../../main/health/liveHr';
import { FakeRadio, FAKE_DEVICE } from '../../main/health/fakeRadio';
import type { DailyHealth, HealthState } from '../../shared/health/types';

type Json = Record<string, unknown>;
/** The demo minutes and nights, made once for a range and a quarter of an hour: making them takes most of a second, reading them does not. */
const demos = new Map<string, ReturnType<typeof makeDemo>>();
function demoFrom(from: string, to: string, now: number): ReturnType<typeof makeDemo> {
  const key = `${from}|${to}|${Math.floor(now / 900_000)}`;
  let d = demos.get(key);
  if (!d) { demos.clear(); d = makeDemo({ from, to, spans: [], now }); demos.set(key, d); }
  return d;
}

const pad = (n: number) => String(n).padStart(2, '0');

function localISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function at(hh: number, mm = 0, dayOffset = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hh, mm, 0, 0);
  return d;
}

function mothers(): Json[] {
  const today = ymd(new Date());
  return [
    {
      id: 'mother-pomo', kind: 'pomo', position: { x: -1400, y: 0 }, isMother: true,
      state: {
        status: 'idle', startedAt: null, durationMin: 25, breakMin: 5, label: '',
        sessionsCompleted: 0, activeTaskId: null, history: [], pausedAt: null,
        pausedElapsedMs: 0, sessionWorkSec: 0,
      },
      config: { sessionMin: 25, shortBreakMin: 5, longBreakMin: 15, longBreakEvery: 4, stationSlot: 'top-left' },
    },
    {
      id: 'mother-todo', kind: 'todo', position: { x: -840, y: 0 }, isMother: true,
      state: { items: [] }, config: { showCompleted: true, maxVisible: 50, stationSlot: 'top-center' },
    },
    {
      id: 'mother-habit', kind: 'habit', position: { x: -280, y: 0 }, isMother: true,
      state: { habits: [] }, config: { maxHabits: 5, weekStartsOn: 'monday', view: 'week', stationSlot: 'top-right-pre' },
    },
    {
      id: 'mother-calendar', kind: 'calendar', position: { x: 280, y: 0 }, isMother: true,
      state: { selectedDate: null, anchorDate: today },
      config: { view: 'week', weekStartsOn: 'monday', showHabits: true, showPomoHeatmap: true, hourRange: { start: 6, end: 23 }, stationSlot: 'top-right-upper' },
    },
    {
      id: 'mother-clock', kind: 'clock', position: { x: 840, y: 0 }, isMother: true,
      state: { linkedTodoId: null, viewWindow: 0, selectedDate: today }, config: { stationSlot: 'top-right-lower' },
    },
    {
      id: 'mother-term', kind: 'term', position: { x: 1400, y: 0 }, isMother: true,
      state: { sessionId: null, title: 'Terminal' }, config: { shell: 'default', fontSize: 13, stationSlot: 'bottom-strip' },
    },
  ];
}

let seq = 0;

function addTask(nodes: Json[], items: Json[], id: string, text: string, plannedMin: number, scheduledFor?: Date, extra: Json = {}): void {
  seq++;
  const itemId = `item-${id}`;
  items.push({
    id: itemId, text, done: false, createdAt: new Date(Date.now() - (100 - seq) * 1000).toISOString(),
    completedAt: null, taskNodeId: id, ...(scheduledFor ? { scheduledFor: localISO(scheduledFor) } : {}),
  });
  nodes.push({
    id, kind: 'todo.task', position: { x: -840 + (seq % 4) * 300, y: 620 + Math.floor(seq / 4) * 180 }, isMother: false,
    state: {
      text, done: false, durationMin: plannedMin, eta: `~${plannedMin} min`, sequenceNumber: seq, layer: 0,
      createdAt: new Date(Date.now() - (100 - seq) * 1000).toISOString(), parentTodoId: 'mother-todo',
      parentTaskId: null, todoItemId: itemId, pomoSessionsCompleted: 0, plannedMin, secondsAccumulated: 0,
      currentSessionElapsedSec: 0, kind: 'event',
      ...(scheduledFor ? { scheduledFor: localISO(scheduledFor), scheduledDurationMin: plannedMin } : {}),
      ...extra,
    },
    config: { showDuration: true },
  });
}

function chain(edges: Json[], from: string, to: string): void {
  edges.push({ id: `edge-${from}-${to}`, from: { nodeId: from, event: 'task.next' }, to: { nodeId: to, command: 'task.activate' }, enabled: true });
}

function span(id: string, start: Date, end: Date, kind: 'work' | 'break', taskId: string | null, label: string): Json {
  return {
    id, startedAt: start.toISOString(), endedAt: end.toISOString(),
    durationMin: Math.round((end.getTime() - start.getTime()) / 60000), label, completed: kind === 'work',
    taskId, kind,
  };
}

/** Every layout failure case at once: forks, overlaps, crowding, midnight, reality. */
function stressBoard(): Json {
  seq = 0;
  const nodes = mothers();
  const edges: Json[] = [];
  const items: Json[] = [];

  // Chain with a 3-way parallel fork: Study → (Read A | Read B | Read C) → Summarize
  addTask(nodes, items, 't-study', 'Study math', 60, at(9, 0));
  addTask(nodes, items, 't-read-a', 'Read chapter A', 45);
  addTask(nodes, items, 't-read-b', 'Read chapter B', 30);
  addTask(nodes, items, 't-read-c', 'Read chapter C', 60);
  addTask(nodes, items, 't-sum', 'Summarize notes', 30);
  chain(edges, 't-study', 't-read-a');
  chain(edges, 't-study', 't-read-b');
  chain(edges, 't-study', 't-read-c');
  chain(edges, 't-read-a', 't-sum');
  chain(edges, 't-read-b', 't-sum');
  chain(edges, 't-read-c', 't-sum');

  // Independent task overlapping the fork.
  addTask(nodes, items, 't-call', 'Call with Sam', 90, at(10, 15));

  // Five short tasks crowded into one hour.
  ['Email', 'Groceries', 'Pay rent', 'Laundry', 'Plan week'].forEach((t, i) => {
    addTask(nodes, items, `t-crowd-${i}`, t, 20, at(14, i * 10));
  });

  // Crosses midnight.
  addTask(nodes, items, 't-late', 'Late coding', 150, at(22, 30));

  // Tomorrow: two-task chain.
  addTask(nodes, items, 't-tmr-1', 'Physics', 120, at(9, 30, 1));
  addTask(nodes, items, 't-tmr-2', 'Physics exercises', 60);
  chain(edges, 't-tmr-1', 't-tmr-2');

  const todo = nodes.find((n) => n.id === 'mother-todo')!;
  todo['state'] = { items };

  // Pomo reality: work, pause gap, work, break, work.
  const pomo = nodes.find((n) => n.id === 'mother-pomo')!;
  (pomo['state'] as Json)['history'] = [
    span('r1', at(9, 5), at(9, 50), 'work', 't-study', 'Study math'),
    span('r2', at(10, 5), at(10, 40), 'work', 't-study', 'Study math'),
    span('r3', at(10, 40), at(10, 55), 'break', null, ''),
    span('r4', at(10, 55), at(11, 45), 'work', 't-read-a', 'Read chapter A'),
    span('r5', at(14, 0), at(14, 25), 'work', null, ''),
  ].filter((x) => Date.parse(String(x['endedAt'])) <= Date.now());

  // Finished tasks + a deleted one in the completion ledger, so the analytics
  // "Plan vs actual" view has something to compare.
  for (const id of ['t-study', 't-read-a', 't-read-b']) {
    const st = nodes.find((n) => n.id === id)!['state'] as Json;
    st['done'] = true;
    st['completedAt'] = at(12, 0).toISOString();
  }
  (pomo['state'] as Json)['history'] = [
    ...((pomo['state'] as Json)['history'] as Json[]),
    span('r6', at(16, 0, -2), at(17, 40, -2), 'work', 'gone-essay', 'Essay draft'),
    span('r7', at(10, 0, -3), at(10, 50, -3), 'work', 't-read-b', 'Read chapter B'),
    span('r8', at(15, 0, -4), at(16, 10, -4), 'work', null, ''),
  ];
  // Decision 76 — the Health window (hidden until the toolbar shows it; `?health=show` shows it).
  nodes.push({ id: 'mother-health', kind: 'health', position: { x: 2520, y: 0 }, isMother: true, state: { view: 'today', rangeDays: 30, stage: 'lime' }, config: { stationSlot: 'bottom-right-pre', stationHidden: new URLSearchParams(location.search).get('health') !== 'show' } });
  nodes.push({
    // Decision 32 — analytics is the seventh mother (slot 'main').
    id: 'mother-analytics', kind: 'analytics', position: { x: 1960, y: 0 }, isMother: true,
    state: { view: 'estimates', rangeDays: 7, metric: 'taskCount', width: 540, height: 540, hiddenCards: [], pinnedCards: [], settingsOpen: false },
    config: { stationSlot: 'bottom-right-pre' },
  });

  const habit = nodes.find((n) => n.id === 'mother-habit')!;
  habit['state'] = {
    habits: [
      { id: 'h-run', name: 'Run', createdAt: new Date(Date.now() - 20 * 864e5).toISOString(), log: [], archived: false, color: 'acid', schedule: { kind: 'daily', timeOfDay: '07:00', durationMin: 30 } },
    ],
  };

  return {
    version: 1, schemaVersion: 2, savedAt: new Date().toISOString(),
    viewport: { x: 0, y: 220, zoom: 1 }, layoutMode: 'station', nodes, edges,
    completions: [
      { taskId: 'gone-essay', text: 'Essay draft', plannedMin: 60, completedAt: at(18, 0, -2).toISOString() },
      ...['t-study', 't-read-a', 't-read-b'].map((id) => {
        const st = nodes.find((n) => n.id === id)!['state'] as Json;
        return { taskId: id, text: st['text'], plannedMin: st['plannedMin'], completedAt: st['completedAt'] };
      }),
    ],
  };
}

/** `?fixture=rich` — the stress board plus habits in every state (streak,
 *  broken, missed yesterday → repair row, a 7-day milestone, never started). */
function richBoard(): Json {
  const b = stressBoard();
  const ymd = (back: number) => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ymd(from + i));
  const nodes = b['nodes'] as Json[];
  // Loose ends for Welcome back: planned on earlier days, never done, one chain.
  const todo = nodes.find((n) => n['id'] === 'mother-todo')!;
  const items = ((todo['state'] as Json)['items'] ?? []) as Json[];
  addTask(nodes, items, 't-slip-thesis', 'Outline thesis chapter 3', 90, at(9, 30, -3), { tag: 'study' });
  addTask(nodes, items, 't-slip-draft', 'Draft section 3.1', 60, undefined, { tag: 'writing' });
  addTask(nodes, items, 't-slip-dentist', 'Call the dentist', 15, at(14, 0, -2), { tag: 'admin' });
  addTask(nodes, items, 't-slip-tax', 'Send the tax form to Anna before Friday', 30, at(17, 30, -1), { tag: 'admin' });
  chain(b['edges'] as Json[], 't-slip-thesis', 't-slip-draft');
  const habit = nodes.find((n) => n['id'] === 'mother-habit')!;
  const created = new Date(Date.now() - 40 * 864e5).toISOString();
  habit['state'] = {
    habits: [
      { id: 'h-run', name: 'Morning run', icon: 'run', createdAt: created, log: run(0, 6), archived: false, color: 'acid', schedule: { kind: 'daily', timeOfDay: '07:00', durationMin: 30 } },
      { id: 'h-read', name: 'Read 20 pages', icon: 'book', createdAt: created, log: run(2, 12), archived: false, color: 'cyan', schedule: { kind: 'daily', timeOfDay: '21:00', durationMin: 20 } },
      { id: 'h-water', name: 'Drink water', icon: 'water', createdAt: created, log: [...run(0, 0), ...run(2, 4)], archived: false, color: 'rust' },
      { id: 'h-sugar', name: 'No sugar', icon: 'food', createdAt: created, log: run(1, 3), archived: false, color: 'acid' },
      { id: 'h-med', name: 'Meditate', icon: 'meditate', createdAt: created, log: [], archived: false, color: 'cyan', schedule: { kind: 'daily', timeOfDay: '13:00', durationMin: 10 } },
    ],
  };
  // A habit placed on the canvas (habit lane), for render checks.
  nodes.push({ id: 'lane-run', kind: 'habit.lane', position: { x: -840, y: 1500 }, isMother: false, state: { habitId: 'h-run' }, config: {} });
  return b;
}

/** `?fixture=fresh` — what a brand-new user opens: the mother nodes, nothing in them. */
function freshBoard(): Json {
  seq = 0;
  const nodes = mothers();
  nodes.push({ id: 'mother-health', kind: 'health', position: { x: 2520, y: 0 }, isMother: true, state: { view: 'today', rangeDays: 30, stage: 'lime' }, config: { stationSlot: 'bottom-right-pre', stationHidden: true } });
  nodes.push({
    id: 'mother-analytics', kind: 'analytics', position: { x: 1960, y: 0 }, isMother: true,
    state: { view: 'estimates', rangeDays: 7, metric: 'taskCount', width: 540, height: 540, hiddenCards: [], pinnedCards: [], settingsOpen: false },
    config: { stationSlot: 'bottom-right-pre' },
  });
  return {
    version: 1, schemaVersion: 2, savedAt: new Date().toISOString(),
    viewport: { x: 0, y: 220, zoom: 1 }, layoutMode: 'station', nodes, edges: [], completions: [],
  };
}

/** `?fixture=analytics` — the rich board plus two months of a student's days
 *  (Decision 78 render checks): sessions at real hours, tasks ticked, habits. */
function analyticsBoard(): Json {
  const b = richBoard();
  const nodes = b['nodes'] as Json[];
  let s = 11;
  const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const tasks: Array<[string, string, number, string]> = [
    ['a-thesis', 'Thesis chapter 3', 600, 'study'], ['a-lit', 'Literature review', 300, 'study'], ['a-stats', 'Problem set 7', 180, 'study'],
    ['a-lab', 'Lab report draft', 240, 'writing'], ['a-clean', 'Data cleaning script', 150, 'code'], ['a-read', 'Deep Work, ch. 4–6', 180, 'reading'],
    ['a-reply', 'Reply to supervisor', 30, 'admin'], ['a-plan', 'Plan next week', 45, 'admin'],
  ];
  const todo = nodes.find((n) => n['id'] === 'mother-todo')!;
  const items = ((todo['state'] as Json)['items'] ?? []) as Json[];
  for (const [id, text, plan, tag] of tasks) addTask(nodes, items, id, text, plan, undefined, { tag });
  const prof: Array<[number, number, number]> = [[10.5, 2, 3], [8, 3, 4], [8.5, 2, 3], [14, 0, 1], [9, 2, 3], [13, 0, 1], [19, 0, 1]];
  const history: Json[] = [];
  const completions: Json[] = [];
  for (let back = 60; back >= 1; back--) {
    const day = new Date(); day.setDate(day.getDate() - back);
    const p = prof[(day.getDay() + 6) % 7]!;
    let n = p[1] + Math.floor(rnd() * (p[2] - p[1] + 1)), t = p[0] + rnd() * 0.9;
    for (let k = 0; k < n && t < 22.4; k++) {
      const len = (22 + rnd() * 88) / 60;
      const task = rnd() < 0.14 ? null : tasks[Math.floor(Math.pow(rnd(), 1.4) * tasks.length)]!;
      const st = new Date(day); st.setHours(0, 0, 0, 0); st.setTime(st.getTime() + t * 3_600_000);
      const en = new Date(st.getTime() + len * 3_600_000);
      history.push(span(`an-${back}-${k}`, st, en, 'work', task ? task[0] : null, task ? task[1] : ''));
      if (task && rnd() < 0.5) completions.push({ taskId: task[0], text: task[1], plannedMin: task[2], completedAt: en.toISOString(), tag: task[3] });
      t += len + (8 + rnd() * 40) / 60;
    }
  }
  const pomo = nodes.find((n) => n['id'] === 'mother-pomo')!;
  (pomo['state'] as Json)['history'] = [...history, ...((pomo['state'] as Json)['history'] as Json[])];
  b['completions'] = [...completions, ...((b['completions'] as Json[]) ?? [])];
  const habit = nodes.find((n) => n['id'] === 'mother-habit')!;
  const pick = (pr: number[]) => Array.from({ length: 60 }, (_, i) => i).filter((back) => { const d = new Date(); d.setDate(d.getDate() - back); return rnd() < pr[(d.getDay() + 6) % 7]!; }).map((back) => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const habits = ((habit['state'] as Json)['habits'] as Json[]);
  habits[0]!['log'] = pick([0.85, 0.1, 0.85, 0.15, 0.2, 0.8, 0.1]);
  habits[1]!['log'] = pick([0.8, 0.85, 0.8, 0.6, 0.7, 0.85, 0.9]);
  habits[3]!['log'] = pick([0.6, 0.65, 0.6, 0.25, 0.55, 0.4, 0.5]);
  const an = nodes.find((n) => n['id'] === 'mother-analytics');
  if (an) an['state'] = { ...(an['state'] as Json), view: 'overview', rangeDays: 30 };
  return b;
}

/** `?fixture=drag` — a full Free canvas for drag-latency checks: the rich
 *  board plus 40 notes / stickies / shapes, 12 images, 3 frames. */
function dragBoard(): Json {
  const b = richBoard();
  b['layoutMode'] = 'canvas';
  const nodes = b['nodes'] as Json[];
  const looks = [undefined, { kind: 'sticky', color: '#ffe28a' }, { kind: 'rect', color: '#a8e6ff' }, { kind: 'ellipse', color: '#ffb3c7' }, { kind: 'diamond', color: '#b9f5a8' }];
  for (let i = 0; i < 40; i++) {
    const look = looks[i % looks.length];
    nodes.push({ id: `n-${i}`, kind: 'text', position: { x: -1400 + (i % 10) * 300, y: 900 + Math.floor(i / 10) * 200 }, isMother: false, state: { text: `Note ${i}\nsome words here`, width: 240, height: 140, ...(look ? { look } : {}) }, config: {} });
  }
  for (let i = 0; i < 12; i++) {
    nodes.push({ id: `img-${i}`, kind: 'image', position: { x: -1400 + (i % 6) * 320, y: 1800 + Math.floor(i / 6) * 260 }, isMother: false, state: { assetId: null, naturalWidth: 400, naturalHeight: 300, mimeType: 'image/png', width: 280, height: 210 }, config: {} });
  }
  for (let i = 0; i < 3; i++) {
    nodes.push({ id: `fr-${i}`, kind: 'frame', position: { x: 600 + i * 520, y: 1800 }, isMother: false, state: { label: `Frame ${i}`, width: 480, height: 400, childIds: [] }, config: { tint: 'neutral' } });
  }
  return b;
}

/** `?fixture=notes` — the rich board set by the arrange engine (canvas-arrange.md):
 *  a bar per topic, steps in columns, events by date, habits under Habits; and
 *  text, sticky notes and a shape a person put beside them. */
function notesBoard(): Json {
  const b = richBoard();
  b['layoutMode'] = 'canvas';
  b['viewport'] = { x: 790, y: -120, zoom: 0.5 };
  const nodes = (b['nodes'] as Json[]).filter((n) => n['id'] !== 'lane-run');
  const habit = nodes.find((n) => n['id'] === 'mother-habit')!;
  const once = (id: string, name: string, color: string, days: number, time: string, durationMin: number): Json => {
    const on = ymd(at(0, 0, days));
    return { id, name, color, kind: 'routine', createdAt: at(0, 0, -20).toISOString(), log: [], archived: false, startsOn: on, endsOn: on, schedule: { kind: 'daily', timeOfDay: time, durationMin } };
  };
  habit['state'] = { habits: [...((habit['state'] as Json)['habits'] as Json[]), once('ev-kickoff', 'Project kick-off', 'lilac', 4, '10:00', 90), once('ev-talk', 'Semester project talk', 'cyan', 2, '14:00', 60), once('ev-exam', 'GenAI exam', 'rust', 9, '09:00', 120)] };
  const add = (id: string, x: number, y: number, state: Json): void => { nodes.push({ id, kind: 'text', position: { x, y }, isMother: false, state, config: {} }); };
  add('tx-title', 300, 1470, { text: 'Exam week plan', width: 320, height: 48, marks: [{ from: 0, to: 14, b: true, size: 28 }] });
  add('tx-body', 300, 1530, { text: 'Two topics a day, the hard one first.\nCall Anna about the lab.', width: 300, height: 62, marks: [{ from: 18, to: 36, color: 'rust', b: true }, { from: 38, to: 47, hl: 'amber' }] });
  add('st-blue', 680, 1470, { text: 'Buy a new notebook\nand pens', look: { kind: 'sticky', color: '#a8e6ff' }, width: 210, height: 170, rotation: -5 });
  add('sh-1', 940, 1480, { text: 'Idea', look: { kind: 'ellipse', color: '#b9f5a8' }, width: 180, height: 110 });
  add('st-yellow', 1160, 1470, { text: 'Ask about the grant', look: { kind: 'sticky', color: '#ffe28a' }, width: 200, height: 160 });

  const plan = parsePlan({
    topics: [
      { title: 'GenAI', color: 'lilac', note: 'Exam in nine days', tasks: [{ text: 'Watch lecture 4', min: 60 }, { text: 'Do exercise sheet 4', min: 45, after: ['Watch lecture 4'] }] },
      { title: 'Math', color: 'cyan', tasks: ['t-study', 't-read-b', 't-read-a', 't-read-c', 't-sum'].map((ref) => ({ ref })) },
      { title: 'Thesis', color: 'rose', tasks: [{ ref: 't-slip-thesis' }, { ref: 't-slip-draft' }, { text: 'Send it to Anna', min: 10, after: ['t-slip-draft'] }] },
      { title: 'KRNL0' },
    ],
    events: { title: 'Events', refs: ['Project kick-off', 'Semester project talk', 'GenAI exam'] },
    habits: ['Morning run', 'Read 20 pages', 'Drink water'],
  });
  if (!plan.ok) throw new Error(plan.errors.join('; '));
  const made = applyPlan({ ...b, nodes } as unknown as ABoard, plan.plan);
  if (!made.ok) throw new Error(made.errors.join('; '));
  return tidyBoard(made.board).board as unknown as Json;
}

const FIXTURES: Record<string, () => Json> = { notes: notesBoard, stress: stressBoard, rich: richBoard, fresh: freshBoard, analytics: analyticsBoard, drag: dragBoard };

// Demo health data through the real engine (shared/health), for render checks.
/** The guided setup's preview state (when the key appears, when Connect finished). */
const syncMock: { state: { running: boolean; since: number; ok?: boolean; message?: string } | null; subs: Set<(s: unknown) => void> } = { state: null, subs: new Set() };
const setupMock = { keyAt: 0, connectedAt: 0 };
// F86 in the preview: `?ai=1` plays an AI tool reporting its steps, one every 3 s, once the AI view asks.
const aiMock = { started: 0, subs: new Set<(l: Array<{ at: number; step: string; agent?: string; note?: string }>) => void>() };
const AI_SCRIPT: Array<{ step: string; agent?: string; note?: string }> = [
  { step: 'start', agent: 'Claude Code' },
  { step: 'twostep', note: '2-Step Verification is already on for this account' },
  { step: 'personal', note: 'Opened Personal mode in your browser' },
  { step: 'user', note: 'Tick the agreement box and press Create' },
  { step: 'personal', note: 'Key made. Pressed Download JSON' },
  { step: 'api', note: 'Picked personal-mode-app. Pressing Enable' },
];
const aiNow = (): Array<{ at: number; step: string; agent?: string; note?: string }> => {
  if (!aiMock.started) return [];
  const n = Math.min(AI_SCRIPT.length, Math.floor((Date.now() - aiMock.started) / 3000) + 1);
  return AI_SCRIPT.slice(0, n).map((e, i) => ({ ...e, agent: 'Claude Code', at: aiMock.started + i * 3000 }));
};

// health-biometrics F63-F69: live heart rate from the fake source, through the real controller.
// `?live=on` has the watch picked and on (a session then reads it); `?live=drop` also drops the link 45 s in.
const liveSubs = { view: new Set<(v: unknown) => void>(), sample: new Set<(v: unknown) => void>(), found: new Set<(v: unknown) => void>() };
let liveState: HealthState = { v: 1, connected: true };
const liveStore: LiveStore = {
  readState: () => liveState,
  patchState: (patch) => { liveState = { ...liveState, ...patch } as HealthState; return liveState; },
  readDay: () => null,
  writeDay: () => undefined,
};
let previewLive: LiveHr | null = null;
function liveCtl(): LiveHr {
  if (previewLive) return previewLive;
  const q = new URLSearchParams(location.search).get('live');
  if (q === 'on' || q === 'drop') liveState = { ...liveState, live: { on: true, device: FAKE_DEVICE } };
  const ctl = new LiveHr({ store: () => liveStore, now: () => Date.now(), setTimer: (fn, ms) => window.setTimeout(fn, ms), clearTimer: (h) => window.clearTimeout(h as number), emit: (v) => liveSubs.view.forEach((f) => f(v)) });
  ctl.setRadio(new FakeRadio(ctl, { drop: q === 'drop' }));
  ctl.onFound((l) => liveSubs.found.forEach((f) => f(l)));
  ctl.onReading((smp) => liveSubs.sample.forEach((f) => f(smp)));
  previewLive = ctl;
  return ctl;
}
const sub = (set: Set<(v: unknown) => void>) => (cb: (v: unknown) => void) => { set.add(cb); return () => { set.delete(cb); }; };

function previewHealth(date: string, rangeDays: number, off: boolean, live?: LiveSpanInput | null): unknown {
  const now = Date.now();
  const today = localYMD(new Date(now));
  const from = addDaysYMD(today, -(Math.max(14, rangeDays) - 1));
  // A copy of the list: `?busy=1` changes it below.
  const made = demoFrom(addDaysYMD(from, -31), today, now);
  const demo = { ...made, spans: [...made.spans] };
  const daily = { v: 1 as const, days: demo.daily };
  // `?busy=1`: a full day today, eight sessions with long names (render checks of lists and cards)
  if (new URLSearchParams(location.search).get('busy') === '1') {
    const names = ['Organic chemistry reaction mechanisms review', 'Linear algebra problem set, chapter 7 proofs', 'Thesis draft: methods section rewrite', 'Statistics lecture notes and exercises', 'Literature review for the seminar paper', 'Exam practice: past papers from 2023', 'Fix parser bug in the course project', 'Reading: chapter 4 of the history book'];
    const day0 = new Date(now); day0.setHours(6, 30, 0, 0);
    demo.spans = demo.spans.filter((s) => localYMD(new Date(s.start)) !== today);
    names.forEach((label, i) => { const start = day0.getTime() + i * 55 * 60_000; if (start + 40 * 60_000 < now) demo.spans.push({ id: `busy-${i}`, taskId: null, label, tag: ['study', 'writing', 'code', 'reading'][i % 4]!, kind: 'work', start, end: start + 40 * 60_000 }); });
  }
  const liveSpan = live ? [{ id: LIVE_ID, taskId: live.taskId, label: live.label, tag: live.tag ?? 'study', kind: 'work' as const, start: live.start, end: now }] : [];
  const report = buildHealthReport({ days: demo.days, daily, spans: [...demo.spans, ...liveSpan], from, to: today, now });
  const stages: Record<string, { deep: number | null; rem: number | null; light: number | null }> = {};
  for (const d of report.days) { const sl = demo.daily[d.date]?.sleep; stages[d.date] = { deep: sl?.deepMin ?? null, rem: sl?.remMin ?? null, light: sl?.lightMin ?? null }; }
  return {
    // `?health=signedout`: stored days, but signed out (the device card offers Connect / Own project)
    state: off ? { v: 1, connected: false } : new URLSearchParams(location.search).get('health') === 'signedout' && !setupMock.connectedAt ? { v: 1, connected: false } : { v: 1, connected: true, mode: 'shared', account: 'student@gmail.com', scopes: ['metrics', 'activity', 'sleep', 'settings'], devices: [{ id: 'd1', model: 'Fitbit Air', battery: 82, lastSyncTime: new Date(now - 4 * 60_000).toISOString() }], lastSyncAt: new Date(now - 4 * 60_000).toISOString() },
    storedDays: off ? 0 : demo.days.length,
    report,
    day: buildDayDetail({ days: demo.days, daily, spans: demo.spans, report, date, now }),
    meaning: meaningOf(report, date, now, daily, [...demo.spans, ...liveSpan]),
    stages,
    // F51: the newest demo minute, a few minutes old (`?pulse=none` hides it)
    pulse: off || new URLSearchParams(location.search).get('pulse') === 'none' ? null : pulseOf(demo.days, report.baseline, now),
  };
}

function previewCoach(moment: string, live?: { start: number; label: string; tag: string | null } | null): unknown {
  const now = Date.now();
  const pick = new URLSearchParams(location.search).get('coach');
  // `?coach=nudge`: the running block has gone on for 95 minutes without a real break
  const running = live ? { start: pick === 'nudge' ? now - 95 * 60_000 : live.start, label: live.label, tag: live.tag } : null;
  const input = demoCoachInput({ now, moment: moment as CoachMoment, running, withNights: new URLSearchParams(location.search).get('health') !== 'off' });
  // `?coach=rating`: a block ended four minutes ago
  if (pick === 'rating' && !running) input.spans = [...input.spans, { id: 'just', kind: 'work', start: now - 29 * 60_000, end: now - 4 * 60_000, tag: 'writing', taskId: null, label: 'Thesis chapter', manual: false, targetMin: 25, completed: true }];
  const out = coachOf(input);
  if (pick === 'exp') return { ...out, suggestions: out.suggestions.filter((s) => s.kind === 'SC-03'), rateBlock: null };
  if (pick === 'none') return { ...out, suggestions: [], rateBlock: null, checks: out.checks.filter((c) => c.design !== 'abab') };
  return out;
}

export function installPreviewBridge(): void {
  const name = new URLSearchParams(location.search).get('fixture') ?? 'stress';
  const build = FIXTURES[name] ?? stressBoard;
  let board: unknown = build();
  // `?face=lcd` — show the Pomo with that timer face (render checks).
  const face = new URLSearchParams(location.search).get('face');
  if (face) {
    const pomo = ((board as Json)['nodes'] as Json[]).find((n) => n['kind'] === 'pomo');
    if (pomo) pomo['config'] = { ...(pomo['config'] as Json), face };
  }
  // `?open=<css selector>` — click that element once the board is up, and
  // `?menu=<css selector>` — right-click it (render checks of cards and menus).
  for (const [key, type] of [['open', 'click'], ['menu', 'contextmenu']] as const) {
    const sel = new URLSearchParams(location.search).get(key);
    if (!sel) continue;
    window.setTimeout(() => {
      const el = document.querySelector(sel);
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    }, 4500);
  }
  // `?pomo=run` — a work session running for 42 minutes (the Health window's Now view).
  if (new URLSearchParams(location.search).get('pomo') === 'run') {
    const pomo = ((board as Json)['nodes'] as Json[]).find((n) => n['kind'] === 'pomo');
    if (pomo) pomo['state'] = { ...(pomo['state'] as Json), status: 'running', startedAt: new Date(Date.now() - 42 * 60_000).toISOString(), label: 'Exam practice', sessionWorkSec: 0 };
  }
  // `?pomo=long`: a timer left running for 5 h (F75); `?pomo=break`: on a 5-minute break for 2 minutes (F76)
  if (new URLSearchParams(location.search).get('pomo') === 'long') {
    const pomo = ((board as Json)['nodes'] as Json[]).find((n) => n['kind'] === 'pomo');
    if (pomo) pomo['state'] = { ...(pomo['state'] as Json), status: 'running', startedAt: new Date(Date.now() - 300 * 60_000).toISOString(), label: 'Exam practice', sessionWorkSec: 0 };
  }
  if (new URLSearchParams(location.search).get('pomo') === 'break') {
    const pomo = ((board as Json)['nodes'] as Json[]).find((n) => n['kind'] === 'pomo');
    if (pomo) pomo['state'] = { ...(pomo['state'] as Json), status: 'break', startedAt: new Date(Date.now() - 2 * 60_000).toISOString(), breakMin: 5, label: 'Exam practice' };
  }
  // `?mode=easy` — show the board in Easy mode (render checks).
  if (new URLSearchParams(location.search).get('mode') === 'easy') (board as Json)['uiMode'] = 'easy';
  const noop = async () => {};
  const bridge = {
    boardLoad: async () => board,
    boardSave: async (data: unknown) => { board = data; },
    boardReset: async () => (board = build()),
    boardSaveViewport: noop,
    ptyCreate: async () => ({ sessionId: 'preview', motd: 'preview mode — no shell', cwd: 'C:/Users/you/Documents/krnl0' }),
    ptyWrite: noop, ptyResize: noop, ptyKill: noop,
    // Render checks: a sample session with the short prompt (OSC 7), `krnl` output in the
    // app's colours and enough lines to scroll. `?term=ended` ends the shell.
    onPtyData: (_id: string, cb: (d: string) => void) => {
      const P = '\x1b]7;file://localhost/C:/Users/you/Documents/krnl0\x07\x1b[92m\u203a\x1b[0m ';
      const lines = [
        P + 'krnl todo list',
        '\x1b[31m!\x1b[0m Study math       \x1b[34m09:00\x1b[0m \x1b[90m1h\x1b[0m',
        '\x1b[31m!\x1b[0m Read chapter A   \x1b[90m45m\x1b[0m',
        '\x1b[90m·\x1b[0m Read chapter B   \x1b[90m30m\x1b[0m',
        '\x1b[90m·\x1b[0m Summarize notes  \x1b[90m30m\x1b[0m',
        '\x1b[90m·\x1b[0m Call with Sam    \x1b[34m10:15\x1b[0m',
        '\x1b[90m·\x1b[0m Email            \x1b[34m14:00\x1b[0m',
        '\x1b[90m  7 open · 2 overdue\x1b[0m', '',
        P + 'krnl pomo start', '\x1b[32m✓\x1b[0m Timer started \x1b[90m· 25:00\x1b[0m', '',
        P + 'git status', 'On branch \x1b[36mmain\x1b[0m', '\x1b[32mnothing to commit\x1b[0m', '',
        P,
      ];
      const t = setTimeout(() => cb(lines.join('\r\n')), 400);
      return () => clearTimeout(t);
    },
    onPtyExit: (_id: string, cb: () => void) => {
      if (new URLSearchParams(location.search).get('term') !== 'ended') return () => {};
      const t = setTimeout(cb, 900);
      return () => clearTimeout(t);
    },
    assetWrite: async () => ({ assetId: 'none', ext: 'png' }),
    assetRead: async () => null,
    assetDelete: noop,
    onBoardChanged: () => () => {},
    // Separate boards (Decision 49): a fixed list for render checks; `?rec=1` adds a timer running elsewhere.
    boardsList: async () => ({
      activeId: 'b-uni',
      boards: [
        { id: 'b-main', name: 'Main', active: false, plans: 18, habits: 5 },
        { id: 'b-uni', name: 'Uni', active: true, plans: 6, habits: 2 },
        { id: 'b-side', name: 'Side project', active: false, plans: 0, habits: 0 },
      ],
      recording: new URLSearchParams(location.search).get('rec') ? { boardId: 'b-main', startedAt: new Date(Date.now() - 760_000).toISOString(), label: '' } : null,
      notice: new URLSearchParams(location.search).get('notice') ? { kept: 'Main', others: ['Research', 'Ideas'] } : null,
    }),
    boardsCreate: async (name: string) => ({ ok: true, message: '', board: { id: 'b-new', name } }),
    boardsRename: async (_ref: string, name: string) => ({ ok: true, message: '', board: { id: 'b-x', name } }),
    boardsDelete: async () => ({ ok: true, message: '' }),
    boardsSwitch: async () => ({ ok: true, message: '' }),
    boardsAckNotice: async () => {},
    // ?sync=1 — a connected server, so Settings pages that need one can be checked (dev only).
    ...(new URLSearchParams(location.search).get('sync') ? {
      syncStatus: async () => ({ configured: true, state: 'synced', origin: 'https://192.168.1.20:8443', fingerprint: null, deviceName: 'Preview', lastSyncedAt: Date.now(), clockOffsetMs: 0, readOnly: [], message: null }),
      serviceKeys: async () => ({ kind: 'on', origin: 'https://192.168.1.20:8443', boards: [{ id: 'b-main', name: 'Main' }], keys: [
        { id: 'k1', name: 'TRMNL', views: ['today', 'week', 'timer'], boards: [], createdAt: Date.now() - 86_400_000, lastUsedAt: Date.now() - 120_000 },
        { id: 'k2', name: 'Kitchen tablet', views: ['today'], boards: [], createdAt: Date.now() - 3_600_000, lastUsedAt: null },
      ] }),
      syncHistory: async () => ({ ok: true, board: { id: 'b-main', name: 'Main' }, revisions: [841, 840, 839].map((rev, i) => ({ rev, updatedAt: new Date(Date.now() - i * 3_600_000).toISOString(), size: 50_000, deleted: false, summary: { nodes: 29 - i, items: 17 - i } })) }),
    } : {}),
    clipboardReadText: async () => '',
    clipboardWriteText: noop,
    sysRun: async (argv: string[]) => (argv[0] === 'coach' ? { ok: true, message: `Preview: krnl ${argv.join(' ')}` } : { ok: false, message: 'preview mode — no krnl' }),
    // Decision 76 — the Health window on demo data (`?health=off` shows the not-connected state).
    healthSleep: async (from: string, to: string) => {
      if (new URLSearchParams(location.search).get('health') === 'off') return { spans: [], any: false };
      const today = localYMD(new Date());
      // `?sleep=moving`: bedtimes that move three hours a day, the last one 15:00 to 21:00 yesterday.
      if (new URLSearchParams(location.search).get('sleep') === 'moving') {
        const days: Record<string, DailyHealth> = {};
        const last = new Date(`${addDaysYMD(today, -1)}T15:00:00`).getTime();
        for (let i = 0; i < 24; i++) {
          const start = last - i * 27 * 3_600_000; const end = start + (6 + (i % 3)) * 3_600_000;
          const s = { start: new Date(start).toISOString(), end: new Date(end).toISOString(), minutesAsleep: (end - start) / 60_000 - 25, minutesAwake: 25, minutesInBed: (end - start) / 60_000, efficiency: 0.93 };
          const d = localYMD(new Date(end));
          if (days[d]) days[d] = { ...days[d], naps: [{ start: s.start, end: s.end, minutesAsleep: s.minutesAsleep }] } as DailyHealth; else days[d] = { date: d, sleep: s } as unknown as DailyHealth;
        }
        return answerSleep(() => days, from, to);
      }
      return answerSleep(() => demoFrom(addDaysYMD(today, -60), today, Date.now()).daily, from, to);
    },
    healthData: async (date: string, rangeDays: number, live?: unknown) => previewHealth(date, rangeDays, new URLSearchParams(location.search).get('health') === 'off' && !(setupMock.connectedAt > 0 && Date.now() - setupMock.connectedAt > 4000), live as LiveSpanInput | null | undefined),
    // Decision 75: the coach on example data (`?coach=nudge|idea|rating|exp|none` picks the Now box's state).
    coachGet: async (moment: string, live?: unknown) => previewCoach(moment, live as { start: number; label: string; tag: string | null } | null | undefined),
    // the guided setup (health-biometrics F45-F50): `?shared=1` has a shared key;
    // the key "appears" in Downloads 5 s into the key step, and Connect flips to connected 4 s later.
    healthConnect: async (which?: string) => {
      const q = new URLSearchParams(location.search);
      if (which !== 'own' && q.get('shared') !== '1') return { ok: false, reason: 'notSetUp', message: 'No shared key in this build.' };
      setupMock.connectedAt = Date.now();
      return { ok: true, message: 'Preview: connected.' };
    },
    // F53: a sync that takes a moment, told to the window like the real one (`?syncfail=1` fails it)
    healthSync: async () => {
      const since = Date.now();
      syncMock.state = { running: true, since };
      syncMock.subs.forEach((f) => f(syncMock.state));
      await new Promise((r) => setTimeout(r, 2200));
      const fail = new URLSearchParams(location.search).get('syncfail') === '1';
      syncMock.state = fail ? { running: false, since, ok: false, message: 'Google Health: the service is not answering right now.' } : { running: false, since, ok: true, message: 'Synced 2 days (31 h of heart rate) and 1 night.' };
      syncMock.subs.forEach((f) => f(syncMock.state));
      return { ok: !fail, message: syncMock.state.message ?? '' };
    },
    healthSyncState: async () => syncMock.state,
    onHealthSyncState: (cb: (s: unknown) => void) => { syncMock.subs.add(cb); return () => { syncMock.subs.delete(cb); }; },
    healthDisconnect: async () => ({ ok: true, message: 'Preview: signed out.' }),
    healthClients: async () => ({ shared: new URLSearchParams(location.search).get('shared') === '1', own: null }),
    healthFindClient: async (since?: number) => {
      if (since === undefined) return setupMock.keyAt && Date.now() > setupMock.keyAt ? { ok: true, message: 'found' } : { ok: false, message: 'No key file in Downloads yet.' };
      setupMock.keyAt ||= Date.now() + 5000;
      return Date.now() > setupMock.keyAt ? { ok: true, message: 'Found client_secret_preview.json' } : { ok: false, message: 'No key file in Downloads yet.' };
    },
    healthOpenConsole: noop,
    healthSetupLog: async () => {
      if (new URLSearchParams(location.search).get('ai') === '1' && !aiMock.started) {
        aiMock.started = Date.now() + 2500;
        const t = setInterval(() => { const l = aiNow(); aiMock.subs.forEach((f) => f(l)); if (l.length >= AI_SCRIPT.length) clearInterval(t); }, 1000);
      }
      return aiNow();
    },
    onHealthSetupLog: (cb: (l: Array<{ at: number; step: string; agent?: string; note?: string }>) => void) => { aiMock.subs.add(cb); return () => { aiMock.subs.delete(cb); }; },
    healthAssistantConsent: async () => true,
    // health-server-sync F21: the server's Google Health sync (?server=off|on|needs|none in the address)
    healthServer: async (op: 'status' | 'on' | 'off') => {
      const mode = new URLSearchParams(location.search).get('server') ?? 'off';
      if (mode === 'none') return { ok: true, message: '', data: { server: null } };
      const signedIn = op === 'on' ? true : op === 'off' ? false : mode === 'on';
      const server = { on: true, engineProblem: null, signedIn: mode === 'needs' ? false : signedIn, mode: signedIn ? 'shared' : null, needsSignIn: mode === 'needs', lastRunAt: signedIn ? new Date(Date.now() - 4 * 60_000).toISOString() : null, ok: signedIn ? true : null, message: null, sessionUntil: null, nextRunAt: null, running: false };
      return { ok: true, message: op === 'on' ? 'Your KRNL0 server now syncs Google Health, also while this computer is off.' : op === 'off' ? 'Your KRNL0 server no longer syncs Google Health; this computer does.' : '', data: { server } };
    },
    onHealthChanged: () => () => {},
    healthLive: async (op: string, arg?: unknown) => {
      const ctl = liveCtl();
      switch (op) {
        case 'samples': return ctl.sessionSamples();
        case 'found': return ctl.foundDevices();
        case 'on': return ctl.setOn(true);
        case 'off': return ctl.setOn(false);
        case 'scan': ctl.scan(); return ctl.view();
        case 'choose': { const d = arg as { id?: unknown; name?: unknown } | null; if (d && typeof d.id === 'string' && typeof d.name === 'string') ctl.choose({ id: d.id, name: d.name }); return ctl.view(); }
        case 'endTest': ctl.endTest(); return ctl.view();
        default: return ctl.view();
      }
    },
    healthLiveReport: noop,
    healthLiveSession: (running: boolean) => { liveCtl().setSession(running); },
    onHealthLive: sub(liveSubs.view),
    onHealthLiveSample: sub(liveSubs.sample),
    onHealthLiveFound: sub(liveSubs.found),
    onHealthAssistantConsentRequested: () => () => {},
    healthConfirm: async () => ({ ok: true, message: '' }),
    onHealthConfirmRequested: () => () => {},
  };
  window.krnl = bridge as unknown as KrnlBridge;
}
