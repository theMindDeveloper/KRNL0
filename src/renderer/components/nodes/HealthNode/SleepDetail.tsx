// What the Sleep view's cards open (health-biometrics F91): each is the card's
// number explained, drawn in ink on the card's own colour like every other
// Health card. Planning help, never a verdict.

import { decodeStages, stageMinutes, STAGE_NAME, type SleepStage } from '../../../../shared/health/stages';
import { effortOf } from '../../../../shared/health/meaning';
import { ENOUGH_MIN, sleepWeek, type AfterGroup, type SleepWeek, type StudyNight, type TonightPlan } from '../../../../shared/health/sleepStudy';
import type { SleepSpan } from '../../../../shared/health/sleepSpans';
import { useElementSize } from '../../../analytics/useElementSize';
import { againstUsual, sleepTitle } from '../../ui/SleepCard';
import { hm } from '../../ui/SleepGraph';
import { Blk, Rows, type Detail } from './CardDetail';
import { InkColumns } from './V4Charts';

export const clock = (ms: number): string => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/** Minutes after noon as a clock time. */
export const ofNoon = (m: number): string => { const t = Math.round(m + 720) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const weekday = (ymd: string): string => new Date(`${ymd}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short' });
/** A chart's height in a card this tall. */
const tall = (height: number, share: number): number => Math.round(Math.min(320, Math.max(92, height * share)));
const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

export function nightDetail(n: StudyNight, before: readonly StudyNight[], usualMin: number | null | undefined): Detail {
  const spans = decodeStages(n.span.stages);
  const min = stageMinutes(spans);
  const others = before.filter((o) => o.date < n.date && o.span.stages).slice(-30).map((o) => stageMinutes(decodeStages(o.span.stages)));
  const usual = (s: SleepStage): string => (others.length >= 5 ? `, usually ${hm(others.reduce((a, o) => a + o[s], 0) / others.length)}` : '');
  // Falling asleep and lying awake before getting up are not waking up.
  const woke = spans.filter((s, i) => s.stage === 'a' && i > 0 && i < spans.length - 1).length;
  const than = againstUsual(n.asleep, usualMin);
  return {
    icon: 'moon', title: sleepTitle(n.span), sub: `${clock(n.start)} to ${clock(n.end)}`,
    body: <>
      <div className="hw-big">{hm(n.asleep)} {than ? <span>{than}</span> : null}</div>
      {spans.length > 0 && <Blk icon="layers" title="Time in each stage"><Rows rows={(['d', 'r', 'l', 'a'] as const).map((s) => [`${STAGE_NAME[s]}${usual(s)}`, min[s], hm(min[s])])} scale={Math.max(min.d, min.r, min.l, min.a, 1)} /></Blk>}
      <div className="hw-facts2 hw-p2"><span>Asleep at<b>{clock(n.start)}</b></span><span>Up at<b>{clock(n.end)}</b></span>{spans.length > 0 && <span>Woke up<b>{woke === 0 ? 'never' : woke === 1 ? 'once' : `${woke} times`}</b></span>}</div>
      {spans.length > 0 && <p className="hw-say">Deep sleep comes mostly early in the night and REM towards the morning, so getting up early costs REM first.</p>}
      <p className="hw-say hw-p2">{spans.length ? 'A watch estimates the stages. Compare weeks with them, not single nights.' : 'Your watch has no stages for this night.'}</p>
    </>,
  };
}

export function weekDetail({ nights, naps, columns, week, after, height }: { nights: readonly StudyNight[]; naps: readonly SleepSpan[]; columns: readonly string[]; week: SleepWeek | null; after: { enough: AfterGroup; short: AfterGroup; known: boolean }; height: number }): Detail {
  const byDay = new Map(nights.map((n) => [n.date, n.asleep]));
  const last = columns.slice(-7);
  const under = last.reduce((a, c) => a + Math.max(0, ENOUGH_MIN - (byDay.get(c) ?? ENOUGH_MIN)), 0);
  const napMin = naps.reduce((a, s) => a + s.minutesAsleep, 0);
  const most = Math.max(after.enough.focusMin, after.short.focusMin, 1);
  const words = (g: AfterGroup): string => `${hm(g.focusMin)}${g.load !== null ? `, ${effortOf(g.load)} effort` : ''}`;
  return {
    icon: 'layers', title: 'How long you sleep', sub: week ? `${hm(week.average)} a night over the last 7 days` : 'No nights this week',
    body: <>
      <Blk icon="moon" title="Hours asleep, the last two weeks"><InkColumns vals={columns.map((c) => { const v = byDay.get(c); return v === undefined ? null : v / 60; })} height={tall(height, 0.32)} line={ENOUGH_MIN / 60} lineLabel="7 h" labels={columns.map((c) => weekday(c).slice(0, 2))} max={10} /></Blk>
      {week && <p className="hw-say"><b>{week.enough} of {count(week.nights, 'night')} reached 7 hours.</b> {under >= 10 ? `The shorter ones were ${hm(under)} under it in all.` : ''} {naps.length ? `You also napped ${naps.length === 1 ? 'once' : `${naps.length} times`}, ${hm(napMin)}.` : ''}</p>}
      {after.known && <Blk icon="target" title="Focus the day after" p2><Rows rows={[['After 7 h or more', after.enough.focusMin, words(after.enough)], ['After less than 7 h', after.short.focusMin, words(after.short)]]} scale={most} /></Blk>}
      <p className="hw-say hw-p3">How you sleep over a week matters more for learning than any one night.</p>
    </>,
  };
}

export function bedDetail({ nights, columns, two, height }: { nights: readonly StudyNight[]; columns: readonly string[]; two: SleepWeek | null; height: number }): Detail {
  const shown = columns.map((c) => nights.find((n) => n.date === c) ?? null);
  const have = shown.filter((n): n is StudyNight => !!n);
  const beds = have.map((n) => n.bed);
  // A night is filed on its morning: Saturday's and Sunday's began on a free evening.
  const free = (n: StudyNight): boolean => [0, 6].includes(new Date(`${n.date}T12:00:00`).getDay());
  const off = sleepWeek(have.filter(free));
  const work = sleepWeek(have.filter((n) => !free(n)));
  return {
    icon: 'clock', title: 'When you go to sleep', sub: two ? `Usually at ${ofNoon(two.bed)}, up at ${ofNoon(two.wake)}` : 'Needs a few nights',
    body: <>
      {have.length > 0 && <Blk icon="moon" title="From asleep to awake, the last two weeks"><InkNights nights={shown} labels={columns.map((c) => weekday(c).slice(0, 2))} usual={two} height={tall(height, 0.38)} /></Blk>}
      {two?.shift != null && <p className="hw-say"><b>On average you fall asleep {hm(two.shift)} away from your usual time.</b> The earliest was {ofNoon(Math.min(...beds))}, the latest {ofNoon(Math.max(...beds))}. Steady times go with better results in studies of students.</p>}
      {off && work && off.nights >= 2 && work.nights >= 2 && <Blk icon="layers" title="Weeknights and weekends" p2>
        <div className="hw-facts2"><span>Sunday to Thursday<b>{ofNoon(work.bed)} to {ofNoon(work.wake)}</b></span><span>Friday and Saturday<b>{ofNoon(off.bed)} to {ofNoon(off.wake)}</b></span></div>
      </Blk>}
    </>,
  };
}

const dayClock = (ms: number): string => `${new Date(ms).toLocaleDateString('en-GB', { weekday: 'short' })} ${clock(ms)}`;

/** The next sleep of someone whose sleep moves around. */
export function nextSleepDetail(plan: TonightPlan, last: StudyNight, before: { at: number; name: string } | null): Detail {
  return {
    icon: 'target', title: 'Next sleep', sub: `${hm(plan.needMin)}, up ${dayClock(plan.wakeAt)}`,
    body: <>
      <div className="hw-big">{plan.early ? 'Asleep by' : 'Tired from about'} {dayClock(plan.asleepBy)}</div>
      <p className="hw-say"><b>You last woke up {dayClock(last.end)}.</b> {plan.early && before ? `${before.name || 'Your next plan'} is at ${dayClock(before.at)}, so this has you up an hour before it.` : 'A body is ready to sleep again after about 16 hours awake.'}</p>
      <p className="hw-say hw-p2">Your bedtimes move around, so this goes by your last sleep and not by a usual night. It is an estimate.</p>
    </>,
  };
}

export function tonightDetail(plan: TonightPlan, first: { min: number; name: string | null } | null, morning: string): Detail {
  const at = [-30, 0, 30, 60].map((d) => ({ when: plan.asleepBy + d * 60_000, min: plan.needMin - d }));
  return {
    icon: 'target', title: 'Tonight', sub: `For ${hm(plan.needMin)} before ${clock(plan.wakeAt)}`,
    body: <>
      <div className="hw-big">Asleep by {clock(plan.asleepBy)}</div>
      <Blk icon="moon" title="How much you get (the mark is 7 hours)"><Rows rows={at.map((a) => [`Asleep at ${clock(a.when)}`, a.min, hm(a.min)])} scale={Math.max(...at.map((a) => a.min))} mark={ENOUGH_MIN} /></Blk>
      <p className="hw-say"><b>{plan.early ? `Up at ${clock(plan.wakeAt)}, an hour before your first plan.` : `Up at ${clock(plan.wakeAt)}, your usual time.`}</b> {first ? `${morning} starts at ${String(Math.floor(first.min / 60)).padStart(2, '0')}:${String(first.min % 60).padStart(2, '0')}${first.name ? ` with ${first.name}` : ''}.` : `Nothing is planned for ${morning.toLowerCase()} yet.`}</p>
      <p className="hw-say hw-p2">Falling asleep takes most people 10 to 20 minutes, so be in bed by {clock(plan.asleepBy - 20 * 60_000)}.</p>
    </>,
  };
}

/** Each night from asleep to awake, the evening at the top, with the usual bedtime as a line. */
function InkNights({ nights, labels, usual, height }: { nights: Array<StudyNight | null>; labels: string[]; usual: SleepWeek | null; height: number }): JSX.Element {
  const [ref, { width: W }] = useElementSize<HTMLDivElement>();
  const have = nights.filter((n): n is StudyNight => !!n);
  const lo = Math.floor((Math.min(...have.map((n) => n.bed)) - 10) / 60) * 60;
  const hi = Math.ceil((Math.max(...have.map((n) => n.wake)) + 10) / 60) * 60;
  const L = 40, B = 18, T = 8;
  const y = (m: number): number => T + ((m - lo) / (hi - lo)) * (height - T - B);
  const bw = (W - L) / Math.max(1, nights.length);
  const hours: number[] = [];
  for (let m = Math.ceil(lo / 120) * 120; m <= hi; m += 120) hours.push(m);
  return (
    <div ref={ref} style={{ height }}>
      {W > 0 && (
        <svg width={W} height={height} className="hw-ink" aria-hidden>
          {hours.map((m) => <g key={m}><line x1={L} x2={W} y1={y(m)} y2={y(m)} className="hw-inkgrid" /><text x={L - 8} y={y(m) + 4} textAnchor="end" className="hw-inkm">{ofNoon(m)}</text></g>)}
          {nights.map((n, i) => {
            const w = Math.min(20, bw * 0.62);
            return <g key={i}>
              {n && <rect x={L + i * bw + (bw - w) / 2} width={w} y={y(n.bed)} height={Math.max(4, y(n.wake) - y(n.bed))} rx={Math.min(5, w / 2)} className="hw-inkfill" />}
              <text x={L + i * bw + bw / 2} y={height - 4} textAnchor="middle" className="hw-inkm">{labels[i]}</text>
            </g>;
          })}
          {usual && <line x1={L} x2={W} y1={y(usual.bed)} y2={y(usual.bed)} className="hw-inkusual" />}
        </svg>
      )}
    </div>
  );
}
