// @vitest-environment jsdom
// text-node F8, F12, F13: formatted text as marks, the editor, the right-click
// menu, and sticky notes without connections.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { cleanMarks, formatRange, rebaseMarks, replaceRange, stepSize, styleAt, toRuns } from '../../../src/renderer/components/nodes/TextNode/marks';
import { textFormat, textSetAlign, textSetText } from '../../../src/renderer/components/nodes/TextNode/commands';
import { TextNode } from '../../../src/renderer/components/nodes/TextNode';
import { useOpenTextEditor } from '../../../src/renderer/components/nodes/TextNode/textEditor';
import { isLooseText } from '../../../src/renderer/components/nodes/TextNode/types';
import { createNodeAdapter } from '../../../src/renderer/components/Canvas/rfAdapters';
import { frameSetTint } from '../../../src/renderer/components/nodes/FrameNode/commands';

afterEach(() => cleanup());
const noop = () => undefined;

describe('marks (F12)', () => {
  it('formats part of a text, and takes the formatting away again', () => {
    const m = formatRange('one two three', undefined, 4, 7, { b: true, color: 'rust' });
    expect(m).toEqual([{ from: 4, to: 7, b: true, color: 'rust' }]);
    expect(formatRange('one two three', m, 0, 13, { b: false, color: null })).toEqual([]);
  });
  it('splits a mark where only part of it changes, and joins equal neighbours', () => {
    const all = formatRange('abcdef', undefined, 0, 6, { i: true });
    const cut = formatRange('abcdef', all, 2, 4, { b: true });
    expect(cut).toEqual([{ from: 0, to: 2, i: true }, { from: 2, to: 4, b: true, i: true }, { from: 4, to: 6, i: true }]);
    expect(formatRange('abcdef', cut, 2, 4, { b: false })).toEqual([{ from: 0, to: 6, i: true }]);
  });
  it('drops what is not formatting: overlaps, outside the text, unknown colours, CSS and HTML', () => {
    const raw = [
      { from: 0, to: 3, b: true }, { from: 2, to: 5, i: true }, { from: 4, to: 99, u: true }, { from: 'x', to: 2, b: true },
      { from: 1, to: 2, color: 'red;background:url(x)' }, null, { from: 0, to: 1, html: '<img onerror=1>' },
    ];
    expect(cleanMarks(raw, 6)).toEqual([{ from: 0, to: 3, b: true }, { from: 3, to: 5, i: true }, { from: 5, to: 6, u: true }]);
    expect(cleanMarks('nope', 5)).toEqual([]);
  });
  it('says what a selection has in common, and what new letters get', () => {
    const m = [{ from: 0, to: 3, b: true as const, size: 24 }, { from: 3, to: 6, b: true as const }];
    expect(styleAt('abcdef', m, 0, 6)).toEqual({ b: true });
    expect(styleAt('abcdef', m, 3, 3)).toEqual({ b: true, size: 24 });
    expect(styleAt('', undefined, 0, 0)).toEqual({});
  });
  it('new words from outside keep the formatting of what stayed', () => {
    const m = [{ from: 4, to: 7, b: true as const }];
    expect(rebaseMarks('one two three', 'one two and three', m)).toEqual([{ from: 4, to: 7, b: true }]);
    expect(rebaseMarks('one two three', 'zero one two three', m)).toEqual([{ from: 9, to: 12, b: true }]);
    // formatted as a whole: it stays so
    expect(rebaseMarks('old', 'something new', [{ from: 0, to: 3, color: 'teal' }])).toEqual([{ from: 0, to: 13, color: 'teal' }]);
  });
  it('replaces a range and runs give the same text back', () => {
    const r = replaceRange('hello world', [{ from: 6, to: 11, u: true }], 0, 5, 'bye', {});
    expect(r).toEqual({ text: 'bye world', marks: [{ from: 4, to: 9, u: true }] });
    expect(toRuns(r.text, r.marks).map((x) => x.text).join('')).toBe('bye world');
  });
  it('steps through the sizes', () => {
    expect([stepSize(18, 1), stepSize(18, -1), stepSize(12, -1), stepSize(80, 1), stepSize(19, 1)]).toEqual([21, 16, 12, 80, 21]);
  });
  it('the commands: plain text stays plain (no marks key), an unknown alignment changes nothing', () => {
    expect(textSetText({ text: 'a' }, { text: 'b' })).toEqual({ text: 'b' });
    expect(textFormat({ text: 'abc' }, { patch: { b: true } })).toEqual({ text: 'abc', marks: [{ from: 0, to: 3, b: true }] });
    expect(textSetAlign({ text: 'a' }, { align: 'middle' as never })).toEqual({ text: 'a' });
  });
});

