// The app's font, chosen from the fonts on this computer (owner, 2026-12-08:
// "add in options a choice to change the font as the user wants from his
// local fonts library"). Settings › General › Appearance › Font, and
// `krnl theme font <name|default>`.
//
// It sets the words (--font-sans, --font-read): names, rows, notes, menus.
// Times and numbers keep --font-mono so they stay aligned. Saved on this
// device only, like the accent colour: a font installed here may not exist
// on the phone. Written as a small stylesheet with !important, so it also
// wins over the frame styles that set their own fonts (Pixel).

const KEY = 'krnl0-app-font';
const STYLE_ID = 'krnl-user-font';

/** A family name safe to put in CSS: letters, digits, spaces and - _ . & ' ( ) +, at most 80. */
export function cleanFontFamily(raw: string): string | null {
  const v = raw.trim().replace(/\s+/g, ' ');
  if (!v || v.length > 80) return null;
  if (!/^[\p{L}\p{N} \-_.&'()+]+$/u.test(v)) return null;
  return v;
}

/** The CSS that applies a family (null = the app's own fonts). */
export function appFontCss(family: string | null): string {
  if (!family) return '';
  const q = `"${family.replace(/"/g, '')}"`;
  return `:root{--font-sans:${q}, 'JetBrains Mono', ui-sans-serif, system-ui, sans-serif !important;--font-read:${q}, 'Geist', ui-sans-serif, system-ui, sans-serif !important;}`;
}

/** The saved family, or null for the default. */
export function loadAppFont(): string | null {
  try { return cleanFontFamily(localStorage.getItem(KEY) ?? ''); } catch { return null; }
}

type Listener = () => void;
const listeners = new Set<Listener>();
export function onAppFontChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Write the stylesheet for the saved font (or remove it). */
export function applyAppFont(doc: Document = document): void {
  const css = appFontCss(loadAppFont());
  let el = doc.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!css) { el?.remove(); return; }
  if (!el) { el = doc.createElement('style'); el.id = STYLE_ID; doc.head.appendChild(el); }
  if (el.textContent !== css) el.textContent = css;
}

/** Save a family (null = default) and apply it. Returns a problem, or null. */
export function saveAppFont(family: string | null): string | null {
  const v = family === null ? null : cleanFontFamily(family);
  if (family !== null && !v) return 'Type a font name (letters, digits and spaces)';
  try {
    if (!v) localStorage.removeItem(KEY); else localStorage.setItem(KEY, v);
  } catch { /* private window: this session only */ }
  applyAppFont();
  for (const fn of listeners) fn();
  return null;
}

/** Apply now, and follow a change made in another window of the app. */
export function installAppFont(): () => void {
  applyAppFont();
  const on = (e: StorageEvent): void => { if (e.key === KEY) { applyAppFont(); for (const fn of listeners) fn(); } };
  window.addEventListener('storage', on);
  return () => window.removeEventListener('storage', on);
}

interface LocalFontData { family: string }
type QueryLocalFonts = () => Promise<LocalFontData[]>;

/** The font families installed on this computer, sorted, once each; null if the system does not share them. */
export async function localFontFamilies(): Promise<string[] | null> {
  const q = (window as unknown as { queryLocalFonts?: QueryLocalFonts }).queryLocalFonts;
  if (typeof q !== 'function') return null;
  try {
    const fonts = await q();
    const set = new Set<string>();
    for (const f of fonts) { const c = cleanFontFamily(f.family); if (c) set.add(c); }
    return [...set].sort((a, b) => a.localeCompare(b));
  } catch {
    return null;
  }
}
