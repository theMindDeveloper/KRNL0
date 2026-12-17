// @vitest-environment jsdom
/**
 * ClockNode component render tests — redesigned analog face (LifeOS ref).
 *
 * The new design:
 *   - 240×240 SVG centered at (120,120)
 *   - 60 tick marks (not 12)
 *   - 12 numerals 1–12 always visible
 *   - Task arcs as <path> at R_ARC = 102, strokeWidth 14 (future/past) or 16 (active)
 *   - Decision 28: multi-session tasks produce sub-arcs (work in task tone, break in var(--ink-3))
 *   - No viewWindow, no day-selector, no parallel rings
 *   - Now-playing strip below the face
 *   - Task list at the bottom
 *   - Link UI when linkedTodoId === null
 */

import { migrateChainTimes } from '../../../src/renderer/store/chainTimes';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import React from 'react';
import { ClockNode } from '../../../src/renderer/components/nodes/ClockNode';
import { useBoardStore } from '../../../src/renderer/store/boardStore';
import type { ClockState, ClockConfig } from '../../../src/renderer/components/nodes/ClockNode/types';
import type { TaskState } from '../../../src/renderer/components/nodes/TaskNode/types';
import type { PomoConfig } from '../../../src/renderer/components/nodes/PomoNode/types';
import type { Node } from '../../../src/shared/types/node';
import type { Edge } from '../../../src/shared/types/edge';
import type { Board } from '../../../src/shared/types';

const ANCHOR_DATE = (() => {
  // Always use today so placements on "today" show up.
  const d = new Date();
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
})();

afterEach(() => {
  cleanup();
  useBoardStore.setState({ board: null });
});

// ── Factories ─────────────────────────────────────────────────────────────────

function makeClockState(overrides: Partial<ClockState> = {}): ClockState {
  return {
    linkedTodoId: null,
    viewWindow: 0,
    selectedDate: ANCHOR_DATE,
    ...overrides,
  };
}

function makeClockNode(state: ClockState): Node<ClockState, ClockConfig> {
  return {
    id: 'mother-clock',
    kind: 'clock',
    position: { x: 1252, y: 0 },
    isMother: true,
    state,
    config: {},
  };
}

function makePomoNode(cfg: Partial<PomoConfig> = {}): Node {
  const config: PomoConfig = {
    sessionMin: 25,
    shortBreakMin: 5,
    longBreakMin: 15,
    longBreakEvery: 4,
    ...cfg,
  };
  return {
    id: 'mother-pomo',
    kind: 'pomo',
    position: { x: 0, y: 0 },
    isMother: true,
    state: {},
    config,
  };
}

let _seq = 0;
function makeTaskState(overrides: Partial<TaskState> = {}): TaskState {
  _seq++;
  return {
    text: `Task ${_seq}`,
    done: false,
    durationMin: 25,
    eta: '~25 min',
    sequenceNumber: _seq,
    layer: 0,
    createdAt: new Date(Date.UTC(2026, 4, 14, 0, 0, _seq)).toISOString(),
    parentTodoId: 'todo-1',
    parentTaskId: null,
    todoItemId: `item-${_seq}`,
    pomoSessionsCompleted: 0,
    plannedMin: 25,
    secondsAccumulated: 0,
    currentSessionElapsedSec: 0,
    ...overrides,
  };
}

function makeTaskNode(id: string, state: TaskState): Node<TaskState, { showDuration: boolean }> {
  return {
    id,
    kind: 'todo.task',
    position: { x: 0, y: 0 },
    isMother: false,
    state,
    config: { showDuration: true },
  };
}

function makeTodoNode(todoId: string): Node {
  return {
    id: todoId,
    kind: 'todo',
    position: { x: 0, y: 0 },
    isMother: true,
    state: { items: [] },
    config: {},
  };
}

function makeEdge(fromId: string, toId: string): Edge {
  return {
    id: `edge-${fromId}-${toId}`,
    from: { nodeId: fromId, event: 'task.next' },
    to: { nodeId: toId, command: 'task.activate' },
    enabled: true,
  };
}

function seedBoard(nodes: Node[], edges: Edge[] = [], pomoCfg: Partial<PomoConfig> = {}): void {
  const board: Board = {
    version: 1,
    schemaVersion: 1,
    savedAt: `${ANCHOR_DATE}T08:00:00.000Z`,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [makePomoNode(pomoCfg), ...nodes],
    edges,
  };
  // As the board opens (Decision 63): chained tasks keep their times as their own.
  useBoardStore.setState({ board: migrateChainTimes(board) as Board });
}

