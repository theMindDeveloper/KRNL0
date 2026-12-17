// Formatted text on the canvas (text-node F12). The words stay one plain
// string (`state.text`, what the CLI, search and older boards read); the
// formatting lies beside it as marks: [from, to) ranges that never overlap.
// Marks are data, never HTML: everything that arrives (sync, CLI, an
// assistant) goes through cleanMarks, and is drawn as spans. Pure.

import type { CSSProperties } from 'react';
import { BLOCK_COLORS, isBlockColor } from '../../../../shared/blockColors';
import { isTextFont, textFont, type TextFontId } from './fonts';

export interface TextStyle {
  b?: true;
  i?: true;
  u?: true;
  s?: true;
  /** Font size in px. */
  size?: number;
  /** A typeface (fonts.ts); absent = the look's own. */
  font?: TextFontId;
  /** A colour id (blockColors.ts). */
  color?: string;
  /** Highlight, a colour id. */
  hl?: string;
}
export interface TextMark extends TextStyle { from: number; to: number }
export interface TextRun { text: string; style: TextStyle }

/** A change to a range: false or null takes that formatting away. */
export interface StylePatch {
  b?: boolean; i?: boolean; u?: boolean; s?: boolean;
  size?: number | null;
  font?: TextFontId | null;
  color?: string | null;
  hl?: string | null;
}
export const CLEAR_PATCH: StylePatch = { b: false, i: false, u: false, s: false, size: null, font: null, color: null, hl: null };

export type TextAlign = 'left' | 'center' | 'right';
export const TEXT_ALIGNS: readonly TextAlign[] = ['left', 'center', 'right'];
export const isTextAlign = (v: unknown): v is TextAlign => typeof v === 'string' && (TEXT_ALIGNS as readonly string[]).includes(v);

export const TEXT_COLORS = BLOCK_COLORS;
export const TEXT_SIZES = [12, 14, 16, 18, 21, 24, 28, 32, 40, 48, 64, 80] as const;
const SIZE_MIN = 8;
const SIZE_MAX = 200;

/** The next size up or down the list from any size. */
export function stepSize(from: number, dir: 1 | -1): number {
  if (dir === 1) return TEXT_SIZES.find((n) => n > from) ?? TEXT_SIZES[TEXT_SIZES.length - 1]!;
  return [...TEXT_SIZES].reverse().find((n) => n < from) ?? TEXT_SIZES[0];
}

const FLAGS = ['b', 'i', 'u', 's'] as const;

/** Only known formatting, with valid values. */
export function cleanStyle(raw: unknown): TextStyle {
  if (typeof raw !== 'object' || raw === null) return {};
  const o = raw as Record<string, unknown>;
  const out: TextStyle = {};
  for (const k of FLAGS) if (o[k] === true) out[k] = true;
  const size = o['size'];
  if (typeof size === 'number' && Number.isFinite(size)) out.size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(size)));
  if (isTextFont(o['font'])) out.font = o['font'];
  if (isBlockColor(o['color'])) out.color = o['color'];
  if (isBlockColor(o['hl'])) out.hl = o['hl'];
  return out;
}

const keyOf = (s: TextStyle): string => `${s.b ? 1 : 0}${s.i ? 1 : 0}${s.u ? 1 : 0}${s.s ? 1 : 0}|${s.size ?? ''}|${s.font ?? ''}|${s.color ?? ''}|${s.hl ?? ''}`;
const PLAIN = keyOf({});

/** Marks inside the text, in order, never overlapping; equal neighbours are one. */
export function cleanMarks(raw: unknown, length: number): TextMark[] {
  if (!Array.isArray(raw)) return [];
  const list = raw
    .filter((m): m is Record<string, unknown> => typeof m === 'object' && m !== null)
    .map((m) => ({ from: Number(m['from']), to: Number(m['to']), style: cleanStyle(m) }))
    .filter((m) => Number.isInteger(m.from) && Number.isInteger(m.to))
    .sort((a, b) => a.from - b.from);
  const out: TextMark[] = [];
  let at = 0;
  for (const m of list) {
    const from = Math.max(at, m.from, 0);
    const to = Math.min(length, m.to);
    if (to <= from || keyOf(m.style) === PLAIN) continue;
    const last = out[out.length - 1];
    if (last && last.to === from && keyOf(last) === keyOf(m.style)) last.to = to;
    else out.push({ from, to, ...m.style });
    at = to;
  }
  return out;
}

/** The whole text as runs of one formatting each. */
export function toRuns(text: string, marks: readonly TextMark[] | undefined): TextRun[] {
  const out: TextRun[] = [];
  let at = 0;
  for (const m of cleanMarks(marks, text.length)) {
    if (m.from > at) out.push({ text: text.slice(at, m.from), style: {} });
    out.push({ text: text.slice(m.from, m.to), style: cleanStyle(m) });
    at = m.to;
  }
  if (at < text.length) out.push({ text: text.slice(at), style: {} });
  return out;
}

