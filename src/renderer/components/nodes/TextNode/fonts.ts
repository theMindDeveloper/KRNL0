// The typefaces a text can use (text-node F15): the app's own, and a few with
// a voice of their own. Names only (the CLI reads them too); fontLoad.ts
// fetches the files.

export type TextFontId = 'app' | 'serif' | 'rounded' | 'mono' | 'hand' | 'pixel' | 'stencil';

interface TextFont { id: TextFontId; label: string; family: string }

export const TEXT_FONTS: readonly TextFont[] = [
  { id: 'app', label: 'App font', family: 'var(--font-read, var(--font-sans))' },
  { id: 'rounded', label: 'Rounded', family: "'Nunito Variable', 'Nunito', var(--font-read), sans-serif" },
  { id: 'serif', label: 'Serif', family: "'Instrument Serif', Georgia, serif" },
  { id: 'hand', label: 'Handwritten', family: "'Caveat', 'Segoe Print', cursive" },
  { id: 'mono', label: 'Typewriter', family: "'JetBrains Mono', ui-monospace, monospace" },
  { id: 'pixel', label: 'Pixel', family: "'Pixelify Sans', ui-monospace, monospace" },
  { id: 'stencil', label: 'Stencil', family: "'Stardos Stencil', Georgia, serif" },
];

export const isTextFont = (v: unknown): v is TextFontId => TEXT_FONTS.some((f) => f.id === v);
export const textFont = (id: TextFontId): TextFont => TEXT_FONTS.find((f) => f.id === id)!;
