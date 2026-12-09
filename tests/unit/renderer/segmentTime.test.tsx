// @vitest-environment jsdom
// theme-engine.md F28 — Cinema's Timer is a seven-segment display (owner,
// 2026-12-09: "maybe a digital clock look would be better").
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

afterEach(cleanup);
import { SEGMENTS, SegmentTime } from '../../../src/renderer/components/nodes/PomoNode/SegmentTime';
import { MANIFESTS } from '../../../src/renderer/themes/manifests';

describe('seven-segment Timer', () => {
  it('lights the right segments for every figure', () => {
    expect(SEGMENTS['8']).toBe('abcdefg');
    expect(SEGMENTS['1']).toBe('bc');
    expect([...SEGMENTS['0']!].sort().join('')).toBe('abcdef');
  });
  it('draws every figure with all seven segments, lit or faint, and keeps the time readable', () => {
    const { getByTestId, container } = render(<SegmentTime text="20:41" />);
    expect(getByTestId('pomo-segments').getAttribute('aria-label')).toBe('20:41');
    const digits = container.querySelectorAll('[data-seg-digit]');
    expect(digits).toHaveLength(4);
    for (const d of digits) expect(d.querySelectorAll('polygon')).toHaveLength(7);
    expect(container.querySelector('[data-seg-digit="1"]')!.querySelectorAll('polygon[data-on]')).toHaveLength(2);
    expect(getByTestId('pomo-colon')).toBeTruthy();
    expect(getByTestId('pomo-segments').textContent).toBe('20:41');
  });
  it('is Cinema only', () => {
    expect(MANIFESTS.cinema.components.pomo.digits).toBe('segments');
    expect(MANIFESTS.tonal.components.pomo.digits).toBe('pill');
  });
});

describe('Tonal pill Timer, and no blinking colon anywhere (owner, 2026-12-09: "just too much")', () => {
  it('draws round figures in a still pill, the colon without animation', async () => {
    const { PillTime } = await import('../../../src/renderer/components/nodes/PomoNode/PillTime');
    const { getByTestId, container } = render(<PillTime text="27:33" blink />);
    expect(getByTestId('pomo-pill').textContent).toBe('27:33');
    expect(container.querySelector('svg')).toBeNull();
    expect(getByTestId('pomo-colon').style.animation).toBe('');
  });
  it('the segment colon does not blink either', () => {
    const { getByTestId } = render(<SegmentTime text="20:41" blink />);
    expect(getByTestId('pomo-colon').getAttribute('style') ?? '').not.toContain('pomo-blink');
  });
});