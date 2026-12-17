// Finished task cards leave the canvas (docs/06-requirements/engagement.md F4–F6).
// Hiding is render-only: the task node, its Todo row, the completion ledger
// and analytics are untouched, so nothing is lost and a reopened task comes
// back. A chain or a parent with its subtasks leaves together, once every
// task in it is done.

import { create } from 'zustand';
import { isFinishedPolicy, type FinishedPolicy } from '../../shared/finishedCards';

// The rules themselves are shared with `krnl`.
export * from '../../shared/finishedCards';

export const FINISHED_KEY = 'krnl0-finished-cards';

interface Stored { policy: FinishedPolicy; showFinished: boolean }
const DEFAULTS: Stored = { policy: 'overnight', showFinished: false };

export function parseFinished(raw: string | null): Stored {
  if (!raw) return { ...DEFAULTS };
  try {
    const v = JSON.parse(raw) as Partial<Record<keyof Stored, unknown>>;
    return {
      policy: isFinishedPolicy(v.policy) ? v.policy : DEFAULTS.policy,
      showFinished: typeof v.showFinished === 'boolean' ? v.showFinished : DEFAULTS.showFinished,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

interface FinishedStore extends Stored {
  setPolicy: (p: FinishedPolicy) => void;
  setShowFinished: (on: boolean) => void;
}

export const useFinishedCards = create<FinishedStore>((set, get) => {
  let initial = { ...DEFAULTS };
  try { initial = parseFinished(localStorage.getItem(FINISHED_KEY)); } catch { /* no storage */ }
  const save = (patch: Partial<Stored>) => {
    set(patch);
    const { policy, showFinished } = get();
    try { localStorage.setItem(FINISHED_KEY, JSON.stringify({ policy, showFinished })); } catch { /* no storage */ }
  };
  return {
    ...initial,
    setPolicy: (policy) => save({ policy }),
    setShowFinished: (showFinished) => save({ showFinished }),
  };
});
