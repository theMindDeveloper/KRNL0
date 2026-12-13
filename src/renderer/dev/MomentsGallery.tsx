// DEV-ONLY: every day-moment popup and every art side by side
// (`?solo=moments`), at true size, with sample numbers, so the owner can pick.
import { useEffect, useState, type ReactNode } from 'react';
import type { DaySummary, WeekSummary } from '../store/dayRecap';
import { DayMoment, HabitsToast, MonthMoment, MorningToast, SkyNotice, WeekMoment } from '../components/DayMoments/cards';
import { FeedbackDialog } from '../components/Launch/FeedbackDialog';
import { ShareDialog } from '../components/Launch/ShareDialog';
import { DAY_ARTS, MORNING_ARTS, WEEK_ARTS, type HabitsDone, type MonthSummary } from '../components/DayMoments/arts';
import { seeded } from '../components/DayMoments/scenes';
import { MilestoneNotice } from '../components/Launch/MilestoneNotice';
import { WelcomeBack, WelcomeCard } from '../components/Launch/WelcomeBack';
import { openFeedback, todayYMD, useLaunchStore } from '../launch/launchStore';
import type { Catchup, HabitCatchup, SlippedTask } from '../launch/catchup';
import { useBoardStore } from '../store/boardStore';
import type { Board } from '../../shared/types';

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

// ─── Welcome back samples: real task nodes, so the checklist finds them ──────

const ymdAgo = (n: number): string => { const d = new Date(); d.setDate(d.getDate() - n); return todayYMD(d); };
const AWAY_TASKS: Array<{ id: string; text: string; ago: number; time: string; tag?: string; done?: boolean }> = [
  { id: 'wb1', text: 'Outline chapter 3 of the thesis', ago: 29, time: '09:00', tag: 'Thesis' },
  { id: 'wb2', text: 'Reply to Lena about the lab slot', ago: 27, time: '14:30' },
  { id: 'wb3', text: 'Read Kahneman, chapters 4 and 5', ago: 22, time: '19:00', tag: 'Reading', done: true },
  { id: 'wb4', text: 'Statistics problem set 6', ago: 15, time: '10:00', tag: 'Uni' },
  { id: 'wb5', text: 'Gym: legs', ago: 15, time: '18:00', tag: 'Health' },
  { id: 'wb6', text: 'Draft the methods section, first pass', ago: 9, time: '09:30', tag: 'Thesis' },
  { id: 'wb7', text: 'Book the train to Hamburg', ago: 4, time: '12:00' },
  { id: 'wb8', text: 'Clean up the reference list and check every DOI', ago: 2, time: '16:00', tag: 'Thesis' },
  { id: 'wb9', text: 'Call home', ago: 1, time: '20:00', done: true },
];
const awayBoard = (): Board => ({
  nodes: [
    // The Todo list the tasks belong to, so each row also offers Won't do.
    { id: 'wb-todo', kind: 'todo', isMother: true, position: { x: 0, y: 0 }, config: {}, state: { items: AWAY_TASKS.map((t) => ({
      id: `it-${t.id}`, text: t.text, done: t.done === true, createdAt: `${ymdAgo(40)}T08:00:00.000Z`, completedAt: null, taskNodeId: t.id, scheduledFor: `${ymdAgo(t.ago)}T${t.time}`,
    })) } },
    ...AWAY_TASKS.map((t) => ({
      id: t.id, kind: 'todo.task', isMother: false, position: { x: 0, y: 0 }, config: {},
      state: { text: t.text, done: t.done === true, scheduledFor: `${ymdAgo(t.ago)}T${t.time}`, plannedMin: 45, parentTodoId: 'wb-todo', parentTaskId: null, todoItemId: `it-${t.id}`,
        ...(t.tag ? { tag: t.tag } : {}), ...(t.done ? { completedAt: `${ymdAgo(t.ago)}T${t.time}:00` } : {}) },
    })),
  ],
  edges: [],
} as unknown as Board);
const slipped = (ids: string[]): SlippedTask[] => AWAY_TASKS.filter((t) => ids.includes(t.id)).map((t) => ({
  id: t.id, text: t.text, wasDay: ymdAgo(t.ago), time: t.time, followers: [], ...(t.tag ? { tag: t.tag } : {}),
}));
const habit = (id: string, name: string, color: string, current: number, best: number, logAgo: number[]): HabitCatchup =>
  ({ id, name, color, current, best, broken: current === 0, log: logAgo.map(ymdAgo) });