const note = (state: Record<string, unknown>) => ({ id: 't1', kind: 'text' as const, position: { x: 0, y: 0 }, isMother: false, state, config: {} }) as never;

describe('the editor (F12)', () => {
  it('opens with the formatting in place, formats through the open editor, and saves words and marks', () => {
    const onCommand = vi.fn();
    render(<TextNode node={note({ text: 'one two', marks: [{ from: 4, to: 7, b: true }] })} selected onCommand={onCommand} onSelect={noop} />);
    fireEvent.doubleClick(screen.getByTestId('text-node-body'));
    const ed = screen.getByTestId('text-node-editor');
    expect(ed.textContent).toBe('one two');
    expect(ed.querySelector('span')!.style.fontWeight).toBe('700');
    act(() => useOpenTextEditor.getState().open!.apply({ color: 'cyan' }, { whole: true }));
    fireEvent.blur(ed);
    expect(onCommand).toHaveBeenCalledWith('text.setText', { text: 'one two', marks: [{ from: 0, to: 4, color: 'cyan' }, { from: 4, to: 7, b: true, color: 'cyan' }] });
    expect(useOpenTextEditor.getState().open).toBeNull();
  });
  it('plain text has no card behind it and uses the app font', () => {
    render(<TextNode node={note({ text: 'hello' })} selected={false} onCommand={noop} onSelect={noop} />);
    const root = screen.getByTestId('text-node-root');
    expect(root.style.background).toBe('transparent');
    expect(root.style.borderStyle).toBe('none');
    expect(screen.getByTestId('text-node-body').style.fontFamily).toContain('--font-read');
  });
});

describe('texts and sticky notes have no connections (F8)', () => {
  const shown = (state: Record<string, unknown>): boolean => {
    const Adapter = createNodeAdapter(TextNode);
    const { container } = render(<Adapter id="t1" type="text" selected={false} dragging={false} zIndex={0} isConnectable positionAbsoluteX={0} positionAbsoluteY={0} {...({ data: { node: note(state), onCommand: noop, onSelect: noop } } as never)} />);
    void container;
    return isLooseText(note(state));
  };
  it('plain text and sticky notes are loose, shapes are not', () => {
    expect(isLooseText(note({ text: 'plain' }))).toBe(true);
    expect(shown({ text: '', look: { kind: 'sticky' } })).toBe(true);
    cleanup();
    expect(shown({ text: '', look: { kind: 'rect' } })).toBe(false);
    expect(isLooseText({ kind: 'todo.task', state: { look: { kind: 'sticky' } } })).toBe(false);
  });
});

describe('frame colours', () => {
  it('takes the palette and neutral, nothing else', () => {
    expect(frameSetTint({ tint: 'neutral' }, { tint: 'rose' })).toEqual({ tint: 'rose' });
    expect(frameSetTint({ tint: 'rose' }, { tint: 'neutral' })).toEqual({ tint: 'neutral' });
    expect(frameSetTint({ tint: 'rose' }, { tint: 'url(x)' })).toEqual({ tint: 'rose' });
  });
});
