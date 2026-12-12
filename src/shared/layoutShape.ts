// Decision 73 — My layout is one row or two rows; a place in a row is a window
// or a stack of windows. One gate decides every change to the layout (the
// maker, a drag in the Station, the keyboard, showing a window, `krnl window`):
// the shape first, then room on this screen (windowSizes.ts). Pure.

import { isLeaf, normalize, removeWindow, type Item, type LayoutWindow, type Part, type Split, type SplitLayout } from './splitLayout';
import { shortfallOf, type Size } from './windowSizes';

export const MAX_ROWS = 2;

const isStack = (it: Item): boolean => !isLeaf(it) && it.dir === 'column' && it.parts.every((p) => isLeaf(p.item));
const isPlace = (it: Item): boolean => isLeaf(it) || isStack(it);
const isRow = (it: Item): boolean => isPlace(it) || (!isLeaf(it) && it.dir === 'row' && it.parts.every((p) => isPlace(p.item)));

/** The rows of a layout, top to bottom. */
export function rowsOf(tree: Item | null): Item[] {
  if (!tree) return [];
  if (!isLeaf(tree) && tree.dir === 'column' && !isStack(tree)) return tree.parts.map((p) => p.item);
  // A lone stack is one row with one place (Clock over Timer over Todos).
  return [tree];
}

/** How far a tree is from the allowed shape: 0 = allowed (extra rows and too-deep places counted). */
export function shapeDebt(tree: Item | null): number {
  if (!tree) return 0;
  if (isRow(tree)) return 0;
  if (isLeaf(tree)) return 0;
  const t = tree as Split;
  if (t.dir === 'column') {
    const extra = Math.max(0, t.parts.length - MAX_ROWS);
    return extra + t.parts.reduce((a, p) => a + (isRow(p.item) ? 0 : 1 + shapeDebt(p.item)), 0);
  }
  // A row with something deeper than a stack in it.
  return t.parts.reduce((a, p) => a + (isPlace(p.item) ? 0 : 1 + shapeDebt(p.item)), 0);
}

export const isAllowedShape = (tree: Item | null): boolean => shapeDebt(tree) === 0;

export type GateReason = 'shape' | 'room';
export interface Gate { ok: boolean; reason: GateReason | null }

/**
 * May the layout change from `before` to `after` on a Station `area` big?
 * Allowed when the new one has the allowed shape (or is no further from it, for
 * a layout saved before Decision 73) and fits the area (or fits it no worse,
 * on a screen that never fitted). `area` null (the CLI): the shape only.
 */
export function layoutGate(before: Item | null, after: Item | null, area: Size | null): Gate {
  const debtAfter = shapeDebt(after);
  if (debtAfter > 0 && debtAfter > shapeDebt(before)) return { ok: false, reason: 'shape' };
  if (area && shortfallOf(after, area) > shortfallOf(before, area)) return { ok: false, reason: 'room' };
  return { ok: true, reason: null };
}

// ── Placing a window by row (the maker, F6) ──────────────────────────────────


const withoutHidden = (h: SplitLayout['hidden'], w: LayoutWindow): SplitLayout['hidden'] => {
  const { [w]: _drop, ...rest } = h;
  return rest;
};

/** The places of a row, left to right. */
export function placesOf(row: Item): Item[] {
  return !isLeaf(row) && row.dir === 'row' ? row.parts.map((p) => p.item) : [row];
}

/** Rebuilds a layout from rows of places, each row's places sharing it evenly unless `shares` say otherwise. */
export function fromRows(rows: Item[][], rowShares?: number[], placeShares?: number[][]): Item | null {
  const rowItems: Part[] = rows.filter((r) => r.length > 0).map((places, ri) => ({
    share: rowShares?.[ri] ?? 1,
    item: places.length === 1 ? places[0]! : { dir: 'row', parts: places.map((p, pi) => ({ share: placeShares?.[ri]?.[pi] ?? 1, item: p })) },
  }));
  if (rowItems.length === 0) return null;
  return normalize(rowItems.length === 1 ? rowItems[0]!.item : { dir: 'column', parts: rowItems });
}

/**
 * `w` as a new place in row `rowIndex` at position `at` (0 = first). A row
 * index equal to the number of rows makes a new bottom row; -1 a new top row.
 * The carried window leaves wherever it was first.
 */
export function placeInRow(layout: SplitLayout, w: LayoutWindow, rowIndex: number, at: number): SplitLayout {
  const { tree } = removeWindow(layout.tree, w);
  // Keep every other place's size: the new one takes an even share of its row
  // (a new row takes 40 % of the height), the rest give it up in proportion.
  const rowParts: Part[] = !tree ? [] : !isLeaf(tree) && tree.dir === 'column' && !isStack(tree) ? tree.parts : [{ share: 1, item: tree }];
  const rows = rowParts.map((r) => placesOf(r.item));
  const rowShares = rowParts.map((r) => r.share);
  const placeShares = rowParts.map((r) => (!isLeaf(r.item) && r.item.dir === 'row' ? r.item.parts.map((p) => p.share) : [1]));
  const leaf = { window: w } as const;
  if (rowIndex < 0 || rowIndex >= rows.length) {
    const top = rowIndex < 0;
    const scaled = rowShares.map((x) => x * 0.6);
    rows[top ? 'unshift' : 'push']([leaf]);
    scaled[top ? 'unshift' : 'push'](0.4);
    placeShares[top ? 'unshift' : 'push']([1]);
    return { tree: fromRows(rows, rows.length === 1 ? [1] : scaled, placeShares), hidden: withoutHidden(layout.hidden, w) };
  }
  const n = rows[rowIndex]!.length;
  const mine = 1 / (n + 1);
  const ps = placeShares[rowIndex]!.map((x) => x * (1 - mine));
  const i = Math.max(0, Math.min(at, n));
  rows[rowIndex]!.splice(i, 0, leaf);
  ps.splice(i, 0, mine);
  placeShares[rowIndex] = ps;
  return { tree: fromRows(rows, rowShares, placeShares), hidden: withoutHidden(layout.hidden, w) };
}
