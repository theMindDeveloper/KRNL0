// @vitest-environment jsdom
// The board menu in every mode (boards.md F1), on the boards of the one plan
// (Decision 74): it reads the board's canvases, switches at once, and a board
// that arrives with a reloaded board (sync, the CLI) appears by itself.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import React from 'react';
import { BoardSwitcher } from '../../../src/renderer/components/TopBar/BoardSwitcher';
import { useBoardStore } from '../../../src/renderer/store/boardStore';
import type { Board } from '../../../src/shared/types';

function boardOf(canvases: Array<{ id: string; name: string }>, active: string): Board {
  return {
    version: 1, schemaVersion: 2, savedAt: new Date().toISOString(), viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      { id: 'task-a', kind: 'todo.task', isMother: false, position: { x: 0, y: 0 }, canvasId: canvases[0]!.id, state: { text: 'A' }, config: {} },
      { id: 'note-b', kind: 'text', isMother: false, position: { x: 0, y: 0 }, canvasId: canvases[canvases.length - 1]!.id, state: { text: 'n' }, config: {} },
    ],
    edges: [],
    canvases,
    activeCanvasId: active,
  } as unknown as Board;
}

function mount(): void {
  (window as unknown as { krnl: unknown }).krnl = { boardsList: vi.fn(async () => ({ activeId: 'x', boards: [], recording: null, notice: null })), boardSave: vi.fn(async () => undefined) };
}

afterEach(() => { cleanup(); delete (window as unknown as { krnl?: unknown }).krnl; useBoardStore.setState({ board: null }); });

describe('the board menu everywhere', () => {
  it('shows with a single board', async () => {
    mount();
    useBoardStore.setState({ board: boardOf([{ id: 'b1', name: 'Board' }], 'b1') });
    await act(async () => { render(<BoardSwitcher />); });
    expect(screen.getByTestId('topbar-canvas-switcher').textContent).toContain('Board');
  });

  it('a board that arrives with a reloaded board appears, and opening one is instant', async () => {
    mount();
    useBoardStore.setState({ board: boardOf([{ id: 'b1', name: 'Board' }], 'b1') });
    await act(async () => { render(<BoardSwitcher />); });
    await act(async () => { useBoardStore.setState({ board: boardOf([{ id: 'b1', name: 'Home' }, { id: 'uni', name: 'Uni' }], 'b1') }); });
    expect(screen.getByTestId('topbar-canvas-switcher').textContent).toContain('Home');
    fireEvent.click(screen.getByTestId('topbar-canvas-switcher'));
    expect(screen.getByTestId('board-item-b1').textContent).toContain('1 card');
    expect(screen.getByTestId('board-item-uni').textContent).toContain('1 note');
    fireEvent.click(screen.getByTestId('board-item-uni'));
    expect(useBoardStore.getState().board?.activeCanvasId).toBe('uni');
  });
});
