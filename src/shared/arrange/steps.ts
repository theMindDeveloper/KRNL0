// Steps: cards joined by wires, laid out in columns by what they wait for.
//
// - A step stands one column right of the last thing it waits for.
// - Steps of one column stand under each other, in the order that makes the
//   wires cross least.
// - A column is centred on what it connects to.
// - Many steps at the same time that wait for the same and lead to the same
//   (six lectures before one summary) stand as a block of rows, not as a tower.
// - A wire that passes a column gets a lane there, and the cards in its way
//   make room, so no wire runs behind a card.
//
// Pure, and the same input always gives the same output.

import { CARD_GAP, FAN_MAX, ROW_GAP, STEP_GAP, WIRE_CLEAR } from './constants';
import { wireYAt, type Point } from './geometry';

export interface StepNode { id: string; w: number; h: number }
export type Wire = readonly [from: string, to: string];

export interface StepLayout {
  /** Top left corner of each card; the whole thing starts at 0,0. */
  at: Map<string, Point>;
  /** Its column, counted from 0. */
  column: Map<string, number>;
  w: number;
  h: number;
}

/** Between a lane and a card, and between two lanes. */
const LANE_GAP = 16;
/** Past this many lanes only the cards are ordered (a board nobody can read anyway). */
const MAX_LANES = 4000;

/**
 * The wires without the ones that close a circle: those point back at a step
 * already on the way. Walked from the steps that wait for nothing, in the order
 * given, so the same circle is always opened at the same wire.
 */
export function withoutCircles(ids: readonly string[], wires: readonly Wire[]): { kept: Wire[]; back: Wire[] } {
  const known = new Set(ids);
  const out = new Map<string, Array<{ to: string; i: number }>>(ids.map((id) => [id, []]));
  const waits = new Set<string>();
  const seen = new Set<string>();
  wires.forEach(([a, b], i) => {
    const key = JSON.stringify([a, b]);
    if (!known.has(a) || !known.has(b) || seen.has(key)) return;
    seen.add(key);
    out.get(a)!.push({ to: b, i });
    if (a !== b) waits.add(b);
  });
  const state = new Map<string, 1 | 2>();
  const back = new Set<number>();
  const used = new Set<number>();
  for (const root of [...ids.filter((id) => !waits.has(id)), ...ids]) {
    if (state.has(root)) continue;
    const path: Array<{ id: string; next: number }> = [{ id: root, next: 0 }];
    state.set(root, 1);
    while (path.length) {
      const top = path[path.length - 1]!;
      const edge = out.get(top.id)![top.next++];
      if (!edge) { state.set(top.id, 2); path.pop(); continue; }
      const s = state.get(edge.to);
      if (s === 1) { back.add(edge.i); continue; }
      used.add(edge.i);
      if (s === undefined) { state.set(edge.to, 1); path.push({ id: edge.to, next: 0 }); }
    }
  }
  return { kept: wires.filter((_, i) => used.has(i)), back: wires.filter((_, i) => back.has(i)) };
}

/** Each step's column: one past the furthest step it waits for. */
function columnsOf(n: number, out: readonly number[][], from: readonly number[]): number[] {
  const waits = new Array<number>(n).fill(0);
  for (const to of out) for (const v of to) waits[v]!++;
  const layer = [...from];
  const ready: number[] = [];
  for (let v = 0; v < n; v++) if (!waits[v]) ready.push(v);
  for (let i = 0; i < ready.length; i++) {
    const v = ready[i]!;
    for (const t of out[v]!) {
      layer[t] = Math.max(layer[t]!, layer[v]! + 1);
      if (--waits[t]! === 0) ready.push(t);
    }
  }
  return layer;
}

/** How often the wires between two neighbouring columns cross. */
function crossings(left: readonly number[], right: readonly number[], next: readonly number[][]): number {
  const pos = new Map<number, number>(right.map((v, i) => [v, i]));
  const tree = new Array<number>(right.length + 1).fill(0);
  let total = 0;
  let count = 0;
  for (const u of left) {
    const ps = next[u]!.map((v) => pos.get(v)!).sort((a, b) => a - b);
    for (const p of ps) {
      let upTo = 0;
      for (let i = p + 1; i > 0; i -= i & -i) upTo += tree[i]!;
      total += count - upTo;
    }
    for (const p of ps) {
      count++;
      for (let i = p + 1; i <= right.length; i += i & -i) tree[i]!++;
    }
  }
  return total;
}

/**
 * Centres as near to `want` as they can be while each stays `apart[i]` under
 * the one before (least squares: what has to share a place shares it evenly).
 */
