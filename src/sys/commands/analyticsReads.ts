// `krnl analytics brief|days|sessions|tasks|habits|tags|patterns|series|timeline|explain`
// (Decision 74, docs/06-requirements/analytics-cli.md F1–F14, F20). One
// envelope, one text form made from it, one set of join rules (sys/insight/data).

import type { SysResult } from '../SysFacade';
import { envelope, fmtMin, isoLocal, pageRows, pickFields, renderText, toCsv, type ReadEnvelope, type ReadRange } from '../../shared/insight/envelope';
import { flagOf, hasFlag, listFlag, pagingOf, positionals, rangeOf } from '../../shared/insight/args';
import { GLOSSARY, TOPICS, entryLines, entryOf, topicsOf } from '../../shared/insight/glossary';
import {
  datesOf, dayRows, habitRows, hourRows, loadInsight, median, minutesByHour, round2, tagRows, taskRows, timelineRows,
  type DayRow, type InsightCtx, type Loaded, type SpanRow,
} from '../insight/data';
import { localYMD } from '../../shared/ymd';
import { accessNote, canRead, healthAccess, loadHealthJoin } from '../insight/health';
import { coachSlot, HELD_BACK_NOTE, slotLines } from '../../main/coach/slot';

export const ANALYTICS_READS = ['brief', 'days', 'sessions', 'tasks', 'habits', 'tags', 'patterns', 'series', 'timeline', 'explain'] as const;
export type AnalyticsRead = typeof ANALYTICS_READS[number];
export const isAnalyticsRead = (s: string | undefined): s is AnalyticsRead => !!s && (ANALYTICS_READS as readonly string[]).includes(s);

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SOURCES = ['focus', 'breaks', 'tasks', 'plans', 'habits', 'events', 'linked', 'health'] as const;
type Source = typeof SOURCES[number];
const DEFAULT_SOURCES: Source[] = ['focus', 'breaks', 'tasks', 'plans', 'habits', 'events'];

const fail = (message: string): SysResult => ({ ok: false, message, data: { exitCode: 1 } });

function cmdLine(read: string, args: readonly string[]): string {
  return ['krnl analytics', read, ...args.filter((a) => a !== '--json' && a !== '--csv')].join(' ').trim();
}

function out<T>(env: ReadEnvelope<T>, json: boolean, text: () => string): SysResult {
  if (json) return { ok: true, message: JSON.stringify(env), data: env };
  return { ok: true, message: text(), data: env };
}

function sourcesOf(_L: Loaded | null, linked: boolean, hideGoogle = false): Record<string, string> {
  return { spans: 'timelog', tasks: 'board', habits: 'board', events: linked ? (hideGoogle ? 'board+linked (Google calendars left out for the assistant)' : 'board+linked') : 'board', health: 'not asked' };
}

function qualityNotes(L: Loaded): string[] {
  return L.emptyLogDays > 0 && L.emptyLogDays === L.range.days ? ['the time log holds nothing in this range: no timer work was recorded'] : [];
}

// ── run ─────────────────────────────────────────────────────────────────────

export function runAnalyticsRead(ctx: InsightCtx, read: AnalyticsRead, args: readonly string[]): SysResult {
  const json = hasFlag(args, 'json');
  const now = ctx.now?.() ?? Date.now();
  const today = localYMD(new Date(now));
  if (read === 'explain') return explain(positionals(args)[0], json, now);

  const dflt = read === 'sessions' || read === 'series' ? 7 : read === 'timeline' ? 1 : 30;
  const maxDays = read === 'timeline' ? 7 : undefined;
  const rc = rangeOf(args, today, dflt, maxDays ? { maxDays } : {});
  if (typeof rc === 'string') return fail(rc);
  const paging = pagingOf(args);
  if (typeof paging === 'string') return fail(paging);
  const command = cmdLine(read, args);

  switch (read) {
    case 'brief': return brief(ctx, rc.range, rc.prev, json, now, command);
    case 'days': return days(ctx, rc.range, args, json, now, command, paging);
    case 'sessions': return sessions(ctx, rc.range, args, json, now, command, paging);
    case 'tasks': return tasks(ctx, rc.range, args, json, now, command, paging);
    case 'habits': return habits(ctx, rc.range, args, json, now, command);
    case 'tags': return tags(ctx, rc.range, json, now, command);
    case 'patterns': return patterns(ctx, rc.range, args, json, now, command);
    case 'series': return series(ctx, rc.range, args, json, now, command, paging);
    case 'timeline': return timeline(ctx, rc.range, args, json, now, command, paging);
  }
}

