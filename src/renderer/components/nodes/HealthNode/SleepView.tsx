// The Health window's Sleep view (health-biometrics F91). Each part answers one
// question and says the answer in its heading: how the night went, whether the
// week's nights were long enough, whether you focus more after a full night,
// and when to be asleep tonight. The cards open with the rest (SleepDetail.tsx).

import { useId, useMemo, useState } from 'react';
import { addDaysYMD, localYMD } from '../../../../shared/ymd';
import type { DaySummary } from '../../../../shared/health/engine';
import { daysAfter, ENOUGH_MIN, MIN_DAYS, MOVING_MIN, nextSleep, sleepWeek, studyNights, studySleeps, tonight, type StudyNight } from '../../../../shared/health/sleepStudy';
import { useSleep } from '../../../hooks/useSleep';
import { useBoardStore } from '../../../store/boardStore';
import { againstUsual, sleepTitle } from '../../ui/SleepCard';
import { hm, StageChart } from '../../ui/SleepGraph';
import type { Read } from '../readout';
import { firstPlanOn, plansOn } from './firstPlan';
import type { CardId, Detail } from './CardDetail';
import { HIcon, type HealthIconName } from './icons';
import { bedDetail, clock, nextSleepDetail, nightDetail, tonightDetail, weekDetail } from './SleepDetail';
import { ChartPane } from './V4Charts';

const NIGHTS = 14;
const stop = (e: { stopPropagation: () => void }): void => e.stopPropagation();
const plain = (s: string): string => s.replace(/\u00a0/g, ' ');

interface SleepCardSpec { id: CardId; color: string; icon: HealthIconName; label: string; value: string; pic: null; detail: (height: number) => Detail }

