// DEV-ONLY: every day-moment popup and every art side by side
// (`?solo=moments`), at true size, with sample numbers, so the owner can pick.
import { useEffect, useState, type ReactNode } from 'react';
import type { DaySummary, WeekSummary } from '../store/dayRecap';
import { DayMoment, HabitsToast, MonthMoment, MorningToast, WeekMoment } from '../components/DayMoments/cards';
import { DAY_ARTS, MORNING_ARTS, WEEK_ARTS, type HabitsDone, type MonthSummary } from '../components/DayMoments/arts';
import { seeded } from '../components/DayMoments/scenes';
import { MilestoneNotice } from '../components/Launch/MilestoneNotice';
import { useLaunchStore } from '../launch/launchStore';

const DAY: DaySummary = { date: '2026-12-11', done: 7, planned: 8, plannedDone: 6, plannedMin: 400, focusMin: 340, topStreak: { label: 'Reading', streak: 12 } };

const WEEK_DATES = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
const WEEK: WeekSummary = {
  start: '2026-11-30', end: '2026-12-06', done: 22, focusMin: 770, bestDay: '2026-12-03',
  days: WEEK_DATES.map((date, i) => ({ date, done: [3, 5, 2, 7, 4, 0, 1][i] ?? 0, focusMin: [95, 170, 60, 260, 140, 0, 45][i] ?? 0 })),
};

function sampleMonth(): MonthSummary {
  const rnd = seeded('gallery-month');
  const days = Array.from({ length: 30 }, (_, i) => {
    const date = `2026-11-${String(i + 1).padStart(2, '0')}`;
    const off = rnd() < 0.18;
    return { date, done: off ? 0 : Math.round(rnd() * 6), focusMin: off ? 0 : Math.round(20 + rnd() * 240) };
  });
  const best = days.reduce((b, d) => (d.focusMin > b.focusMin ? d : b));
  return {
    month: '2026-11', days, bestDay: best.date,
    done: days.reduce((s, d) => s + d.done, 0), focusMin: days.reduce((s, d) => s + d.focusMin, 0),
  };
}
const MONTH = sampleMonth();

const HABITS: HabitsDone = {
  date: '2026-12-11',
  habits: [
    { name: 'Reading', color: '#ff7aa2', streak: 12 },
    { name: 'Run', color: '#6fd3ff', streak: 4 },
    { name: 'Water', color: '#8be0a4', streak: 9 },
    { name: 'Stretch', color: '#ffb347', streak: 2 },
    { name: 'Journal', color: '#b48cff', streak: 6 },
  ],
};

const noop = () => {};

function Item({ name, note, children, slot }: { name: string; note?: string; children: ReactNode; slot?: { w: number; h: number } }) {
  return (
    <figure className="dmg-item">
      <figcaption><b>{name}</b>{note && <span>{note}</span>}</figcaption>
      {slot ? <div className="dmg-slot" style={{ width: slot.w, height: slot.h }}>{children}</div> : children}
    </figure>
  );
}

