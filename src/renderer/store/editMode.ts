// Edit mode on the canvas (owner, 2026-12-13): one click only selects an item
// (and lets it be moved); its floating toolbar and its text open only after a
// double-click (or Enter on the selected item). Edit mode ends on a click
// elsewhere, Escape, another selection, or when a drag starts.
//
// One rule for every canvas item: a node shows its toolbar only while
// `showsToolbar(selected, editing)` is true, with `editing` from useIsEditing.

import { create } from 'zustand';

interface EditModeState {
  editingId: string | null;
}

export const useEditMode = create<EditModeState>(() => ({ editingId: null }));

export function enterEditMode(id: string): void {
  if (useEditMode.getState().editingId !== id) useEditMode.setState({ editingId: id });
}

export function exitEditMode(): void {
  if (useEditMode.getState().editingId !== null) useEditMode.setState({ editingId: null });
}

export function editingId(): string | null {
  return useEditMode.getState().editingId;
}

/** True while this item is in edit mode (each node re-renders only when its own answer changes). */
export function useIsEditing(id: string): boolean {
  return useEditMode((s) => s.editingId === id);
}

/** The shared rule: a toolbar shows on a selected item in edit mode, never on plain selection. */
export function showsToolbar(selected: boolean | undefined, editing: boolean): boolean {
  return selected === true && editing;
}