// ── explain (F5) ────────────────────────────────────────────────────────────

export function explain(topic: string | undefined, json: boolean, now: number, area: 'analytics' | 'health' = 'analytics'): SysResult {
  const command = `krnl ${area} explain${topic ? ` ${topic}` : ''}`;
  if (!topic) {
    const t = topicsOf(area);
    const metrics = GLOSSARY.filter((e) => t.metrics.includes(e.id)).map((e) => ({ id: e.id, label: e.label, unit: e.unit }));
    const env = envelope({ command, range: null, now, data: { metrics, topics: t.topics }, more: [`krnl ${area} explain <metric or topic>`] });
    return out(env, json, () => renderText(env, `${area} explain`, [
      { title: 'Metrics', lines: metrics.map((m) => `${m.id.padEnd(18)} ${m.label} (${m.unit})`) },
      { title: 'Topics', lines: t.topics.map((x) => `${x}: ${TOPICS[x]!.title}`) },
    ]));
  }
  const key = topic.toLowerCase();
  const tp = TOPICS[key];
  if (tp) {
    const env = envelope({ command, range: null, now, data: { topic: key, title: tp.title, lines: tp.lines } });
    return out(env, json, () => renderText(env, tp.title, [{ title: key, lines: tp.lines }]));
  }
  const e = entryOf(topic);
  if (!e) return fail(`nothing called "${topic}" (see: krnl ${area} explain)`);
  const env = envelope({ command, range: null, now, data: { topic: e.id, ...e } });
  return out(env, json, () => renderText(env, e.label, [{ title: e.id, lines: entryLines(e) }]));
}

// ── brief (F6) ──────────────────────────────────────────────────────────────

interface Totals { focusMin: number; breakMin: number; sessions: number; tasksDone: number; habitsDone: number; activeDays: number }

function totalsOf(rows: readonly DayRow[]): Totals {
  const t = { focusMin: 0, breakMin: 0, sessions: 0, tasksDone: 0, habitsDone: 0, activeDays: 0 };
  for (const r of rows) {
    t.focusMin += r.focusMin; t.breakMin += r.breakMin; t.sessions += r.sessions; t.tasksDone += r.tasksDone; t.habitsDone += r.habitsDone;
    if (r.focusMin > 0 || r.tasksDone > 0 || r.habitsDone > 0) t.activeDays += 1;
  }
  return t;
}

function bestOf(L: Loaded): { dow: number | null; hour: number | null; medianSpanMin: number | null; longestSpanMin: number } {
  const dow = [0, 0, 0, 0, 0, 0, 0];
  const hour = new Array<number>(24).fill(0);
  const lens: number[] = [];
  let longest = 0;
  for (const s of L.spans) {
    if (s.kind !== 'work') continue;
    lens.push(s.minutes);
    longest = Math.max(longest, s.minutes);
    for (const p of minutesByHour(Date.parse(s.startAt), Date.parse(s.endAt))) {
      if (p.date < L.range.from || p.date > L.range.to) continue;
      hour[p.hour]! += p.min;
      dow[(new Date(`${p.date}T00:00:00`).getDay() + 6) % 7]! += p.min;
    }
  }
  const argmax = (xs: number[]): number | null => { let b = -1; let i0 = -1; xs.forEach((x, i) => { if (x > b) { b = x; i0 = i; } }); return b > 0 ? i0 : null; };
  const m = median(lens);
  return { dow: argmax(dow), hour: argmax(hour), medianSpanMin: m === null ? null : Math.round(m), longestSpanMin: longest };
}

