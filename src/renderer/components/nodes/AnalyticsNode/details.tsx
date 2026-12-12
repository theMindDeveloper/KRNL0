// What each stat card opens to (Decision 78, owner 2026-12-11: "when you click
// them, the colour becomes the full node and you see more information").
// Every detail has the same shape: the big figure and one sentence, a chart
// that grows to fill the window, a row of figures, small charts side by side,
// then any list at full width. Lists never cut a name; values never split.

import type { ReactNode } from 'react';
import type { DayBucket } from '../../../analytics/types';
import type { DaySpan } from '../../../analytics/days';
import { median } from '../../../analytics/days';
import { UNTAGGED_ID } from '../../../analytics/tags';
import type { ChapterCtx } from './Chapters';
import { WDL, XBlock, XColumns, XFigures, XLead, XPair, XRows, dMonth, fmtN, hh, hm, type CardDetail } from './kit';

type Details<K extends string> = Record<K, CardDetail | undefined>;

const WD1 = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const minutesOf = (s: { a: number; b: number }): number => (s.b - s.a) * 60;
const dowOf = (date: string): number => (new Date(`${date}T12:00:00`).getDay() + 6) % 7;
/** A count or an average: whole from 10 up, one decimal below. */
const per = (v: number): string => (v >= 10 ? fmtN(Math.round(v)) : v.toFixed(1).replace(/\.0$/, ''));
const pct = (a: number, b: number): string => (b > 0 ? `${Math.round((a / b) * 100)}%` : '–');

/** What every chapter's details share: the period, the hours, the week days. */
function kit(ctx: ChapterCtx) {
  const { byDay, rangeDays, lines } = ctx;
  const sub = `${dMonth(ctx.range.start)} – ${dMonth(ctx.range.end)}`;
  const ends: [string, string] = [dMonth(ctx.range.start), ctx.latest ? 'Today' : dMonth(ctx.range.end)];
  const diff = (a: number, b: number, f: (v: number) => string): ReactNode => (b === 0
    ? <>There is nothing in the {rangeDays} days before to compare with.</>
    : a === b ? <>The same as the {rangeDays} days before.</>
      : <><b className="an-nw">{f(Math.abs(a - b))} {a > b ? 'more' : 'less'}</b> than the {rangeDays} days before (<span className="an-nw">{f(b)}</span>).</>);
  const spans: DaySpan[] = lines.flatMap((l) => l.spans);
  const hourMin = Array.from({ length: 24 }, () => 0), hourStarts = Array.from({ length: 24 }, () => 0), tickHours = Array.from({ length: 24 }, () => 0);
  for (const sp of spans) {
    hourStarts[Math.min(23, Math.floor(sp.a))]! += 1;
    for (let h = Math.floor(sp.a); h < Math.ceil(sp.b) && h < 24; h += 1) hourMin[h]! += Math.max(0, Math.min(sp.b, h + 1) - Math.max(sp.a, h)) * 60;
  }
  for (const l of lines) for (const t of l.done) tickHours[Math.min(23, Math.max(0, Math.floor(t.t)))]! += 1;
  const used = [...hourMin, ...tickHours].map((m, i) => (m > 0 ? i % 24 : -1)).filter((h) => h >= 0);
  const h0 = used.length ? Math.max(0, Math.min(...used) - 1) : 8, h1 = used.length ? Math.min(23, Math.max(...used) + 1) : 20;
  const wdAvg = (pick: (d: DayBucket) => number): number[] => {
    const sum = [0, 0, 0, 0, 0, 0, 0], cnt = [0, 0, 0, 0, 0, 0, 0];
    for (const d of byDay) { const w = dowOf(d.date); sum[w]! += pick(d); cnt[w]! += 1; }
    return sum.map((s, i) => (cnt[i] ? s / cnt[i]! : 0));
  };
  const daily = (title: string, values: number[], f: (v: number) => string, levelWord = 'a day') => {
    const avg = values.reduce((a, v) => a + v, 0) / Math.max(1, values.length);
    return <XBlock title={title} grow><XColumns values={values} labels={ends} level={avg} levelLabel={`${f(avg)} ${levelWord}`} tip={(i) => `${dMonth(byDay[i]?.date ?? ctx.range.end)}: ${f(values[i] ?? 0)}`} /></XBlock>;
  };
  const byWeekday = (title: string, v: number[], f: (x: number) => string, grow = false) => (
    <XBlock title={title} grow={grow}><XColumns values={v} labels={['Mon', 'Sun']} ticks={WD1} tip={(i) => `${WDL[i]}: ${f(v[i]!)}`} /></XBlock>
  );
  const byHour = (title: string, v: number[], f: (x: number) => string, grow = false) => {
    const part = v.slice(h0, h1 + 1);
    return <XBlock title={title} grow={grow}><XColumns values={part} labels={['', '']} ticks={part.map((_, i) => ((h0 + i) % 3 === 0 ? String(h0 + i).padStart(2, '0') : ''))} tip={(i) => `${hh(h0 + i)}: ${f(part[i]!)}`} /></XBlock>;
  };
  const bins = (values: number[], edges: ReadonlyArray<readonly [string, number, number]>) => edges.map(([label, a, b]) => ({ label, n: values.filter((v) => v >= a && v < b).length }));
  return { sub, ends, diff, spans, hourMin, hourStarts, tickHours, wdAvg, daily, byWeekday, byHour, bins };
}

