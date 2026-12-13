// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import {
  burstRays, DawnRidge, moonFill, moonPath, moonWords, NightSky, ridgePeaks, RIDGE_BASE, RIDGE_TOP, SKY_H, SKY_W, starField,
} from '../../../src/renderer/components/DayMoments/scenes';
import type { DaySummary, WeekSummary } from '../../../src/renderer/store/dayRecap';

const day = (p: Partial<DaySummary> = {}): DaySummary => ({
  date: '2026-12-11', done: 0, planned: 0, plannedDone: 0, plannedMin: 0, focusMin: 0, topStreak: null, ...p,
});

describe('night sky', () => {
  it('draws one star per planned task, the done ones lit, the same sky for the same day', () => {
    const a = starField('2026-12-11', 8, 3);
    expect(a).toHaveLength(8);
    expect(a.filter((s) => s.done)).toHaveLength(3);
    expect(starField('2026-12-11', 8, 3)).toEqual(a);
    expect(starField('2026-12-12', 8, 3)).not.toEqual(a);
    for (const s of starField('2026-12-11', 40, 10)) {
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThanOrEqual(SKY_W);
      expect(s.y).toBeGreaterThan(20);
      expect(s.y).toBeLessThan(170);
    }
  });

  it('fills the moon with recorded time against planned time', () => {
    expect(moonFill(day({ plannedMin: 400, focusMin: 100 }))).toBe(0.25);
    expect(moonFill(day({ plannedMin: 100, focusMin: 300 }))).toBe(1);
    expect(moonFill(day({ focusMin: 30 }))).toBe(1);
    expect(moonFill(day())).toBeGreaterThan(0);
    expect(moonPath(10, 10, 5, 0)).toBe('');
    expect(moonPath(10, 10, 5, 0.25)).toContain('0 0 0 10 5');
    expect(moonPath(10, 10, 5, 0.75)).toContain('0 0 1 10 5');
  });

  it('says the moon in words, without blame', () => {
    expect(moonWords(day({ plannedMin: 400, focusMin: 155 }))).toBe('Recorded 2h 35m of the 6h 40m you planned.');
    expect(moonWords(day({ plannedMin: 400, focusMin: 410 }))).toContain('right on your');
    expect(moonWords(day({ plannedMin: 60, focusMin: 120 }))).toContain('more than the 1h you planned');
    expect(moonWords(day())).toBe('Nothing recorded today.');
  });

  it('renders lit and dim stars, and the constellation only with two lit stars', () => {
    const { container, rerender } = render(<NightSky day={day({ planned: 5, plannedDone: 3 })} />);
    expect(container.querySelectorAll('.dm-star.is-lit')).toHaveLength(3);
    expect(container.querySelectorAll('.dm-star.is-dim')).toHaveLength(2);
    expect(container.querySelector('.dm-const')).not.toBeNull();
    expect(container.querySelector('.dm-shoot')).toBeNull();
    rerender(<NightSky day={day({ planned: 2, plannedDone: 2 })} />);
    expect(container.querySelector('.dm-shoot')).not.toBeNull();
    rerender(<NightSky day={day({ done: 1 })} />);
    expect(container.querySelectorAll('.dm-star.is-lit')).toHaveLength(1);
    expect(container.querySelector('.dm-const')).toBeNull();
  });
});

describe('dawn ridge', () => {
  const week: WeekSummary = {
    start: '2026-11-30', end: '2026-12-06', done: 22, focusMin: 770, bestDay: '2026-12-03',
    days: [95, 170, 60, 260, 140, 0, 45].map((focusMin, i) => ({ date: `2026-12-0${i}`.replace('2026-12-00', '2026-11-30'), done: 1, focusMin })),
  };

  it('puts the best day highest and an empty day on the floor', () => {
    const peaks = ridgePeaks(week);
    expect(peaks).toHaveLength(7);
    const ys = peaks.map(([, y]) => y);
    expect(Math.min(...ys)).toBe(ys[3]);
    expect(ys[3]).toBe(RIDGE_TOP - 8);
    expect(ys[5]).toBe(RIDGE_BASE - 8);
    expect(peaks.every(([x]) => x > 0 && x < SKY_W)).toBe(true);
    expect(RIDGE_BASE).toBeLessThan(SKY_H);
  });

  it('labels every day and raises the sun behind the best one', () => {
    const { container } = render(<DawnRidge week={week} />);
    expect(container.querySelectorAll('.dm-peak')).toHaveLength(7);
    expect(container.querySelectorAll('.dm-peak__day.is-best')).toHaveLength(1);
    expect(container.querySelector('.dm-sun')).not.toBeNull();
  });
});

