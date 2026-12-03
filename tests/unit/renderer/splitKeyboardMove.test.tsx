// @vitest-environment jsdom
// Decision 70 — moving a window with the keyboard (split-layout F13).
import { describe, expect, it, vi, beforeEach } from 'vitest';

const applied: unknown[] = [];
vi.mock('../../../src/renderer/store/splitLayout', () => ({ changeSplit: (fn: (l: unknown) => unknown) => applied.push(fn) }));

import { beginKeyboardMove } from '../../../src/renderer/components/Station/keyboardMove';

function station(): HTMLElement {
  document.body.innerHTML = `
    <div data-split-area="true">
      <div data-split-window="clock"><div class="station-drag-handle" tabindex="0"></div></div>
      <div data-split-window="pomo"><div class="station-drag-handle" tabindex="0"></div></div>
      <div data-split-window="calendar"><div class="station-drag-handle" tabindex="0"></div></div>
    </div>`;
  return document.querySelector<HTMLElement>('[data-split-window="pomo"] .station-drag-handle')!;
}
const key = (k: string, shift = false) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true }));
const preview = () => document.querySelector<HTMLElement>('.krnl-split-preview');

describe('keyboard move', () => {
  beforeEach(() => { applied.length = 0; });

  it('Tab picks the window, an arrow its side, Enter drops', () => {
    expect(beginKeyboardMove(station())).toBe(true);
    expect(preview()?.dataset.drop).toBe('swap-clock');
    key('Tab');
    expect(preview()?.dataset.drop).toBe('swap-calendar');
    key('ArrowLeft');
    expect(preview()?.dataset.drop).toBe('left-calendar');
    key('Enter');
    expect(applied).toHaveLength(1);
    expect(preview()).toBeNull();
  });

  it('the screen comes last; Escape changes nothing', () => {
    beginKeyboardMove(station());
    key('Tab', true);
    expect(preview()?.dataset.drop).toBe('edge-left');
    key('ArrowDown');
    expect(preview()?.dataset.drop).toBe('edge-bottom');
    key('Escape');
    expect(applied).toHaveLength(0);
    expect(preview()).toBeNull();
  });

  it('a grip outside My layout does nothing', () => {
    document.body.innerHTML = '<div class="station-drag-handle"></div>';
    expect(beginKeyboardMove(document.querySelector<HTMLElement>('.station-drag-handle')!)).toBe(false);
  });
});
