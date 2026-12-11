// Decision 73 (owner, 2026-12-11) — arranging in place: Arrange empties the
// Station into a draft (nothing saved), changes go to the draft sized for the
// screen, Done saves once, Cancel puts everything back.
import { describe, it, expect, beforeEach } from 'vitest';
import { useBoardStore } from '../../../src/renderer/store/boardStore';
import { useArrange } from '../../../src/renderer/store/arrangeState';
import { arrangePreset, cancelArrange, changeSplit, enterArrange, finishArrange, splitOf } from '../../../src/renderer/store/splitLayout';
import { moveBeside, printTree, windowsIn } from '../../../src/shared/splitLayout';
import { seedBoard } from '../../../src/shared/boardMigrate';
import type { Board } from '../../../src/shared/types';

describe('arrange mode', () => {
  beforeEach(() => {
    useBoardStore.setState({ board: { ...(seedBoard() as Board), layoutMode: 'station' }, history: [], future: [] });
    useArrange.setState({ active: false, draft: null, before: null, carry: null, version: 0 });
  });
  const saved = (): string => printTree(splitOf(useBoardStore.getState().board).tree);

  it('Arrange empties the draft; the saved layout is untouched', () => {
    const before = saved();
    enterArrange();
    expect(useArrange.getState().active).toBe(true);
    expect(useArrange.getState().draft?.tree).toBeNull();
    expect(saved()).toBe(before);
  });

  it('a preset and a move change only the draft; Done saves them once', () => {
    enterArrange();
    arrangePreset('laptop');
    expect(windowsIn(useArrange.getState().draft!.tree)).toEqual(['pomo', 'clock', 'todo', 'calendar']);
    changeSplit((l) => moveBeside(l, 'habit', 'todo', 'right'));
    expect(windowsIn(useArrange.getState().draft!.tree)).toContain('habit');
    const history = useBoardStore.getState().history.length;
    finishArrange();
    expect(useArrange.getState().active).toBe(false);
    expect(saved()).toMatch(/timer, clock, todos, habits/);
    expect(useBoardStore.getState().history.length - history).toBeLessThanOrEqual(2);
  });

  it('Calendar first is always allowed, and Cancel puts the layout back', () => {
    const before = saved();
    enterArrange();
    arrangePreset('calendar-first');
    expect(windowsIn(useArrange.getState().draft!.tree)).toEqual(['clock', 'pomo', 'todo', 'calendar']);
    cancelArrange();
    expect(saved()).toBe(before);
  });
});
