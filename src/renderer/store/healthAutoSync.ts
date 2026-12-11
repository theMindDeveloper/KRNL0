// health-biometrics F57: tells the main process when a work session starts or
// ends (the timer's work span opens or closes), so it can sync Google Health
// at the moments that matter. The main process decides whether a sync runs
// (connected, not demo, not within 2 minutes of the last one).

import { useBoardStore } from './boardStore';

type Status = string | undefined;

/** A work span opened (start) or closed (end) between two timer states; pausing is neither. */
export function sessionEdge(prev: Status, next: Status): 'start' | 'end' | null {
  if (prev === next) return null;
  if (next === 'running') return 'start';
  if (prev === 'running' && (next === 'idle' || next === 'done' || next === 'break')) return 'end';
  return null;
}

const pomoStatus = (board: ReturnType<typeof useBoardStore.getState>['board']): Status =>
  (board?.nodes.find((n) => n.kind === 'pomo' && n.isMother)?.state as { status?: string } | undefined)?.status;

let installed: (() => void) | null = null;

export function installHealthAutoSync(): () => void {
  if (installed) return installed;
  const unsubscribe = useBoardStore.subscribe((state, prev) => {
    try {
      if (state.board === prev.board || !state.board || !prev.board) return;
      const edge = sessionEdge(pomoStatus(prev.board), pomoStatus(state.board));
      if (edge) void window.krnl?.healthTrigger?.(edge)?.catch(() => undefined);
    } catch { /* never break the store */ }
  });
  installed = () => { unsubscribe(); installed = null; };
  return installed;
}
