// @vitest-environment jsdom
/**
 * TextNode Gherkin scenario tests — derived from docs/06-requirements/text-node.md
 *
 * F1, F2, F4, F5, F6, F8 are covered here. F3 (debounced autosave) is verified
 * via the commit-on-blur path (synchronous) because timing-based debounce
 * tests are brittle under jsdom; the timer pathway is exercised by F3b.
 */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import React from 'react';

import { TextNode } from '../../../src/renderer/components/nodes/TextNode';
import { createNodeAdapter } from '../../../src/renderer/components/Canvas/rfAdapters';
import type { Node } from '../../../src/shared/types/node';
import type {
  TextState,
  TextConfig,
} from '../../../src/renderer/components/nodes/TextNode/types';

afterEach(() => cleanup());

function fixture(state: Partial<TextState> = {}): Node<TextState, TextConfig> {
  return {
    id: 'text-1',
    kind: 'text',
    position: { x: 0, y: 0 },
    isMother: false,
    state: { text: '', ...state },
    config: {},
  };
}

const noop = () => undefined;

describe('TextNode — F1 empty state', () => {
  it('renders placeholder "write..." when text is empty', () => {
    render(
      <TextNode
        node={fixture({ text: '' })}
        selected={false}
        onCommand={noop}
        onSelect={noop}
      />,
    );
    expect(screen.getByText('write...')).toBeTruthy();
  });

  it('renders the text value when non-empty', () => {
    render(
      <TextNode
        node={fixture({ text: 'hello world' })}
        selected={false}
        onCommand={noop}
        onSelect={noop}
      />,
    );
    expect(screen.getByText('hello world')).toBeTruthy();
  });
});

describe('TextNode — F2 double-click to edit', () => {
  it('double-clicking the body mounts a textarea', () => {
    render(
      <TextNode
        node={fixture({ text: 'hi' })}
        selected={false}
        onCommand={noop}
        onSelect={noop}
      />,
    );
    fireEvent.doubleClick(screen.getByTestId('text-node-body'));
    const ta = screen.getByTestId('text-node-textarea') as HTMLTextAreaElement;
    expect(ta).toBeTruthy();
    expect(ta.value).toBe('hi');
  });
});

describe('TextNode — F3b autosave on blur', () => {
  it('blurring after edit dispatches text.setText', () => {
    const onCommand = vi.fn();
    render(
      <TextNode
        node={fixture({ text: 'old' })}
        selected={false}
        onCommand={onCommand}
        onSelect={noop}
      />,
    );
    fireEvent.doubleClick(screen.getByTestId('text-node-body'));
    const ta = screen.getByTestId('text-node-textarea');
    fireEvent.change(ta, { target: { value: 'updated' } });
    fireEvent.blur(ta);
    expect(onCommand).toHaveBeenCalledWith('text.setText', { text: 'updated' });
  });
});