describe('milestone burst', () => {
  it('draws the streak as a full sun and sessions as twelve weeks', () => {
    expect(burstRays({ id: 's', kind: 'streak', value: 21, habit: 'Reading', best: true, log: [], total: 21 })).toHaveLength(21);
    expect(burstRays({ id: 's', kind: 'streak', value: 3, habit: 'Reading', best: false, log: [], total: 3 })).toHaveLength(8);
    const weeks = [0, 2, 4, 8, 0, 0, 0, 0, 0, 0, 0, 0];
    const rays = burstRays({ id: 'f', kind: 'sessions', value: 100, focusedMs: 1, weeks });
    expect(rays).toHaveLength(12);
    expect(rays[3]).toBe(1);
    expect(rays[0]).toBeLessThan(rays[1] ?? 0);
  });
});

describe('more arts and the cards', () => {
  it('gives the city exactly one whole window per task, inside the picture', async () => {
    const { cityPlan } = await import('../../../src/renderer/components/DayMoments/arts');
    for (const n of [0, 1, 8, 40]) {
      const { windows } = cityPlan('2026-12-11', n);
      expect(windows).toHaveLength(n);
      for (const w of windows) {
        expect(w.x).toBeGreaterThan(8);
        expect(w.x + 6).toBeLessThan(SKY_W);
      }
    }
  });

  it('paints every day and week art with the same words', async () => {
    const { DAY_ARTS, WEEK_ARTS } = await import('../../../src/renderer/components/DayMoments/arts');
    const { DayMoment, WeekMoment } = await import('../../../src/renderer/components/DayMoments/cards');
    const d = day({ planned: 8, plannedDone: 6, done: 7, plannedMin: 400, focusMin: 340 });
    const week: WeekSummary = {
      start: '2026-11-30', end: '2026-12-06', done: 22, focusMin: 770, bestDay: '2026-12-03',
      days: ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'].map((date, i) => ({ date, done: i, focusMin: i * 30 })),
    };
    for (const art of DAY_ARTS) {
      const { getByRole, container, unmount } = render(<DayMoment day={d} art={art} onClose={() => {}} />);
      expect(getByRole('heading').textContent).toBe('6 of 8 planned done.');
      expect(container.querySelector('.dm-sky')?.getAttribute('aria-label')).toMatch(/6 of 8/);
      unmount();
    }
    for (const art of WEEK_ARTS) {
      const { getByRole, unmount } = render(<WeekMoment week={week} art={art} onClose={() => {}} />);
      expect(getByRole('heading').textContent).toBe('22 done, 12h 50m recorded.');
      unmount();
    }
  });

  it('keeps the words off the picture where they would cover it', async () => {
    const { MonthMoment, DayMoment } = await import('../../../src/renderer/components/DayMoments/cards');
    const month = { month: '2026-11', done: 3, focusMin: 90, bestDay: '2026-11-02', days: [{ date: '2026-11-01', done: 1, focusMin: 30 }, { date: '2026-11-02', done: 2, focusMin: 60 }] };
    const framedMonth = render(<MonthMoment month={month} layout="framed" onClose={() => {}} />);
    expect(framedMonth.container.querySelector('.dm-scene .dm-headline')).toBeNull();
    expect(framedMonth.container.querySelector('.dm-body .dm-headline')).not.toBeNull();
    framedMonth.unmount();
    const framedDay = render(<DayMoment day={day({ done: 1 })} layout="framed" onClose={() => {}} />);
    expect(framedDay.container.querySelector('.dm-scene .dm-headline')).not.toBeNull();
    framedDay.unmount();
    const painted = render(<DayMoment day={day({ done: 1 })} onClose={() => {}} />);
    expect(painted.container.querySelector('.dm-card--painted .dm-body .dm-headline')).not.toBeNull();
  });

  it('closes from the button and gives every picture its own ids', async () => {
    const { DayMoment, HabitsToast } = await import('../../../src/renderer/components/DayMoments/cards');
    let closed = 0;
    const { getByTestId, container } = render(<>
      <DayMoment day={day({ done: 2 })} onClose={() => { closed += 1; }} />
      <DayMoment day={day({ done: 3 })} onClose={() => {}} />
      <HabitsToast data={{ date: '2026-12-11', habits: [{ name: 'Run', color: '#6fd3ff', streak: 4 }] }} onClose={() => {}} />
    </>);
    const ids = [...container.querySelectorAll('[id]')].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    getByTestId('habits-done');
    container.querySelectorAll<HTMLButtonElement>('[data-testid="day-moment-close"]')[0]?.click();
    expect(closed).toBe(1);
  });
});

