// "Name this frame": fired by its right-click bar, heard by the frame itself.

export const FRAME_RENAME_EVENT = 'krnl:frame:rename';

export function requestFrameRename(nodeId: string): void {
  window.dispatchEvent(new CustomEvent<{ nodeId: string }>(FRAME_RENAME_EVENT, { detail: { nodeId } }));
}
