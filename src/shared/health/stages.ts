// Sleep stages through the night (health-biometrics F89): how the sync keeps
// them, and reads them back for the charts. Pure.
//
// Kept as one short text per night, a letter and its minutes in order:
// "a6l22d41l18r12…" (a awake, r REM, l light, d deep), from the night's start.

import type { DailyHealth } from './types';

export type SleepStage = 'a' | 'r' | 'l' | 'd';
export const STAGES: readonly SleepStage[] = ['a', 'r', 'l', 'd'];
export const STAGE_NAME: Record<SleepStage, string> = { a: 'Awake', r: 'REM', l: 'Light', d: 'Deep' };

/** A stage from `from` to `to`, in minutes after the night's start. */
export interface StageSpan { stage: SleepStage; from: number; to: number }

const OF_GOOGLE: Record<string, SleepStage> = { AWAKE: 'a', REM: 'r', LIGHT: 'l', DEEP: 'd' };
const MAX_MIN = 24 * 60;

/** Google's segments as the short text; null when the night has no real stages (a "classic" sleep). */
export function encodeStages(segments: ReadonlyArray<{ start: number; end: number; type: string }>, nightStart: number, nightEnd: number): string | null {
  const total = Math.min(MAX_MIN, Math.round((nightEnd - nightStart) / 60_000));
  const minute = (ms: number): number => Math.max(0, Math.min(total, Math.round((ms - nightStart) / 60_000)));
  const list = segments
    .map((s) => ({ stage: OF_GOOGLE[s.type], from: minute(s.start), to: minute(s.end) }))
    .filter((s): s is StageSpan => s.stage !== undefined && s.to > s.from)
    .sort((a, b) => a.from - b.from);
  if (!list.some((s) => s.stage !== 'a')) return null;
  const out: StageSpan[] = [];
  let at = 0;
  const add = (stage: SleepStage, to: number): void => {
    if (to <= at) return;
    const last = out[out.length - 1];
    if (last?.stage === stage) last.to = to; else out.push({ stage, from: at, to });
    at = to;
  };
  for (const s of list) {
    // A gap says nothing: the stage before it goes on (Google's list has none).
    if (s.from > at) add(out[out.length - 1]?.stage ?? 'a', s.from);
    add(s.stage, s.to);
  }
  if (at < total) add(out[out.length - 1]!.stage, total);
  return out.map((s) => `${s.stage}${s.to - s.from}`).join('');
}

export function decodeStages(text: unknown): StageSpan[] {
  if (typeof text !== 'string' || text.length > 4000 || !/^(?:[arld]\d{1,4})+$/.test(text)) return [];
  const out: StageSpan[] = [];
  let at = 0;
  for (const m of text.matchAll(/([arld])(\d+)/g)) {
    const to = Math.min(MAX_MIN, at + Number(m[2]));
    if (to > at) out.push({ stage: m[1] as SleepStage, from: at, to });
    at = to;
  }
  return out;
}

/** The stages of a stored night, or undefined (another night's, or none). */
export const stagesOf = (d: DailyHealth): string | undefined => (d.sleep && d.stages?.start === d.sleep.start ? d.stages.seq : undefined);

/** Minutes per stage. */
export function stageMinutes(spans: readonly StageSpan[]): Record<SleepStage, number> {
  const out: Record<SleepStage, number> = { a: 0, r: 0, l: 0, d: 0 };
  for (const s of spans) out[s.stage] += s.to - s.from;
  return out;
}

/** How much of the band's width a stage takes: the deeper the sleep, the wider. */
const WIDTH: Record<SleepStage, number> = { a: 0.36, r: 0.6, l: 0.79, d: 1 };
/** Minutes over which the band's edge turns from one width into the next, unless the drawing asks for more. */
export const SOFT = 5;

/**
 * The band's width (0 to 1) at a minute of the night, as one soft line: every
 * stage near the minute counts, the nearer the more, so the edge has no corner
 * at any zoom. Only the edge is softened; the colours change where the stage does.
 */
export function bandWidth(spans: readonly StageSpan[], min: number, soft = SOFT): number {
  const upTo = (x: number): number => 1 / (1 + Math.exp((-1.7 * (x - min)) / soft));
  let width = WIDTH.a; // before falling asleep and after getting up: awake
  for (const s of spans) {
    if (s.to < min - 8 * soft || s.from > min + 8 * soft) continue;
    width += (WIDTH[s.stage] - WIDTH.a) * (upTo(s.to) - upTo(s.from));
  }
  return width;
}

/** A stretch in one colour: a stage without the minute or two where it meets the next. */
export interface StageBlock { stage: SleepStage; from: number; to: number }
/** The stages between two minutes, each keeping its colour but for `blend` minutes (a quarter of a short one) at its ends. */
export function stageBlocks(spans: readonly StageSpan[], from: number, to: number, blend: number): StageBlock[] {
  const out: StageBlock[] = [];
  for (const s of spans) {
    const a = Math.max(from, s.from);
    const b = Math.min(to, s.to);
    if (b <= a) continue;
    const e = Math.min(blend, (b - a) / 4);
    out.push({ stage: s.stage, from: a === from ? a : a + e, to: b === to ? b : b - e });
  }
  return out;
}
