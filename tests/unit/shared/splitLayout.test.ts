// Decision 70 — the split layout model (split-layout.md F1–F10, NF2, NF3).
import { describe, expect, it } from 'vitest';
import {
  defaultLayout, defaultTree, fromRows, hideWindow, insertAtEdge, isValid, isValidLayout, largestWindow, layoutOr,
  moveBeside, moveToEdge, normalize, parseWindow, printTree, setShares, showWindow, swapWindows, windowsIn,
  type Item, type SplitLayout,
} from '../../../src/shared/splitLayout';

// Draft A (Decision 70's default): the fixture these change tests were written
// on. The default itself is "Laptop" since Decision 79.
const DRAFT_A = (): SplitLayout => ({
  tree: { dir: 'row', parts: [
    { share: 0.31, item: { dir: 'column', parts: [{ share: 0.37, item: { window: 'clock' } }, { share: 0.27, item: { window: 'pomo' } }, { share: 0.36, item: { window: 'todo' } }] } },
    { share: 0.69, item: { window: 'calendar' } },
  ] },
  hidden: { habit: { near: 'todo', side: 'bottom' }, analytics: { near: 'calendar', side: 'bottom' }, health: { near: 'calendar', side: 'right' }, term: { near: 'calendar', side: 'bottom' }, canvas: { near: 'calendar', side: 'bottom' } },
});
const A = DRAFT_A;

describe('the default (F8)', () => {
  it('is draft A: Clock, Timer, Todos stacked left; the Calendar top to bottom right', () => {
    // Decision 79 — Laptop: Timer, Clock, Todos on top; the Calendar across the bottom.
    expect(printTree(defaultTree())).toBe('column 45/55 [ row 35/33/31 [ timer, clock, todos ], calendar ]');
    expect(isValidLayout(A())).toBe(true);
    expect(Object.keys(A().hidden).sort()).toEqual(['analytics', 'canvas', 'habit', 'health', 'term']);
  });
});

describe('split on an edge (F2, F5)', () => {
  it('Timer beside the Clock, on its left', () => {
    const l = moveBeside(A(), 'pomo', 'clock', 'left');
    expect(printTree(l.tree)).toBe('row 31/69 [ column 51/49 [ row 50/50 [ timer, clock ], todos ], calendar ]');
    expect(isValid(l.tree)).toBe(true);
  });

  it('Habits under the Todos, from hidden', () => {
    const l = moveBeside(A(), 'habit', 'todo', 'bottom');
    expect(windowsIn(l.tree)).toEqual(['clock', 'pomo', 'todo', 'habit', 'calendar']);
    expect(l.hidden.habit).toBeUndefined();
  });

  it('nothing happens when a window is dropped on itself', () => {
    expect(moveBeside(A(), 'clock', 'clock', 'left')).toEqual(A());
  });
});

describe('swap (F3)', () => {
  it('the Todos and the Calendar change places and sizes', () => {
    const l = swapWindows(A(), 'todo', 'calendar');
    expect(printTree(l.tree)).toBe('row 31/69 [ column 37/27/36 [ clock, timer, calendar ], todos ]');
  });
});

describe('the screen edge (F4)', () => {
  it('Todos become a full-height column on the far left (draft C)', () => {
    const l = moveToEdge(A(), 'todo', 'left');
    expect(printTree(l.tree)).toBe('row 30/22/48 [ todos, column 58/42 [ clock, timer ], calendar ]');
  });

  it('a full-width row along the bottom', () => {
    const t = insertAtEdge({ window: 'calendar' }, 'term', 'bottom', 0.25);
    expect(printTree(t)).toBe('column 75/25 [ calendar, terminal ]');
  });
});

describe('close up (F5)', () => {
  it('a column left with one window becomes that window', () => {
    let l = moveBeside(A(), 'pomo', 'clock', 'left');
    l = moveToEdge(l, 'pomo', 'right');
    expect(printTree(l.tree)).toBe('row 22/48/30 [ column 51/49 [ clock, todos ], calendar, timer ]');
    l = moveToEdge(l, 'todo', 'top');
    expect(printTree(l.tree)).toBe('column 30/70 [ todos, row 22/48/30 [ clock, calendar, timer ] ]');
  });

  it('a row in a row joins it', () => {
    const t = normalize({ dir: 'row', parts: [{ share: 0.5, item: { window: 'clock' } }, { share: 0.5, item: { dir: 'row', parts: [{ share: 0.5, item: { window: 'pomo' } }, { share: 0.5, item: { window: 'todo' } }] } }] });
    expect(printTree(t)).toBe('row 50/25/25 [ clock, timer, todos ]');
  });
});

