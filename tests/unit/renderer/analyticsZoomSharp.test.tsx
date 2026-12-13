// @vitest-environment jsdom
/**
 * The Analytics window blurred and flickered while the Free canvas zoomed (owner, 2026-12-13: "it was
 * fixed once and came back", still in 0.21.0, which already had windowNoLayers.test.ts's rules).
 * Analytics against Health, which shares its frame and cards:
 *
 * - Its whole chapter is a user scroll box (.an-chapter, overflow-y: auto); Health's body never is
 *   (.hw-body, overflow: hidden). A chapter taller than its window (any chapter below about 520 px
 *   of height; at 540 x 540 every chapter fits) then has more than it shows, and Chromium may scroll
 *   it on the compositor, on GPU layers of its own that sit off the whole pixels the window is
 *   snapped to (canvas-smoothness F15). Not provable without the GPU. On the zoomed canvas the
 *   chapter and an opened card now only clip, and the wheel scrolls them from script.
 * - Its root clipped with a rounded corner of its own on top of the frame's paint containment.
 * - Its stat cards re-rendered whenever a class changed on <html> (proven here: CanvasFlow sets one
 *   while a button is held over a canvas with an embed, so at the start and end of a pan or drag).
 *   No re-render on a zoom was found: a viewport change, a hover and a viewport save commit nothing.
 */
import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest';
import React, { Profiler } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { useBoardStore } from '../../../src/renderer/store/boardStore';
import { AnalyticsNode } from '../../../src/renderer/components/nodes/AnalyticsNode';
import { registerBuiltinSources } from '../../../src/renderer/analytics/sources';
import type { Board } from '../../../src/shared/types';

const DIR = join(process.cwd(), 'src/renderer/components/nodes/AnalyticsNode');
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(readFileSync(join(DIR, 'analytics.css'), 'utf8'));
const indexTsx = readFileSync(join(DIR, 'index.tsx'), 'utf8');

beforeAll(() => {
  global.ResizeObserver = class {
    private cb: ResizeObserverCallback;
    constructor(cb: ResizeObserverCallback) { this.cb = cb; }
    observe(el: Element) { this.cb([{ target: el, contentRect: { width: 512, height: 420 } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver); }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  registerBuiltinSources();
});

function board(): Board {
  const history = Array.from({ length: 12 }, (_, i) => {
    const end = new Date(); end.setDate(end.getDate() - i - 1); end.setHours(11, 0, 0, 0);
    return { id: `s${i}`, startedAt: new Date(end.getTime() - 50 * 60_000).toISOString(), endedAt: end.toISOString(), durationMin: 50, completed: true, kind: 'work' };
  });
  return {
    version: 1, schemaVersion: 2, savedAt: new Date().toISOString(), layoutMode: 'free',
    viewport: { x: 0, y: 0, zoom: 1 }, edges: [], completions: [],
    nodes: [
      { id: 'mother-pomo', kind: 'pomo', position: { x: 0, y: 0 }, isMother: true, state: { history }, config: {} },
      { id: 'mother-analytics', kind: 'analytics', position: { x: 0, y: 0 }, isMother: true, state: { view: 'overview', rangeDays: 30, metric: 'focusMin', hiddenCards: [] }, config: {} },
    ],
  } as unknown as Board;
}

/** Renders the window, inside the zoomed canvas or not; counts its commits. */
function show(inCanvas: boolean) {
  const b = board();
  useBoardStore.setState({ board: b, hoveredNodeId: null });
  const node = b.nodes.find((n) => n.id === 'mother-analytics')!;
  const commits = { n: 0 };
  const win = <Profiler id="an" onRender={() => { commits.n++; }}><AnalyticsNode {...({ node, onCommand: vi.fn() } as unknown as React.ComponentProps<typeof AnalyticsNode>)} /></Profiler>;
  const r = render(inCanvas ? <div className="krnl-canvas"><div className="react-flow__node">{win}</div></div> : win);
  return { ...r, commits };
}

/** A chapter taller than its window: 900 px of content in a 400 px box. */
function overflowingChapters(): () => void {
  // jsdom keeps both on Element.prototype: shadow them on HTMLElement.prototype, then remove the shadows.
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get(this: HTMLElement) { return this.classList.contains('an-chapter') ? 900 : 0; } });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get(this: HTMLElement) { return this.classList.contains('an-chapter') ? 400 : 0; } });
  return () => {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)['scrollHeight'];
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)['clientHeight'];
  };
}

afterEach(() => { cleanup(); useBoardStore.setState({ board: null }); document.documentElement.className = ''; });

describe('Analytics does not draw again while the canvas moves', () => {
  it('a viewport change, a hover and a class on <html> (a held button) commit nothing; a theme change does', async () => {
    const { commits } = show(true);
    const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
    await flush();
    const before = commits.n;
    act(() => { useBoardStore.getState().setViewport({ x: 120, y: -40, zoom: 0.62 }); });
    act(() => { useBoardStore.getState().setHoveredNodeId('mother-analytics'); });
    act(() => { useBoardStore.getState().setHoveredNodeId(null); });
    document.documentElement.classList.add('krnl-pointer-held'); // CanvasFlow, while a button is held over the canvas
    await flush();
    document.documentElement.classList.remove('krnl-pointer-held');
    await flush();
    expect(commits.n).toBe(before);
    document.documentElement.setAttribute('data-theme', 'dark');
    await flush();
    expect(commits.n).toBeGreaterThan(before);
    document.documentElement.removeAttribute('data-theme');
    fireEvent.blur(window);
  });
});

describe('a chapter is a scroll box only while it is taller than its window (#354)', () => {
  it('fits: no data-scroll, and the CSS makes it only clip, as Health\'s body', async () => {
    const { container } = show(true);
    await act(async () => { await Promise.resolve(); });
    const ch = container.querySelector('.an-chapter')!;
    expect(ch).toBeTruthy();
    expect(ch.hasAttribute('data-scroll')).toBe(false);
    expect(css).toContain('.an-chapter:not([data-scroll]) { overflow: clip; padding-right: 10px; }');
  });
  it('taller than its window: data-scroll, so it still scrolls', async () => {
    const restore = overflowingChapters();
    try {
      const { container } = show(true);
      await act(async () => { await Promise.resolve(); });
      expect(container.querySelector('.an-chapter')!.hasAttribute('data-scroll')).toBe(true);
    } finally { restore(); }
  });
});