function brief(ctx: InsightCtx, range: ReadRange, prevArg: ReadRange | null, json: boolean, now: number, command: string): SysResult {
  const L = loadInsight(ctx, range);
  const rows = dayRows(L);
  const t = totalsOf(rows);
  const prevRange: ReadRange = prevArg ?? (() => {
    const from = new Date(`${range.from}T00:00:00`); from.setDate(from.getDate() - range.days);
    const to = new Date(`${range.from}T00:00:00`); to.setDate(to.getDate() - 1);
    return { ...range, from: localYMD(from), to: localYMD(to) };
  })();
  const p = totalsOf(dayRows(loadInsight(ctx, prevRange)));
  const tasksAll = taskRows(L);
  const withBoth = tasksAll.filter((x) => x.ratio !== null);
  const acc = median(withBoth.map((x) => x.ratio!));
  const openItems = L.todoItems.filter((i) => !i.done && i.droppedAt === undefined);
  const overdue = openItems.filter((i) => i.dueOn && i.dueOn < L.today).map((i) => ({ task: i.text, dueOn: i.dueOn! })).slice(0, 5);
  const hab = habitRows(L);
  const tg = tagRows(L).slice(0, 5);
  const best = bestOf(L);
  const evMin = rows.reduce((a, r) => a + r.eventsMin, 0);
  const evCount = rows.reduce((a, r) => a + r.eventCount, 0);
  // The coach's suggestions for today (Decision 74 F19): the same engine as `krnl coach`, consent kept.
  const slot = coachSlot(ctx.boardPath, { now, ...(ctx.byAssistant ? { byAssistant: true } : {}) });
  const data = {
    focus: { focusMin: t.focusMin, breakMin: t.breakMin, sessions: t.sessions, activeDays: t.activeDays, days: range.days },
    before: { from: prevRange.from, to: prevRange.to, focusMin: p.focusMin, sessions: p.sessions, tasksDone: p.tasksDone, habitsDone: p.habitsDone },
    tasks: { tasksDone: t.tasksDone, open: openItems.length, overdue, accuracy: acc === null ? null : round2(acc), n: withBoth.length, overPlan: withBoth.filter((x) => x.ratio! > 1.1).length },
    habits: hab.map((h) => ({ name: h.name, done: h.done, doneOnDue: h.doneOnDue, due: h.due, rate: h.rate, current: h.current, unit: h.unit })),
    tags: tg,
    best: { dow: best.dow, hour: best.hour, medianSpanMin: best.medianSpanMin, longestSpanMin: best.longestSpanMin },
    calendar: { eventsMin: evMin, eventCount: evCount },
    quality: { daysWithLog: range.days - L.emptyLogDays, emptyLogDays: L.emptyLogDays, manualSpans: L.spans.filter((s) => s.manual).length },
    suggestions: slot.suggestions,
  };
  const more = ['krnl analytics days', 'krnl analytics sessions', 'krnl analytics habits', 'krnl analytics tasks', 'krnl analytics patterns', 'krnl analytics series --by day|span', 'krnl analytics explain <metric>'];
  const env = envelope({ command, range, now, data, sources: sourcesOf(L, false), notes: [...qualityNotes(L), ...(slot.heldBack ? [HELD_BACK_NOTE] : [])], more: [...more, 'krnl coach why <id>'] });
  const ch = (a: number, b: number, f: (n: number) => string): string => (b === 0 ? (a === 0 ? '' : ' (none the period before)') : ` (${a >= b ? '+' : '−'}${f(Math.abs(a - b))} on the period before)`);
  return out(env, json, () => renderText(env, 'Analytics brief', [
    { title: 'Focus', lines: [
      // 0.21.1: focus is the time log; `sessions` counts only finished timer sessions (19h focus "in 5 sessions" read as wrong)
      `${fmtMin(t.focusMin)} focus${ch(t.focusMin, p.focusMin, fmtMin)} · ${t.sessions} timer session${t.sessions === 1 ? '' : 's'} finished`,
      `breaks ${fmtMin(t.breakMin)} · active ${t.activeDays} of ${range.days} days`,
      best.dow !== null ? `most focus on ${DOW[best.dow]}s, around ${String(best.hour).padStart(2, '0')}:00 · usual span ${best.medianSpanMin ?? 0} min, longest ${best.longestSpanMin} min` : 'no recorded focus',
    ] },
    { title: 'Tasks', lines: [
      `${t.tasksDone} done${ch(t.tasksDone, p.tasksDone, String)} · ${openItems.length} open${overdue.length ? ` · overdue: ${overdue.map((o) => `${o.task} (${o.dueOn})`).join(', ')}` : ''}`,
      acc === null ? 'plan vs spent: not enough tasks with both a plan and tracked time' : `plan vs spent: ×${acc.toFixed(2)} over ${withBoth.length} tasks (${data.tasks.overPlan} over plan)`,
    ] },
    { title: 'Habits', lines: hab.length ? hab.slice(0, 10).map((h) => `${h.name}: ${habitDoneText(h)} · streak ${h.current} ${h.unit}${h.current === 1 ? '' : 's'}`) : ['no habits'] },
    { title: 'Tags', lines: tg.map((x) => `${x.tag}: ${fmtMin(x.focusMin)} (${Math.round(x.tagShare * 100)}%) · ${x.tasksDone} done`) },
    { title: 'Calendar', lines: evCount ? [`${evCount} events, ${fmtMin(evMin)}`] : [] },
    { title: 'Data', lines: [`time log has entries on ${data.quality.daysWithLog} of ${range.days} days${data.quality.manualSpans ? ` · ${data.quality.manualSpans} spans added by hand` : ''}`] },
    { title: 'Suggestions (coach)', lines: slotLines(slot) },
  ]));
}

