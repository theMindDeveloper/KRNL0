// @vitest-environment jsdom
// Owner, 2026-12-08 — right-click a block on the Calendar (or Clock) to give it
// a colour. One palette for every block; a task's own colour wins over its
// automatic one everywhere, "Auto" gives the automatic one back; an event's
// colour is the event's own. Requirements: docs/06-requirements/block-colour.md.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { BLOCK_COLORS, isBlockColor } from '../../../src/shared/blockColors';
import { HABIT_COLORS } from '../../../src/renderer/components/nodes/HabitNode/types';
import { setTaskTones, taskColorOverride, toneVarForTask } from '../../../src/renderer/utils/taskColor';
import { taskColorOverridesOf } from '../../../src/renderer/store/taskColors';
import { ContextMenu } from '../../../src/renderer/components/ContextMenu';
import { colourMenuItem, taskMenuItems } from '../../../src/renderer/components/ContextMenu/scheduleMenus';
import { SysFacade } from '../../../src/sys/SysFacade';
import { seedBoard } from '../../../src/main/persistence/board';
import type { Board } from '../../../src/shared/types';

vi.mock('electron', () => ({
  app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), on: vi.fn() },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

const task = (id: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id, kind: 'todo.task', isMother: false, position: { x: 0, y: 0 }, config: { showDuration: true },
  state: {
    text: id, done: false, durationMin: 30, eta: '~30 min', sequenceNumber: 1, layer: 0, createdAt: '2026-11-08T08:00:00.000Z',
    parentTodoId: 'todo', parentTaskId: null, todoItemId: null, pomoSessionsCompleted: 0, plannedMin: 30,
    secondsAccumulated: 0, currentSessionElapsedSec: 0, ...extra,
  },
});

describe('the palette', () => {
  it('has ten distinct colours, every one a colour events can already have (no conflict)', () => {
    const ids = BLOCK_COLORS.map((c) => c.id);
    expect(ids).toHaveLength(10);
    expect(new Set(ids).size).toBe(10);
    for (const id of ids) expect((HABIT_COLORS as readonly string[]).includes(id)).toBe(true);
    expect(isBlockColor('teal')).toBe(true);
    expect(isBlockColor('ink')).toBe(false);
    expect(isBlockColor(7)).toBe(false);
  });
});

describe("a task's own colour, else its kind's, else an automatic one", () => {
  afterEach(() => setTaskTones({ own: new Map(), kinds: new Map(), auto: new Map() }));

  it('toneVarForTask follows that order', () => {
    expect(toneVarForTask('t1')).toBe('var(--task-none)');
    setTaskTones({ auto: new Map([['t1', 3]]) });
    expect(toneVarForTask('t1')).toBe('var(--task-4)');
    setTaskTones({ kinds: new Map([['t1', { id: 'study', label: 'Study', color: '#8a7bff' }]]) });
    expect(toneVarForTask('t1')).toBe('#8a7bff');
    setTaskTones({ own: new Map([['t1', 'rose']]) });
    expect(toneVarForTask('t1')).toBe('var(--pick-rose)');
    expect(taskColorOverride('t1')).toBe('rose');
    setTaskTones({ own: new Map() });
    expect(toneVarForTask('t1')).toBe('#8a7bff');
    expect(taskColorOverride('t1')).toBeNull();
  });

  it('reads the chosen colours off the board, ignoring anything not in the palette', () => {
    const board = { nodes: [task('a', { color: 'teal' }), task('b', { color: 'chartreuse' }), task('c'), { id: 'h', kind: 'habit', state: { color: 'rose' } }] } as unknown as Board;
    expect([...taskColorOverridesOf(board)]).toEqual([['a', 'teal']]);
    expect(taskColorOverridesOf(null).size).toBe(0);
  });
});

