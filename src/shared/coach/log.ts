// The coach's memory (study-coach F28): `<boardDir>/coach/log.jsonl`, one event
// per line, append-only. Its state is folded from it. Unknown event types (a
// newer app wrote them) and bad lines are skipped (NF8). Pure.

import { z } from 'zod';
import { COACH_KINDS, type CoachKind, type CoachLogEvent, type CoachLogPayload } from './types';
import { hashString } from './stats';

const kind = z.enum(COACH_KINDS);
const iso = z.string().refine((s) => Number.isFinite(Date.parse(s)));
const arm = z.enum(['a', 'b']);

const payloads = [
  z.object({ type: z.literal('shown'), suggestionId: z.string(), kind, subject: z.string(), usesHealth: z.boolean(), text: z.string().optional(), proactive: z.boolean() }),
  z.object({ type: z.literal('heldBack'), suggestionId: z.string(), kind, subject: z.string(), usesHealth: z.boolean() }),
  z.object({ type: z.literal('acted'), suggestionId: z.string(), kind, subject: z.string(), action: z.enum(['tried', 'notNow', 'dontSuggest']), usesHealth: z.boolean() }),
  z.object({ type: z.literal('unmuted'), kind }),
  z.object({ type: z.literal('experiment.started'), experimentId: z.string(), kind, a: z.number(), b: z.number(), startDay: z.string(), order: z.array(arm), weekDays: z.number() }),
  z.object({ type: z.literal('experiment.switch'), experimentId: z.string(), arm, value: z.number() }),
  z.object({ type: z.literal('experiment.stopped'), experimentId: z.string() }),
  z.object({ type: z.literal('verdict'), checkId: z.string(), kind, subject: z.string(), result: z.enum(['helped', 'unclear', 'worse']), words: z.string(), effect: z.number(), interval: z.tuple([z.number(), z.number()]), unit: z.string(), usesHealth: z.boolean() }),
  z.object({ type: z.literal('config.seen'), sessionMin: z.number(), shortBreakMin: z.number(), mode: z.enum(['pomodoro', 'observe']) }),
  z.object({ type: z.literal('revertDue'), suggestionId: z.string(), on: z.string(), command: z.string(), set: z.number().optional() }),
  z.object({ type: z.literal('reverted'), suggestionId: z.string() }),
  z.object({ type: z.literal('dayOff'), day: z.string() }),
  z.object({ type: z.literal('crunch'), until: z.string().nullable() }),
  z.object({ type: z.literal('nudges'), on: z.boolean() }),
  z.object({ type: z.literal('coach'), on: z.boolean() }),
  z.object({ type: z.literal('healthForgotten') }),
  z.object({ type: z.literal('rated'), rating: z.enum(['hard', 'ok', 'good']), blockEnd: z.string() }),
  z.object({ type: z.literal('reset') }),
] as const;

const base = z.object({ v: z.literal(1), id: z.string().min(1), at: iso });

export function parseCoachEvent(raw: unknown): CoachLogEvent | null {
  const b = base.safeParse(raw);
  if (!b.success) return null;
  for (const s of payloads) {
    const r = s.safeParse(raw);
    if (r.success) {
      // Interval values may be ±Infinity when written by an earlier check; JSON turns them into null.
      return { ...(r.data as CoachLogPayload), v: 1, id: b.data.id, at: b.data.at } as CoachLogEvent;
    }
  }
  return null;
}