// ── days (F7) ───────────────────────────────────────────────────────────────

function days(ctx: InsightCtx, range: ReadRange, args: readonly string[], json: boolean, now: number, command: string, pg: { limit: number; offset: number }): SysResult {
  const L = loadInsight(ctx, range);
  const all = dayRows(L);
  return listOut(L, all, args, json, now, command, pg, 'Days', (r) =>
    `${r.date} ${DOW[r.dow]} focus ${fmtMin(r.focusMin).padStart(5)} · ${r.sessions} sess · ${r.tasksDone} done · habits ${r.habitsDone}/${r.habitsDue}${r.eventsMin ? ` · events ${fmtMin(r.eventsMin)}` : ''}${r.plannedMin ? ` · plan ${fmtMin(r.plannedMin)}` : ''}`,
  ['krnl analytics series --by day --fields date,focusMin,habitsMissed', 'krnl analytics explain join']);
}

function listOut<R extends object>(L: Loaded, rowsAll: readonly R[], args: readonly string[], json: boolean, now: number, command: string, pg: { limit: number; offset: number }, title: string, line: (r: R) => string, more: string[], extra: { notes?: string[]; sources?: Record<string, string>; demo?: boolean } = {}): SysResult {
  const fields = listFlag(args, 'fields');
  const picked = pickFields(rowsAll as unknown as Array<Record<string, unknown>>, fields);
  const page = pageRows(picked, pg.limit, pg.offset, command);
  if (hasFlag(args, 'csv')) return { ok: true, message: toCsv(page.rows), data: { rows: page.rows.length, truncated: page.truncated } };
  const env = envelope({ command, range: L.range, now, data: { rows: page.rows }, sources: extra.sources ?? sourcesOf(L, false), demo: extra.demo ?? false, notes: [...qualityNotes(L), ...(extra.notes ?? [])], more, truncated: page.truncated });
  const shown = (rowsAll as readonly R[]).slice(pg.offset, pg.offset + page.rows.length);
  return out(env, json, () => renderText(env, title, [{ title: `${rowsAll.length} rows`, lines: fields ? page.rows.map((r) => Object.values(r).map((v) => (Array.isArray(v) ? v.join(';') : String(v))).join(' · ')) : shown.map(line) }]));
}

// ── sessions (F8) ───────────────────────────────────────────────────────────

function sessions(ctx: InsightCtx, range: ReadRange, args: readonly string[], json: boolean, now: number, command: string, pg: { limit: number; offset: number }): SysResult {
  const L = loadInsight(ctx, range);
  const kind = flagOf(args, 'kind') ?? 'work';
  if (kind !== 'work' && kind !== 'break' && kind !== 'all') return fail('--kind must be work, break or all');
  const tag = flagOf(args, 'tag')?.toLowerCase();
  const task = flagOf(args, 'task')?.toLowerCase();
  const rows = L.spans.filter((s) => (kind === 'all' || s.kind === kind)
    && (!tag || s.tag.toLowerCase() === tag)
    && (!task || (s.taskId ?? '').toLowerCase().startsWith(task) || s.task.toLowerCase().includes(task)));
  return listOut(L, rows, args, json, now, command, pg, 'Sessions', (s) =>
    `${s.startAt.slice(0, 16).replace('T', ' ')} ${String(s.minutes).padStart(4)}m ${s.kind === 'work' ? `${s.task || '(no task)'} [${s.tag}]${s.session ? '' : ' (short)'}${s.inPlan ? ' · in plan' : ''} · #${s.indexInDay} of the day, ${s.minSinceLastBreak}m since a break` : 'break'}  #${s.id}`,
  ['krnl analytics series --by span', 'krnl analytics explain sessions']);
}