// ── Overview ────────────────────────────────────────────────────────────────

export function overviewDetails(ctx: ChapterCtx): Details<'focus' | 'tasks' | 'habits' | 'sessions'> {
  const { byDay, tot, prevTot, rangeDays, lines } = ctx;
  const k = kit(ctx);
  const avgFocus = tot.focusMin / Math.max(1, rangeDays);
  const lens = k.spans.map(minutesOf);
  const lenBins = k.bins(lens, [['Under 25m', 0, 25], ['25–49m', 25, 50], ['50–89m', 50, 90], ['90m and more', 90, Infinity]]);
  const lenMax = Math.max(1, ...lenBins.map((x) => x.n));
  const byTask = new Map<string, number>(); for (const l of lines) for (const t of l.done) byTask.set(t.text, (byTask.get(t.text) ?? 0) + 1);
  const topTags = (ctx.tags?.tags ?? []).filter((t) => t.minutes > 0).slice(0, 5);
  const habitRows = ctx.habits.map((h) => ({ h, n: lines.filter((l) => l.habits.includes(h.id)).length })).sort((a, b) => b.n - a.n);
  const possible = ctx.habits.length * rangeDays;
  return {
    focus: { title: 'Your focus', sub: k.sub, body: <>
      <XLead value={hm(tot.focusMin)}>{k.diff(tot.focusMin, prevTot.focusMin, hm)}</XLead>
      {k.daily('Focus each day', byDay.map((d) => d.focusMin), hm, 'on average')}
      <XFigures items={[{ label: 'Average day', value: hm(avgFocus) }, { label: 'Most in a day', value: hm(Math.max(0, ...byDay.map((d) => d.focusMin))) }, { label: 'Focus days', value: `${byDay.filter((d) => d.focusMin > 0).length} of ${rangeDays}` }]} />
      <XPair>{k.byWeekday('An average day of each week day', k.wdAvg((d) => d.focusMin), hm)}{k.byHour('Focus by hour of the day', k.hourMin, hm)}</XPair>
      {topTags.length > 0 && <XBlock title="Where it went"><XRows rows={topTags.map((t) => ({ label: t.label, value: hm(t.minutes), frac: t.minutes / Math.max(1, topTags[0]!.minutes), dot: t.color }))} /></XBlock>}
    </> },
    tasks: { title: 'Tasks you finished', sub: k.sub, body: <>
      <XLead value={fmtN(tot.tasksDone)}>{k.diff(tot.tasksDone, prevTot.tasksDone, fmtN)}</XLead>
      {k.daily('Finished each day', byDay.map((d) => d.taskCount), per)}
      <XFigures items={[{ label: 'A day', value: per(tot.tasksDone / Math.max(1, rangeDays)) }, { label: 'Most in a day', value: fmtN(Math.max(0, ...byDay.map((d) => d.taskCount))) }, { label: 'Task days', value: `${byDay.filter((d) => d.taskCount > 0).length} of ${rangeDays}` }]} />
      <XPair>{k.byWeekday('Tasks on each week day, on average', k.wdAvg((d) => d.taskCount), per)}{k.byHour('When you ticked them off', k.tickHours, (v) => `${fmtN(v)} done`)}</XPair>
      {byTask.size > 0 && <XBlock title="Finished most often"><XRows rows={[...byTask].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([text, n]) => ({ label: text, value: `${n}×`, frac: n / Math.max(1, ...byTask.values()) }))} /></XBlock>}
    </> },
    habits: { title: 'Your check-ins', sub: k.sub, body: <>
      <XLead value={fmtN(tot.habitCheckins)}>{k.diff(tot.habitCheckins, prevTot.habitCheckins, fmtN)}</XLead>
      {k.daily('Check-ins each day', byDay.map((d) => d.habitCount), per)}
      <XFigures items={[{ label: 'A day', value: per(tot.habitCheckins / Math.max(1, rangeDays)) }, { label: 'Of possible', value: pct(tot.habitCheckins, possible) }]} />
      <XPair>{k.byWeekday('Check-ins on each week day, on average', k.wdAvg((d) => d.habitCount), per)}{streakRows(ctx)}</XPair>
      {habitRows.length > 0 && <XBlock title="Each habit"><XRows rows={habitRows.map(({ h, n }) => ({ label: h.name, value: `${n} of ${rangeDays}`, frac: n / Math.max(1, rangeDays), dot: h.color }))} /></XBlock>}
    </> },
    sessions: { title: 'Your sessions', sub: k.sub, body: <>
      <XLead value={fmtN(tot.sessions)}>{k.diff(tot.sessions, prevTot.sessions, fmtN)}</XLead>
      {k.daily('Sessions each day', byDay.map((d) => d.sessions), per)}
      <XFigures items={[{ label: 'Average', value: hm(lens.length ? lens.reduce((a, m) => a + m, 0) / lens.length : 0) }, { label: 'Longest', value: hm(Math.max(0, ...lens)) }]} />
      <XPair>{k.byWeekday('Sessions on each week day, on average', k.wdAvg((d) => d.sessions), per)}{k.byHour('When they started', k.hourStarts, (v) => `${fmtN(v)} started`)}</XPair>
      <XBlock title="How long they ran"><XRows rows={lenBins.map((x) => ({ label: x.label, value: fmtN(x.n), frac: x.n / lenMax }))} /></XBlock>
    </> },
  };
}

