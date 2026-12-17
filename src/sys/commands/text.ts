/**
 * sys text — CLI parity for TextNode (CLAUDE.md rule 8).
 *
 *   sys text add  [--text "..."] [--at x,y]
 *   sys text set  <id> --text "..."
 *   sys text resize <id> --w N --h N
 *   sys text rotate <id> <degrees>
 *   sys text format <id> [--words "..."] [--bold on|off] … [--color c] [--size N] [--align a] [--clear]
 */

import { mutateBoard, readBoardFile } from '../../main/boardIo';
import type { SysResult } from '../SysFacade';
import { placeClearLoose } from '../../shared/spawnPlace';
import { textFormat, textSetAlign, textSetLook, textSetRotation, textSetText } from '../../renderer/components/nodes/TextNode/commands';
import { LOOK_KINDS, type TextLook, type TextState } from '../../renderer/components/nodes/TextNode/types';
import { CLEAR_PATCH, isTextAlign, TEXT_ALIGNS, TEXT_COLORS, type StylePatch } from '../../renderer/components/nodes/TextNode/marks';
import { isTextFont, TEXT_FONTS } from '../../renderer/components/nodes/TextNode/fonts';
import { isBlockColor } from '../../shared/blockColors';
import { resolveNodeRef } from '../../shared/dispatch/resolveRef';
import type { BoardShape } from '../../shared/dispatch/types';

/** The full id `ref` names among `kind` nodes, or null. */
function refIn(board: { nodes: Array<Record<string, unknown>> }, ref: string, kind: string): string | null {
  const r = resolveNodeRef(board as unknown as BoardShape, ref, kind);
  return r.ok ? r.id : null;
}

