// Startup splash (launch-experience.md F1–F3): the step/progress state, the
// art-per-release table and the renderer's reports to the splash window.

import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceSplash, pickSplashArt, SPLASH_START } from '../../src/shared/splash';
import { SPLASH_ART } from '../../src/renderer/splash/art';

const root = resolve(__dirname, '../..');
const read = (p: string): string => readFileSync(resolve(root, p), 'utf-8');

describe('advanceSplash', () => {
  it('moves the step and progress forward', () => {
    const s = advanceSplash(SPLASH_START, { step: 'Reading board.json…', progress: 0.4 });
    expect(s).toEqual({ step: 'Reading board.json…', progress: 0.4 });
  });

  it('never moves progress back, and a late step does not replace a newer line', () => {
    const board = advanceSplash(SPLASH_START, { step: 'Drawing the canvas…', progress: 0.84 });
    const late = advanceSplash(board, { step: 'Reading board.json…', progress: 0.4 });
    expect(late).toEqual(board);
  });

  it('keeps progress between 0 and 1 and ignores empty or broken input', () => {
    expect(advanceSplash(SPLASH_START, { progress: 7 }).progress).toBe(1);
    expect(advanceSplash(SPLASH_START, { progress: Number.NaN })).toEqual(SPLASH_START);
    expect(advanceSplash(SPLASH_START, { step: '   ' })).toEqual(SPLASH_START);
  });

  it('keeps a long step to one line', () => {
    expect(advanceSplash(SPLASH_START, { step: 'x'.repeat(300) }).step.length).toBe(80);
  });
});

describe('pickSplashArt (one art per release)', () => {
  const table = [
    { since: '0.20', art: 'a20' },
    { since: '0.22', art: 'a22' },
    { since: '0.9', art: 'a09' },
  ];

  it('picks the art of the version’s own release', () => {
    expect(pickSplashArt('0.22.0', table)?.art).toBe('a22');
    expect(pickSplashArt('0.20.3', table)?.art).toBe('a20');
  });

  it('a release without its own art shows the newest art before it', () => {
    expect(pickSplashArt('0.21.4', table)?.art).toBe('a20');
    expect(pickSplashArt('0.15.0', table)?.art).toBe('a09');
    expect(pickSplashArt('1.2.0', table)?.art).toBe('a22');
  });

  it('falls back to the newest art for an older or unreadable version, and to null when empty', () => {
    expect(pickSplashArt('0.1.0', table)?.art).toBe('a22');
    expect(pickSplashArt('', table)?.art).toBe('a22');
    expect(pickSplashArt('0.20.0', [])).toBeNull();
  });

  it('the app’s table has art for the current release', () => {
    const version = (JSON.parse(read('package.json')) as { version: string }).version;
    const entry = pickSplashArt(version, SPLASH_ART);
    expect(entry).not.toBeNull();
    expect(entry?.art.title.length).toBeGreaterThan(0);
    expect(entry?.art.ground).toMatch(/^#[0-9a-f]{6}$/i);
    for (const e of SPLASH_ART) {
      expect(e.since).toMatch(/^\d+\.\d+$/);
      expect(existsSync(resolve(root, `src/renderer/assets/splash/${e.since}.webp`))).toBe(true);
    }
  });
});

describe('the splash page', () => {
  const html = read('src/renderer/splash.html');

  it('is a transparent card with the official mark and the wordmark in Geist 760', () => {
    expect(html).toContain('src="./assets/brand/core-four.svg"');
    expect(html).toMatch(/\.word \{[^}]*font-weight: 760;[^}]*letter-spacing: -\.06em;[^}]*color: #fff;/);
    expect(html).toMatch(/html, body \{[^}]*background: transparent;/);
    expect(html).toContain('id="sp-step"');
    expect(html).toContain('role="progressbar"');
  });

  it('respects reduced motion and has no emoji or symbol glyphs', () => {
    expect(html).toContain('prefers-reduced-motion: reduce');
    expect(html).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}◆●]/u);
  });

  it('is built as its own page, and the app page no longer holds a splash', () => {
    expect(read('electron.vite.config.ts')).toContain("splash: resolve(__dirname, 'src/renderer/splash.html')");
    expect(read('src/renderer/index.html')).not.toContain('boot-splash');
  });
});

describe('renderer reports to the splash window', () => {
  const splashStep = vi.fn();
  const splashReady = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    splashStep.mockReset();
    splashReady.mockReset();
    vi.stubGlobal('window', { krnl: { splashStep, splashReady } });
  });

  it('sends the real steps, then ready once', async () => {
    const m = await import('../../src/renderer/splash');
    m.splashBoard({ mothers: 4, nodes: 12, wires: 1 });
    expect(splashStep).toHaveBeenCalledWith({ step: 'Board loaded: 12 nodes, 1 wire', progress: 0.7 });
    m.hideSplash();
    m.hideSplash();
    m.removeNow();
    expect(splashReady).toHaveBeenCalledTimes(1);
    m.splashBoard({ mothers: 0, nodes: 0, wires: 0 });
    expect(splashStep).toHaveBeenCalledTimes(2);
  });

  it('says the board is being made ready after an update', async () => {
    const m = await import('../../src/renderer/splash');
    m.splashLaunch({ version: '0.21.0', previousVersion: '0.20.1', kind: 'feature', simulated: false } as never);
    expect(splashStep).toHaveBeenCalledWith({ step: 'Getting your board ready for 0.21.0…', progress: 0.4 });
  });

  it('does nothing without the desktop bridge (web, phone)', async () => {
    vi.stubGlobal('window', {});
    const m = await import('../../src/renderer/splash');
    expect(() => { m.splashBoard({ mothers: 0, nodes: 0, wires: 0 }); m.removeNow(); }).not.toThrow();
  });
});