export function MomentsGallery() {
  const [run, setRun] = useState(0);
  useEffect(() => {
    const log = Array.from({ length: 21 }, (_, i) => `2026-12-${String(11 - (i % 11)).padStart(2, '0')}`);
    useLaunchStore.setState({ milestone: { id: 'gallery-streak', kind: 'streak', value: 21, habit: 'Reading', best: true, log, total: 64 } });
    document.getElementById('boot-splash')?.remove();
  }, []);
  return (
    <div className="dmg" key={run}>
      <style>{CSS}</style>
      <header className="dmg-head">
        <div>
          <h1>Day moments</h1>
          <p>Every popup, every art. Same numbers in each, so only the picture changes. In the app the arts take turns: a new one each day, and each Monday for the week.</p>
        </div>
        <button type="button" className="ln-btn ln-btn--sm ln-btn--primary" onClick={() => setRun((n) => n + 1)}>Play the entrances again</button>
      </header>

      <section>
        <h2>End of day</h2>
        <p className="dmg-sub">Painted layout. Each task is a star, a lantern or a window; the lit ones are done. The moon fills with the time you recorded.</p>
        <div className="dmg-row">
          {DAY_ARTS.map((a) => <Item key={a.id} name={a.name}><DayMoment day={DAY} art={a} onClose={noop} /></Item>)}
        </div>
      </section>

      <section>
        <h2>End of day, other days</h2>
        <p className="dmg-sub">The same arts on a quiet day, a full day and a long list.</p>
        <div className="dmg-row">
          <Item name="Night sky" note="nothing done"><DayMoment day={{ ...DAY, date: '2026-12-10', done: 0, planned: 0, plannedDone: 0, plannedMin: 0, focusMin: 0, topStreak: null }} art={DAY_ARTS[0]} onClose={noop} /></Item>
          <Item name="Lantern lake" note="everything done"><DayMoment day={{ ...DAY, done: 8, plannedDone: 8, focusMin: 430 }} art={DAY_ARTS[1]} onClose={noop} /></Item>
          <Item name="City windows" note="22 tasks"><DayMoment day={{ ...DAY, date: '2026-12-09', done: 14, planned: 22, plannedDone: 13, plannedMin: 480, focusMin: 300, topStreak: null }} art={DAY_ARTS[2]} onClose={noop} /></Item>
        </div>
      </section>

      <section>
        <h2>Monday look-back</h2>
        <p className="dmg-sub">Last week: one peak, tower or plant per day, as tall as the time recorded. Towers light a window for each task done; flowers grow bigger with more done.</p>
        <div className="dmg-row">
          {WEEK_ARTS.map((a) => <Item key={a.id} name={a.name}><WeekMoment week={WEEK} art={a} onClose={noop} /></Item>)}
        </div>
      </section>

      <section>
        <h2>New: the month</h2>
        <p className="dmg-sub">First open of a month. One moon per day of last month, fuller on days with more time; the fullest moon is gold.</p>
        <div className="dmg-row">
          <Item name="Moons" note="painted"><MonthMoment month={MONTH} onClose={noop} /></Item>
          <Item name="Moons" note="framed"><MonthMoment month={MONTH} layout="framed" onClose={noop} /></Item>
        </div>
      </section>

      <section>
        <h2>The other layout</h2>
        <p className="dmg-sub">Framed: the picture on top with the words set into it, the numbers on the app&apos;s paper. Follows the theme.</p>
        <div className="dmg-row">
          <Item name="Night sky" note="framed"><DayMoment day={DAY} art={DAY_ARTS[0]} layout="framed" onClose={noop} /></Item>
          <Item name="Skyline" note="framed"><WeekMoment week={WEEK} art={WEEK_ARTS[1]} layout="framed" onClose={noop} /></Item>
        </div>
      </section>

      <section>
        <h2>Small popups</h2>
        <p className="dmg-sub">The morning line in two skies, the new card for every habit done, and the milestone.</p>
        <div className="dmg-row">
          {MORNING_ARTS.map((a) => (
            <Item key={a.id} name={`Morning, ${a.name.toLowerCase()}`} slot={{ w: 440, h: 132 }}>
              <MorningToast line="Yesterday: 4 done, 3h 10m recorded." art={a.id} onClose={noop} />
            </Item>
          ))}
          <Item name="New: every habit done" slot={{ w: 420, h: 220 }}><HabitsToast data={HABITS} onClose={noop} /></Item>
          <Item name="Milestone" slot={{ w: 420, h: 200 }}><MilestoneNotice /></Item>
        </div>
      </section>
    </div>
  );
}

const CSS = `
.dmg { position: fixed; inset: 0; overflow: auto; padding: 40px 48px 80px; color: var(--ink); font-family: var(--font-sans);
  background: radial-gradient(900px 500px at 10% 0%, #241a4a 0%, transparent 60%), radial-gradient(800px 600px at 100% 30%, #3a1f3a 0%, transparent 60%), #0e0c14; }
.dmg-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; margin-bottom: 24px; }
.dmg-head h1 { margin: 0 0 4px; font-size: 28px; line-height: 34px; color: #fff; }
.dmg-head p, .dmg-sub { margin: 0; max-width: 72ch; font-size: 13px; line-height: 20px; color: rgba(236, 230, 255, .62); }
.dmg section { margin-top: 40px; }
.dmg h2 { margin: 0 0 4px; font-size: 17px; line-height: 24px; color: #fff; }
.dmg-row { display: flex; flex-wrap: wrap; gap: 28px; align-items: flex-start; margin-top: 18px; }
.dmg-item { margin: 0; display: flex; flex-direction: column; gap: 10px; }
.dmg-item figcaption { display: flex; gap: 8px; align-items: baseline; font-size: 12.5px; color: rgba(236, 230, 255, .85); }
.dmg-item figcaption span { color: rgba(236, 230, 255, .5); }
.dmg-item .ln-dialog.dm-card { max-height: none; }
.dmg-slot { position: relative; transform: translateZ(0); border-radius: 14px; background: rgba(255, 255, 255, .03); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .05); }
@media (max-width: 600px) { .dmg { padding: 24px 12px 60px; } .dmg-slot { width: 100% !important; } }
`;