describe('the arts take turns', () => {
  it('gives each day the next art, the same one every time, and each week its own', async () => {
    const { pickArt, DAY_ARTS, WEEK_ARTS } = await import('../../../src/renderer/components/DayMoments/arts');
    const days = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'].map((d) => pickArt(DAY_ARTS, d)?.id);
    expect(new Set(days.slice(0, 3)).size).toBe(3);
    expect(days[3]).toBe(days[0]);
    expect(pickArt(DAY_ARTS, '2026-12-11')).toBe(pickArt(DAY_ARTS, '2026-12-11'));
    // Across a month and a year end, two days in a row never share an art.
    for (const [a, b] of [['2026-11-30', '2026-12-01'], ['2026-12-31', '2027-01-01']] as const) {
      expect(pickArt(DAY_ARTS, a)).not.toBe(pickArt(DAY_ARTS, b));
    }
    const mondays = ['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'].map((d) => pickArt(WEEK_ARTS, d, 7)?.id);
    expect(new Set(mondays.slice(0, 3)).size).toBe(3);
    expect(pickArt([], '2026-12-11')).toBeUndefined();
  });

  it('paints the card with the day\'s art when none is given', async () => {
    const { pickArt, DAY_ARTS } = await import('../../../src/renderer/components/DayMoments/arts');
    const { DayMoment } = await import('../../../src/renderer/components/DayMoments/cards');
    const d = day({ date: '2026-12-12', done: 2 });
    const { container } = render(<DayMoment day={d} onClose={() => {}} />);
    const art = pickArt(DAY_ARTS, d.date);
    expect((container.querySelector('.dm-card') as HTMLElement).style.getPropertyValue('--dm-ground')).toBe(art?.ground);
  });
});

describe('welcome back: the days away', () => {
  it('draws one moon per night away and the sun for today, none dropped, all inside the picture', async () => {
    const { awayPlan, AWAY_W } = await import('../../../src/renderer/components/DayMoments/arts');
    for (const days of [2, 3, 8, 31, 61]) {
      const { nights, r, sun } = awayPlan(days);
      expect(nights).toHaveLength(days - 1);
      for (const p of nights) {
        expect(p.x - r).toBeGreaterThan(0);
        expect(p.x + r).toBeLessThan(sun.x - 20);
      }
      // Nights never overlap, however many.
      for (let i = 1; i < nights.length; i++) expect(nights[i]!.x - nights[i - 1]!.x).toBeGreaterThan(r * 2);
      expect(sun.x).toBeLessThan(AWAY_W);
    }
    // Few nights are drawn bigger than many.
    expect(awayPlan(3).r).toBeGreaterThan(awayPlan(31).r);
  });

  it('hangs one mark per plan that waited under its night: lit once ticked, dim while open', async () => {
    const { AwaySky } = await import('../../../src/renderer/components/DayMoments/arts');
    const days = [
      { date: '2026-12-10', marks: ['open', 'done'] as const },
      { date: '2026-12-11', marks: ['off'] as const },
      { date: '2026-12-12', marks: [] },
    ].map((d) => ({ ...d, marks: [...d.marks] }));
    const { container } = render(<AwaySky days={days} />);
    expect(container.querySelectorAll('.dm-moonday')).toHaveLength(2);
    expect(container.querySelectorAll('.dm-star.is-lit')).toHaveLength(1);
    expect(container.querySelectorAll('.dm-star.is-dim')).toHaveLength(2);
    expect(container.querySelector('.dm-sun')).not.toBeNull();
    expect(container.querySelector('.dm-sky')?.getAttribute('aria-label')).toMatch(/2 nights away.*1 of 3 plans/);
  });
});