// ── tasks (F9) ──────────────────────────────────────────────────────────────

function tasks(ctx: InsightCtx, range: ReadRange, args: readonly string[], json: boolean, now: number, command: string, pg: { limit: number; offset: number }): SysResult {
  const L = loadInsight(ctx, range);
  let rows = taskRows(L);
  if (hasFlag(args, 'open')) rows = rows.filter((r) => !r.done);
  if (hasFlag(args, 'done')) rows = rows.filter((r) => r.done);
  const both = rows.filter((r) => r.ratio !== null);
  const acc = median(both.map((r) => r.ratio!));
  return listOut(L, rows, args, json, now, command, pg, 'Tasks', (r) =>
    `${r.done ? '✓' : ' '} ${r.task.slice(0, 30).padEnd(30)} plan ${r.plannedMin ? fmtMin(r.plannedMin) : '-'} · spent ${fmtMin(r.trackedMin)}${r.ratio !== null ? ` ×${r.ratio}` : ''}${r.dueOn ? ` · due ${r.dueOn}${r.metDeadline === false ? ' (late)' : r.overdue ? ' (overdue)' : ''}` : ''}${r.deleted ? ' (deleted)' : ''}`,
  ['krnl analytics explain accuracy'], { notes: acc === null ? [] : [`estimate accuracy ×${round2(acc)} (median spent ÷ planned over ${both.length} tasks)`] });
}

// ── habits (F10) ────────────────────────────────────────────────────────────

function habits(ctx: InsightCtx, range: ReadRange, args: readonly string[], json: boolean, now: number, command: string): SysResult {
  const L = loadInsight(ctx, range);
  const ref = flagOf(args, 'habit')?.toLowerCase();
  const rows = habitRows(L).filter((h) => !ref || h.id.startsWith(ref) || h.name.toLowerCase() === ref || h.name.toLowerCase().includes(ref));
  if (ref && rows.length === 0) return fail(`no habit "${ref}" (see: krnl habit list)`);
  const env = envelope({ command, range, now, data: { habits: rows }, sources: sourcesOf(L, false), more: ['krnl analytics series --by day --sources habits,events,focus --fields date,dow,habitsMissed,firstEventAt,focusMin', 'krnl analytics explain habitsDue'] });
  return out(env, json, () => renderText(env, 'Habits', rows.map((h) => ({
    title: h.name,
    lines: [
      `${habitDoneText(h)}${h.perWeek ? ` · target ${h.perWeek} a week` : ''} · streak ${h.current} (best ${h.best}) ${h.unit}s`,
      `by weekday done/due: ${DOW.map((d, i) => `${d} ${h.doneByDow[i]}/${h.dueByDow[i]}`).join(' ')}`,
      ...(h.missed.length ? [`missed: ${h.missed.slice(-14).join(', ')}${h.missed.length > 14 ? ` (and ${h.missed.length - 14} earlier, in --json)` : ''}`] : []),
    ],
  }))));
}

// ── tags (F11) ──────────────────────────────────────────────────────────────

function tags(ctx: InsightCtx, range: ReadRange, json: boolean, now: number, command: string): SysResult {
  const L = loadInsight(ctx, range);
  const rows = tagRows(L);
  const env = envelope({ command, range, now, data: { tags: rows }, sources: sourcesOf(L, false), notes: qualityNotes(L), more: ['krnl analytics sessions --tag <tag>', 'krnl analytics explain tag'] });
  return out(env, json, () => renderText(env, 'Time by tag', [{ title: 'Tags', lines: rows.length ? rows.map((r) => `${r.tag.padEnd(12)} ${fmtMin(r.focusMin).padStart(6)} (${Math.round(r.tagShare * 100)}%) · ${r.spans} spans · ${r.tasksDone} done`) : ['no recorded work'] }]));
}

// ── patterns (F12) ──────────────────────────────────────────────────────────

const METRICS = ['focusMin', 'tasksDone', 'habitsDone', 'sessions'] as const;
type Metric = typeof METRICS[number];

