/** "Tidy up" in the app (canvas-arrange F10): one undo step, the same engine as krnl, cards glide. */
import { beforeEach, describe, expect, it } from 'vitest';
import { useBoardStore } from '../../../src/renderer/store/boardStore';
import { between } from '../../../src/renderer/components/Canvas/glide';
import { checkBoard, tidyBoard, type ABoard } from '../../../src/shared/arrange';
import type { Board } from '../../../src/shared/types';
import type { KrnlRFNode } from '../../../src/renderer/components/Canvas/rfAdapters';
import { frame, messyBoard, task, wire } from '../shared/arrange/boards';

const tick = (): Promise<void> => new Promise((r) => { setTimeout(r, 0); });
const asBoard = (b: ABoard): Board => ({ version: 1, schemaVersion: 2, savedAt: '', viewport: { x: 0, y: 0, zoom: 1 }, ...b }) as unknown as Board;
const board = (): Board => useBoardStore.getState().board!;

beforeEach(async () => { useBoardStore.getState().setBoard(asBoard(messyBoard(11))); await tick(); });

describe('tidyCanvas', () => {
  it('leaves nothing wrong, and one undo brings everything back', () => {
    const before = board();
    useBoardStore.getState().tidyCanvas();
    expect(checkBoard(board() as unknown as ABoard)).toEqual([]);
    expect(useBoardStore.getState().history).toHaveLength(1);
    useBoardStore.getState().undo();
    expect(board().nodes).toEqual(before.nodes);
  });
  it('does what krnl arrange tidy does', () => {
    const cli = tidyBoard(board() as unknown as ABoard).board;
    useBoardStore.getState().tidyCanvas();
    expect(board().nodes).toEqual(cli.nodes);
  });
  it('a board that is in order is left alone: nothing to undo', async () => {
    useBoardStore.getState().tidyCanvas();
    await tick();
    const was = board();
    useBoardStore.getState().tidyCanvas();
    expect(board()).toBe(was);
    expect(useBoardStore.getState().history).toHaveLength(1);
  });
  it('only the frames it is asked for', () => {
    const b = messyBoard(1, 0);
    b.nodes = b.nodes.filter((n) => n.isMother);
    b.nodes.push(frame('f', 'Math', -1400, 2000, 900, 500, ['a', 'b']), task('a', -1300, 2200), task('b', -1350, 2350), task('x', 200, 2000), task('y', 210, 2010));
    b.edges = [wire('a', 'b')];
    useBoardStore.getState().setBoard(asBoard(b));
    useBoardStore.getState().tidyCanvas(['f']);
    const at = (id: string) => board().nodes.find((n) => n.id === id)!.position;
    expect(at('b')).toEqual({ x: at('a').x + 300, y: at('a').y });
    expect(at('y')).toEqual({ x: 210, y: 2010 });
  });
});

it('a glide starts where things were, ends where they belong, and leaves the rest untouched', () => {
  const n = (id: string, x: number, w = 220): KrnlRFNode => ({ id, position: { x, y: 0 }, width: w, height: 120, data: {} } as unknown as KrnlRFNode);
  const target = [n('a', 300), n('b', 50), n('f', 0, 1240)];
  const from = new Map([['a', { x: 0, y: 0, w: 220, h: 120 }], ['b', { x: 50, y: 0, w: 220, h: 120 }], ['f', { x: 0, y: 0, w: 900, h: 120 }]]);
  expect(between(target, from, 0)[0]!.position.x).toBe(0);
  expect(between(target, from, 0.5)[0]!.position.x).toBe(150);
  expect(between(target, from, 0.5)[2]!.width).toBe(1070);
  expect(between(target, from, 1)[0]!.position.x).toBe(300);
  expect(between(target, from, 0.5)[1]).toBe(target[1]);
});