export function spread(want: readonly number[], apart: readonly number[]): number[] {
  const offs: number[] = [];
  want.forEach((_, i) => offs.push(i === 0 ? 0 : offs[i - 1]! + apart[i]!));
  const blocks: Array<{ sum: number; n: number }> = [];
  for (let i = 0; i < want.length; i++) {
    let b = { sum: want[i]! - offs[i]!, n: 1 };
    while (blocks.length && blocks[blocks.length - 1]!.sum / blocks[blocks.length - 1]!.n > b.sum / b.n) {
      const p = blocks.pop()!;
      b = { sum: p.sum + b.sum, n: p.n + b.n };
    }
    blocks.push(b);
  }
  const out: number[] = [];
  for (const b of blocks) for (let k = 0; k < b.n; k++) out.push(b.sum / b.n + offs[out.length]!);
  return out;
}

/** What a step waits for and what waits for it, as one word: steps with the same are doing the same job in the picture. */
export function rolesOf(ids: readonly string[], wires: readonly Wire[]): Map<string, string> {
  const before = new Map<string, string[]>(ids.map((id) => [id, []]));
  const after = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const [a, b] of wires) { after.get(a)?.push(b); before.get(b)?.push(a); }
  return new Map(ids.map((id) => [id, JSON.stringify([before.get(id)!.sort(), after.get(id)!.sort()])]));
}

/** Rows of a block of `n` steps at the same time: low and wide, like the bar it stands in. */
const blockRows = (n: number): number => (n <= 9 ? 3 : n <= 16 ? 4 : 5);

/** The first column a step may stand in: it waits for something in another frame, which ends there. */
export type Floors = ReadonlyMap<string, number>;
const NO_FLOORS: Floors = new Map();

/** Steps in columns; more than FAN_MAX with one role are laid out as a single block, and put in its rows afterwards. */
export function layoutSteps(nodes: readonly StepNode[], wires: readonly Wire[], floors: Floors = NO_FLOORS): StepLayout {
  const ids = nodes.map((d) => d.id);
  const { kept } = withoutCircles(ids, wires);
  const role = rolesOf(ids, kept);
  const same = new Map<string, StepNode[]>();
  for (const d of nodes) {
    const r = role.get(d.id)!;
    if (r === '[[],[]]') continue;
    same.set(r, [...(same.get(r) ?? []), d]);
  }
  const blocks = [...same.values()].filter((g) => g.length > FAN_MAX);
  if (blocks.length === 0) return layoutColumns(nodes, wires, floors);

  const blockOf = new Map<string, StepNode[]>(blocks.flatMap((g) => g.map((d) => [d.id, g] as const)));
  const gridOf = (g: StepNode[]): { rows: number; cols: number; w: number; h: number } => {
    const rows = blockRows(g.length);
    return { rows, cols: Math.ceil(g.length / rows), w: Math.max(...g.map((d) => d.w)), h: Math.max(...g.map((d) => d.h)) };
  };
  // Each block stands in as its first step, as big as the block.
  const first = (id: string): string => blockOf.get(id)?.[0]!.id ?? id;
  const whole = layoutColumns(
    nodes.filter((d) => first(d.id) === d.id).map((d) => {
      const g = blockOf.get(d.id);
      if (!g) return d;
      const { rows, cols, w, h } = gridOf(g);
      return { id: d.id, w: cols * w + (cols - 1) * CARD_GAP, h: rows * h + (rows - 1) * ROW_GAP };
    }),
    kept.map(([a, b]) => [first(a), first(b)] as const),
    floors,
  );
  const at = new Map(whole.at);
  const column = new Map(whole.column);
  for (const g of blocks) {
    const corner = whole.at.get(g[0]!.id)!;
    const { cols, w, h } = gridOf(g);
    g.forEach((d, i) => {
      at.set(d.id, { x: corner.x + (i % cols) * (w + CARD_GAP), y: corner.y + Math.floor(i / cols) * (h + ROW_GAP) });
      column.set(d.id, whole.column.get(g[0]!.id)!);
    });
  }
  return { at, column, w: whole.w, h: whole.h };
}

