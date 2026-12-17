import type { TextAlign, TextMark } from './marks';

// Brainstorming looks (Miro-style): a plain note, a coloured sticky, or a shape.
export type TextLookKind = 'note' | 'sticky' | 'rect' | 'ellipse' | 'diamond';

export interface TextLook {
  kind: TextLookKind;
  color?: string; // CSS colour (sticky paper / shape fill)
}

export const STICKY_COLORS = ['#ffe28a', '#ffb3c7', '#a8e6ff', '#b9f5a8', '#d9c2ff', '#ffc89a'] as const;
/** The size of text nobody has sized, per look. */
export const baseSizeOf = (kind: TextLookKind | undefined): number => (kind === 'sticky' ? 21 : !kind || kind === 'note' ? 18 : 16);

/** Plain text and sticky notes are loose: no connection dots, no wires (text-node F8). Shapes have them. */
export const isLooseText = (n: { kind?: unknown; state?: unknown } | null | undefined): boolean => {
  if (n?.kind !== 'text') return false;
  const kind = (n.state as Partial<TextState> | null | undefined)?.look?.kind ?? 'note';
  return kind === 'note' || kind === 'sticky';
};

export const LOOK_KINDS: readonly TextLookKind[] = ['note', 'sticky', 'rect', 'ellipse', 'diamond'];

export interface TextState {
  text: string;
  /** Formatting of parts of the text (marks.ts). Absent = plain. */
  marks?: TextMark[];
  /** Absent = left (shapes: centred). */
  align?: TextAlign;
  width?: number;
  height?: number;
  /** Absent = plain note. */
  look?: TextLook;
  /** Turn in degrees, -180..180 (absent = straight). Sticky notes only. */
  rotation?: number;
}

export interface TextConfig {
  fontSize?: number;
}
