/**
 * Owner, 2026-12-08: right-click a block on the Calendar to give it a colour.
 * One palette for every block: the app's distinct, vibrant named colours
 * (themed in tokens.css; the same names events already use). A task's own
 * colour is stored on the task (`state.color`) and overrides its automatic
 * slot; "Automatic" clears it. An event's colour is the event's own `color`.
 * Shared by the app (right-click menus) and `krnl task color`.
 */
export const BLOCK_COLORS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'acid', label: 'Green' },
  { id: 'moss', label: 'Moss' },
  { id: 'teal', label: 'Teal' },
  { id: 'cyan', label: 'Cyan' },
  { id: 'lilac', label: 'Lilac' },
  { id: 'plum', label: 'Plum' },
  { id: 'rose', label: 'Rose' },
  { id: 'rust', label: 'Red' },
  { id: 'amber', label: 'Amber' },
  { id: 'spine', label: 'Olive' },
];
export const isBlockColor = (c: unknown): c is string => typeof c === 'string' && BLOCK_COLORS.some((b) => b.id === c);