export function patternsData(L: Loaded, metric: Metric): { metric: Metric; dow: Array<{ dow: number; focusMin: number; tasksDone: number; habitsDone: number; sessions: number }>; hour: Array<{ hour: number; focusMin: number; tasksDone: number; sessions: number }>; grid: number[][]; month: Array<{ month: number; focusMin: number; tasksDone: number; habitsDone: number; sessions: number }>; best: { dow: number | null; hour: number | null } } {
  const dow = DOW.map((_, i) => ({ dow: i, focusMin: 0, tasksDone: 0, habitsDone: 0, sessions: 0 }));
  const hour = Array.from({ length: 24 }, (_, h) => ({ hour: h, focusMin: 0, tasksDone: 0, sessions: 0 }));
  const month = Array.from({ length: 12 }, (_, m) => ({ month: m + 1, focusMin: 0, tasksDone: 0, habitsDone: 0, sessions: 0 }));
  const grid = DOW.map(() => new Array<number>(24).fill(0));
  const inR = (d: string): boolean => d >= L.range.from && d <= L.range.to;
  const dowOfD = (d: string): number => (new Date(`${d}T00:00:00`).getDay() + 6) % 7;
  const monOf = (d: string): number => Number(d.slice(5, 7)) - 1;
  for (const s of L.spans) {
    if (s.kind !== 'work') continue;
    const a = Date.parse(s.startAt); const b = Date.parse(s.endAt);
    for (const p of minutesByHour(a, b)) {
      if (!inR(p.date)) continue;
      const w = dowOfD(p.date);
      dow[w]!.focusMin += p.min; hour[p.hour]!.focusMin += p.min; month[monOf(p.date)]!.focusMin += p.min;
      if (metric === 'focusMin') grid[w]![p.hour]! += p.min;
    }
    if (s.session) {
      const end = new Date(Math.max(a, b - 1));
      const d = localYMD(end);
      if (inR(d)) {
        const w = dowOfD(d);
        dow[w]!.sessions += 1; hour[end.getHours()]!.sessions += 1; month[monOf(d)]!.sessions += 1;
        if (metric === 'sessions') grid[w]![end.getHours()]! += 1;
      }
    }
  }
  for (const c of L.completions) {
    const t = new Date(Date.parse(c.completedAt)); const d = localYMD(t);
    if (!inR(d)) continue;
    const w = dowOfD(d);
    dow[w]!.tasksDone += 1; hour[t.getHours()]!.tasksDone += 1; month[monOf(d)]!.tasksDone += 1;
    if (metric === 'tasksDone') grid[w]![t.getHours()]! += 1;
  }
  for (const h of L.habits) for (const d of h.log ?? []) {
    if (!inR(d)) continue;
    dow[dowOfD(d)]!.habitsDone += 1; month[monOf(d)]!.habitsDone += 1;
  }
  const r = (x: number): number => Math.round(x);
  const dowR = dow.map((x) => ({ ...x, focusMin: r(x.focusMin) }));
  const hourR = hour.map((x) => ({ ...x, focusMin: r(x.focusMin) }));
  const pick = (xs: ReadonlyArray<Record<string, number>>, key: string, idKey: string): number | null => {
    let best = 0; let id: number | null = null;
    for (const x of xs) if ((x[key] ?? 0) > best) { best = x[key]!; id = x[idKey]!; }
    return id;
  };
  return {
    metric,
    dow: dowR,
    hour: hourR,
    grid: grid.map((row) => row.map(r)),
    month: month.map((x) => ({ ...x, focusMin: r(x.focusMin) })),
    best: { dow: pick(dowR, metric, 'dow'), hour: metric === 'habitsDone' ? null : pick(hourR, metric, 'hour') },
  };
}

function patterns(ctx: InsightCtx, range: ReadRange, args: readonly string[], json: boolean, now: number, command: string): SysResult {
  const metric = (flagOf(args, 'metric') ?? 'focusMin') as Metric;
  if (!METRICS.includes(metric)) return fail(`--metric must be ${METRICS.join(', ')}`);
  const L = loadInsight(ctx, range);
  const data = patternsData(L, metric);
  const env = envelope({ command, range, now, data, sources: sourcesOf(L, false), notes: ['habit ticks have no time: they are in dow and month only', `grid is weekday (rows, Mon first) × hour (columns) of ${metric}`], more: ['krnl analytics series --by hour --range 14', 'krnl analytics explain join'] });
  const v = (x: Record<string, number>): string => (metric === 'focusMin' ? fmtMin(x[metric] ?? 0) : String(x[metric] ?? 0));
  return out(env, json, () => renderText(env, `Patterns of ${metric}`, [
    { title: 'Weekdays', lines: [data.dow.map((d) => `${DOW[d.dow]} ${v(d)}`).join(' · ')] },
    { title: 'Hours', lines: metric === 'habitsDone' ? ['habit ticks have no time'] : [data.hour.filter((h) => (h as unknown as Record<string, number>)[metric]! > 0).map((h) => `${String(h.hour).padStart(2, '0')} ${v(h as unknown as Record<string, number>)}`).join(' · ') || 'nothing'] },
    { title: 'Best', lines: [`${data.best.dow === null ? '-' : DOW[data.best.dow]}${data.best.hour === null ? '' : `, around ${String(data.best.hour).padStart(2, '0')}:00`}`] },
  ]));
}

