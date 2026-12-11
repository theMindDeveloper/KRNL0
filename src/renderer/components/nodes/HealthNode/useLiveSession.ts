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
  const status = pomo?.status, startedAt = pomo?.startedAt ?? null, worked = pomo?.sessionWorkSec ?? 0, label = pomo?.label ?? '', tag = pomo?.tag ?? null, taskId = pomo?.activeTaskId ?? null;
  return useMemo(() => {
    if (status !== 'running' || !startedAt) return null;
    const t = Date.parse(startedAt);
    if (!Number.isFinite(t)) return null;
    // the session began before its current segment by the work already counted
    return { start: t - worked * 1000, label, tag: spanTagFor(board, label, tag), taskId };
    // the board itself only feeds the tag guess: a new label is what matters
  }, [status, startedAt, worked, label, tag, taskId]); // eslint-disable-line react-hooks/exhaustive-deps
}