export function SleepView({ date, setDate, days, bodyRef, cardRow }: { date: string; setDate: (d: string) => void; days: readonly DaySummary[]; bodyRef: React.RefObject<HTMLDivElement>; cardRow: (cards: SleepCardSpec[]) => JSX.Element }): JSX.Element {
  const today = localYMD(new Date());
  const from = days[0]?.date ?? addDaysYMD(today, -29);
  const sleep = useSleep(from, today);
  const nights = useMemo(() => studyNights(sleep.spans), [sleep.spans]);
  const columns = useMemo(() => Array.from({ length: NIGHTS }, (_, i) => addDaysYMD(today, i - NIGHTS + 1)), [today]);
  const week = useMemo(() => sleepWeek(nights.filter((n) => n.date > addDaysYMD(today, -7))), [nights, today]);
  const two = useMemo(() => sleepWeek(nights.filter((n) => n.date > addDaysYMD(today, -NIGHTS))), [nights, today]);
  const after = useMemo(() => daysAfter(nights, days, today), [nights, days, today]);
  // Before four in the morning "tomorrow" is the morning about to come.
  const board = useBoardStore((s) => s.board);
  const morning = new Date().getHours() < 4 ? today : addDaysYMD(today, 1);
  const first = useMemo(() => firstPlanOn(board, morning), [board, morning]);
  const moving = (two?.shift ?? 0) >= MOVING_MIN;
  const usual = tonight(new Date(`${morning}T00:00:00`).getTime(), two, first?.min ?? null, sleep.usualMin);

  // Whose sleep moves around gets the next one, from the last, instead of "tonight".
  const sleeps = useMemo(() => studySleeps(sleep.spans), [sleep.spans]);
  const last = sleeps[sleeps.length - 1] ?? null;
  const now = Date.now();
  const coming = useMemo(() => (moving ? [0, 1, 2].flatMap((d) => { const day = addDaysYMD(today, d); const t0 = new Date(`${day}T00:00:00`); return plansOn(board, day).map((p) => ({ at: new Date(t0.getFullYear(), t0.getMonth(), t0.getDate(), 0, p.min).getTime(), name: p.name })); }) : []), [moving, board, today]);
  const plan = moving ? nextSleep(now, last?.end ?? null, coming.map((p) => p.at).filter((t) => t > now), sleep.usualMin) : usual;
  // Awake for longer than a day's worth already.
  const due = plan?.next === true && plan.asleepBy <= now + 60_000;
  const planBefore = plan?.next && plan.early ? coming.find((p) => p.at === plan.wakeAt + 3_600_000) ?? null : null;

  // The sleep shown above: the picked day's, else the last one before it (a
  // day can have none, when you slept from 15:00 the day before).
  const [picked, setPicked] = useState<number | null>(null);
  const at = (() => {
    const own = sleeps.findIndex((s) => s.start === picked && s.date === date);
    if (own >= 0) return own;
    const dayStart = nights.find((n) => n.date === date)?.start;
    const same = dayStart === undefined ? -1 : sleeps.findIndex((s) => s.start === dayStart);
    if (same >= 0) return same;
    for (let i = sleeps.length - 1; i >= 0; i--) if (sleeps[i]!.date <= date) return i;
    return sleeps.length ? 0 : -1;
  })();
  const night = at >= 0 ? sleeps[at]! : null;
  const go = (i: number): void => { const s = sleeps[i]; if (s) { setPicked(s.start); setDate(s.date); } };
  const latest = nights[nights.length - 1] ?? null;

  // An older sleep than the last seven days: the days around it.
  const shown = night?.date ?? date;
  const weekEnd = shown <= addDaysYMD(today, -7) ? addDaysYMD(shown, 3) : today;
  const weekOf = Array.from({ length: 7 }, (_, i) => addDaysYMD(weekEnd, i - 6));
  const naps = sleep.spans.filter((x) => x.nap && localYMD(new Date(x.start)) > addDaysYMD(today, -7));
  const morningName = morning === today ? 'Today' : 'Tomorrow';
  const none = (icon: HealthIconName, title: string, say: string): Detail => ({ icon, title, sub: 'Not known yet', body: <p className="hw-say">{say}</p> });
  const cards: SleepCardSpec[] = [
    { id: 'slnight', color: '', pic: null, icon: 'moon', label: moving ? 'Last sleep' : latest?.date === today ? 'Last night' : 'Latest night', value: latest ? plain(hm(latest.asleep)) : '–',
      detail: () => (latest ? nightDetail(latest, nights, sleep.usualMin) : none('moon', 'Last night', 'Your last night shows here after a sync.')) },
    { id: 'slweek', color: '', pic: null, icon: 'layers', label: 'A night this week', value: week ? plain(hm(week.average)) : '–',
      detail: (height) => weekDetail({ nights, naps, columns, week, after, height }) },
    { id: 'slbed', color: '', pic: null, icon: 'clock', label: 'Bedtime moves by', value: two?.shift != null ? plain(hm(two.shift)) : '–',
      detail: (height) => bedDetail({ nights, columns, two, height }) },
    { id: 'sltonight', color: '', pic: null, icon: 'target', label: moving ? 'Next sleep, about' : 'Tonight, asleep by', value: !plan ? '–' : due ? 'now' : clock(plan.asleepBy),
      detail: () => (plan?.next && last ? nextSleepDetail(plan, last, planBefore) : plan ? tonightDetail(plan, first, morningName) : none('target', 'Tonight', 'After a few nights this says when to be asleep for what you have planned.')) },
  ];

  if (!sleep.ready) return <div className="hw-body" ref={bodyRef} data-testid="health-sleep" aria-busy />;
  if (!sleep.any) {
    return <div className="hw-body hw-v-off" ref={bodyRef} data-testid="health-sleep"><p className="hw-empty">No nights yet. Wear your watch to bed, let the phone sync in the morning, and the night shows here.</p></div>;
  }
  return (
    <div key="sleep" className="hw-body hw-v-sleep kw-pad kw-sec" ref={bodyRef} data-testid="health-sleep">
      {cardRow(cards)}

      <div className="hw-pan hw-chartpan hw-p-night">
        <div className="hw-ph">
          <span className="hw-sl-turn">
            <button type="button" className="nodrag" data-testid="health-sleep-prev" aria-label="The sleep before" title="The sleep before" disabled={at <= 0} onClick={(e) => { stop(e); go(at - 1); }} onMouseDown={stop}><Turn back /></button>
            <button type="button" className="nodrag" data-testid="health-sleep-next" aria-label="The sleep after" title="The sleep after" disabled={at < 0 || at >= sleeps.length - 1} onClick={(e) => { stop(e); go(at + 1); }} onMouseDown={stop}><Turn /></button>
            <b data-testid="health-sleep-title">{!night ? 'No sleep recorded' : at === sleeps.length - 1 && moving ? `Last sleep, ${new Date(night.start).toLocaleDateString('en-GB', { weekday: 'long' })}` : sleepTitle(night.span)}</b>
          </span>
          {night && <span>{clock(night.start)} to {clock(night.end)}, {hm(night.asleep)}{againstUsual(night.asleep, sleep.usualMin) ? `, ${againstUsual(night.asleep, sleep.usualMin)}` : ''}</span>}
        </div>
        {night?.span.stages ? <StageChart seq={night.span.stages} start={night.start} />
          : <p className="hw-empty">{night ? `${clock(night.start)} to ${clock(night.end)}. Your watch has no stages for this night.` : 'Pick another night below.'}</p>}
      </div>

      <ChartPane className="hw-p-nights" title={<b>{week ? `${week.enough} of ${week.nights} night${week.nights === 1 ? '' : 's'} reached 7 hours` : 'No nights this week'}</b>} aside={<span className="hw-sl-hint">Pick a night to see it above</span>}>
        {(read) => <WeekChart columns={weekOf} nights={nights} picked={night?.date ?? date} onPick={(d) => { setPicked(null); setDate(d); }} onRead={read} />}
      </ChartPane>

      <div className="hw-pan hw-p-after" data-testid="health-sleep-after">
        <div className="hw-ph"><b>Sleep and focus</b></div>
        {after.known ? <Gain after={after} /> : <p className="hw-empty">This will compare your focus after full nights and after short ones. It needs {MIN_DAYS} working days of each; so far {after.enough.days} and {after.short.days}.</p>}
      </div>

      <div className="hw-pan hw-p-tonight" data-testid="health-sleep-tonight">
        <div className="hw-ph"><b>{moving ? 'Next sleep' : 'Tonight'}</b><span className="hw-sl-hint">A suggestion</span></div>
        {plan ? <>
          <div className="hw-sl-tonight">
            <BedDial from={plan.asleepBy} min={plan.needMin} />
            <dl>
              <div><dt><HIcon name="moon" size={15} />{!plan.next ? 'Asleep by' : due ? 'Ready for sleep' : plan.early ? `Asleep by, ${dayName(plan.asleepBy)}` : `Tired from, ${dayName(plan.asleepBy)}`}</dt><dd>{due ? 'now' : clock(plan.asleepBy)}</dd></div>
              <div><dt><HIcon name="sun" size={15} />{plan.next ? `Up, ${plan.early ? `before ${planBefore?.name || 'your plan'}` : dayName(plan.wakeAt)}` : plan.early ? 'Up, before your first plan' : 'Up, as usual'}</dt><dd>{clock(plan.wakeAt)}</dd></div>
            </dl>
          </div>
        </> : <p className="hw-empty">{moving ? 'Your sleep moves around, so this goes by your last one. It shows again once your watch has synced it.' : 'After a few nights this says when to be asleep for what you have planned.'}</p>}
      </div>
    </div>
  );
}

