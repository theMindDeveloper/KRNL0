// What `krnl coach …` prints (study-coach F32, F34): the krnl.read/1 envelope
// of the analytics CLI standard (analytics-cli.md §2.3) and short texts. Pure.

import { COACH_PARAMS, type CoachParamId } from './params';
import type { CoachOutput, CoachSuggestion } from './types';
import { hhmm } from './words';

export interface ReadEnvelope<T> {
  schema: 'krnl.read/1';
  command: string;
  range: { from: string; to: string; days: number; tz: string } | null;
  generatedAt: string;
  sources: Record<string, string>;
  demo: boolean;
  data: T;
  units: Record<string, string>;
  notes: string[];
  more: string[];
  truncated: null;
}

export function envelope<T>(command: string, data: T, o: { generatedAt: string; demo: boolean; sources: Record<string, string>; notes?: string[]; more?: string[]; units?: Record<string, string>; range?: ReadEnvelope<T>['range'] }): ReadEnvelope<T> {
  return { schema: 'krnl.read/1', command, range: o.range ?? null, generatedAt: o.generatedAt, sources: o.sources, demo: o.demo, data, units: o.units ?? {}, notes: o.notes ?? [], more: o.more ?? [], truncated: null };
}

export const HEALTH_WITHHELD_NOTE = 'Suggestions from your health data are hidden from the assistant until you allow it.';

/** The AI's rules, inline in every brief (R §6, §5.1, §5.3). */
export const AI_RULES = [
  'Answer in words (calm, steady, high, very high; hours and minutes). No bpm, HRV, sleep stages or "stress".',
  'The engine decides what is true of the user; you may only suggest that something is worth testing. Never compute a statistic from this text.',
  'Never name a condition, never predict how the user will do, never guess a cause.',
  'Apply a suggestion\'s actions only after the user says yes.',
  'If the user says they are not okay, stop coaching, respond with care and point to someone they trust, a counselling service or a doctor; in danger, 112 or the local emergency number.',
];

const line = (s: CoachSuggestion): string => `- [${s.kind}] ${s.text}\n  Why: ${s.why}\n  Confidence: ${s.confidence}${s.actions?.length ? `\n  Try it: ${s.actions.map((a) => `${a.label} → \`${a.command}\``).join('; ')}` : ''}\n  More: \`krnl coach why ${s.id}\``;

export function coachText(o: CoachOutput): string {
  const out: string[] = [];
  if (o.demo) out.push('(demo data)');
  if (o.status === 'off') out.push('The coach is off. `krnl coach on` turns it on.');
  else if (o.status === 'learning' && o.learning) out.push(`Still getting to know your days (${o.learning.days} of ${o.learning.needDays}).`);
  else if (!o.suggestions.length) out.push('Nothing to suggest right now.');
  for (const s of o.suggestions) out.push(line(s));
  for (const x of o.checks.filter((q) => q.status === 'running')) out.push(`Checking: ${x.arms.b} against ${x.arms.a} (${x.design}), ${x.progress.have} of ${x.progress.need} ${x.progress.unit}${x.today ? `; today: ${x.today === 'a' ? x.arms.a : x.arms.b}` : ''}.`);
  if (o.withheld.length) out.push(HEALTH_WITHHELD_NOTE);
  return out.join('\n');
}

export function listText(o: CoachOutput): string {
  const out = [coachText(o)];
  if (o.watch.length) out.push('', 'Something to watch (not sure enough to offer):', ...o.watch.map((s) => `- [${s.kind}] ${s.text}`));
  if (o.silent?.length) out.push('', 'Silent:', ...o.silent.map((s) => `- ${s.kind}: ${s.reason} (${s.detail})`));
  return out.join('\n');
}

export function whyText(s: CoachSuggestion): string {
  return [
    `${s.name} [${s.kind}]`, s.text, `Why: ${s.why}`,
    `Grades: science ${s.grades.science}, signal ${s.grades.signal}. Confidence: ${s.confidence}.`,
    `Checked by: ${s.check.design}, on ${s.check.outcome} (a difference of ${s.check.threshold} ${s.check.unit} counts).`,
    'Evidence:', ...s.evidence.map((e) => `- ${e.metric} = ${e.value} ${e.unit} (n ${e.n}, ${e.range.from} to ${e.range.to}) · \`${e.command}\``),
    'Inputs:', ...Object.entries(s.details).map(([k, v]) => `- ${k}: ${typeof v === 'number' ? Math.round(v * 1000) / 1000 : JSON.stringify(v)}`),
  ].join('\n');
}

export function baselinesText(o: CoachOutput): string {
  if (!o.baselines.length) return 'No usual values yet.';
  return o.baselines.map((b) => {
    const v = typeof b.value === 'number' && b.unit === 'min after midnight' ? hhmm(b.value) : `${b.value} ${b.unit}`;
    return `${b.label}: ${v} (n ${b.n}, ${b.window})`;
  }).join('\n');
}

export function explainText(id?: string): string {
  const rows = Object.entries(COACH_PARAMS) as Array<[CoachParamId, (typeof COACH_PARAMS)[CoachParamId]]>;
  const pick = id ? rows.filter(([k]) => k.toLowerCase().includes(id.toLowerCase().replace('-', ''))) : rows;
  if (!pick.length) return `No threshold matches "${id}". \`krnl coach explain\` lists them all.`;
  return pick.map(([k, p]) => `${k} = ${Math.round(p.value * 1000) / 1000} ${p.unit} · ${p.what} · source: ${p.source}`).join('\n');
}

export function briefText(o: CoachOutput, coverage: Record<string, number | string>): string {
  const out: string[] = ['# Coach brief', ''];
  out.push('## Coverage', ...Object.entries(coverage).map(([k, v]) => `- ${k}: ${v}`), `- status: ${o.status}${o.learning ? ` (${o.learning.days} of ${o.learning.needDays} days)` : ''}`, `- tier: ${o.tier}`, '');
  out.push('## Your usual', baselinesText(o), '');
  out.push('## Suggestions', ...(o.suggestions.length ? o.suggestions.map(line) : ['- none right now']), '');
  if (o.watch.length) out.push('## Something to watch (medium confidence, no offer)', ...o.watch.map((s) => `- [${s.kind}] ${s.text}`), '');
  if (o.silent?.length) out.push('## Silent and why (do not raise these yourself)', ...o.silent.map((s) => `- ${s.kind}: ${s.reason} (${s.detail})`), '');
  out.push('## Checks', ...(o.checks.length ? o.checks.map((x) => `- ${x.kind} ${x.design}: ${x.status}${x.verdict ? `, ${x.verdict.result}: ${x.verdict.words}` : `, ${x.progress.have} of ${x.progress.need} ${x.progress.unit}`}`) : ['- none']), '');
  out.push('## Rules for you', ...AI_RULES.map((r) => `- ${r}`));
  if (o.withheld.length) out.push('', HEALTH_WITHHELD_NOTE);
  out.push('', 'More: `krnl coach why <id>`, `krnl coach baselines`, `krnl coach explain`, `krnl analytics series --by day`');
  return out.join('\n');
}
