// Time-log spans as the health analytics need them. Pure.

import type { FoldedSpan } from '../timelog';
import type { WorkSpan } from './types';

export function workSpansOf(spans: readonly FoldedSpan[]): WorkSpan[] {
  const out: WorkSpan[] = [];
  for (const s of spans) {
    const start = Date.parse(s.startedAt);
    const end = Date.parse(s.endedAt);
    if (!Number.isFinite(start) || !(end > start)) continue;
    out.push({ id: s.spanId, taskId: s.taskId, label: s.taskText, tag: s.tag, kind: s.kind, start, end });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** A pause shorter than this does not split a block (the coach's blockGapMin). */
export const BLOCK_GAP_MIN = 3;

/** Two work spans belong to the same task: the same task id, or with no task the same name. */
const sameTask = (a: WorkSpan, b: WorkSpan): boolean => (a.taskId !== null || b.taskId !== null ? a.taskId === b.taskId : a.label === b.label);

/**
 * health-biometrics F70: a block paused and resumed is one session. The timer
 * records each piece between pauses as its own span; work spans of the same
 * task with a gap under `gapMin` minutes are joined (the first piece's id, or
 * the running timer's id when it is one of them), so scoring, the day's rows,
 * Focused and the session list see the block the person worked, as the
 * coach's blocks do. Other spans pass through. Raw spans stay in the time log.
 */
export function joinBlocks(spans: readonly WorkSpan[], gapMin = BLOCK_GAP_MIN, liveId = 'live'): WorkSpan[] {
  const work = spans.filter((s) => s.kind === 'work').slice().sort((a, b) => a.start - b.start);
  const out: WorkSpan[] = [];
  for (const s of work) {
    const prev = out[out.length - 1];
    if (prev && sameTask(prev, s) && s.start - prev.end < gapMin * 60_000) {
      const worked = (prev.worked ?? prev.end - prev.start) + (s.end - s.start);
      out[out.length - 1] = { ...prev, id: s.id === liveId ? liveId : prev.id, end: Math.max(prev.end, s.end), worked };
    } else out.push({ ...s });
  }
  return [...out, ...spans.filter((s) => s.kind !== 'work')].sort((a, b) => a.start - b.start);
}

/**
 * Minutes of work inside [from, to): the union of the work spans, so time
 * logged twice (a timer and the same hour logged by hand, or a duplicate)
 * counts once (F74), and a span over midnight counts only its part in the day.
 */
export function workMinutesIn(spans: readonly WorkSpan[], from: number, to: number): number {
  const parts = spans.filter((s) => s.kind === 'work').map((s) => [Math.max(s.start, from), Math.min(s.end, to)] as const).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let ms = 0, a = -Infinity, b = -Infinity;
  for (const [s, e] of parts) {
    if (s > b) { if (b > a) ms += b - a; a = s; b = e; } else b = Math.max(b, e);
  }
  if (b > a) ms += b - a;
  return ms / 60_000;
}
