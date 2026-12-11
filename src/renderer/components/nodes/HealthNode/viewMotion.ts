// The Health window's view switch (owner, 2026-12-11: the first motion "is not
// smooth"; the second, which slid and folded every part, had "too much
// movement ... minimize the movement"). One rule: only the watch moves.
//
//   - the watch flies between the Now strip (big) and the header (small), the
//     one thing that travels, so the eye follows a single object;
//   - everything else stays where it is drawn and dissolves: the old top row
//     (the Now strip or the time row) is kept as a picture that is gone in
//     0.07 s, then the new top row and the new content fade in on the spot (a
//     fade-through, so old and new words never sit on top of each other);
//   - the header's name never moves (the header keeps the watch's slot in
//     every view, see `.hw-hslot`).
//
// FLIP for the watch: measured before the switch (snapOf), played from there
// after it (playSwitch). On the Free canvas the window is drawn at the canvas
// zoom, so screen distances are divided by it (k).
//
// No GPU layers (canvas-smoothness F14, health-biometrics F62): an opacity or
// transform animation runs on the compositor and gives its element a layer drawn
// at the zoom of that moment, so the window went soft after a zoom. Here the
// animations move registered custom properties (--hw-a, --hw-fx, --hw-fy, --hw-s,
// see health.css) on the main thread; opacity and transform only read them, and
// every inline style and animation is removed when the switch ends.

export type FlipSnap = {
  root: DOMRect;
  watch: DOMRect | null;
  row: HTMLElement | null;
  rowRect: DOMRect | null;
};

const ROW = ':scope > .hw-strip:not(.hw-ghost), :scope > .hw-range:not(.hw-ghost)';
const WATCH = '.hw-strip-air, .hw-hwatch .hw-head-air';
/** Movement on screen: eases in and out, so it neither jumps off nor snaps in. */
const MOVE = 'cubic-bezier(0.23, 1, 0.32, 1)';
/** Quick (owner, 2026-12-11: the slower switch felt too slow). */
const FLY = 220;

/** The window's own background (the frame paints it, not the Health root). */
function surfaceOf(el: HTMLElement): string {
  for (let a: HTMLElement | null = el; a; a = a.parentElement) {
    const c = getComputedStyle(a).backgroundColor;
    if (c && c !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(c)) return c;
  }
  return 'var(--node-bg)';
}

export function snapOf(root: HTMLElement): FlipSnap {
  const row = root.querySelector<HTMLElement>(ROW);
  return {
    root: root.getBoundingClientRect(),
    watch: root.querySelector<HTMLElement>(WATCH)?.getBoundingClientRect() ?? null,
    row: row ? (row.cloneNode(true) as HTMLElement) : null,
    rowRect: row?.getBoundingClientRect() ?? null,
  };
}

/** Plays the switch; returns the cleanup (stops it and removes the picture of the old row). */
export function playSwitch(root: HTMLElement, body: HTMLElement | null, from: FlipSnap): () => void {
  const rr = root.getBoundingClientRect();
  const k = root.offsetWidth > 0 ? rr.width / root.offsetWidth : 1;
  const anims: Animation[] = [];
  const styled: Array<[HTMLElement, string[]]> = [];
  /** Give an element style that reads the animated custom properties; removed at the end. */
  const read = (el: HTMLElement, props: Record<string, string>): void => {
    styled.push([el, Object.keys(props)]);
    for (const [k, v] of Object.entries(props)) el.style.setProperty(k, v);
  };
  const fade = (el: Element | null | undefined, from: number, to: number, opts: KeyframeAnimationOptions): void => {
    if (!(el instanceof HTMLElement)) return;
    read(el, { opacity: 'var(--hw-a)' });
    anims.push(el.animate([{ '--hw-a': String(from) }, { '--hw-a': String(to) }] as Keyframe[], { fill: 'backwards', ...opts }));
  };
  const watch = root.querySelector<HTMLElement>(WATCH);
  const flies = !!watch && !!from.watch && from.watch.width > 0;

  // The old top row fades out where it was (a picture of it; its watch is the one flying).
  let ghost: HTMLElement | null = null;
  if (from.row && from.rowRect) {
    ghost = from.row;
    ghost.classList.add('hw-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('inert', '');
    ghost.querySelectorAll('[data-testid]').forEach((n) => n.removeAttribute('data-testid'));
    if (flies) ghost.querySelector('.hw-strip-air')?.remove();
    Object.assign(ghost.style, {
      background: surfaceOf(root),
      left: `${(from.rowRect.left - from.root.left) / k}px`,
      top: `${(from.rowRect.top - from.root.top) / k}px`,
      width: `${from.rowRect.width / k}px`,
      height: `${from.rowRect.height / k}px`,
    });
    root.appendChild(ghost);
    fade(ghost, 1, 0, { duration: 70, easing: 'linear', fill: 'forwards' });
  }

  // The new top row and the content fade in on the spot (the strip's watch is left to its flight).
  const row = root.querySelector<HTMLElement>(ROW);
  if (row) {
    const parts = row.classList.contains('hw-strip') ? Array.from(row.querySelectorAll(':scope > :not(.hw-strip-air)')) : [row];
    for (const p of parts) fade(p, 0, 1, { duration: 140, delay: 40, easing: 'ease-out' });
  }
  fade(body, 0, 1, { duration: 150, delay: 40, easing: 'ease-out' });

  // The watch: the one thing that travels.
  if (watch && flies && from.watch) {
    const to = watch.getBoundingClientRect();
    if (to.width > 0 && (Math.abs(to.left - from.watch.left) > 1 || Math.abs(to.top - from.watch.top) > 1)) {
      watch.style.zIndex = '8';
      read(watch, { 'transform-origin': '0 0', transform: 'translate(var(--hw-fx), var(--hw-fy)) scale(var(--hw-s))' });
      anims.push(watch.animate([
        { '--hw-fx': `${(from.watch.left - to.left) / k}px`, '--hw-fy': `${(from.watch.top - to.top) / k}px`, '--hw-s': String(from.watch.width / to.width) },
        { '--hw-fx': '0px', '--hw-fy': '0px', '--hw-s': '1' },
      ] as Keyframe[], { duration: FLY, easing: MOVE, fill: 'backwards' }));
    }
  }

  // the end: nothing of the switch stays (no animation, no inline style, no picture of the old row)
  let ended = false;
  const done = (): void => {
    if (ended) return;
    ended = true;
    anims.forEach((a) => a.cancel());
    for (const [el, props] of styled) for (const k of props) el.style.removeProperty(k);
    ghost?.remove();
    if (watch) watch.style.zIndex = '';
  };
  const t = window.setTimeout(done, FLY + 60);
  return () => { window.clearTimeout(t); done(); };
}
