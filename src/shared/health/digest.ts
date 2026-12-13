// The AI brief (F12) and the text views of `krnl health …` (F13). A report
// becomes a short, ranked text an assistant can read in one go: status and
// data quality first, then the numbers, then the findings with their
// evidence, then where to dig. Never raw minute lists. Pure.

import { hhmm, meaningOf, type HealthMeaning } from './meaning';
import type { HealthReport, DaySummary } from './engine';
import { fmtH, type Readiness } from './readiness';
import type { SessionBin, SessionScore } from './session';
import type { HealthState } from './types';

export const DISCLAIMER = 'Load is heart rate over your own calm, still baseline, not a measure of how you feel. Caffeine, heat, illness and excitement raise it too. Not medical advice.';

const sign = (n: number | null, unit = ''): string => (n === null ? '–' : `${n > 0 ? '+' : ''}${n}${unit}`);

export function localTime(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const SPARK = '▁▂▃▄▅▆▇█';
/** A text sparkline of elevations (· = no data). */
export function sparkline(values: ReadonlyArray<number | null>, lo = -5, hi = 20): string {
  return values.map((v) => {
    if (v === null) return '·';
    const k = Math.round(((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (SPARK.length - 1));
    return SPARK[k]!;
  }).join('');
}

export function sessionLine(s: SessionScore): string {
  const what = `${s.label || '(no task)'}${s.tag ? ` [${s.tag}]` : ''}`;
  if (s.status !== 'scored') return `${localTime(s.start)}  ${String(s.minutes).padStart(3)}m  ${s.status === 'no-baseline' ? 'no baseline yet' : `not enough heart-rate data (${Math.round(s.coverage * 100)}%)`}  ${what}  #${s.id}`;
  return `${localTime(s.start)}  ${String(s.minutes).padStart(3)}m  load ${String(s.load).padStart(3)} ${s.band!.padEnd(9)} ${sign(s.elevation)} bpm  drift ${sign(s.drift)}/10m  ${what}  #${s.id}`;
}

export function readinessLine(r: Readiness): string {
  if (r.state === 'unknown') return `${r.date}: readiness unknown (${r.reasons.join('; ')})`;
  return `${r.date}: ${r.state} (${r.score}/100): ${r.reasons.join('; ')}`;
}

/** F60: how long the last sync took and how many requests it sent, as " · took 2.4 s, 13 requests". */
export function syncCost(st: Pick<HealthState, 'lastSyncMs' | 'lastSyncRequests'>): string {
  if (st.lastSyncMs === undefined) return '';
  const t = st.lastSyncMs < 1000 ? `${st.lastSyncMs} ms` : `${(st.lastSyncMs / 1000).toFixed(1)} s`;
  return ` · took ${t}${st.lastSyncRequests !== undefined ? `, ${st.lastSyncRequests} request${st.lastSyncRequests === 1 ? '' : 's'}` : ''}`;
}

export function statusLines(st: HealthState, storedDays: number): string[] {
  const lines: string[] = [];
  if (st.demo) lines.push('DEMO DATA: synthetic heart rate and nights (krnl health demo). Run `krnl health forget --yes` to remove.');
  if (!st.connected && !st.demo) lines.push('Not connected. Run `krnl health connect` (shared) or `krnl health setup` (own Google project).');
  if (st.connected) {
    lines.push(`Connected${st.account ? ` as ${st.account}` : ''} (${st.mode === 'own' ? 'your own Google project' : 'KRNL0 shared app'})`);
    if (st.scopes) {
      const off = (['activity', 'sleep', 'settings'] as const).filter((k) => !st.scopes!.includes(k));
      if (off.length) lines.push(`  not allowed at sign-in: ${off.join(', ')} (connect again and tick every box to turn them on)`);
    }
  }
  for (const d of st.devices ?? []) lines.push(`  device: ${d.model}${d.battery !== undefined ? ` · battery ${d.battery}%` : d.batteryStatus ? ` · battery ${d.batteryStatus}` : ''}${d.lastSyncTime ? ` · watch synced ${localTime(d.lastSyncTime)}` : ''}`);
  const unread = Object.entries(st.lastSyncParse ?? {}).filter(([t, c]) => c.raw > 0 && c.parsed === 0 && t !== 'sleep').map(([t]) => t);
  if (unread.length) lines.push(`  could not read: ${unread.join(', ')} (krnl health probe shows what Google sends)`);
  lines.push(`  last KRNL0 sync: ${st.lastSyncAt ? localTime(st.lastSyncAt) : 'never'}${syncCost(st)}${st.lastSyncError ? ` (failed: ${st.lastSyncError})` : ''} · ${storedDays} day${storedDays === 1 ? '' : 's'} stored`);
  return lines;
}

/** F12: the brief, about 60 lines. */
/** The window's answers (F29-F34), in the same words: what the data means for work. */
export function meaningLines(m: HealthMeaning): string[] {
  const L: string[] = ['## What it means for work (the Health window says the same)'];
  L.push(`  today: ${m.verdict.title}${m.verdict.reasons.length ? ` (${m.verdict.reasons.map((x) => x.text).join('; ')})` : ''}`);
  L.push(`  calmest hours: ${m.best ? `${hhmm(m.best.from)} to ${hhmm(m.best.to)} (lowest effort while working; calm is not proof of good work: easy tasks are calm too)` : 'not known yet'}`);
  L.push(`  real break: about every ${m.breakAfter} minutes of work in a row (time on task, not heart rate)${m.stretchMin !== null ? `; usual stretch without a break ${m.stretchMin} min` : ''}`);
  if (m.climbAt !== null) L.push(`  effort usually rises about ${m.climbAt} min into a session (a rise can be the task getting harder or pressure, not tiredness)`);
  if (m.tags.length) L.push(`  effort by kind of work: ${m.tags.map((t) => `${t.tag} ${t.effort}`).join(' · ')}`);
  L.push(`  sleep: ${m.sleepNeedH !== null ? `${m.sleepNeedH} h or more (after shorter nights the next day's work ran harder)` : '7 h or more is the general advice; own data not enough yet'}`);
  if (m.advice) L.push(`  now: ${m.advice.lead} ${m.advice.text}`);
  return L;
}

export function briefText(r: HealthReport, st: HealthState, storedDays: number): string {
  const L: string[] = [];
  L.push(`# KRNL0 health brief · ${r.from} → ${r.to}`);
  L.push(DISCLAIMER);
  L.push('');
  if (r.sessions.length) { L.push(...meaningLines(meaningOf(r, r.to))); L.push(''); }
  L.push('## Status');
  L.push(...statusLines(st, storedDays));
  L.push(`  data: heart rate on ${r.quality.daysWithHeartRate} days · ${r.quality.sessions} study sessions, ${r.quality.scored} scored, ${r.quality.insufficient} with too little heart-rate data${r.quality.workCoverage !== null ? ` · ${Math.round(r.quality.workCoverage * 100)}% of study minutes measured still` : ''}`);
  L.push('');
  L.push('## Baseline (you, sitting calmly, not studying, awake)');
  if (!r.baseline.ok) L.push(`  still learning: ${r.baseline.calmMinutes} calm minutes of 120 needed. Sessions are not scored yet.`);
  else {
    L.push(`  calm still heart rate ${r.baseline.centerHr} bpm (spread ±${r.baseline.spread}) from ${r.baseline.calmMinutes} minutes`);
    L.push(`  by time of day: ${r.baseline.blocks.filter((b) => b.centerHr !== null).map((b) => `${b.from} ${b.centerHr}`).join(' · ')}`);
  }
  const last = [...r.days].reverse().find((d) => d.readiness.state !== 'unknown' || d.sleepMin !== null);
  L.push('');
  L.push('## Last night');
  if (!last) L.push('  no night data');
  else {
    const rd = last.readiness;
    L.push(`  ${last.date}: ${rd.state}${rd.score !== null ? ` (${rd.score}/100)` : ''}${last.sleepMin !== null ? ` · slept ${fmtH(last.sleepMin)}` : ''}${last.restingHr !== null ? ` · resting HR ${last.restingHr}` : ''}${last.hrv !== null ? ` · HRV ${last.hrv} ms` : ''}`);
    L.push(`  why: ${rd.reasons.join('; ')}`);
  }
  L.push('');
  L.push('## The range in numbers');
  const scored = r.sessions.filter((s) => s.status === 'scored');
  const focus = r.days.reduce((a, d) => a + d.focusMin, 0);
  const loads = scored.map((s) => s.load!);
  L.push(`  ${fmtH(focus)} of study in ${r.sessions.length} sessions · average load ${loads.length ? Math.round(loads.reduce((a, b) => a + b, 0) / loads.length) : '–'} · ${scored.filter((s) => (s.load ?? 0) >= 50).length} high or very high`);
  L.push('  load scale: +5 bpm over calm = 34, +10 = 57, +20 = 81 · bands calm < 25 ≤ steady < 50 ≤ high < 75 ≤ very high');
  const strained = r.days.filter((d) => d.readiness.state === 'strained').length;
  const known = r.days.filter((d) => d.readiness.state !== 'unknown').length;
  if (known) L.push(`  nights: ${strained} strained of ${known} known`);
  L.push('');
  L.push(`## Findings (${r.findings.length}, strongest first)`);
  if (!r.findings.length) L.push('  none yet: patterns need about two weeks of sessions with the watch on.');
  r.findings.forEach((f, i) => {
    L.push(`  ${i + 1}. [${f.confidence}] ${f.title}`);
    L.push(`     evidence: ${f.evidence}`);
  });
  L.push('');
  L.push('## Most loaded sessions');
  const top = [...scored].sort((a, b) => b.load! - a.load!).slice(0, 3);
  if (!top.length) L.push('  none scored');
  for (const s of top) L.push(`  ${sessionLine(s)}`);
  L.push('');
  L.push('## Load by tag');
  if (!r.tags.length) L.push('  no sessions');
  for (const t of r.tags.slice(0, 8)) L.push(`  ${t.tag.padEnd(12)} ${String(t.sessions).padStart(3)} sessions ${fmtH(t.minutes).padStart(6)}  load ${t.meanLoad === null ? '–' : Math.round(t.meanLoad)}  ${sign(t.meanElevation)} bpm  drift ${sign(t.meanDrift)}/10m`);
  L.push('');
  L.push('## Dig deeper');
  L.push('  krnl health days · sessions [--tag t] · session <#id> · day [date] · insights · explain <metric> · analytics series --sources focus,health · --json for data');
  return L.join('\n');
}

export function binsLine(bins: readonly SessionBin[]): string {
  return sparkline(bins.map((b) => b.elevation));
}

export function sessionDetailText(s: SessionScore): string {
  const L = [sessionLine(s), ''];
  L.push(`  coverage ${Math.round(s.coverage * 100)}% (${s.stillMinutes} still minutes with heart rate) · ${s.steps} steps`);
  if (s.status === 'scored') {
    L.push(`  median ${s.medianHr} bpm vs your calm ${s.baselineHr} → ${sign(s.elevation)} bpm (higher than ${s.abovePct}% of your calm minutes), peak ${sign(s.peak)} · load ${s.load}/100 (${s.band})`);
    L.push(`  warm-up ${sign(s.warmup)} bpm · drift ${sign(s.drift)} bpm per 10 min · recovery after ${s.recovery === null ? '–' : `${s.recovery} bpm down`}`);
  }
  if (s.hrv !== null) L.push(`  daytime HRV ${s.hrv} ms`);
  L.push(`  every 5 min (bpm over calm, ▁ −5 … █ +20): ${binsLine(s.bins)}`);
  L.push(`  ${s.bins.map((b) => `${b.at}′ ${b.elevation === null ? '–' : sign(b.elevation)}`).join(' · ')}`);
  return L.join('\n');
}

export function dayText(d: DaySummary, sessions: readonly SessionScore[], hourly: ReadonlyArray<{ hour: number; hr: number | null; steps: number }>): string {
  const L = [`# ${d.date}`, readinessLine(d.readiness)];
  if (d.sleepMin !== null) L.push(`slept ${fmtH(d.sleepMin)}${d.restingHr !== null ? ` · resting HR ${d.restingHr}` : ''}${d.hrv !== null ? ` · nightly HRV ${d.hrv} ms` : ''}`);
  L.push(`study ${fmtH(d.focusMin)} in ${d.sessions} sessions${d.meanLoad !== null ? ` · average load ${Math.round(d.meanLoad)}` : ''}`);
  L.push('');
  for (const s of sessions) L.push(sessionLine(s));
  L.push('');
  L.push('hour  hr   steps');
  for (const h of hourly) if (h.hr !== null || h.steps) L.push(`${String(h.hour).padStart(2, '0')}:00 ${h.hr === null ? '  – ' : String(Math.round(h.hr)).padStart(4)} ${String(h.steps).padStart(6)}`);
  return L.join('\n');
}
