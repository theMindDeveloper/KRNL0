// The text being edited right now (text-node F12): the editor says what the
// selection looks like, the right-click menu shows it and formats through it.

import { create } from 'zustand';
import type { StylePatch, TextStyle } from './marks';

export interface OpenTextEditor {
  nodeId: string;
  /** The formatting of the selected words (or of the caret). */
  style: TextStyle;
  /** Some words are selected: formatting goes to them, else to the whole text. */
  hasSelection: boolean;
  /** `whole`: format everything when nothing is selected (the menu); else what is typed next (Ctrl+B). */
  apply: (patch: StylePatch, opts?: { whole?: boolean }) => void;
}

export const useOpenTextEditor = create<{ open: OpenTextEditor | null }>(() => ({ open: null }));
