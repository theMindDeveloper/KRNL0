// The timer's running work session, for the Now view (health-biometrics F35).
// Read from the board (the Pomo mother); the main process scores it from the
// stored heart-rate minutes. Stable while the session runs, so the data hook
// only reloads when the session itself changes.

import { useMemo } from 'react';
import { useBoardStore } from '../../../store/boardStore';
import { spanTagFor } from '../../../store/spanTags';
import type { LiveSpanInput } from '../../../../shared/health/window';

interface PomoLite { status?: string; startedAt?: string | null; sessionWorkSec?: number; label?: string; tag?: string | null; activeTaskId?: string | null }

export function useLiveSession(): LiveSpanInput | null {
  const pomo = useBoardStore((s) => s.board?.nodes.find((n) => n.kind === 'pomo' && n.isMother)?.state as PomoLite | undefined);
  const board = useBoardStore((s) => s.board);
  const status = pomo?.status, startedAt = pomo?.startedAt ?? null, label = pomo?.label ?? '', tag = pomo?.tag ?? null, taskId = pomo?.activeTaskId ?? null;
  return useMemo(() => {
    if (status !== 'running' || !startedAt) return null;
    const t = Date.parse(startedAt);
    if (!Number.isFinite(t)) return null;
    // F70: the current segment only; the work before a pause is in the time log already
    // (the Health engine joins the pieces into one block), so starting earlier counted it twice
    return { start: t, label, tag: spanTagFor(board, label, tag), taskId };
    // the board itself only feeds the tag guess: a new label is what matters
  }, [status, startedAt, label, tag, taskId]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** F70: the paused timer as Now shows it (the block's name and its minutes so far), or null when it is not paused. */
export function pausedOf(state: unknown): { label: string; minutes: number } | null {
  const p = state as { status?: string; label?: string; sessionWorkSec?: number; pausedElapsedMs?: number } | null | undefined;
  if (!p || p.status !== 'paused') return null;
  const ms = (Number(p.sessionWorkSec) || 0) * 1000 + (Number(p.pausedElapsedMs) || 0);
  return { label: p.label || 'Work', minutes: Math.max(0, Math.round(ms / 60_000)) };
}

/** F76: the timer on a pomodoro break, as Now shows it (minutes left, never below 0), or null. */
export function breakOf(state: unknown, now: number): { leftMin: number } | null {
  const p = state as { status?: string; startedAt?: string | null; breakMin?: number } | null | undefined;
  if (!p || p.status !== 'break' || !p.startedAt) return null;
  const start = Date.parse(p.startedAt);
  const len = Number(p.breakMin) || 0;
  if (!Number.isFinite(start)) return { leftMin: 0 };
  return { leftMin: Math.max(0, Math.ceil(len - (now - start) / 60_000)) };
}
