import { describe, expect, it } from 'vitest';
import { insideView } from '../../../src/renderer/components/ui/keepInView';

const view = { width: 1000, height: 700 };
const box = { width: 280, height: 220 };

describe('a popup stays inside the window', () => {
  it('stays where it was opened when there is room', () => {
    expect(insideView({ x: 100, y: 100 }, box, view)).toEqual({ left: 100, top: 100 });
  });
  it('moves up and left at the bottom right corner', () => {
    expect(insideView({ x: 990, y: 690 }, box, view)).toEqual({ left: 712, top: 472 });
  });
  it('starts at the margin when it is taller than the window', () => {
    expect(insideView({ x: 0, y: 300 }, { width: 280, height: 900 }, view)).toEqual({ left: 8, top: 8 });
  });
});
