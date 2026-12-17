// The app's side of the arrange engine (Decision 86): what the engine needs to
// know about this window, and the tidy as one undo step.

import type { Board } from '../../shared/types';
import { finishedCardIds } from '../../shared/finishedCards';
import type { ArrangeOpts } from '../../shared/arrange';
import type { PlaceNode } from '../../shared/spawnPlace';
import { isStationHidden } from '../components/Station/stationVisibility';
import { useFinishedCards } from './finishedCards';

/** Which windows are shown here, and which finished cards have left this board. */
export function arrangeScene(board: Pick<Board, 'nodes' | 'edges'>): ArrangeOpts {
  const { policy, showFinished } = useFinishedCards.getState();
  return {
    isHidden: isStationHidden as (n: PlaceNode) => boolean,
    ...(showFinished ? {} : { hidden: finishedCardIds(board, policy, Date.now()) }),
  };
}
