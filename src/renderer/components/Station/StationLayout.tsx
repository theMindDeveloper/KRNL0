/**
 * StationLayout — the Station (My layout). Decision 70: drawn from its split
 * tree (SplitStationLayout); the fixed two-row slots of ADR 0008 § 4.2 and the
 * Grid / Planner presets of Decision 54 are gone (a board saved on one opens
 * with the same arrangement, carried over as a tree).
 */

import { SplitStationLayout } from './SplitStationLayout';

// isStationHidden moved to ./stationVisibility; re-exported for existing callers.
export { isStationHidden } from './stationVisibility';

export function StationLayout() {
  return <SplitStationLayout />;
}
