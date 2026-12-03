// @vitest-environment jsdom
/**
 * A hidden bottom panel comes back at the width the user gave it.
 *
 * Hiding the terminal saves the bottom row as canvas 75 % + clock 25 %; the
 * terminal keeps its own saved width. The old restore rescaled all saved
 * widths together (canvas .75 + terminal .2 → terminal 15.8 %… or under the
 * 14 % minimum → defaults), so every show came back at 60/15.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import { restoredSizesAround } from '../../../src/renderer/components/Station/restoredSizes';
import { useBoardStore } from '../../../src/renderer/store/boardStore';
import type { Board, StationGeometry } from '../../../src/shared/types';

vi.mock('../../../src/renderer/components/Station/EmbeddedCanvasCell', () => ({
  EmbeddedCanvasCell: () => React.createElement('div', { 'data-testid': 'canvas-cell' }),
}));
vi.mock('../../../src/renderer/components/Station/StationCell', () => ({
  StationCell: ({ kind }: { kind: string }) => React.createElement('div', { 'data-testid': `cell-${kind}` }),
}));

// jsdom has no layout, so the real library would split panels evenly; this
// stand-in renders the `defaultSize` StationLayout hands each Panel.
vi.mock('react-resizable-panels', () => ({
  Group: ({ children }: { children?: React.ReactNode }) => React.createElement('div', { 'data-group': true }, children),
  Panel: ({ id, defaultSize, children }: { id: string; defaultSize?: number | string; children?: React.ReactNode }) =>
    React.createElement('div', { 'data-panel': true, id, 'data-default-size': String(defaultSize) }, children),
  Separator: () => React.createElement('div', { 'data-separator': true }),
}));

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
}

const CANVAS = 'station-bottom-canvas';
const TERM = 'station-bottom-terminal';
const ANALYTICS = 'station-bottom-analytics';
const CLOCK = 'station-bottom-clock';

describe('restoredSizesAround — the canvas absorbs, the others keep their width', () => {
  const ids = [CANVAS, TERM];
  const defaults = [60, 15];
  const mins = [30, 14];

  it('hide → show: the terminal comes back at the width the user gave it', () => {
    // Saved while the terminal was hidden: the canvas filled its space.
    const afterHide = { [CANVAS]: 0.75, [TERM]: 0.2, [CLOCK]: 0.25 };
    expect(restoredSizesAround(CANVAS, ids, defaults, mins, afterHide, 75)).toEqual([55, 20]);
  });

  it('reload with everything visible: the saved widths come back as they were', () => {
    const saved = { [CANVAS]: 0.52, [TERM]: 0.23, [CLOCK]: 0.25 };
    const out = restoredSizesAround(CANVAS, ids, defaults, mins, saved, 75);
    expect(out[0]).toBeCloseTo(52);
    expect(out[1]).toBeCloseTo(23);
  });

  it('a panel never saved (or saved under its minimum) gets its default', () => {
    expect(restoredSizesAround(CANVAS, ids, defaults, mins, { [CANVAS]: 0.75 }, 75)).toEqual([60, 15]);
    expect(restoredSizesAround(CANVAS, ids, defaults, mins, { [CANVAS]: 0.75, [TERM]: 0.05 }, 75)).toEqual([60, 15]);
    expect(restoredSizesAround(CANVAS, ids, defaults, mins, undefined, 75)).toEqual([60, 15]);
  });

  it('several panels: each keeps its width, the canvas takes the rest', () => {
    const out = restoredSizesAround(CANVAS, [CANVAS, TERM, ANALYTICS], [35, 15, 25], [30, 14, 14],
      { [CANVAS]: 0.75, [TERM]: 0.2, [ANALYTICS]: 0.18 }, 75);
    expect(out.map((v) => Math.round(v * 1000) / 1000)).toEqual([37, 20, 18]);
  });

  it('falls back to defaults when the canvas would be squeezed under its minimum', () => {
    const out = restoredSizesAround(CANVAS, [CANVAS, TERM, ANALYTICS], [35, 15, 25], [30, 14, 14],
      { [TERM]: 0.3, [ANALYTICS]: 0.3 }, 75);
    expect(out).toEqual([35, 15, 25]);
  });

  it('without the canvas the saved widths are shared out proportionally', () => {
    const out = restoredSizesAround(CANVAS, [TERM, ANALYTICS], [50, 50], [14, 14], { [TERM]: 0.2, [ANALYTICS]: 0.2 }, 75);
    expect(out).toEqual([37.5, 37.5]);
  });
});

// ── Decision 70: the split tree — sizes come back as saved; drawing saves nothing (#199) ─────

const TREE: StationGeometry['split'] = {
  tree: { dir: 'row', parts: [
    { share: 0.31, item: { dir: 'column', parts: [{ share: 0.37, item: { window: 'clock' } }, { share: 0.27, item: { window: 'pomo' } }, { share: 0.36, item: { window: 'todo' } }] } },
    { share: 0.69, item: { window: 'calendar' } },
  ] },
  hidden: { term: { near: 'calendar', side: 'bottom', share: 0.2 } },
};

function splitBoard(): Board {
  return {
    version: 1, schemaVersion: 2, savedAt: '2026-12-03T00:00:00.000Z', layoutMode: 'station',
    viewport: { x: 0, y: 0, zoom: 1 }, edges: [],
    layoutGeometry: { station: { rowFraction: 0.45, columnFractions: [], rightColumnSplit: 0.6, split: TREE } },
    nodes: ['pomo', 'todo', 'calendar', 'clock', 'term'].map((k) => ({ id: `mother-${k}`, kind: k, position: { x: 0, y: 0 }, isMother: true, state: {}, config: {} })),
  } as unknown as Board;
}

/** The `defaultSize` (percent) the layout gave the panel holding `shape`. */
function sizeOf(shape: string): number {
  const el = document.querySelector<HTMLElement>(`[data-panel][id="split-${shape}"]`);
  return el ? parseFloat(el.dataset['defaultSize'] ?? '') : NaN;
}

