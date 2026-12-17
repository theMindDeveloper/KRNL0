import type { TextLook, TextState } from './types';
import { LOOK_KINDS } from './types';
import { cleanMarks, formatRange, isTextAlign, rebaseMarks, type StylePatch, type TextAlign, type TextMark } from './marks';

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

const withMarks = (s: TextState, marks: TextMark[]): TextState => {
  const { marks: _drop, ...rest } = s;
  void _drop;
  return marks.length ? { ...rest, marks } : rest;
};

/** `marks` from the editor; without them (the CLI) the formatting follows the words. */
export function textSetText(s: TextState, args: { text: string; marks?: TextMark[] }): TextState {
  const marks = args.marks ? cleanMarks(args.marks, args.text.length) : rebaseMarks(s.text ?? '', args.text, s.marks);
  return withMarks({ ...s, text: args.text }, marks);
}

/** Formats part of the text, or all of it. */
export function textFormat(s: TextState, args: { patch: StylePatch; from?: number; to?: number }): TextState {
  const text = s.text ?? '';
  return withMarks(s, formatRange(text, s.marks, args.from ?? 0, args.to ?? text.length, args.patch));
}

export function textSetAlign(s: TextState, args: { align: TextAlign }): TextState {
  return isTextAlign(args.align) ? { ...s, align: args.align } : s;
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