function layoutColumns(nodes: readonly StepNode[], wires: readonly Wire[], floors: Floors): StepLayout {
  const empty: StepLayout = { at: new Map(), column: new Map(), w: 0, h: 0 };
  const n = nodes.length;
  if (n === 0) return empty;
  const index = new Map(nodes.map((d, i) => [d.id, i]));
  const { kept } = withoutCircles(nodes.map((d) => d.id), wires);
  const out: number[][] = nodes.map(() => []);
  for (const [a, b] of kept) out[index.get(a)!]!.push(index.get(b)!);
  const layer = columnsOf(n, out, nodes.map((d) => floors.get(d.id) ?? 0));
  const depth = Math.max(...layer) + 1;

  // Cards are 0..n-1; what follows are lanes (one per source and column, shared
  // by all its long wires).
  const cols: number[][] = Array.from({ length: depth }, () => []);
  for (let v = 0; v < n; v++) cols[layer[v]!]!.push(v);
  const next: number[][] = nodes.map(() => []);
  const prev: number[][] = nodes.map(() => []);
  const join = (a: number, b: number): void => { next[a]!.push(b); prev[b]!.push(a); };
  const long: Array<[number, number]> = [];
  let lanes = 0;
  for (let u = 0; u < n; u++) {
    const targets = out[u]!;
    const far = Math.max(layer[u]!, ...targets.map((t) => layer[t]!));
    for (const t of targets) if (layer[t]! - layer[u]! > 1) long.push([u, t]);
    let from = u;
    for (let c = layer[u]! + 1; c <= far; c++) {
      for (const t of targets) if (layer[t] === c) join(from, t);
      if (c === far || lanes >= MAX_LANES) break;
      const lane = next.length;
      next.push([]); prev.push([]);
      cols[c]!.push(lane);
      join(from, lane);
      from = lane;
      lanes++;
    }
  }

  order(cols, next, prev);

  // ── Heights ────────────────────────────────────────────────────────────────
  const tall = (v: number): number => (v < n ? nodes[v]!.h : 0);
  const apart = cols.map((col) => col.map((v, i) => {
    if (i === 0) return 0;
    const p = col[i - 1]!;
    return (tall(p) + tall(v)) / 2 + (p < n && v < n ? ROW_GAP : LANE_GAP);
  }));
  const y = new Array<number>(next.length).fill(0);
  const settle = (c: number, by: readonly number[][], other: readonly number[][]): void => {
    const col = cols[c]!;
    const mean = (vs: readonly number[]): number => vs.reduce((s, v) => s + y[v]!, 0) / vs.length;
    const want = col.map((v) => (by[v]!.length ? mean(by[v]!) : other[v]!.length ? mean(other[v]!) : y[v]!));
    spread(want, apart[c]!).forEach((at, i) => { y[col[i]!] = at; });
  };
  const nothing = next.map((): number[] => []);
  for (let c = 0; c < depth; c++) settle(c, prev, nothing);
  for (let round = 0; round < 4; round++) {
    for (let c = depth - 2; c >= 0; c--) settle(c, next, prev);
    for (let c = 1; c < depth; c++) settle(c, prev, next);
  }

  // ── Across ─────────────────────────────────────────────────────────────────
  const colW = cols.map((col) => Math.max(0, ...col.filter((v) => v < n).map((v) => nodes[v]!.w)));
  // A column nothing of this topic stands in (the other topic's steps do) is as wide as a card.
  const usual = Math.max(0, ...nodes.map((d) => d.w));
  if (floors.size) colW.forEach((v, c) => { if (v === 0) colW[c] = usual; });
  const colX: number[] = [];
  for (let c = 0, x = 0; c < depth; c++) { colX.push(x); x += colW[c]! + STEP_GAP; }

  if (long.length) makeRoom();

  const top = Math.min(...nodes.map((d, v) => y[v]! - d.h / 2));
  const at = new Map<string, Point>();
  const column = new Map<string, number>();
  let w = 0;
  let h = 0;
  nodes.forEach((d, v) => {
    const p = { x: colX[layer[v]!]!, y: Math.round(y[v]! - d.h / 2 - top) };
    at.set(d.id, p);
    column.set(d.id, layer[v]!);
    w = Math.max(w, p.x + d.w);
    h = Math.max(h, p.y + d.h);
  });
  return { at, column, w, h };

  /** Cards behind the curve of a long wire move off it, as little as they can. */
  function makeRoom(): void {
    // Moving one column bends the wires past the next; a big tangle gets fewer looks.
    for (let round = 0; round < (n <= 120 ? 40 : 8); round++) {
      let moved = false;
      for (let c = 1; c < depth - 1; c++) {
        const cards = cols[c]!.filter((v) => v < n);
        if (!cards.length) continue;
        const bands: Array<[number, number]> = [];
        for (const [u, t] of long) {
          if (layer[u]! >= c || layer[t]! <= c) continue;
          const p = { x: colX[layer[u]!]! + nodes[u]!.w, y: y[u]! };
          const q = { x: colX[layer[t]!]!, y: y[t]! };
          const a = wireYAt(p, q, colX[c]! - WIRE_CLEAR);
          const b = wireYAt(p, q, colX[c]! + colW[c]! + WIRE_CLEAR);
          bands.push([Math.min(a, b) - WIRE_CLEAR, Math.max(a, b) + WIRE_CLEAR]);
        }
        if (!bands.length) continue;
        bands.sort((a, b) => a[0] - b[0]);
        const taken: Array<[number, number]> = [];
        for (const b of bands) {
          const last = taken[taken.length - 1];
          if (last && b[0] <= last[1]) last[1] = Math.max(last[1], b[1]); else taken.push([b[0], b[1]]);
        }
        const now = cards.map((v) => y[v]!);
        const free = offWires(now, cards.map(tall), taken);
        free.forEach((to, i) => { if (Math.abs(to - now[i]!) > 0.01) { y[cards[i]!] = to; moved = true; } });
      }
      if (!moved) return;
    }
  }
}

