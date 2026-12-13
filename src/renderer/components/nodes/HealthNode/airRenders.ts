// The watch renders (AirHead, AirStill) are fetched and decoded once, when the
// Health window's code loads, and kept: the first time a view shows the watch
// it is drawn in the same frame as the rest of the window (owner, 2026-12-12:
// on first opening, the window came first and the watch about a second later,
// the time it took to fetch and decode the pictures on demand).

const kept: HTMLImageElement[] = [];
const warmed = new Set<string>();

/** Fetch and decode these pictures now, and keep them decoded. */
export function warmRenders(urls: readonly string[]): void {
  if (typeof Image === 'undefined') return;
  for (const url of urls) {
    if (!url || warmed.has(url)) continue;
    warmed.add(url);
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    // decode() keeps the decoded picture in memory, so an <img> with the same
    // address is drawn at once; a failure here only means it decodes on demand.
    if (typeof img.decode === 'function') img.decode().catch(() => undefined);
    kept.push(img);
  }
}
