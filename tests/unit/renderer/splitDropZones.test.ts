// Decision 70 — where a carried window lands in My layout (split-layout F2–F4).
import { describe, expect, it } from 'vitest';
import { dropAt, dropLabel, zoneOf, EDGE_PX } from '../../../src/renderer/components/Station/dropZones';
import { windowName } from '../../../src/shared/splitLayout';

const area = { left: 0, top: 0, width: 1400, height: 800 };
const clock = { left: 0, top: 0, width: 430, height: 300 };
const calendar = { left: 440, top: 0, width: 960, height: 800 };
const windows = [{ window: 'clock' as const, rect: clock }, { window: 'calendar' as const, rect: calendar }, { window: 'pomo' as const, rect: { left: 0, top: 310, width: 430, height: 490 } }];

describe('drop zones', () => {
  it('near an edge of a window: beside it, the preview is that half', () => {
    const d = dropAt(area, windows, 'pomo', 60, 150);
    expect(d).toMatchObject({ kind: 'beside', target: 'clock', side: 'left', preview: { left: 0, width: 215, height: 300 } });
    expect(dropLabel(d!, windowName)).toBe('Beside the clock, left');
  });

  it('in the middle of a window: swap', () => {
    expect(dropAt(area, windows, 'pomo', 920, 400)).toMatchObject({ kind: 'swap', target: 'calendar' });
  });

  it('at the screen edge: a full-height column there', () => {
    const d = dropAt(area, windows, 'pomo', area.width - EDGE_PX + 4, 400);
    expect(d).toMatchObject({ kind: 'edge', side: 'right' });
    expect(dropLabel(d!, windowName)).toBe('Full height, far right');
  });

  it('over the carried window itself, or outside: nothing', () => {
    expect(dropAt(area, windows, 'pomo', 200, 500)).toBeNull();
    expect(dropAt(area, windows, 'pomo', 2000, 500)).toBeNull();
  });

  it('an edge zone is a quarter of the window, at least 44 px', () => {
    expect(zoneOf({ left: 0, top: 0, width: 120, height: 120 }, 40, 60)).toBe('left');
    expect(zoneOf({ left: 0, top: 0, width: 400, height: 400 }, 200, 200)).toBeNull();
    expect(zoneOf({ left: 0, top: 0, width: 400, height: 400 }, 200, 380)).toBe('bottom');
  });
});

describe('keyboard choice (F13)', () => {
  it('a side of a window, its middle, or a screen edge', async () => {
    const { keyDrop } = await import('../../../src/renderer/components/Station/dropZones');
    expect(keyDrop(area, windows, 'calendar', 'left')).toMatchObject({ kind: 'beside', target: 'calendar', side: 'left', preview: { left: 440, width: 480 } });
    expect(keyDrop(area, windows, 'calendar', 'middle')).toMatchObject({ kind: 'swap', target: 'calendar' });
    expect(keyDrop(area, windows, 'screen', 'top')).toMatchObject({ kind: 'edge', side: 'top' });
    expect(keyDrop(area, windows, 'screen', 'middle')).toBeNull();
  });
});