export function fromRuns(runs: readonly TextRun[]): { text: string; marks: TextMark[] } {
  let text = '';
  const marks: TextMark[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    marks.push({ from: text.length, to: text.length + r.text.length, ...r.style });
    text += r.text;
  }
  return { text, marks: cleanMarks(marks, text.length) };
}

export function patchStyle(style: TextStyle, patch: StylePatch): TextStyle {
  const merged: Record<string, unknown> = { ...style };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v === false || v === null) delete merged[k];
    else merged[k] = v;
  }
  return cleanStyle(merged);
}

/** Cuts runs so `at` is a boundary between two of them. */
function splitAt(runs: TextRun[], at: number): TextRun[] {
  const out: TextRun[] = [];
  let pos = 0;
  for (const r of runs) {
    const cut = at - pos;
    if (cut > 0 && cut < r.text.length) out.push({ text: r.text.slice(0, cut), style: r.style }, { text: r.text.slice(cut), style: r.style });
    else out.push(r);
    pos += r.text.length;
  }
  return out;
}

/** Formats [from, to). */
export function formatRange(text: string, marks: readonly TextMark[] | undefined, from: number, to: number, patch: StylePatch): TextMark[] {
  const a = Math.max(0, Math.min(from, to));
  const b = Math.min(text.length, Math.max(from, to));
  let pos = 0;
  const runs = splitAt(splitAt(toRuns(text, marks), a), b).map((r) => {
    const inside = pos >= a && pos + r.text.length <= b;
    pos += r.text.length;
    return inside ? { text: r.text, style: patchStyle(r.style, patch) } : r;
  });
  return fromRuns(runs).marks;
}

/** What [from, to) has in common; for a caret, the formatting new letters get. */
export function styleAt(text: string, marks: readonly TextMark[] | undefined, from: number, to: number): TextStyle {
  const a = Math.min(from, to);
  const b = Math.max(from, to);
  const clean = cleanMarks(marks, text.length);
  if (a === b) {
    const at = Math.max(0, a - 1);
    return cleanStyle(clean.find((m) => m.from <= at && at < m.to));
  }
  let pos = 0;
  let common: TextStyle | null = null;
  for (const r of splitAt(splitAt(toRuns(text, clean), a), b)) {
    if (pos >= a && pos < b) {
      if (!common) common = { ...r.style };
      else for (const k of Object.keys(common) as Array<keyof TextStyle>) if (common[k] !== r.style[k]) delete common[k];
    }
    pos += r.text.length;
  }
  return common ?? {};
}

/** Replaces [from, to) with words of one formatting. */
export function replaceRange(text: string, marks: readonly TextMark[] | undefined, from: number, to: number, words: string, style: TextStyle): { text: string; marks: TextMark[] } {
  const a = Math.max(0, Math.min(from, to));
  const b = Math.min(text.length, Math.max(from, to));
  const before: TextRun[] = [];
  const after: TextRun[] = [];
  let pos = 0;
  for (const r of splitAt(splitAt(toRuns(text, marks), a), b)) {
    if (pos < a) before.push(r);
    else if (pos >= b) after.push(r);
    pos += r.text.length;
  }
  return fromRuns([...before, { text: words, style }, ...after]);
}

/**
 * The marks of `before` carried over to `after` when only the words changed
 * (`text set`, an assistant): what stayed at the start and the end keeps its
 * formatting, new words take that of the letter before them. Text that was
 * formatted as a whole stays so, whatever it now says.
 */
export function rebaseMarks(before: string, after: string, marks: readonly TextMark[] | undefined): TextMark[] {
  const clean = cleanMarks(marks, before.length);
  if (!clean.length || before === after) return clean;
  const only = clean[0]!;
  if (clean.length === 1 && only.from === 0 && only.to === before.length) return cleanMarks([{ ...only, to: after.length }], after.length);
  const max = Math.min(before.length, after.length);
  let head = 0;
  while (head < max && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < max - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const style = head > 0 ? styleAt(before, clean, head, head) : {};
  return replaceRange(before, clean, head, before.length - tail, after.slice(head, after.length - tail), style).marks;
}

/** `lineStep`: the ruled paper's line height; bigger letters take whole lines of it. */
export function runCss(style: TextStyle, lineStep?: number): CSSProperties {
  const lines = [style.u ? 'underline' : '', style.s ? 'line-through' : ''].filter(Boolean).join(' ');
  return {
    ...(style.b ? { fontWeight: 700 } : {}),
    ...(style.i ? { fontStyle: 'italic' } : {}),
    ...(lines ? { textDecoration: lines } : {}),
    ...(style.size ? { fontSize: `${style.size}px`, ...(lineStep ? { lineHeight: `${Math.ceil((style.size * 1.15) / lineStep) * lineStep}px` } : {}) } : {}),
    ...(style.font ? { fontFamily: textFont(style.font).family } : {}),
    ...(style.color ? { color: `var(--pick-${style.color})` } : {}),
    ...(style.hl ? { backgroundColor: `color-mix(in srgb, var(--pick-${style.hl}) 34%, transparent)`, borderRadius: '3px' } : {}),
  };
}
