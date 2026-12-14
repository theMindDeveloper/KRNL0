/**
 * A frame inside a frame is the one under the pointer: frames stack by size,
 * smaller in front, all behind images and notes, and the stacking is pinned in
 * CSS so selecting a big frame never lifts it over what is inside it.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { toRfNode } from '../../../src/renderer/components/Canvas/rfAdapters';
import type { Node } from '../../../src/shared/types/node';

const ctx = { onCommand: () => {}, onSelect: () => {} };
const frame = (id: string, width: number, height: number): Node =>
  ({ id, kind: 'frame', position: { x: 0, y: 0 }, isMother: false, state: { label: id, width, height, childIds: [] }, config: {} }) as unknown as Node;

describe('frame stacking', () => {
  it('puts a smaller frame in front of a bigger one, both behind images', () => {
    const big = toRfNode(frame('big', 1600, 1000), ctx);
    const small = toRfNode(frame('small', 400, 300), ctx);
    expect(small.zIndex!).toBeGreaterThan(big.zIndex!);
    expect(small.zIndex!).toBeLessThan(-1);
    expect((big.style as Record<string, string>)['--frame-z']).toBe(String(big.zIndex));
  });

  it('pins the frame layer in CSS so selection cannot lift it', () => {
    const css = readFileSync(join(__dirname, '../../../src/renderer/styles/reactflow-theme.css'), 'utf8');
    expect(css).toMatch(/\.react-flow__node\.krnl-kind-frame\s*\{\s*z-index:\s*var\(--frame-z, -2\) !important;/);
  });
});
