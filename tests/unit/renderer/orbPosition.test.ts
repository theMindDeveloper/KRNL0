// Decision 82 — the assistant orb lives beside the canvas zoom controls, level
// with their minus button, and only the user moves it; its panel opens toward the room and always fits the window.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  ORB_SIZE, LEGACY_KEYS, PLACE_KEY,
  homePos, placeToPos, posToPlace, loadPlace, savePlace, isRealSize, panelLayout,
  type WinSize,
} from '../../../src/renderer/components/Orb/orbPosition';

function memStore(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  const writes: string[] = [];
  return {
    writes,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { writes.push(k); m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
    has: (k: string) => m.has(k),
  };
}

const SIZES: WinSize[] = [
  { w: 1440, h: 900 }, { w: 1024, h: 640 }, { w: 1920, h: 1080 }, { w: 800, h: 600 }, { w: 2560, h: 1440 },
];
/** The status bar is 28 px; the Free canvas's zoom controls end 55 px in, their minus button's middle 97 px above the bottom. */
const STATUS_H = 28;
const CONTROLS_RIGHT = 55;
const MINUS_FROM_BOTTOM = 97;

describe('home is beside the zoom controls, level with the minus button', () => {
  it.each(SIZES)('at %o the orb sits right of the controls, on the minus line, above the status bar', (win) => {
    const p = homePos(win);
    expect(p.x).toBeGreaterThanOrEqual(CONTROLS_RIGHT);
    expect(p.x).toBeLessThan(72);
    expect(p.y + ORB_SIZE / 2).toBe(win.h - MINUS_FROM_BOTTOM);
    expect(p.y + ORB_SIZE).toBeLessThanOrEqual(win.h - STATUS_H);
  });

  it('keeps off a taller status bar when it is measured', () => {
    const p = homePos({ w: 1440, h: 900 }, 900 - 40);
    expect(p.y + ORB_SIZE).toBeLessThanOrEqual(860);
  });

  it('depends on the window size alone (no layout, no saved state)', () => {
    expect(homePos({ w: 1440, h: 900 })).toEqual(homePos({ w: 1440, h: 900 }));
    expect(placeToPos(null, { w: 1440, h: 900 })).toEqual(homePos({ w: 1440, h: 900 }));
  });

  it('keeps the same distance from the bottom-left through any resize', () => {
    for (const win of SIZES) {
      const p = placeToPos(null, win);
      expect(p.x).toBe(homePos(SIZES[0]!).x);
      expect(win.h - (p.y + ORB_SIZE)).toBe(900 - (homePos(SIZES[0]!).y + ORB_SIZE));
    }
  });

  it('a hidden or minimised window size is not a real size (ignored, never placed against)', () => {
    expect(isRealSize({ w: 0, h: 0 })).toBe(false);
    expect(isRealSize({ w: 160, h: 28 })).toBe(false);
    expect(isRealSize({ w: 1024, h: 640 })).toBe(true);
  });
});

describe('only the user moves it', () => {
  it('a drop near home is home (nothing stored)', () => {
    const win = { w: 1440, h: 900 };
    const h = homePos(win);
    expect(posToPlace({ x: h.x + 20, y: h.y - 25 }, win)).toBeNull();
  });

  it('a small window still keeps it inside, under the top bar', () => {
    for (const win of [{ w: 640, h: 480 }, { w: 400, h: 300 }]) {
      const p = homePos(win);
      expect(p.y).toBeGreaterThanOrEqual(56);
      expect(p.y + ORB_SIZE).toBeLessThanOrEqual(win.h);
      const l = panelLayout(p, win);
      expect(p.x + l.left).toBeGreaterThanOrEqual(0);
    }
  });

  it('a drop elsewhere is kept relative to its nearest corner through resizes', () => {
    const win = { w: 1440, h: 900 };
    const place = posToPlace({ x: 1300, y: 120 }, win)!;
    expect(place).toMatchObject({ h: 'right', v: 'top' });
    const wide = placeToPos(place, { w: 1920, h: 1080 });
    expect(1920 - (wide.x + ORB_SIZE)).toBe(1440 - (1300 + ORB_SIZE));
    expect(wide.y).toBe(120);
  });

  it('a user spot is clamped into a smaller window, never off it', () => {
    const place = posToPlace({ x: 1300, y: 780 }, { w: 1440, h: 900 })!;
    const p = placeToPos(place, { w: 1024, h: 640 });
    expect(p.x + ORB_SIZE).toBeLessThanOrEqual(1024);
    expect(p.y + ORB_SIZE).toBeLessThanOrEqual(640);
  });

  it('old saved positions (v1-v4, some chosen by the app) are dropped: home again', () => {
    const st = memStore({ 'krnl0-orb-pos-v4': '{"x":1233,"y":56}', 'krnl0-orb-pos': '{"x":5,"y":5}' });
    expect(loadPlace(st)).toBeNull();
    for (const k of LEGACY_KEYS) expect(st.has(k)).toBe(false);
  });

  it('a stored user place loads; a broken one is home', () => {
    const good = { h: 'right', dx: 40, v: 'top', dy: 100 };
    expect(loadPlace(memStore({ [PLACE_KEY]: JSON.stringify(good) }))).toEqual(good);
    expect(loadPlace(memStore({ [PLACE_KEY]: '{"x":3}' }))).toBeNull();
    expect(loadPlace(memStore({ [PLACE_KEY]: 'nope' }))).toBeNull();
  });

  it('saving home clears the stored place', () => {
    const st = memStore({ [PLACE_KEY]: '{"h":"left","dx":300,"v":"top","dy":300}' });
    savePlace(st, null);
    expect(st.has(PLACE_KEY)).toBe(false);
  });

  it('the Orb writes its place only from a drag (no resize or layout writes it)', () => {
    const src = readFileSync('src/renderer/components/Orb/index.tsx', 'utf8');
    const calls = src.split('savePlace(').length - 1;
    expect(calls).toBe(1);
    const at = src.indexOf('savePlace(');
    expect(src.lastIndexOf('const onMouseUp', at)).toBeGreaterThan(src.lastIndexOf('useLayoutEffect', at));
    // Station no longer parks it in the top bar.
    expect(src).not.toMatch(/data-orb-dock/);
    expect(readFileSync('src/renderer/components/TopBar/index.tsx', 'utf8')).not.toMatch(/data-orb-dock/);
  });
});

describe('the panel opens toward the room and fits', () => {
  it.each(SIZES)('from home at %o it runs right and up, inside the window', (win) => {
    const at = homePos(win);
    const l = panelLayout(at, win);
    expect(l.side).toBe('right');
    expect(l.up).toBe(true);
    expect(at.x + l.left).toBeGreaterThanOrEqual(0);
    expect(at.x + l.left + l.width).toBeLessThanOrEqual(win.w);
    expect(at.y - 8 - l.maxH).toBeGreaterThanOrEqual(44); // under the top bar
  });

  it('from the top-right corner it runs left and down', () => {
    const win = { w: 1440, h: 900 };
    const at = { x: 1440 - ORB_SIZE - 12, y: 56 };
    const l = panelLayout(at, win);
    expect(l.side).toBe('left');
    expect(l.up).toBe(false);
    expect(at.x + l.left).toBeGreaterThanOrEqual(0);
    expect(l.left + l.width).toBe(ORB_SIZE);
    expect(at.y + ORB_SIZE + 8 + l.maxH).toBeLessThanOrEqual(win.h);
  });
});