const dayName = (ms: number): string => { const d = localYMD(new Date(ms)); const t = localYMD(new Date()); return d === t ? 'today' : d === addDaysYMD(t, 1) ? 'tomorrow' : new Date(ms).toLocaleDateString('en-GB', { weekday: 'long' }); };
const Turn = ({ back = false }: { back?: boolean }): JSX.Element => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={back ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg>;

/** The week as hours asleep: one column a night with its time in it, against seven hours. */
function WeekChart({ columns, nights, picked, onPick, onRead }: { columns: string[]; nights: readonly StudyNight[]; picked: string; onPick: (d: string) => void; onRead: Read }): JSX.Element {
  const byDay = new Map(nights.map((n) => [n.date, n]));
  const most = Math.max(ENOUGH_MIN + 60, ...columns.map((c) => byDay.get(c)?.asleep ?? 0));
  return (
    <div className="hw-sl" onPointerLeave={() => onRead(null)}>
      <div className="hw-sl-grid">
        {columns.map((c) => {
          const n = byDay.get(c);
          const d = new Date(`${c}T12:00:00`);
          const say = () => onRead({ head: d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }), parts: [{ text: n ? `${clock(n.start)} to ${clock(n.end)}` : 'no night', kind: 'name' }] });
          return (
            <button key={c} type="button" className="hw-sl-day nodrag" aria-pressed={picked === c} data-testid={`health-night-${c}`}
              aria-label={`${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}: ${n ? `slept ${plain(hm(n.asleep))}` : 'no night'}`}
              onClick={(e) => { stop(e); onPick(c); }} onMouseDown={stop} onPointerEnter={say} onFocus={say}>
              <span className="hw-sl-night">{n ? <i data-enough={n.asleep >= ENOUGH_MIN || undefined} style={{ height: `${(n.asleep / most) * 100}%` }}><b>{Math.floor(n.asleep / 60)}h{String(n.asleep % 60).padStart(2, '0')}</b></i> : <small>no night</small>}</span>
              <span className="hw-sl-date">{d.toLocaleDateString('en-GB', { weekday: 'short' })} {d.getDate()}</span>
            </button>
          );
        })}
        <div className="hw-sl-goal" aria-hidden><i style={{ bottom: `${(ENOUGH_MIN / most) * 100}%` }}><span>7 h</span></i></div>
      </div>
    </div>
  );
}

