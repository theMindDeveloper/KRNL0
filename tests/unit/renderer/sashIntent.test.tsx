// @vitest-environment jsdom
// split-layout.md F15 — owner, 2026-12-09: "I hate this white line that
// appears whenever you swipe your mouse between two nodes … the mouse cursor
// changes all the time". Passing over the gap shows nothing; resting on it
// shows the line and cursor; pressing shows them at once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { SASH_HOVER_MS, sashHandlers } from '../../../src/renderer/components/Station/sashIntent';

function Sash() {
  return <div data-testid="sash" className="station-splitter" data-split-dir="row" {...sashHandlers('row')} />;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); delete document.documentElement.dataset.sashDrag; delete document.body.dataset.motherDrag; });

describe('the line between windows', () => {
  it('a pass over the gap shows nothing', () => {
    const { getByTestId } = render(<Sash />);
    const el = getByTestId('sash');
    fireEvent.pointerEnter(el);
    vi.advanceTimersByTime(SASH_HOVER_MS - 100);
    fireEvent.pointerLeave(el);
    vi.advanceTimersByTime(1000);
    expect(el.dataset.sashReady).toBeUndefined();
  });
  it('resting on it shows the line and cursor; leaving hides them', () => {
    const { getByTestId } = render(<Sash />);
    const el = getByTestId('sash');
    fireEvent.pointerEnter(el);
    vi.advanceTimersByTime(SASH_HOVER_MS + 1);
    expect(el.dataset.sashReady).toBe('true');
    fireEvent.pointerLeave(el);
    expect(el.dataset.sashReady).toBeUndefined();
  });
  it('pressing shows it at once and keeps the resize cursor on the page until let go', () => {
    const { getByTestId } = render(<Sash />);
    const el = getByTestId('sash');
    fireEvent.pointerDown(el, { button: 0 });
    expect(el.dataset.sashReady).toBe('true');
    expect(document.documentElement.dataset.sashDrag).toBe('row');
    fireEvent.pointerLeave(el);
    expect(el.dataset.sashReady).toBe('true');
    window.dispatchEvent(new Event('pointerup'));
    expect(document.documentElement.dataset.sashDrag).toBeUndefined();
  });
  it('carrying a window over the gap shows nothing', () => {
    const { getByTestId } = render(<Sash />);
    const el = getByTestId('sash');
    document.body.dataset.motherDrag = 'true';
    fireEvent.pointerEnter(el);
    vi.advanceTimersByTime(SASH_HOVER_MS * 3);
    expect(el.dataset.sashReady).toBeUndefined();
  });
  it('the library no longer sets the page cursor on a pass; the divider has no cursor of its own at rest', () => {
    const src = readFileSync(join(process.cwd(), 'src/renderer/components/Station/SplitStationLayout.tsx'), 'utf8');
    expect(src).toContain('disableCursor');
    expect(src).not.toMatch(/cursor: '(col|row)-resize'/);
    const css = readFileSync(join(process.cwd(), 'src/renderer/styles/chassis.css'), 'utf8');
    expect(css).toContain('.station-splitter { background: transparent; cursor: default; }');
    expect(css).toContain('.station-splitter[data-sash-ready][data-split-dir="row"] { cursor: col-resize; }');
  });
});
