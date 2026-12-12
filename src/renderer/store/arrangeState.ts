// Decision 79 (owner, 2026-12-11) — arranging My layout in place: press
// Arrange, the Station empties, you drag windows down from the bar above.
// While arranging, the layout is a DRAFT held here (never saved, no undo
// steps); Done saves it once, Cancel / Escape restores the layout as it was.
// The functions that act on it live in splitLayout.ts (one place decides
// every layout change).

import { create } from 'zustand';
import type { LayoutWindow, SplitLayout } from '../../shared/splitLayout';
import type { DropPlan, DropTarget } from '../components/Station/arrange/boardGeometry';

export interface ArrangeCarry {
  carried: LayoutWindow;
  /** The place under the pointer (null: none), shown as one highlight. */
  over: DropTarget | null;
  /** The board and its places, as they stand for the whole carry. */
  plan: DropPlan;
}

export interface ArrangeState {
  active: boolean;
  /** The layout being made (drawn by the Station while arranging). */
  draft: SplitLayout | null;
  /** The layout before Arrange (Cancel puts it back). */
  before: SplitLayout | null;
  /** Bumped on every draft change: the Station lays out afresh (no stale divider sizes). */
  version: number;
  carry: ArrangeCarry | null;
  /** The window just let go, and where (Station coordinates): its colour spreads from there. */
  landed: { window: LayoutWindow; x: number; y: number } | null;
  /**
   * A quick move (owner, 2026-12-11): a window carried by its grip or its
   * button in the bar, outside Arrange. The Station shows the same card board
   * for the length of the carry (the live windows stay mounted under it); the
   * drop is saved at once. 'leaving': the board fades to the real windows.
   */
  quick: false | 'carrying' | 'leaving';
}

export const useArrange = create<ArrangeState>(() => ({ active: false, draft: null, before: null, version: 0, carry: null, landed: null, quick: false }));