// ── series (F13) ────────────────────────────────────────────────────────────

const DAY_COLS: Record<Source, string[]> = {
  focus: ['focusMin', 'sessions', 'spans', 'firstFocusAt', 'lastFocusAt', 'longestSpanMin'],
  breaks: ['breakMin'],
  tasks: ['tasksDone'],
  plans: ['plannedMin', 'plannedTasks', 'plannedDoneShare'],
  habits: ['habitsDone', 'habitsDue', 'habitsMissed'],
  events: ['eventsMin', 'eventCount', 'firstEventAt'],
  linked: ['eventsMin', 'eventCount', 'firstEventAt'],
  health: [],
};
const SPAN_COLS: Record<Source, string[]> = {
  focus: [], breaks: [], tasks: [], health: [],
  plans: ['inPlan', 'plannedMin'],
  habits: [],
  events: ['eventsMinBefore'],
  linked: ['eventsMinBefore'],
};
const HOUR_COLS: Record<Source, string[]> = {
  focus: ['focusMin'], breaks: ['breakMin'], tasks: ['tasksDone'], plans: ['inPlan'], habits: [], events: ['eventsMin'], linked: ['eventsMin'], health: [],
};

export function parseSources(args: readonly string[]): Source[] | string {
  const raw = listFlag(args, 'sources', true);
  if (!raw) return DEFAULT_SOURCES;
  const bad = raw.filter((s) => !(SOURCES as readonly string[]).includes(s));
  if (bad.length) return `unknown source ${bad.join(', ')} (use: ${SOURCES.join(', ')})`;
  return raw as Source[];
}

function series(ctx: InsightCtx, range: ReadRange, args: readonly string[], json: boolean, now: number, command: string, pg: { limit: number; offset: number }): SysResult {
  const by = flagOf(args, 'by') ?? 'day';
  if (by !== 'day' && by !== 'hour' && by !== 'span') return fail('--by must be day, hour or span');
  if (by === 'hour' && range.days > 14) return fail(`--by hour takes at most 14 days a call (this range is ${range.days}); use --from/--to`);
  const src = parseSources(args);
  if (typeof src === 'string') return fail(src);
  const linked = src.includes('linked');
  const L = loadInsight(ctx, range, { linked });
  const notes: string[] = [];
  const wantsHealth = src.includes('health');
  const access = wantsHealth ? healthAccess(ctx) : null;
  const hj = access && canRead(access) ? loadHealthJoin(ctx, range, by === 'hour') : null;
  const an = access ? accessNote(access) : null;
  if (an) notes.push(an);
  const keep = (cols: Record<Source, string[]>, base: string[]): Set<string> => new Set([...base, ...src.flatMap((s) => cols[s])]);
  let rows: Array<Record<string, unknown>>;
  if (by === 'day') {
    const k = keep(DAY_COLS, ['date', 'dow']);
    rows = dayRows(L).map((r) => ({ ...Object.fromEntries(Object.entries(r).filter(([c]) => k.has(c))), ...(hj ? (hj.day.get(r.date) ?? {}) : {}) }));
  } else if (by === 'hour') {
    const k = keep(HOUR_COLS, ['date', 'hour']);
    const base = hourRows(L);
    if (hj) {
      // Hours with only body data (no work, events or plan) still count when health is asked for.
      const have = new Set(base.map((r) => `${r.date}|${r.hour}`));
      for (const d of datesOf(range)) for (let h = 0; h < 24; h++) {
        const c = hj.hour(d, h);
        if (!have.has(`${d}|${h}`) && (c.medianHrBpm !== null || c.steps > 0)) base.push({ date: d, hour: h, focusMin: 0, breakMin: 0, tasksDone: 0, eventsMin: 0, inPlan: false });
      }
      base.sort((x, y) => x.date.localeCompare(y.date) || x.hour - y.hour);
    }
    rows = base.map((r) => ({ ...Object.fromEntries(Object.entries(r).filter(([c]) => k.has(c))), ...(hj ? hj.hour(r.date, r.hour) : {}) }));
  } else {
    const kinds = new Set<string>([...(src.includes('focus') ? ['work'] : []), ...(src.includes('breaks') ? ['break'] : [])]);
    const k = keep(SPAN_COLS, ['id', 'kind', 'date', 'dow', 'hour', 'startAt', 'endAt', 'minutes', 'taskId', 'task', 'tag', 'session', 'indexInDay', 'minSinceLastBreak', 'focusMinBefore']);
    if (wantsHealth && kinds.size === 0) kinds.add('work');
    rows = L.spans.filter((s: SpanRow) => kinds.has(s.kind)).map((r) => ({ ...Object.fromEntries(Object.entries(r).filter(([c]) => k.has(c))), ...(hj && r.kind === 'work' ? (hj.span.get(r.id) ?? {}) : {}) }));
  }
  return listOut(L, rows, args, json, now, command, pg, `Series by ${by}`, (r) => Object.values(r).map((v) => (Array.isArray(v) ? v.join(';') : String(v))).join(' · '),
    ['krnl analytics explain join', 'krnl analytics explain hypotheses'], { notes, sources: { ...sourcesOf(L, linked, ctx.hideGoogle === true), health: access ?? 'not asked' }, demo: hj?.demo ?? false });
}

