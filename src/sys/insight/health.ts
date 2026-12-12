// Health columns inside analytics reads (Decision 74 F16, F17): only when the
// read names `health`, and only with the user's OK when an assistant asks.
// The finest grain is a span or an hour of a day, never a minute.

import { HealthStore, healthDirOf } from '../../main/health/store';
import { loadHealthReport, localStart } from '../../main/health/report';
import { prepare } from '../../shared/health/engine';
import { utcDateOf } from '../../shared/health/minutes';
import { DAY_MS, MINUTE_MS } from '../../shared/health/types';
import { localYMD } from '../../shared/ymd';
import type { ReadRange } from '../../shared/insight/envelope';
import type { InsightCtx } from './data';

/** 'user' = the user ran it; the rest is the assistant consent state (health-biometrics F17). */
export type HealthAccess = 'user' | 'allowed' | 'denied' | 'unasked';

export function healthAccess(ctx: InsightCtx): HealthAccess {
  if (!ctx.byAssistant) return 'user';
  const st = new HealthStore(healthDirOf(ctx.boardPath)).readState();
  if (st.assistant === 'allowed') return 'allowed';
  if (st.assistant === 'denied') return 'denied';
  ctx.requestHealthConsent?.();
  return 'unasked';
}

export const canRead = (a: HealthAccess): boolean => a === 'user' || a === 'allowed';

export function accessNote(a: HealthAccess): string | null {
  if (a === 'unasked') return 'health left out: the user has not been asked yet. Ask them once, in one sentence, whether you may read their health data (it goes to their AI provider); KRNL0 shows them the same question. Never run `krnl health assistant allow` yourself.';
  if (a === 'denied') return 'health left out: the user chose not to share their health data. Do not ask again.';
  return null;
}

export interface HealthDayCols { sleepMin: number | null; readiness: string; readinessScore: number | null; restingHrBpm: number | null; hrvMs: number | null; meanLoad: number | null; scoredSessions: number }
export interface HealthSpanCols { load: number | null; band: string | null; elevation: number | null; drift: number | null; recovery: number | null; coverage: number | null; healthStatus: string | null; sleepMinBefore: number | null; readiness: string | null }
export interface HealthHourCols { medianHrBpm: number | null; steps: number; stillMin: number }

export interface HealthJoin {
  demo: boolean;
  day: Map<string, HealthDayCols>;
  span: Map<string, HealthSpanCols>;
  hour: (date: string, hour: number) => HealthHourCols;
  nights: Array<{ date: string; startMs: number; endMs: number; minutes: number }>;
}

export function loadHealthJoin(ctx: InsightCtx, range: ReadRange, withHours: boolean): HealthJoin {
  const now = ctx.now?.() ?? Date.now();
  const { report, store, spans } = loadHealthReport(ctx.boardPath, range.from, range.to, now);
  const day = new Map<string, HealthDayCols>();
  for (const d of report.days) {
    day.set(d.date, { sleepMin: d.sleepMin, readiness: d.readiness.state, readinessScore: d.readiness.score, restingHrBpm: d.restingHr, hrvMs: d.hrv, meanLoad: d.meanLoad, scoredSessions: d.scored });
  }
  const span = new Map<string, HealthSpanCols>();
  for (const s of report.sessions) {
    const date = localYMD(new Date(Date.parse(s.start)));
    const dd = day.get(date);
    span.set(s.id, { load: s.load, band: s.band, elevation: s.elevation, drift: s.drift, recovery: s.recovery, coverage: s.coverage, healthStatus: s.status, sleepMinBefore: dd?.sleepMin ?? null, readiness: dd?.readiness ?? null });
  }
  const daily = store.readDaily();
  const nights: HealthJoin['nights'] = [];
  for (const date of day.keys()) {
    const sl = daily.days[date]?.sleep;
    if (!sl) continue;
    const a = Date.parse(sl.start); const b = Date.parse(sl.end);
    if (Number.isFinite(a) && Number.isFinite(b)) nights.push({ date, startMs: a, endMs: b, minutes: sl.minutesAsleep });
  }
  let hour: HealthJoin['hour'] = () => ({ medianHrBpm: null, steps: 0, stillMin: 0 });
  if (withHours) {
    const a = localStart(range.from);
    const b = localStart(range.to) + DAY_MS;
    const p = prepare({ days: store.readDays(utcDateOf(a - DAY_MS), utcDateOf(b + DAY_MS)), daily, spans }, a, b);
    const cells = new Map<string, { hr: number[]; steps: number; still: number }>();
    for (let i = 0; i < p.series.length; i++) {
      const t = p.series.start + i * MINUTE_MS;
      const dt = new Date(t);
      const k = `${localYMD(dt)}|${dt.getHours()}`;
      const c = cells.get(k) ?? { hr: [], steps: 0, still: 0 };
      cells.set(k, c);
      const hr = p.series.hr[i]!; const st = p.series.steps[i]!;
      if (Number.isFinite(hr)) c.hr.push(hr);
      if (Number.isFinite(st)) c.steps += st;
      if (p.still[i]) c.still += 1;
    }
    hour = (date, h) => {
      const c = cells.get(`${date}|${h}`);
      if (!c) return { medianHrBpm: null, steps: 0, stillMin: 0 };
      const v = [...c.hr].sort((x, y) => x - y);
      return { medianHrBpm: v.length ? Math.round(v[Math.floor(v.length / 2)]!) : null, steps: Math.round(c.steps), stillMin: c.still };
    };
  }
  return { demo: report.demo, day, span, hour, nights };
}