function newId(): string {
  return `node-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Resolve --near source geometry for sibling placement: returns position at srcX + srcW + 24, srcY. */
function resolveNearPosition(
  near: string,
): { x: number; y: number } | null {
  const board = readBoardFile();
  if (!board) return null;
  let src: Record<string, unknown> | undefined;
  src = board.nodes.find((n) => n['id'] === near);
  if (!src && near.length >= 4) {
    const matches = board.nodes.filter((n) => typeof n['id'] === 'string' && (n['id'] as string).startsWith(near));
    if (matches.length === 1) src = matches[0];
  }
  if (!src) return null;

  const pos = (src['position'] as { x: number; y: number } | undefined) ?? { x: 0, y: 0 };
  const state = (src['state'] as Record<string, unknown> | null | undefined) ?? {};
  let w = typeof state['width'] === 'number' ? state['width'] : 0;
  if (w === 0) {
    switch (src['kind']) {
      case 'text': w = 200; break;
      case 'image': w = 240; break;
      default: w = 280; break;
    }
  }
  return { x: pos.x + w + 24, y: pos.y };
}

export function textAdd(
  text: string | undefined,
  at: { x: number; y: number } | undefined,
  near?: string,
  look?: { kind: string; color?: string },
): SysResult {
  let position = at ?? { x: 0, y: 0 };
  if (near) {
    const nearPos = resolveNearPosition(near);
    if (!nearPos) return { ok: false, message: `text add --near: no node matching "${near}"` };
    position = nearPos;
  }
  const id = newId();
  mutateBoard((board) => {
    // Typed --at is the user's place; otherwise the app picks a free spot (spawnPlace.ts).
    const add = (n: (typeof board.nodes)[number]): void => { board.nodes.push(at ? n : placeClearLoose(board.nodes, n)); };
    add({
      id,
      kind: 'text',
      position,
      isMother: false,
      state: {
        text: text ?? '',
        ...(look ? { look: { kind: look.kind, ...(look.color ? { color: look.color } : {}) } } : {}),
        ...(look && look.kind !== 'note' ? { width: 200, height: look.kind === 'sticky' ? 200 : 140 } : {}),
      },
      config: {},
    });
  });
  return { ok: true, message: `${look && look.kind !== 'note' ? look.kind : 'text'} node added: ${id}`, data: { id } };
}

export function textSet(
  id: string | undefined,
  text: string | undefined,
): SysResult {
  if (!id) return { ok: false, message: 'sys text set: missing <id>' };
  if (text === undefined) {
    return { ok: false, message: 'sys text set: missing --text' };
  }
  let found = false;
  mutateBoard((board) => {
    // id, a ≥4-char prefix or unique text, like every other ref.
    const target = refIn(board, id, 'text');
    for (const n of board.nodes) {
      if (target !== null && n['id'] === target && n['kind'] === 'text') {
        const state = (n['state'] as Record<string, unknown> | undefined) ?? {};
        // The formatting stays with the words it was on.
        n['state'] = textSetText({ text: '', ...state } as TextState, { text });
        found = true;
        break;
      }
    }
  });
  return found
    ? { ok: true, message: `text node ${id} updated` }
    : { ok: false, message: `text node ${id} not found` };
}

/**
 * `text look <id> --note | --sticky | --shape rect|ellipse|diamond [--color c]`
 * — the look bar of a selected note, from the CLI.
 */
export function textLook(
  id: string | undefined,
  look: { kind: string; color?: string } | undefined,
): SysResult {
  if (!id) return { ok: false, message: 'text look requires <id>' };
  if (!look) return { ok: false, message: 'text look requires --note, --sticky, --shape rect|ellipse|diamond or --color <css>' };
  if (look.kind && !(LOOK_KINDS as readonly string[]).includes(look.kind)) {
    return { ok: false, message: `text look: unknown look "${look.kind}" (${LOOK_KINDS.join(', ')})` };
  }
  const patch: Partial<TextLook> = {
    ...(look.kind ? { kind: look.kind as TextLook['kind'] } : {}),
    ...(look.color ? { color: look.color } : {}),
  };
  let found: string | null = null;
  mutateBoard((board) => {
    const target = refIn(board, id, 'text');
    const n = target !== null ? board.nodes.find((x) => x['id'] === target && x['kind'] === 'text') : undefined;
    if (!n) return;
    n['state'] = textSetLook(((n['state'] as TextState | undefined) ?? { text: '' }), patch);
    found = target;
  });
  return found
    ? { ok: true, message: `text node ${id}: look ${look.kind || 'recoloured'}${look.color ? ` ${look.color}` : ''}`, data: { id: found } }
    : { ok: false, message: `text node ${id} not found` };
}

export function textResize(
  id: string | undefined,
  w: number | undefined,
  h: number | undefined,
): SysResult {
  if (!id) return { ok: false, message: 'sys text resize: missing <id>' };
  if (w === undefined || h === undefined || isNaN(w) || isNaN(h)) {
    return { ok: false, message: 'sys text resize: missing --w/--h' };
  }
  if (w < 1 || h < 1) return { ok: false, message: 'sys text resize: --w and --h must be positive' };
  let found = false;
  mutateBoard((board) => {
    // id, a ≥4-char prefix or unique text, like every other ref.
    const target = refIn(board, id, 'text');
    for (const n of board.nodes) {
      if (target !== null && n['id'] === target && n['kind'] === 'text') {
        const state = (n['state'] as Record<string, unknown> | undefined) ?? {};
        n['state'] = { ...state, width: Math.round(w), height: Math.round(h) };
        found = true;
        break;
      }
    }
  });
  return found
    ? { ok: true, message: `text node ${id} resized to ${w}×${h}` }
    : { ok: false, message: `text node ${id} not found` };
}

/**
 * `text format <id>` — the right-click text editor from the CLI. Formats the
 * whole text, or every place `--words "..."` stands in it. A bare `--bold`
 * means on; `none` takes a colour, a highlight or a size away.
 */
export function textFormatCli(id: string | undefined, args: readonly string[]): SysResult {
  if (!id) return { ok: false, message: 'text format requires <id>' };
  const has = (n: string): boolean => args.includes(`--${n}`);
  const val = (n: string): string | undefined => {
    const v = args[args.indexOf(`--${n}`) + 1];
    return has(n) && v !== undefined && !v.startsWith('--') ? v : undefined;
  };
  const patch: StylePatch = has('clear') ? { ...CLEAR_PATCH } : {};
  for (const [name, k] of [['bold', 'b'], ['italic', 'i'], ['underline', 'u'], ['strike', 's']] as const) {
    if (!has(name)) continue;
    const v = val(name) ?? 'on';
    if (v !== 'on' && v !== 'off') return { ok: false, message: `text format --${name} takes on or off` };
    patch[k] = v === 'on';
  }
  for (const [name, k] of [['color', 'color'], ['highlight', 'hl']] as const) {
    if (!has(name)) continue;
    const v = val(name);
    if (v !== 'none' && !isBlockColor(v)) return { ok: false, message: `text format --${name} takes one of ${TEXT_COLORS.map((c) => c.id).join(', ')}, none` };
    patch[k] = v === 'none' ? null : v;
  }
  if (has('font')) {
    const v = val('font');
    if (v !== 'none' && !isTextFont(v)) return { ok: false, message: `text format --font takes one of ${TEXT_FONTS.map((f) => f.id).join(', ')}, none` };
    patch.font = v === 'none' ? null : v;
  }
  if (has('size')) {
    const v = val('size');
    const n = Number(v);
    if (v !== 'none' && !(n >= 8 && n <= 200)) return { ok: false, message: 'text format --size takes 8 to 200, or none' };
    patch.size = v === 'none' ? null : n;
  }
  const align = val('align');
  if (has('align') && !isTextAlign(align)) return { ok: false, message: `text format --align takes ${TEXT_ALIGNS.join(', ')}` };
  if (!Object.keys(patch).length && !align) return { ok: false, message: 'text format: say what to change: --bold, --italic, --underline, --strike, --color, --highlight, --font, --size, --align or --clear' };
  const words = val('words');
  let found: string | null = null;
  let places = 0;
  mutateBoard((board) => {
    const target = refIn(board, id, 'text');
    const n = target !== null ? board.nodes.find((x) => x['id'] === target && x['kind'] === 'text') : undefined;
    if (!n) return;
    found = target;
    let state = (n['state'] as TextState | undefined) ?? { text: '' };
    const text = state.text ?? '';
    if (Object.keys(patch).length) {
      if (words) {
        for (let at = text.indexOf(words); at >= 0; at = text.indexOf(words, at + words.length)) {
          state = textFormat(state, { patch, from: at, to: at + words.length });
          places++;
        }
      } else { state = textFormat(state, { patch }); places = 1; }
    }
    if (isTextAlign(align)) { state = textSetAlign(state, { align }); places ||= 1; }
    if (places) n['state'] = state;
  });
  if (!found) return { ok: false, message: `text node ${id} not found` };
  if (!places) return { ok: false, message: `text format: "${words}" is not in that text` };
  return { ok: true, message: `text node ${id}: formatted${words ? ` "${words}"${places > 1 ? ` in ${places} places` : ''}` : ''}`, data: { id: found, places } };
}

/** `text rotate <id> <degrees>` — turn a note (0 straightens it). */
export function textRotate(id: string | undefined, deg: number | undefined): SysResult {
  if (!id) return { ok: false, message: 'text rotate requires <id>' };
  if (deg === undefined || !Number.isFinite(deg)) return { ok: false, message: 'text rotate requires <degrees>, e.g. text rotate <id> -6' };
  let found: string | null = null;
  let now = 0;
  mutateBoard((board) => {
    const target = refIn(board, id, 'text');
    const n = target !== null ? board.nodes.find((x) => x['id'] === target && x['kind'] === 'text') : undefined;
    if (!n) return;
    const next = textSetRotation(((n['state'] as TextState | undefined) ?? { text: '' }), { deg });
    n['state'] = next;
    now = next.rotation ?? 0;
    found = target;
  });
  return found
    ? { ok: true, message: `text node ${id}: turned ${now} degrees`, data: { id: found, rotation: now } }
    : { ok: false, message: `text node ${id} not found` };
}
