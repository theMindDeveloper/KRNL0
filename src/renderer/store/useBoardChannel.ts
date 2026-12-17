/**
 * useBoardChannel — listen for `board:changed` from main and re-load the
 * board into the Zustand store. This is how sys CLI mutations reach the UI.
 */

import { useEffect } from 'react';
import { useBoardStore } from './boardStore';
import { emit } from './eventLog';
import type { Board } from '../../shared/types';

/** Sent just before a board changed from outside is taken over. */
export const BOARD_RELOAD_EVENT = 'krnl:board-reload';

export function useBoardChannel(): void {
  const reloadBoard = useBoardStore((s) => s.reloadBoard);

  useEffect(() => {
    const bridge = window.krnl;
    if (!bridge?.onBoardChanged) return;
    const unsubscribe = bridge.onBoardChanged(() => {
      void bridge.boardLoad()
        .then((data) => {
          if (data) {
            // The canvas lets moved cards glide (a tidy or a plan from the CLI or an assistant).
            window.dispatchEvent(new Event(BOARD_RELOAD_EVENT));
            reloadBoard(data as Board);
            emit('board.loaded', 'board reloaded from disk', { severity: 'info' });
          }
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          emit('sys.error', `board reload failed: ${msg}`, { severity: 'err' });
        });
    });
    return unsubscribe;
  }, [reloadBoard]);
}
