import type { TextLook, TextState } from './types';
import { LOOK_KINDS } from './types';

/** Change a note into a sticky / shape (or back), and/or its colour. */
export function textSetLook(s: TextState, args: Partial<TextLook>): TextState {
  const kind = args.kind && LOOK_KINDS.includes(args.kind) ? args.kind : (s.look?.kind ?? 'note');
  const color = args.color ?? s.look?.color;
  if (kind === 'note' && !color) {
    const { look: _drop, ...rest } = s;
    void _drop;
    return rest;
  }
  return { ...s, look: { kind, ...(color ? { color } : {}) } };
}

/** A turn in whole degrees, -180..180; 0 (or within 1 degree of it) is straight. */
export function normalizeRotation(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let d = Math.round(deg) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return Math.abs(d) <= 1 ? 0 : d;
}

/** Turn a note (sticky notes show the turn handle). */
export function textSetRotation(s: TextState, args: { deg: number }): TextState {
  const deg = normalizeRotation(args.deg);
  if (deg === 0) {
    const { rotation: _drop, ...rest } = s;
    void _drop;
    return rest;
  }
  return { ...s, rotation: deg };
}

export function textSetText(s: TextState, args: { text: string }): TextState {
  return { ...s, text: args.text };
}

export function textSetSize(
  s: TextState,
  args: { width: number; height: number },
): TextState {
  return {
    ...s,
    width: Math.round(args.width),
    height: Math.round(args.height),
  };
}