describe('StationLayout — the split tree', () => {
  beforeEach(() => { useBoardStore.setState({ board: splitBoard() }); });

  it('draws every shown window at its saved share', async () => {
    const { StationLayout } = await import('../../../src/renderer/components/Station/StationLayout');
    render(React.createElement(StationLayout));
    expect(sizeOf('calendar')).toBeCloseTo(69);
    expect(sizeOf('column(clock,pomo,todo)')).toBeCloseTo(31);
    expect(sizeOf('clock')).toBeCloseTo(37);
    expect(document.querySelector('[data-testid="cell-term"]')).toBeNull();
  });

  it('drawing and drawing again saves nothing (no feedback loop, #199)', async () => {
    const spy = vi.spyOn(useBoardStore.getState(), 'setLayoutGeometry');
    const { StationLayout } = await import('../../../src/renderer/components/Station/StationLayout');
    const view = render(React.createElement(StationLayout));
    view.rerender(React.createElement(StationLayout));
    expect(spy).not.toHaveBeenCalled();
  });

  it('the terminal shown again comes back under the Calendar at its remembered 20 %', async () => {
    const { changeSplit } = await import('../../../src/renderer/store/splitLayout');
    const { showWindow } = await import('../../../src/shared/splitLayout');
    const { StationLayout } = await import('../../../src/renderer/components/Station/StationLayout');
    render(React.createElement(StationLayout));
    await act(async () => { changeSplit((l) => showWindow(l, 'term')); });
    expect(sizeOf('term')).toBeCloseTo(20);
    expect(sizeOf('calendar')).toBeCloseTo(80);
    expect(document.querySelector('[data-testid="cell-term"]')).not.toBeNull();
  });
});