/**
 * The cards of one column, kept in order, off every band a wire takes. Tried
 * with the first k cards giving way upwards and the rest downwards; the split
 * that moves them least wins.
 */
function offWires(now: readonly number[], h: readonly number[], bands: ReadonlyArray<readonly [number, number]>): number[] {
  const n = now.length;
  const down = (from: number, limit: number): number[] => {
    const out: number[] = [];
    let floor = limit;
    for (let i = from; i < n; i++) {
      let c = Math.max(now[i]!, floor + h[i]! / 2);
      for (const [a, b] of bands) if (c + h[i]! / 2 > a && c - h[i]! / 2 < b) c = b + h[i]! / 2;
      out.push(c);
      floor = c + h[i]! / 2 + ROW_GAP;
    }
    return out;
  };
  const upBands = [...bands].sort((a, b) => b[1] - a[1]);
  const up = (to: number): number[] => {
    const out: number[] = [];
    let ceil = Infinity;
    for (let i = to - 1; i >= 0; i--) {
      let c = Math.min(now[i]!, ceil - h[i]! / 2);
      for (const [a, b] of upBands) if (c + h[i]! / 2 > a && c - h[i]! / 2 < b) c = a - h[i]! / 2;
      out.unshift(c);
      ceil = c - h[i]! / 2 - ROW_GAP;
    }
    return out;
  };
  let best: number[] = [];
  let cost = Infinity;
  for (let k = 0; k <= n; k++) {
    const above = up(k);
    const below = down(k, k ? above[k - 1]! + h[k - 1]! / 2 + ROW_GAP : -Infinity);
    const all = [...above, ...below];
    const c = all.reduce((s, v, i) => s + (v - now[i]!) ** 2, 0);
    if (c < cost - 0.01) { cost = c; best = all; }
  }
  return best;
}

/** Orders every column so that the wires cross as little as they can (in place). */
function order(cols: number[][], next: readonly number[][], prev: readonly number[][]): void {
  const all = (cs: readonly number[][]): number => {
    let t = 0;
    for (let c = 0; c + 1 < cs.length; c++) t += crossings(cs[c]!, cs[c + 1]!, next);
    return t;
  };
  let best = cols.map((c) => c.slice());
  let least = all(best);
  if (least > 0) {
    const cur = cols.map((c) => c.slice());
    const sweep = (c: number, ref: readonly number[], links: readonly number[][]): void => {
      const pos = new Map<number, number>(ref.map((v, i) => [v, i]));
      const col = cur[c]!;
      const key = new Map<number, number>();
      col.forEach((v, i) => {
        const ls = links[v]!;
        key.set(v, ls.length ? ls.reduce((s, u) => s + pos.get(u)!, 0) / ls.length : (i / Math.max(1, col.length - 1)) * Math.max(0, ref.length - 1));
      });
      const was = new Map<number, number>(col.map((v, i) => [v, i]));
      col.sort((a, b) => key.get(a)! - key.get(b)! || was.get(a)! - was.get(b)!);
    };
    let idle = 0;
    for (let round = 0; round < 12 && least > 0 && idle < 3; round++) {
      if (round % 2 === 0) for (let c = 1; c < cur.length; c++) sweep(c, cur[c - 1]!, prev);
      else for (let c = cur.length - 2; c >= 0; c--) sweep(c, cur[c + 1]!, next);
      const t = all(cur);
      if (t < least) { least = t; best = cur.map((c) => c.slice()); idle = 0; } else idle++;
    }
  }
  // A last look at neighbours: swap two where that takes a crossing away.
  const size = best.reduce((s, c) => s + c.length, 0);
  if (least > 0 && size <= 160) {
    for (let round = 0; round < 6; round++) {
      let better = false;
      for (let c = 0; c < best.length; c++) {
        const col = best[c]!;
        const local = (): number => (c > 0 ? crossings(best[c - 1]!, col, next) : 0) + (c + 1 < best.length ? crossings(col, best[c + 1]!, next) : 0);
        let at = local();
        for (let i = 0; i + 1 < col.length && at > 0; i++) {
          [col[i], col[i + 1]] = [col[i + 1]!, col[i]!];
          const t = local();
          if (t < at) { at = t; better = true; } else [col[i], col[i + 1]] = [col[i + 1]!, col[i]!];
        }
      }
      if (!better) break;
    }
  }
  best.forEach((c, i) => { cols[i] = c; });
}
