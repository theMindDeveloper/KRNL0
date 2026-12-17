// The font files of fonts.ts: they come with the app (Fontsource), each
// fetched the first time a text or the font list shows it.

import type { TextFontId } from './fonts';

const FILES: Partial<Record<TextFontId, () => Promise<unknown>>> = {
  rounded: () => import('@fontsource-variable/nunito'),
  serif: () => import('@fontsource/instrument-serif/400.css'),
  hand: () => Promise.all([import('@fontsource/caveat/500.css'), import('@fontsource/caveat/700.css')]),
  mono: () => Promise.all([import('@fontsource/jetbrains-mono/400.css'), import('@fontsource/jetbrains-mono/700.css')]),
  pixel: () => Promise.all([import('@fontsource/pixelify-sans/400.css'), import('@fontsource/pixelify-sans/700.css')]),
  stencil: () => Promise.all([import('@fontsource/stardos-stencil/400.css'), import('@fontsource/stardos-stencil/700.css')]),
};

const asked = new Set<TextFontId>();
export function loadTextFont(id: TextFontId): void {
  const load = FILES[id];
  if (!load || asked.has(id)) return;
  asked.add(id);
  void load().catch(() => { asked.delete(id); });
}