/** Parse a log file's text; bad and unknown lines are skipped. Sorted by time. */
export function parseCoachLog(text: string): CoachLogEvent[] {
  const out: CoachLogEvent[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { const e = parseCoachEvent(JSON.parse(line)); if (e) out.push(e); } catch { /* bad line */ }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * Events the coach derives from the data (what it showed or held back, a
 * verdict, a scheduled switch, a revert due, a day off). Writing one of these
 * twice the same day is harmless, so its id is a hash of its content and day
 * and a repeat is skipped. Everything else is kept every time, so its id is
 * unique (F81): what the person did (coach off, mute, reset, forget, a
 * rating...), and the timer settings the coach saw, which the engine writes
 * only when they changed (25, 30, then 25 again the same day must end at 25).
 */
export const DERIVED_COACH_EVENTS: ReadonlySet<CoachLogPayload['type']> = new Set(['shown', 'heldBack', 'verdict', 'experiment.switch', 'revertDue', 'dayOff']);

/** A stored event: derived events get a content id (idempotent), the person's actions a unique one. */
export function makeCoachEvent(payload: CoachLogPayload, at: number): CoachLogEvent {
  const day = new Date(at).toISOString().slice(0, 10);
  const id = DERIVED_COACH_EVENTS.has(payload.type)
    ? `c${hashString(`${day}|${JSON.stringify(payload)}`).toString(36)}`
    : `u${at.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return { ...payload, v: 1, id, at: new Date(at).toISOString() } as CoachLogEvent;
}

export const serializeCoachEvent = (e: CoachLogEvent): string => JSON.stringify(e);

// ── Fold ─────────────────────────────────────────────────────────────────────

export interface Mark { kind: CoachKind; subject: string; suggestionId: string; at: number; usesHealth: boolean }
export interface Shown extends Mark { proactive: boolean }
export interface Acted extends Mark { action: 'tried' | 'notNow' | 'dontSuggest' }
export interface Experiment {
  id: string; kind: CoachKind; a: number; b: number; startDay: string; order: Array<'a' | 'b'>; weekDays: number;
  startedAt: number; stoppedAt: number | null; switches: Array<{ at: number; arm: 'a' | 'b'; value: number }>;
}
export interface StoredVerdict extends Extract<CoachLogPayload, { type: 'verdict' }> { at: number }

export interface CoachState {
  off: boolean;
  nudgesOff: boolean;
  muted: Set<CoachKind>;
  shown: Shown[];
  heldBack: Mark[];
  acted: Acted[];
  experiments: Experiment[];
  verdicts: StoredVerdict[];
  dayOff: Set<string>;
  crunchUntil: string | null;
  reverts: Array<{ suggestionId: string; on: string; command: string; at: number; set?: number }>;
  /** One-tap block ratings (owner, 2026-12-11: kept in coach v2). */
  rated: Array<{ rating: 'hard' | 'ok' | 'good'; blockEnd: string; at: number }>;
  /** After `krnl health forget`: words and numbers of earlier health-fed events are dropped. */
  forgottenAt: number | null;
}

export function foldCoachLog(log: readonly CoachLogEvent[]): CoachState {
  const st: CoachState = { off: false, nudgesOff: false, muted: new Set(), shown: [], heldBack: [], acted: [], experiments: [], verdicts: [], dayOff: new Set(), crunchUntil: null, reverts: [], rated: [], forgottenAt: null };
  let lastReset = -1;
  log.forEach((e, i) => { if (e.type === 'reset') lastReset = i; });
  for (const e of log.slice(lastReset + 1)) {
    const at = Date.parse(e.at);
    switch (e.type) {
      case 'shown': st.shown.push({ kind: e.kind, subject: e.subject, suggestionId: e.suggestionId, at, usesHealth: e.usesHealth, proactive: e.proactive }); break;
      case 'heldBack': st.heldBack.push({ kind: e.kind, subject: e.subject, suggestionId: e.suggestionId, at, usesHealth: e.usesHealth }); break;
      case 'acted':
        st.acted.push({ kind: e.kind, subject: e.subject, suggestionId: e.suggestionId, at, usesHealth: e.usesHealth, action: e.action });
        if (e.action === 'dontSuggest') st.muted.add(e.kind);
        break;
      case 'unmuted': st.muted.delete(e.kind); break;
      case 'experiment.started':
        st.experiments.push({ id: e.experimentId, kind: e.kind, a: e.a, b: e.b, startDay: e.startDay, order: e.order, weekDays: e.weekDays, startedAt: at, stoppedAt: null, switches: [] });
        break;
      case 'experiment.switch': { const x = st.experiments.find((q) => q.id === e.experimentId); if (x) x.switches.push({ at, arm: e.arm, value: e.value }); break; }
      case 'experiment.stopped': { const x = st.experiments.find((q) => q.id === e.experimentId); if (x && x.stoppedAt === null) x.stoppedAt = at; break; }
      case 'verdict': {
        const { v: _v, id: _id, at: _at, ...rest } = e;
        if (!st.verdicts.some((q) => q.checkId === e.checkId)) st.verdicts.push({ ...rest, at });
        break;
      }
      case 'revertDue': st.reverts.push({ suggestionId: e.suggestionId, on: e.on, command: e.command, at, ...(typeof e.set === 'number' ? { set: e.set } : {}) }); break;
      case 'reverted': st.reverts = st.reverts.filter((r) => r.suggestionId !== e.suggestionId); break;
      case 'dayOff': st.dayOff.add(e.day); break;
      case 'crunch': st.crunchUntil = e.until; break;
      case 'nudges': st.nudgesOff = !e.on; break;
      case 'coach': st.off = !e.on; break;
      case 'healthForgotten': st.forgottenAt = at; break;
      case 'rated': st.rated.push({ rating: e.rating, blockEnd: e.blockEnd, at }); break;
      default: break;
    }
  }
  if (st.forgottenAt !== null) {
    const f = st.forgottenAt;
    st.verdicts = st.verdicts.map((v) => (v.usesHealth && v.at <= f ? { ...v, words: 'Based on health data that was deleted.', effect: 0, interval: [0, 0] } : v));
  }
  return st;
}
