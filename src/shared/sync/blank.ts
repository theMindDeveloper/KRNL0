// Decision 71 — an empty board: only the mother windows, nothing in them, no
// edges. The one shape a damaged or new board has, and the one the server
// refuses to put over a board with content unless the device means it. The
// KRNL0 server keeps a copy of this rule (krnl0-server src/store/blank.ts).

import type { Json } from './types';

const isObject = (v: Json | undefined): v is Record<string, Json> => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasItems = (v: Json | undefined): boolean =>
  Array.isArray(v) ? v.length > 0 : isObject(v) ? Object.values(v).some(hasItems) : false;

export function isBlankBoard(body: Json | null | undefined): boolean {
  if (!isObject(body ?? undefined)) return false;
  const b = body as Record<string, Json>;
  const nodes = Array.isArray(b.nodes) ? b.nodes : [];
  const edges = Array.isArray(b.edges) ? b.edges : [];
  if (edges.length > 0) return false;
  return nodes.every((n) => isObject(n) && n.isMother === true && !hasItems(n.state));
}