function streakRows(ctx: ChapterCtx, limit = 5): ReactNode {
  if (ctx.habits.length === 0) return null;
  const rows = ctx.habits.map((h) => ({ h, st: ctx.habitStreak(h.id) })).sort((a, b) => b.st.best - a.st.best).slice(0, limit);
  return <XBlock title="Streaks, now and best"><XRows rows={rows.map(({ h, st }) => ({ label: h.name, value: `${st.current} now, best ${st.best}`, frac: st.best > 0 ? st.current / st.best : 0, dot: h.color }))} /></XBlock>;
}

// ── Rhythm ──────────────────────────────────────────────────────────────────

export function rhythmDetails(ctx: ChapterCtx): Details<'best-day' | 'best-hour' | 'typical' | 'no-focus'> {
  const { byDay, rangeDays, lines, summary } = ctx;
  const k = kit(ctx);
  const b = summary.best;
  const focus = byDay.map((d) => d.focusMin);
  const avg = focus.reduce((a, v) => a + v, 0) / Math.max(1, focus.length);
  const wd = k.wdAvg((d) => d.focusMin);
  const work = byDay.filter((d) => dowOf(d.date) < 5), rest = byDay.filter((d) => dowOf(d.date) >= 5);
  const mean = (xs: DayBucket[]): number => (xs.length ? xs.reduce((a, d) => a + d.focusMin, 0) / xs.length : 0);
  const lowest = wd.indexOf(Math.min(...wd));
  const starts = lines.filter((l) => l.spans.length).map((l) => Math.min(...l.spans.map((s) => s.a)));
  const finishes = lines.filter((l) => l.spans.length).map((l) => Math.max(...l.spans.map((s) => s.b)));
  const clockOf = (h: number): string => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}`;
  const focusBins = k.bins(focus, [['0', 0, 1], ['<1h', 1, 60], ['1–2h', 60, 120], ['2–3h', 120, 180], ['3–4h', 180, 240], ['4h+', 240, Infinity]]);
  const tasks = byDay.map((d) => d.taskCount), tTop = Math.min(Math.max(4, ...tasks), 6);
  const taskBins = Array.from({ length: tTop + 1 }, (_, i) => ({ label: i === tTop ? `${i}+` : String(i), n: tasks.filter((v) => (i === tTop ? v >= i : v === i)).length }));
  const zeroDays = byDay.filter((d) => d.focusMin === 0);
  let run = 0, longestRun = 0; for (const d of byDay) { run = d.focusMin === 0 ? run + 1 : 0; longestRun = Math.max(longestRun, run); }
  const zeroByDow = [0, 0, 0, 0, 0, 0, 0]; for (const d of zeroDays) zeroByDow[dowOf(d.date)]! += 1;
  return {
    'best-day': b.dow === null ? undefined : { title: 'Your best week day', sub: k.sub, body: <>
      <XLead value={WDL[b.dow]!}>On {WDL[b.dow]}s you focus <b className="an-nw">{hm(wd[b.dow]!)}</b> on average, <span className="an-nw">{hm(Math.max(0, wd[b.dow]! - avg))}</span> more than your average day.</XLead>
      {k.byWeekday('An average day of each week day', wd, hm, true)}
      <XFigures items={[{ label: `On ${WDL[b.dow]}s`, value: hm(wd[b.dow]!) }, { label: 'Weekdays', value: hm(mean(work)) }, { label: 'Weekends', value: hm(mean(rest)) }, { label: `Least, ${WDL[lowest]}s`, value: hm(wd[lowest]!) }]} />
      <XPair>{k.byWeekday('Tasks on each week day, on average', k.wdAvg((d) => d.taskCount), per)}{k.byWeekday('Sessions on each week day, on average', k.wdAvg((d) => d.sessions), per)}</XPair>
    </> },
    'best-hour': b.hour === null ? undefined : { title: 'Your best hour', sub: k.sub, body: <>
      <XLead value={hh(b.hour)}>Between <span className="an-nw">{hh(b.hour)} and {hh((b.hour + 1) % 24)}</span> you focused <b className="an-nw">{hm(k.hourMin[b.hour]!)}</b> in these {rangeDays} days, more than in any other hour.</XLead>
      {k.byHour('Focus by hour of the day', k.hourMin, hm, true)}
      <XFigures items={[{ label: 'You usually start', value: starts.length ? clockOf(median(starts)) : '–' }, { label: 'You usually stop', value: finishes.length ? clockOf(median(finishes)) : '–' }, { label: 'Hours with focus', value: fmtN(k.hourMin.filter((m) => m > 0).length) }]} />
      <XPair>{k.byHour('When sessions started', k.hourStarts, (v) => `${fmtN(v)} started`)}{k.byHour('When you ticked tasks off', k.tickHours, (v) => `${fmtN(v)} done`)}</XPair>
    </> },
    typical: { title: 'Your typical day', sub: k.sub, body: <>
      <XLead value={hm(median(focus))}>Half your days had more focus than this and half less. On a typical day you finish <b className="an-nw">{fmtN(median(tasks))} {median(tasks) === 1 ? 'task' : 'tasks'}</b>.</XLead>
      <XBlock title="Days, by how much you focused" grow><XColumns values={focusBins.map((x) => x.n)} labels={['', '']} ticks={focusBins.map((x) => x.label)} tip={(i) => `${focusBins[i]!.label}: ${focusBins[i]!.n} days`} /></XBlock>
      <XFigures items={[{ label: 'Typical day', value: hm(median(focus)) }, { label: 'Average day', value: hm(avg) }, { label: 'Most in a day', value: hm(Math.max(0, ...focus)) }]} />
      <XPair><XBlock title="Days, by tasks finished"><XColumns values={taskBins.map((x) => x.n)} labels={['', '']} ticks={taskBins.map((x) => x.label)} tip={(i) => `${taskBins[i]!.label} tasks: ${taskBins[i]!.n} days`} /></XBlock>{k.byWeekday('An average day of each week day', k.wdAvg((d) => d.focusMin), hm)}</XPair>
    </> },
    'no-focus': { title: 'Days without focus', sub: k.sub, body: <>
      <XLead value={`${zeroDays.length} ${zeroDays.length === 1 ? 'day' : 'days'}`}>{zeroDays.length === 0 ? <>You focused on every one of these {rangeDays} days.</> : <><b className="an-nw">{zeroDays.length} of {rangeDays}</b> days had no focus at all. The longest stretch without any was <b className="an-nw">{longestRun} {longestRun === 1 ? 'day' : 'days'}</b>.</>}</XLead>
      {k.daily('Focus each day', focus, hm, 'on average')}
      <XFigures items={[{ label: 'Without focus', value: `${zeroDays.length} of ${rangeDays}` }, { label: 'Longest stretch', value: `${longestRun} ${longestRun === 1 ? 'day' : 'days'}` }, { label: 'Focus days', value: fmtN(rangeDays - zeroDays.length) }]} />
      <XPair>{k.byWeekday('Days without focus, by week day', zeroByDow, (v) => `${fmtN(v)} days`)}{zeroDays.length > 0 && <XBlock title="Which days"><p className="an-sheet__say">{zeroDays.slice(-12).map((d) => `${WDL[dowOf(d.date)]!.slice(0, 3)} ${dMonth(d.date)}`).join(', ')}{zeroDays.length > 12 ? ', and earlier ones' : ''}.</p></XBlock>}</XPair>
    </> },
  };
}

// ── Time ────────────────────────────────────────────────────────────────────

export function timeDetails(ctx: ChapterCtx): Details<'tagged' | 'top-tag' | 'tasks-worked' | 'top-task'> {
  const { byDay, rangeDays, lines } = ctx;
  const k = kit(ctx);
  const t = ctx.tags;
  const tags = (t?.tags ?? []).filter((x) => x.minutes > 0);
  const named = tags.filter((x) => x.id !== UNTAGGED_ID);
  const total = t?.totalMin ?? 0, untagged = tags.find((x) => x.id === UNTAGGED_ID)?.minutes ?? 0, tagged = total - untagged;
  const top = named[0];
  const items = t?.items ?? [];
  const tasks = items.filter((it) => it.key !== 'none' && !it.key.startsWith('label:'));
  const topTask = tasks[0];
  const colorOf = (id: string): string | undefined => tags.find((x) => x.id === id)?.color;
  const dayMin = (date: string, pick: (m: Record<string, number>) => number): number => { const d = t?.days.find((x) => x.date === date); return d ? pick(d.minutes) : 0; };
  const taggedEach = byDay.map((d) => dayMin(d.date, (m) => Object.entries(m).reduce((a, [id, v]) => a + (id === UNTAGGED_ID ? 0 : v), 0)));
  const topEach = top ? byDay.map((d) => dayMin(d.date, (m) => m[top.id] ?? 0)) : [];
  const tasksEach = lines.map((l) => new Set(l.spans.map((s) => s.taskId).filter((x): x is string => !!x)).size);
  const taskSpans = topTask ? lines.map((l) => l.spans.filter((s) => s.taskId === topTask.key)) : [];
  const taskEach = taskSpans.map((ss) => ss.reduce((a, s) => a + minutesOf(s), 0));
  const taskSessions = taskSpans.flat();
  const tagRows = (list: typeof named) => list.map((x) => ({ label: x.label, value: hm(x.minutes), frac: x.minutes / Math.max(1, list[0]?.minutes ?? 1), dot: x.color }));
  const taskRows = (list: typeof tasks, n = 6) => list.slice(0, n).map((x) => ({ label: x.label, value: hm(x.minutes), frac: x.minutes / Math.max(1, list[0]?.minutes ?? 1), dot: colorOf(x.tagId) }));
  return {
    tagged: { title: 'Tagged time', sub: k.sub, body: <>
      <XLead value={hm(tagged)}>{total > 0 ? <><b className="an-nw">{pct(tagged, total)}</b> of your focus had a tag; <span className="an-nw">{hm(untagged)}</span> had none.</> : <>No focus was recorded in these {rangeDays} days.</>}</XLead>
      {k.daily('Tagged time each day', taggedEach, hm, 'on average')}
      <XFigures items={[{ label: 'Of all focus', value: pct(tagged, total) }, { label: 'Tags used', value: fmtN(named.length) }, { label: 'Without a tag', value: hm(untagged) }]} />
      {named.length > 0 && <XBlock title="Each tag"><XRows rows={tagRows(named)} /></XBlock>}
    </> },
    'top-tag': top ? { title: top.label, sub: `Your top tag, ${k.sub}`, body: <>
      <XLead value={hm(top.minutes)}><b className="an-nw">{pct(top.minutes, tagged)}</b> of your tagged time went to {top.label}.</XLead>
      {k.daily(`${top.label} each day`, topEach, hm, 'on average')}
      <XFigures items={[{ label: 'Of tagged time', value: pct(top.minutes, tagged) }, { label: 'Days with it', value: `${topEach.filter((v) => v > 0).length} of ${rangeDays}` }, { label: 'Tasks in it', value: fmtN(tasks.filter((x) => x.tagId === top.id).length) }]} />
      {tasks.some((x) => x.tagId === top.id) && <XBlock title={`Tasks under ${top.label}`}><XRows rows={taskRows(tasks.filter((x) => x.tagId === top.id))} /></XBlock>}
    </> } : undefined,
    'tasks-worked': { title: 'Tasks you worked on', sub: k.sub, body: <>
      <XLead value={fmtN(tasks.length)}>Across <b className="an-nw">{named.length} {named.length === 1 ? 'tag' : 'tags'}</b>. The top three took <span className="an-nw">{pct(tasks.slice(0, 3).reduce((a, x) => a + x.minutes, 0), tagged + untagged)}</span> of your focus.</XLead>
      {k.daily('Tasks worked each day', tasksEach, per)}
      <XFigures items={[{ label: 'A day', value: per(tasksEach.reduce((a, v) => a + v, 0) / Math.max(1, rangeDays)) }, { label: 'Most in a day', value: fmtN(Math.max(0, ...tasksEach)) }, { label: 'Per task', value: hm(tasks.length ? tasks.reduce((a, x) => a + x.minutes, 0) / tasks.length : 0) }]} />
      {tasks.length > 0 && <XBlock title="Most time"><XRows rows={taskRows(tasks, 8)} /></XBlock>}
    </> },
    'top-task': topTask ? { title: topTask.label, sub: `Your top task, ${k.sub}`, body: <>
      <XLead value={hm(topTask.minutes)}>The most time you gave one task{named.find((x) => x.id === topTask.tagId) ? <>, under <b className="an-nw">{named.find((x) => x.id === topTask.tagId)!.label}</b></> : null}.</XLead>
      {k.daily('Time on it each day', taskEach, hm, 'on average')}
      <XFigures items={[{ label: 'Days on it', value: `${taskEach.filter((v) => v > 0).length} of ${rangeDays}` }, { label: 'Sessions', value: fmtN(taskSessions.length) }, { label: 'Average session', value: hm(taskSessions.length ? topTask.minutes / taskSessions.length : 0) }]} />
      {tasks.length > 1 && <XBlock title="Next most time"><XRows rows={taskRows(tasks.slice(1), 5)} /></XBlock>}
    </> } : undefined,
  };
}

// ── Plans ───────────────────────────────────────────────────────────────────

export function plansDetails(ctx: ChapterCtx): Details<'ratio' | 'planned' | 'spent' | 'over'> {
  const k = kit(ctx);
  const est = ctx.est;
  const kp = est?.kpis, med = kp?.medianRatio ?? null;
  const planned = kp?.plannedMin ?? 0, spent = kp?.trackedMin ?? 0;
  const tasks = (est?.tasks ?? []).filter((x) => x.plannedMin > 0);
  const both = tasks.filter((x) => x.trackedMin > 0);
  const overs = both.filter((x) => x.trackedMin > x.plannedMin * 1.05).sort((a, b) => (b.trackedMin - b.plannedMin) - (a.trackedMin - a.plannedMin));
  const days = est?.days ?? [];
  const dayVals = (pick: (d: (typeof days)[number]) => number): number[] => ctx.byDay.map((b) => { const d = days.find((x) => x.date === b.date); return d ? pick(d) : 0; });
  const ratios = both.map((x) => x.trackedMin / x.plannedMin).sort((a, b) => a - b);
  const ratioBins = k.bins(ratios, [['Under ½', 0, 0.5], ['½–1', 0.5, 0.95], ['On plan', 0.95, 1.05], ['1–1½', 1.05, 1.5], ['1½–2', 1.5, 2], ['Over 2×', 2, Infinity]]);
  const x = (r: number): string => `×${r.toFixed(1)}`;
  const rows = (list: typeof tasks, value: (t: (typeof tasks)[number]) => string, frac: (t: (typeof tasks)[number]) => number, n = 6) => list.slice(0, n).map((t) => ({ label: t.text, value: value(t), frac: frac(t) }));
  const mix = est?.mix;
  return {
    ratio: { title: 'An hour you plan', sub: k.sub, body: <>
      <XLead value={med === null ? '–' : hm(med * 60)}>{med === null ? <>Plan a task and finish it with recorded time to see this.</> : <>A task you plan for an hour takes <b className="an-nw">{hm(med * 60)}</b>, the middle of the {fmtN(kp?.ratioBasis ?? both.length)} you finished. Below, every planned task you have worked on.</>}</XLead>
      <XBlock title="Tasks, by time spent against the plan" grow><XColumns values={ratioBins.map((b) => b.n)} labels={['', '']} ticks={ratioBins.map((b) => b.label)} tip={(i) => `${ratioBins[i]!.label}: ${ratioBins[i]!.n} tasks`} /></XBlock>
      <XFigures items={[{ label: 'Within plan', value: fmtN(both.length - overs.length) }, { label: 'Over plan', value: fmtN(overs.length) }, { label: 'Furthest over', value: ratios.length ? x(ratios[ratios.length - 1]!) : '–' }]} />
      {both.length > 0 && <XBlock title="Furthest from the plan"><XRows rows={rows([...both].sort((a, b) => Math.abs(Math.log(b.trackedMin / b.plannedMin)) - Math.abs(Math.log(a.trackedMin / a.plannedMin))), (t) => x(t.trackedMin / t.plannedMin), (t) => Math.min(1, (t.trackedMin / t.plannedMin) / Math.max(1, ...ratios)))} /></XBlock>}
    </> },
    planned: { title: 'What you planned', sub: k.sub, body: <>
      <XLead value={hm(planned)}>Across <b className="an-nw">{fmtN(tasks.length)} {tasks.length === 1 ? 'task' : 'tasks'}</b> with a planned time.</XLead>
      {k.daily('Planned each day', dayVals((d) => d.plannedMin), hm, 'on average')}
      <XFigures items={[{ label: 'Per task', value: hm(tasks.length ? planned / tasks.length : 0) }, { label: 'Spent of it', value: pct(spent, planned) }, { label: 'Days with a plan', value: fmtN(days.filter((d) => d.plannedMin > 0).length) }]} />
      {tasks.length > 0 && <XBlock title="Biggest plans"><XRows rows={rows([...tasks].sort((a, b) => b.plannedMin - a.plannedMin), (t) => hm(t.plannedMin), (t) => t.plannedMin / Math.max(1, ...tasks.map((y) => y.plannedMin)))} /></XBlock>}
    </> },
    spent: { title: 'What you spent', sub: k.sub, body: <>
      <XLead value={hm(spent)}>{planned > 0 ? <><b className="an-nw">{hm(Math.abs(spent - planned))} {spent > planned ? 'over' : 'under'}</b> what you planned (<span className="an-nw">{hm(planned)}</span>).</> : <>Time recorded on planned tasks.</>}</XLead>
      {k.daily('Worked each day', dayVals((d) => d.workedMin), hm, 'on average')}
      <XFigures items={[{ label: 'On a task', value: hm(mix?.taggedWorkMin ?? 0) }, { label: 'Not on a task', value: hm(mix?.untaggedWorkMin ?? 0) }, { label: 'Breaks', value: hm(mix?.breakMin ?? 0) }]} />
      {both.length > 0 && <XBlock title="Most time spent"><XRows rows={rows([...both].sort((a, b) => b.trackedMin - a.trackedMin), (t) => hm(t.trackedMin), (t) => t.trackedMin / Math.max(1, ...both.map((y) => y.trackedMin)))} /></XBlock>}
    </> },
    over: { title: 'Past the plan', sub: k.sub, body: <>
      <XLead value={both.length ? `${overs.length} of ${both.length}` : '–'}>{overs.length === 0 ? <>Every task stayed within its plan.</> : <>Together they ran <b className="an-nw">{hm(overs.reduce((a, t) => a + t.trackedMin - t.plannedMin, 0))}</b> past what you planned for them.</>}</XLead>
      <XBlock title="How far over each task went" grow><XColumns values={overs.map((t) => t.trackedMin - t.plannedMin)} labels={['Most', 'Least']} tip={(i) => `${overs[i]!.text}: ${hm(overs[i]!.trackedMin - overs[i]!.plannedMin)} over`} /></XBlock>
      <XFigures items={[{ label: 'Over plan', value: fmtN(overs.length) }, { label: 'Within plan', value: fmtN(both.length - overs.length) }, { label: 'Time past plans', value: hm(overs.reduce((a, t) => a + t.trackedMin - t.plannedMin, 0)) }]} />
      {overs.length > 0 && <XBlock title="Furthest over"><XRows rows={rows(overs, (t) => `+${hm(t.trackedMin - t.plannedMin)}`, (t) => (t.trackedMin - t.plannedMin) / Math.max(1, overs[0]!.trackedMin - overs[0]!.plannedMin))} /></XBlock>}
    </> },
  };
}

// ── Habits ──────────────────────────────────────────────────────────────────

export function habitsDetails(ctx: ChapterCtx): Details<'best-streak' | 'checkins' | 'ticked' | 'consistency'> {
  const { byDay, rangeDays, lines, habits } = ctx;
  const k = kit(ctx);
  const H = habits.length, n = lines.length;
  const per = habits.map((h) => ({ h, s: ctx.habitStreak(h.id), cnt: lines.filter((l) => l.habits.includes(h.id)).length }));
  const longest = per.reduce<(typeof per)[number] | null>((a, p) => (!a || p.s.best > a.s.best ? p : a), null);
  const checks = ctx.tot.habitCheckins;
  const tickedEach = lines.map((l) => new Set(l.habits).size);
  const pctEach = tickedEach.map((v) => (H > 0 ? (v / H) * 100 : 0));
  const never = per.filter((p) => p.cnt === 0);
  const eachRows = [...per].sort((a, b) => b.cnt - a.cnt).map(({ h, cnt }) => ({ label: h.name, value: `${cnt} of ${n}`, frac: cnt / Math.max(1, n), dot: h.color }));
  const pctRows = [...per].sort((a, b) => b.cnt - a.cnt).map(({ h, cnt }) => ({ label: h.name, value: pct(cnt, n), frac: cnt / Math.max(1, n), dot: h.color }));
  const fullDays = tickedEach.filter((v) => H > 0 && v >= H).length;
  return {
    'best-streak': longest && longest.s.best > 0 ? { title: 'Your best streak', sub: longest.h.name, body: <>
      <XLead value={`${longest.s.best} ${longest.s.unit === 'week' ? 'weeks' : 'days'}`}>{longest.h.name} in a row. Its streak now is <b className="an-nw">{longest.s.current} {longest.s.unit === 'week' ? 'weeks' : 'days'}</b>.</XLead>
      {k.daily(`${longest.h.name}, each day`, lines.map((l) => (l.habits.includes(longest.h.id) ? 1 : 0)), (v) => (v >= 0.5 ? 'ticked' : 'not ticked'), '')}
      <XFigures items={[{ label: 'Best', value: `${longest.s.best}` }, { label: 'Now', value: `${longest.s.current}` }, { label: 'Ticked', value: `${longest.cnt} of ${n}` }]} />
      {streakRows(ctx, 8)}
    </> } : undefined,
    checkins: { title: 'Your check-ins', sub: k.sub, body: <>
      <XLead value={fmtN(checks)}>{H > 0 ? <><b className="an-nw">{pct(checks, n * H)}</b> of the <span className="an-nw">{fmtN(n * H)}</span> you could have ticked.</> : <>Add a habit to see your check-ins.</>}</XLead>
      {k.daily('Check-ins each day', byDay.map((d) => d.habitCount), per2)}
      <XFigures items={[{ label: 'A day', value: per2(checks / Math.max(1, rangeDays)) }, { label: 'Possible', value: fmtN(n * H) }, { label: 'Days with all', value: fmtN(fullDays) }]} />
      <XPair>{k.byWeekday('Check-ins on each week day, on average', k.wdAvg((d) => d.habitCount), per2)}{streakRows(ctx)}</XPair>
      {H > 0 && <XBlock title="Each habit"><XRows rows={eachRows} /></XBlock>}
    </> },
    ticked: { title: 'Habits you ticked', sub: k.sub, body: <>
      <XLead value={`${per.filter((p) => p.cnt > 0).length} of ${H}`}>{never.length === 0 ? <>Every habit was ticked at least once.</> : <>Not ticked once: <b>{never.map((p) => p.h.name).join(', ')}</b>.</>}</XLead>
      {k.daily('Habits ticked each day', tickedEach, per2, 'on average')}
      <XFigures items={[{ label: 'A day', value: per2(tickedEach.reduce((a, v) => a + v, 0) / Math.max(1, n)) }, { label: 'Days with all', value: fmtN(fullDays) }, { label: 'Days with none', value: fmtN(tickedEach.filter((v) => v === 0).length) }]} />
      {H > 0 && <XBlock title="Each habit"><XRows rows={eachRows} /></XBlock>}
    </> },
    consistency: { title: 'How consistent you were', sub: k.sub, body: <>
      <XLead value={H > 0 && n > 0 ? pct(checks, n * H) : '–'}>Of every habit on every day, this share was ticked. {fullDays > 0 ? <><b className="an-nw">{fullDays} {fullDays === 1 ? 'day' : 'days'}</b> had all of them.</> : null}</XLead>
      {k.daily('Share ticked each day', pctEach, (v) => `${Math.round(v)}%`, 'on average')}
      <XFigures items={[{ label: 'Overall', value: pct(checks, n * H) }, { label: 'Best habit', value: pctRows[0] ? pctRows[0].value : '–' }, { label: 'Days with all', value: fmtN(fullDays) }]} />
      {H > 0 && <XBlock title="Each habit"><XRows rows={pctRows} /></XBlock>}
    </> },
  };
}

const per2 = per;
