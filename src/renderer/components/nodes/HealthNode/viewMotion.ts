// The Health window's view switch (owner, 2026-12-12: the content must switch
// at once, like the other windows' tabs; no fade, no ghost row, no delay).
// One thing moves: the watch flies between the Now strip (big) and the header
// corner (small) when switching to or from Now. Today, Patterns and Coach
// switch with no motion at all (the watch stays in the header corner, so
// there is nothing to fly). With reduced motion nothing moves (index.tsx).
//
// FLIP for the watch: measured before the switch (snapOf), played from there
// after it (playSwitch). On the Free canvas the window is drawn at the canvas
// zoom, so screen distances are divided by it (k).
//
// No GPU layers (canvas-smoothness F14, health-biometrics F62): an opacity or
// transform animation runs on the compositor and gives its element a layer drawn
// at the zoom of that moment, so the window went soft after a zoom. The flight
// animates registered custom properties (--hw-fx, --hw-fy, --hw-s, see
// health.css) on the main thread; transform only reads them, and every inline
// style and animation is removed when it ends.

export type FlipSnap = { watch: DOMRect | null };

const WATCH = '.hw-strip-air, .hw-hwatch .hw-head-air';
/** Movement on screen: eases out, so it neither jumps off nor snaps in. */
const MOVE = 'cubic-bezier(0.23, 1, 0.32, 1)';
/** Quick (owner, 2026-12-11: the slower switch felt too slow). */
const FLY = 220;

export function snapOf(root: HTMLElement): FlipSnap {
  return { watch: root.querySelector<HTMLElement>(WATCH)?.getBoundingClientRect() ?? null };
}

/** Flies the watch from where it was; returns the cleanup. The content is never animated. */
export function playSwitch(root: HTMLElement, _body: HTMLElement | null, from: FlipSnap): () => void {
  const watch = root.querySelector<HTMLElement>(WATCH);
  if (!watch || !from.watch || from.watch.width <= 0) return () => undefined;
  const to = watch.getBoundingClientRect();
  // the same place (Today, Patterns, Coach: the header corner): nothing moves
  if (!(to.width > 0) || (Math.abs(to.left - from.watch.left) <= 1 && Math.abs(to.top - from.watch.top) <= 1)) return () => undefined;
  const rr = root.getBoundingClientRect();
  const k = root.offsetWidth > 0 ? rr.width / root.offsetWidth : 1;
  const props: Record<string, string> = { 'z-index': '8', 'transform-origin': '0 0', transform: 'translate(var(--hw-fx), var(--hw-fy)) scale(var(--hw-s))' };
  for (const [p, v] of Object.entries(props)) watch.style.setProperty(p, v);
  const anim = watch.animate([
    { '--hw-fx': `${(from.watch.left - to.left) / k}px`, '--hw-fy': `${(from.watch.top - to.top) / k}px`, '--hw-s': String(from.watch.width / to.width) },
    { '--hw-fx': '0px', '--hw-fy': '0px', '--hw-s': '1' },
  ] as Keyframe[], { duration: FLY, easing: MOVE, fill: 'backwards' });

  // the end: nothing of the flight stays (no animation, no inline style)
  let ended = false;
  const done = (): void => {
    if (ended) return;
    ended = true;
    anim.cancel();
    for (const p of Object.keys(props)) watch.style.removeProperty(p);
  };
  const t = window.setTimeout(done, FLY + 40);
  return () => { window.clearTimeout(t); done(); };
}
