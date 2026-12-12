// Decision 76 — the Health window as a fixed mother ('mother-health'), like
// Analytics (analyticsMother.ts): hidden by default, shown from the Station
// toolbar, `krnl window show health` or `krnl show health`.
//
// The assistant's one-time question (health-biometrics F17, F26): when the
// main process says the assistant asked for health data, the Health window
// opens with the question; a request that arrives before the window is drawn
// waits for it.

import type { Board } from '../../shared/types';
import type { MotherNodeConfig } from '../../shared/types/board';
import type { Node } from '../../shared/types/node';
import { isStationHidden } from '../components/Station/stationVisibility';
import { useBoardStore } from './boardStore';
import { saveBoard } from './eventLog';

export function findHealthMother(board: Pick<Board, 'nodes'> | null | undefined): Node | undefined {
  return board?.nodes.find((n) => n.kind === 'health' && n.isMother === true);
}

export function isHealthShown(board: Pick<Board, 'nodes'> | null | undefined): boolean {
  const m = findHealthMother(board);
  return !!m && !isStationHidden(m);
}

export function setHealthShown(shown: boolean): void {
  const st = useBoardStore.getState();
  const m = findHealthMother(st.board);
  if (!m) return;
  const cfg = (m.config ?? {}) as MotherNodeConfig & Record<string, unknown>;
  st.updateNode(m.id, { config: { ...cfg, stationHidden: !shown } });
  const b = useBoardStore.getState().board;
  if (b) void saveBoard(b);
}

export function toggleHealthShown(): void {
  setHealthShown(!isHealthShown(useBoardStore.getState().board));
}

// ── the assistant's question ────────────────────────────────────────────────
let pending = false;
const listeners = new Set<() => void>();

/** True once if a request is waiting (the window shows the card and clears it). */
export function consumeConsentRequest(): boolean {
  const p = pending; pending = false; return p;
}

export function onConsentRequest(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

if (typeof window !== 'undefined' && window.krnl?.onHealthAssistantConsentRequested) {
  window.krnl.onHealthAssistantConsentRequested(() => {
    if (!isHealthShown(useBoardStore.getState().board)) setHealthShown(true);
    if (listeners.size) { pending = false; listeners.forEach((f) => f()); } else pending = true;
  });
}