/**
 * What a full night is worth: the focus of a day after a short night as one
 * bar, and on its end what the other days have more. Under ten minutes or a
 * tenth it is no difference.
 */
function Gain({ after }: { after: ReturnType<typeof daysAfter> }): JSX.Element {
  const full = after.enough.focusMin;
  const short = after.short.focusMin;
  const d = full - short;
  const same = Math.abs(d) < Math.max(10, Math.max(full, short) * 0.1);
  const most = Math.max(full, short, 1);
  const ends: Array<[number, string]> = [[short, 'after a short night'], [full, 'after a full night']];
  if (d < 0) ends.reverse();
  return (
    <div className="hw-sl-gain">
      <p><b>{same ? 'The same' : `${d > 0 ? '+' : '\u2212'}${hm(Math.abs(d))}`}</b><span>{same ? 'focus a day, after full and after short nights' : 'focus a day, after 7 hours of sleep or more'}</span></p>
      <div className="hw-sl-gainbar" aria-hidden><i style={{ width: `${(Math.min(full, short) / most) * 100}%` }} />{d !== 0 && <i data-extra />}</div>
      <div className="hw-sl-gainends">{ends.map(([min, say]) => <span key={say}><b>{hm(min)}</b>{say}</span>)}</div>
    </div>
  );
}

/** The night ahead on a clock's face, as the Clock shows the one behind you: from asleep to up, the length in the middle. */
function BedDial({ from, min }: { from: number; min: number }): JSX.Element {
  const id = useId().replace(/:/g, '');
  const d = new Date(from);
  const h0 = (d.getHours() % 12) + d.getMinutes() / 60;
  const at = (h: number, r: number): [number, number] => { const a = (h / 12) * Math.PI * 2 - Math.PI / 2; return [60 + r * Math.cos(a), 60 + r * Math.sin(a)]; };
  const R = 49;
  const a = at(h0, R);
  const b = at(h0 + min / 60, R);
  return (
    <svg className="hw-sl-dial" viewBox="0 0 120 120" role="img" aria-label={`${hm(min)} of sleep, from ${clock(from)} to ${clock(from + min * 60_000)}`}>
      <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]}><stop offset="0" style={{ stopColor: 'var(--stage-deep)' }} /><stop offset="1" style={{ stopColor: 'var(--stage-light)' }} /></linearGradient></defs>
      <circle cx="60" cy="60" r={R} className="hw-sl-dialtrack" />
      {Array.from({ length: 12 }, (_, h) => { const p = at(h, h % 3 ? 36.5 : 35.5); const q = at(h, 39); return <line key={h} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} className={h % 3 ? 'hw-sl-dialtick' : 'hw-sl-dialtick is-quarter'} />; })}
      <path d={`M${a[0]} ${a[1]}A${R} ${R} 0 ${min > 360 ? 1 : 0} 1 ${b[0]} ${b[1]}`} stroke={`url(#${id})`} className="hw-sl-dialarc" />
      <path transform={`translate(${a[0] - 5.4} ${a[1] - 5.4}) scale(0.45)`} d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="#fff" />
      <circle cx={b[0]} cy={b[1]} r="3.4" fill="#fff" />
      <text x="60" y="60.5">{Math.floor(min / 60)}h{min % 60 ? String(min % 60).padStart(2, '0') : ''}</text>
      <text x="60" y="74" className="hw-sl-dialsub">of sleep</text>
    </svg>
  );
}
