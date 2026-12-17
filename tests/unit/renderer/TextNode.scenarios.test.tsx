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

import { TextItemMenu } from '../../../src/renderer/components/nodes/TextNode/ItemMenu';
import { useOpenTextEditor } from '../../../src/renderer/components/nodes/TextNode/textEditor';
import { useBoardStore } from '../../../src/renderer/store/boardStore';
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

/** What typing leaves in the editor (a contenteditable, text-node F12). */
function typeInto(el: HTMLElement, text: string): void {
  act(() => { el.textContent = text; fireEvent.input(el); });
}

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
  it('double-clicking the body mounts the editor', () => {
    render(
      <TextNode
        node={fixture({ text: 'hi' })}
        selected={false}
        onCommand={noop}
        onSelect={noop}
      />,
    );
    fireEvent.doubleClick(screen.getByTestId('text-node-body'));
    const ta = screen.getByTestId('text-node-editor');
    expect(ta.textContent).toBe('hi');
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
    const ta = screen.getByTestId('text-node-editor');
    typeInto(ta, 'updated');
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
    const ta = screen.getByTestId('text-node-editor');
    typeInto(ta, 'edited');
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
      typeInto(screen.getByTestId('text-node-editor'), 'edited');
      act(() => { vi.advanceTimersByTime(500); });
      expect(onCommand).toHaveBeenCalledWith('text.setText', { text: 'edited' });
      // The store applied the autosave.
      rerender(<TextNode node={fixture({ text: 'edited' })} selected={false} onCommand={onCommand} onSelect={noop} />);
      onCommand.mockClear();
      fireEvent.keyDown(screen.getByTestId('text-node-editor'), { key: 'Escape' });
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
    // Text grows with its words, never smaller than its wrapper (text-node F7).
    expect(root.style.minHeight).toBe('100%');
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
    // Text grows with its words, never smaller than its wrapper (text-node F7).
    expect(root.style.minHeight).toBe('100%');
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
    expect(screen.getByTestId('text-node-editor')).toBeTruthy();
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
    expect(screen.queryByTestId('text-node-editor')).toBeNull();
    act(() => requestTextEdit('text-1'));
    expect(screen.getByTestId('text-node-editor')).toBeTruthy();
  });
});

describe('F2, F16 — double-click writes, right-click is the thing', () => {
  const put = (state: Record<string, unknown>) => {
    const node = fixture(state as never);
    useBoardStore.setState({ board: { version: 1, nodes: [node], edges: [] } as never });
    return node;
  };
  const menu = () => render(<TextItemMenu x={10} y={10} nodeIds={['text-1']} onDelete={noop} onDismiss={noop} />);
  afterEach(() => useOpenTextEditor.setState({ open: null }));

  it('a click opens nothing; a double-click opens the words and no bar', () => {
    render(<TextNode node={put({ text: 'hello', look: { kind: 'rect', color: '#a8e6ff' } })} selected onCommand={noop} onSelect={noop} />);
    fireEvent.click(screen.getByTestId('text-node-body'));
    expect(screen.queryByTestId('text-node-editor')).toBeNull();
    fireEvent.doubleClick(screen.getByTestId('text-node-body'));
    expect(screen.getByTestId('text-node-editor')).toBeTruthy();
    expect(screen.queryByTestId('text-look-bar')).toBeNull();
  });
  it('right-click on a note or a shape: what it is and its colour; Aa leads to its words and back', () => {
    for (const kind of ['sticky', 'rect', 'ellipse', 'diamond']) {
      put({ text: 'hello', look: { kind } });
      const { unmount } = menu();
      expect(screen.getByTestId(`text-look-${kind}`).getAttribute('aria-pressed')).toBe('true');
      expect(screen.queryByTestId('text-menu')).toBeNull();
      unmount();
    }
    menu();
    fireEvent.click(screen.getByTestId('text-look-text'));
    expect(screen.getByTestId('text-menu')).toBeTruthy();
    fireEvent.click(screen.getByTestId('text-menu-look'));
    expect(screen.getByTestId('text-look-bar')).toBeTruthy();
  });
  it('while you write in it, and on plain text: the words', () => {
    put({ text: 'hello', look: { kind: 'sticky' } });
    useOpenTextEditor.setState({ open: { nodeId: 'text-1', style: {}, hasSelection: true, apply: noop } });
    const { unmount } = menu();
    expect(screen.getByTestId('text-menu')).toBeTruthy();
    unmount();
    act(() => useOpenTextEditor.setState({ open: null }));
    put({ text: 'hello' });
    menu();
    expect(screen.getByTestId('text-menu')).toBeTruthy();
  });
});