describe('show and hide (F7)', () => {
  it('the Clock comes back at the top of the left column', () => {
    const hidden = hideWindow(A(), 'clock');
    expect(printTree(hidden.tree)).toBe('row 31/69 [ column 43/57 [ timer, todos ], calendar ]');
    expect(hidden.hidden.clock).toEqual({ near: 'pomo', side: 'top', share: 0.37 });
    expect(printTree(showWindow(hidden, 'clock').tree)).toBe(printTree(A().tree!));
    const back = showWindow(hidden, 'clock');
    expect(windowsIn(back.tree)).toEqual(['clock', 'pomo', 'todo', 'calendar']);
  });

  it('a window whose neighbour is gone goes beside the largest window', () => {
    const l: SplitLayout = { tree: { window: 'calendar' }, hidden: { term: { near: 'clock', side: 'bottom' } } };
    expect(printTree(showWindow(l, 'term').tree)).toBe('row 50/50 [ calendar, terminal ]');
  });

  it('hiding every window leaves an empty layout that can be filled again', () => {
    let l: SplitLayout = { tree: { window: 'calendar' }, hidden: {} };
    l = hideWindow(l, 'calendar');
    expect(l.tree).toBeNull();
    expect(showWindow(l, 'calendar').tree).toEqual({ window: 'calendar' });
  });
});

describe('resize (F6)', () => {
  it('sets the shares of one split', () => {
    const l = setShares(A(), [0], [0.5, 0.25, 0.25]);
    expect(printTree(l.tree)).toBe('row 31/69 [ column 50/25/25 [ clock, timer, todos ], calendar ]');
    expect(setShares(A(), [0], [1, 2])).toEqual(A()); // wrong length: unchanged
  });
});

describe('old two-row layouts (F10)', () => {
  it('Timer, Clock and Todos over the Calendar', () => {
    const l = fromRows({ top: [{ window: 'pomo', share: 0.3 }, { window: 'clock', share: 0.3 }, { window: 'todo', share: 0.4 }], bottom: [{ window: 'calendar', share: 1 }], rowFraction: 0.45, hidden: ['habit', 'term'] });
    expect(printTree(l.tree)).toBe('column 45/55 [ row 30/30/40 [ timer, clock, todos ], calendar ]');
    expect(isValidLayout(l)).toBe(true);
  });

  it('one row only', () => {
    expect(printTree(fromRows({ top: [], bottom: [{ window: 'calendar', share: 0.7 }, { window: 'clock', share: 0.3 }], rowFraction: 0.4, hidden: [] }).tree)).toBe('row 70/30 [ calendar, clock ]');
  });
});

describe('always valid (NF3)', () => {
  it('refuses a window twice, a one-part split and shares that do not add up', () => {
    const twice: Item = { dir: 'row', parts: [{ share: 0.5, item: { window: 'calendar' } }, { share: 0.5, item: { window: 'calendar' } }] };
    expect(isValid(twice)).toBe(false);
    expect(isValid({ dir: 'row', parts: [{ share: 1, item: { window: 'clock' } }] })).toBe(false);
    expect(isValid({ dir: 'row', parts: [{ share: 0.5, item: { window: 'clock' } }, { share: 0.2, item: { window: 'pomo' } }] })).toBe(false);
    expect(layoutOr({ tree: twice, hidden: {} })).toEqual(defaultLayout());
  });

  it('every change keeps the tree valid', () => {
    let l = A();
    const steps: Array<(x: SplitLayout) => SplitLayout> = [
      (x) => moveBeside(x, 'pomo', 'clock', 'left'), (x) => moveToEdge(x, 'todo', 'left'), (x) => showWindow(x, 'habit'),
      (x) => swapWindows(x, 'habit', 'calendar'), (x) => hideWindow(x, 'clock'), (x) => moveBeside(x, 'canvas', 'pomo', 'bottom'),
      (x) => showWindow(x, 'clock'), (x) => moveToEdge(x, 'calendar', 'right'),
    ];
    for (const step of steps) {
      l = step(l);
      expect(isValidLayout(l), printTree(l.tree)).toBe(true);
    }
    expect(largestWindow(l.tree)).not.toBeNull();
  });
});

describe('names', () => {
  it('reads the words people use', () => {
    expect(parseWindow('Timer')).toBe('pomo');
    expect(parseWindow('todos')).toBe('todo');
    expect(parseWindow('terminal')).toBe('term');
    expect(parseWindow('nope')).toBeNull();
  });
});

describe('a board with no layout of its own (F8: the website, a new device)', () => {
  it('opens on the default, even when it was already marked Station', async () => {
    const { splitLayoutOf } = await import('../../../src/shared/stationLayouts');
    // Synced boards carry no layout and no window places (per-device keys).
    const mothers = ['pomo', 'todo', 'calendar', 'clock', 'habit', 'term', 'analytics'].map((kind) => ({ kind }));
    expect(splitLayoutOf(undefined, mothers)).toEqual(defaultLayout());
    expect(splitLayoutOf({ rowFraction: 0.35, columnFractions: [], rightColumnSplit: 0.6 }, mothers)).toEqual(defaultLayout());
  });
});
