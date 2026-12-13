// The coach in the briefs (Decision 74 F19, study-coach F29): `krnl analytics
// brief` and `krnl health brief` carry `data.suggestions` in the shared
// Suggestion shape, from the same engine as `krnl coach`. A brief is a read: it
// writes nothing. Health-based suggestions are left out of an assistant's read
// until the user said yes (the engine computes without health then, F33).

import { coachOf, type CoachOutput, type CoachSuggestion, type Suggestion } from '../../shared/coach';
import { loadCoachInput } from './load';

/** The shared slot's shape, without the coach's own fields. */
export function toSlot(s: CoachSuggestion): Suggestion {
  const out: Suggestion = { id: s.id, source: 'coach', kind: s.kind, text: s.text, why: s.why, evidence: s.evidence, confidence: s.confidence, usesHealth: s.usesHealth, createdAt: s.createdAt };
  if (s.status) out.status = s.status;
  if (s.actions?.length) out.actions = s.actions;
  return out;
}

export interface CoachSlot {
  suggestions: Suggestion[];
  /** Some were held back because the user has not allowed health sharing (say so, not what they say). */
  heldBack: boolean;
  status: CoachOutput['status'];
}

export const HELD_BACK_NOTE = 'Some coach suggestions use health data and are held back until the user allows health sharing.';

export function coachSlot(boardPath: string, o: { now?: number; byAssistant?: boolean } = {}): CoachSlot {
  try {
    const { input } = loadCoachInput(boardPath, { ...(o.now !== undefined ? { now: o.now } : {}), ...(o.byAssistant ? { byAssistant: true } : {}) });
    const out = coachOf(input);
    return { suggestions: out.suggestions.filter((s) => !(out.withheld.length && s.usesHealth)).map(toSlot), heldBack: out.withheld.length > 0 && input.health !== 'absent', status: out.status };
  } catch {
    return { suggestions: [], heldBack: false, status: 'learning' };
  }
}

/** Lines for a text brief's "Suggestions (coach)" section. */
export function slotLines(slot: CoachSlot): string[] {
  const lines = slot.suggestions.map((s) => `[${s.kind}] ${s.text} (${s.confidence}) · \`krnl coach why ${s.id}\``);
  if (!lines.length) lines.push(slot.status === 'learning' ? 'none yet: still getting to know your days' : slot.status === 'off' ? 'the coach is off' : 'none right now');
  if (slot.heldBack) lines.push(HELD_BACK_NOTE);
  return lines;
}
