// `krnl recap today|yesterday|week` without the window (Decision 74 F22): the
// same summaries and words as the recap card (store/dayRecap), read from the
// stored board. `recap show` still needs the window.

import type { SysResult } from '../SysFacade';
import { loadBoardFrom } from '../../main/persistence/board';
import { registerBuiltinSources } from '../../renderer/analytics/sources';
import { addDays } from '../../renderer/analytics/dateRange';
import { fmtMinutes } from '../../renderer/analytics/summary';
import type { BoardLike } from '../../renderer/analytics/types';
import { dayHeadline, daySummary, mondayOf, weekHeadline, weekSummary, ymdOf, type DaySummary } from '../../renderer/store/dayRecap';

registerBuiltinSources();

function dayLines(label: string, d: DaySummary): string {
  const lines = [`${label} (${d.date}): ${dayHeadline(d)}`];
  if (d.planned > 0) lines.push(`  planned: ${d.plannedDone}/${d.planned} done · plan ${fmtMinutes(d.plannedMin)} · real ${fmtMinutes(d.focusMin)}`);
  if (d.topStreak) lines.push(`  top streak: ${d.topStreak.label} ▲ ${d.topStreak.streak}`);
  return lines.join('\n');
}

export function recapFromFile(boardPath: string, sub: 'today' | 'yesterday' | 'week', now = Date.now()): SysResult {
  const raw = loadBoardFrom(boardPath) as Record<string, unknown> | null;
  const board: BoardLike = {
    nodes: Array.isArray(raw?.['nodes']) ? (raw!['nodes'] as BoardLike['nodes']) : [],
    completions: Array.isArray(raw?.['completions']) ? (raw!['completions'] as NonNullable<BoardLike['completions']>) : [],
  };
  const today = ymdOf(now);
  if (sub === 'week') {
    const w = weekSummary(board, addDays(mondayOf(today), -7));
    const days = w.days.map((d) => `  ${d.date}: ${d.done} done · ${fmtMinutes(d.focusMin)}`).join('\n');
    return { ok: true, message: `last week (${w.start} – ${w.end}): ${weekHeadline(w)}\n${days}`, data: w };
  }
  const d = daySummary(board, sub === 'yesterday' ? addDays(today, -1) : today);
  return { ok: true, message: dayLines(sub, d), data: d };
}