describe('the right-click menu', () => {
  afterEach(cleanup);
  it('a task menu has one Colour row (its colour as a dot) that opens the dots, Auto chosen while it has no colour of its own', () => {
    const items = taskMenuItems({ id: 'nobody', text: 'Write report', done: false });
    const row = items.find((i) => i.label === 'Colour');
    expect(row?.swatches).toBeUndefined();
    expect(row?.dot?.startsWith('var(--task-')).toBe(true);
    const sw = row?.children?.[0]?.swatches;
    expect(sw?.auto).toBe(true);
    expect(sw?.value).toBeNull();
    expect(sw?.options).toBe(BLOCK_COLORS);
  });

  it('the Colour row is one line; choosing it shows the dots with a way back', () => {
    const onPick = vi.fn();
    const { getByText, getByTestId, queryByTestId } = render(
      <ContextMenu x={10} y={10} onDismiss={() => {}} items={[
        colourMenuItem({ value: 'teal', shown: 'var(--teal)', auto: true, testId: 'row', onPick }),
      ]} />,
    );
    expect(queryByTestId('swatch-teal')).toBeNull();
    expect(getByTestId('menu-dot')).toBeTruthy();
    fireEvent.click(getByText('Colour'));
    expect(getByTestId('menu-back')).toBeTruthy();
    expect(getByTestId('swatch-teal').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(getByTestId('swatch-rose'));
    expect(onPick).toHaveBeenLastCalledWith('rose');
  });

  it('shows ten dots, marks the chosen one, picks a colour or Auto and closes', () => {
    const onPick = vi.fn();
    const onDismiss = vi.fn();
    const { getByTestId, getAllByRole } = render(
      <ContextMenu x={10} y={10} onDismiss={onDismiss} items={[
        { label: 'Colour', testId: 'row', onSelect: () => {}, swatches: { options: BLOCK_COLORS, value: 'plum', auto: true, onPick } },
      ]} />,
    );
    expect(getByTestId('row').querySelectorAll('.cm-swatch')).toHaveLength(10);
    expect(getByTestId('swatch-plum').getAttribute('aria-pressed')).toBe('true');
    expect(getByTestId('swatch-auto').getAttribute('aria-pressed')).toBe('false');
    expect(getAllByRole('button', { pressed: true })).toHaveLength(1);
    fireEvent.click(getByTestId('swatch-teal'));
    expect(onPick).toHaveBeenLastCalledWith('teal');
    expect(onDismiss).toHaveBeenCalledTimes(1);
    fireEvent.click(getByTestId('swatch-auto'));
    expect(onPick).toHaveBeenLastCalledWith(null);
  });

  it('an event row has no Auto (an event always has a colour)', () => {
    const { queryByTestId } = render(
      <ContextMenu x={10} y={10} onDismiss={() => {}} items={[
        { label: 'Colour', onSelect: () => {}, swatches: { options: BLOCK_COLORS, value: 'acid', onPick: () => {} } },
      ]} />,
    );
    expect(queryByTestId('swatch-auto')).toBeNull();
  });
});

describe('krnl task color', () => {
  let dir = '';
  let boardPath = '';
  let f: SysFacade;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'krnl0-colour-'));
    boardPath = join(dir, 'board.json');
    const b = seedBoard() as unknown as { nodes: unknown[] };
    b.nodes.push(task('t-report', { text: 'Write report', scheduledFor: '2026-12-08T10:00' }));
    writeFileSync(boardPath, JSON.stringify(b), 'utf-8');
    f = new SysFacade({ boardPath, hasOpenRenderer: () => false, onBoardChanged: () => {} });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const colour = () => (JSON.parse(readFileSync(boardPath, 'utf-8')).nodes.find((n: { id: string }) => n.id === 't-report').state.color);

  it('sets a colour, refuses one not in the palette, and goes back to auto', async () => {
    expect((await f.run(['task', 'color', 't-report', 'teal'])).ok).toBe(true);
    expect(colour()).toBe('teal');
    const bad = await f.run(['task', 'color', 't-report', 'ink']);
    expect(bad.ok).toBe(false);
    expect(bad.message).toMatch(/acid/);
    expect(colour()).toBe('teal');
    expect((await f.run(['task', 'colour', 't-report', 'auto'])).ok).toBe(true);
    expect(colour()).toBeUndefined();
  });
});