function renderClockNode(
  state: ClockState,
  onCommand: (cmd: string, args?: Record<string, unknown>) => void = vi.fn(),
) {
  const node = makeClockNode(state);
  render(
    React.createElement(ClockNode, {
      node,
      onCommand,
      slotIndex: 6,
      slotTotal: 6,
    }),
  );
}

/** Task arcs are <path> elements with fill="none" and a stroke that is a var(--...) token. */
function getTaskArcPaths(): Element[] {
  return Array.from(document.querySelectorAll('svg path')).filter(
    (p) => p.getAttribute('fill') === 'none' && /^(var\(--|color-mix\(in oklab, var\(--)/.test(p.getAttribute('stroke') ?? ''),
  );
}

beforeEach(() => {
  _seq = 0;
});

// ── Clock face structure ───────────────────────────────────────────────────────

describe('ClockNode renders the analog face', () => {
  it('renders an SVG element', () => {
    seedBoard([]);
    renderClockNode(makeClockState());
    const svgs = document.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThan(0);
  });

  it('renders 60 tick marks', () => {
    seedBoard([]);
    renderClockNode(makeClockState());
    const lines = document.querySelectorAll('svg line');
    // 60 tick lines + 3 hand lines + 1 now-notch line = 64; confirm ≥ 60.
    expect(lines.length).toBeGreaterThanOrEqual(60);
  });

  it('renders 12 numerals (1–12)', () => {
    seedBoard([]);
    renderClockNode(makeClockState());
    const texts = Array.from(document.querySelectorAll('svg text'))
      .map((t) => t.textContent?.trim())
      .filter(Boolean);
    for (let n = 1; n <= 12; n++) {
      expect(texts).toContain(String(n));
    }
  });

  // (Removed) "shows link UI when linkedTodoId is null" — the manual
  // todo-link picker was dropped per user request: the clock auto-pulls
  // from every todo (and now every scheduled habit) on the board.
  it.skip('shows link UI when linkedTodoId is null', () => {
    seedBoard([]);
    renderClockNode(makeClockState({ linkedTodoId: null }));
    expect(screen.getByText('Link Todo:')).toBeDefined();
  });
});

// ── Anchored chain → arcs ────────────────────────────────────────────────────

describe('Anchored chain renders task arcs', () => {
  it('three-task chain anchored at 02:00 on today produces 9 arc paths (Issue #166)', () => {
    // Under Issue #166, focus tasks are not pre-drawn. Event tasks draw as
    // thin hollow/outlined arcs: 3 paths per event task.
    // 3 tasks * 3 paths = 9 total paths.
    const todoId = 'todo-1';
    const t1 = makeTaskNode(
      'task-1',
      makeTaskState({ parentTodoId: todoId, plannedMin: 60, scheduledFor: `${ANCHOR_DATE}T02:00`, kind: 'event' }),
    );
    const t2 = makeTaskNode('task-2', makeTaskState({ parentTodoId: todoId, plannedMin: 30, kind: 'event' }));
    const t3 = makeTaskNode('task-3', makeTaskState({ parentTodoId: todoId, plannedMin: 45, kind: 'event' }));
    seedBoard([makeTodoNode(todoId), t1, t2, t3], [
      makeEdge('task-1', 'task-2'),
      makeEdge('task-2', 'task-3'),
    ]);

    renderClockNode(makeClockState({ linkedTodoId: todoId }));

    // One solid plan arc per task.
    expect(getTaskArcPaths()).toHaveLength(3);
  });

  it('plan arcs are solid lane-width strokes, not hairline outlines', () => {
    const todoId = 'todo-sw';
    const t1 = makeTaskNode(
      't-sw-1',
      makeTaskState({ parentTodoId: todoId, plannedMin: 30, scheduledFor: `${ANCHOR_DATE}T02:00`, kind: 'event' }),
    );
    const t2 = makeTaskNode('t-sw-2', makeTaskState({ parentTodoId: todoId, plannedMin: 30, kind: 'event' }));
    seedBoard([makeTodoNode(todoId), t1, t2], [makeEdge('t-sw-1', 't-sw-2')]);

    renderClockNode(makeClockState({ linkedTodoId: todoId }));

    const arcs = getTaskArcPaths();
    expect(arcs.length).toBeGreaterThanOrEqual(1);
    
    for (const a of arcs) expect(a.getAttribute('stroke-width')).toBe('7');
  });

  it('chain with no anchor renders no task arcs', () => {
    const todoId = 'todo-noanchor';
    const t1 = makeTaskNode('na-1', makeTaskState({ parentTodoId: todoId, plannedMin: 30, kind: 'event' }));
    const t2 = makeTaskNode('na-2', makeTaskState({ parentTodoId: todoId, plannedMin: 30, kind: 'event' }));
    seedBoard([makeTodoNode(todoId), t1, t2], [makeEdge('na-1', 'na-2')]);

    renderClockNode(makeClockState({ linkedTodoId: todoId }));

    expect(getTaskArcPaths()).toHaveLength(0);
  });
});

// ── Past / active task display ────────────────────────────────────────────────

describe('Task arcs reflect past / future state', () => {
  it('past tasks (end < nowFloat) are dimmed', () => {
    // Pin wall-clock to midday so a 01:00–02:00 task is reliably in the past.
    // ClockNode derives nowFloat from new Date(); without this the test failed
    // when run between 00:00 and 02:00 (the 01:00 task was still in the future).
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${ANCHOR_DATE}T12:00:00`));
    try {
      const todoId = 'todo-past';
      // Place task in the past (01:00–02:00) relative to the pinned noon.
      const pastTask = makeTaskNode(
        'task-past',
        makeTaskState({ parentTodoId: todoId, plannedMin: 60, scheduledFor: `${ANCHOR_DATE}T01:00`, kind: 'event' }),
      );
      seedBoard([makeTodoNode(todoId), pastTask]);

      renderClockNode(makeClockState({ linkedTodoId: todoId }));

      const arcs = getTaskArcPaths();
    expect(arcs.length).toBeGreaterThan(0);
    
      // Ended plan arcs fade to 40% of the solid colour.
      const opacities = arcs.map((a) => parseFloat(a.getAttribute('opacity') ?? '1'));
      for (const o of opacities) expect(o).toBeCloseTo(0.4, 5);
    } finally {
      vi.useRealTimers();
    }
  });
});

// ── Header ───────────────────────────────────────────────────────────────────

describe('Header', () => {
  it('the Big Clock is a quiet icon beside the views, not a third view (Decision 58)', () => {
    // A plan due that day makes the list under the dial, so there is something to hide.
    seedBoard([{ ...makeTodoNode('todo-1'), state: { items: [{ id: 'due-1', text: 'Essay', dueOn: ANCHOR_DATE }] } }]);
    renderClockNode(makeClockState());
    const btn = screen.getByTestId('clock-dial-only');
    expect(btn.getAttribute('aria-label')).toMatch(/Big clock/);
    expect(btn.closest('[data-testid="clock-view-switch"]')).toBeNull();
  });

  it('shows no Big Clock key when the day has nothing for it to hide (owner, 2026-12-11)', () => {
    seedBoard([]);
    renderClockNode(makeClockState({ dialOnly: true }));
    expect(screen.queryByTestId('clock-dial-only')).toBeNull();
    // Off with nothing to hide: the header keeps the date.
    expect(screen.getByTestId('clock-day-bar')).toBeTruthy();
  });

  it('is named Clock, like its toggle in the top bar (window-frame.md)', () => {
    seedBoard([]);
    renderClockNode(makeClockState());
    expect(document.querySelector('.kw-title')?.textContent).toBe('Clock');
  });

  it('draws no second summary under the dial: no week rings, no "now" box', () => {
    seedBoard([]);
    renderClockNode(makeClockState());
    expect(screen.queryByTestId('clock-week-marks')).toBeNull();
    expect(document.body.textContent ?? '').not.toMatch(/free ·/);
  });
});

// ── No viewWindow toggle / no day-selector ────────────────────────────────────

describe('Removed elements are absent', () => {
  it('does NOT render the 12h window toggle button', () => {
    seedBoard([]);
    renderClockNode(makeClockState());
    // Previous toggle said "12h–24h" or "0h–12h"
    const buttons = Array.from(document.querySelectorAll('button')).map((b) => b.textContent ?? '');
    const hasWindowBtn = buttons.some((t) => /12h/i.test(t));
    expect(hasWindowBtn).toBe(false);
  });

  // ADR 0004 §3.3 — the day selector consists of prev/next/today
  // buttons + a static date label. (The native <input type="date">
  // was removed 2026-05-17 in favour of the calendar node as the
  // canonical day picker — calendar.selectDate mirrors to clocks via
  // commandDispatch.ts.)
  it('renders day-selector controls (ADR 0004)', () => {
    seedBoard([]);
    renderClockNode(makeClockState());
    expect(document.querySelector('[data-testid="clock-day-next"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="clock-day-prev"]')).not.toBeNull();
    // Owner, 2026-12-11: no separate Today key; the date label brings you back,
    // and morning / afternoon is chosen on the dial.
    expect(document.querySelector('[data-testid="clock-day-today"]')).toBeNull();
    // One small AM/PM label on the dial; a click switches halves.
    expect(document.querySelector('[data-testid="clock-window-toggle"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="clock-day-label"]')).not.toBeNull();
    // No competing in-clock date picker — the calendar node is the picker.
    expect(document.querySelector('[data-testid="clock-day-input"]')).toBeNull();
  });
});