describe('TextNode — F4 escape cancels', () => {
  it('Escape restores original text and exits edit mode without dispatch', () => {
    const onCommand = vi.fn();
    render(
      <TextNode
        node={fixture({ text: 'before' })}
        selected={false}
        onCommand={onCommand}
        onSelect={noop}
      />,
    );
    fireEvent.doubleClick(screen.getByTestId('text-node-body'));
    const ta = screen.getByTestId('text-node-textarea');
    fireEvent.change(ta, { target: { value: 'edited' } });
    fireEvent.keyDown(ta, { key: 'Escape' });
    expect(onCommand).not.toHaveBeenCalled();
    expect(screen.getByText('before')).toBeTruthy();
  });

  it('Escape after the autosave already fired restores the pre-edit text', () => {
    vi.useFakeTimers();
    try {
      const onCommand = vi.fn();
      const { rerender } = render(
        <TextNode node={fixture({ text: 'before' })} selected={false} onCommand={onCommand} onSelect={noop} />,
      );
      fireEvent.doubleClick(screen.getByTestId('text-node-body'));
      fireEvent.change(screen.getByTestId('text-node-textarea'), { target: { value: 'edited' } });
      act(() => { vi.advanceTimersByTime(500); });
      expect(onCommand).toHaveBeenCalledWith('text.setText', { text: 'edited' });
      // The store applied the autosave.
      rerender(<TextNode node={fixture({ text: 'edited' })} selected={false} onCommand={onCommand} onSelect={noop} />);
      onCommand.mockClear();
      fireEvent.keyDown(screen.getByTestId('text-node-textarea'), { key: 'Escape' });
      expect(onCommand).toHaveBeenCalledTimes(1);
      expect(onCommand).toHaveBeenCalledWith('text.setText', { text: 'before' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('TextNode — F5 resize dispatches text.setSize', () => {
  it('clicking the NodeResizer stub fires setSize', () => {
    const onCommand = vi.fn();
    render(
      <TextNode
        node={fixture({ text: 'x' })}
        selected
        onCommand={onCommand}
        onSelect={noop}
      />,
    );
    fireEvent.click(screen.getByTestId('rf-node-resizer'));
    expect(onCommand).toHaveBeenCalledWith('text.setSize', {
      width: 400,
      height: 200,
    });
  });
});

describe('TextNode — F6 size source-of-truth', () => {
  // The card itself stretches to fill its React Flow wrapper. State.width /
  // state.height are forwarded to the wrapper by toRfNode (see rfAdapters),
  // which keeps the selection ring + Handles aligned with the card edges
  // across resizes. So the card's own inline width/height is always 100%.
  it('renders as 100% of its RF wrapper regardless of state size', () => {
    render(
      <TextNode
        node={fixture({ text: '' })}
        selected={false}
        onCommand={noop}
        onSelect={noop}
      />,
    );
    const root = screen.getByTestId('text-node-root') as HTMLDivElement;
    expect(root.style.width).toBe('100%');
    expect(root.style.height).toBe('100%');
  });

  it('stays 100% even when state has explicit width/height', () => {
    render(
      <TextNode
        node={fixture({ text: '', width: 420, height: 180 })}
        selected={false}
        onCommand={noop}
        onSelect={noop}
      />,
    );
    const root = screen.getByTestId('text-node-root') as HTMLDivElement;
    expect(root.style.width).toBe('100%');
    expect(root.style.height).toBe('100%');
  });
});

describe('TextNode — notes and shapes connect (owner, 2026-12-11; was Decision 50)', () => {
  it('createNodeAdapter wraps TextNode with a connector dot on each side', () => {
    const Adapter = createNodeAdapter(TextNode);
    render(
      <Adapter
        id="text-1"
        type="text"
        selected={false}
        dragging={false}
        zIndex={0}
        isConnectable
        positionAbsoluteX={0}
        positionAbsoluteY={0}
        data={{
          node: fixture({ text: '' }),
          onCommand: noop,
          onSelect: noop,
        }}
      />,
    );
    expect(screen.queryByTestId('rf-handle-target-left')).not.toBeNull();
    expect(screen.queryByTestId('rf-handle-source-right')).not.toBeNull();
  });
});

describe('TextNode — keyboard', () => {
  it('Enter on the focused note opens it for editing', () => {
    render(<TextNode node={fixture({ text: 'hello' })} selected={false} onCommand={noop} onSelect={noop} />);
    const body = screen.getByTestId('text-node-body');
    expect(body.tabIndex).toBe(0);
    fireEvent.keyDown(body, { key: 'Enter' });
    expect(screen.getByTestId('text-node-textarea')).toBeTruthy();
  });
});

describe('TextNode — overflow', () => {
  it('marks a note whose text is taller than its box, so the bottom fades', () => {
    const sh = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    const ch = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => 400 });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 120 });
    try {
      render(<TextNode node={fixture({ text: 'long\n'.repeat(30) })} selected={false} onCommand={noop} onSelect={noop} />);
      expect(screen.getByTestId('text-node-body').dataset['overflowing']).toBe('true');
    } finally {
      if (sh) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', sh);
      if (ch) Object.defineProperty(HTMLElement.prototype, 'clientHeight', ch);
    }
  });
});

describe('TextNode — Enter on the canvas', () => {
  it('opens only the note the canvas asked for', async () => {
    const { requestTextEdit } = await import('../../../src/renderer/components/nodes/TextNode/editEvent');
    render(<TextNode node={fixture({ text: 'hello' })} selected onCommand={noop} onSelect={noop} />);
    act(() => requestTextEdit('some-other-note'));
    expect(screen.queryByTestId('text-node-textarea')).toBeNull();
    act(() => requestTextEdit('text-1'));
    expect(screen.getByTestId('text-node-textarea')).toBeTruthy();
  });
});

describe('Edit mode — the style bar shows only after a double-click', () => {
  beforeEach(async () => {
    const { exitEditMode } = await import('../../../src/renderer/store/editMode');
    exitEditMode();
  });
  afterEach(async () => {
    const { exitEditMode } = await import('../../../src/renderer/store/editMode');
    act(() => exitEditMode());
  });

  it('a plain click (selection) shows no toolbar and does not open the text', () => {
    render(<TextNode node={fixture({ text: 'hello', look: { kind: 'rect', color: '#a8e6ff' } })} selected onCommand={noop} onSelect={noop} />);
    fireEvent.click(screen.getByTestId('text-node-body'));
    expect(screen.queryByTestId('text-look-bar')).toBeNull();
    expect(screen.queryByTestId('text-node-textarea')).toBeNull();
  });

  it('double-click enters edit mode: the bar shows; leaving edit mode (drag start, pane click, Escape) hides it', async () => {
    const { exitEditMode } = await import('../../../src/renderer/store/editMode');
    render(<TextNode node={fixture({ text: 'hello', look: { kind: 'rect', color: '#a8e6ff' } })} selected onCommand={noop} onSelect={noop} />);
    fireEvent.doubleClick(screen.getByTestId('text-node-body'));
    expect(screen.getByTestId('text-look-bar')).toBeTruthy();
    act(() => exitEditMode());
    expect(screen.queryByTestId('text-look-bar')).toBeNull();
  });

  it('edit mode of another item never shows this one\'s bar', async () => {
    const { enterEditMode } = await import('../../../src/renderer/store/editMode');
    render(<TextNode node={fixture({ text: 'hello' })} selected onCommand={noop} onSelect={noop} />);
    act(() => enterEditMode('other'));
    expect(screen.queryByTestId('text-look-bar')).toBeNull();
    act(() => enterEditMode('text-1'));
    expect(screen.getByTestId('text-look-bar')).toBeTruthy();
  });

  it('the shared rule: no toolbar on plain selection, none unselected', async () => {
    const { showsToolbar } = await import('../../../src/renderer/store/editMode');
    expect(showsToolbar(true, false)).toBe(false);
    expect(showsToolbar(false, true)).toBe(false);
    expect(showsToolbar(undefined, true)).toBe(false);
    expect(showsToolbar(true, true)).toBe(true);
  });
});
