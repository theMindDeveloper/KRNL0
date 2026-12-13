/**
 * Decision 81, "Popups on the canvas": every popup, card, menu or list that
 * can open from something on the Free canvas follows it while the canvas pans
 * and zooms (ui/followAnchor.ts). A new portal that skips the mechanism fails
 * here: use `useFollowAnchor` on it (or render it through `Popover`, which
 * does), or put the file on the list below with the reason it never opens
 * from the canvas.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = join(__dirname, '../../../src/renderer');

/** Portals that never hang from something on the canvas: file → how many, and why. */
const EXEMPT: Record<string, { count: number; why: string }> = {
  'components/Canvas/StableViewportPortal.tsx': { count: 1, why: 'renders inside React Flow\'s viewport: it shares the canvas transform itself' },
  'components/Canvas/PenWheel.tsx': { count: 1, why: 'radial chooser at the pointer: a fixed-size target over a backdrop that holds the canvas still while open' },
  'components/ui/PieMenu.tsx': { count: 1, why: 'radial chooser at the pointer: a fixed-size target over a backdrop that holds the canvas still while open' },
  'components/ui/RadialChooser/index.tsx': { count: 1, why: 'radial chooser at the pointer: a fixed-size target over a backdrop that holds the canvas still while open' },
  'components/DayMoments/index.tsx': { count: 1, why: 'full-screen day / week moment over a scrim' },
  'components/Dock/index.tsx': { count: 1, why: 'the dock\'s own menu, in the app chrome' },
  'components/Launch/FeedbackDialog.tsx': { count: 1, why: 'centred dialog' },
  'components/Launch/ShareDialog.tsx': { count: 1, why: 'centred dialog' },
  'components/Launch/WelcomeBack.tsx': { count: 1, why: 'centred dialog' },
  'components/Launch/WhatsNewDialog.tsx': { count: 1, why: 'centred dialog' },
  'components/PlanGuide/index.tsx': { count: 1, why: 'full-window guide layer' },
  'components/TopBar/BoardSwitcher.tsx': { count: 1, why: 'centred notice from the top bar' },
  'components/TopBar/SettingsModal.tsx': { count: 1, why: 'centred dialog' },
  'components/Tour/TourHost.tsx': { count: 2, why: 'the tour\'s card and spotlight track their target themselves' },
  'components/ui/HabitSwapModal.tsx': { count: 1, why: 'centred dialog' },
  'components/nodes/MotherFrame/index.tsx': { count: 1, why: 'slot badge, placed from the viewport bus itself (off: SHOW_SLOT_BADGE)' },
  'components/nodes/CalendarNode/MonthView.tsx': { count: 2, why: 'date pager portaled into the window header slot, not a popup' },
  'components/nodes/CalendarNode/YearView.tsx': { count: 1, why: 'date pager portaled into the window header slot, not a popup' },
  'components/nodes/CalendarNode/WeekView.tsx': { count: 2, why: 'date pager portaled into the window header slot, not a popup (its 4 popups follow)' },
  // Not covered yet: the Analytics window is another agent's area (2026-12-13).
  'components/nodes/AnalyticsNode/TimeLogHeatmap.tsx': { count: 1, why: 'TODO: the merge card should follow; Analytics files are owned by another session' },
};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === '__tests__' ? [] : files(p);
    return /\.tsx?$/.test(n) ? [p] : [];
  });
}

const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;

describe('every canvas popup follows the canvas', () => {
  const all = files(ROOT).map((p) => ({ rel: relative(ROOT, p).split(sep).join('/'), src: readFileSync(p, 'utf8') }));

  it('each portal is followed or listed with a reason', () => {
    const missing: string[] = [];
    for (const { rel, src } of all) {
      if (rel === 'components/ui/followAnchor.ts') continue;
      const portals = count(src, /createPortal\(/g);
      if (!portals) continue;
      const code = src.split('\n').filter((l) => !/^\s*import\b/.test(l)).join('\n');
      const follows = count(code, /\buseFollowAnchor\(|\bfollowAnchor\(/g);
      const exempt = EXEMPT[rel]?.count ?? 0;
      if (follows + exempt < portals) missing.push(`${rel}: ${portals} portal(s), ${follows} followed, ${exempt} exempt`);
    }
    expect(missing).toEqual([]);
  });

  it('the list holds only files that still have portals, each with a reason', () => {
    for (const [rel, e] of Object.entries(EXEMPT)) {
      const f = all.find((x) => x.rel === rel);
      expect(f, rel).toBeDefined();
      expect(count(f!.src, /createPortal\(/g), rel).toBeGreaterThanOrEqual(e.count);
      expect(e.why.length, rel).toBeGreaterThan(8);
    }
  });

  it('no popup runs its own frame loop to chase the canvas', () => {
    // The old way (a requestAnimationFrame loop that measured and set state
    // every frame) trailed the camera by a frame and re-rendered React.
    const popover = all.find((x) => x.rel === 'components/ui/Popover.tsx')!.src;
    expect(popover).not.toMatch(/requestAnimationFrame\(function tick/);
    const follow = all.find((x) => x.rel === 'components/ui/followAnchor.ts')!.src;
    expect(follow).toMatch(/onViewportChange/);
  });

  it('every camera change reaches the bus, also those React Flow does not report through onMove', () => {
    // The first wheel event of a trackpad pan only calls onMoveStart: without
    // the store subscription a following popup sat still for that event.
    const flow = all.find((x) => x.rel === 'components/Canvas/CanvasFlow.tsx')!.src;
    expect(flow).toMatch(/rfStore\.subscribe\(\(s, prev\) => \{\s*if \(s\.transform !== prev\.transform\) updateViewport\(s\.transform\[0\], s\.transform\[1\], s\.transform\[2\]\);/);
  });
});
