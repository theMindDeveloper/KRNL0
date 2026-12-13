// The KRNL0 card palette (window-frame.css :root --card-*): the five colours of
// the KRNL0 mark first, then four extras in the same style. Analytics' and
// Health's stat cards take their fill from it only, and no two cards in one row
// share a colour (owner, 2026-12-12: two violets side by side, one with white
// text, "is not a new colour"). Every colour here is bright, so the text on a
// card is always dark.

export const CARD_PALETTE = ['lime', 'cyan', 'coral', 'violet', 'cream', 'sun', 'pink', 'mint', 'sky'] as const;
export type CardColour = (typeof CARD_PALETTE)[number];

/** The names the windows use for palette colours, by the palette colour they stand for. */
const ALIAS: Record<string, CardColour> = {
  // analytics.css
  '--an-card-focus': 'lime', '--an-card-tasks': 'cyan', '--an-card-habits': 'violet', '--an-card-sessions': 'cream', '--an-card-over': 'coral', '--an-card-break': 'cyan',
  // health.css
  '--hw-c-lime': 'lime', '--hw-c-teal': 'cyan', '--hw-c-coral': 'coral', '--hw-c-sand': 'violet', '--hw-c-peri': 'violet', '--hw-c-yellow': 'cream',
};

/** The palette colour a fill stands for (`var(--card-lime)`, `var(--an-card-focus)`), or null for any other colour. */
export function paletteOf(fill: string): CardColour | null {
  const m = fill.match(/var\(\s*(--[\w-]+)/);
  if (!m) return null;
  const name = m[1]!;
  if (name.startsWith('--card-')) {
    const c = name.slice('--card-'.length) as CardColour;
    return (CARD_PALETTE as readonly string[]).includes(c) ? c : null;
  }
  return ALIAS[name] ?? null;
}

export const cardFill = (c: CardColour): string => `var(--card-${c})`;

/** One row's fills: each card keeps its palette colour unless a card before it has it already;
 *  a card on another colour (a tag's or habit's own) or on a taken one gets the first free palette colour. */
export function distinctFills(fills: readonly string[]): string[] {
  const keep = fills.map(paletteOf);
  const taken = new Set<CardColour>();
  const out: Array<string | null> = keep.map((c) => {
    if (c === null || taken.has(c)) return null;
    taken.add(c);
    return cardFill(c);
  });
  return out.map((f) => {
    if (f !== null) return f;
    const free = CARD_PALETTE.find((c) => !taken.has(c)) ?? 'lime';
    taken.add(free);
    return cardFill(free);
  });
}

/** The colour of each card slot, in every section of both windows (owner, 2026-12-12: switching
 *  "changes too much"): the first card is always lime, then cyan, coral, violet; a switch changes
 *  the words and numbers, never the colours. */
export const SLOT_COLOURS: readonly CardColour[] = ['lime', 'cyan', 'coral', 'violet', 'cream', 'sun', 'pink', 'mint', 'sky'];
export const slotFills = (n: number): string[] => Array.from({ length: n }, (_, i) => cardFill(SLOT_COLOURS[i % SLOT_COLOURS.length]!));
