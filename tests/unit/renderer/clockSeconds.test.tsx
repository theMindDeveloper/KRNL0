// @vitest-environment jsdom
// Owner, 2026-12-08: Settings › Clock › Second hand — Tick (once a second, the
// default) or Sweep (smooth). `krnl settings clock-seconds [tick|sweep]`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { act, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { secondHandAngle, SweepSecondHand, TickingSecondHand } from '../../../src/renderer/components/nodes/ClockNode/SecondHand';
import { useBoardStore } from '../../../src/renderer/store/boardStore';
import { SysFacade } from '../../../src/sys/SysFacade';
import { seedBoard } from '../../../src/main/persistence/board';
import type { Board } from '../../../src/shared/types';

vi.mock('electron', () => ({
  app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), on: vi.fn() },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

describe('the second hand angle', () => {
  it('ticks on whole seconds, sweeps with the milliseconds', () => {
    const d = new Date('2026-12-08T10:00:15.500');
    expect(secondHandAngle(d, false)).toBe(90);
    expect(secondHandAngle(d, true)).toBe(93);
  });
});

describe('Sweep turns the hand on the GPU, not every frame', () => {
  let frames: Array<() => void> = [];
  beforeEach(() => {
    frames = [];
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T10:00:15.000'));
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => { frames.push(cb); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); useBoardStore.setState({ board: null }); });

  it('with sweep on, the dial draws no hand and runs no frame loop; the overlay is turned by a CSS animation started at this second', () => {
    useBoardStore.setState({ board: { ...(seedBoard() as unknown as Board), clockSeconds: 'sweep' } });
    const { container } = render(<div><svg><TickingSecondHand cx={120} cy={120} overlay /></svg><SweepSecondHand viewBox="0 0 240 240" cx={120} cy={120} /></div>);
    expect(container.querySelector('[data-testid=clock-second-hand]')).toBeNull();
    expect(frames).toHaveLength(0);
    const sweep = container.querySelector<SVGSVGElement>('[data-testid=clock-second-sweep]')!;
    expect(sweep.getAttribute('class')).toBe('clock-sweep');
    expect(parseFloat(sweep.style.animationDelay)).toBe(-15);
  });

  it('a dial without an overlay (the week view) keeps ticking even in Sweep', () => {
    useBoardStore.setState({ board: { ...(seedBoard() as unknown as Board), clockSeconds: 'sweep' } });
    const { container } = render(<svg><TickingSecondHand cx={120} cy={120} /></svg>);
    expect(container.querySelector('[data-testid=clock-second-hand]')!.getAttribute('transform')).toBe('rotate(90 120 120)');
  });

  it('by default it ticks: no frame loop, one move a second', () => {
    useBoardStore.setState({ board: seedBoard() as unknown as Board });
    const { container } = render(<svg><TickingSecondHand cx={120} cy={120} /></svg>);
    const g = container.querySelector('[data-testid=clock-second-hand]')!;
    expect(frames).toHaveLength(0);
    vi.advanceTimersByTime(1005);
    expect(g.getAttribute('transform')).toBe('rotate(96 120 120)');
  });
});

// Owner, 2026-12-13: while zooming, the red second hand flashed at 12 o'clock.
// A hand that was just made (Sweep makes a new one after every zoom) must carry
// its angle in the markup itself, before any effect or animation runs.
describe('a new second hand is never drawn at 12 first', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-08T10:00:15.000')); });
  afterEach(() => { vi.useRealTimers(); useBoardStore.setState({ board: null }); });

  it('Tick: the first markup already holds the rotation (no effect has run)', () => {
    useBoardStore.setState({ board: seedBoard() as unknown as Board });
    const html = renderToStaticMarkup(<svg><TickingSecondHand cx={120} cy={120} /></svg>);
    expect(html).toContain('transform="rotate(90 120 120)"');
  });

  it('Sweep: the overlay holds its angle in --m-turn, not only in the animation', () => {
    useBoardStore.setState({ board: { ...(seedBoard() as unknown as Board), clockSeconds: 'sweep' } });
    const { container } = render(<SweepSecondHand viewBox="0 0 240 240" cx={120} cy={120} />);
    const sweep = container.querySelector<SVGSVGElement>('[data-testid=clock-second-sweep]')!;
    expect(sweep.style.getPropertyValue('--m-turn')).toBe('90.00deg');
  });
});

describe('krnl settings clock-seconds', () => {
  let dir = '';
  let boardPath = '';
  let f: SysFacade;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'krnl0-clocksec-'));
    boardPath = join(dir, 'board.json');
    writeFileSync(boardPath, JSON.stringify(seedBoard()), 'utf-8');
    f = new SysFacade({ boardPath, hasOpenRenderer: () => false, onBoardChanged: () => {} });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const stored = () => JSON.parse(readFileSync(boardPath, 'utf-8')).clockSeconds;

  it('shows tick, sets sweep, refuses nonsense, goes back to tick', async () => {
    expect((await f.run(['settings', 'clock-seconds'])).message).toBe('clock seconds: tick');
    expect((await f.run(['settings', 'clock-seconds', 'sweep'])).ok).toBe(true);
    expect(stored()).toBe('sweep');
    expect((await f.run(['settings', 'clock-seconds', 'smooth'])).ok).toBe(false);
    expect((await f.run(['settings', 'clock-seconds', 'tick'])).ok).toBe(true);
    expect(stored()).toBeUndefined();
  });
});

describe('Clock hands, owner pick B (rounded)', () => {
  it('the default hand is a rounded bar on a thin neck; hour short and broad, minute long and slim; thin red seconds', () => {
    const src = readFileSync('src/renderer/components/nodes/ClockNode/index.tsx', 'utf8');
    expect(src).toContain('data-hand="rounded"');
    expect(src).toMatch(/len=\{clockSkin\.hand === 'line' \? 46 : 38\} width=\{clockSkin\.hand === 'line' \? 4\.6/);
    expect(src).toMatch(/len=\{clockSkin\.hand === 'line' \? 74 : 56\} width=\{clockSkin\.hand === 'line' \? 2\.9/);
    const sec = readFileSync('src/renderer/components/nodes/ClockNode/SecondHand.tsx', 'utf8');
    expect(sec).toMatch(/y2=\{cy - 78\} stroke="var\(--rust\)" strokeWidth=\{0\.9\} strokeLinecap="round"/);
    // The ticking hand has no dot near its tip (the Sweep overlay draws only the small red hub).
    expect(sec).not.toMatch(/cy={cy - 6d}/);
  });
});