const HABITS_AWAY = [
  habit('h1', 'Read 20 pages', 'plum', 0, 12, [3, 4, 5]),
  habit('h2', 'Morning run', 'teal', 4, 9, [0, 1, 2, 3]),
  habit('h3', 'No phone after 22:00', 'amber', 0, 6, [5, 6]),
];
const catchup = (ids: string[], habits: HabitCatchup[], due = false): Catchup => ({
  today: todayYMD(), tasks: slipped(ids), habits,
  ...(due ? { due: [{ id: 'd1', text: 'Hand in the ethics form', dueOn: ymdAgo(1), overdue: true }] } : {}),
} as Catchup);
const WELCOMES = [
  { name: 'Nothing open', note: '2 days away', w: { catchup: catchup([], HABITS_AWAY.slice(0, 2)), awayMs: 2 * 86_400_000 } },
  { name: 'One open', note: '2 days away', w: { catchup: catchup(['wb8'], HABITS_AWAY.slice(1, 2)), awayMs: 2 * 86_400_000 } },
  { name: 'Many', note: '30 days away, two ticked', w: { catchup: catchup(AWAY_TASKS.map((t) => t.id), HABITS_AWAY, true), awayMs: 30 * 86_400_000 } },
];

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
    useBoardStore.setState({ board: awayBoard() });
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
        <h2>Welcome back</h2>
        <p className="dmg-sub">Framed: one moon per night away, today the sun; under each night the plans that waited, lit once ticked. Next to the framed day card for comparison.</p>
        <div className="dmg-row">
          {WELCOMES.map((x) => <Item key={x.name} name={x.name} note={x.note}><WelcomeCard welcome={x.w} onClose={noop} /></Item>)}
          <Item name="Night sky" note="framed, for comparison"><DayMoment day={DAY} art={DAY_ARTS[0]} layout="framed" onClose={noop} /></Item>
        </div>
        <button type="button" className="ln-btn ln-btn--sm ln-btn--line" style={{ marginTop: 16 }} data-testid="dmg-open-welcome"
          onClick={() => useLaunchStore.setState({ welcome: WELCOMES[2]!.w })}>Open it as the real dialog</button>
        <WelcomeBack />
      </section>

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
          <Item name="Update ready" slot={{ w: 420, h: 170 }}>
            <SkyNotice sky="risen" title="KRNL0 0.21.0 is ready" sub="Installs when you quit, or restart now. Takes about 10 seconds." onClose={noop}
              actions={<><button type="button" className="ln-btn ln-btn--sm ln-btn--line">Later</button><button type="button" className="ln-btn ln-btn--sm ln-btn--primary">Restart now</button></>} />
          </Item>
          <Item name="Patch installed" slot={{ w: 420, h: 170 }}>
            <SkyNotice sky="dawn" title="Updated to 0.20.3" sub="Fixes and polish." onClose={noop} actions={<button type="button" className="ln-btn ln-btn--sm ln-btn--line">What changed</button>} />
          </Item>
          <Item name="Couldn't check" slot={{ w: 420, h: 170 }}>
            <SkyNotice sky="night" title="Couldn't reach GitHub" sub="Trying again in 4 h. Network error." onClose={noop} actions={<button type="button" className="ln-btn ln-btn--sm ln-btn--line">Retry</button>} />
          </Item>
        </div>
        <button type="button" className="ln-btn ln-btn--sm ln-btn--line" style={{ marginTop: 16 }} data-testid="dmg-open-feedback" onClick={() => openFeedback('idea', '')}>Open Send feedback</button>
        <FeedbackDialog />
        <ShareDialog />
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
.dmg > section { margin-top: 40px; }
.dmg > section > h2 { margin: 0 0 4px; font-size: 17px; line-height: 24px; color: #fff; }
.dmg-row { display: flex; flex-wrap: wrap; gap: 28px; align-items: flex-start; margin-top: 18px; }
.dmg-item { margin: 0; display: flex; flex-direction: column; gap: 10px; }
.dmg-item figcaption { display: flex; gap: 8px; align-items: baseline; font-size: 12.5px; color: rgba(236, 230, 255, .85); }
.dmg-item figcaption span { color: rgba(236, 230, 255, .5); }
.dmg-item .ln-dialog.dm-card { max-height: none; }
.dmg-slot { position: relative; transform: translateZ(0); border-radius: 14px; background: rgba(255, 255, 255, .03); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .05); }
@media (max-width: 600px) { .dmg { padding: 24px 12px 60px; } .dmg-slot { width: 100% !important; } }
`;
