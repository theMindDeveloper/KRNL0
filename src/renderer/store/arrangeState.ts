// Decision 73 (owner, 2026-12-11) — arranging My layout in place: press
// Arrange, the Station empties, you drag windows down from the bar above.
// While arranging, the layout is a DRAFT held here (never saved, no undo
// steps); Done saves it once, Cancel / Escape restores the layout as it was.
// The functions that act on it live in splitLayout.ts (one place decides
// every layout change).

import { create } from 'zustand';
import type { LayoutWindow, SplitLayout } from '../../shared/splitLayout';
import type { Target } from '../components/Station/arrange/boardGeometry';

export interface ArrangeCarry {
  carried: LayoutWindow;
  /** The place under the pointer (null: none), shown as a preview over the Station. */
  over: Target | null;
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
}

export const useArrange = create<ArrangeState>(() => ({ active: false, draft: null, before: null, version: 0, carry: null }));
