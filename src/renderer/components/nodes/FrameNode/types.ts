// FrameNode — glassy container that groups child nodes.
// childIds is the soft-group list: nodes whose center sits inside the frame
// bounds at rest. Mutated on child drag end + frame resize end. Persisted to
// board.json so the grouping survives reloads.

import { BLOCK_COLORS, isBlockColor } from '../../../../shared/blockColors';

/** A colour id of the app's palette (blockColors.ts), or 'neutral' (no colour). */
export type FrameTint = string;
export const FRAME_TINTS: readonly FrameTint[] = [...BLOCK_COLORS.map((c) => c.id), 'neutral'];
export const isFrameTint = (v: unknown): v is FrameTint => v === 'neutral' || isBlockColor(v);

export interface FrameState {
  label: string;
  width: number;
  height: number;
  childIds: string[];
}

export interface FrameConfig {
  tint?: FrameTint;
}

export function defaultFrameState(): FrameState {
  return { label: '', width: 360, height: 240, childIds: [] };
}

export function defaultFrameConfig(): FrameConfig {
  return { tint: 'neutral' };
}