// ── timeline (F14) ──────────────────────────────────────────────────────────

function timeline(ctx: InsightCtx, range: ReadRange, args: readonly string[], json: boolean, now: number, command: string, pg: { limit: number; offset: number }): SysResult {
  const src = parseSources(args);
  if (typeof src === 'string') return fail(src);
  const linked = src.includes('linked');
  const L = loadInsight(ctx, range, { linked });
  const fields = listFlag(args, 'fields') ?? [];
  const titles = fields.includes('title');
  const rows = timelineRows(L, titles);
  const access = src.includes('health') ? healthAccess(ctx) : null;
  const tnotes: string[] = [];
  let tdemo = false;
  if (access && canRead(access)) {
    const hj = loadHealthJoin(ctx, range, false);
    tdemo = hj.demo;
    for (const n of hj.nights) rows.push({ at: isoLocal(n.startMs), date: n.date, type: 'night', text: `slept until ${isoLocal(n.endMs).slice(11, 16)}`, minutes: n.minutes });
    rows.sort((a, b) => (a.at ?? `${a.date}T00`).localeCompare(b.at ?? `${b.date}T00`));
  } else if (access) tnotes.push(accessNote(access)!);
  // `--fields title` only asks for linked event titles; other names pick columns.
  const rest = fields.filter((f) => f !== 'title');
  const listArgs = args.filter((a, i) => !(a === '--fields' || a.startsWith('--fields=') || (i > 0 && args[i - 1] === '--fields')));
  if (rest.length) listArgs.push('--fields', rest.join(','));
  return listOut(L, rows as unknown as Array<Record<string, unknown>>, listArgs, json, now, command, { limit: Math.max(pg.limit, 200), offset: pg.offset }, 'Timeline', (r) => {
    const x = r as unknown as { at: string | null; date: string; type: string; text: string; minutes?: number };
    return `${x.at ? x.at.slice(0, 16).replace('T', ' ') : `${x.date} (any time)`}  ${x.type.padEnd(11)} ${x.text}${x.minutes !== undefined ? ` · ${x.minutes}m` : ''}`;
  }, ['krnl analytics sessions', 'krnl analytics days'], { sources: { ...sourcesOf(L, linked, ctx.hideGoogle === true), health: access ?? 'not asked' }, notes: tnotes, demo: tdemo });
}


/**
 * A habit's check-ins in words (0.21.1): the rate counts check-ins on due days, so say that, and
 * name the ones on other days apart ("1 done of 4 due (0%)" read as a wrong sum).
 */
export function habitDoneText(h: { done: number; doneOnDue: number; due: number; rate: number | null }): string {
  if (!h.due) return `${h.done} done`;
  const extra = h.done - h.doneOnDue;
  const pct = h.rate === null ? '' : ` (${Math.round(h.rate * 100)}%)`;
  return `${h.doneOnDue} of ${h.due} due days done${pct}${extra > 0 ? ` · ${extra} more on other days` : ''}`;
}
