/**
 * Drag latency guard (owner, 2026-12-13: "a huge latency" moving things).
 * Measured in the preview on a full Free board (82 items): a dragged card was
 * drawn 2 frames after the pointer moved; with the fixes below, 1 frame.
 *  - the once-a-frame drag flush must render with flushSync (otherwise React
 *    renders in a later task, after the frame is painted);
 *  - <ReactFlow> handler props must keep one identity (an inline arrow is
 *    copied into React Flow's store on every drag frame, running every node's
 *    selector).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(__dirname, '../../../src/renderer/components/Canvas/CanvasFlow.tsx'), 'utf8').replace(/\r\n/g, '\n');

function reactFlowProps(): string {
  const start = src.indexOf('<ReactFlow\n');
  expect(start).toBeGreaterThan(0);
  const end = src.indexOf('\n    >\n', start);
  return src.slice(start, end);
}

describe('canvas drag: no extra frame, no per-frame re-render of React Flow handlers', () => {
  it('the per-frame drag flush renders synchronously (flushSync)', () => {
    expect(src).toMatch(/requestAnimationFrame\(\(\) => \{ movesFrame\.current = null; flushSync\(flushMoves\); \}\)/);
  });

  it('no <ReactFlow> on* handler is an inline arrow (each must be stable)', () => {
    const inline = reactFlowProps().match(/\bon[A-Z]\w*=\{\s*(?:async\s*)?\([^)]*\)\s*=>/g) ?? [];
    expect(inline).toEqual([]);
  });
});
